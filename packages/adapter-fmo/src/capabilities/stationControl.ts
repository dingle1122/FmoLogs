import type { FmoSourceClient } from '../client/FmoSourceClient'

export interface FmoStationItem {
  uid: number | string
  name: string
  host?: string
  port?: number
  [key: string]: unknown
}

const MAX_STATION_PAGES = 500

function getStationKey(item: FmoStationItem): string {
  if (item && item.uid !== undefined && item.uid !== null) {
    return `uid:${String(item.uid)}`
  }
  return `raw:${JSON.stringify(item)}`
}

export class FmoStationControl {
  constructor(private readonly client: FmoSourceClient) {}

  async getStationList(start = 0, count = 20): Promise<{ list: FmoStationItem[] }> {
    return this.client.request('station', 'getListRange', { start, count })
  }

  async getAllStations(): Promise<FmoStationItem[]> {
    const all: FmoStationItem[] = []
    const seen = new Set<string>()
    let start = 0
    const count = 20
    for (let page = 0; page < MAX_STATION_PAGES; page++) {
      const res = await this.getStationList(start, count)
      const list = Array.isArray(res?.list) ? res.list : []
      if (list.length === 0) break
      let added = 0
      for (const item of list) {
        const key = getStationKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        all.push(item)
        added++
      }
      if (added === 0 || list.length < count) break
      start += count
    }
    return all
  }

  async getPinnedStations(): Promise<FmoStationItem[]> {
    const all: FmoStationItem[] = []
    const seen = new Set<string>()
    let start = 0
    const count = 10
    for (let page = 0; page < MAX_STATION_PAGES; page++) {
      const res = await this.client.request<{ list?: FmoStationItem[] }>(
        'station',
        'getPinnedList',
        {
          start,
          count
        }
      )
      const list = Array.isArray(res?.list) ? res.list : []
      if (list.length === 0) break
      let added = 0
      for (const item of list) {
        const key = getStationKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        all.push(item)
        added++
      }
      if (added === 0 || list.length < count) break
      start += count
    }
    return all
  }

  async getCurrentStation(): Promise<FmoStationItem | null> {
    return this.client.request('station', 'getCurrent', {})
  }

  async setCurrentStation(uid: number | string): Promise<any> {
    return this.client.request('station', 'setCurrent', { uid })
  }

  async nextStation(): Promise<any> {
    return this.client.request('station', 'next', {})
  }

  async prevStation(): Promise<any> {
    return this.client.request('station', 'prev', {})
  }

  async importRawStationPacket(rawPacket: string): Promise<unknown> {
    return this.client.request('station', 'importRawPacket', { rawPacket })
  }
}
