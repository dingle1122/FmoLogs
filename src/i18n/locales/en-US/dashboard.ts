export const dashboard = {
  title: 'Dashboard',
  panels: {
    reachabilityInfo: 'Station & Device Info',
    recentSpeaking: 'Now Speaking',
    speakingHistory: 'Last 1h Speaking',
    todayContacts: 'Today QSOs'
  },
  cards: {
    station: 'Current Station',
    contactStats: 'QSO Stats',
    device: 'Device Info',
    radioSetup: 'Radio Setup',
    coordinate: 'Coordinates',
    grid: 'Maidenhead Grid',
    screenMode: 'Screen Mode',
    audioControl: 'Audio Control'
  }
} as const
