import type { MessageSchema } from '../../types'

export const logs: MessageSchema['logs'] = {
  title: 'QSO Logs',
  filters: {
    keywordPlaceholder: 'Search callsign, grid, relay or comment',
    toCallsignPlaceholder: 'Callsign',
    searchCallsignPlaceholder: 'Search callsign',
    datePlaceholder: 'Filter date',
    all: 'All',
    today: 'Today',
    yesterday: 'Yesterday',
    week: 'This Week',
    last7days: 'Last 7 Days',
    last30days: 'Last 30 Days',
    thisMonth: 'This Month',
    oldFriendsCount: 'OMs: {count}',
    prioritizeToday: 'Today First'
  },
  stats: {
    total: 'Total QSOs',
    today: 'Today QSOs',
    uniqueCallsigns: 'Callsigns',
    peopleCount: '({count} OM)',
    todayLogsAlt: 'Today logs'
  },
  columns: {
    dailyIndex: '#',
    timestamp: 'Date',
    fromCallsign: 'My Call',
    fromGrid: 'My Grid',
    toCallsign: 'Callsign',
    freq: 'Freq (MHz)',
    mode: 'Mode',
    grid: 'Grid',
    relay: 'Channel',
    comment: 'Comment',
    count: 'Count'
  },
  empty: {
    noDataTitle: 'No QSO Data',
    noDataDesc: 'Import a database file or sync from an FMO server to view logs',
    noMatchTitle: 'No Matching Results',
    noMatchDesc: 'Try adjusting your filters or importing more data',
    noMore: 'No more records',
    noMoreData: 'No more data',
    importingData: 'Importing data...'
  },
  top20: {
    toCallsignTitle: 'Top 20 Callsigns',
    toGridTitle: 'Top 20 Grids',
    relayNameTitle: 'Top 20 Channels'
  },
  oldFriends: {
    firstContact: 'First: ',
    latestContact: 'Latest: ',
    emptyTitle: 'No OMs Yet',
    emptyDesc: 'Import data to view OM statistics'
  },
  recordsModal: {
    date: 'Date: ',
    remote: 'Remote: ',
    local: 'Local: ',
    freq: 'Freq: ',
    mode: 'Mode: ',
    grid: 'Grid: ',
    relay: 'CH: ',
    comment: 'Note: ',
    empty: 'No records'
  },
  calendar: {
    yearSuffix: '',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    weekdays: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
    selectDate: 'Select date'
  },
  pagination: {
    totalRecords: '{total} total',
    jumpTitle: 'Click to jump to page',
    jumpAriaLabel: 'Jump to page'
  },
  export: {
    adif: 'Export ADIF (.adi)',
    fmoDb: 'Export FMO DB (.db)',
    fmoZip: 'Export FMO Backup (.zip)'
  },
  import: {
    adif: 'Import ADIF',
    fmoBackup: 'Import FMO Backup (.db / .zip)'
  }
}
