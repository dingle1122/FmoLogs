import type { MessageSchema } from '../../types'

export const misc: MessageSchema['misc'] = {
  about: {
    title: 'About',
    version: 'Version',
    checkUpdate: 'Check Updates',
    downloadAndroidApp: 'Download Android App',
    downloadingAndroidApp: 'Fetching APK...',
    apkDownloadStarted: 'Downloading Android APK v{version}',
    apkDownloadFailed: 'Failed to fetch Android APK. Please try again.',
    upToDate: 'Already up to date',
    desc1:
      'FmoLogs is an amateur radio QSO log management tool supporting local log import, real-time remote sync, search and analytics.',
    desc2: 'All data is stored locally on your device and never uploaded to the cloud.',
    github: 'GitHub Repository',
    issues: 'Report Issues',
    thanksTitle: 'Special Thanks',
    sponsorsTitle: 'Sponsors',
    coffeeTitle: 'Buy the Author a Coffee',
    coffeeHint: 'If this project helps you, feel free to support it',
    footerAuthor: 'Contributed by BH5HSJ',
    footerOpenSource: 'Open Source · Contributions Welcome'
  },
  friendLinks: {
    title: 'Links',
    empty: 'No links yet',
    dataSource: 'Source: ',
    loadFailed: 'Failed to load',
    otherCategory: 'Other'
  },
  moreDesc: {
    logs: 'Search, filter and browse all QSO logs',
    oldFriends: 'View frequent contacts, QSO counts and recent history',
    messages: 'Send, receive and manage station messages',
    dashboard: 'Live speaking, event feed and speaking history',
    top20: 'View QSO contact rankings',
    settings: 'FMO servers, audio playback and data management',
    themes: 'Upload, switch and manage custom CSS themes',
    sstv: 'Decode images from PD90, PD120 or Robot36 audio',
    passport: 'Passport device status, stamp album and roll call',
    remoteControl: 'APRS remote device control',
    friendLinks: 'Amateur radio community sites',
    locationReport: 'Periodically report GPS location to FMO',
    about: 'Version info and acknowledgements'
  },
  location: {
    fmoCoord: 'FMO Current Coordinates',
    currentGps: 'Current GPS Location',
    lat: 'Latitude',
    lng: 'Longitude',
    fmoEmpty: 'Click Refresh to fetch FMO coordinates',
    gpsEmpty: 'Click to acquire current GPS location',
    fetchGps: 'Get GPS',
    autoReport: 'Auto Report',
    enableAutoReport: 'Enable Auto Report',
    interval: 'Report Interval',
    shortIntervalHint:
      'Short intervals (≤60s) enable continuous GPS tracking for higher accuracy at higher battery usage.',
    statusTitle: 'Report Status',
    lastReport: 'Last Report',
    result: 'Result',
    notReported: 'Not reported yet',
    reportNow: 'Report Now',
    phaseLocating: 'Acquiring GPS…',
    phaseReporting: 'Reporting…',
    phaseAwaiting: 'Waiting for FMO ack…',
    phaseProcessing: 'Processing…'
  }
}
