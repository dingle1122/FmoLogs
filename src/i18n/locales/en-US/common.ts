export const common = {
  appName: 'FMO Log Viewer',
  actions: {
    confirm: 'Confirm',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    edit: 'Edit',
    add: 'Add',
    refresh: 'Refresh',
    sync: 'Sync',
    import: 'Import',
    export: 'Export',
    reset: 'Reset',
    close: 'Close',
    search: 'Search',
    clear: 'Clear',
    copy: 'Copy'
  },
  status: {
    loading: 'Loading...',
    refreshing: 'Refreshing...',
    empty: 'No data',
    idle: 'Idle',
    connecting: 'Connecting...',
    connected: 'Connected',
    reconnecting: 'Reconnecting...',
    disconnected: 'Disconnected',
    error: 'Connection error',
    migrating: 'Migrating legacy data ({processed}/{total})...'
  },
  pullRefresh: {
    refreshing: 'Refreshing...',
    release: 'Release to refresh',
    pull: 'Pull to refresh',
    success: 'Refreshed',
    failed: 'Refresh failed'
  },
  app: {
    confirmExit: 'Exit the application?',
    confirmClearAllLogs: 'Clear all QSO logs? This action cannot be undone.',
    repairTitle: 'Repair QSO Data',
    repairMessage:
      'Local QSO logs will be checked, obviously corrupted records removed, and indexes rebuilt. Valid records will be preserved.',
    repairConfirm: 'Start Repair',
    repairDoneRemoved: 'Repair complete: removed {removed} corrupted record(s), kept {repaired}',
    repairDoneClean: 'Check complete: no corrupted records found',
    repairFailed: 'Repair failed: {reason}',
    savedToPath: 'Saved to {path}',
    exportFailed: 'Export failed: {reason}',
    exportFmoZipFailed: 'Failed to export FMO ZIP: {reason}',
    exportAdifFailed: 'Failed to export ADIF: {reason}',
    backupStarting: 'Starting backup',
    backupDone: 'Backup complete',
    backupFailed: 'Backup failed',
    syncFailed: 'Sync failed: {reason}',
    syncIncrementalFailed: 'Incremental sync failed: {reason}',
    syncFullFailed: 'Full sync failed: {reason}',
    noAddressSelected: 'No server selected',
    multiSyncPartialFailed: 'Sync failed for servers: {names}',
    multiSyncFailed: 'Multi-server sync failed: {reason}',
    connectFailedHost: 'Connection failed: {host}',
    connectValidateFailed: 'Connection check failed: {reason}',
    stationRefreshed: 'Channel info refreshed'
  },
  time: {
    justNow: 'Just now',
    secondsAgo: '{count}s ago',
    minutesAgo: '{count}m ago',
    hoursAgo: '{count}h ago',
    daysAgo: '{count}d ago'
  },
  pagination: {
    summary: '{total} records, page {page}/{totalPages}',
    prev: 'Prev',
    next: 'Next'
  }
} as const
