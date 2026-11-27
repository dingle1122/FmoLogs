export const errors = {
  ERR_UNKNOWN: 'An unknown error occurred',
  ERR_INVALID_TIMESTAMP: 'Invalid timestamp',
  ERR_FUTURE_TIMESTAMP: 'Timestamp exceeds allowed future tolerance',
  ERR_MISSING_CALLSIGN: 'Missing required callsign',
  ERR_INVALID_GRID: 'Invalid Maidenhead grid locator',
  ERR_SOURCE_NOT_FOUND: 'Data source not found',
  ERR_PLUGIN_NOT_FOUND: 'Protocol plugin not found',
  ERR_SYNC_UNSUPPORTED: 'This data source does not support QSO sync',
  ERR_EXPORTER_NOT_FOUND: 'Exporter not found',
  ERR_IMPORTER_NOT_FOUND: 'Importer not found',
  ERR_WS_CONNECT_TIMEOUT: 'WebSocket connection timed out',
  ERR_WS_DISCONNECTED: 'WebSocket disconnected',
  ERR_WS_RPC_TIMEOUT: 'Device RPC request timed out',
  ERR_WS_API_ERROR: 'Device returned error (code: {code})',
  ERR_ZIP_INVALID: 'Invalid ZIP backup archive',
  ERR_MIGRATION_LOCKED: 'Another tab is running data migration'
} as const
