import { watch } from 'vue'
import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { t, useI18nState } from '@/i18n'
import AppShell from '@/layout/AppShell.vue'

const children: RouteRecordRaw[] = [
  {
    path: '',
    redirect: '/logs'
  },
  {
    path: 'logs',
    name: 'logs',
    meta: { titleKey: 'nav.logs' },
    component: () => import('@/features/logs/LogsView.vue')
  },
  {
    path: 'dashboard',
    name: 'dashboard',
    meta: { titleKey: 'nav.dashboard' },
    component: () => import('@/features/dashboard/DashboardView.vue')
  },
  {
    path: 'top20',
    name: 'top20',
    meta: { titleKey: 'nav.top20' },
    component: () => import('@/features/logs/Top20View.vue')
  },
  {
    path: 'old-friends',
    name: 'oldFriends',
    meta: { titleKey: 'nav.oldFriends' },
    component: () => import('@/features/logs/OldFriendsView.vue')
  },
  {
    path: 'messages',
    name: 'messages',
    meta: { titleKey: 'nav.messages' },
    component: () => import('@/features/messages/MessageView.vue')
  },
  {
    path: 'sstv',
    name: 'sstv',
    meta: { titleKey: 'nav.sstv' },
    component: () => import('@/features/sstv/SstvView.vue')
  },
  {
    path: 'remote-control',
    name: 'remoteControl',
    meta: { titleKey: 'nav.aprs' },
    component: () => import('@/features/aprs/RemoteControlView.vue')
  },
  {
    path: 'location-report',
    name: 'locationReport',
    meta: { titleKey: 'nav.location' },
    component: () => import('@/features/misc/LocationReportView.vue')
  },
  {
    path: 'themes',
    name: 'themes',
    meta: { titleKey: 'nav.theme' },
    component: () => import('@/features/settings/ThemeSettingsView.vue')
  },
  {
    path: 'friend-links',
    name: 'friendLinks',
    meta: { titleKey: 'nav.friendLinks' },
    component: () => import('@/features/misc/FriendLinksView.vue')
  },
  {
    path: 'settings',
    name: 'settings',
    meta: { titleKey: 'nav.settings' },
    component: () => import('@/features/settings/SettingsView.vue')
  },
  {
    path: 'about',
    name: 'about',
    meta: { titleKey: 'nav.about' },
    component: () => import('@/features/misc/AboutView.vue')
  },
  {
    path: 'more',
    name: 'more',
    meta: { titleKey: 'nav.more' },
    component: () => import('@/features/misc/MoreView.vue')
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: AppShell,
      children
    }
  ]
})

function syncDocumentTitle() {
  if (typeof document === 'undefined') return
  const titleKey = router.currentRoute.value.meta?.titleKey
  const appName = t('common.appName')
  if (typeof titleKey === 'string' && titleKey) {
    document.title = `${t(titleKey)} - ${appName}`
  } else {
    document.title = appName
  }
}

router.afterEach(() => {
  syncDocumentTitle()
})

const { locale } = useI18nState()
watch(locale, () => {
  syncDocumentTitle()
})

export default router
