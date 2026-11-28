import { FmoSourceClient } from '@fmologs/adapter-fmo'
import type { EngineHostHooks } from '@fmologs/qso-core'
import { createHostHooks } from './hostHooks'
import { buildWebSocketUrl, normalizeWebSocketEndpoint } from '@/utils/urlUtils'

const pooledClients = new Map<string, FmoSourceClient>()
let sharedHooks: EngineHostHooks | null = null

function getSharedHooks(): EngineHostHooks {
  if (!sharedHooks) {
    sharedHooks = createHostHooks()
  }
  return sharedHooks
}

function resolvePoolKey(addressOrUrl: string, fallbackProtocol = 'ws'): {
  key: string
  host: string
  protocol: string
} {
  const endpoint = normalizeWebSocketEndpoint(addressOrUrl, fallbackProtocol)
  const key = buildWebSocketUrl(endpoint.host, '/ws', endpoint.protocol)
  return { key, host: endpoint.host, protocol: endpoint.protocol }
}

/**
 * 获取或创建指定 FMO 主机的持久化 FmoSourceClient（全局共享单条 /ws 长连接 + 按 key 串行队列）。
 */
export function getPooledFmoClient(
  addressOrUrl: string,
  fallbackProtocol = 'ws'
): FmoSourceClient {
  const { key, host, protocol } = resolvePoolKey(addressOrUrl, fallbackProtocol)
  let client = pooledClients.get(key)
  if (!client) {
    const now = Date.now()
    client = new FmoSourceClient(
      {
        id: `rpc:${key}`,
        type: 'fmo',
        name: host,
        enabled: true,
        config: { host, protocol },
        createdAt: now,
        updatedAt: now
      },
      getSharedHooks()
    )
    pooledClients.set(key, client)
  }
  return client
}

/**
 * 确保到指定 FMO 主机的持久化 /ws 连接已建立（不会重复新建临时连接）。
 */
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

/**
 * 通过共享持久化 FmoSourceClient 发送 FMO /ws RPC 请求（同 key 串行排队，彻底消除一次一连）。
 */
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
  const { key } = resolvePoolKey(addressOrUrl, fallbackProtocol)
  const client = pooledClients.get(key)
  if (client) {
    pooledClients.delete(key)
    client.dispose()
  }
}

export function disposeAllPooledFmoClients(): void {
  for (const client of pooledClients.values()) {
    client.dispose()
  }
  pooledClients.clear()
}
