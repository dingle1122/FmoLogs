import type { FmoSourceClient } from '../client/FmoSourceClient'

export interface FmoMessageItem {
  id?: number | string
  fromCallsign?: string
  toCallsign?: string
  content?: string
  timestamp?: number
  read?: boolean
  [key: string]: unknown
}

/**
 * 复用 FmoSourceClient 的 /ws 单例连接进行消息收发。
 */
export class FmoMessagingCapability {
  constructor(private readonly client: FmoSourceClient) {}

  async getSummary(): Promise<unknown> {
    return this.client.request('message', 'getSummary', {})
  }

  async getList(page = 0, pageSize = 20): Promise<{ list: FmoMessageItem[] }> {
    return this.client.request('message', 'getList', { page, pageSize })
  }

  async sendMessage(toCallsign: string, content: string): Promise<unknown> {
    return this.client.request('message', 'send', {
      toCallsign: toCallsign.trim().toUpperCase(),
      content
    })
  }

  async markRead(id: number | string): Promise<unknown> {
    return this.client.request('message', 'markRead', { id })
  }
}
