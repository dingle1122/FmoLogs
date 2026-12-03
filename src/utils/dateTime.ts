export type DateInput = Date | number | string | null | undefined
export type DateTimeZone = 'local' | 'utc'
export type DateFormatStyle = 'YYYY-MM-DD' | 'MM-DD' | 'none'
export type TimeFormatStyle = 'HH:mm:ss' | 'HH:mm' | 'none'

export interface FormatDateTimeOptions {
  timeZone?: DateTimeZone
  dateFormat?: DateFormatStyle
  timeFormat?: TimeFormatStyle
  showUtcOffset?: boolean
  fallback?: string
}

export interface FormatCompactLocalDateTimeOptions {
  now?: Date | number
  timeFormat?: 'HH:mm:ss' | 'HH:mm'
  fallback?: string
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function toValidDate(input: DateInput): Date | null {
  if (input === null || input === undefined || input === '') return null
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? input : null
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return null
    const d = new Date(input)
    return Number.isFinite(d.getTime()) ? d : null
  }
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return null
    const d = new Date(trimmed)
    return Number.isFinite(d.getTime()) ? d : null
  }
  return null
}

function toNowDate(now?: Date | number): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) {
    return now
  }
  if (typeof now === 'number' && Number.isFinite(now)) {
    return new Date(now)
  }
  return new Date()
}

function getDateParts(date: Date, timeZone: DateTimeZone) {
  if (timeZone === 'utc') {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hours: date.getUTCHours(),
      minutes: date.getUTCMinutes(),
      seconds: date.getUTCSeconds()
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes(),
    seconds: date.getSeconds()
  }
}

function formatUtcOffsetLabel(date: Date, timeZone: DateTimeZone): string {
  if (timeZone === 'utc') return 'UTC+0'
  const offsetMinutes = -date.getTimezoneOffset()
  if (offsetMinutes === 0) return 'UTC+0'
  const sign = offsetMinutes > 0 ? '+' : '-'
  const absMinutes = Math.abs(offsetMinutes)
  const hours = Math.floor(absMinutes / 60)
  const minutes = absMinutes % 60
  return minutes === 0 ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${pad2(minutes)}`
}

/**
 * 将 Unix 秒级时间戳显式转换为 Date 对象（仅正有限数或正纯数字字符串有效，避免秒/毫秒混用）。
 */
export function unixSecondsToDate(seconds: number | string | null | undefined): Date | null {
  if (seconds === null || seconds === undefined) return null
  let num: number
  if (typeof seconds === 'number') {
    num = seconds
  } else if (typeof seconds === 'string') {
    const trimmed = seconds.trim()
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null
    num = Number(trimmed)
  } else {
    return null
  }
  if (!Number.isFinite(num) || num <= 0) {
    return null
  }
  const d = new Date(num * 1000)
  return Number.isFinite(d.getTime()) ? d : null
}

/**
 * 将日期时间拆分为固定 24 小时制的 { date, time } 两段（数值型 ISO 风格，Chrome 51 安全）。
 */
export function formatDateTimeParts(
  input: DateInput,
  options: Omit<FormatDateTimeOptions, 'showUtcOffset'> = {}
): { date: string; time: string } {
  const timeZone = options.timeZone ?? 'local'
  const dateFormat = options.dateFormat ?? 'YYYY-MM-DD'
  const timeFormat = options.timeFormat ?? 'HH:mm:ss'
  const fallback = options.fallback ?? ''

  const d = toValidDate(input)
  if (!d) {
    return { date: fallback, time: '' }
  }

  const parts = getDateParts(d, timeZone)

  let date = ''
  if (dateFormat === 'YYYY-MM-DD') {
    date = `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`
  } else if (dateFormat === 'MM-DD') {
    date = `${pad2(parts.month)}-${pad2(parts.day)}`
  }

  let time = ''
  if (timeFormat === 'HH:mm:ss') {
    time = `${pad2(parts.hours)}:${pad2(parts.minutes)}:${pad2(parts.seconds)}`
  } else if (timeFormat === 'HH:mm') {
    time = `${pad2(parts.hours)}:${pad2(parts.minutes)}`
  }

  return { date, time }
}

/**
 * 统一 24 小时制日期时间格式化（number 参数一律按毫秒处理）。
 */
export function formatDateTime(input: DateInput, options: FormatDateTimeOptions = {}): string {
  const fallback = options.fallback ?? ''
  const d = toValidDate(input)
  if (!d) return fallback

  const timeZone = options.timeZone ?? 'local'
  const { date, time } = formatDateTimeParts(d, options)
  const base = date && time ? `${date} ${time}` : date || time
  if (!base) return fallback

  if (options.showUtcOffset) {
    return `${base} ${formatUtcOffsetLabel(d, timeZone)}`
  }
  return base
}

/**
 * 紧凑本地日期时间：同本地日省日期，同本地年跨日补 MM-DD，跨年补 YYYY-MM-DD。
 */
export function formatCompactLocalDateTime(
  input: DateInput,
  options: FormatCompactLocalDateTimeOptions = {}
): string {
  const fallback = options.fallback ?? ''
  const d = toValidDate(input)
  if (!d) return fallback

  const nowDate = toNowDate(options.now)
  const sameYear = d.getFullYear() === nowDate.getFullYear()
  const sameDay =
    sameYear && d.getMonth() === nowDate.getMonth() && d.getDate() === nowDate.getDate()

  const dateFormat: DateFormatStyle = sameDay ? 'none' : sameYear ? 'MM-DD' : 'YYYY-MM-DD'
  return formatDateTime(d, {
    timeZone: 'local',
    dateFormat,
    timeFormat: options.timeFormat ?? 'HH:mm:ss',
    fallback
  })
}

/**
 * 输出 ISO 8601 日期时间串（local 带本地偏移如 +08:00，utc 以 Z 结尾）。
 */
export function formatIsoDateTime(input: DateInput, timeZone: DateTimeZone = 'local'): string {
  const d = toValidDate(input)
  if (!d) return ''

  const parts = getDateParts(d, timeZone)
  const base = `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hours)}:${pad2(parts.minutes)}:${pad2(parts.seconds)}`

  if (timeZone === 'utc') {
    return `${base}Z`
  }

  const offsetMinutes = -d.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absMinutes = Math.abs(offsetMinutes)
  const oh = pad2(Math.floor(absMinutes / 60))
  const om = pad2(absMinutes % 60)
  return `${base}${sign}${oh}:${om}`
}

/**
 * 格式化为 UTC 日期字符串（YYYY-MM-DD）。
 */
export function formatUtcDateString(input: DateInput): string {
  const d = toValidDate(input)
  if (!d) return ''
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

/**
 * 获取当前 UTC 日期字符串（YYYY-MM-DD）。
 */
export function getTodayUtcDateString(now?: Date | number): string {
  return formatUtcDateString(toNowDate(now))
}

/**
 * 获取 N 天前的 UTC 日期字符串（YYYY-MM-DD）。
 */
export function getUtcDateStringDaysAgo(days: number, now?: Date | number): string {
  const safeDays = Number.isFinite(days) ? Math.max(0, Math.trunc(days)) : 0
  const baseMs = toNowDate(now).getTime()
  return formatUtcDateString(new Date(baseMs - safeDays * MS_PER_DAY))
}

/**
 * 获取当前 UTC 月首日字符串（YYYY-MM-01）。
 */
export function getUtcMonthStartDateString(now?: Date | number): string {
  const d = toNowDate(now)
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad2(d.getUTCMonth() + 1)}-01`
}

/**
 * 判断指定时间是否落在当前 UTC 日内。
 */
export function isTodayInUtc(input: DateInput, now?: Date | number): boolean {
  const dateStr = formatUtcDateString(input)
  if (!dateStr) return false
  return dateStr === getTodayUtcDateString(now)
}
