/**
 * 友情链接服务（归属 features/misc）
 * - 网络请求经 bridge.engine.hooks.httpFetch（统一 Web 与 Android 原生 HTTP）
 * - 缓存经 @fmologs/app-data CacheRepository
 */
import { getBridge } from '@/bridge'
// @ts-ignore - legacy JS
import { parseRssXml, extractCategory, extractDisplayUrl } from '@/utils/rssParser'

export interface FriendLinkItem {
  id: string
  name: string
  url: string
  displayUrl: string
  description?: string
  icon: { type: 'emoji' | 'url' | 'fmoc-svg'; content: string }
  tag?: string | null
  tagType?: string
}

const RSS_URL = import.meta.env.VITE_RSS_URL || 'http://localhost:4321/rss.xml'
const CACHE_TTL = 30 * 60 * 1000 // 30 分钟缓存
let rssChannelLink = ''

function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function sanitizeFriendLinkIcon(icon: unknown): FriendLinkItem['icon'] {
  if (icon && typeof icon === 'object') {
    const candidate = icon as { type?: unknown; content?: unknown }
    if (candidate.type === 'fmoc-svg') {
      return { type: 'fmoc-svg', content: '' }
    }
    if (candidate.type === 'url' && isSafeHttpUrl(candidate.content)) {
      return { type: 'url', content: candidate.content.trim() }
    }
    if (candidate.type === 'emoji' && typeof candidate.content === 'string' && candidate.content) {
      return { type: 'emoji', content: candidate.content }
    }
  }
  return { type: 'emoji', content: '🔗' }
}

function sanitizeCachedFriendLinks(items: unknown): FriendLinkItem[] {
  if (!Array.isArray(items)) return []
  const result: FriendLinkItem[] = []
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Partial<FriendLinkItem>
    if (!isSafeHttpUrl(item.url) || typeof item.name !== 'string' || !item.name.trim()) continue
    const safeUrl = item.url.trim()
    result.push({
      id: typeof item.id === 'string' && item.id ? item.id : safeUrl,
      name: item.name,
      url: safeUrl,
      displayUrl:
        typeof item.displayUrl === 'string' && item.displayUrl
          ? item.displayUrl
          : extractDisplayUrl(safeUrl),
      description: typeof item.description === 'string' ? item.description : undefined,
      icon: sanitizeFriendLinkIcon(item.icon),
      tag: typeof item.tag === 'string' ? item.tag : null,
      tagType: typeof item.tagType === 'string' ? item.tagType : 'info'
    })
  }
  return result
}

export function getRssSourceUrl(): string {
  if (isSafeHttpUrl(rssChannelLink)) return rssChannelLink
  const fallback = RSS_URL.replace(/\/[^/]*$/, '')
  return isSafeHttpUrl(fallback) ? fallback : ''
}

const staticLinks: FriendLinkItem[] = [
  {
    id: 'fmo-map',
    name: 'FMO 地图',
    url: 'https://map.fmo.net.cn/',
    displayUrl: 'map.fmo.net.cn',
    icon: { type: 'emoji', content: '🗺️' }
  },
  {
    id: 'fmodeck',
    name: 'FMODECK',
    url: 'https://fmologs.wh0am1i.com/logs',
    displayUrl: 'fmologs.wh0am1i.com',
    description: '业余无线电 FMO 平台的日志与控制台 · 战术 HUD 主题',
    icon: { type: 'url', content: 'https://fmologs.wh0am1i.com/icon.svg' }
  },
  {
    id: 'fmo-dashboard',
    name: 'FMO 仪表盘',
    url: 'https://fmo.bh1jss.net/v2',
    displayUrl: 'fmo.bh1jss.net',
    icon: { type: 'url', content: 'https://cdn.lzyike.cn/fmoLogs/icon/fmo-dashboard.png' }
  },
  {
    id: 'fmo-docs',
    name: 'FMO实践分享',
    url: 'https://bg5esn.com/docs/fmo-user-shares/',
    displayUrl: 'bg5esn.com',
    icon: { type: 'emoji', content: '📖' }
  },
  {
    id: 'bg5esn',
    name: '大船地下室',
    url: 'https://bg5esn.com/',
    displayUrl: 'bg5esn.com',
    icon: { type: 'emoji', content: '⚓' }
  },
  {
    id: 'fmoc',
    name: 'FMOC',
    url: 'http://fmo.bg5eit.cn/',
    displayUrl: 'fmo.bg5eit.cn',
    icon: {
      type: 'fmoc-svg',
      content: ''
    }
  }
]

export async function fetchFriendLinks(): Promise<{ links: FriendLinkItem[]; fromRss: boolean }> {
  const bridge = getBridge()

  const cached = await bridge.appData.cache.getFriendLinksCache<FriendLinkItem>()
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    const safeCachedLinks = sanitizeCachedFriendLinks(cached.data)
    if (safeCachedLinks.length > 0) {
      rssChannelLink = isSafeHttpUrl(cached.channelLink) ? cached.channelLink.trim() : ''
      return { links: safeCachedLinks, fromRss: true }
    }
  }

  try {
    const response = await bridge.engine.hooks.httpFetch(RSS_URL, { method: 'GET' })
    if (!response.ok) {
      throw new Error(`RSS HTTP ${response.status}`)
    }
    const xml = await response.text()
    const { channelLink, items } = parseRssXml(xml) as unknown as {
      channelLink?: string
      items: any[]
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('RSS returned empty items')
    }
    rssChannelLink = isSafeHttpUrl(channelLink) ? channelLink.trim() : ''

    const links: FriendLinkItem[] = []
    for (const item of items) {
      if (!isSafeHttpUrl(item?.link)) continue
      const safeLink = item.link.trim()
      const { category, name } = extractCategory(item.title)
      links.push({
        id: safeLink,
        name,
        url: safeLink,
        displayUrl: extractDisplayUrl(safeLink),
        description: item.description,
        icon: isSafeHttpUrl(item.imageUrl)
          ? { type: 'url', content: item.imageUrl.trim() }
          : { type: 'emoji', content: '🔗' },
        tag: category || null,
        tagType: 'info'
      })
    }

    if (links.length === 0) {
      throw new Error('RSS returned no valid links')
    }

    await bridge.appData.cache.setFriendLinksCache({
      data: links,
      timestamp: Date.now(),
      channelLink: rssChannelLink
    })

    return { links, fromRss: true }
  } catch (error) {
    console.error('Failed to fetch RSS:', error)
    return { links: staticLinks, fromRss: false }
  }
}
