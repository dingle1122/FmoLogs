export type CoreErrorCode =
  | 'ERR_UNKNOWN'
  | 'ERR_INVALID_TIMESTAMP'
  | 'ERR_FUTURE_TIMESTAMP'
  | 'ERR_MISSING_CALLSIGN'
  | 'ERR_INVALID_GRID'
  | 'ERR_SOURCE_NOT_FOUND'
  | 'ERR_PLUGIN_NOT_FOUND'
  | 'ERR_SYNC_UNSUPPORTED'
  | 'ERR_EXPORTER_NOT_FOUND'
  | 'ERR_IMPORTER_NOT_FOUND'
  | 'ERR_WS_CONNECT_TIMEOUT'
  | 'ERR_WS_DISCONNECTED'
  | 'ERR_WS_RPC_TIMEOUT'
  | 'ERR_WS_API_ERROR'
  | 'ERR_ZIP_INVALID'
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
  return err instanceof CoreError || (typeof err === 'object' && err !== null && 'code' in err)
}
