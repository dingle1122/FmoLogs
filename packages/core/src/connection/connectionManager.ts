import type { ConnectionSnapshot, SourceConfig } from '../domain/qso/types'
import type { CoreEventBus } from '../engine/eventBus'
import type { PluginRegistry } from '../plugins/registry'
import type { EngineHostHooks, ISourceClient } from '../plugins/types'

interface ManagedClientEntry {
  client: ISourceClient
  configSignature: string
  unsubscribeState: () => void
}

const NON_CONNECTION_CONFIG_KEYS = new Set(['userInfo', 'numId', 'callsign'])

function stableSerialize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(stableSerialize)
  const obj = value as Record<string, unknown>
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] !== undefined) {
      sorted[key] = stableSerialize(obj[key])
    }
  }
  return sorted
}

function buildConfigSignature(source: SourceConfig): string {
  const cfg = source.config ?? {}
  const connectionCfg: Record<string, unknown> = {}
  for (const key of Object.keys(cfg).sort()) {
    if (NON_CONNECTION_CONFIG_KEYS.has(key)) continue
    const val = cfg[key]
    if (val !== undefined) {
      connectionCfg[key] = stableSerialize(val)
    }
  }
  if (typeof connectionCfg.host === 'string' && connectionCfg.protocol === undefined) {
    connectionCfg.protocol = 'ws'
  }
  return JSON.stringify({
    type: source.type,
    enabled: source.enabled,
    config: connectionCfg
  })
}

/**
 * 按 sourceId 单例化管理所有数据源客户端连接池。
 * 配置变更、停用或删除时自动 dispose() 旧客户端并按需重建。
 */
export class SourceConnectionManager {
  private readonly pool = new Map<string, ManagedClientEntry>()
  private readonly opQueueById = new Map<string, Promise<void>>()

  constructor(
    private readonly registry: PluginRegistry,
    private readonly events: CoreEventBus,
    private readonly hooks: EngineHostHooks
  ) {}

  private runSerialized<T>(sourceId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.opQueueById.get(sourceId) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    const marker = next.then(
      () => undefined,
      () => undefined
    )
    this.opQueueById.set(sourceId, marker)
    void marker.then(() => {
      if (this.opQueueById.get(sourceId) === marker) {
        this.opQueueById.delete(sourceId)
      }
    })
    return next
  }

  getClient(sourceId: string): ISourceClient | undefined {
    return this.pool.get(sourceId)?.client
  }

  findClientByEndpoint(endpointKey: string): ISourceClient | undefined {
    for (const entry of this.pool.values()) {
      if (entry.client.endpointKey === endpointKey) {
        return entry.client
      }
    }
    return undefined
  }

  createTransientClient(source: SourceConfig): ISourceClient | null {
    const factory = this.registry.getSourceClientFactory(source.type)
    if (!factory) return null
    return factory.create(source, this.hooks)
  }

  listClients(): ISourceClient[] {
    return Array.from(this.pool.values()).map((entry) => entry.client)
  }

  getSnapshot(sourceId: string): ConnectionSnapshot | undefined {
    return this.pool.get(sourceId)?.client.getState()
  }

  listSnapshots(): ConnectionSnapshot[] {
    return Array.from(this.pool.values()).map((entry) => entry.client.getState())
  }

  async ensureClient(source: SourceConfig): Promise<ISourceClient | null> {
    return this.runSerialized(source.id, () => this.ensureClientUnlocked(source))
  }

  private async ensureClientUnlocked(source: SourceConfig): Promise<ISourceClient | null> {
    if (!source.enabled) {
      await this.disposeClientUnlocked(source.id)
      return null
    }

    const signature = buildConfigSignature(source)
    const existing = this.pool.get(source.id)
    if (existing && existing.configSignature === signature) {
      return existing.client
    }

    if (existing) {
      await this.disposeClientUnlocked(source.id)
    }

    const factory = this.registry.getSourceClientFactory(source.type)
    if (!factory) {
      return null
    }

    const client = factory.create(source, this.hooks)
    const unsubscribeState = client.onStateChange((snapshot) => {
      this.events.emit('connection:state', snapshot)
    })

    this.pool.set(source.id, {
      client,
      configSignature: signature,
      unsubscribeState
    })

    this.events.emit('connection:state', client.getState())
    return client
  }

  async syncSources(sources: SourceConfig[]): Promise<void> {
    const activeIds = new Set<string>()
    for (const source of sources) {
      if (source.enabled) {
        activeIds.add(source.id)
        await this.ensureClient(source)
      } else {
        await this.disposeClient(source.id)
      }
    }

    for (const existingId of Array.from(this.pool.keys())) {
      if (!activeIds.has(existingId)) {
        await this.disposeClient(existingId)
      }
    }
  }

  async connectSource(source: SourceConfig): Promise<ISourceClient | null> {
    const client = await this.ensureClient(source)
    if (!client) return null
    await client.connect()
    return client
  }

  async disconnectSource(sourceId: string): Promise<void> {
    const entry = this.pool.get(sourceId)
    if (!entry) return
    await entry.client.disconnect()
  }

  async disposeClient(sourceId: string): Promise<void> {
    return this.runSerialized(sourceId, () => this.disposeClientUnlocked(sourceId))
  }

  private async disposeClientUnlocked(sourceId: string): Promise<void> {
    const entry = this.pool.get(sourceId)
    if (!entry) return
    this.pool.delete(sourceId)
    entry.unsubscribeState()
    try {
      await entry.client.dispose()
    } catch (err) {
      console.warn(`[SourceConnectionManager] dispose failed for ${sourceId}:`, err)
    }
  }

  async probeAllHealth(): Promise<void> {
    const tasks: Promise<void>[] = []
    for (const entry of this.pool.values()) {
      if (typeof entry.client.probeHealth === 'function') {
        tasks.push(entry.client.probeHealth().catch(() => {}))
      }
    }
    await Promise.all(tasks)
  }

  async disposeAll(): Promise<void> {
    const ids = Array.from(this.pool.keys())
    for (const id of ids) {
      await this.disposeClient(id)
    }
  }
}
