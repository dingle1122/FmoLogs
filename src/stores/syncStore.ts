import { defineStore } from 'pinia'
import { ref } from 'vue'
import { t } from '@/i18n'
import {
  queryAvailableFromCallsigns,
  getPooledFmoClient,
  syncRecentData,
  syncIncrementalForAddress,
  syncFullForAddress,
  processSingleQsoItem,
  type DeviceSourceType,
  type SyncFailedRecord,
  type SyncSkippedRecord,
  type SyncContext
} from '@/bridge'
// @ts-ignore - legacy JS
import { normalizeHost } from '../utils/urlUtils'

function createPooledSyncClient(baseUrl: string) {
  const client = getPooledFmoClient(baseUrl)
  const req = <T = any>(type: string, subType: string, data: Record<string, unknown> = {}) => {
    if (!client.request) {
      return Promise.reject(new Error('Source client does not support RPC requests'))
    }
    return client.request<T>(type, subType, data)
  }
  return {
    baseUrl,
    connect: () => (client.connectRpc ? client.connectRpc() : client.connect()),
    close: () => {},
    getQsoList: (page = 0, pageSize = 20) => req<any>('qso', 'getList', { page, pageSize }),
    getQsoDetail: (logId: number | string) => req<any>('qso', 'getDetail', { logId }),
    getUserInfo: () => req<any>('user', 'getInfo', {}),
    getUserInfoOnce: async () => {
      try {
        return await req<any>('user', 'getInfo', {})
      } catch (err: any) {
        console.warn('获取用户信息失败，按服务器未提供呼号处理:', err?.message || err)
        return null
      }
    }
  }
}

function normalizeCallsign(callsign: unknown): string {
  return typeof callsign === 'string' ? callsign.trim().toUpperCase() : ''
}

export interface SyncAddress {
  id: string
  sourceType?: DeviceSourceType
  name?: string
  host: string
  protocol: string
}

export interface MultiSyncResult {
  addressId: string
  name: string
  success: boolean
  syncedCount: number
  error: string
  skippedCount?: number
}

export interface SyncOptions {
  onSyncComplete?: (info: {
    callsigns: string[]
    syncedCount: number
    reload?: boolean
    multiSync?: boolean
  }) => void | Promise<void>
  getSpeakingHistory?: (addressId: string) => Array<any>
  getSelectedFromCallsign?: () => string
  getAddressCallsign?: (addressId: string) => string
  onAddressCallsign?: (addressId: string, callsign: string, updateCurrent?: boolean) => void
  getDbLoaded?: () => boolean
  getTotalLogs?: () => number
  getEventsConnected?: (addressId: string) => boolean
}

/**
 * 同步 store（替代 composables/useFmoSync.js 的状态与编排）。
 *
 * 状态（ref）：syncing / syncStatus / autoSyncMessage / syncFailedRecords / multiSyncProgress
 * 运行上下文：通过 setContext(opts) 注入 onSyncComplete 与各类 getter；
 *   编排层在真正执行 action 时读取最新 context（MainLayout.vue 会在 composable 包装里持续绑定）。
 * 底层算法：纯函数位于 src/core/sync/。
 */
export const useSyncStore = defineStore('sync', () => {
  // ========== state ==========
  const syncing = ref(false)
  const syncStatus = ref('')
  const autoSyncMessage = ref('')
  const syncFailedRecords = ref<SyncFailedRecord[]>([])
  const syncSkippedRecords = ref<SyncSkippedRecord[]>([])
  const multiSyncProgress = ref<{
    current: number
    total: number
    currentName: string
    results: MultiSyncResult[]
  }>({
    current: 0,
    total: 0,
    currentName: '',
    results: []
  })

  // ========== 非响应式运行时 ==========
  let autoSyncTimer: any = null
  let autoSyncMessageTimer: any = null
  let reloadTimer: any = null
  let isAutoSyncing = false
  let lastFullSyncTime = 0
  let isAborted = false
  const activeClients = new Set<any>()

  // ========== 上下文（由调用方通过 setContext 注入） ==========
  let ctx: SyncOptions = {}
  function setContext(opts: SyncOptions) {
    ctx = opts || {}
  }
  function clearContext() {
    ctx = {}
  }

  function getCurrentFromCallsign(): string {
    return normalizeCallsign(ctx.getSelectedFromCallsign?.())
  }

  function getAddressCallsign(addressId?: string): string {
    return normalizeCallsign(addressId && ctx.getAddressCallsign?.(addressId))
  }

  async function refreshAddressCallsign(
    client: any,
    addressId?: string,
    fallbackCallsign = '',
    updateCurrent = true,
    allowCache = true
  ): Promise<string> {
    if (!addressId) return normalizeCallsign(fallbackCallsign || getCurrentFromCallsign())
    const cachedCallsign = getAddressCallsign(addressId)

    if (cachedCallsign && (allowCache || updateCurrent)) return cachedCallsign

    try {
      const userInfo = await client.getUserInfoOnce()
      const callsign = normalizeCallsign(userInfo?.callsign)
      if (callsign) {
        ctx.onAddressCallsign?.(addressId, callsign, updateCurrent)
        return callsign
      }
    } catch (err) {
      console.warn('获取服务器呼号失败:', err)
    }

    return updateCurrent ? normalizeCallsign(fallbackCallsign || cachedCallsign) : ''
  }

  const MAX_SYNC_DIAGNOSTIC_RECORDS = 200

  function appendFailedRecord(rec: SyncFailedRecord) {
    syncFailedRecords.value.push(rec)
    if (syncFailedRecords.value.length > MAX_SYNC_DIAGNOSTIC_RECORDS) {
      syncFailedRecords.value.splice(
        0,
        syncFailedRecords.value.length - MAX_SYNC_DIAGNOSTIC_RECORDS
      )
    }
  }

  function appendSkippedRecord(rec: SyncSkippedRecord) {
    syncSkippedRecords.value.push(rec)
    if (syncSkippedRecords.value.length > MAX_SYNC_DIAGNOSTIC_RECORDS) {
      syncSkippedRecords.value.splice(
        0,
        syncSkippedRecords.value.length - MAX_SYNC_DIAGNOSTIC_RECORDS
      )
    }
  }

  function buildSyncContext(overrides?: Partial<SyncContext>): SyncContext {
    return {
      currentFromCallsign: getCurrentFromCallsign(),
      statusCallback: (msg) => {
        syncStatus.value = msg
      },
      onFailed: (rec) => {
        appendFailedRecord(rec)
      },
      onSkipped: (rec) => {
        appendSkippedRecord(rec)
      },
      isAborted: () => isAborted,
      ...overrides
    }
  }

  // 构建静默同步上下文（用于后台自动同步，不更新UI状态）
  function buildSilentSyncContext(overrides?: Partial<SyncContext>): SyncContext {
    return {
      currentFromCallsign: getCurrentFromCallsign(),
      statusCallback: () => {
        // 后台自动同步不更新UI状态
      },
      onFailed: (rec) => {
        appendFailedRecord(rec)
      },
      onSkipped: (rec) => {
        appendSkippedRecord(rec)
      },
      isAborted: () => isAborted,
      ...overrides
    }
  }

  // ========== 辅助 ==========
  function showAutoSyncMessage(msg: string) {
    autoSyncMessage.value = msg
    if (autoSyncMessageTimer) clearTimeout(autoSyncMessageTimer)
    autoSyncMessageTimer = setTimeout(() => {
      autoSyncMessage.value = ''
    }, 5000)
  }

  async function updateAfterSync(wasEmpty: boolean, syncedCount: number, message: string | null) {
    if (syncedCount === 0) return { callsigns: [] as string[], wasEmpty }

    const callsigns: string[] = await queryAvailableFromCallsigns()

    if (message) {
      showAutoSyncMessage(message)
    }

    await ctx.onSyncComplete?.({ callsigns, syncedCount })
    return { callsigns, wasEmpty }
  }

  function checkShouldSync(addressId: string): boolean {
    const eventsConnected = ctx.getEventsConnected?.(addressId) || false
    const speakingHistory = ctx.getSpeakingHistory?.(addressId) || []
    const currentCallsign = getAddressCallsign(addressId) || getCurrentFromCallsign()

    const fiveMinutesAgo = Date.now() - 5 * 60 * 1000
    const hasRecentSpeaking = speakingHistory.some((h: any) => {
      const time = h.endTime || h.startTime
      return normalizeCallsign(h.callsign) === currentCallsign && time > fiveMinutesAgo
    })

    if (eventsConnected) return hasRecentSpeaking
    if (!speakingHistory || speakingHistory.length === 0) return true
    if (!currentCallsign) return true
    return hasRecentSpeaking
  }

  // ========== 自动同步后台任务内部逻辑 ==========
  async function performIncrementalSync(
    fmoAddress: string,
    protocol: string,
    addressId?: string,
    allowCache = true,
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (isAborted || sourceType === 'passport') return

    const host = normalizeHost(fmoAddress)
    const client = createPooledSyncClient(`${protocol}://${host}`)
    activeClients.add(client)
    let skippedCount = 0

    try {
      if (isAborted) return
      const expectedCallsign = await refreshAddressCallsign(client, addressId, '', true, allowCache)
      const wasEmpty = !ctx.getDbLoaded?.() || (ctx.getTotalLogs?.() || 0) === 0
      const todayStart = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000)
      const response = await client.getQsoList(0, 10)
      const list = response.list || []
      const newCallsigns: string[] = []

      // 使用静默上下文，不更新UI状态
      const innerCtx = buildSilentSyncContext({
        currentFromCallsign: expectedCallsign,
        sourceAddressId: addressId,
        onSkipped: (rec) => {
          skippedCount++
          appendSkippedRecord(rec)
        }
      })
      for (const item of list) {
        if (isAborted) break
        const qso = await processSingleQsoItem(item, todayStart, client, innerCtx)
        if (qso) newCallsigns.push(qso.toCallsign)
      }

      if (!isAborted) {
        await updateAfterSync(
          wasEmpty,
          newCallsigns.length,
          newCallsigns.length > 0
            ? `${t('runtime.sync.autoSyncedCallsigns', { callsigns: newCallsigns.join(', ') })}${skippedCount > 0 ? t('runtime.sync.autoSyncedSkipped', { count: skippedCount }) : ''}`
            : skippedCount > 0
              ? t('runtime.sync.autoDoneSkipped', { count: skippedCount })
              : null
        )
      }
    } catch (err) {
      console.error('增量同步失败:', err)
    } finally {
      client.close()
      activeClients.delete(client)
    }
  }

  async function performTodaySync(
    fmoAddress: string,
    protocol: string,
    addressId?: string,
    allowCache = true,
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (isAborted || sourceType === 'passport') return

    const host = normalizeHost(fmoAddress)
    const client = createPooledSyncClient(`${protocol}://${host}`)
    activeClients.add(client)
    let skippedCount = 0

    try {
      if (isAborted) return
      const expectedCallsign = await refreshAddressCallsign(client, addressId, '', true, allowCache)
      const wasEmpty = !ctx.getDbLoaded?.() || (ctx.getTotalLogs?.() || 0) === 0
      // 使用静默上下文，不更新UI状态
      const totalSynced = await syncRecentData(
        client,
        1,
        buildSilentSyncContext({
          currentFromCallsign: expectedCallsign,
          sourceAddressId: addressId,
          onSkipped: (rec) => {
            skippedCount++
            appendSkippedRecord(rec)
          }
        })
      )

      if (!isAborted) {
        await updateAfterSync(
          wasEmpty,
          totalSynced,
          totalSynced > 0
            ? `${t('runtime.sync.hourlyDone', { count: totalSynced })}${skippedCount > 0 ? t('runtime.sync.autoSyncedSkipped', { count: skippedCount }) : ''}`
            : skippedCount > 0
              ? t('runtime.sync.hourlyDoneSkipped', { count: skippedCount })
              : null
        )
      }

      if (totalSynced === 0) {
        console.log('每小时同步完成，无新数据')
      }
    } catch (err) {
      console.error('今日数据同步失败:', err)
    } finally {
      client.close()
      activeClients.delete(client)
    }
  }

  // ========== 对外 actions ==========
  function startAutoSyncTask(getAddresses: () => SyncAddress[]) {
    if (autoSyncTimer) return
    autoSyncTimer = setInterval(async () => {
      if (isAutoSyncing || syncing.value) return

      const addresses = typeof getAddresses === 'function' ? getAddresses() : []
      if (!addresses || addresses.length === 0) return

      isAutoSyncing = true
      try {
        const now = Date.now()
        const oneHour = 60 * 60 * 1000
        const needsFullSync = now - lastFullSyncTime >= oneHour

        for (const address of addresses) {
          if (isAborted) break
          if (!address || !address.host) continue
          try {
            if (needsFullSync) {
              console.log(`执行每小时今日数据同步: ${address.host}`)
              await performTodaySync(
                address.host,
                address.protocol,
                address.id,
                false,
                address.sourceType || 'fmo'
              )
            } else {
              const shouldSync = checkShouldSync(address.id)
              if (shouldSync) {
                await performIncrementalSync(
                  address.host,
                  address.protocol,
                  address.id,
                  false,
                  address.sourceType || 'fmo'
                )
              } else {
                console.log(`当前呼号5分钟内未在 ${address.host} 发言，跳过本次同步`)
              }
            }
          } catch (err) {
            console.error(`同步 ${address.host} 失败:`, err)
          }
          if (isAborted) break
          await new Promise((r) => setTimeout(r, 300))
        }

        if (needsFullSync && !isAborted) lastFullSyncTime = now
      } catch (err) {
        console.error('定时同步失败:', err)
      } finally {
        isAutoSyncing = false
      }
    }, 10000)
  }

  function stopAutoSyncTask() {
    if (autoSyncTimer) {
      clearInterval(autoSyncTimer)
      autoSyncTimer = null
    }
  }

  async function syncToday(
    fmoAddress: string,
    protocol: string,
    days = 1,
    addressId?: string,
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (!fmoAddress || sourceType === 'passport' || syncing.value || isAutoSyncing || isAborted) {
      return
    }

    syncing.value = true
    syncStatus.value = t('runtime.sync.connecting')
    syncFailedRecords.value = []
    syncSkippedRecords.value = []

    const host = normalizeHost(fmoAddress)
    const client = createPooledSyncClient(`${protocol}://${host}`)
    activeClients.add(client)

    try {
      if (isAborted) return
      const expectedCallsign = await refreshAddressCallsign(client, addressId, '', true, false)
      const totalSynced = await syncRecentData(
        client,
        days,
        buildSyncContext({ currentFromCallsign: expectedCallsign, sourceAddressId: addressId })
      )

      const failedCount = syncFailedRecords.value.length
      const skippedCount = syncSkippedRecords.value.length
      syncStatus.value = [
        t('runtime.sync.todayDone', { count: totalSynced }),
        skippedCount > 0 ? t('runtime.sync.skippedCount', { count: skippedCount }) : '',
        failedCount > 0 ? t('runtime.sync.failedCount', { count: failedCount }) : ''
      ]
        .filter(Boolean)
        .join(', ')
      if (failedCount > 0) console.warn('同步失败的记录:', syncFailedRecords.value)
      if (skippedCount > 0) console.warn('同步跳过的异常记录:', syncSkippedRecords.value)

      const callsigns: string[] = await queryAvailableFromCallsigns()
      await ctx.onSyncComplete?.({ callsigns, syncedCount: totalSynced, reload: true })

      if (!isAborted) {
        // v2: 已通过 onSyncComplete 刷新数据，不再整页 reload
      }
    } catch (err: any) {
      syncStatus.value = t('common.app.syncFailed', {
        reason: err?.message || String(err)
      })
      throw err
    } finally {
      syncing.value = false
      scheduleStatusClear()
      client.close()
      activeClients.delete(client)
    }
  }

  async function syncIncremental(
    fmoAddress: string,
    protocol: string,
    addressId?: string,
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (!fmoAddress || sourceType === 'passport' || syncing.value || isAutoSyncing || isAborted) {
      return
    }

    syncing.value = true
    syncStatus.value = t('runtime.sync.connecting')
    syncFailedRecords.value = []
    syncSkippedRecords.value = []

    const host = normalizeHost(fmoAddress)
    const client = createPooledSyncClient(`${protocol}://${host}`)
    activeClients.add(client)

    try {
      if (isAborted) return
      const expectedCallsign = await refreshAddressCallsign(client, addressId, '', true, false)
      const { totalSynced, totalProcessed } = await syncIncrementalForAddress(
        client,
        buildSyncContext({ currentFromCallsign: expectedCallsign, sourceAddressId: addressId })
      )

      const failedCount = syncFailedRecords.value.length
      const skippedCount = syncSkippedRecords.value.length
      syncStatus.value = [
        t('runtime.sync.incrementalDone', { processed: totalProcessed }),
        t('runtime.sync.addedCount', { count: totalSynced }),
        skippedCount > 0 ? t('runtime.sync.skippedCount', { count: skippedCount }) : '',
        failedCount > 0 ? t('runtime.sync.failedCount', { count: failedCount }) : ''
      ]
        .filter(Boolean)
        .join(', ')
      if (failedCount > 0) console.warn('同步失败的记录:', syncFailedRecords.value)
      if (skippedCount > 0) console.warn('同步跳过的异常记录:', syncSkippedRecords.value)

      const callsigns: string[] = await queryAvailableFromCallsigns()
      await ctx.onSyncComplete?.({ callsigns, syncedCount: totalSynced, reload: true })

      if (!isAborted) {
        // v2: 已通过 onSyncComplete 刷新数据，不再整页 reload
      }
    } catch (err: any) {
      syncStatus.value = t('runtime.sync.incrementalFailed', { error: err?.message || String(err) })
      console.error('增量同步失败:', err)
    } finally {
      syncing.value = false
      scheduleStatusClear()
      client.close()
      activeClients.delete(client)
    }
  }

  async function syncFull(
    fmoAddress: string,
    protocol: string,
    addressId?: string,
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (!fmoAddress || sourceType === 'passport' || syncing.value || isAutoSyncing || isAborted) {
      return
    }

    syncing.value = true
    syncStatus.value = t('runtime.sync.connecting')
    syncFailedRecords.value = []
    syncSkippedRecords.value = []

    const host = normalizeHost(fmoAddress)
    const client = createPooledSyncClient(`${protocol}://${host}`)
    activeClients.add(client)

    try {
      if (isAborted) return
      const expectedCallsign = await refreshAddressCallsign(client, addressId, '', true, false)
      const { totalSynced, totalProcessed } = await syncFullForAddress(
        client,
        buildSyncContext({ currentFromCallsign: expectedCallsign, sourceAddressId: addressId })
      )

      const failedCount = syncFailedRecords.value.length
      const skippedCount = syncSkippedRecords.value.length
      syncStatus.value = [
        t('runtime.sync.fullDone', { processed: totalProcessed }),
        t('runtime.sync.syncedCount', { count: totalSynced }),
        skippedCount > 0 ? t('runtime.sync.skippedCount', { count: skippedCount }) : '',
        failedCount > 0 ? t('runtime.sync.failedCount', { count: failedCount }) : ''
      ]
        .filter(Boolean)
        .join(', ')
      if (failedCount > 0) console.warn('同步失败的记录:', syncFailedRecords.value)
      if (skippedCount > 0) console.warn('同步跳过的异常记录:', syncSkippedRecords.value)

      const callsigns: string[] = await queryAvailableFromCallsigns()
      await ctx.onSyncComplete?.({ callsigns, syncedCount: totalSynced, reload: true })

      if (!isAborted) {
        // v2: 已通过 onSyncComplete 刷新数据，不再整页 reload
      }
    } catch (err: any) {
      syncStatus.value = t('runtime.sync.fullFailed', { error: err?.message || String(err) })
      console.error('全量同步失败:', err)
    } finally {
      syncing.value = false
      scheduleStatusClear()
      client.close()
      activeClients.delete(client)
    }
  }

  async function syncMultiple(
    addresses: SyncAddress[],
    syncType: 'today' | 'incremental' | 'full',
    days = 1
  ) {
    if (!addresses || addresses.length === 0 || syncing.value || isAutoSyncing || isAborted) return

    syncing.value = true
    syncFailedRecords.value = []
    syncSkippedRecords.value = []
    multiSyncProgress.value = {
      current: 0,
      total: addresses.length,
      currentName: '',
      results: []
    }

    const allResults: MultiSyncResult[] = []

    try {
      for (let i = 0; i < addresses.length; i++) {
        if (isAborted) break

        const address = addresses[i]
        multiSyncProgress.value.current = i + 1
        multiSyncProgress.value.currentName = address.name || address.host

        if (address.sourceType === 'passport') {
          const result: MultiSyncResult = {
            addressId: address.id,
            name: address.name || address.host,
            success: true,
            syncedCount: 0,
            error: '',
            skippedCount: 0
          }
          allResults.push(result)
          multiSyncProgress.value.results.push(result)
          continue
        }

        const host = normalizeHost(address.host)
        const client = createPooledSyncClient(`${address.protocol}://${host}`)
        activeClients.add(client)

        let syncedCount = 0
        let success = true
        let errorMsg = ''
        let skippedCount = 0

        try {
          syncStatus.value = t('runtime.sync.multiSyncing', { name: address.name || address.host })

          const label = address.name || address.host
          const expectedCallsign = await refreshAddressCallsign(
            client,
            address.id,
            '',
            false,
            false
          )
          if (!expectedCallsign) {
            throw new Error(t('runtime.sync.noCallsignFromServer'))
          }
          const innerCtx = buildSyncContext({
            currentFromCallsign: expectedCallsign,
            sourceAddressId: address.id,
            statusCallback: (msg) => {
              syncStatus.value = `${label}: ${msg}`
            },
            onSkipped: (rec) => {
              skippedCount++
              appendSkippedRecord(rec)
            }
          })

          if (syncType === 'today') {
            syncedCount = await syncRecentData(client, days, innerCtx)
          } else if (syncType === 'incremental') {
            const r = await syncIncrementalForAddress(client, innerCtx)
            syncedCount = r.totalSynced
          } else if (syncType === 'full') {
            const r = await syncFullForAddress(client, innerCtx)
            syncedCount = r.totalSynced
          }
        } catch (err: any) {
          success = false
          errorMsg = err?.message || String(err)
          console.error(`同步 ${address.name || address.host} 失败:`, err)
        } finally {
          client.close()
          activeClients.delete(client)
        }

        const result: MultiSyncResult = {
          addressId: address.id,
          name: address.name || address.host,
          success,
          syncedCount,
          error: errorMsg,
          skippedCount
        }
        allResults.push(result)
        multiSyncProgress.value.results.push(result)

        if (!isAborted && i < addresses.length - 1) {
          await new Promise((r) => setTimeout(r, 300))
        }
      }

      const totalSynced = allResults.reduce((sum, r) => sum + r.syncedCount, 0)
      const callsigns: string[] = await queryAvailableFromCallsigns()

      const failedCount = syncFailedRecords.value.length
      const skippedCount = syncSkippedRecords.value.length
      syncStatus.value = [
        t('runtime.sync.multiDone', { count: addresses.length }),
        t('runtime.sync.multiAddedRecords', { count: totalSynced }),
        skippedCount > 0 ? t('runtime.sync.skippedCount', { count: skippedCount }) : '',
        failedCount > 0 ? t('runtime.sync.failedCount', { count: failedCount }) : ''
      ]
        .filter(Boolean)
        .join(', ')
      if (failedCount > 0) console.warn('同步失败的记录:', syncFailedRecords.value)
      if (skippedCount > 0) console.warn('同步跳过的异常记录:', syncSkippedRecords.value)

      await ctx.onSyncComplete?.({
        callsigns,
        syncedCount: totalSynced,
        reload: true,
        multiSync: true
      })

      if (!isAborted) {
        // v2: 已通过 onSyncComplete 刷新数据，不再整页 reload
      }
    } catch (err: any) {
      syncStatus.value = t('runtime.sync.multiFailed', { error: err?.message || String(err) })
      console.error('多地址同步失败:', err)
    } finally {
      syncing.value = false
      scheduleStatusClear()
    }
  }

  let statusClearTimer: ReturnType<typeof setTimeout> | null = null

  function scheduleStatusClear() {
    if (statusClearTimer) {
      clearTimeout(statusClearTimer)
      statusClearTimer = null
    }
    statusClearTimer = setTimeout(() => {
      statusClearTimer = null
      if (!syncing.value) {
        syncStatus.value = ''
      }
    }, 3000)
  }

  /** 组件卸载时调用，清理 timer 与活跃 client */
  function teardown() {
    isAborted = true
    stopAutoSyncTask()
    if (statusClearTimer) {
      clearTimeout(statusClearTimer)
      statusClearTimer = null
    }
    if (autoSyncMessageTimer) {
      clearTimeout(autoSyncMessageTimer)
      autoSyncMessageTimer = null
    }
    if (reloadTimer) {
      clearTimeout(reloadTimer)
      reloadTimer = null
    }
    activeClients.forEach((c) => {
      try {
        c.close()
      } catch {
        /* ignore */
      }
    })
    activeClients.clear()
    clearContext()
  }

  /** 重置 abort 标志（组件重新挂载时） */
  function reset() {
    isAborted = false
  }

  return {
    // state
    syncing,
    syncStatus,
    autoSyncMessage,
    syncFailedRecords,
    syncSkippedRecords,
    multiSyncProgress,
    // actions
    setContext,
    reset,
    teardown,
    showAutoSyncMessage,
    startAutoSyncTask,
    stopAutoSyncTask,
    syncToday,
    syncIncremental,
    syncFull,
    syncMultiple
  }
})
