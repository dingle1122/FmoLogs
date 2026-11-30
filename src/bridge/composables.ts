import { computed, ref } from 'vue'
import type { NavItemPref } from '@fmologs/app-data'
import { getBridge, type BridgeContext } from './engineInstance'
import { setLocalePreference, useI18nState, type LocalePreference } from '@/i18n'
import { getAvailableNavRoutes, MORE_ROUTE_ITEM, type NavRouteMeta } from '@/router/navRegistry'

export function useLocale(ctx?: BridgeContext) {
  const bridge = ctx ?? getBridge()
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
  const bridge = ctx ?? getBridge()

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
    const next = sharedNavPrefs.value.map((item) => (item.id === id ? { ...item, visible } : item))
    sharedNavPrefs.value = await bridge.appData.navigation.save(next)
  }

  async function moveNavItem(id: string, delta: -1 | 1): Promise<void> {
    const list = [...sharedNavPrefs.value]
    const idx = list.findIndex((item) => item.id === id)
    if (idx === -1) return
    const targetIdx = idx + delta
    if (targetIdx < 0 || targetIdx >= list.length) return
    const temp = list[idx]
    list[idx] = list[targetIdx]
    list[targetIdx] = temp
    sharedNavPrefs.value = await bridge.appData.navigation.save(list)
  }

  async function resetNavConfig(): Promise<void> {
    sharedNavPrefs.value = await bridge.appData.navigation.save(getDefaultNavPrefs())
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
