import type { FmoSourceClient } from '../client/FmoSourceClient'

export interface FmoStationItem {
  uid: number | string
  name: string
  host?: string
  port?: number
  [key: string]: unknown
}

export class FmoStationControl {
  constructor(private readonly client: FmoSourceClient) {}

  async getStationList(start = 0, count = 20): Promise<{ list: FmoStationItem[] }> {
    return this.client.request('station', 'getListRange', { start, count })
  }

  async getAllStations(): Promise<FmoStationItem[]> {
    const all: FmoStationItem[] = []
    let start = 0
    const count = 20
    while (true) {
      const res = await this.getStationList(start, count)
      const list = Array.isArray(res?.list) ? res.list : []
      all.push(...list)
      if (list.length < count) break
      start += count
    }
    return all
  }

  async getPinnedStations(): Promise<FmoStationItem[]> {
    const all: FmoStationItem[] = []
    let start = 0
    const count = 10
    while (true) {
      const res = await this.client.request<{ list?: FmoStationItem[] }>(
        'station',
        'getPinnedList',
        {
          start,
          count
        }
      )
      const list = Array.isArray(res?.list) ? res.list : []
      all.push(...list)
      if (list.length < count) break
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
