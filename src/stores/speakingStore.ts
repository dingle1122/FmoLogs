import { defineStore } from 'pinia'
import { ref, computed, reactive } from 'vue'
import type { SourceConfig } from '@fmologs/qso-core'
import { getBridge, type DeviceSourceType } from '@/bridge'
import { gridToAddress } from '@/platform/gridService'
import { getPlatform } from '../platform'
import type { ServerInfo, EventsStatus } from '../platform/types/speaking'

// 是否由原生侧（Android）托管 events：连接池、快照、通知栏等
const hasNativeEvents = getPlatform().capabilities.hasNativeEvents

interface SpeakingRecord {
  callsign: string
  grid?: string
  startTime: number
  endTime: number | null
  serverName?: string
  serverUid?: string
}

interface HistoryEvent {
  callsign: string
  utcTime: number
  addressId: string
}

function formatAddr(data: any): string {
  if (!data) return ''
  return data.city || data.province || ''
}

function mapConnectionStatus(status: string): EventsStatus {
  if (status === 'connected') return 'connected'
  if (status === 'connecting' || status === 'reconnecting') return 'reconnecting'
  return 'disconnected'
}

function toSourceConfig(
  id: string,
  host: string,
  protocol: string,
  sourceType: DeviceSourceType = 'fmo'
): SourceConfig {
  const now = Date.now()
  const resolvedType: DeviceSourceType = sourceType === 'passport' ? 'passport' : 'fmo'
  return {
    id,
    type: resolvedType,
    name: host,
    enabled: true,
    config: {
      host,
      protocol: protocol || (resolvedType === 'passport' ? 'http' : 'ws')
    },
    createdAt: now,
    updatedAt: now
  }
}

/**
 * Speaking 状态 store（直连 @fmologs/qso-core EventBus / SourceConnectionManager）。
 *
 * 职责：
 * - 订阅 QsoEngine 的 connection:state / realtime:speaking / realtime:history / realtime:station / realtime:messageSummary
 * - 按 sourceId（addressId）维护当前发言人、1h 发言历史、逆地理编码地址、serverInfo
 * - 复用 engine.connections 单例连接池，彻底消除重复 /events WebSocket 连接与 localStorage 直写
 */
export const useSpeakingStatusStore = defineStore('speakingStatus', () => {
  // ========== 核心 state（按 addressId 隔离） ==========
  const currentSpeakerMap = reactive(new Map<string, string>())
  const speakingHistoryMap = reactive(new Map<string, SpeakingRecord[]>())
  const speakerAddressMap = reactive(new Map<string, string>())
  const isHostSpeakingMap = reactive(new Map<string, boolean>())
  const serverInfoMap = reactive(new Map<string, ServerInfo>())
  const historyEventsMap = reactive(new Map<string, HistoryEvent[]>())

  const connectionConfigs = new Map<
    string,
    { host: string; protocol: string; sourceType: DeviceSourceType; isPrimary: boolean }
  >()
  const statusMap = reactive(new Map<string, EventsStatus>())
  const changeCounter = ref(0)

  const cleanupTimers = new Map<string, ReturnType<typeof setInterval>>()
  const passportSilenceTimers = new Map<string, ReturnType<typeof setTimeout>>()
  let listenersInstalled = false

  const primaryAddressId = ref<string | null>(null)
  const primaryConnected = ref(false)

  let onMessageCallback: ((data: any) => void) | null = null

  // ========== 派生 getter ==========
  const eventsConnected = computed(() => {
    void changeCounter.value
    for (const s of statusMap.values()) {
      if (s === 'connected') return true
    }
    return false
  })

  const currentSpeaker = computed(() => {
    if (!primaryAddressId.value) return ''
    return currentSpeakerMap.get(primaryAddressId.value) || ''
  })

  const speakingHistory = computed<SpeakingRecord[]>(() => {
    if (!primaryAddressId.value) return []
    return speakingHistoryMap.get(primaryAddressId.value) || []
  })

  const currentSpeakerGrid = computed(() => {
    if (!primaryAddressId.value) return ''
    const callsign = currentSpeakerMap.get(primaryAddressId.value)
    if (!callsign) return ''
    const hist = speakingHistoryMap.get(primaryAddressId.value) || []
    const rec = hist.find((h) => !h.endTime && h.callsign === callsign)
    return rec?.grid || ''
  })

  const currentSpeakerAddress = computed(() => {
    if (!primaryAddressId.value) return ''
    return speakerAddressMap.get(primaryAddressId.value) || ''
  })

  const isHostSpeaking = computed(() => {
    if (!primaryAddressId.value) return false
    return isHostSpeakingMap.get(primaryAddressId.value) || false
  })

  const primaryServerInfo = computed<ServerInfo | null>(() => {
    if (!primaryAddressId.value) return null
    return serverInfoMap.get(primaryAddressId.value) || null
  })

  const allSpeakingHistories = computed(() => {
    void changeCounter.value
    const all: Array<SpeakingRecord & { addressId: string }> = []
    for (const [addressId, hist] of speakingHistoryMap.entries()) {
      for (const r of hist) all.push({ ...r, addressId })
    }
    return all.sort((a, b) => b.startTime - a.startTime)
  })

  const allCurrentSpeakers = computed(() => {
    void changeCounter.value
    const out: Array<{ addressId: string; callsign: string; address: string }> = []
    for (const [addressId, callsign] of currentSpeakerMap.entries()) {
      if (callsign) {
        out.push({ addressId, callsign, address: speakerAddressMap.get(addressId) || '' })
      }
    }
    return out
  })

  const allHistoryEvents = computed(() => {
    void changeCounter.value
    const all: HistoryEvent[] = []
    for (const [, events] of historyEventsMap.entries()) {
      all.push(...events)
    }
    return all.sort((a, b) => b.utcTime - a.utcTime)
  })

  // ========== 内部：从 @fmologs/app-data 预热与持久化 1h 发言历史 ==========
  function isPassportManagedAddress(addressId: string): boolean {
    return connectionConfigs.get(addressId)?.sourceType === 'passport'
  }

  function persistHistoryToAppData(addressId: string, nowMs = Date.now()) {
    if (!addressId || (hasNativeEvents && !isPassportManagedAddress(addressId))) return
    const hist = speakingHistoryMap.get(addressId) || []
    const payload = hist
      .filter((r) => Boolean(r.callsign))
      .map((r) => ({
        sourceId: addressId,
        callsign: r.callsign,
        grid: r.grid || undefined,
        serverUid: r.serverUid || undefined,
        serverName: r.serverName || undefined,
        startedAt: Math.max(0, Math.floor(r.startTime || nowMs)),
        lastSeenAt: Math.max(0, Math.floor(r.endTime ?? r.startTime ?? nowMs))
      }))
    void getBridge()
      .appData.speakingHistory.save(addressId, payload, nowMs)
      .catch(() => {})
  }

  function hydrateFromAppData(addressId: string) {
    if (hasNativeEvents && !isPassportManagedAddress(addressId)) return
    const bridge = getBridge()
    void bridge.appData.speakingHistory
      .load(addressId)
      .then((items) => {
        if (!connectionConfigs.has(addressId)) return
        if (items.length === 0) return
        const oneHourAgo = Date.now() - 60 * 60 * 1000
        const existing = speakingHistoryMap.get(addressId) || []
        const merged = new Map<string, SpeakingRecord>()
        for (const item of items) {
          const lastSeen = item.lastSeenAt || item.startedAt
          if (lastSeen <= oneHourAgo) continue
          const rec: SpeakingRecord = {
            callsign: item.callsign,
            grid: item.grid || '',
            startTime: item.startedAt,
            endTime: lastSeen
          }
          if (item.serverUid) rec.serverUid = item.serverUid
          if (item.serverName) rec.serverName = item.serverName
          merged.set(item.callsign, rec)
        }
        // 内存中已有的实时记录优先级更高（保留正在发言状态与最新信息）
        for (const cur of existing) {
          const prev = merged.get(cur.callsign)
          merged.set(cur.callsign, {
            ...prev,
            ...cur,
            grid: cur.grid || prev?.grid || '',
            serverUid: cur.serverUid || prev?.serverUid,
            serverName: cur.serverName || prev?.serverName
          })
        }
        const sorted = Array.from(merged.values()).sort((a, b) => b.startTime - a.startTime)
        if (sorted.length > 0) {
          speakingHistoryMap.set(addressId, sorted)
          changeCounter.value++
        }
      })
      .catch(() => {})
  }

  // ========== 内部：订阅 QsoEngine 事件总线 ==========
  function installListeners() {
    if (listenersInstalled) return
    listenersInstalled = true
    const bridge = getBridge()

    bridge.engine.events.on('connection:state', (snap) => {
      const addressId = snap.sourceId
      if (!connectionConfigs.has(addressId)) return
      const cfg = connectionConfigs.get(addressId)
      const status = mapConnectionStatus(snap.status)
      statusMap.set(addressId, status)
      changeCounter.value++
      if (status === 'connected') {
        if (cfg?.isPrimary) primaryConnected.value = true
        startHistoryCleanup(addressId)
      } else if (status === 'reconnecting') {
        if (cfg?.isPrimary) primaryConnected.value = false
      } else {
        if (cfg?.isPrimary) primaryConnected.value = false
        stopHistoryCleanup(addressId)
      }
    })

    bridge.engine.events.on('realtime:speaking', (ev) => {
      const addressId = ev.sourceId
      if (!connectionConfigs.has(addressId)) return

      let history = speakingHistoryMap.get(addressId)
      if (!history) {
        history = []
        speakingHistoryMap.set(addressId, history)
      }

      const now = ev.timestamp || Date.now()
      const rawData = ((ev.raw as Record<string, any> | undefined)?.data ?? ev.raw) as
        | Record<string, any>
        | undefined
      const isHost = Boolean(rawData?.isHost ?? rawData?.currentIsHost)

      if (ev.isSpeaking && ev.callsign) {
        const grid = ev.grid || ''
        if (grid) {
          const expectedCallsign = ev.callsign
          gridToAddress(grid)
            .then((r: any) => {
              if (
                !connectionConfigs.has(addressId) ||
                currentSpeakerMap.get(addressId) !== expectedCallsign
              ) {
                return
              }
              speakerAddressMap.set(addressId, formatAddr(r))
            })
            .catch(() => {
              if (
                !connectionConfigs.has(addressId) ||
                currentSpeakerMap.get(addressId) !== expectedCallsign
              ) {
                return
              }
              speakerAddressMap.set(addressId, '')
            })
        } else {
          const passportQth =
            typeof rawData?.profile?.qth === 'string' ? rawData.profile.qth.trim() : ''
          speakerAddressMap.set(addressId, passportQth)
        }

        history.forEach((h) => {
          if (h.callsign !== ev.callsign && !h.endTime) h.endTime = now
        })
        currentSpeakerMap.set(addressId, ev.callsign)
        isHostSpeakingMap.set(addressId, isHost)

        // Passport /api/roll 仅推送语音到达事件，无显式停讲事件，超时自动结束当前发言态
        const cfg = connectionConfigs.get(addressId)
        if (cfg?.sourceType === 'passport') {
          const prevTimer = passportSilenceTimers.get(addressId)
          if (prevTimer) clearTimeout(prevTimer)
          const speakerCall = ev.callsign
          passportSilenceTimers.set(
            addressId,
            setTimeout(() => {
              passportSilenceTimers.delete(addressId)
              if (currentSpeakerMap.get(addressId) !== speakerCall) return
              const hList = speakingHistoryMap.get(addressId)
              const endTs = Date.now()
              hList?.forEach((h) => {
                if (h.callsign === speakerCall && !h.endTime) h.endTime = endTs
              })
              currentSpeakerMap.set(addressId, '')
              speakerAddressMap.set(addressId, '')
              isHostSpeakingMap.set(addressId, false)
              changeCounter.value++
              persistHistoryToAppData(addressId, endTs)
            }, 5000)
          )
        }

        const sInfo = serverInfoMap.get(addressId)
        const existingIdx = history.findIndex((h) => h.callsign === ev.callsign)
        if (existingIdx >= 0) {
          const existing = history.splice(existingIdx, 1)[0]
          // 若同一呼号仍在持续发言中（如原生前台快照恢复），保留原有 startTime 避免时长归零
          if (existing.endTime !== null) {
            existing.startTime = now
          }
          existing.endTime = null
          if (grid) existing.grid = grid
          if (sInfo) {
            existing.serverName = sInfo.name
            existing.serverUid = sInfo.uid
          }
          history.unshift(existing)
        } else {
          const rec: SpeakingRecord = {
            callsign: ev.callsign,
            grid,
            startTime: now,
            endTime: null
          }
          if (sInfo) {
            rec.serverName = sInfo.name
            rec.serverUid = sInfo.uid
          }
          history.unshift(rec)
        }
      } else {
        history.forEach((h) => {
          if (!h.endTime) h.endTime = now
        })
        currentSpeakerMap.set(addressId, '')
        isHostSpeakingMap.set(addressId, false)
      }

      speakingHistoryMap.set(addressId, [...history])
      persistHistoryToAppData(addressId, now)
      changeCounter.value++
    })

    bridge.engine.events.on('realtime:history', (ev) => {
      const addressId = ev.sourceId
      if (!connectionConfigs.has(addressId)) return
      if (ev.isSnapshot && Array.isArray(ev.records)) {
        const oneHourAgo = Date.now() - 60 * 60 * 1000
        const sInfo = serverInfoMap.get(addressId)
        const existing = speakingHistoryMap.get(addressId) || []
        const merged = new Map<string, SpeakingRecord>()
        for (const h of existing) {
          const t = h.endTime || h.startTime
          if (t < oneHourAgo) continue
          merged.set(h.callsign, h)
        }
        for (const item of ev.records) {
          const t = item.endTime ?? item.startTime
          if (t < oneHourAgo) continue
          const rec: SpeakingRecord = {
            callsign: item.callsign,
            grid: item.grid || '',
            startTime: item.startTime,
            endTime: item.endTime
          }
          if (sInfo) {
            rec.serverName = sInfo.name
            rec.serverUid = sInfo.uid
          }
          merged.set(item.callsign, rec)
        }
        const list = Array.from(merged.values()).sort((a, b) => b.startTime - a.startTime)
        speakingHistoryMap.set(addressId, list)
        changeCounter.value++
        return
      }
      const newEvents: HistoryEvent[] = ev.items.map((item) => ({
        callsign: item.callsign,
        utcTime: item.utcTime,
        addressId
      }))
      historyEventsMap.set(addressId, newEvents)
      changeCounter.value++
    })

    bridge.engine.events.on('realtime:station', (ev) => {
      const addressId = ev.sourceId
      if (!connectionConfigs.has(addressId)) return
      serverInfoMap.set(addressId, {
        uid: ev.uid || '',
        name: ev.name || ''
      })
      changeCounter.value++
    })

    bridge.engine.events.on('realtime:messageSummary', (ev) => {
      const cfg = connectionConfigs.get(ev.sourceId)
      if (cfg?.isPrimary && onMessageCallback) {
        onMessageCallback(ev.raw ?? ev)
      }
    })
  }

  function pushCachedServerNameIfAny(addressId: string) {
    if (!hasNativeEvents || !addressId) return
    const info = serverInfoMap.get(addressId)
    const name = info?.name || ''
    if (!name) return
    getPlatform().events.updateServerName(addressId, name)
  }

  // ========== 清理定时器 ==========
  function cleanupHistory(addressId: string) {
    const hist = speakingHistoryMap.get(addressId)
    const oneHourAgo = Date.now() - 60 * 60 * 1000
    let changed = false

    if (hist) {
      const filtered = hist.filter((h) => (h.endTime || h.startTime) > oneHourAgo)
      if (filtered.length !== hist.length) {
        speakingHistoryMap.set(addressId, filtered)
        changed = true
      }
    }

    const events = historyEventsMap.get(addressId)
    if (events) {
      const oneHourAgoSec = Math.floor(oneHourAgo / 1000)
      const filteredEvents = events.filter((event) => event.utcTime > oneHourAgoSec)
      if (filteredEvents.length !== events.length) {
        historyEventsMap.set(addressId, filteredEvents)
        changed = true
      }
    }

    if (changed) {
      changeCounter.value++
    }
  }

  function startHistoryCleanup(addressId: string) {
    if (cleanupTimers.has(addressId)) return
    const t = setInterval(() => cleanupHistory(addressId), 60000)
    cleanupTimers.set(addressId, t)
  }

  function stopHistoryCleanup(addressId: string) {
    const t = cleanupTimers.get(addressId)
    if (t) {
      clearInterval(t)
      cleanupTimers.delete(addressId)
    }
  }

  function syncConnectionsToEngine() {
    const bridge = getBridge()
    const configs: SourceConfig[] = []
    for (const [id, cfg] of connectionConfigs.entries()) {
      configs.push(toSourceConfig(id, cfg.host, cfg.protocol, cfg.sourceType))
    }
    void bridge.syncRealtimeSources(configs).catch((err) => {
      console.warn('[SpeakingStore] syncRealtimeSources failed:', err)
    })
  }

  // ========== 公共 actions ==========
  function clearAddressState(addressId: string) {
    stopHistoryCleanup(addressId)
    const silenceTimer = passportSilenceTimers.get(addressId)
    if (silenceTimer) {
      clearTimeout(silenceTimer)
      passportSilenceTimers.delete(addressId)
    }
    currentSpeakerMap.delete(addressId)
    speakingHistoryMap.delete(addressId)
    speakerAddressMap.delete(addressId)
    isHostSpeakingMap.delete(addressId)
    serverInfoMap.delete(addressId)
    statusMap.delete(addressId)
    historyEventsMap.delete(addressId)
  }

  function connectEventWs(
    host: string,
    protocol: string,
    addressId = 'single',
    sourceType: DeviceSourceType = 'fmo'
  ) {
    if (!host) return
    installListeners()
    const resolvedId = addressId || 'single'
    const resolvedType: DeviceSourceType = sourceType === 'passport' ? 'passport' : 'fmo'
    const existingCfg = connectionConfigs.get(resolvedId)
    const currentStatus = statusMap.get(resolvedId)
    if (
      connectionConfigs.size === 1 &&
      existingCfg &&
      existingCfg.host === host &&
      existingCfg.protocol === protocol &&
      existingCfg.sourceType === resolvedType &&
      currentStatus === 'connected'
    ) {
      return
    }

    // 清理可能残留的多选或旧端点状态
    for (const oldId of Array.from(connectionConfigs.keys())) {
      if (oldId !== resolvedId) {
        connectionConfigs.delete(oldId)
        clearAddressState(oldId)
      }
    }
    if (
      existingCfg &&
      (existingCfg.host !== host ||
        existingCfg.protocol !== protocol ||
        existingCfg.sourceType !== resolvedType)
    ) {
      clearAddressState(resolvedId)
    }

    primaryAddressId.value = resolvedId
    connectionConfigs.set(resolvedId, {
      host,
      protocol,
      sourceType: resolvedType,
      isPrimary: true
    })
    if (!speakingHistoryMap.has(resolvedId)) {
      speakingHistoryMap.set(resolvedId, [])
      hydrateFromAppData(resolvedId)
    }
    if (!historyEventsMap.has(resolvedId)) {
      historyEventsMap.set(resolvedId, [])
    }

    const existingClient = getBridge().engine.connections.getClient(resolvedId)
    if (existingClient) {
      const mapped = mapConnectionStatus(existingClient.getState().status)
      statusMap.set(resolvedId, mapped)
      primaryConnected.value = mapped === 'connected'
      if (mapped === 'connected') {
        startHistoryCleanup(resolvedId)
      }
    } else {
      primaryConnected.value = statusMap.get(resolvedId) === 'connected'
    }

    changeCounter.value++

    if (hasNativeEvents) {
      pushCachedServerNameIfAny(resolvedId)
      void getPlatform().events.setPrimary(resolvedId)
    }

    syncConnectionsToEngine()
  }

  function disconnectEventWs(addressId: string) {
    connectionConfigs.delete(addressId)
    clearAddressState(addressId)

    if (addressId === primaryAddressId.value) {
      primaryConnected.value = false
      primaryAddressId.value = null
      if (hasNativeEvents) void getPlatform().events.setPrimary('')
    }
    syncConnectionsToEngine()
    changeCounter.value++
  }

  function connectMultipleEventWs(
    addresses: Array<{ id: string; host: string; protocol: string; sourceType?: DeviceSourceType }>,
    primaryId: string
  ) {
    if (!addresses || addresses.length === 0) return
    installListeners()

    // 保留仍在列表且端点未变的历史，移除不再需要或端点变更的旧连接状态
    const nextIds = new Set(addresses.map((a) => a.id))
    for (const oldId of Array.from(connectionConfigs.keys())) {
      if (!nextIds.has(oldId)) {
        connectionConfigs.delete(oldId)
        clearAddressState(oldId)
      }
    }

    primaryAddressId.value = primaryId
    primaryConnected.value = false

    if (hasNativeEvents) {
      pushCachedServerNameIfAny(primaryId)
      void getPlatform().events.setPrimary(primaryId || '')
    }

    for (const addr of addresses) {
      const isPrimary = addr.id === primaryId
      const resolvedType: DeviceSourceType = addr.sourceType === 'passport' ? 'passport' : 'fmo'
      const prevCfg = connectionConfigs.get(addr.id)
      if (
        prevCfg &&
        (prevCfg.host !== addr.host ||
          prevCfg.protocol !== addr.protocol ||
          prevCfg.sourceType !== resolvedType)
      ) {
        clearAddressState(addr.id)
      }
      connectionConfigs.set(addr.id, {
        host: addr.host,
        protocol: addr.protocol,
        sourceType: resolvedType,
        isPrimary
      })
      if (!speakingHistoryMap.has(addr.id)) {
        speakingHistoryMap.set(addr.id, [])
        hydrateFromAppData(addr.id)
      }
      if (!historyEventsMap.has(addr.id)) {
        historyEventsMap.set(addr.id, [])
      }
      const existingClient = getBridge().engine.connections.getClient(addr.id)
      if (existingClient) {
        const mapped = mapConnectionStatus(existingClient.getState().status)
        statusMap.set(addr.id, mapped)
        if (mapped === 'connected') {
          startHistoryCleanup(addr.id)
        }
        if (isPrimary) {
          primaryConnected.value = mapped === 'connected'
        }
      }
    }

    changeCounter.value++
    syncConnectionsToEngine()
  }

  function disconnectAllEventWs() {
    for (const addressId of Array.from(cleanupTimers.keys())) stopHistoryCleanup(addressId)
    cleanupTimers.clear()
    for (const timer of passportSilenceTimers.values()) {
      clearTimeout(timer)
    }
    passportSilenceTimers.clear()

    connectionConfigs.clear()
    currentSpeakerMap.clear()
    speakingHistoryMap.clear()
    speakerAddressMap.clear()
    isHostSpeakingMap.clear()
    serverInfoMap.clear()
    statusMap.clear()
    historyEventsMap.clear()

    primaryConnected.value = false
    primaryAddressId.value = null
    if (hasNativeEvents) void getPlatform().events.setPrimary('')
    syncConnectionsToEngine()
    changeCounter.value++
  }

  function getSpeakingHistoryFor(addressId: string): SpeakingRecord[] {
    return speakingHistoryMap.get(addressId) || []
  }

  function isAddressConnected(addressId: string): boolean {
    return statusMap.get(addressId) === 'connected'
  }

  function isAddressManaged(addressId: string): boolean {
    return connectionConfigs.has(addressId)
  }

  async function getServerInfo(
    addressId: string,
    forceRefresh = false,
    useRetry = true
  ): Promise<ServerInfo | null> {
    if (forceRefresh) {
      const client = getBridge().engine.connections.getClient(addressId)
      if (client?.refreshServerInfo) {
        if (useRetry) {
          const maxRetries = 10
          const retryInterval = 500
          const lastUid = serverInfoMap.get(addressId)?.uid

          for (let i = 0; i < maxRetries; i++) {
            await client.refreshServerInfo()
            const currentInfo = serverInfoMap.get(addressId)
            if (currentInfo && currentInfo.uid && currentInfo.uid !== lastUid) {
              break
            }
            await new Promise((resolve) => setTimeout(resolve, retryInterval))
          }
        } else {
          await client.refreshServerInfo()
        }
      }
    }
    return serverInfoMap.get(addressId) || null
  }

  function updateServerInfo(addressId: string, info: ServerInfo) {
    if (info && info.uid) {
      serverInfoMap.set(addressId, { uid: info.uid, name: info.name || '' })
      changeCounter.value++
    }
  }

  function setOnMessageCallback(cb: ((data: any) => void) | null) {
    onMessageCallback = cb
  }

  function clearSpeakingHistory() {
    const bridge = getBridge()
    for (const addressId of Array.from(currentSpeakerMap.keys())) {
      currentSpeakerMap.set(addressId, '')
    }
    for (const addressId of Array.from(speakingHistoryMap.keys())) {
      speakingHistoryMap.set(addressId, [])
      bridge.engine.speaking.clearSource(addressId)
      if (!hasNativeEvents) {
        void bridge.appData.speakingHistory.save(addressId, []).catch(() => {})
      }
    }
    changeCounter.value++
  }

  return {
    // 响应式 state / computed
    primaryAddressId,
    primaryConnected,
    eventsConnected,
    currentSpeaker,
    currentSpeakerGrid,
    currentSpeakerAddress,
    isHostSpeaking,
    speakingHistory,
    primaryServerInfo,
    allSpeakingHistories,
    allCurrentSpeakers,
    allHistoryEvents,

    // actions
    connectEventWs,
    disconnectEventWs,
    connectMultipleEventWs,
    disconnectAllEventWs,
    getSpeakingHistoryFor,
    isAddressConnected,
    isAddressManaged,
    getServerInfo,
    updateServerInfo,
    setOnMessageCallback,
    clearSpeakingHistory
  }
})
