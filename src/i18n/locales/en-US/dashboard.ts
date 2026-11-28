export const dashboard = {
  title: 'Dashboard',
  hero: {
    doubleClickFullscreen: 'Double-click to toggle fullscreen',
    currentTime: 'Current time',
    selfSpeaking: 'You are transmitting',
    durationActive: 'Duration',
    durationIdle: 'Last TX',
    noRemoteSpeaker: 'No remote station yet',
    noSpeaker: 'No active speaker',
    waitReplyHint: 'Will stay here while waiting for a reply',
    newSpeakerHint: 'New transmissions will appear here',
    cardTitle: 'Active Speaker Card',
    elements: {
      localTime: 'Local Time',
      utcTime: 'UTC Time',
      watermark: 'Watermark',
      callsign: 'Callsign',
      contactMeta: 'QSO Count / Star',
      serverName: 'Channel',
      grid: 'Grid',
      address: 'Location',
      geo: 'Bearing & Distance',
      duration: 'Duration'
    }
  },
  panels: {
    reachabilityInfo: 'Station & Device Info',
    recentSpeaking: 'Recent Speakers',
    speakingHistory: 'Speaking History',
    todayContacts: 'Today QSOs'
  },
  cards: {
    station: 'Current Channel',
    contactStats: 'QSO Stats',
    device: 'Radio Device',
    radioSetup: 'Radio Setup',
    radioSetupTitle: 'Frequency / Antenna Height / Antenna',
    coordinate: 'Coordinates',
    grid: 'Grid / Location',
    screenMode: 'Screen Mode',
    audioControl: 'Audio Control'
  },
  actions: {
    moveUp: 'Move up',
    moveDown: 'Move down',
    moveLeft: 'Move left',
    moveRight: 'Move right',
    hide: 'Hide',
    hiddenCards: 'Hidden Cards',
    hiddenPanels: 'Hidden',
    editLayout: 'Edit Layout',
    finishEdit: 'Done',
    finishEditTitle: 'Finish editing layout',
    resetDefault: 'Reset Default',
    resetDefaultTitle: 'Reset to default layout'
  },
  screenMode: {
    standby: 'Standby Mode',
    standard: 'Standard Mode',
    refresh: 'Refresh',
    refreshTitle: 'Refresh mode',
    switchToStandard: 'Switch to Standard',
    switchToStandby: 'Switch to Standby',
    switchMode: 'Switch Mode'
  },
  audio: {
    idle: 'Stopped',
    mutedPlaying: 'Muted',
    playing: 'Playing',
    stop: 'Stop',
    play: 'Play',
    unmute: 'Unmute',
    mute: 'Mute',
    currentVolume: 'Current volume',
    volume: 'Vol',
    volumeDown: 'Volume down',
    volumeUp: 'Volume up'
  },
  empty: {
    reachabilityTitle: 'No Station Info',
    reachabilityDesc: 'Will appear here once connected to a device',
    recentTitle: 'No Recent Speakers',
    recentDesc: 'New transmissions will appear here',
    historyTitle: 'No Speaking History',
    historyDesc: 'Speaking records will appear here',
    todayTitle: 'No QSOs Today',
    todayDesc: 'Synced QSOs for today will appear here'
  },
  labels: {
    peopleCount: '{count} stations',
    self: 'You',
    speaking: 'Speaking',
    unknownService: 'Unknown service'
  },
  directions: {
    n: 'N',
    ne: 'NE',
    e: 'E',
    se: 'SE',
    s: 'S',
    sw: 'SW',
    w: 'W',
    nw: 'NW'
  }
} as const
