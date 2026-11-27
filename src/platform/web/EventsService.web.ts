import type { IEventsService, EventsConnectConfig } from '../interfaces/IEventsService'
import type { EventsSnapshot, EventsStatus, ServerInfo } from '../types/speaking'
/**
 * 轻量一次性的 station:getCurrent 查询（不依赖旧 fmoApi 模块）。
 */
function fetchCurrentStationViaWs(apiUrl: string): Promise<{ uid?: string; name?: string } | null> {
  return new Promise((resolve, reject) => {
    let settled = false
    let ws: WebSocket | null = null
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        try {
          ws?.close()
        } catch {
          /* ignore */
        }
        reject(new Error('getCurrentStation timeout'))
      }
    }, 5000)

    try {
      ws = new WebSocket(apiUrl)
    } catch (err) {
      clearTimeout(timer)
      reject(err)
      return
    }

    ws.onopen = () => {
      try {
        ws?.send(JSON.stringify({ type: 'station', subType: 'getCurrent', data: {} }))
      } catch (err) {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(err)
        }
      }
    }

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data))
        if (msg && msg.type === 'station' && msg.subType === 'getCurrentResponse') {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            try {
              ws?.close()
            } catch {
              /* ignore */
            }
            resolve(msg.data || null)
          }
        }
      } catch {
        /* ignore non-json */
      }
    }

    ws.onerror = () => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error('WebSocket error'))
      }
    }
  })
}

/**
 * Web / Tauri 桌面端事件服务。
 *
 * 职责：
 * - 维护多 addressId 的 WebSocket 连接
 * - 掉线自动重连（5 秒退避）
 * - 主地址（primary）每 30s 轮询 station:getCurrent，得到 serverInfo 后推送
 * - 转发 onMessage / onStatus / onServerInfo 事件给上层（speakingStore）
 *
 * 不关心业务语义（发言状态、host 标记、历史去重等），纯通道。
 */
export class WebEventsService implements IEventsService {
  private connections = new Map<string, WebSocket>()
  private configs = new Map<string, EventsConnectConfig>()
  private reconnectTimers = new Map<string, any>()
  private serverInfoTimers = new Map<string, any>()
  private primaryAddressId: string | null = null
  private manualDisconnect = new Set<string>()

  private msgListeners = new Set<(addressId: string, data: string) => void>()
  private statusListeners = new Set<(addressId: string, s: EventsStatus) => void>()
  private infoListeners = new Set<(addressId: string, info: ServerInfo) => void>()

  // ========== 公有 API ==========
  async connect(cfg: EventsConnectConfig): Promise<void> {
    const existing = this.connections.get(cfg.addressId)
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
    ) {
      return
    }
    this.configs.set(cfg.addressId, cfg)
    this.manualDisconnect.delete(cfg.addressId)
    this.openSocket(cfg.addressId)
  }

  async disconnect(addressId: string): Promise<void> {
    this.manualDisconnect.add(addressId)
    this.clearReconnectTimer(addressId)
    this.stopServerInfoPolling(addressId)

    const ws = this.connections.get(addressId)
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close()
        }
      } catch {
        /* ignore */
      }
      this.connections.delete(addressId)
    }
    this.configs.delete(addressId)
    if (this.primaryAddressId === addressId) this.primaryAddressId = null
  }

  async disconnectAll(): Promise<void> {
    const ids = Array.from(this.connections.keys())
    for (const id of ids) await this.disconnect(id)
    this.primaryAddressId = null
  }

  async setPrimary(addressId: string): Promise<void> {
    this.primaryAddressId = addressId || null
  }

  async refreshServerInfo(addressId: string): Promise<void> {
    await this.fetchServerInfo(addressId)
  }

  async getSnapshot(_addressId?: string): Promise<EventsSnapshot> {
    // Web 端没有离线缓存，快照为空即可（上层 store 自己维护状态）
    return { connections: [] }
  }

  async updateServerName(_addressId: string, _name: string): Promise<void> {
    /* Web 无需缓存到原生 */
  }

  onMessage(cb: (addressId: string, data: string) => void) {
    this.msgListeners.add(cb)
    return () => this.msgListeners.delete(cb)
  }
  onStatus(cb: (addressId: string, status: EventsStatus) => void) {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }
  onServerInfo(cb: (addressId: string, info: ServerInfo) => void) {
    this.infoListeners.add(cb)
    return () => this.infoListeners.delete(cb)
  }

  // ========== 内部：WebSocket 管理 ==========
  private openSocket(addressId: string) {
    const cfg = this.configs.get(addressId)
    if (!cfg) return

    let ws: WebSocket
    try {
      console.log(`[Events][${addressId}] opening WebSocket: ${cfg.url}`)
      ws = new WebSocket(cfg.url)
    } catch (err) {
      console.warn(`[Events][${addressId}] new WebSocket failed`, err)
      this.scheduleReconnect(addressId)
      return
    }
    this.connections.set(addressId, ws)

    ws.onopen = () => {
      console.log(`[Events][${addressId}] WebSocket connected`)
      this.clearReconnectTimer(addressId)
      this.emitStatus(addressId, 'connected')
      this.startServerInfoPolling(addressId)
    }
    ws.onmessage = (ev) => {
      this.emitMessage(addressId, String(ev.data))
    }
    ws.onclose = () => {
      console.warn(`[Events][${addressId}] WebSocket closed`)
      this.stopServerInfoPolling(addressId)
      if (this.manualDisconnect.has(addressId)) {
        this.emitStatus(addressId, 'disconnected')
      } else {
        this.emitStatus(addressId, 'reconnecting')
        this.scheduleReconnect(addressId)
      }
    }
    ws.onerror = () => {
      console.warn(`[Events][${addressId}] WebSocket error`)
    }
  }

  private scheduleReconnect(addressId: string) {
    if (this.reconnectTimers.has(addressId)) return
    const timer = setTimeout(() => {
      this.reconnectTimers.delete(addressId)
      if (!this.manualDisconnect.has(addressId) && this.configs.has(addressId)) {
        this.openSocket(addressId)
      }
    }, 5000)
    this.reconnectTimers.set(addressId, timer)
  }

  private clearReconnectTimer(addressId: string) {
    const t = this.reconnectTimers.get(addressId)
    if (t) {
      clearTimeout(t)
      this.reconnectTimers.delete(addressId)
    }
  }

  // ========== 内部：serverInfo 轮询（30s） ==========
  private startServerInfoPolling(addressId: string) {
    if (this.serverInfoTimers.has(addressId)) return
    // 立即拉一次
    this.fetchServerInfo(addressId).catch(() => {})
    const timer = setInterval(() => {
      this.fetchServerInfo(addressId).catch(() => {})
    }, 30000)
    this.serverInfoTimers.set(addressId, timer)
  }

  private stopServerInfoPolling(addressId: string) {
    const t = this.serverInfoTimers.get(addressId)
    if (t) {
      clearInterval(t)
      this.serverInfoTimers.delete(addressId)
    }
  }

  private async fetchServerInfo(addressId: string): Promise<void> {
    const cfg = this.configs.get(addressId)
    if (!cfg || !cfg.apiUrl) return
    try {
      const data = await fetchCurrentStationViaWs(cfg.apiUrl)
      if (data && data.uid) {
        console.log(
          `[Events][${addressId}] getCurrentStation uid=${data.uid} name=${data.name || ''}`
        )
        this.emitServerInfo(addressId, { uid: data.uid, name: data.name || '' })
      }
    } catch (err: any) {
      console.warn(`[Events][${addressId}] getCurrentStation failed`, err?.message || err)
    }
  }

  // ========== 事件分发 ==========
  private emitMessage(addressId: string, data: string) {
    for (const cb of this.msgListeners) {
      try {
        cb(addressId, data)
      } catch (err) {
        console.warn('[Events] msg listener error', err)
      }
    }
  }
  private emitStatus(addressId: string, status: EventsStatus) {
    for (const cb of this.statusListeners) {
      try {
        cb(addressId, status)
      } catch (err) {
        console.warn('[Events] status listener error', err)
      }
    }
  }
  private emitServerInfo(addressId: string, info: ServerInfo) {
    for (const cb of this.infoListeners) {
      try {
        cb(addressId, info)
      } catch (err) {
        console.warn('[Events] info listener error', err)
      }
    }
  }
}
