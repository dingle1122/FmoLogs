import { getActiveLocale, t } from './index'
import type { SupportedLocale } from './types'

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * Chrome 51 安全的数字格式化（使用 Intl.NumberFormat 并带 try/catch 兜底）。
 */
export function formatNumber(value: number, locale: SupportedLocale = getActiveLocale()): string {
  if (!Number.isFinite(value)) return '0'
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function') {
      return new Intl.NumberFormat(locale).format(value)
    }
  } catch {
    /* fallback below */
  }
  return String(value)
}

/**
 * 标准频率 Hz 格式化为 MHz 字符串（如 145450000 -> "145.4500 MHz"）。
 */
export function formatFreqMhz(freqHz: number | null | undefined, withUnit = true): string {
  if (!freqHz || !Number.isFinite(freqHz) || freqHz <= 0) return '-'
  const mhz = (freqHz / 1_000_000).toFixed(4)
  return withUnit ? `${mhz} MHz` : mhz
}

/**
 * 格式化 UTC 时间戳为可读字符串（YYYY-MM-DD HH:mm:ss UTC）。
 */
export function formatUtcDateTime(timestampSeconds: number): string {
  if (!Number.isFinite(timestampSeconds) || timestampSeconds <= 0) return '-'
  const d = new Date(timestampSeconds * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
}

/**
 * 格式化本地日期时间（使用 Chrome 51 支持的 Intl.DateTimeFormat，带手动兜底）。
 */
export function formatLocalDateTime(
  timestampMs: number,
  locale: SupportedLocale = getActiveLocale()
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '-'
  const d = new Date(timestampMs)
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      return new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(d)
    }
  } catch {
    /* fallback below */
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

/**
 * Chrome 51 安全的相对时间格式化（不使用 Intl.RelativeTimeFormat，改用字典键 + 算术换算）。
 */
export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000))
  if (diffSec < 60) {
    return diffSec < 10 ? t('common.time.justNow') : t('common.time.secondsAgo', { count: diffSec })
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return t('common.time.minutesAgo', { count: diffMin })
  }
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) {
    return t('common.time.hoursAgo', { count: diffHours })
  }
  const diffDays = Math.floor(diffHours / 24)
  return t('common.time.daysAgo', { count: diffDays })
}
