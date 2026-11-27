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

export interface ISourceClient {
  readonly sourceId: string
  readonly type: SourceType
  readonly capabilities: SourceCapabilities
  getState(): ConnectionSnapshot
  onStateChange(listener: (state: ConnectionSnapshot) => void): () => void
  connect(): Promise<void>
  disconnect(): Promise<void>
  dispose(): Promise<void>
  pullQsoLogs?(ctx: SyncPullContext): Promise<SyncPullResult>
  probeHealth?(): Promise<void>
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
