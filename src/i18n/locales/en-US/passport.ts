import type { MessageSchema } from '../../types'

export const passport: MessageSchema['passport'] = {
  title: 'Passport',
  noDeviceTitle: 'No FMO Passport device configured',
  noDeviceHint:
    'Go to Settings → Add Device, select "FMO Passport" as the device type, and enter the device IP.',
  goSettings: 'Open Settings',
  deviceSelect: 'Device',
  refreshInfo: 'Refresh',
  info: {
    callsign: 'Callsign',
    grid: 'Grid',
    relay: 'Current Relay',
    online: 'Online / Peak',
    disconnected: 'Failed to load device info'
  },
  tabs: {
    stamps: 'Stamps',
    roll: 'Roll Call'
  },
  stamps: {
    searchPlaceholder: 'Search callsign...',
    sortLast: 'By Last Seen',
    sortCount: 'By Count',
    sortFirst: 'By First Seen',
    refresh: 'Refresh Stamps',
    loading: 'Loading {current}/{total}...',
    exportCsv: 'Export CSV',
    summaryUnique: 'Unique Callsigns',
    summaryTotal: 'Total Stamps',
    colIndex: '#',
    colCallsign: 'Callsign',
    colCount: 'Count',
    colFirst: 'First Seen',
    colLast: 'Last Seen',
    empty: 'No stamp records yet',
    loadFailed: 'Failed to load stamps: {reason}',
    exportEmpty: 'No stamp records to export'
  },
  roll: {
    arrivedCount: 'Arrived',
    unitPerson: '',
    elapsed: 'Elapsed',
    statusIdle: 'Idle',
    statusRunning: 'Running',
    statusStopped: 'Ended',
    start: 'Start Roll Call',
    stop: 'End Roll Call',
    clear: 'Clear',
    exportCsv: 'Export CSV',
    confirmNewRound: 'Clear current {count} record(s) and start a new round?',
    confirmClear: 'Clear current roll call records?',
    startedToast: 'Roll call started, listening for voice arrivals',
    stoppedToast: 'Roll call ended. Records are kept and ready for CSV export.',
    exportEmpty: 'No roll call records to export',
    colIndex: '#',
    colCallsign: 'Callsign',
    colFirst: 'First Seen',
    colFreq: 'Freq',
    colDevice: 'Rig',
    colQth: 'QTH',
    colAntenna: 'Antenna',
    colCount: 'Hits',
    editHint: 'Click to edit',
    phFreq: 'e.g. 438.500',
    phDevice: 'e.g. FT-5DR',
    phQth: 'e.g. PM00',
    phAntenna: 'e.g. RH770',
    emptyIdle: 'Click "Start Roll Call" to record voice arrivals',
    emptyRunning: 'Roll call active, waiting for voices…',
    emptyStopped: 'Round ended. Click "Start Roll Call" to start another round.',
    inlineEditTip:
      'Tip: Click Freq / Rig / QTH / Antenna to edit inline; incoming device beacons auto-fill empty fields.',
    notConnectedHint:
      'Tip: To receive live voice events, set this Passport device as active (or select it in multi-sync mode).'
  }
}
