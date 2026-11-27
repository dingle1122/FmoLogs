import { describe, expect, it } from 'vitest'
import {
  DASHBOARD_KEYS,
  DEFAULT_THEME_ID,
  MemoryKeyValueStorage,
  createAppDataStore,
  validateThemeCss
} from '../src/index'

describe('@fmologs/app-data 私有业务数据层', () => {
  it('preferences 与 ViewScope 读写及边界裁剪', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)

    expect(await appData.preferences.getAudioVolume()).toBe(100)
    expect(await appData.preferences.setAudioVolume(260)).toBe(200)
    expect(await appData.preferences.setAudioVolume(-10)).toBe(0)

    expect(await appData.preferences.getPrioritizeToday()).toBe(false)
    await appData.preferences.setPrioritizeToday(true)
    expect(await appData.preferences.getPrioritizeToday()).toBe(true)

    const savedScope = await appData.preferences.setViewScope({
      primarySourceId: 'src-1',
      selectedSourceIds: ['src-1', 'src-2', 'src-1'],
      multiSelectMode: true
    })
    expect(savedScope.selectedSourceIds).toEqual(['src-1', 'src-2'])
    expect(await appData.preferences.getViewScope()).toEqual(savedScope)

    // locale 偏好默认 auto，支持切换并持久化
    expect(await appData.preferences.getLocale()).toBe('auto')
    expect(await appData.preferences.setLocale('en-US')).toBe('en-US')
    expect(await appData.preferences.getLocale()).toBe('en-US')
  })

  it('navigation 自定义菜单排序、新增自动补齐、固定可见与一键恢复默认', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)
    const defaults = ['logs', 'dashboard', 'messages', 'settings']

    await appData.navigation.save([
      { id: 'dashboard', visible: true },
      { id: 'logs', visible: false },
      { id: 'obsolete-item', visible: true }
    ])

    const loaded = await appData.navigation.load(defaults, ['logs'])
    expect(loaded).toEqual([
      { id: 'dashboard', visible: true },
      { id: 'logs', visible: true }, // pinnedVisible 强制保持可见
      { id: 'messages', visible: true }, // 新增菜单自动补齐
      { id: 'settings', visible: true }
    ])

    const reset = await appData.navigation.reset(defaults)
    expect(reset.map((i) => i.id)).toEqual(defaults)
  })

  it('theme 预设管理与 CSS 校验', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)

    expect(validateThemeCss('').valid).toBe(false)
    expect(validateThemeCss(':root { --brand-primary: #f00;').valid).toBe(false)
    expect(validateThemeCss('<script>alert(1)</script>').valid).toBe(false)
    expect(validateThemeCss(':root { --brand-primary: #1a73e8; }').valid).toBe(true)

    await appData.theme.upsertTheme({
      id: 'dark-blue',
      name: '深蓝主题',
      css: ':root { --brand-primary: #1a73e8; }',
      createdAt: 1000,
      updatedAt: 1000
    })
    await appData.theme.setActiveThemeId('dark-blue')
    expect(await appData.theme.getActiveThemeId()).toBe('dark-blue')

    await appData.theme.deleteTheme('dark-blue')
    expect(await appData.theme.getActiveThemeId()).toBe(DEFAULT_THEME_ID)
    expect(await appData.theme.listThemes()).toEqual([])
  })

  it('dashboard 自动迁移 LEGACY_DASHBOARD_* 旧键并清理', async () => {
    const kv = new MemoryKeyValueStorage({
      [DASHBOARD_KEYS.LEGACY_LAYOUT]: JSON.stringify([
        { id: 'today-contacts', visible: true },
        { id: 'recent-speaking', visible: false }
      ]),
      [DASHBOARD_KEYS.LEGACY_HERO_ELEMENTS]: JSON.stringify({
        watermark: false,
        callsign: true
      })
    })
    const appData = createAppDataStore(kv)

    const config = await appData.dashboard.load()
    expect(config.layout[0]).toEqual({ id: 'today-contacts', visible: true })
    expect(config.layout[1]).toEqual({ id: 'recent-speaking', visible: false })
    expect(config.layout.length).toBe(4)
    expect(config.heroElements.watermark).toBe(false)
    expect(config.heroElements['local-time']).toBe(true)

    // 旧键已清理，新键已写入
    expect(await kv.getItem(DASHBOARD_KEYS.LEGACY_LAYOUT)).toBeNull()
    expect(await kv.getItem(DASHBOARD_KEYS.CONFIG)).not.toBeNull()
  })

  it('aprs 与 location 配置持久化', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)

    const servers = await appData.aprs.getServerList()
    expect(servers[0]?.id).toBe('default')

    for (let i = 0; i < 25; i++) {
      await appData.aprs.appendHistory({
        operationType: 'send',
        success: true,
        type: 'cmd',
        message: `msg-${i}`
      })
    }
    const history = await appData.aprs.getHistory()
    expect(history.length).toBe(20)
    expect(history[0]?.message).toBe('msg-24')

    await appData.location.setEnabled(true)
    await appData.location.setIntervalSeconds(120)
    expect(await appData.location.load()).toEqual({ enabled: true, intervalSeconds: 120 })
  })

  it('speakingHistory 按 sourceId 隔离持久化、1 小时裁剪与旧 single 键清理', async () => {
    const kv = new MemoryKeyValueStorage({
      fmo_speaking_history_single: '[{"callsign":"OLD"}]',
      fmo_history_events_single: '[]'
    })
    const appData = createAppDataStore(kv)
    await appData.speakingHistory.cleanupLegacySingleKeys()
    expect(await kv.getItem('fmo_speaking_history_single')).toBeNull()
    expect(await kv.getItem('fmo_history_events_single')).toBeNull()

    const now = 1_760_000_000_000
    await appData.speakingHistory.save(
      'src-1',
      [
        { sourceId: 'src-1', callsign: 'BG5AAA', startedAt: now - 1000, lastSeenAt: now - 1000 },
        {
          sourceId: 'src-1',
          callsign: 'OLD111',
          startedAt: now - 7_200_000,
          lastSeenAt: now - 7_200_000
        }
      ],
      now
    )
    const loaded = await appData.speakingHistory.load('src-1', now)
    expect(loaded.map((i) => i.callsign)).toEqual(['BG5AAA'])
  })
})
