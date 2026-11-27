export const logs = {
  title: 'QSO Logs',
  filters: {
    keywordPlaceholder: 'Search callsign, grid, relay, or comment',
    all: 'All',
    today: 'Today (UTC)',
    yesterday: 'Yesterday (UTC)',
    last7days: 'Last 7 days',
    last30days: 'Last 30 days',
    thisMonth: 'This month'
  },
  stats: {
    total: 'Total QSOs',
    today: 'Today (UTC)',
    uniqueCallsigns: 'Unique Stations'
  },
  columns: {
    dailyIndex: 'Daily #',
    utcTime: 'UTC Time',
    fromCallsign: 'My Callsign',
    toCallsign: 'Callsign',
    freq: 'Frequency',
    mode: 'Mode',
    grid: 'Grid',
    relay: 'Relay',
    comment: 'Comment'
  },
  export: {
    adif: 'Export ADIF (.adi)',
    fmoDb: 'Export FMO Database (.db)',
    fmoZip: 'Export FMO Sharded Backup (.zip)'
  },
  import: {
    adif: 'Import ADIF File',
    fmoBackup: 'Import FMO Backup (.db / .zip)'
  }
} as const
