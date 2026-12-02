import type {
  ISourceClient,
  ISourceDeviceConfigCapability,
  ISourceMessagingCapability,
  ISourceStationControlCapability,
  SourceBackupDownloadResult,
  SourceBackupProgress
} from '@fmologs/qso-core'
import { getBridge } from './engineInstance'
import { t } from '@/i18n'
import { buildWebSocketUrl, normalizeWebSocketEndpoint } from '@/utils/urlUtils'

export interface BackupProgressState {
  phase: 'starting' | 'exporting' | 'downloading' | 'completed' | 'error'
  mode: 'legacy' | 'async'
  percent?: number
  message: string
}

const TRANSIENT_CLIENT_IDLE_TTL_MS = 5 * 60 * 1000

interface TransientClientEntry {
  client: ISourceClient
  timer: ReturnType<typeof setTimeout>
}

const transientClients = new Map<string, TransientClientEntry>()

function scheduleTransientExpiry(
  key: string,
  client: ISourceClient
): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    const entry = transientClients.get(key)
    if (entry && entry.client === client) {
      transientClients.delete(key)
      void client.dispose()
    }
  }, TRANSIENT_CLIENT_IDLE_TTL_MS)
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    ;(timer as { unref?: () => void }).unref?.()
  }
  return timer
}

function touchTransientClient(key: string, entry: TransientClientEntry): ISourceClient {
  clearTimeout(entry.timer)
  entry.timer = scheduleTransientExpiry(key, entry.client)
  return entry.client
}

function resolveEndpoint(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): {
  key: string
  host: string
  protocol: string
} {
  const endpoint = normalizeWebSocketEndpoint(addressOrUrl, fallbackProtocol)
  const key = buildWebSocketUrl(endpoint.host, '/ws', endpoint.protocol)
  return { key, host: endpoint.host, protocol: endpoint.protocol }
}

/**
 * 完全通过 @fmologs/qso-core（QsoEngine.connections + PluginRegistry）获取数据源客户端：
 * 1. 优先复用 engine.connections 中已注册数据源的长连接客户端；
 * 2. 未入库的新地址通过 engine.connections.createTransientClient() 经插件工厂创建，不直接依赖具体插件包。
 */
export function getPooledFmoClient(addressOrUrl: string, fallbackProtocol = 'ws'): ISourceClient {
  const { key, host, protocol } = resolveEndpoint(addressOrUrl, fallbackProtocol)
  const bridge = getBridge()

  const managed = bridge.engine.connections.findClientByEndpoint(key)
  if (managed) {
    const stale = transientClients.get(key)
    if (stale && stale.client !== managed) {
      clearTimeout(stale.timer)
      transientClients.delete(key)
      void stale.client.dispose()
    }
    return managed
  }

  const existingEntry = transientClients.get(key)
  if (existingEntry) {
    return touchTransientClient(key, existingEntry)
  }

  const now = Date.now()
  const created = bridge.engine.connections.createTransientClient({
    id: `probe:${key}`,
    type: 'fmo',
    name: host,
    enabled: true,
    config: { host, protocol },
    createdAt: now,
    updatedAt: now
  })
  if (!created) {
    throw new Error('No source client factory registered for type "fmo"')
  }
  transientClients.set(key, {
    client: created,
    timer: scheduleTransientExpiry(key, created)
  })
  return created
}

export function getFmoDeviceConfig(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): ISourceDeviceConfigCapability {
  const cap = getPooledFmoClient(addressOrUrl, fallbackProtocol).deviceConfig
  if (!cap) {
    throw new Error('Source client does not support deviceConfig capability')
  }
  return cap
}

export function getFmoStationControl(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): ISourceStationControlCapability {
  const cap = getPooledFmoClient(addressOrUrl, fallbackProtocol).stationControl
  if (!cap) {
    throw new Error('Source client does not support stationControl capability')
  }
  return cap
}

export function getFmoMessaging(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): ISourceMessagingCapability {
  const cap = getPooledFmoClient(addressOrUrl, fallbackProtocol).messaging
  if (!cap) {
    throw new Error('Source client does not support messaging capability')
  }
  return cap
}

export async function ensureFmoRpcConnected(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): Promise<boolean> {
  if (!addressOrUrl || !addressOrUrl.trim()) return false
  try {
    const client = getPooledFmoClient(addressOrUrl, fallbackProtocol)
    if (client.connectRpc) {
      await client.connectRpc()
    } else {
      await client.connect()
    }
    return true
  } catch (err) {
    console.warn('[fmoRpcPool] ensureFmoRpcConnected failed:', addressOrUrl, fallbackProtocol, err)
    disposePooledFmoClient(addressOrUrl, fallbackProtocol)
    return false
  }
}

export async function sendFmoRpc<T = any>(
  addressOrUrl: string,
  type: string,
  subType: string,
  data: Record<string, unknown> = {},
  fallbackProtocol = 'ws',
  timeoutMs?: number
): Promise<T> {
  const client = getPooledFmoClient(addressOrUrl, fallbackProtocol)
  if (!client.request) {
    throw new Error('Source client does not support RPC requests')
  }
  return client.request<T>(type, subType, data, timeoutMs)
}

export async function downloadFmoBackupBinary(
  addressOrUrl: string,
  fallbackProtocol = 'ws',
  onProgress?: (state: BackupProgressState) => void
): Promise<SourceBackupDownloadResult> {
  const client = getPooledFmoClient(addressOrUrl, fallbackProtocol)
  if (!client.downloadBackup) {
    throw new Error('Source client does not support backup download')
  }
  const mapMessage = (p: SourceBackupProgress): string => {
    if (p.phase === 'starting') return t('runtime.backup.starting')
    if (p.phase === 'exporting') {
      return typeof p.percent === 'number'
        ? t('runtime.backup.exportingPercent', { percent: Math.round(p.percent) })
        : t('runtime.backup.exporting')
    }
    if (p.phase === 'downloading') return t('runtime.backup.downloading')
    if (p.phase === 'completed') return t('runtime.backup.completed')
    return t('runtime.backup.failed')
  }
  return client.downloadBackup((progress) => {
    onProgress?.({
      ...progress,
      message: mapMessage(progress)
    })
  })
}

export async function downloadFmoBackupToFile(
  addressOrUrl: string,
  fallbackProtocol = 'ws',
  onProgress?: (state: BackupProgressState) => void
): Promise<{ mode: 'legacy' | 'async'; filename: string; saved: boolean; displayPath?: string }> {
  const downloaded = await downloadFmoBackupBinary(addressOrUrl, fallbackProtocol, onProgress)
  const filename = downloaded.filename || `fmo-backup-${Date.now()}.db`
  const mimeType = filename.toLowerCase().endsWith('.zip')
    ? 'application/zip'
    : 'application/octet-stream'
  const saved = (await getBridge().engine.hooks.saveFile(filename, downloaded.data, mimeType)) as
    | { displayPath?: string }
    | undefined
  return {
    mode: downloaded.mode,
    filename,
    saved: true,
    displayPath: saved?.displayPath
  }
}

export function disposePooledFmoClient(addressOrUrl: string, fallbackProtocol = 'ws'): void {
  const { key } = resolveEndpoint(addressOrUrl, fallbackProtocol)
  const entry = transientClients.get(key)
  if (entry) {
    clearTimeout(entry.timer)
    transientClients.delete(key)
    void entry.client.dispose()
  }
}

export function disposeAllPooledFmoClients(): void {
  for (const entry of transientClients.values()) {
    clearTimeout(entry.timer)
    void entry.client.dispose()
  }
  transientClients.clear()
}
