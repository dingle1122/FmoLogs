import { watch } from 'vue'
import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { ensureNavConfigLoaded, getDefaultHomePath } from '@/bridge'
import { t, useI18nState, type MessageKey } from '@/i18n'
import { getPlatform } from '@/platform'
import MainLayout from '@/views/MainLayout.vue'

declare module 'vue-router' {
  interface RouteMeta {
    titleKey?: MessageKey
  }
}

const children: RouteRecordRaw[] = [
  {
    path: '',
    name: 'homeRedirect',
    component: { render: () => null },
    beforeEnter: async () => {
      await ensureNavConfigLoaded()
      return { path: getDefaultHomePath(), replace: true }
    }
  },
  {
    path: 'logs',
    name: 'logs',
    meta: { titleKey: 'nav.logs' },
    component: () => import('@/views/LogsView.vue')
  },
  {
    path: 'dashboard',
    name: 'dashboard',
    meta: { titleKey: 'nav.dashboard' },
    component: () => import('@/views/DashboardView.vue')
  },
  {
    path: 'top20',
    name: 'top20',
    meta: { titleKey: 'nav.top20' },
    component: () => import('@/views/Top20View.vue')
  },
  {
    path: 'old-friends',
    name: 'oldFriends',
    meta: { titleKey: 'nav.oldFriends' },
    component: () => import('@/views/OldFriendsView.vue')
  },
  {
    path: 'messages',
    name: 'messages',
    meta: { titleKey: 'nav.messages' },
    component: () => import('@/views/MessageView.vue')
  },
  {
    path: 'more',
    name: 'more',
    meta: { titleKey: 'nav.more' },
    component: () => import('@/views/MoreView.vue')
  },
  {
    path: 'remote-control',
    name: 'remoteControl',
    meta: { titleKey: 'nav.aprs' },
    component: () => import('@/views/RemoteControlView.vue')
  },
  {
    path: 'friend-links',
    name: 'friendLinks',
    meta: { titleKey: 'nav.friendLinks' },
    component: () => import('@/views/FriendLinksView.vue')
  },
  {
    path: 'about',
    name: 'about',
    meta: { titleKey: 'nav.about' },
    component: () => import('@/views/AboutView.vue')
  },
  {
    path: 'settings',
    name: 'settings',
    meta: { titleKey: 'nav.settings' },
    component: () => import('@/views/SettingsView.vue')
  },
  {
    path: 'themes',
    name: 'themes',
    meta: { titleKey: 'nav.theme' },
    component: () => import('@/views/ThemeSettingsView.vue')
  },
  {
    path: 'sstv',
    name: 'sstv',
    meta: { titleKey: 'nav.sstv' },
    component: () => import('@/views/SstvView.vue')
  },
  {
    path: 'passport',
    name: 'passport',
    meta: { titleKey: 'nav.passport' },
    component: () => import('@/views/PassportView.vue')
  }
]

if (getPlatform().capabilities.hasNativeLocation) {
  children.push({
    path: 'location-report',
    name: 'locationReport',
    meta: { titleKey: 'nav.location' },
    component: () => import('@/views/LocationReportView.vue')
  })
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: MainLayout,
      children
    }
  ]
})

function syncDocumentTitle() {
  if (typeof document === 'undefined') return
  const titleKey = router.currentRoute.value.meta?.titleKey
  const appName = t('common.appName')
  if (titleKey) {
    document.title = `${t(titleKey)} - ${appName}`
  } else {
    document.title = appName
  }
}

router.afterEach(() => {
  syncDocumentTitle()
})

const { locale, dictionaryVersion } = useI18nState()
watch([locale, dictionaryVersion], () => {
  syncDocumentTitle()
})

export default router
