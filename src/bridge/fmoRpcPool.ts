import type {
  ISourceClient,
  ISourceDeviceConfigCapability,
  ISourceMessagingCapability,
  ISourceStationControlCapability
} from '@fmologs/qso-core'
import { getBridge } from './engineInstance'
import { buildWebSocketUrl, normalizeWebSocketEndpoint } from '@/utils/urlUtils'

const transientClients = new Map<string, ISourceClient>()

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
export function getPooledFmoClient(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): ISourceClient {
  const { key, host, protocol } = resolveEndpoint(addressOrUrl, fallbackProtocol)
  const bridge = getBridge()

  const managed = bridge.engine.connections.findClientByEndpoint(key)
  if (managed) {
    const stale = transientClients.get(key)
    if (stale && stale !== managed) {
      transientClients.delete(key)
      void stale.dispose()
    }
    return managed
  }

  let client = transientClients.get(key)
  if (!client) {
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
    transientClients.set(key, created)
    client = created
  }
  return client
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
  } catch {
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

export function disposePooledFmoClient(addressOrUrl: string, fallbackProtocol = 'ws'): void {
  const { key } = resolveEndpoint(addressOrUrl, fallbackProtocol)
  const client = transientClients.get(key)
  if (client) {
    transientClients.delete(key)
    void client.dispose()
  }
}

export function disposeAllPooledFmoClients(): void {
  for (const client of transientClients.values()) {
    void client.dispose()
  }
  transientClients.clear()
}
