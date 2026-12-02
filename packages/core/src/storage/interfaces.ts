import type { IPipelineStoragePort } from '../domain/qso/pipeline'
import type {
  QsoPageResult,
  QsoQueryFilter,
  QuarantineRecord,
  SourceConfig,
  StandardQsoRecord,
  SyncCursor
} from '../domain/qso/types'

export type QsoExportFilter = Omit<QsoQueryFilter, 'page' | 'pageSize'>

export interface IQsoStorage extends IPipelineStoragePort {
  // === qso_logs ===
  getById(id: string): Promise<StandardQsoRecord | undefined>
  deleteById(id: string): Promise<boolean>
  deleteByFilter(filter: QsoExportFilter): Promise<number>
  queryPage(filter: QsoQueryFilter): Promise<QsoPageResult>
  queryAllForExport(filter: QsoExportFilter): Promise<StandardQsoRecord[]>
  listByCallsign(toCallsign: string, filter?: QsoExportFilter): Promise<StandardQsoRecord[]>
  countAll(filter?: QsoExportFilter): Promise<number>
  getDistinctFromCallsigns(): Promise<string[]>

  // === sources ===
  listSources(): Promise<SourceConfig[]>
  getSource(id: string): Promise<SourceConfig | undefined>
  putSource(source: SourceConfig): Promise<void>
  deleteSource(id: string): Promise<void>

  // === sync_cursors ===
  getSyncCursor(sourceId: string): Promise<SyncCursor | undefined>
  putSyncCursor(cursor: SyncCursor): Promise<void>
  deleteSyncCursor(sourceId: string): Promise<void>

  // === quarantine_logs ===
  listQuarantine(limit?: number): Promise<QuarantineRecord[]>
  countQuarantine(): Promise<number>
  clearQuarantine(): Promise<void>

  // === meta ===
  getMeta<T = unknown>(key: string): Promise<T | undefined>
  setMeta<T = unknown>(key: string, value: T): Promise<void>
  deleteMeta(key: string): Promise<void>
  acquireLease?(key: string, ownerId: string, ttlMs: number, nowMs: number): Promise<boolean>

  // === lifecycle ===
  close(): Promise<void>
}
