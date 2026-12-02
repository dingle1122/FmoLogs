export type CoreErrorCode =
  | 'ERR_UNKNOWN'
  | 'ERR_INVALID_TIMESTAMP'
  | 'ERR_FUTURE_TIMESTAMP'
  | 'ERR_MISSING_CALLSIGN'
  | 'ERR_INVALID_GRID'
  | 'ERR_UNKNOWN_DEDUP_POLICY'
  | 'ERR_SOURCE_NOT_FOUND'
  | 'ERR_SOURCE_DISABLED'
  | 'ERR_PLUGIN_NOT_FOUND'
  | 'ERR_SYNC_UNSUPPORTED'
  | 'ERR_EXPORTER_NOT_FOUND'
  | 'ERR_IMPORTER_NOT_FOUND'
  | 'ERR_HOST_HOOK_MISSING'
  | 'ERR_HTTP_DOWNLOAD_FAILED'
  | 'ERR_WS_UNSUPPORTED'
  | 'ERR_WS_DISPOSED'
  | 'ERR_WS_CONNECT_TIMEOUT'
  | 'ERR_WS_DISCONNECTED'
  | 'ERR_WS_RPC_TIMEOUT'
  | 'ERR_WS_API_ERROR'
  | 'ERR_ZIP_INVALID'
  | 'ERR_ZIP_UNSUPPORTED_METHOD'
  | 'ERR_BACKUP_TRIGGER_FAILED'
  | 'ERR_MIGRATION_LOCKED'

export class CoreError extends Error {
  readonly code: CoreErrorCode
  readonly params?: Record<string, string | number>

  constructor(
    code: CoreErrorCode,
    params?: Record<string, string | number>,
    fallbackMessage?: string
  ) {
    super(fallbackMessage ?? code)
    this.name = 'CoreError'
    this.code = code
    this.params = params
  }
}

export function isCoreError(err: unknown): err is CoreError {
  if (err instanceof CoreError) return true
  if (typeof err !== 'object' || err === null || !('code' in err)) return false
  const candidate = err as { name?: unknown; code?: unknown }
  if (typeof candidate.code !== 'string') return false
  return candidate.name === 'CoreError' || candidate.code.startsWith('ERR_')
}
