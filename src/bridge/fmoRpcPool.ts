import type {
  ISourceClient,
  ISourceDeviceConfigCapability,
  ISourceMessagingCapability,
  ISourceStationControlCapability,
  SourceBackupDownloadResult,
  SourceBackupProgress
} from '@fmologs/qso-core'
import {
  normalizePassportHost,
  type PassportInfoResponse,
  type PassportSourceClient
} from '@fmologs/adapter-passport'
import { getBridge } from './engineInstance'
import type { DeviceSourceType } from './qsoData'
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
  fallbackProtocol = 'ws',
  sourceType: DeviceSourceType = 'fmo'
): {
  key: string
  host: string
  protocol: string
} {
  if (sourceType === 'passport') {
    const raw = String(addressOrUrl || '').trim()
    const explicitHttps = /^https:\/\//i.test(raw)
    const explicitHttp = /^http:\/\//i.test(raw)
    const protocol = explicitHttps
      ? 'https'
      : explicitHttp
        ? 'http'
        : fallbackProtocol.toLowerCase().startsWith('https')
          ? 'https'
          : 'http'
    const host = normalizePassportHost(raw)
    return { key: `${protocol}://${host}`, host, protocol }
  }
  const endpoint = normalizeWebSocketEndpoint(addressOrUrl, fallbackProtocol)
  const key = buildWebSocketUrl(endpoint.host, '/ws', endpoint.protocol)
  return { key, host: endpoint.host, protocol: endpoint.protocol }
}

/**
 * 完全通过 @fmologs/qso-core（QsoEngine.connections + PluginRegistry）获取数据源客户端：
 * 1. 优先复用 engine.connections 中已注册数据源的长连接客户端；
 * 2. 未入库的新地址通过 engine.connections.createTransientClient() 经插件工厂创建，不直接依赖具体插件包。
 */
export function getPooledFmoClient(
  addressOrUrl: string,
  fallbackProtocol = 'ws',
  sourceType: DeviceSourceType = 'fmo'
): ISourceClient {
  const effectiveFallback =
    sourceType === 'passport' && fallbackProtocol === 'ws' ? 'http' : fallbackProtocol
  const { key, host, protocol } = resolveEndpoint(addressOrUrl, effectiveFallback, sourceType)
  const bridge = getBridge()

  const managed = bridge.engine.connections.findClientByEndpoint(key)
  if (managed && managed.type === sourceType) {
    const stale = transientClients.get(key)
    if (stale && stale.client !== managed) {
      clearTimeout(stale.timer)
      transientClients.delete(key)
      void stale.client.dispose()
    }
    return managed
  }

  const existingEntry = transientClients.get(key)
  if (existingEntry && existingEntry.client.type === sourceType) {
    return touchTransientClient(key, existingEntry)
  }

  const now = Date.now()
  const created = bridge.engine.connections.createTransientClient({
    id: `probe:${sourceType}:${key}`,
    type: sourceType,
    name: host,
    enabled: true,
    config: { host, protocol },
    createdAt: now,
    updatedAt: now
  })
  if (!created) {
    throw new Error(`No source client factory registered for type "${sourceType}"`)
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
  fallbackProtocol = 'ws',
  sourceType: DeviceSourceType = 'fmo'
): ISourceStationControlCapability {
  const cap = getPooledFmoClient(addressOrUrl, fallbackProtocol, sourceType).stationControl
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

export async function probePassportInfo(
  addressOrUrl: string,
  fallbackProtocol = 'http'
): Promise<PassportInfoResponse> {
  const client = getPooledFmoClient(
    addressOrUrl,
    fallbackProtocol,
    'passport'
  ) as PassportSourceClient
  return client.http.getInfo()
}

export async function ensureFmoRpcConnected(
  addressOrUrl: string,
  fallbackProtocol = 'ws',
  sourceType: DeviceSourceType = 'fmo'
): Promise<boolean> {
  if (!addressOrUrl || !addressOrUrl.trim()) return false
  try {
    const client = getPooledFmoClient(addressOrUrl, fallbackProtocol, sourceType)
    if (sourceType === 'passport') {
      if (client.probeHealth) {
        await client.probeHealth()
      } else {
        await client.connect()
      }
      return true
    }
    if (client.connectRpc) {
      await client.connectRpc()
    } else {
      await client.connect()
    }
    return true
  } catch (err) {
    console.warn(
      '[fmoRpcPool] ensureFmoRpcConnected failed:',
      addressOrUrl,
      fallbackProtocol,
      sourceType,
      err
    )
    disposePooledFmoClient(addressOrUrl, fallbackProtocol, sourceType)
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

export function disposePooledFmoClient(
  addressOrUrl: string,
  fallbackProtocol = 'ws',
  sourceType: DeviceSourceType = 'fmo'
): void {
  const effectiveFallback =
    sourceType === 'passport' && fallbackProtocol === 'ws' ? 'http' : fallbackProtocol
  const { key } = resolveEndpoint(addressOrUrl, effectiveFallback, sourceType)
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
