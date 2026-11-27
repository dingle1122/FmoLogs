import type { SourceConnectionManager } from '../connection/connectionManager'
import { CoreError } from '../domain/qso/errors'
import { ingestQsoBatch } from '../domain/qso/pipeline'
import type { IngestBatchResult, SourceConfig } from '../domain/qso/types'
import type { CoreEventBus } from '../engine/eventBus'
import type { PluginRegistry } from '../plugins/registry'
import type { IQsoStorage } from '../storage/interfaces'

export interface SyncSourceOptions {
  fullSync?: boolean
  nowMs?: number
}

export class SyncOrchestrator {
  private readonly inFlight = new Map<string, Promise<IngestBatchResult>>()

  constructor(
    private readonly storage: IQsoStorage,
    private readonly connectionManager: SourceConnectionManager,
    private readonly registry: PluginRegistry,
    private readonly events: CoreEventBus,
    private readonly onDataChanged: (kind: 'single' | 'batch', affectedCallsigns: string[]) => void
  ) {}

  isSyncing(sourceId: string): boolean {
    return this.inFlight.has(sourceId)
  }

  async syncSource(
    source: SourceConfig,
    options: SyncSourceOptions = {}
  ): Promise<IngestBatchResult> {
    const existing = this.inFlight.get(source.id)
    if (existing) {
      return existing
    }

    const task = this.executeSync(source, options).finally(() => {
      this.inFlight.delete(source.id)
    })
    this.inFlight.set(source.id, task)
    return task
  }

  private async executeSync(
    source: SourceConfig,
    options: SyncSourceOptions
  ): Promise<IngestBatchResult> {
    this.events.emit('sync:progress', {
      sourceId: source.id,
      stage: 'connecting',
      current: 0,
      total: 0,
      message: '正在连接数据源...'
    })

    try {
      const client = await this.connectionManager.ensureClient(source)
      if (!client) {
        throw new CoreError('ERR_PLUGIN_NOT_FOUND', { type: source.type })
      }
      if (!client.capabilities.qsoSync || typeof client.pullQsoLogs !== 'function') {
        throw new CoreError('ERR_SYNC_UNSUPPORTED', { sourceId: source.id })
      }

      const cursorRecord = options.fullSync
        ? undefined
        : await this.storage.getSyncCursor(source.id)

      this.events.emit('sync:progress', {
        sourceId: source.id,
        stage: 'fetching',
        current: 0,
        total: 0,
        message: '正在拉取通联日志...'
      })

      const pulled = await client.pullQsoLogs({
        source,
        cursor: cursorRecord?.cursor,
        fullSync: options.fullSync,
        onProgress: (current, total, message) => {
          this.events.emit('sync:progress', {
            sourceId: source.id,
            stage: 'fetching',
            current,
            total,
            message
          })
        }
      })

      this.events.emit('sync:progress', {
        sourceId: source.id,
        stage: 'ingesting',
        current: 0,
        total: pulled.records.length,
        message: `正在入库 ${pulled.records.length} 条记录...`
      })

      const nowMs = options.nowMs ?? Date.now()
      const result = await ingestQsoBatch(
        this.storage,
        pulled.records,
        {
          sourceType: source.type,
          sourceUid: pulled.sourceUid ?? source.uid,
          sourceAddressId: source.id,
          dedupPolicy: pulled.dedupPolicy,
          nowMs,
          nowSeconds: Math.floor(nowMs / 1000)
        },
        this.registry.dedupPolicies
      )

      if (pulled.nextCursor) {
        await this.storage.putSyncCursor({
          sourceId: source.id,
          cursor: pulled.nextCursor,
          updatedAt: nowMs
        })
      }

      if (result.inserted + result.updated + result.upgraded > 0) {
        this.onDataChanged('batch', result.affectedCallsigns)
      }

      this.events.emit('sync:progress', {
        sourceId: source.id,
        stage: 'done',
        current: pulled.records.length,
        total: pulled.records.length,
        message: '同步完成'
      })

      this.events.emit('sync:finished', {
        sourceId: source.id,
        inserted: result.inserted,
        updated: result.updated,
        upgraded: result.upgraded,
        quarantined: result.quarantined,
        ambiguous: result.ambiguous
      })

      return result
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.events.emit('sync:progress', {
        sourceId: source.id,
        stage: 'error',
        current: 0,
        total: 0,
        message
      })
      this.events.emit('sync:finished', {
        sourceId: source.id,
        inserted: 0,
        updated: 0,
        upgraded: 0,
        quarantined: 0,
        ambiguous: 0,
        error: message
      })
      throw err
    }
  }
}
