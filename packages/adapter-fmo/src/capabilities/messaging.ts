import type { FmoSourceClient } from '../client/FmoSourceClient'

export interface FmoMessageSummary {
  messageId: string | number
  from: string
  timestamp: number
  isRead: boolean
}

export interface FmoMessageListResult {
  list: FmoMessageSummary[]
  nextAnchorId: number
}

export interface FmoMessageDetail {
  messageId: string | number
  from?: string
  to?: string
  callsign?: string
  ssid?: number
  message?: string
  timestamp?: number
  isRead?: boolean
  [key: string]: unknown
}

/**
 * 复用 FmoSourceClient 的 /ws 单例连接进行消息收发（严格对齐真实 FMO 消息协议）。
 */
export class FmoMessagingCapability {
  constructor(private readonly client: FmoSourceClient) {}

  async getList(pageSize = 20, anchorId = 0): Promise<FmoMessageListResult> {
    const res = await this.client.request<{ list?: FmoMessageSummary[]; nextAnchorId?: number }>(
      'message',
      'getList',
      { pageSize, anchorId }
    )
    return {
      list: Array.isArray(res?.list) ? res.list : [],
      nextAnchorId: Number(res?.nextAnchorId ?? 0)
    }
  }

  async getDetail(messageId: string | number): Promise<FmoMessageDetail | null> {
    const res = await this.client.request<{ message?: FmoMessageDetail } & FmoMessageDetail>(
      'message',
      'getDetail',
      { messageId }
    )
    if (!res) return null
    return res.message && typeof res.message === 'object' ? res.message : res
  }

  async sendMessage(callsign: string, ssid: number, message: string): Promise<unknown> {
    return this.client.request('message', 'send', {
      callsign: callsign.trim().toUpperCase(),
      ssid: Math.trunc(ssid),
      message
    })
  }

  async setRead(messageId: string | number): Promise<unknown> {
    return this.client.request('message', 'setRead', { messageId })
  }

  async deleteItem(messageId: string | number): Promise<unknown> {
    return this.client.request('message', 'deleteItem', { messageId })
  }

  async deleteAll(): Promise<unknown> {
    return this.client.request('message', 'deleteAll', {})
  }
}
