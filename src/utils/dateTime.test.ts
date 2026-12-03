import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatCompactLocalDateTime,
  formatDateTime,
  formatDateTimeParts,
  formatIsoDateTime,
  formatUtcDateString,
  getTodayUtcDateString,
  getUtcDateStringDaysAgo,
  getUtcMonthStartDateString,
  isTodayInUtc,
  unixSecondsToDate
} from './dateTime'

describe('src/utils/dateTime 统一日期时间工具', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('unixSecondsToDate 显式校验秒级时间戳并过滤无效值', () => {
    const d = unixSecondsToDate(1760000000)
    expect(d).toBeInstanceOf(Date)
    expect(d?.getTime()).toBe(1760000000 * 1000)

    const strD = unixSecondsToDate(' 1760000000 ')
    expect(strD).toBeInstanceOf(Date)
    expect(strD?.getTime()).toBe(1760000000 * 1000)

    expect(unixSecondsToDate(0)).toBeNull()
    expect(unixSecondsToDate('0')).toBeNull()
    expect(unixSecondsToDate(-10)).toBeNull()
    expect(unixSecondsToDate('-10')).toBeNull()
    expect(unixSecondsToDate('')).toBeNull()
    expect(unixSecondsToDate('2026-01-01')).toBeNull()
    expect(unixSecondsToDate('abc')).toBeNull()
    expect(unixSecondsToDate(Number.NaN)).toBeNull()
    expect(unixSecondsToDate(Number.POSITIVE_INFINITY)).toBeNull()
    expect(unixSecondsToDate(null)).toBeNull()
    expect(unixSecondsToDate(undefined)).toBeNull()
  })

  it('formatDateTime 与 formatDateTimeParts 保持 24 小时制并正确处理午夜 00:xx', () => {
    const utcMidnight = new Date(Date.UTC(2026, 0, 5, 0, 4, 5))
    expect(formatDateTime(utcMidnight, { timeZone: 'utc' })).toBe('2026-01-05 00:04:05')
    expect(formatDateTimeParts(utcMidnight, { timeZone: 'utc' })).toEqual({
      date: '2026-01-05',
      time: '00:04:05'
    })

    const localMidnight = new Date(2026, 0, 5, 0, 4, 5)
    expect(formatDateTime(localMidnight)).toBe('2026-01-05 00:04:05')

    const localAfternoon = new Date(2026, 0, 5, 13, 4, 5)
    expect(formatDateTime(localAfternoon)).toBe('2026-01-05 13:04:05')
    expect(formatDateTime(localAfternoon, { dateFormat: 'MM-DD', timeFormat: 'HH:mm' })).toBe(
      '01-05 13:04'
    )
    expect(formatDateTime(localAfternoon, { dateFormat: 'none', timeFormat: 'HH:mm' })).toBe(
      '13:04'
    )
    expect(formatDateTime(localAfternoon, { timeFormat: 'none' })).toBe('2026-01-05')

    // 无效或 0 毫秒输入走 fallback，但 Date(0) 实例仍视为合法日期
    expect(formatDateTime(0)).toBe('')
    expect(formatDateTime(0, { fallback: '-' })).toBe('-')
    expect(formatDateTime(-100, { fallback: '-' })).toBe('-')
    expect(formatDateTime(Number.NaN, { fallback: '-' })).toBe('-')
    expect(formatDateTime('', { fallback: '-' })).toBe('-')
    expect(formatDateTime('not-a-date', { fallback: '-' })).toBe('-')
    expect(formatDateTime(null, { fallback: '-' })).toBe('-')
    expect(formatDateTime(new Date(Number.NaN), { fallback: '-' })).toBe('-')
    expect(formatDateTime(new Date(0), { timeZone: 'utc' })).toBe('1970-01-01 00:00:00')
  })

  it('formatDateTime 支持 showUtcOffset 并兼容零偏移、整小时及半小时时区', () => {
    const sample = new Date(Date.UTC(2026, 4, 10, 12, 0, 0))
    expect(formatDateTime(sample, { timeZone: 'utc', showUtcOffset: true })).toBe(
      '2026-05-10 12:00:00 UTC+0'
    )

    const localSample = new Date(2026, 4, 10, 8, 30, 0)
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0)
    expect(formatDateTime(localSample, { timeZone: 'local', showUtcOffset: true })).toBe(
      '2026-05-10 08:30:00 UTC+0'
    )

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-480)
    expect(formatDateTime(localSample, { timeZone: 'local', showUtcOffset: true })).toBe(
      '2026-05-10 08:30:00 UTC+8'
    )

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(300)
    expect(formatDateTime(localSample, { timeZone: 'local', showUtcOffset: true })).toBe(
      '2026-05-10 08:30:00 UTC-5'
    )

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-330)
    expect(formatDateTime(localSample, { timeZone: 'local', showUtcOffset: true })).toBe(
      '2026-05-10 08:30:00 UTC+5:30'
    )
  })

  it('formatIsoDateTime 显式区分 local 与 utc 并输出正确的偏移', () => {
    const utcDate = new Date(Date.UTC(2026, 0, 1, 0, 4, 5))
    expect(formatIsoDateTime(utcDate, 'utc')).toBe('2026-01-01T00:04:05Z')

    // 未 mock 时验证本地 ISO 串可解析回同一时刻
    const localIso = formatIsoDateTime(utcDate, 'local')
    expect(localIso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/)
    expect(Date.parse(localIso)).toBe(utcDate.getTime())

    const localSample = new Date(2026, 0, 1, 8, 30, 0)
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-480)
    expect(formatIsoDateTime(localSample, 'local')).toBe('2026-01-01T08:30:00+08:00')

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0)
    expect(formatIsoDateTime(localSample, 'local')).toBe('2026-01-01T08:30:00+00:00')

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(300)
    expect(formatIsoDateTime(localSample, 'local')).toBe('2026-01-01T08:30:00-05:00')

    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-330)
    expect(formatIsoDateTime(localSample, 'local')).toBe('2026-01-01T08:30:00+05:30')

    expect(formatIsoDateTime(null, 'local')).toBe('')
    expect(formatIsoDateTime(0, 'utc')).toBe('')
  })

  it('formatCompactLocalDateTime 同日省日期、跨日补 MM-DD、跨年补 YYYY-MM-DD', () => {
    const now = new Date(2026, 4, 10, 0, 5, 0)

    const sameDay = new Date(2026, 4, 10, 0, 1, 9)
    expect(formatCompactLocalDateTime(sameDay, { now })).toBe('00:01:09')
    expect(formatCompactLocalDateTime(sameDay, { now, timeFormat: 'HH:mm' })).toBe('00:01')

    const prevDaySameYear = new Date(2026, 4, 9, 23, 50, 12)
    expect(formatCompactLocalDateTime(prevDaySameYear, { now })).toBe('05-09 23:50:12')

    const prevYear = new Date(2025, 11, 31, 23, 59, 59)
    expect(formatCompactLocalDateTime(prevYear, { now })).toBe('2025-12-31 23:59:59')

    expect(formatCompactLocalDateTime(null, { now, fallback: '-' })).toBe('-')
  })

  it('UTC 业务日界工具精确计算日期与跨日边界', () => {
    const march3 = Date.UTC(2026, 2, 3, 12, 0, 0)
    expect(formatUtcDateString(Date.UTC(2026, 0, 1, 23, 59, 59))).toBe('2026-01-01')
    expect(formatUtcDateString(0)).toBe('')
    expect(getTodayUtcDateString(march3)).toBe('2026-03-03')
    expect(getUtcDateStringDaysAgo(6, march3)).toBe('2026-02-25')
    expect(getUtcMonthStartDateString(Date.UTC(2026, 11, 25, 20, 0, 0))).toBe('2026-12-01')

    const utcJan1Start = Date.UTC(2026, 0, 1, 0, 5, 0)
    const utcDec31End = Date.UTC(2025, 11, 31, 23, 55, 0)
    const utcJan1End = Date.UTC(2026, 0, 1, 23, 55, 0)
    expect(isTodayInUtc(utcDec31End, utcJan1Start)).toBe(false)
    expect(isTodayInUtc(utcJan1End, utcJan1Start)).toBe(true)
    expect(isTodayInUtc(null, utcJan1Start)).toBe(false)
  })
})
