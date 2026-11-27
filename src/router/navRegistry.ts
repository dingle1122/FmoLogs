import { computed, ref } from 'vue'
import type { NavItemPref } from '@fmologs/app-data'
import { useBridge } from '@/bridge'
import { getPlatform, type ICapabilities } from '@/platform'

export interface NavMenuItem {
  id: string
  path: string
  routeName: string
  titleKey: string
  icon: string
  inDesktopBar?: boolean
  pinnedVisible?: boolean
  visibleWhen?: (caps: ICapabilities) => boolean
}

export const NAV_REGISTRY: readonly NavMenuItem[] = [
  {
    id: 'logs',
    path: '/logs',
    routeName: 'logs',
    titleKey: 'nav.logs',
    icon: 'logs',
    inDesktopBar: true,
    pinnedVisible: true
  },
  {
    id: 'top20',
    path: '/top20',
    routeName: 'top20',
    titleKey: 'nav.top20',
    icon: 'top20',
    inDesktopBar: true
  },
  {
    id: 'old-friends',
    path: '/old-friends',
    routeName: 'oldFriends',
    titleKey: 'nav.oldFriends',
    icon: 'oldFriends',
    inDesktopBar: true
  },
  {
    id: 'messages',
    path: '/messages',
    routeName: 'messages',
    titleKey: 'nav.messages',
    icon: 'messages',
    inDesktopBar: true
  },
  {
    id: 'dashboard',
    path: '/dashboard',
    routeName: 'dashboard',
    titleKey: 'nav.dashboard',
    icon: 'dashboard'
  },
  {
    id: 'sstv',
    path: '/sstv',
    routeName: 'sstv',
    titleKey: 'nav.sstv',
    icon: 'sstv'
  },
  {
    id: 'remote-control',
    path: '/remote-control',
    routeName: 'remoteControl',
    titleKey: 'nav.aprs',
    icon: 'remoteControl'
  },
  {
    id: 'location-report',
    path: '/location-report',
    routeName: 'locationReport',
    titleKey: 'nav.location',
    icon: 'locationReport',
    visibleWhen: (caps) => caps.hasNativeLocation
  },
  {
    id: 'themes',
    path: '/themes',
    routeName: 'themes',
    titleKey: 'nav.theme',
    icon: 'themes'
  },
  {
    id: 'friend-links',
    path: '/friend-links',
    routeName: 'friendLinks',
    titleKey: 'nav.friendLinks',
    icon: 'friendLinks'
  },
  {
    id: 'settings',
    path: '/settings',
    routeName: 'settings',
    titleKey: 'nav.settings',
    icon: 'settings',
    pinnedVisible: true
  },
  {
    id: 'about',
    path: '/about',
    routeName: 'about',
    titleKey: 'nav.about',
    icon: 'about'
  }
] as const

export interface ResolvedNavItem extends NavMenuItem {
  visible: boolean
}

const navPrefs = ref<NavItemPref[]>([])
let loadedOnce = false

function getEligibleItems(): NavMenuItem[] {
  const caps = getPlatform().capabilities
  return NAV_REGISTRY.filter((item) => (!item.visibleWhen ? true : item.visibleWhen(caps)))
}

export function useNavigation() {
  const bridge = useBridge()

  async function loadNavigation(): Promise<void> {
    const eligible = getEligibleItems()
    const defaultIds = eligible.map((i) => i.id)
    const pinnedIds = eligible.filter((i) => i.pinnedVisible).map((i) => i.id)
    navPrefs.value = await bridge.appData.navigation.load(defaultIds, pinnedIds)
    loadedOnce = true
  }

  if (!loadedOnce && navPrefs.value.length === 0) {
    const eligible = getEligibleItems()
    navPrefs.value = eligible.map((i) => ({ id: i.id, visible: true }))
  }

  const orderedItems = computed<ResolvedNavItem[]>(() => {
    const eligible = getEligibleItems()
    const byId = new Map(eligible.map((item) => [item.id, item]))
    const result: ResolvedNavItem[] = []
    const seen = new Set<string>()

    for (const pref of navPrefs.value) {
      const meta = byId.get(pref.id)
      if (!meta || seen.has(pref.id)) continue
      seen.add(pref.id)
      result.push({
        ...meta,
        visible: meta.pinnedVisible ? true : pref.visible
      })
    }

    for (const meta of eligible) {
      if (!seen.has(meta.id)) {
        result.push({ ...meta, visible: true })
      }
    }
    return result
  })

  const visibleItems = computed<ResolvedNavItem[]>(() =>
    orderedItems.value.filter((item) => item.visible)
  )

  const desktopBarItems = computed<ResolvedNavItem[]>(() => visibleItems.value.slice(0, 6))

  const mobilePrimaryItems = computed<ResolvedNavItem[]>(() => visibleItems.value.slice(0, 4))

  const mobileOverflowItems = computed<ResolvedNavItem[]>(() => {
    const primaryIds = new Set(mobilePrimaryItems.value.map((i) => i.id))
    return orderedItems.value.filter((i) => !primaryIds.has(i.id))
  })

  async function savePrefs(next: NavItemPref[]): Promise<void> {
    navPrefs.value = await bridge.appData.navigation.save(next)
  }

  async function moveItem(id: string, delta: -1 | 1): Promise<void> {
    const current = orderedItems.value.map((i) => ({ id: i.id, visible: i.visible }))
    const idx = current.findIndex((i) => i.id === id)
    const target = idx + delta
    if (idx < 0 || target < 0 || target >= current.length) return
    const [moved] = current.splice(idx, 1)
    current.splice(target, 0, moved)
    await savePrefs(current)
  }

  async function toggleVisibility(id: string): Promise<void> {
    const meta = NAV_REGISTRY.find((i) => i.id === id)
    if (meta?.pinnedVisible) return
    const current = orderedItems.value.map((i) => ({
      id: i.id,
      visible: i.id === id ? !i.visible : i.visible
    }))
    await savePrefs(current)
  }

  async function resetNavigation(): Promise<void> {
    const eligible = getEligibleItems()
    navPrefs.value = await bridge.appData.navigation.reset(eligible.map((i) => i.id))
  }

  return {
    orderedItems,
    visibleItems,
    desktopBarItems,
    mobilePrimaryItems,
    mobileOverflowItems,
    loadNavigation,
    moveItem,
    toggleVisibility,
    resetNavigation
  }
}
