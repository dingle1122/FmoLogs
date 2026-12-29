import { computed, ref } from 'vue'
import { reconcileNavLayout, type NavLayoutState } from '@fmologs/app-data'
import { getBridge, mirrorLocalePreference, type BridgeContext } from './engineInstance'
import { setLocalePreferenceAsync, useI18nState, type LocalePreference } from '@/i18n'
import {
  DEFAULT_ACTION_NAV_IDS,
  DEFAULT_PRIMARY_NAV_IDS,
  getAvailableNavRoutes,
  MORE_ROUTE_ITEM,
  type NavRouteMeta
} from '@/router/navRegistry'

export function useLocale(ctx?: BridgeContext) {
  const bridge = ctx ?? getBridge()
  const i18n = useI18nState()

  async function setLocale(pref: LocalePreference): Promise<void> {
    await bridge.appData.preferences.setLocale(pref)
    await setLocalePreferenceAsync(pref)
    mirrorLocalePreference(pref)
  }

  async function loadLocale(): Promise<void> {
    const saved = await bridge.appData.preferences.getLocale()
    await setLocalePreferenceAsync(saved)
    mirrorLocalePreference(saved)
  }

  return {
    locale: i18n.locale,
    preference: i18n.preference,
    t: i18n.t,
    setLocale,
    loadLocale
  }
}

export type NavSlotGroup = 'primary' | 'action'

export interface NavSlotRef {
  group: NavSlotGroup
  index: number
}

function getDefaultNavLayout(): NavLayoutState {
  const availableIds = getAvailableNavRoutes().map((r) => r.id)
  return reconcileNavLayout(
    null,
    availableIds,
    [...DEFAULT_PRIMARY_NAV_IDS],
    [...DEFAULT_ACTION_NAV_IDS]
  )
}

const sharedNavLayout = ref<NavLayoutState>(getDefaultNavLayout())
let navLoaded = false
let navLoadPromise: Promise<void> | null = null

export async function ensureNavConfigLoaded(ctx?: BridgeContext): Promise<void> {
  if (navLoaded) return
  if (!navLoadPromise) {
    const bridge = ctx ?? getBridge()
    const availableIds = getAvailableNavRoutes().map((r) => r.id)
    navLoadPromise = bridge.appData.navigation
      .loadLayout(availableIds, [...DEFAULT_PRIMARY_NAV_IDS], [...DEFAULT_ACTION_NAV_IDS])
      .then((layout) => {
        sharedNavLayout.value = layout
        navLoaded = true
      })
      .catch(() => {
        sharedNavLayout.value = getDefaultNavLayout()
        navLoaded = true
      })
      .finally(() => {
        navLoadPromise = null
      })
  }
  await navLoadPromise
}

export function getDefaultHomePath(): string {
  const firstId = sharedNavLayout.value.primaryIds[0]
  if (firstId) {
    const found = getAvailableNavRoutes().find((r) => r.id === firstId)
    if (found) return found.path
  }
  return '/logs'
}

export function useNavigation(ctx?: BridgeContext) {
  const bridge = ctx ?? getBridge()

  async function loadNavConfig(): Promise<void> {
    navLoaded = false
    await ensureNavConfigLoaded(bridge)
  }

  if (!navLoaded) {
    void ensureNavConfigLoaded(bridge)
  }

  const availableMap = computed(() => {
    return new Map(getAvailableNavRoutes().map((r) => [r.id, r]))
  })

  const primarySlots = computed<NavRouteMeta[]>(() => {
    const map = availableMap.value
    const result: NavRouteMeta[] = []
    for (const id of sharedNavLayout.value.primaryIds) {
      const meta = map.get(id)
      if (meta) result.push(meta)
    }
    return result
  })

  const primaryNavRoutes = computed<NavRouteMeta[]>(() => {
    return [...primarySlots.value, MORE_ROUTE_ITEM]
  })

  const actionNavRoutes = computed<NavRouteMeta[]>(() => {
    const map = availableMap.value
    const result: NavRouteMeta[] = []
    for (const id of sharedNavLayout.value.actionIds) {
      const meta = map.get(id)
      if (meta) result.push(meta)
    }
    return result
  })

  const moreNavRoutes = computed<NavRouteMeta[]>(() => {
    const pinnedSet = new Set([
      ...sharedNavLayout.value.primaryIds,
      ...sharedNavLayout.value.actionIds
    ])
    return getAvailableNavRoutes().filter((item) => !pinnedSet.has(item.id))
  })

  const orderedNavItems = computed<NavRouteMeta[]>(() => {
    return [...primarySlots.value, ...actionNavRoutes.value, ...moreNavRoutes.value]
  })

  const defaultHomeRoute = computed<NavRouteMeta | undefined>(() => primarySlots.value[0])

  async function saveNextLayout(next: NavLayoutState): Promise<void> {
    const availableIds = getAvailableNavRoutes().map((r) => r.id)
    const reconciled = reconcileNavLayout(
      next,
      availableIds,
      [...DEFAULT_PRIMARY_NAV_IDS],
      [...DEFAULT_ACTION_NAV_IDS]
    )
    sharedNavLayout.value = await bridge.appData.navigation.saveLayout(reconciled)
    navLoaded = true
  }

  async function swapNavSlots(a: NavSlotRef, b: NavSlotRef): Promise<void> {
    if (a.group === b.group && a.index === b.index) return
    const primaryIds = [...sharedNavLayout.value.primaryIds]
    const actionIds = [...sharedNavLayout.value.actionIds]
    const listA = a.group === 'primary' ? primaryIds : actionIds
    const listB = b.group === 'primary' ? primaryIds : actionIds
    if (a.index < 0 || a.index >= listA.length || b.index < 0 || b.index >= listB.length) return
    const temp = listA[a.index]
    listA[a.index] = listB[b.index]
    listB[b.index] = temp
    await saveNextLayout({ primaryIds, actionIds })
  }

  async function assignNavSlot(slot: NavSlotRef, itemId: string): Promise<void> {
    const primaryIds = [...sharedNavLayout.value.primaryIds]
    const actionIds = [...sharedNavLayout.value.actionIds]
    const targetList = slot.group === 'primary' ? primaryIds : actionIds
    if (slot.index < 0 || slot.index >= targetList.length) return

    const existingPrimaryIdx = primaryIds.indexOf(itemId)
    if (existingPrimaryIdx !== -1) {
      await swapNavSlots(slot, { group: 'primary', index: existingPrimaryIdx })
      return
    }
    const existingActionIdx = actionIds.indexOf(itemId)
    if (existingActionIdx !== -1) {
      await swapNavSlots(slot, { group: 'action', index: existingActionIdx })
      return
    }

    targetList[slot.index] = itemId
    await saveNextLayout({ primaryIds, actionIds })
  }

  async function resetNavConfig(): Promise<void> {
    const availableIds = getAvailableNavRoutes().map((r) => r.id)
    sharedNavLayout.value = await bridge.appData.navigation.resetLayout(
      availableIds,
      [...DEFAULT_PRIMARY_NAV_IDS],
      [...DEFAULT_ACTION_NAV_IDS]
    )
    navLoaded = true
  }

  return {
    primarySlots,
    primaryNavRoutes,
    actionNavRoutes,
    moreNavRoutes,
    orderedNavItems,
    defaultHomeRoute,
    loadNavConfig,
    swapNavSlots,
    assignNavSlot,
    resetNavConfig
  }
}
