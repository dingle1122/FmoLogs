import type { PassportHttpClient } from '../client/PassportHttpClient'
import type { PassportMuteItem, PassportMuteMutationResponse, PassportMuteOp } from '../types'

export class PassportMuteControl {
  constructor(private readonly http: PassportHttpClient) {}

  async getList(): Promise<PassportMuteItem[]> {
    const res = await this.http.getMuteList()
    return res.items
  }

  async setMute(callsign: string, op: PassportMuteOp): Promise<PassportMuteMutationResponse> {
    return this.http.setMute(callsign, op)
  }

  async add(callsign: string): Promise<PassportMuteMutationResponse> {
    return this.http.addMute(callsign)
  }

  async remove(callsign: string): Promise<PassportMuteMutationResponse> {
    return this.http.removeMute(callsign)
  }
}
