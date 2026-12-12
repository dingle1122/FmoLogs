import type { IKeyValueStorage } from '../storagePort'

export const CACHE_KEYS = {
  STATION_LIST: 'stationListCache',
  FRIEND_LINKS: 'fmo-rss-cache'
} as const

export interface StationListCachePayload<T = unknown> {
  list: T[]
  fetchedAt: number | null
  sourceKey?: string
}

export interface FriendLinksCachePayload<T = unknown> {
  data: T[]
  timestamp: number
  channelLink?: string
}

export class CacheRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async getStationListCache<T = unknown>(): Promise<StationListCachePayload<T> | null> {
    const raw = await this.storage.getItem(CACHE_KEYS.STATION_LIST)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as Partial<StationListCachePayload<T>>
      if (!parsed || !Array.isArray(parsed.list)) return null
      return {
        list: parsed.list,
        fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : null,
        ...(typeof parsed.sourceKey === 'string' ? { sourceKey: parsed.sourceKey } : {})
      }
    } catch {
      return null
    }
  }

  async setStationListCache<T = unknown>(payload: StationListCachePayload<T>): Promise<void> {
    await this.storage.setItem(CACHE_KEYS.STATION_LIST, JSON.stringify(payload))
  }

  async getFriendLinksCache<T = unknown>(): Promise<FriendLinksCachePayload<T> | null> {
    const raw = await this.storage.getItem(CACHE_KEYS.FRIEND_LINKS)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as Partial<FriendLinksCachePayload<T>>
      if (!parsed || !Array.isArray(parsed.data) || typeof parsed.timestamp !== 'number') {
        return null
      }
      return {
        data: parsed.data,
        timestamp: parsed.timestamp,
        channelLink: typeof parsed.channelLink === 'string' ? parsed.channelLink : undefined
      }
    } catch {
      return null
    }
  }

  async setFriendLinksCache<T = unknown>(payload: FriendLinksCachePayload<T>): Promise<void> {
    await this.storage.setItem(CACHE_KEYS.FRIEND_LINKS, JSON.stringify(payload))
  }
}
