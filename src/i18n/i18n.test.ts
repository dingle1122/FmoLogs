import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { MemoryKeyValueStorage } from '@fmologs/app-data'
import type { EngineHostHooks } from '@fmologs/qso-core'
import { createBridgeContext, useLocale } from '@/bridge'
import { resolveGridAddress } from '@/platform/gridService'
import { formatFreqMhz, formatRelativeTime } from './format'
import {
  ensureLocaleLoaded,
  resolveLocale,
  setLocalePreference,
  setLocalePreferenceAsync,
  t,
  translateIfExists
} from './index'
import type { MessageKey } from './types'

const dummyHooks: EngineHostHooks = {
  httpFetch: fetch,
  downloadBinary: async () => ({ data: new Uint8Array(), headers: {} }),
  saveFile: async () => undefined
}

describe('src/i18n 国际化与 Chrome 51 安全格式化', () => {
  it('resolveLocale 支持 auto 检测与回退至 zh-CN', () => {
    expect(resolveLocale('auto', ['en-US', 'zh-CN'])).toBe('en-US')
    expect(resolveLocale('auto', ['zh-TW'])).toBe('zh-CN')
    expect(resolveLocale('auto', ['ja-JP'])).toBe('zh-CN')
    expect(resolveLocale('en-US', ['zh-CN'])).toBe('en-US')
  })

  it('无重载切换中英文并支持参数插值与相对时间格式化', async () => {
    const now = 1_760_000_000_000
    setLocalePreference('zh-CN')
    expect(t('nav.logs')).toBe('通联日志')
    expect(formatRelativeTime(now - 180_000, now)).toBe('3 分钟前')
    expect(formatFreqMhz(145450000)).toBe('145.4500 MHz')

    await setLocalePreferenceAsync('en-US')
    expect(t('nav.logs')).toBe('Logs')
    expect(formatRelativeTime(now - 180_000, now)).toBe('3m')
    expect(t('errors.ERR_WS_API_ERROR', { code: 403 })).toBe('Device returned error (code: 403)')

    // 恢复默认
    setLocalePreference('zh-CN')
  })

  it('formatRelativeTime 对非有限数或无效时间戳返回空字符串', () => {
    const now = 1_760_000_000_000
    setLocalePreference('zh-CN')
    expect(formatRelativeTime(Number.NaN, now)).toBe('')
    expect(formatRelativeTime(Number.POSITIVE_INFINITY, now)).toBe('')
    expect(formatRelativeTime(0, now)).toBe('')
    expect(formatRelativeTime(-1000, now)).toBe('')
    expect(formatRelativeTime(now - 5000, Number.NaN)).toBe('')
  })

  it('translateIfExists 与日历 12 个月份字典在中英文下保持完整', async () => {
    const monthKeys: readonly MessageKey[] = [
      'logs.calendar.months.0',
      'logs.calendar.months.1',
      'logs.calendar.months.2',
      'logs.calendar.months.3',
      'logs.calendar.months.4',
      'logs.calendar.months.5',
      'logs.calendar.months.6',
      'logs.calendar.months.7',
      'logs.calendar.months.8',
      'logs.calendar.months.9',
      'logs.calendar.months.10',
      'logs.calendar.months.11'
    ]

    setLocalePreference('zh-CN')
    expect(translateIfExists('nav.logs')).toBe('通联日志')
    expect(translateIfExists('errors.ERR_WS_API_ERROR', { code: 500 })).toBe(
      '设备返回错误 (code: 500)'
    )
    expect(translateIfExists('non.existent.key')).toBeUndefined()
    expect(monthKeys.map((k) => t(k))).toEqual([
      '1月',
      '2月',
      '3月',
      '4月',
      '5月',
      '6月',
      '7月',
      '8月',
      '9月',
      '10月',
      '11月',
      '12月'
    ])

    await setLocalePreferenceAsync('en-US')
    expect(translateIfExists('nav.logs')).toBe('Logs')
    expect(translateIfExists('non.existent.key')).toBeUndefined()
    expect(monthKeys.map((k) => t(k))).toEqual([
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec'
    ])

    setLocalePreference('zh-CN')
  })

  it('ensureLocaleLoaded 支持按需加载 en-US 字典并幂等返回', async () => {
    await ensureLocaleLoaded('en-US')
    await ensureLocaleLoaded('en-US')
    expect(setLocalePreference('en-US')).toBe('en-US')
    expect(t('nav.settings')).toBe('Settings')
    setLocalePreference('zh-CN')
    expect(t('nav.settings')).toBe('设置')
  })

  it('useLocale 与 @fmologs/app-data 联动持久化且初始化自动恢复', async () => {
    const kv = new MemoryKeyValueStorage()
    const bridge = createBridgeContext({
      dbName: `i18n_bridge_${Date.now()}`,
      kvStorage: kv,
      hooks: dummyHooks,
      bindLifecycleProbes: false
    })

    try {
      await bridge.init({
        reader: {
          readLegacyLogs: async () => [],
          readLegacyAddresses: async () => null
        }
      })

      const loc = useLocale(bridge)
      await loc.setLocale('en-US')
      expect(loc.locale.value).toBe('en-US')
      expect(await bridge.appData.preferences.getLocale()).toBe('en-US')

      // 模拟重新加载后自动恢复
      setLocalePreference('zh-CN')
      await loc.loadLocale()
      expect(loc.locale.value).toBe('en-US')

      // 空网格返回 null
      expect(await resolveGridAddress('')).toBeNull()
    } finally {
      setLocalePreference('zh-CN')
      await bridge.dispose()
      if ('db' in bridge.engine.storage) {
        await (bridge.engine.storage as any).db.delete()
      }
    }
  })
})
