import {
  FmoDeviceConfigCapability,
  FmoMessagingCapability,
  FmoSourceClient,
  FmoStationControl
} from '@fmologs/adapter-fmo'
import type { EngineHostHooks } from '@fmologs/qso-core'
import { getBridge } from './engineInstance'
import { createHostHooks } from './hostHooks'
import { buildWebSocketUrl, normalizeWebSocketEndpoint } from '@/utils/urlUtils'

const fallbackClients = new Map<string, FmoSourceClient>()
let fallbackHooks: EngineHostHooks | null = null

function getFallbackHooks(): EngineHostHooks {
  if (!fallbackHooks) {
    fallbackHooks = createHostHooks()
  }
  return fallbackHooks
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
 * 优先直接复用 QsoEngine 连接池（engine.connections）中已注册数据源的 FmoSourceClient；
 * 仅对尚未保存进数据源列表的临时地址（例如“添加地址”表单验证阶段）使用按主机复用的后备客户端。
 */
export function getPooledFmoClient(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): FmoSourceClient {
  const { key, host, protocol } = resolveEndpoint(addressOrUrl, fallbackProtocol)

  // 1. 优先复用 engine.connections 中对应主机的 FmoSourceClient
  try {
    const bridge = getBridge()
    for (const client of bridge.engine.connections.listClients()) {
      if (client instanceof FmoSourceClient && client.endpoints.wsUrl === key) {
        // 如果之前存在同主机临时后备客户端，释放之，彻底保证单主机仅一条 /ws 连接
        const stale = fallbackClients.get(key)
        if (stale && stale !== client) {
          fallbackClients.delete(key)
          stale.dispose()
        }
        return client
      }
    }
  } catch {
    /* ignore if bridge not ready */
  }

  // 2. 未注册主机的临时连接（按规范化 URL 复用）
  let client = fallbackClients.get(key)
  if (!client) {
    const now = Date.now()
    client = new FmoSourceClient(
      {
        id: `probe:${key}`,
        type: 'fmo',
        name: host,
        enabled: true,
        config: { host, protocol },
        createdAt: now,
        updatedAt: now
      },
      getFallbackHooks()
    )
    fallbackClients.set(key, client)
  }
  return client
}

export function getFmoDeviceConfig(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): FmoDeviceConfigCapability {
  return new FmoDeviceConfigCapability(getPooledFmoClient(addressOrUrl, fallbackProtocol))
}

export function getFmoStationControl(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): FmoStationControl {
  return new FmoStationControl(getPooledFmoClient(addressOrUrl, fallbackProtocol))
}

export function getFmoMessaging(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): FmoMessagingCapability {
  return new FmoMessagingCapability(getPooledFmoClient(addressOrUrl, fallbackProtocol))
}

export async function ensureFmoRpcConnected(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): Promise<boolean> {
  if (!addressOrUrl || !addressOrUrl.trim()) return false
  try {
    const client = getPooledFmoClient(addressOrUrl, fallbackProtocol)
    await client.connectRpc()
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
  return client.request<T>(type, subType, data, timeoutMs)
}

export function disposePooledFmoClient(addressOrUrl: string, fallbackProtocol = 'ws'): void {
  const { key } = resolveEndpoint(addressOrUrl, fallbackProtocol)
  const client = fallbackClients.get(key)
  if (client) {
    fallbackClients.delete(key)
    client.dispose()
  }
}

export function disposeAllPooledFmoClients(): void {
  for (const client of fallbackClients.values()) {
    client.dispose()
  }
  fallbackClients.clear()
}
