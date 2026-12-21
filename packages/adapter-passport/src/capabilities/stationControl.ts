import type { ISourceStationControlCapability, SourceStationItem } from '@fmologs/qso-core'
import type { PassportHttpClient } from '../client/PassportHttpClient'
import type {
  PassportInfoResponse,
  PassportRelayRawItem,
  PassportSwitchRelayResponse
} from '../types'

export interface PassportStationItem extends SourceStationItem {
  uid: number
  name: string
  callsign: string
  online: number
  favorite: boolean
  offline: boolean
  owned: boolean
  connectable: boolean
}

export function mapPassportRelayToStation(
  relay: PassportRelayRawItem,
  idx: number
): PassportStationItem {
  return {
    uid: idx,
    name: relay.n,
    callsign: relay.c,
    online: relay.on,
    favorite: relay.fav === 1,
    offline: relay.off === 1,
    owned: relay.own === 1,
    connectable: relay.can === 1
  }
}

export class PassportStationControl implements ISourceStationControlCapability {
  constructor(
    private readonly http: PassportHttpClient,
    private readonly onInfoRefreshed?: (info: PassportInfoResponse) => void
  ) {}

  private async fetchInfo(): Promise<PassportInfoResponse> {
    const info = await this.http.getInfo()
    this.onInfoRefreshed?.(info)
    return info
  }

  async getStationList(start = 0, count = 20): Promise<{ list: PassportStationItem[] }> {
    const all = await this.getAllStations()
    const safeStart = Math.max(0, Math.floor(start))
    const safeCount = Math.max(0, Math.floor(count))
    return {
      list: all.slice(safeStart, safeStart + safeCount)
    }
  }

  async getAllStations(): Promise<PassportStationItem[]> {
    const info = await this.fetchInfo()
    return info.relays
      .map((relay, idx) => mapPassportRelayToStation(relay, idx))
      .filter((item) => item.connectable)
  }

  async getPinnedStations(): Promise<PassportStationItem[]> {
    // Passport 目前不提供收藏列表（relays[].fav 语义不直接等同于收藏）
    return []
  }

  async getCurrentStation(): Promise<PassportStationItem | null> {
    const info = await this.fetchInfo()
    const currentName = info.relay.trim()
    if (!currentName) return null
    const all = info.relays.map((relay, idx) => mapPassportRelayToStation(relay, idx))
    const matched = all.find((item) => item.name === currentName)
    if (matched) return matched
    return {
      uid: -1,
      name: currentName,
      callsign: '',
      online: info.online,
      favorite: false,
      offline: false,
      owned: false,
      connectable: true
    }
  }

  async setCurrentStation(uid: number | string): Promise<PassportSwitchRelayResponse> {
    const idx = typeof uid === 'number' ? uid : Number(uid)
    if (!Number.isInteger(idx) || idx < 0) {
      throw new Error(`Invalid Passport relay index: ${String(uid)}`)
    }
    const info = await this.fetchInfo()
    const target = info.relays[idx]
    if (!target) {
      throw new Error(`Passport relay index out of range: ${idx}`)
    }
    if (target.can !== 1) {
      throw new Error(
        `Passport relay "${target.n}" (idx=${idx}) is not connectable (can=${target.can})`
      )
    }
    return this.http.switchRelay(idx)
  }

  async nextStation(): Promise<PassportSwitchRelayResponse> {
    return this.stepStation(1)
  }

  async prevStation(): Promise<PassportSwitchRelayResponse> {
    return this.stepStation(-1)
  }

  private async stepStation(delta: 1 | -1): Promise<PassportSwitchRelayResponse> {
    const info = await this.fetchInfo()
    const connectable = info.relays
      .map((relay, idx) => mapPassportRelayToStation(relay, idx))
      .filter((item) => item.connectable)
    if (connectable.length === 0) {
      throw new Error('No connectable Passport relays available')
    }
    const curIdx = connectable.findIndex((item) => item.name === info.relay)
    const nextPos =
      curIdx === -1
        ? delta === 1
          ? 0
          : connectable.length - 1
        : (curIdx + delta + connectable.length) % connectable.length
    const target = connectable[nextPos]!
    return this.http.switchRelay(target.uid)
  }
}
