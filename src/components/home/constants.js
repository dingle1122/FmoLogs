import { formatRelativeTime } from '../../i18n/format'
import { formatDateTime, isTodayInUtc, unixSecondsToDate } from '../../utils/dateTime'

export const QueryTypes = {
  ALL: 'all',
  TOP20_SUMMARY: 'top20Summary',
  OLD_FRIENDS: 'oldFriends',
  TO_CALLSIGN: 'toCallsign',
  TO_GRID: 'toGrid'
}

export function formatFreqHz(freqHz) {
  if (!freqHz || !Number.isFinite(Number(freqHz))) return ''
  const num = Number(freqHz)
  if (num <= 0) return ''
  return (num / 1_000_000).toFixed(4)
}

export function formatTimestamp(timestamp) {
  return formatDateTime(unixSecondsToDate(timestamp))
}

export const DEFAULT_COLUMNS = [
  'timestamp',
  'toCallsign',
  'freqHz',
  'toComment',
  'mode',
  'relayName'
]

export const PAGE_SIZE = 20
export const OLD_FRIENDS_PAGE_SIZE = 25

export function isTodayContact(timestamp) {
  return isTodayInUtc(unixSecondsToDate(timestamp))
}

export function formatTimestampMinute(timestamp) {
  return formatDateTime(unixSecondsToDate(timestamp), { timeFormat: 'HH:mm' })
}

export function formatTimeAgo(timestamp) {
  if (!timestamp) return ''
  return formatRelativeTime(timestamp)
}

export function formatDurationMmSs(durationMs) {
  let safeDuration = durationMs
  if (!safeDuration || safeDuration < 0) safeDuration = 0
  const totalSeconds = Math.floor(safeDuration / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return `${mm}:${ss}`
}
