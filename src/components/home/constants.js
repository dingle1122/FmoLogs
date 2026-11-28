import { formatRelativeTime } from '../../i18n/format'
import { getPlatform } from '../../platform'

export const QueryTypes = {
  ALL: 'all',
  TOP20_SUMMARY: 'top20Summary',
  OLD_FRIENDS: 'oldFriends',
  TO_CALLSIGN: 'toCallsign',
  TO_GRID: 'toGrid'
}

export const ColumnNames = {
  dailyIndex: '序号',
  timestamp: '日期',
  freqHz: '频率(MHz)',
  fromCallsign: '本台呼号',
  fromGrid: '发射网格',
  toCallsign: '对方呼号',
  toGrid: '接收网格',
  toComment: '留言',
  mode: '模式',
  relayName: '信道',
  count: '计数'
}

export function formatFreqHz(freqHz) {
  if (!freqHz || !Number.isFinite(Number(freqHz))) return ''
  const num = Number(freqHz)
  if (num <= 0) return ''
  return num >= 10_000_000 ? (num / 1_000_000).toFixed(4) : (num / 10_000).toFixed(4)
}

export function formatTimestamp(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

// 主导航路由（桌面端 Header + 手机端底部 Tab）
export const NAV_ROUTES = [
  { path: '/logs', label: '通联日志', titleKey: 'nav.logs', type: 'logs', icon: 'logs' },
  {
    path: '/old-friends',
    label: '老朋友',
    titleKey: 'nav.oldFriends',
    type: 'oldFriends',
    icon: 'oldFriends'
  },
  {
    path: '/messages',
    label: '消息',
    titleKey: 'nav.messages',
    type: 'messages',
    icon: 'messages'
  },
  { path: '/more', label: '更多', titleKey: 'nav.more', type: 'more', icon: 'more' }
]

const locationReportRoute = {
  path: '/location-report',
  label: '自动定位',
  titleKey: 'nav.location',
  descKey: 'misc.moreDesc.locationReport',
  type: 'locationReport',
  icon: 'locationReport',
  description: '定时上报GPS定位到FMO'
}

const aboutRoute = {
  path: '/about',
  label: '关于',
  titleKey: 'nav.about',
  descKey: 'misc.moreDesc.about',
  type: 'about',
  icon: 'about',
  description: '版本信息与特别感谢'
}

export const MORE_ROUTES = [
  {
    path: '/dashboard',
    label: '仪表盘',
    titleKey: 'nav.dashboard',
    descKey: 'misc.moreDesc.dashboard',
    type: 'dashboard',
    icon: 'dashboard',
    description: '查看实时发言、事件流与历史发言'
  },
  {
    path: '/top20',
    label: '排行榜',
    titleKey: 'nav.top20',
    descKey: 'misc.moreDesc.top20',
    type: 'top20',
    icon: 'top20',
    description: '查看通联统计排行'
  },
  {
    path: '/settings',
    label: '设置',
    titleKey: 'nav.settings',
    descKey: 'misc.moreDesc.settings',
    type: 'settings',
    icon: 'settings',
    description: 'FMO地址、播放与数据管理'
  },
  {
    path: '/themes',
    label: '主题',
    titleKey: 'nav.theme',
    descKey: 'misc.moreDesc.themes',
    type: 'themes',
    icon: 'themes',
    description: '上传、切换与管理自定义主题'
  },
  {
    path: '/sstv',
    label: 'SSTV',
    titleKey: 'nav.sstv',
    descKey: 'misc.moreDesc.sstv',
    type: 'sstv',
    icon: 'sstv',
    description: '从 PD90、PD120 或 Robot36 音频恢复图像'
  },
  {
    path: '/remote-control',
    label: '远程控制',
    titleKey: 'nav.aprs',
    descKey: 'misc.moreDesc.remoteControl',
    type: 'remoteControl',
    icon: 'remoteControl',
    description: 'APRS 远程设备控制'
  },
  {
    path: '/friend-links',
    label: '友情链接',
    titleKey: 'nav.friendLinks',
    descKey: 'misc.moreDesc.friendLinks',
    type: 'friendLinks',
    icon: 'friendLinks',
    description: '业余无线电相关站点'
  },
  ...(getPlatform().capabilities.hasNativeLocation ? [locationReportRoute] : []),
  aboutRoute
]

export const ALL_PAGE_ROUTES = Array.from(
  new Map([...NAV_ROUTES, ...MORE_ROUTES].map((route) => [route.path, route])).values()
)

export const DEFAULT_COLUMNS = [
  'timestamp',
  'toCallsign',
  'freqHz',
  'toComment',
  'mode',
  'relayName'
]

export const PAGE_SIZE = 20
export const OLD_FRIENDS_PAGE_SIZE = 25

export function isTodayContact(timestamp) {
  if (!timestamp) return false
  const contactDate = new Date(timestamp * 1000)
  const today = new Date()
  return (
    contactDate.getUTCFullYear() === today.getUTCFullYear() &&
    contactDate.getUTCMonth() === today.getUTCMonth() &&
    contactDate.getUTCDate() === today.getUTCDate()
  )
}

export function formatTimestampMinute(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}`
}

export function formatTimeAgo(timestamp) {
  if (!timestamp) return ''
  return formatRelativeTime(timestamp)
}

export function formatDurationMmSs(durationMs) {
  let safeDuration = durationMs
  if (!safeDuration || safeDuration < 0) safeDuration = 0
  const totalSeconds = Math.floor(safeDuration / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return `${mm}:${ss}`
}
