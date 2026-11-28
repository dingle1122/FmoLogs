import { computed, ref, watch } from 'vue'
import {
  formatUtcDate,
  type QsoPageResult,
  type QsoStatsSummary,
  type SourceConfig,
  type SpeakingHistoryItem
} from '@fmologs/qso-core'
import type { NavItemPref } from '@fmologs/app-data'
import { getBridge, type BridgeContext } from './engineInstance'
import { setLocalePreference, useI18nState, type LocalePreference } from '@/i18n'
import {
  getAvailableNavRoutes,
  MORE_ROUTE_ITEM,
  type NavRouteMeta
} from '@/router/navRegistry'

export type UtcDateRangePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last30days'
  | 'thisMonth'

/**
 * 纯 UTC 日期范围快捷计算（修正旧 LogsView 使用本地日期导致 UTC+8 00:00~08:00 查出 0 条的 Bug）。
 */
export function getUtcDateRangePreset(
  preset: UtcDateRangePreset,
  nowSeconds = Math.floor(Date.now() / 1000)
): { startUtcDate?: string; endUtcDate?: string } {
  if (preset === 'all') return {}
  const today = formatUtcDate(nowSeconds)
  if (preset === 'today') {
    return { startUtcDate: today, endUtcDate: today }
  }
  if (preset === 'yesterday') {
    const yest = formatUtcDate(nowSeconds - 86400)
    return { startUtcDate: yest, endUtcDate: yest }
  }
  if (preset === 'last7days') {
    return { startUtcDate: formatUtcDate(nowSeconds - 6 * 86400), endUtcDate: today }
  }
  if (preset === 'last30days') {
    return { startUtcDate: formatUtcDate(nowSeconds - 29 * 86400), endUtcDate: today }
  }
  // thisMonth
  const d = new Date(nowSeconds * 1000)
  const monthStart = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
  return { startUtcDate: monthStart, endUtcDate: today }
}

export function useBridge(ctx?: BridgeContext): BridgeContext {
  return ctx ?? getBridge()
}

export function useAppData(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)
  return bridge.appData
}

export function useSources(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)

  const primarySource = computed<SourceConfig | null>(() => {
    const id = bridge.viewScope.state.primarySourceId
    if (!id) return null
    return bridge.sources.value.find((s) => s.id === id) ?? null
  })

  async function saveSource(source: SourceConfig): Promise<void> {
    await bridge.engine.upsertSource(source)
    await bridge.refreshSources()
  }

  async function removeSource(sourceId: string): Promise<void> {
    await bridge.engine.removeSource(sourceId)
    await bridge.refreshSources()
  }

  return {
    sources: bridge.sources,
    viewScope: bridge.viewScope,
    primarySource,
    connectionStates: bridge.connectionStates,
    saveSource,
    removeSource,
    refreshSources: bridge.refreshSources
  }
}

export function useSync(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)
  const syncing = ref(false)
  const lastError = ref<string | null>(null)

  async function syncSource(sourceId: string, fullSync = false) {
    syncing.value = true
    lastError.value = null
    try {
      return await bridge.engine.syncSource(sourceId, { fullSync })
    } catch (err) {
      lastError.value = err instanceof Error ? err.message : String(err)
      throw err
    } finally {
      syncing.value = false
    }
  }

  async function syncSelectedSources(fullSync = false) {
    const ids = bridge.viewScope.activeQuerySourceIds.value
    syncing.value = true
    lastError.value = null
    try {
      const results = []
      for (const id of ids) {
        results.push(await bridge.engine.syncSource(id, { fullSync }))
      }
      return results
    } catch (err) {
      lastError.value = err instanceof Error ? err.message : String(err)
      throw err
    } finally {
      syncing.value = false
    }
  }

  return {
    syncing,
    lastError,
    progressBySource: bridge.syncProgressBySource,
    syncSource,
    syncSelectedSources
  }
}

export function useQsoLogs(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)

  const keyword = ref('')
  const startUtcDate = ref<string | undefined>(undefined)
  const endUtcDate = ref<string | undefined>(undefined)
  const page = ref(1)
  const pageSize = ref(50)
  const loading = ref(false)
  const result = ref<QsoPageResult>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 50,
    totalPages: 1
  })

  function applyUtcPreset(preset: UtcDateRangePreset, nowSeconds?: number) {
    const range = getUtcDateRangePreset(preset, nowSeconds)
    startUtcDate.value = range.startUtcDate
    endUtcDate.value = range.endUtcDate
    page.value = 1
  }

  async function refresh() {
    loading.value = true
    try {
      const callsigns = bridge.viewScope.activeQueryCallsigns.value
      result.value = await bridge.engine.queryPage({
        fromCallsigns: callsigns.length > 0 ? callsigns : undefined,
        keyword: keyword.value.trim() || undefined,
        startUtcDate: startUtcDate.value,
        endUtcDate: endUtcDate.value,
        page: page.value,
        pageSize: pageSize.value
      })
    } finally {
      loading.value = false
    }
  }

  watch(
    () => [bridge.dataRevision.value, bridge.viewScope.activeQueryCallsigns.value.join(',')],
    () => {
      if (bridge.initialized.value) {
        void refresh()
      }
    }
  )

  return {
    keyword,
    startUtcDate,
    endUtcDate,
    page,
    pageSize,
    loading,
    result,
    applyUtcPreset,
    refresh
  }
}

export function useQsoStats(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)
  const loading = ref(false)
  const stats = ref<QsoStatsSummary | null>(null)

  async function refresh(nowSeconds?: number) {
    loading.value = true
    try {
      const callsigns = bridge.viewScope.activeQueryCallsigns.value
      stats.value = await bridge.engine.getStats(
        {
          fromCallsigns: callsigns.length > 0 ? callsigns : undefined
        },
        nowSeconds
      )
    } finally {
      loading.value = false
    }
  }

  watch(
    () => [bridge.dataRevision.value, bridge.viewScope.activeQueryCallsigns.value.join(',')],
    () => {
      if (bridge.initialized.value) {
        void refresh()
      }
    }
  )

  return {
    loading,
    stats,
    refresh
  }
}

export function useRealtimeSpeaking(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)

  const currentPrimarySpeaking = computed<SpeakingHistoryItem | null>(() => {
    void bridge.speakingVersion.value
    const id = bridge.viewScope.state.primarySourceId
    if (!id) return null
    return bridge.engine.speaking.getCurrent(id)
  })

  const primaryHistory = computed<SpeakingHistoryItem[]>(() => {
    void bridge.speakingVersion.value
    const id = bridge.viewScope.state.primarySourceId
    if (!id) return []
    return bridge.engine.speaking.getHistory(id)
  })

  return {
    currentPrimarySpeaking,
    primaryHistory,
    dispose: () => {}
  }
}

export function useLocale(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)
  const i18n = useI18nState()

  async function setLocale(pref: LocalePreference): Promise<void> {
    await bridge.appData.preferences.setLocale(pref)
    setLocalePreference(pref)
  }

  async function loadLocale(): Promise<void> {
    const saved = await bridge.appData.preferences.getLocale()
    setLocalePreference(saved)
  }

  return {
    locale: i18n.locale,
    preference: i18n.preference,
    t: i18n.t,
    setLocale,
    loadLocale
  }
}

export type ResolvedNavItem = NavRouteMeta & { visible: boolean }

const sharedNavPrefs = ref<NavItemPref[]>([])
let navLoaded = false

function getDefaultNavPrefs(): NavItemPref[] {
  return getAvailableNavRoutes().map((item) => ({
    id: item.id,
    visible: item.defaultVisible
  }))
}

export function useNavigation(ctx?: BridgeContext) {
  const bridge = useBridge(ctx)

  if (sharedNavPrefs.value.length === 0) {
    sharedNavPrefs.value = getDefaultNavPrefs()
  }

  async function loadNavConfig(): Promise<void> {
    const available = getAvailableNavRoutes()
    const defaultIds = available.map((r) => r.id)
    const defaultVisibleIds = available.filter((r) => r.defaultVisible).map((r) => r.id)
    sharedNavPrefs.value = await bridge.appData.navigation.load(defaultIds, [], defaultVisibleIds)
    navLoaded = true
  }

  if (!navLoaded) {
    void loadNavConfig()
  }

  const orderedNavItems = computed<ResolvedNavItem[]>(() => {
    const availableMap = new Map(getAvailableNavRoutes().map((r) => [r.id, r]))
    const result: ResolvedNavItem[] = []
    for (const pref of sharedNavPrefs.value) {
      const meta = availableMap.get(pref.id)
      if (meta) {
        result.push({ ...meta, visible: pref.visible })
      }
    }
    return result
  })

  const primaryNavRoutes = computed<NavRouteMeta[]>(() => {
    const visibleItems = orderedNavItems.value.filter((item) => item.visible)
    return [...visibleItems, MORE_ROUTE_ITEM]
  })

  const moreNavRoutes = computed<NavRouteMeta[]>(() => {
    const hiddenItems = orderedNavItems.value.filter((item) => !item.visible)
    if (hiddenItems.length > 0) return hiddenItems
    return orderedNavItems.value.filter((item) => item.id === 'settings' || item.id === 'about')
  })

  async function setNavItemVisible(id: string, visible: boolean): Promise<void> {
    const next = sharedNavPrefs.value.map((item) =>
      item.id === id ? { ...item, visible } : item
    )
    sharedNavPrefs.value = await bridge.appData.navigation.save(next)
  }

  async function moveNavItem(id: string, delta: -1 | 1): Promise<void> {
    const list = [...sharedNavPrefs.value]
    const idx = list.findIndex((item) => item.id === id)
    if (idx === -1) return
    const targetIdx = idx + delta
    if (targetIdx < 0 || targetIdx >= list.length) return
    const [moved] = list.splice(idx, 1)
    list.splice(targetIdx, 0, moved)
    sharedNavPrefs.value = await bridge.appData.navigation.save(list)
  }

  async function resetNavConfig(): Promise<void> {
    const available = getAvailableNavRoutes()
    const defaultIds = available.map((r) => r.id)
    const defaultVisibleIds = available.filter((r) => r.defaultVisible).map((r) => r.id)
    sharedNavPrefs.value = await bridge.appData.navigation.reset(defaultIds, [], defaultVisibleIds)
  }

  return {
    orderedNavItems,
    primaryNavRoutes,
    moreNavRoutes,
    loadNavConfig,
    setNavItemVisible,
    moveNavItem,
    resetNavConfig
  }
}
