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
    empty: 'No data',
    idle: 'Idle',
    connecting: 'Connecting...',
    connected: 'Connected',
    reconnecting: 'Reconnecting...',
    disconnected: 'Disconnected',
    error: 'Connection error',
    migrating: 'Migrating legacy data ({processed}/{total})...'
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
