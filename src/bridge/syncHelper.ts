import {
  DEFAULT_FUTURE_TOLERANCE_SECONDS,
  MAX_UNIX_TIMESTAMP_32,
  normalizeCallsign
} from '@fmologs/qso-core'
import { getEffectivePlatform } from '@/platform/runtime'
import { t } from '@/i18n'
import { buildHttpUrl, normalizeWebSocketEndpoint } from '@/utils/urlUtils'
import { downloadFmoBackupBinary } from './fmoRpcPool'
import { checkQsoExists, importFmoBackupPayload, ingestSingleFmoQso } from './qsoData'

export interface SyncFailedRecord {
  logId: any
  toCallsign: string
  timestamp: number
  error: string
}

export interface SyncSkippedRecord {
  logId: any
  toCallsign: string
  timestamp: number
  reason: string
}

export interface SyncContext {
  currentFromCallsign?: string
  sourceAddressId?: string
  statusCallback?: (msg: string) => void
  onFailed?: (rec: SyncFailedRecord) => void
  onSkipped?: (rec: SyncSkippedRecord) => void
  isAborted?: () => boolean
}

function noop() {
  /* no-op */
}

function never() {
  return false
}

function isValidTimestamp(ts: unknown): ts is number {
  return typeof ts === 'number' && Number.isFinite(ts) && ts >= 1 && ts <= MAX_UNIX_TIMESTAMP_32
}

function isFutureTimestamp(ts: number, nowSeconds: number): boolean {
  return ts > nowSeconds + DEFAULT_FUTURE_TOLERANCE_SECONDS
}

function isValidQsoListItem(item: any): boolean {
  return (
    Boolean(item) &&
    typeof item.logId !== 'undefined' &&
    isValidTimestamp(item.timestamp) &&
    typeof item.toCallsign === 'string' &&
    item.toCallsign.trim().length > 0
  )
}

function isSafeQsoListItem(item: any, nowSeconds: number): boolean {
  return isValidQsoListItem(item) && !isFutureTimestamp(item.timestamp, nowSeconds)
}

function getSkipReason(item: any, nowSeconds: number): string {
  if (!isValidQsoListItem(item)) return 'invalid-list-record'
  return isFutureTimestamp(item.timestamp, nowSeconds) ? 'future-timestamp' : ''
}

function notifyListSkip(item: any, nowSeconds: number, ctx: SyncContext): void {
  ctx.onSkipped?.({
    logId: item?.logId,
    toCallsign: typeof item?.toCallsign === 'string' ? item.toCallsign : '',
    timestamp: typeof item?.timestamp === 'number' ? item.timestamp : 0,
    reason: getSkipReason(item, nowSeconds)
  })
}

function validateDetailRecord(
  item: any,
  record: any,
  nowSeconds: number,
  ctx: SyncContext
): boolean {
  if (
    record &&
    isValidTimestamp(record.timestamp) &&
    !isFutureTimestamp(record.timestamp, nowSeconds) &&
    typeof record.fromCallsign === 'string' &&
    record.fromCallsign.trim().length > 0 &&
    typeof record.toCallsign === 'string' &&
    record.toCallsign.trim().length > 0
  ) {
    return true
  }
  ctx.onSkipped?.({
    logId: item.logId,
    toCallsign: item.toCallsign,
    timestamp: item.timestamp,
    reason: 'invalid-detail-record'
  })
  return false
}

function parseBaseUrl(baseUrl: string): { host: string; protocol: string } {
  return normalizeWebSocketEndpoint(baseUrl)
}

function isSameOriginUrl(targetUrl: string): boolean {
  if (typeof window === 'undefined' || !window.location) return false
  try {
    const target = new URL(targetUrl, window.location.href)
    return target.origin === window.location.origin
  } catch {
    return false
  }
}

async function probeWebBackupReadAccess(host: string, protocol: string): Promise<boolean> {
  const probeUrl = buildHttpUrl(`${protocol}://${host}`, '/favicon.ico')
  try {
    await fetch(probeUrl, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store'
    })
    return true
  } catch {
    return false
  }
}

export function getDaysAgoTimestamp(days: number): number {
  const now = new Date()
  const target = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000)
  return Math.floor(target.setUTCHours(0, 0, 0, 0) / 1000)
}

function resolveExpectedCallsign(item: any, ctx: SyncContext): string {
  return normalizeCallsign(ctx.currentFromCallsign || item?.fromCallsign)
}

export async function processSingleQsoItem(
  item: any,
  rangeStart: number,
  client: any,
  ctx: SyncContext,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<any | null> {
  const skipReason = getSkipReason(item, nowSeconds)
  if (skipReason) {
    ctx.onSkipped?.({
      logId: item?.logId,
      toCallsign: typeof item?.toCallsign === 'string' ? item.toCallsign : '',
      timestamp: typeof item?.timestamp === 'number' ? item.timestamp : 0,
      reason: skipReason
    })
    return null
  }
  if (item.timestamp < rangeStart) return null

  const onFailed = ctx.onFailed ?? noop
  const currentFromCallsign = normalizeCallsign(ctx.currentFromCallsign || item.fromCallsign)

  try {
    let qso: any = null

    if (currentFromCallsign) {
      const exists = await checkQsoExists(
        currentFromCallsign,
        item.timestamp,
        item.toCallsign,
        ctx.sourceAddressId
      )
      if (!exists) {
        await new Promise((r) => setTimeout(r, 100))
        const detailResponse = await client.getQsoDetail(item.logId)
        qso = detailResponse?.log ?? detailResponse
        if (qso && !validateDetailRecord(item, qso, nowSeconds, ctx)) qso = null
        const qsoCallsign = normalizeCallsign(qso?.fromCallsign)
        if (qso && qsoCallsign !== currentFromCallsign) qso = null
      }
    } else {
      await new Promise((r) => setTimeout(r, 100))
      const detailResponse = await client.getQsoDetail(item.logId)
      qso = detailResponse?.log ?? detailResponse
      if (qso && !validateDetailRecord(item, qso, nowSeconds, ctx)) qso = null
      if (qso) {
        const exists = await checkQsoExists(
          normalizeCallsign(qso.fromCallsign),
          qso.timestamp,
          qso.toCallsign,
          ctx.sourceAddressId
        )
        if (exists) qso = null
      }
    }

    if (qso) {
      await ingestSingleFmoQso(qso, { sourceAddressId: ctx.sourceAddressId })
    }

    return qso
  } catch (err: any) {
    console.warn(`获取详情失败 logId=${item.logId}, toCallsign=${item.toCallsign}:`, err?.message)
    onFailed({
      logId: item.logId,
      toCallsign: item.toCallsign,
      timestamp: item.timestamp,
      error: err?.message || String(err)
    })
    return null
  }
}

export async function syncRecentData(client: any, days: number, ctx: SyncContext): Promise<number> {
  const rangeStart = getDaysAgoTimestamp(days)
  const nowSeconds = Math.floor(Date.now() / 1000)
  const statusCallback = ctx.statusCallback ?? noop
  const isAborted = ctx.isAborted ?? never

  let page = 0
  let hasMoreInRange = true
  let totalSynced = 0

  while (hasMoreInRange && !isAborted()) {
    statusCallback(t('runtime.sync.fetchingPage', { page: page + 1 }))

    const response = await client.getQsoList(page, 20)
    const list = response.list

    if (!list || list.length === 0) break

    for (const item of list) {
      if (isAborted()) break
      if (!isSafeQsoListItem(item, nowSeconds)) {
        notifyListSkip(item, nowSeconds, ctx)
        continue
      }

      if (item.timestamp >= rangeStart) {
        const itemCtx = {
          ...ctx,
          currentFromCallsign: resolveExpectedCallsign(item, ctx)
        }
        const qso = await processSingleQsoItem(item, rangeStart, client, itemCtx, nowSeconds)
        if (qso) {
          statusCallback(t('runtime.sync.savingRecord', { callsign: qso.toCallsign }))
          totalSynced++
        }
      } else {
        hasMoreInRange = false
        break
      }
    }

    if (list.length < 20) break
    page++
  }

  return totalSynced
}

export async function syncIncrementalForAddress(
  client: any,
  ctx: SyncContext
): Promise<{ totalSynced: number; totalProcessed: number }> {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const statusCallback = ctx.statusCallback ?? noop
  const onFailed = ctx.onFailed ?? noop
  const isAborted = ctx.isAborted ?? never

  let page = 0
  let hasMore = true
  let totalSynced = 0
  let totalProcessed = 0

  while (hasMore && !isAborted()) {
    statusCallback(t('runtime.sync.fetchingPageData', { page: page + 1 }))

    let response: any
    try {
      response = await client.getQsoList(page, 20)
    } catch (err: any) {
      throw new Error(t('runtime.sync.fetchListFailed', { error: err?.message || String(err) }))
    }

    const list = response.list || []
    if (list.length === 0) break

    totalProcessed += list.length

    for (const item of list) {
      if (isAborted()) break
      if (!isSafeQsoListItem(item, nowSeconds)) {
        notifyListSkip(item, nowSeconds, ctx)
        continue
      }

      try {
        const itemCtx = {
          ...ctx,
          currentFromCallsign: resolveExpectedCallsign(item, ctx)
        }
        let qso: any = null
        let exists = false

        if (itemCtx.currentFromCallsign) {
          exists = await checkQsoExists(
            itemCtx.currentFromCallsign,
            item.timestamp,
            item.toCallsign,
            ctx.sourceAddressId
          )
          if (!exists) {
            await new Promise((r) => setTimeout(r, 100))
            const detailResponse = await client.getQsoDetail(item.logId)
            qso = detailResponse?.log ?? detailResponse
            if (qso && !validateDetailRecord(item, qso, nowSeconds, itemCtx)) qso = null
            const qsoCallsign = normalizeCallsign(qso?.fromCallsign)
            if (qso && qsoCallsign !== itemCtx.currentFromCallsign) qso = null
          }
        } else {
          await new Promise((r) => setTimeout(r, 100))
          const detailResponse = await client.getQsoDetail(item.logId)
          qso = detailResponse?.log ?? detailResponse
          if (qso && !validateDetailRecord(item, qso, nowSeconds, itemCtx)) qso = null
          if (qso) {
            exists = await checkQsoExists(
              qso.fromCallsign,
              qso.timestamp,
              qso.toCallsign,
              ctx.sourceAddressId
            )
          }
        }

        if (qso && !exists) {
          await ingestSingleFmoQso(qso, { sourceAddressId: ctx.sourceAddressId })
          totalSynced++
          statusCallback(
            t('runtime.sync.processedAdded', { processed: totalProcessed, synced: totalSynced })
          )
        }
      } catch (err: any) {
        console.warn(`获取详情失败 logId=${item.logId}:`, err?.message)
        onFailed({
          logId: item.logId,
          toCallsign: item.toCallsign,
          timestamp: item.timestamp,
          error: err?.message || String(err)
        })
      }
    }

    if (list.length < 20) {
      hasMore = false
    } else {
      page++
      if (!isAborted()) {
        await new Promise((r) => setTimeout(r, 200))
      }
    }
  }

  return { totalSynced, totalProcessed }
}

async function syncFullViaWebSocketForAddress(
  client: any,
  ctx: SyncContext
): Promise<{ totalSynced: number; totalProcessed: number }> {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const statusCallback = ctx.statusCallback ?? noop
  const onFailed = ctx.onFailed ?? noop
  const isAborted = ctx.isAborted ?? never

  let page = 0
  let hasMore = true
  let totalSynced = 0
  let totalProcessed = 0

  while (hasMore && !isAborted()) {
    statusCallback(t('runtime.sync.fetchingPageData', { page: page + 1 }))

    let response: any
    try {
      response = await client.getQsoList(page, 20)
    } catch (err: any) {
      throw new Error(t('runtime.sync.fetchListFailed', { error: err?.message || String(err) }))
    }

    const list = response.list || []
    if (list.length === 0) break

    totalProcessed += list.length

    for (const item of list) {
      if (isAborted()) break
      if (!isSafeQsoListItem(item, nowSeconds)) {
        notifyListSkip(item, nowSeconds, ctx)
        continue
      }

      try {
        let qso: any = null
        const expectedCallsign = resolveExpectedCallsign(item, ctx)

        if (expectedCallsign) {
          await new Promise((r) => setTimeout(r, 100))
          const detailResponse = await client.getQsoDetail(item.logId)
          qso = detailResponse?.log ?? detailResponse
          if (qso && !validateDetailRecord(item, qso, nowSeconds, ctx)) qso = null
          const qsoCallsign = normalizeCallsign(qso?.fromCallsign)
          if (qso && qsoCallsign !== expectedCallsign) qso = null
        } else {
          await new Promise((r) => setTimeout(r, 100))
          const detailResponse = await client.getQsoDetail(item.logId)
          qso = detailResponse?.log ?? detailResponse
          if (qso && !validateDetailRecord(item, qso, nowSeconds, ctx)) qso = null
        }

        if (qso) {
          await ingestSingleFmoQso(qso, { sourceAddressId: ctx.sourceAddressId })
          totalSynced++
          statusCallback(
            t('runtime.sync.processedSynced', { processed: totalProcessed, synced: totalSynced })
          )
        }
      } catch (err: any) {
        console.warn(`获取详情失败 logId=${item.logId}:`, err?.message)
        onFailed({
          logId: item.logId,
          toCallsign: item.toCallsign,
          timestamp: item.timestamp,
          error: err?.message || String(err)
        })
      }
    }

    if (list.length < 20) {
      hasMore = false
    } else {
      page++
      if (!isAborted()) {
        await new Promise((r) => setTimeout(r, 200))
      }
    }
  }

  return { totalSynced, totalProcessed }
}

async function syncFullViaDbBackupForAddress(
  client: any,
  ctx: SyncContext
): Promise<{ totalSynced: number; totalProcessed: number }> {
  const currentFromCallsign = normalizeCallsign(ctx.currentFromCallsign)
  const statusCallback = ctx.statusCallback ?? noop
  const isAborted = ctx.isAborted ?? never

  if (isAborted()) {
    return { totalSynced: 0, totalProcessed: 0 }
  }

  let downloaded: { filename: string; data: Uint8Array }
  try {
    const { host, protocol } = parseBaseUrl(client.baseUrl)
    downloaded = await downloadFmoBackupBinary(host, protocol, (state) => {
      if (isAborted()) return
      statusCallback(state.message || t('runtime.sync.backupInProgress'))
    })
  } catch (err: any) {
    throw new Error(t('runtime.sync.backupFailed', { error: err?.message || String(err) }))
  }

  if (isAborted()) {
    return { totalSynced: 0, totalProcessed: 0 }
  }

  statusCallback(t('runtime.sync.importingBackup'))
  const result = await importFmoBackupPayload(
    {
      name: downloaded.filename || `fmo-backup-${Date.now()}`,
      data: downloaded.data
    },
    (progress: any) => {
      if (isAborted()) return
      statusCallback(
        t('runtime.sync.importingTarget', {
          target: progress.callsign || downloaded.filename || 'backup',
          current: progress.current,
          total: progress.total
        })
      )
    },
    {
      ...(currentFromCallsign ? { fromCallsign: currentFromCallsign } : {}),
      ...(ctx.sourceAddressId ? { sourceAddressId: ctx.sourceAddressId } : {})
    }
  )

  return {
    totalSynced: result.totalRecords || 0,
    totalProcessed: result.totalRecords || 0
  }
}

export async function syncFullForAddress(
  client: any,
  ctx: SyncContext
): Promise<{ totalSynced: number; totalProcessed: number }> {
  const statusCallback = ctx.statusCallback ?? noop
  const platform = getEffectivePlatform()

  if (platform === 'web') {
    const { host, protocol } = parseBaseUrl(client.baseUrl)
    const backupUrl = buildHttpUrl(`${protocol}://${host}`, '/api/qso/backup')

    if (!isSameOriginUrl(backupUrl)) {
      statusCallback(t('runtime.sync.probingBackup'))
      const canReadBackup = await probeWebBackupReadAccess(host, protocol)
      if (!canReadBackup) {
        statusCallback(t('runtime.sync.crossOriginFallback'))
        return syncFullViaWebSocketForAddress(client, ctx)
      }
    }
  }

  try {
    return await syncFullViaDbBackupForAddress(client, ctx)
  } catch (err: any) {
    const reason = err?.message || String(err)
    console.warn('全量同步备份导入失败，回落 WebSocket RPC:', reason)
    statusCallback(t('runtime.sync.backupFallbackRpc', { reason }))
  }

  if (ctx.isAborted?.()) {
    return { totalSynced: 0, totalProcessed: 0 }
  }

  statusCallback(t('runtime.sync.fallingBackRpc'))
  return syncFullViaWebSocketForAddress(client, ctx)
}
