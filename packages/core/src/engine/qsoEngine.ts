import { SourceConnectionManager } from '../connection/connectionManager'
import { IncrementalStatsTracker } from '../domain/qso/analytics'
import { CoreError } from '../domain/qso/errors'
import { ingestQsoBatch } from '../domain/qso/pipeline'
import { SourceConfigSchema } from '../domain/qso/schema'
import type {
  IngestBatchResult,
  IngestContext,
  MigrationState,
  QsoPageResult,
  QsoQueryFilter,
  QsoStatsSummary,
  RawQsoInput,
  SourceConfig,
  StandardQsoRecord
} from '../domain/qso/types'
import { createAdifPlugin } from '../plugins/adif/adifPlugin'
import {
  buildManualQsoRawInput,
  createManualPlugin,
  type ManualQsoEntryInput
} from '../plugins/manual/manualPlugin'
import { PluginRegistry } from '../plugins/registry'
import type { EngineHostHooks, IQsoPlugin, ISourceClient } from '../plugins/types'
import { DexieQsoStorage } from '../storage/dexie/DexieQsoStorage'
import type { IQsoStorage, QsoExportFilter } from '../storage/interfaces'
import {
  runAutoMigration,
  type AutoMigrationResult,
  type AutoMigratorOptions
} from '../storage/migrations/autoMigrator'
import { SyncOrchestrator, type SyncSourceOptions } from '../sync/syncOrchestrator'
import { CoreEventBus } from './eventBus'
import { SpeakingWindowTracker } from './speakingTracker'

export interface QsoEngineOptions {
  storage?: IQsoStorage
  dbName?: string
  hooks?: EngineHostHooks
  autoRegisterBuiltins?: boolean
}

export interface ExportRunResult {
  exporterId: string
  extension: string
  mimeType: string
  recordCount: number
  data: Uint8Array | string
}

const DEFAULT_HOST_HOOKS: EngineHostHooks = {
  httpFetch: (input, init) => fetch(input, init),
  async downloadBinary(url: string) {
    const res = await fetch(url)
    if (!res.ok) {
      throw new CoreError('ERR_HTTP_DOWNLOAD_FAILED', { status: res.status, url })
    }
    const buf = new Uint8Array(await res.arrayBuffer())
    const headers: Record<string, string> = {}
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v
    })
    return { data: buf, headers }
  },
  async saveFile() {
    throw new CoreError('ERR_HOST_HOOK_MISSING', { hook: 'saveFile' })
  }
}

export class QsoEngine {
  readonly storage: IQsoStorage
  readonly events = new CoreEventBus()
  readonly registry = new PluginRegistry()
  readonly connections: SourceConnectionManager
  readonly sync: SyncOrchestrator
  readonly speaking = new SpeakingWindowTracker()
  readonly hooks: EngineHostHooks

  private readonly statsTracker = new IncrementalStatsTracker()
  private revision = 0
  private migrationState: MigrationState = {
    status: 'idle',
    processed: 0,
    total: 0,
    quarantined: 0
  }

  constructor(options: QsoEngineOptions = {}) {
    this.storage = options.storage ?? new DexieQsoStorage(options.dbName)
    this.hooks = options.hooks ?? DEFAULT_HOST_HOOKS
    this.connections = new SourceConnectionManager(this.registry, this.events, this.hooks)
    this.sync = new SyncOrchestrator(
      this.storage,
      this.connections,
      this.registry,
      this.events,
      (kind, affectedCallsigns) => this.bumpRevisionAndEmit(kind, affectedCallsigns)
    )

    // 实时发言事件自动同步到 1h 窗口追踪器
    this.events.on('realtime:speaking', (ev) => {
      this.speaking.record(ev)
    })

    if (options.autoRegisterBuiltins !== false) {
      this.use(createAdifPlugin())
      this.use(createManualPlugin())
    }
  }

  use(plugin: IQsoPlugin): this {
    this.registry.use(plugin)
    return this
  }

  getMigrationState(): MigrationState {
    return { ...this.migrationState }
  }

  async init(migratorOptions?: AutoMigratorOptions): Promise<AutoMigrationResult> {
    const result = await runAutoMigration(this.storage, {
      ...migratorOptions,
      onProgress: (state) => {
        this.migrationState = { ...state }
        migratorOptions?.onProgress?.(state)
      }
    })

    if (!result.skipped && result.migratedRecords > 0) {
      this.bumpRevisionAndEmit('migrate', [])
    }

    const sources = await this.storage.listSources()
    await this.connections.syncSources(sources)
    return result
  }

  // === Commands ===

  async ingest(rawRecords: RawQsoInput[], ctx: IngestContext): Promise<IngestBatchResult> {
    const res = await ingestQsoBatch(this.storage, rawRecords, ctx, this.registry.dedupPolicies)
    const changedCount = res.inserted + res.updated + res.upgraded
    if (changedCount > 0) {
      const kind = rawRecords.length === 1 && res.inserted === 1 ? 'single' : 'batch'
      this.revision++
      if (kind === 'single' && res.lastRecord) {
        this.statsTracker.applySingle(res.lastRecord, this.revision, ctx.nowSeconds)
      }
      this.events.emit('qso:changed', {
        revision: this.revision,
        kind,
        affectedCallsigns: res.affectedCallsigns,
        record: res.lastRecord
      })
    }
    return res
  }

  async deleteRecord(id: string): Promise<boolean> {
    const existing = await this.storage.getById(id)
    if (!existing) return false
    const ok = await this.storage.deleteById(id)
    if (ok) {
      this.bumpRevisionAndEmit('delete', [existing.fromCallsign])
    }
    return ok
  }

  async deleteByFilter(filter: QsoExportFilter): Promise<number> {
    const deleted = await this.storage.deleteByFilter(filter)
    if (deleted > 0) {
      this.bumpRevisionAndEmit('delete', filter.fromCallsigns ?? [])
    }
    return deleted
  }

  async upsertSource(source: SourceConfig): Promise<SourceConfig> {
    SourceConfigSchema.parse(source)
    await this.storage.putSource(source)
    await this.connections.ensureClient(source)
    return source
  }

  async removeSource(sourceId: string): Promise<void> {
    await this.connections.disposeClient(sourceId)
    await this.storage.deleteSource(sourceId)
    await this.storage.deleteSyncCursor(sourceId)
    this.speaking.clearSource(sourceId)
  }

  async addManualRecord(
    entry: ManualQsoEntryInput,
    options?: { sourceAddressId?: string; nowMs?: number }
  ): Promise<IngestBatchResult> {
    const nowMs = options?.nowMs ?? Date.now()
    return this.ingest([buildManualQsoRawInput(entry)], {
      sourceType: 'manual',
      dedupPolicy: 'exact-event',
      sourceAddressId: options?.sourceAddressId,
      nowMs,
      nowSeconds: Math.floor(nowMs / 1000)
    })
  }

  async syncSource(sourceId: string, options?: SyncSourceOptions): Promise<IngestBatchResult> {
    const source = await this.storage.getSource(sourceId)
    if (!source) {
      throw new CoreError('ERR_SOURCE_NOT_FOUND', { sourceId })
    }
    return this.sync.syncSource(source, options)
  }

  getSourceClient(sourceId: string): ISourceClient | undefined {
    return this.connections.getClient(sourceId)
  }

  // === Queries ===

  async queryPage(filter: QsoQueryFilter): Promise<QsoPageResult> {
    return this.storage.queryPage(filter)
  }

  async listByCallsign(toCallsign: string, filter?: QsoExportFilter): Promise<StandardQsoRecord[]> {
    return this.storage.listByCallsign(toCallsign, filter)
  }

  async listSources(): Promise<SourceConfig[]> {
    return this.storage.listSources()
  }

  async getStats(
    filter: QsoExportFilter = {},
    nowSeconds = Math.floor(Date.now() / 1000)
  ): Promise<QsoStatsSummary> {
    const isUnfiltered =
      (!filter.fromCallsigns || filter.fromCallsigns.length === 0) &&
      (!filter.sourceIds || filter.sourceIds.length === 0) &&
      !filter.keyword &&
      !filter.startUtcDate &&
      !filter.endUtcDate

    if (isUnfiltered && this.statsTracker.getRevision() === this.revision) {
      const snap = this.statsTracker.getSnapshot()
      const today = new Date(nowSeconds * 1000).toISOString().slice(0, 10)
      if (snap.todayUtcDate === today) {
        return snap
      }
    }

    const targetRevision = this.revision
    const records = await this.storage.queryAllForExport(filter)
    if (isUnfiltered && targetRevision === this.revision) {
      return this.statsTracker.rebuild(records, targetRevision, nowSeconds)
    }

    const scopedTracker = new IncrementalStatsTracker()
    return scopedTracker.rebuild(records, targetRevision, nowSeconds)
  }

  // === Import / Export Services ===

  async importData(
    importerId: string,
    input: Uint8Array | ArrayBuffer | string,
    options?: {
      sourceAddressId?: string
      sourceUid?: string
      nowMs?: number
      importerOptions?: Record<string, unknown>
    }
  ): Promise<IngestBatchResult> {
    const importer = this.registry.getImporter(importerId)
    if (!importer) {
      throw new CoreError('ERR_IMPORTER_NOT_FOUND', { importerId })
    }
    const chunks = await importer.parse(input, options?.importerOptions)
    let inserted = 0
    let updated = 0
    let upgraded = 0
    let quarantined = 0
    let ambiguous = 0
    let totalProcessed = 0
    const affected = new Set<string>()
    let lastRecord: StandardQsoRecord | undefined

    for (const chunk of chunks) {
      const res = await this.ingest(chunk.records, {
        sourceType: chunk.sourceType,
        dedupPolicy: chunk.dedupPolicy,
        sourceAddressId: options?.sourceAddressId,
        sourceUid: options?.sourceUid,
        nowMs: options?.nowMs,
        nowSeconds: options?.nowMs ? Math.floor(options.nowMs / 1000) : undefined
      })
      inserted += res.inserted
      updated += res.updated
      upgraded += res.upgraded
      quarantined += res.quarantined
      ambiguous += res.ambiguous
      totalProcessed += res.totalProcessed
      for (const c of res.affectedCallsigns) affected.add(c)
      if (res.lastRecord) lastRecord = res.lastRecord
    }

    return {
      inserted,
      updated,
      upgraded,
      quarantined,
      ambiguous,
      totalProcessed,
      affectedCallsigns: Array.from(affected),
      lastRecord
    }
  }

  readonly exportService = {
    run: async (
      exporterId: string,
      queryFilter: QsoExportFilter = {},
      options?: Record<string, unknown>
    ): Promise<ExportRunResult> => {
      const exporter = this.registry.getExporter(exporterId)
      if (!exporter) {
        throw new CoreError('ERR_EXPORTER_NOT_FOUND', { exporterId })
      }
      const records = await this.storage.queryAllForExport(queryFilter)
      const data = await exporter.export(records, options)
      return {
        exporterId: exporter.id,
        extension: exporter.extension,
        mimeType: exporter.mimeType,
        recordCount: records.length,
        data
      }
    }
  }

  async dispose(): Promise<void> {
    await this.connections.disposeAll()
    this.events.clear()
    await this.storage.close()
  }

  private bumpRevisionAndEmit(
    kind: 'single' | 'batch' | 'delete' | 'migrate',
    affectedCallsigns: string[],
    record?: StandardQsoRecord
  ): void {
    this.revision++
    this.events.emit('qso:changed', {
      revision: this.revision,
      kind,
      affectedCallsigns,
      record
    })
  }
}
