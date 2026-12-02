import { CoreError, type EngineHostHooks } from '@fmologs/qso-core'
import type { FmoSourceClient } from '../client/FmoSourceClient'
import { buildFmoEndpoints } from '../normalizer'

export interface FmoBackupProgress {
  phase: 'starting' | 'exporting' | 'downloading' | 'completed' | 'error'
  mode: 'legacy' | 'async'
  percent?: number
}

export interface FmoBackupDownloadResult {
  mode: 'legacy' | 'async'
  filename: string
  data: Uint8Array
  headers: Record<string, string>
}

export interface DownloadFmoBackupOptions {
  host: string
  protocol?: string
  hooks: EngineHostHooks
  client?: FmoSourceClient
  firstProgressTimeoutMs?: number
  exportCompleteTimeoutMs?: number
  onProgress?: (progress: FmoBackupProgress) => void
}

function sanitizeBackupFilename(raw: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const noCtrl = raw.replace(/[\x00-\x1f\x7f]/g, '').trim()
  if (!noCtrl) return fallback
  const parts = noCtrl.split(/[\\/]+/).filter(Boolean)
  const base = parts[parts.length - 1] ?? ''
  const cleaned = base.replace(/\.\.+/g, '').replace(/[\\/]/g, '').trim()
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback
  }
  return cleaned
}

export function parseBackupFilenameFromHeaders(
  headers: Record<string, string>,
  fallback = 'fmo-backup.db'
): string {
  const disposition = headers['content-disposition'] || headers['Content-Disposition'] || ''
  const utf8Match = /filename\*=UTF-8''([^;\s]+)/i.exec(disposition)
  if (utf8Match && utf8Match[1]) {
    let decoded = utf8Match[1]
    try {
      decoded = decodeURIComponent(utf8Match[1])
    } catch {
      /* keep raw */
    }
    return sanitizeBackupFilename(decoded, fallback)
  }
  const plainMatch = /filename="?([^";\n]+)"?/i.exec(disposition)
  if (plainMatch && plainMatch[1]) {
    return sanitizeBackupFilename(plainMatch[1], fallback)
  }
  return fallback
}

function waitForExportProgress(
  client: FmoSourceClient,
  firstProgressTimeoutMs: number,
  exportCompleteTimeoutMs: number,
  onProgress?: (progress: FmoBackupProgress) => void
): { promise: Promise<'completed' | 'fallback-legacy'>; cancel: () => void } {
  let settled = false
  let seenProgress = false
  let firstTimer: ReturnType<typeof setTimeout> | null = null
  let completeTimer: ReturnType<typeof setTimeout> | null = null
  let unsub: () => void = () => {}

  const cleanup = () => {
    if (firstTimer) {
      clearTimeout(firstTimer)
      firstTimer = null
    }
    if (completeTimer) {
      clearTimeout(completeTimer)
      completeTimer = null
    }
    unsub()
    unsub = () => {}
  }

  let resolveOuter!: (val: 'completed' | 'fallback-legacy') => void

  const promise = new Promise<'completed' | 'fallback-legacy'>((resolve, reject) => {
    resolveOuter = resolve
    const finish = (outcome: 'completed' | 'fallback-legacy' | Error) => {
      if (settled) return
      settled = true
      cleanup()
      if (outcome instanceof Error) reject(outcome)
      else resolve(outcome)
    }

    firstTimer = setTimeout(() => {
      if (!seenProgress) {
        finish('fallback-legacy')
      }
    }, firstProgressTimeoutMs)

    completeTimer = setTimeout(() => {
      finish(new CoreError('ERR_BACKUP_TRIGGER_FAILED', { status: 408 }))
    }, exportCompleteTimeoutMs)

    unsub = client.onRealtimeEvent((ev) => {
      if (ev.kind !== 'backupProgress' || ev.stage !== 'export') return
      seenProgress = true
      if (firstTimer) {
        clearTimeout(firstTimer)
        firstTimer = null
      }
      onProgress?.({ phase: 'exporting', mode: 'async', percent: ev.percent })
      if (ev.error) {
        finish(new CoreError('ERR_BACKUP_TRIGGER_FAILED', { status: 500 }))
        return
      }
      if (ev.percent >= 100) {
        finish('completed')
      }
    })
  })

  const cancel = () => {
    if (settled) return
    settled = true
    cleanup()
    resolveOuter('fallback-legacy')
  }

  return { promise, cancel }
}

/**
 * 从 FMO 设备在线触发并下载备份文件（纯 TS、零 DOM 依赖，经 EngineHostHooks 适配各端）。
 * 1. 新固件：先订阅 client 的 /events `qso:progress`（stage='export'），再 POST 触发导出，
 *    等待 percent >= 100 后再 GET 下载；
 * 2. 老固件：若 POST 返回 404/405/501 或在首包超时内无导出进度，自动回退直接 GET 下载。
 */
export async function downloadFmoBackup(
  options: DownloadFmoBackupOptions
): Promise<FmoBackupDownloadResult> {
  const {
    host,
    protocol = 'ws',
    hooks,
    client,
    firstProgressTimeoutMs = 15_000,
    exportCompleteTimeoutMs = 180_000,
    onProgress
  } = options
  const endpoints = buildFmoEndpoints(host, protocol)
  const backupUrl = endpoints.backupUrl

  let mode: 'legacy' | 'async' = 'async'
  onProgress?.({ phase: 'starting', mode, percent: 0 })

  // 先挂好进度监听，再发 POST 触发，防止快速导出丢事件
  const waiter = client
    ? waitForExportProgress(client, firstProgressTimeoutMs, exportCompleteTimeoutMs, onProgress)
    : null
  // 预挂空 catch，防止 POST 挂起期间提前 reject 且后续走 legacy 分支时触发 UnhandledPromiseRejection
  waiter?.promise.catch(() => {})

  try {
    if (hooks.triggerNoCorsPost) {
      try {
        await hooks.triggerNoCorsPost(backupUrl)
      } catch {
        mode = 'legacy'
      }
    } else {
      try {
        const res = await hooks.httpFetch(backupUrl, { method: 'POST' })
        if (res.status === 404 || res.status === 405 || res.status === 501) {
          mode = 'legacy'
        } else if (!res.ok && res.status !== 202) {
          throw new CoreError('ERR_BACKUP_TRIGGER_FAILED', { status: res.status })
        }
      } catch (err) {
        if (err instanceof CoreError) throw err
        mode = 'legacy'
      }
    }

    if (mode === 'async' && waiter) {
      const outcome = await waiter.promise
      if (outcome === 'fallback-legacy') {
        mode = 'legacy'
      }
    } else {
      waiter?.cancel()
    }
  } finally {
    waiter?.cancel()
  }

  onProgress?.({ phase: 'downloading', mode, percent: 80 })
  const downloaded = await hooks.downloadBinary(backupUrl)
  const filename = parseBackupFilenameFromHeaders(downloaded.headers, 'fmo-backup.db')

  onProgress?.({ phase: 'completed', mode, percent: 100 })
  return {
    mode,
    filename,
    data: downloaded.data,
    headers: downloaded.headers
  }
}
