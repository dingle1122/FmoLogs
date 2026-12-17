import type {
  ConnectionSnapshot,
  DedupPolicyId,
  IDedupPolicy,
  RawQsoInput,
  SourceCapabilities,
  SourceConfig,
  SourceType,
  StandardQsoRecord
} from '../domain/qso/types'

export interface SyncPullContext {
  source: SourceConfig
  cursor?: Record<string, unknown>
  fullSync?: boolean
  onProgress?: (current: number, total: number, message?: string) => void
}

export interface SyncPullResult {
  records: RawQsoInput[]
  dedupPolicy?: DedupPolicyId
  sourceUid?: string
  nextCursor?: Record<string, unknown>
}

export interface SourceCoordinate {
  latitude: number
  longitude: number
}

export interface SourceStationItem {
  uid: number | string
  name: string
  host?: string
  port?: number
  [key: string]: unknown
}

export interface SourceMessageSummary {
  messageId: string | number
  from: string
  timestamp: number
  isRead: boolean
}

export interface SourceMessageDetail {
  messageId: string | number
  from?: string
  to?: string
  callsign?: string
  ssid?: number
  message?: string
  timestamp?: number
  isRead?: boolean
  [key: string]: unknown
}

export interface ISourceDeviceConfigCapability {
  getUserInfo(): Promise<Record<string, unknown> | null>
  getCoordinate(): Promise<SourceCoordinate | null>
  setCoordinate(latitude: number, longitude: number): Promise<unknown>
  getUserPhyDeviceName(): Promise<unknown>
  getUserPhyFreq(): Promise<unknown>
  getUserPhyAnt(): Promise<unknown>
  getUserPhyAntHeight(): Promise<unknown>
  getScreenMode(): Promise<unknown>
  setScreenMode(mode: number | string): Promise<unknown>
}

export interface ISourceStationControlCapability {
  getStationList(start?: number, count?: number): Promise<{ list: SourceStationItem[] }>
  getAllStations(): Promise<SourceStationItem[]>
  getPinnedStations(): Promise<SourceStationItem[]>
  getCurrentStation(): Promise<SourceStationItem | null>
  setCurrentStation(uid: number | string): Promise<any>
  nextStation(): Promise<any>
  prevStation(): Promise<any>
  importRawStationPacket?(rawPacket: string): Promise<unknown>
}

export interface ISourceMessagingCapability {
  getList(
    pageSize?: number,
    anchorId?: number
  ): Promise<{ list: SourceMessageSummary[]; nextAnchorId: number }>
  getDetail(messageId: string | number): Promise<SourceMessageDetail | null>
  sendMessage(callsign: string, ssid: number, message: string): Promise<unknown>
  setRead(messageId: string | number): Promise<unknown>
  deleteItem(messageId: string | number): Promise<unknown>
  deleteAll(): Promise<unknown>
}

export type SourceRealtimeEvent =
  | {
      kind: 'speaking'
      sourceId: string
      callsign: string
      isSpeaking: boolean
      grid?: string
      relayName?: string
      timestamp: number
      raw: unknown
    }
  | {
      kind: 'history'
      sourceId: string
      items: unknown[]
      timestamp: number
      isSnapshot?: boolean
    }
  | {
      kind: 'messageSummary'
      sourceId: string
      messageId?: string | number
      from?: string
      isRead?: boolean
      unreadCount?: number
      timestamp: number
      raw: unknown
    }
  | {
      kind: 'backupProgress'
      sourceId: string
      stage: string
      percent: number
      error: boolean
      timestamp: number
    }
  | {
      kind: 'station'
      sourceId: string
      uid?: string
      name: string
      timestamp: number
    }
  | {
      kind: 'stationImport'
      sourceId: string
      code?: number
      data?: unknown
      timestamp: number
      raw?: unknown
    }
  | {
      kind: 'stamp'
      sourceId: string
      callsign: string
      stampId?: string
      blessing?: string
      timestamp: number
      raw?: unknown
    }

export interface SourceBackupProgress {
  phase: 'starting' | 'exporting' | 'downloading' | 'completed' | 'error'
  mode: 'legacy' | 'async'
  percent?: number
}

export interface SourceBackupDownloadResult {
  mode: 'legacy' | 'async'
  filename: string
  data: Uint8Array
  headers: Record<string, string>
}

export interface ISourceClient {
  readonly sourceId: string
  readonly type: SourceType
  readonly capabilities: SourceCapabilities
  readonly endpointKey?: string
  readonly deviceConfig?: ISourceDeviceConfigCapability
  readonly stationControl?: ISourceStationControlCapability
  readonly messaging?: ISourceMessagingCapability
  getState(): ConnectionSnapshot
  onStateChange(listener: (state: ConnectionSnapshot) => void): () => void
  onRealtimeEvent?(listener: (event: SourceRealtimeEvent) => void): () => void
  getAudioStreamUrl?(): string | null
  connect(): Promise<void>
  connectRpc?(): Promise<void>
  request?<T = any>(
    type: string,
    subType: string,
    data?: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<T>
  disconnect(): Promise<void>
  dispose(): Promise<void>
  pullQsoLogs?(ctx: SyncPullContext): Promise<SyncPullResult>
  probeHealth?(): Promise<void>
  refreshServerInfo?(): Promise<void>
  downloadBackup?(
    onProgress?: (progress: SourceBackupProgress) => void
  ): Promise<SourceBackupDownloadResult>
}

export interface IQsoExporter {
  readonly id: string
  readonly label: string
  readonly labelKey?: string
  readonly extension: string
  readonly mimeType: string
  export(
    records: StandardQsoRecord[],
    options?: Record<string, unknown>
  ): Promise<Uint8Array | string>
}

export interface ParsedImportChunk {
  dedupPolicy: DedupPolicyId
  sourceType: SourceType
  records: RawQsoInput[]
}

export interface IQsoImporter {
  readonly id: string
  readonly label: string
  readonly labelKey?: string
  readonly extensions: string[]
  parse(
    input: Uint8Array | ArrayBuffer | string,
    options?: Record<string, unknown>
  ): Promise<ParsedImportChunk[]>
}

export interface SourceClientFactory {
  readonly type: SourceType
  create(source: SourceConfig, hooks: EngineHostHooks): ISourceClient
}

export interface NativeEventsBridge {
  isNativeManaged: boolean
  connect: (opts: { addressId: string; url: string; apiUrl: string }) => Promise<void>
  disconnect: (addressId: string) => Promise<void>
  setPrimary: (addressId: string) => Promise<void>
  getSnapshot: (addressId?: string) => Promise<unknown>
  refreshServerInfo: (addressId: string) => Promise<void>
  onMessage: (cb: (addressId: string, data: string) => void) => () => void
  onStatus: (cb: (addressId: string, status: string) => void) => () => void
  onServerInfo: (cb: (addressId: string, info: unknown) => void) => () => void
}

export interface EngineHostHooks {
  httpFetch: typeof fetch
  triggerNoCorsPost?: (url: string) => Promise<void>
  downloadBinary: (url: string) => Promise<{ data: Uint8Array; headers: Record<string, string> }>
  saveFile: (filename: string, data: Uint8Array | string, mimeType: string) => Promise<unknown>
  loadSqlJs?: () => Promise<unknown>
  nativeEventsBridge?: NativeEventsBridge
}

export interface PluginRegisterApi {
  registerDedupPolicy(policy: IDedupPolicy): void
  registerExporter(exporter: IQsoExporter): void
  registerImporter(importer: IQsoImporter): void
  registerSourceClientFactory(factory: SourceClientFactory): void
}

export interface IQsoPlugin {
  readonly name: string
  register(api: PluginRegisterApi): void
}
