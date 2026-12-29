import { beforeEach, describe, expect, it } from 'vitest'
import { setLocalePreference } from '@/i18n'
import { resolveHeroClockState } from '@/composables/useDashboardClock'
import {
  bearingToDirection,
  calcBearing,
  formatCoordinate,
  formatDistanceKm,
  formatGridAddress,
  gridToLatLng,
  haversineDistance,
  latLngToGrid,
  splitCoordinate
} from './geo'

describe('src/utils/geo', () => {
  beforeEach(() => {
    setLocalePreference('zh-CN')
  })

  it('gridToLatLng 正确解析 4 位与 6 位网格并拒绝非法输入', () => {
    expect(gridToLatLng('')).toBeNull()
    expect(gridToLatLng('PM')).toBeNull()
    expect(gridToLatLng('ZZ99')).toBeNull()

    const square = gridToLatLng('pm00')
    expect(square).toEqual({ lat: 30.5, lng: 121 })

    const subSquare = gridToLatLng('PM00AA')
    expect(subSquare).not.toBeNull()
    expect(subSquare!.lat).toBeCloseTo(30.0 + 1.25 / 60, 5)
    expect(subSquare!.lng).toBeCloseTo(120.0 + 2.5 / 60, 5)
  })

  it('latLngToGrid 与 gridToLatLng 往返一致', () => {
    const grid = latLngToGrid(30.2741, 120.1551)
    expect(grid).toMatch(/^[A-R]{2}\d{2}[A-X]{2}$/)
    expect(latLngToGrid(Number.NaN, 120)).toBe('')
  })

  it('距离、方位角与方向文案计算正确', () => {
    const dist = haversineDistance(30, 120, 31, 120)
    expect(dist).toBeGreaterThan(110)
    expect(dist).toBeLessThan(112)
    expect(haversineDistance(30, 120, 30, 120)).toBe(0)

    expect(calcBearing(30, 120, 31, 120)).toBeCloseTo(0, 3)
    expect(calcBearing(30, 120, 30, 121)).toBeCloseTo(90, 0)
    expect(calcBearing(31, 120, 30, 120)).toBeCloseTo(180, 3)
    expect(calcBearing(30, 121, 30, 120)).toBeCloseTo(270, 0)

    expect(bearingToDirection(0)).toBe('北')
    expect(bearingToDirection(90)).toBe('东')
    expect(bearingToDirection(180)).toBe('南')
    expect(bearingToDirection(270)).toBe('西')
    expect(bearingToDirection(355)).toBe('北')
  })

  it('formatDistanceKm 与坐标拆分格式化正确', () => {
    expect(formatDistanceKm(Number.NaN)).toBe('')
    expect(formatDistanceKm(0.456)).toBe('456m')
    expect(formatDistanceKm(12.34)).toBe('12.3km')
    expect(formatCoordinate(120.15)).toBe('120.15')
    expect(formatCoordinate(120)).toBe('120')
    expect(splitCoordinate(30.2741)).toEqual({ integer: '30', fraction: '2741' })
    expect(splitCoordinate(30)).toEqual({ integer: '30', fraction: '' })
  })

  it('formatGridAddress 去重拼接省市区并回退国家', () => {
    expect(formatGridAddress(null)).toBe('')
    expect(formatGridAddress({ province: '上海市', city: '上海市', district: '浦东新区' })).toBe(
      '上海市-浦东新区'
    )
    expect(formatGridAddress({ province: '浙江省', city: '杭州市', district: '西湖区' })).toBe(
      '浙江省-杭州市-西湖区'
    )
    expect(formatGridAddress({ country: '中国', province: '', city: '', district: '' })).toBe(
      '中国'
    )
  })
})

describe('resolveHeroClockState', () => {
  it('无发言人时无论单设备还是多设备均不显示时钟', () => {
    expect(
      resolveHeroClockState({
        hasSpeaker: false,
        localTime: true,
        utcTime: true,
        hasClockPrefix: false
      })
    ).toEqual({
      showClock: false,
      showStackedClock: false,
      showClockBar: false
    })

    expect(
      resolveHeroClockState({
        hasSpeaker: false,
        localTime: true,
        utcTime: true,
        hasClockPrefix: true
      })
    ).toEqual({
      showClock: false,
      showStackedClock: false,
      showClockBar: true
    })
  })

  it('有发言人时按配置正确显示时钟与堆叠模式', () => {
    expect(
      resolveHeroClockState({
        hasSpeaker: true,
        localTime: true,
        utcTime: true
      })
    ).toEqual({
      showClock: true,
      showStackedClock: true,
      showClockBar: true
    })

    expect(
      resolveHeroClockState({
        hasSpeaker: true,
        localTime: true,
        utcTime: false
      })
    ).toEqual({
      showClock: true,
      showStackedClock: false,
      showClockBar: true
    })

    expect(
      resolveHeroClockState({
        hasSpeaker: true,
        localTime: false,
        utcTime: false,
        hasClockPrefix: false
      })
    ).toEqual({
      showClock: false,
      showStackedClock: false,
      showClockBar: false
    })
  })
})
