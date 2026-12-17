export const QSO_CORE_VERSION = '2.0.0'

// Domain: Grid
export {
  normalizeGrid,
  validateGrid,
  type GridErrorCode,
  type GridValidation
} from './domain/qso/gridValidator'

// Domain: Types, Errors & Schema
export * from './domain/qso/types'
export { CoreError, isCoreError, type CoreErrorCode } from './domain/qso/errors'
export {
  DEFAULT_FUTURE_TOLERANCE_SECONDS,
  MAX_UNIX_TIMESTAMP_32,
  SourceConfigSchema,
  StandardQsoRecordSchema
} from './domain/qso/schema'

// Domain: Dedup Policies
export {
  DedupPolicyRegistry,
  dailyPerDevicePolicy,
  defaultDedupPolicyRegistry,
  exactEventPolicy,
  stableExternalIdPolicy
} from './domain/qso/dedupPolicies'

// Domain: Normalizer & Pipeline
export {
  convertLegacyFmoFreqToHz,
  formatUtcDate,
  normalizeCallsign,
  normalizeFreqHz,
  normalizeRawQso,
  normalizeTrimText,
  normalizeUpperText,
  type NormalizeResult
} from './domain/qso/normalizer'
export {
  generateRecordId,
  ingestQsoBatch,
  mergeQsoRecord,
  type IPipelineStoragePort
} from './domain/qso/pipeline'

// Domain: Analytics
export {
  IncrementalStatsTracker,
  computeDailyIndexMap,
  type DailyIndexComparable
} from './domain/qso/analytics'

// Engine: EventBus, SpeakingTracker & QsoEngine
export {
  CoreEventBus,
  type CoreEventMap,
  type CoreEventName,
  type QsoChangedEvent,
  type RealtimeHistoryEvent,
  type RealtimeMessageSummaryEvent,
  type RealtimeSpeakingEvent,
  type RealtimeStampEvent,
  type RealtimeStationEvent,
  type RealtimeStationImportEvent,
  type SyncFinishedEvent,
  type SyncProgressEvent
} from './engine/eventBus'
export { SpeakingWindowTracker, type SpeakingHistoryItem } from './engine/speakingTracker'
export { QsoEngine, type ExportRunResult, type QsoEngineOptions } from './engine/qsoEngine'

// Connection & Sync
export { SourceConnectionManager } from './connection/connectionManager'
export { SyncOrchestrator, type SyncSourceOptions } from './sync/syncOrchestrator'
export { PluginRegistry } from './plugins/registry'

// Storage
export type { IQsoStorage, QsoExportFilter } from './storage/interfaces'
export { FMOLOGS_V2_DB_NAME, FmoLogsV2Db, type MetaEntry } from './storage/dexie/FmoLogsV2Db'
export { DexieQsoStorage } from './storage/dexie/DexieQsoStorage'
export {
  LEGACY_LOGS_DB_NAME,
  LEGACY_STORAGE_DB_NAME,
  LEGACY_STORAGE_STORE_NAME,
  META_MIGRATED_FROM_V1,
  META_MIGRATION_LOCK,
  acquireMigrationLease,
  createIndexedDbLegacyReader,
  releaseMigrationLease,
  runAutoMigration,
  type AutoMigrationResult,
  type AutoMigratorOptions,
  type LegacyAddressItem,
  type LegacyAddressStorage,
  type LegacyDbReader,
  type MigrationLease
} from './storage/migrations/autoMigrator'

// Plugins & Builtin ADIF
export type {
  EngineHostHooks,
  IQsoExporter,
  IQsoImporter,
  IQsoPlugin,
  ISourceClient,
  ISourceDeviceConfigCapability,
  ISourceMessagingCapability,
  ISourceStationControlCapability,
  NativeEventsBridge,
  ParsedImportChunk,
  PluginRegisterApi,
  SourceBackupDownloadResult,
  SourceBackupProgress,
  SourceClientFactory,
  SourceCoordinate,
  SourceMessageDetail,
  SourceMessageSummary,
  SourceRealtimeEvent,
  SourceStationItem,
  SyncPullContext,
  SyncPullResult
} from './plugins/types'
export { AdifFormatter, AdifParser, type SimpleAdif } from './plugins/adif/adifCodec'
export {
  adifExporter,
  adifImporter,
  createAdifPlugin,
  getBandFromFreqHz,
  parseAdifDateTime
} from './plugins/adif/adifPlugin'
export {
  MANUAL_CAPABILITIES,
  ManualSourceClient,
  buildManualQsoRawInput,
  createManualPlugin,
  type ManualQsoEntryInput
} from './plugins/manual/manualPlugin'
