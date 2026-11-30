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
  icon: { type: 'emoji' | 'url' | 'svg'; content: string }
  tag?: string | null
  tagType?: string
}

const RSS_URL = import.meta.env.VITE_RSS_URL || 'http://localhost:4321/rss.xml'
const CACHE_TTL = 30 * 60 * 1000 // 30 分钟缓存
let rssChannelLink = ''

export function getRssSourceUrl(): string {
  return rssChannelLink || RSS_URL.replace(/\/[^/]*$/, '')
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
      type: 'svg',
      content: `<svg width="44" height="44" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg">
        <rect width="44" height="44" rx="10" fill="#ff9800" />
        <text x="22" y="30" font-size="24" font-weight="bold" fill="white" text-anchor="middle" font-family="Arial, sans-serif">F</text>
      </svg>`
    }
  }
]

export async function fetchFriendLinks(): Promise<{ links: FriendLinkItem[]; fromRss: boolean }> {
  const bridge = getBridge()

  const cached = await bridge.appData.cache.getFriendLinksCache<FriendLinkItem>()
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    if (cached.channelLink) rssChannelLink = cached.channelLink
    return { links: cached.data, fromRss: true }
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
    if (channelLink) rssChannelLink = channelLink

    const links: FriendLinkItem[] = items.map((item: any) => {
      const { category, name } = extractCategory(item.title)
      return {
        id: item.link,
        name,
        url: item.link,
        displayUrl: extractDisplayUrl(item.link),
        description: item.description,
        icon: item.imageUrl
          ? { type: 'url', content: item.imageUrl }
          : { type: 'emoji', content: '🔗' },
        tag: category || null,
        tagType: 'info'
      }
    })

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
