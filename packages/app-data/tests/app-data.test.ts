import { describe, expect, it } from 'vitest'
import {
  DASHBOARD_KEYS,
  DEFAULT_THEME_ID,
  NAV_CONFIG_KEY,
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

  it('navigation 固定 3 主空位 + 2 图标空位、去重补齐、v1 迁移与一键恢复默认', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)
    const available = ['logs', 'oldFriends', 'messages', 'dashboard', 'settings', 'top20', 'about']
    const defaultPrimary = ['logs', 'oldFriends', 'messages']
    const defaultAction = ['dashboard', 'settings']

    // 保存自定义布局（含失效项与重复项，验证自动过滤与补齐）
    await appData.navigation.saveLayout({
      primaryIds: ['dashboard', 'obsolete-item', 'logs'],
      actionIds: ['dashboard', 'top20']
    })

    const loaded = await appData.navigation.loadLayout(available, defaultPrimary, defaultAction)
    expect(loaded).toEqual({
      primaryIds: ['dashboard', 'logs', 'oldFriends'],
      actionIds: ['top20', 'settings']
    })

    // 一键恢复默认
    const reset = await appData.navigation.resetLayout(available, defaultPrimary, defaultAction)
    expect(reset).toEqual({
      primaryIds: defaultPrimary,
      actionIds: defaultAction
    })

    // 兼容旧版 v1 配置自动迁移
    await kv.setItem(
      NAV_CONFIG_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'messages', visible: true },
          { id: 'top20', visible: true },
          { id: 'logs', visible: false },
          { id: 'oldFriends', visible: true }
        ]
      })
    )
    const migrated = await appData.navigation.loadLayout(available, defaultPrimary, defaultAction)
    expect(migrated).toEqual({
      primaryIds: ['messages', 'top20', 'oldFriends'],
      actionIds: ['dashboard', 'settings']
    })
  })

  it('theme 预设管理与 CSS 校验', async () => {
    const kv = new MemoryKeyValueStorage()
    const appData = createAppDataStore(kv)

    expect(validateThemeCss('').valid).toBe(false)
    expect(validateThemeCss(':root { --brand-primary: #f00;').valid).toBe(false)
    expect(validateThemeCss('<script>alert(1)</script>').valid).toBe(false)
    expect(validateThemeCss(':root { --brand-primary: #1a73e8; }').valid).toBe(true)
    expect(validateThemeCss('/* 示例 { 注释 */ .badge::after { content: "}"; }').valid).toBe(true)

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

  it('12. validateThemeCss 安全拦截、setViewScope trim 归一化与 DashboardRepository 拒绝数组配置', async () => {
    // 拦截 </style>、@import、expression(、外部/危险 url(...)、未闭合注释与引号
    expect(validateThemeCss('body { color: red; }</style><img src=x>').valid).toBe(false)
    expect(validateThemeCss('@import url("https://evil.com/a.css");').valid).toBe(false)
    expect(validateThemeCss('body { width: expression(alert(1)); }').valid).toBe(false)
    expect(validateThemeCss('body { background: url(https://evil.com/bg.png); }').valid).toBe(false)
    expect(validateThemeCss('body { background: url(//evil.com/bg.png); }').valid).toBe(false)
    expect(validateThemeCss('body { background: url(javascript:alert(1)); }').valid).toBe(false)
    expect(validateThemeCss('body { background: url(data:text/html,abc); }').valid).toBe(false)
    expect(validateThemeCss('@\\69 mport "https://evil.com/a.css";').valid).toBe(false)
    expect(validateThemeCss('body { background: u\\72 l(https://evil.com/bg.png); }').valid).toBe(
      false
    )
    expect(validateThemeCss('body { background: url(\\68 ttps://evil.com/bg.png); }').valid).toBe(
      false
    )
    expect(
      validateThemeCss('body { background-image: image-set("https://evil.com/p.png" 1x); }').valid
    ).toBe(false)
    expect(
      validateThemeCss('body { --a: "/*"; background: url("https://evil.com/x.png"); --b: "*/"; }')
        .valid
    ).toBe(false)
    expect(validateThemeCss('body { background: url("http\\\ns://evil.com/x.png"); }').valid).toBe(
      false
    )
    expect(validateThemeCss('@\\69\r\nmport "https://evil.com/x.css";').valid).toBe(false)
    expect(
      validateThemeCss(
        'body { background-image: image-set("a.png" type("image/png") 1x, "https://evil.com/x.png" 2x); }'
      ).valid
    ).toBe(false)
    expect(validateThemeCss('body { color: red; } /* unclosed comment').valid).toBe(false)
    expect(validateThemeCss('body { content: "unclosed; }').valid).toBe(false)
    // 允许 data:image/*
    expect(validateThemeCss('body { background: url(data:image/png;base64,AAAA); }').valid).toBe(
      true
    )

    // setViewScope 对 primarySourceId 做 trim() || null
    const kv = new MemoryKeyValueStorage({
      [DASHBOARD_KEYS.CONFIG]: '[]'
    })
    const appData = createAppDataStore(kv)
    const scope1 = await appData.preferences.setViewScope({
      primarySourceId: '   ',
      selectedSourceIds: [' src-1 ', '   '],
      multiSelectMode: false
    })
    expect(scope1.primarySourceId).toBeNull()
    expect(scope1.selectedSourceIds).toEqual(['src-1'])

    const scope2 = await appData.preferences.setViewScope({
      primarySourceId: '  src-2  ',
      selectedSourceIds: ['src-2'],
      multiSelectMode: false
    })
    expect(scope2.primarySourceId).toBe('src-2')

    // DashboardRepository.load 遇到数组 JSON 时不将其当作有效配置对象
    const dash = await appData.dashboard.load()
    expect(dash.layout.length).toBe(4)
    expect(dash.stationInfoLayout.length).toBe(8)
    expect(dash.heroElements['local-time']).toBe(true)
  })
})
