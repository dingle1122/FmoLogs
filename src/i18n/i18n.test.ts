import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { MemoryKeyValueStorage } from '@fmologs/app-data'
import type { EngineHostHooks } from '@fmologs/qso-core'
import { createBridgeContext, useLocale } from '@/bridge'
import { resolveGridAddress } from '@/services/gridService'
import { formatFreqMhz, formatRelativeTime } from './format'
import { resolveLocale, setLocalePreference, t } from './index'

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

  it('无重载切换中英文并支持参数插值与相对时间格式化', () => {
    const now = 1_760_000_000_000
    setLocalePreference('zh-CN')
    expect(t('nav.logs')).toBe('通联日志')
    expect(formatRelativeTime(now - 180_000, now)).toBe('3 分钟前')
    expect(formatFreqMhz(145450000)).toBe('145.4500 MHz')

    setLocalePreference('en-US')
    expect(t('nav.logs')).toBe('QSO Logs')
    expect(formatRelativeTime(now - 180_000, now)).toBe('3m ago')
    expect(t('errors.ERR_WS_API_ERROR', { code: 403 })).toBe('Device returned error (code: 403)')

    // 恢复默认
    setLocalePreference('zh-CN')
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

      // 非 zh-CN 语言下 resolveGridAddress 不返回中文逆地理地名
      expect(await resolveGridAddress('PM00AA', 'en-US')).toBeNull()
    } finally {
      setLocalePreference('zh-CN')
      await bridge.dispose()
      if ('db' in bridge.engine.storage) {
        await (bridge.engine.storage as any).db.delete()
      }
    }
  })
})
