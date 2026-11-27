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

export function parseBackupFilenameFromHeaders(
  headers: Record<string, string>,
  fallback = 'fmo-backup.db'
): string {
  const disposition = headers['content-disposition'] || headers['Content-Disposition'] || ''
  const utf8Match = /filename\*=UTF-8''([^;\s]+)/i.exec(disposition)
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1])
    } catch {
      return utf8Match[1]
    }
  }
  const plainMatch = /filename="?([^";\n]+)"?/i.exec(disposition)
  if (plainMatch && plainMatch[1]) {
    return plainMatch[1].trim()
  }
  return fallback
}

function waitForExportProgress(
  client: FmoSourceClient,
  firstProgressTimeoutMs: number,
  exportCompleteTimeoutMs: number,
  onProgress?: (progress: FmoBackupProgress) => void
): Promise<'completed' | 'fallback-legacy'> {
  return new Promise((resolve, reject) => {
    let settled = false
    let seenProgress = false

    const finish = (outcome: 'completed' | 'fallback-legacy' | Error) => {
      if (settled) return
      settled = true
      clearTimeout(firstTimer)
      clearTimeout(completeTimer)
      unsub()
      if (outcome instanceof Error) reject(outcome)
      else resolve(outcome)
    }

    const firstTimer = setTimeout(() => {
      if (!seenProgress) {
        finish('fallback-legacy')
      }
    }, firstProgressTimeoutMs)

    const completeTimer = setTimeout(() => {
      finish(new CoreError('ERR_BACKUP_TRIGGER_FAILED', { status: 408 }))
    }, exportCompleteTimeoutMs)

    const unsub = client.onRealtimeEvent((ev) => {
      if (ev.kind !== 'backupProgress' || ev.stage !== 'export') return
      seenProgress = true
      clearTimeout(firstTimer)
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
  const waitPromise = client
    ? waitForExportProgress(client, firstProgressTimeoutMs, exportCompleteTimeoutMs, onProgress)
    : null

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

  if (mode === 'async' && waitPromise) {
    const outcome = await waitPromise
    if (outcome === 'fallback-legacy') {
      mode = 'legacy'
    }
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
