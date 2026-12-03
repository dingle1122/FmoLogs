import { getActiveLocale, t } from './index'
import type { SupportedLocale } from './types'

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
 * Chrome 51 安全的相对时间格式化（不使用 Intl.RelativeTimeFormat，改用字典键 + 算术换算）。
 */
export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0 || !Number.isFinite(nowMs)) {
    return ''
  }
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
