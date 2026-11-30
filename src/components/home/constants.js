import { formatRelativeTime } from '../../i18n/format'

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
  return num >= 10_000_000 ? (num / 1_000_000).toFixed(4) : (num / 10_000).toFixed(4)
}

export function formatTimestamp(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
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
  if (!timestamp) return false
  const contactDate = new Date(timestamp * 1000)
  const today = new Date()
  return (
    contactDate.getUTCFullYear() === today.getUTCFullYear() &&
    contactDate.getUTCMonth() === today.getUTCMonth() &&
    contactDate.getUTCDate() === today.getUTCDate()
  )
}

export function formatTimestampMinute(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}`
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
