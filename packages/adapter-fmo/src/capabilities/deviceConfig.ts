import type { FmoSourceClient } from '../client/FmoSourceClient'

export interface FmoCoordinate {
  latitude: number
  longitude: number
}

export class FmoDeviceConfigCapability {
  constructor(private readonly client: FmoSourceClient) {}

  async getUserInfo(): Promise<Record<string, unknown> | null> {
    return this.client.request('user', 'getInfo', {})
  }

  async getCoordinate(): Promise<FmoCoordinate | null> {
    return this.client.request('config', 'getCordinate', {})
  }

  async setCoordinate(latitude: number, longitude: number): Promise<unknown> {
    return this.client.request('config', 'setCordinate', { latitude, longitude })
  }

  async getUserPhyDeviceName(): Promise<unknown> {
    return this.client.request('config', 'getUserPhyDeviceName', {})
  }

  async getUserPhyFreq(): Promise<unknown> {
    return this.client.request('config', 'getUserPhyFreq', {})
  }

  async getUserPhyAnt(): Promise<unknown> {
    return this.client.request('config', 'getUserPhyAnt', {})
  }

  async getUserPhyAntHeight(): Promise<unknown> {
    return this.client.request('config', 'getUserPhyAntHeight', {})
  }

  async getScreenMode(): Promise<unknown> {
    return this.client.request('config', 'getScreenMode', {})
  }

  async setScreenMode(mode: number | string): Promise<unknown> {
    return this.client.request('config', 'setScreenMode', { mode })
  }
}
