import { normalizeHost } from '../utils/urlUtils'
import { ensureFmoRpcConnected, sendFmoRpc } from '@/bridge'

export class FmoApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl
  }

  // 检查是否为有效的IP地址或域名（可带端口号）
  isValidAddress(address) {
    let host = normalizeHost(address).replace(/\/.*$/, '')
    let port = null

    const portMatch = address.match(/^(.+):(\d+)$/)
    if (portMatch) {
      host = portMatch[1]
      port = parseInt(portMatch[2], 10)
      if (port < 1 || port > 65535) {
        return false
      }
    }

    const ipv4Regex =
      /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/
    const domainRegex =
      /^[a-zA-Z0-9][a-zA-Z0-9-]{1,61}[a-zA-Z0-9](\.[a-zA-Z0-9][a-zA-Z0-9-]{1,61}[a-zA-Z0-9])*$/

    return ipv4Regex.test(host) || domainRegex.test(host)
  }

  async connect() {
    const ok = await ensureFmoRpcConnected(this.baseUrl)
    if (!ok) {
      throw new Error('WebSocket connection failed')
    }
  }

  async sendRequest(type, subType, data = {}) {
    return sendFmoRpc(this.baseUrl, type, subType, data)
  }

  async getQsoList(page = 0, pageSize = 20) {
    return this.sendRequest('qso', 'getList', { page, pageSize })
  }

  async getQsoDetail(logId) {
    return this.sendRequest('qso', 'getDetail', { logId })
  }

  async getStationList(start = 0, count = 10) {
    return this.sendRequest('station', 'getListRange', { start, count })
  }

  async getAllStations() {
    const all = []
    let start = 0
    const count = 20
    while (true) {
      const result = await this.getStationList(start, count)
      all.push(...result.list)
      if (result.list.length < count) break
      start += count
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    return all
  }

  async getPinnedList(start = 0, count = 10) {
    return this.sendRequest('station', 'getPinnedList', { start, count })
  }

  async getAllPinnedStations() {
    const all = []
    let start = 0
    const count = 10
    while (true) {
      const result = await this.getPinnedList(start, count)
      all.push(...result.list)
      if (result.list.length < count) break
      start += count
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    return all
  }

  async getCurrentStation() {
    return this.sendRequest('station', 'getCurrent', {})
  }

  async setCurrentStation(uid) {
    return this.sendRequest('station', 'setCurrent', { uid })
  }

  async nextStation() {
    return this.sendRequest('station', 'next', {})
  }

  async prevStation() {
    return this.sendRequest('station', 'prev', {})
  }

  async importRawStationPacket(rawPacket) {
    return this.sendRequest('station', 'importRawPacket', { rawPacket })
  }

  async getUserInfo() {
    return this.sendRequest('user', 'getInfo', {})
  }

  async getUserInfoOnce() {
    try {
      return await this.sendRequest('user', 'getInfo', {})
    } catch (err) {
      console.warn('获取用户信息失败，按服务器未提供呼号处理:', err?.message || err)
      return null
    }
  }

  async getCoordinate() {
    return this.sendRequest('config', 'getCordinate', {})
  }

  async setCoordinate(latitude, longitude) {
    return this.sendRequest('config', 'setCordinate', { latitude, longitude })
  }

  async getUserPhyDeviceName() {
    return this.sendRequest('config', 'getUserPhyDeviceName', {})
  }

  async getUserPhyFreq() {
    return this.sendRequest('config', 'getUserPhyFreq', {})
  }

  async getUserPhyAnt() {
    return this.sendRequest('config', 'getUserPhyAnt', {})
  }

  async getUserPhyAntHeight() {
    return this.sendRequest('config', 'getUserPhyAntHeight', {})
  }

  async getScreenMode() {
    return this.sendRequest('ui', 'getScreenMode', {})
  }

  async setScreenMode(mode) {
    return this.sendRequest('ui', 'setScreenMode', { mode })
  }

  close() {
    // 持久化连接由 fmoRpcPool 统一管理，单次调用结束不再断开共享 /ws 连接
  }
}
