import type { MessageKey } from '@/i18n'
import { getPlatform } from '@/platform'

export interface NavRouteMeta {
  id: string
  path: string
  titleKey: MessageKey
  descKey?: MessageKey
  type: string
  icon: string
  defaultVisible: boolean
  visibleWhen?: () => boolean
}

export const MORE_ROUTE_ITEM: NavRouteMeta = {
  id: 'more',
  path: '/more',
  titleKey: 'nav.more',
  type: 'more',
  icon: 'more',
  defaultVisible: true
}

export const NAV_REGISTRY: readonly NavRouteMeta[] = [
  {
    id: 'logs',
    path: '/logs',
    titleKey: 'nav.logs',
    descKey: 'misc.moreDesc.logs',
    type: 'logs',
    icon: 'logs',
    defaultVisible: true
  },
  {
    id: 'oldFriends',
    path: '/old-friends',
    titleKey: 'nav.oldFriends',
    descKey: 'misc.moreDesc.oldFriends',
    type: 'oldFriends',
    icon: 'oldFriends',
    defaultVisible: true
  },
  {
    id: 'messages',
    path: '/messages',
    titleKey: 'nav.messages',
    descKey: 'misc.moreDesc.messages',
    type: 'messages',
    icon: 'messages',
    defaultVisible: true
  },
  {
    id: 'dashboard',
    path: '/dashboard',
    titleKey: 'nav.dashboard',
    descKey: 'misc.moreDesc.dashboard',
    type: 'dashboard',
    icon: 'dashboard',
    defaultVisible: false
  },
  {
    id: 'top20',
    path: '/top20',
    titleKey: 'nav.top20',
    descKey: 'misc.moreDesc.top20',
    type: 'top20',
    icon: 'top20',
    defaultVisible: false
  },
  {
    id: 'settings',
    path: '/settings',
    titleKey: 'nav.settings',
    descKey: 'misc.moreDesc.settings',
    type: 'settings',
    icon: 'settings',
    defaultVisible: false
  },
  {
    id: 'themes',
    path: '/themes',
    titleKey: 'nav.theme',
    descKey: 'misc.moreDesc.themes',
    type: 'themes',
    icon: 'themes',
    defaultVisible: false
  },
  {
    id: 'passport',
    path: '/passport',
    titleKey: 'nav.passport',
    descKey: 'misc.moreDesc.passport',
    type: 'passport',
    icon: 'passport',
    defaultVisible: false
  },
  {
    id: 'sstv',
    path: '/sstv',
    titleKey: 'nav.sstv',
    descKey: 'misc.moreDesc.sstv',
    type: 'sstv',
    icon: 'sstv',
    defaultVisible: false
  },
  {
    id: 'remoteControl',
    path: '/remote-control',
    titleKey: 'nav.aprs',
    descKey: 'misc.moreDesc.remoteControl',
    type: 'remoteControl',
    icon: 'remoteControl',
    defaultVisible: false
  },
  {
    id: 'friendLinks',
    path: '/friend-links',
    titleKey: 'nav.friendLinks',
    descKey: 'misc.moreDesc.friendLinks',
    type: 'friendLinks',
    icon: 'friendLinks',
    defaultVisible: false
  },
  {
    id: 'locationReport',
    path: '/location-report',
    titleKey: 'nav.location',
    descKey: 'misc.moreDesc.locationReport',
    type: 'locationReport',
    icon: 'locationReport',
    defaultVisible: false,
    visibleWhen: () => getPlatform().capabilities.hasNativeLocation
  },
  {
    id: 'about',
    path: '/about',
    titleKey: 'nav.about',
    descKey: 'misc.moreDesc.about',
    type: 'about',
    icon: 'about',
    defaultVisible: false
  }
]

export const DEFAULT_PRIMARY_NAV_IDS: readonly string[] = ['logs', 'oldFriends', 'messages']
export const DEFAULT_ACTION_NAV_IDS: readonly string[] = ['dashboard', 'settings']

export function getAvailableNavRoutes(): NavRouteMeta[] {
  return NAV_REGISTRY.filter((item) => !item.visibleWhen || item.visibleWhen())
}
