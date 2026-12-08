export type BuiltinSourceType =
  | 'fmo'
  | 'passport'
  | 'mmdvm'
  | 'reddv'
  | 'manual'
  | 'adif'
  | 'file'
  | 'legacy'
export type SourceType = BuiltinSourceType | (string & {})

export type DedupPolicyId =
  | 'daily-per-device'
  | 'exact-event'
  | 'stable-external-id'
  | (string & {})

export interface StandardQsoRecord {
  /** 稳定代理主键（ULID/UUID），首次创建生成后永不改变 */
  id: string
  /** 唯一业务去重键（受 &dedupKey 唯一索引约束） */
  dedupKey: string
  /** 跨层级升级/防重匹配键（非唯一索引） */
  matchKey: string
  dedupPolicy: DedupPolicyId

  // === 核心通联业务字段（平台无关） ===
  /** UTC Unix 秒级整数，范围 [1, 2147483647]，且 <= now + 120s */
  timestamp: number
  /** UTC 日期 'YYYY-MM-DD'（派生索引字段） */
  utcDate: string
  /** 本台/发起方呼号（trim + 大写，必填非空） */
  fromCallsign: string
  /** 对方呼号（trim + 大写，必填非空） */
  toCallsign: string
  fromGrid: string
  toGrid: string
  /** 标准频率，单位为真实赫兹 Hz（整数，如 145450000 表示 145.4500 MHz）；无值时为 null */
  freqHz: number | null
  mode: string
  relayName: string
  relayAdmin: string
  comment: string

  // === 来源溯源 ===
  sourceType: SourceType
  /** 记录所有合并过的来源类型，如 ['legacy', 'fmo'] */
  sourceTypes: SourceType[]
  /** 设备/平台用户唯一标识（如 FMO userInfo.uid） */
  sourceUid?: string
  /** 上游记录 ID（如 FMO logId，仅溯源不参与主键） */
  sourceRecordId?: string
  /** 同步过该条记录的数据源配置 ID 列表 */
  sourceAddressIds: string[]
  /** 平台扩展字段（如 MMDVM TG/Slot、REDDV 房间等） */
  rawExt?: Record<string, unknown>

  createdAt: number
  updatedAt: number
}

export interface SourceConfig {
  id: string
  type: SourceType
  name: string
  enabled: boolean
  /** 设备/平台唯一 ID（如 FMO uid） */
  uid?: string
  /** 平台专属连接配置 */
  config: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

export interface SyncCursor {
  sourceId: string
  cursor: Record<string, unknown>
  updatedAt: number
}

export interface QuarantineRecord {
  id?: number
  sourceType: SourceType
  sourceId?: string
  reason: string
  reasonCode: QuarantineReasonCode
  rawPayload: unknown
  createdAt: number
}

export type QuarantineReasonCode =
  | 'INVALID_TIMESTAMP'
  | 'FUTURE_TIMESTAMP'
  | 'MISSING_CALLSIGN'
  | 'SCHEMA_INVALID'

export interface RawQsoInput {
  timestamp: unknown
  fromCallsign: unknown
  toCallsign: unknown
  fromGrid?: unknown
  toGrid?: unknown
  freqHz?: unknown
  mode?: unknown
  relayName?: unknown
  relayAdmin?: unknown
  comment?: unknown
  toComment?: unknown
  sourceRecordId?: unknown
  rawExt?: Record<string, unknown>
}

export interface NormalizedQsoInput {
  timestamp: number
  utcDate: string
  fromCallsign: string
  toCallsign: string
  fromGrid: string
  toGrid: string
  freqHz: number | null
  mode: string
  relayName: string
  relayAdmin: string
  comment: string
  sourceRecordId?: string
  rawExt?: Record<string, unknown>
}

export interface IngestContext {
  sourceType: SourceType
  sourceUid?: string
  sourceAddressId?: string
  dedupPolicy?: DedupPolicyId
  nowSeconds?: number
  nowMs?: number
  futureToleranceSeconds?: number
}

export interface IngestBatchResult {
  inserted: number
  updated: number
  upgraded: number
  quarantined: number
  ambiguous: number
  totalProcessed: number
  affectedCallsigns: string[]
  lastRecord?: StandardQsoRecord
}

export interface QsoQueryFilter {
  fromCallsigns?: string[]
  sourceIds?: string[]
  keyword?: string
  startUtcDate?: string
  endUtcDate?: string
  page: number
  pageSize: number
}

export interface QsoRecordWithDailyIndex extends StandardQsoRecord {
  dailyIndex: number
}

export interface QsoPageResult {
  items: QsoRecordWithDailyIndex[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface TopCallsignItem {
  callsign: string
  count: number
  lastTimestamp: number
  lastGrid: string
  lastRelayName: string
}

export interface OldFriendItem {
  callsign: string
  count: number
  firstTimestamp: number
  lastTimestamp: number
  todayCount: number
  lastGrid: string
  lastRelayName: string
}

export interface QsoStatsSummary {
  revision: number
  totalCount: number
  todayCount: number
  uniqueCallsigns: number
  todayUtcDate: string
  top20: TopCallsignItem[]
  oldFriends: OldFriendItem[]
}

export interface IDedupPolicy {
  readonly id: DedupPolicyId
  buildDedupKey(record: NormalizedQsoInput, ctx: IngestContext): string
  buildMatchKey(record: NormalizedQsoInput): string
}

export type MigrationStatus = 'idle' | 'running' | 'done' | 'error'

export interface MigrationState {
  status: MigrationStatus
  processed: number
  total: number
  quarantined: number
  error?: string
}

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'disconnected'

export interface ConnectionSnapshot {
  sourceId: string
  type: SourceType
  status: ConnectionStatus
  lastError?: string
  updatedAt: number
}

export interface SourceCapabilities {
  qsoSync: boolean
  realtimeEvents: boolean
  stationControl: boolean
  messaging: boolean
  audioStream: boolean
  deviceConfig: boolean
  manualEntry: boolean
}
