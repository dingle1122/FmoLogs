import { CoreError, type EngineHostHooks } from '@fmologs/qso-core'
import { buildFmoEndpoints } from '../normalizer'

export interface FmoBackupProgress {
  phase: 'starting' | 'downloading' | 'completed' | 'error'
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

/**
 * 从 FMO 设备在线触发并下载备份文件（纯 TS、零 DOM 依赖，经 EngineHostHooks 适配各端）。
 * 1. 若宿主提供 triggerNoCorsPost，先触发 POST /api/qso/backup（兼容新固件异步导出）；
 * 2. 否则先用 httpFetch POST 探测，遇到 404/405/501 时回退老固件直接 GET 下载。
 */
export async function downloadFmoBackup(
  options: DownloadFmoBackupOptions
): Promise<FmoBackupDownloadResult> {
  const { host, protocol = 'ws', hooks, onProgress } = options
  const endpoints = buildFmoEndpoints(host, protocol)
  const backupUrl = endpoints.backupUrl

  let mode: 'legacy' | 'async' = 'async'
  onProgress?.({ phase: 'starting', mode, percent: 0 })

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

  onProgress?.({ phase: 'downloading', mode, percent: 50 })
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
