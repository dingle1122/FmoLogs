import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ensureFmoRpcConnected, sendFmoRpc } from '@/bridge'

interface MessageSummary {
  messageId: string | number
  from: string
  timestamp: number
  isRead: boolean
}

/**
 * 消息 store（替代 services/messageService.js 的单例实例）。
 *
 * 职责：
 * - 维护消息列表 / 分页状态 / WebSocket 连接状态
 * - 请求队列 + 5s 超时兜底
 * - 按需连接/断开（requestWithConnection）
 * - 服务端推送：summary / ack / xxxResponse
 *
 * 设计保持与原 MessageService 类的方法签名一致，services/messageService.js
 * 将降级为薄 facade 以保持所有现有调用点（MainLayout.vue / MessageView.vue）零修改。
 */
export function validateCallsign(callsign: string): boolean {
  return /^[A-Z0-9]{1,15}$/.test(callsign)
}

export function validateSSID(ssid: string | number): boolean {
  const raw = String(ssid).trim()
  if (!/^\d{1,2}$/.test(raw)) return false
  const num = Number(raw)
  return num >= 1 && num <= 15
}

export const useMessageStore = defineStore('message', () => {
  // ========== state ==========
  const connected = ref(false)
  const pendingCount = ref(0)
  const busy = computed(() => pendingCount.value > 0)
  const messageList = ref<MessageSummary[]>([])
  const hasMore = ref(true)
  const nextAnchorId = ref(0)

  // ========== 非响应式运行时 ==========
  const subscribers = new Map<string, Set<(data: any) => void>>()
  let listRequestSeq = 0

  // ========== 事件 ==========
  function emit(event: string, data: any) {
    const callbacks = subscribers.get(event)
    if (!callbacks) return
    callbacks.forEach((cb) => {
      try {
        cb(data)
      } catch (err) {
        console.error(`事件处理错误 [${event}]:`, err)
      }
    })
  }

  function subscribe(event: string, callback: (data: any) => void) {
    if (!subscribers.has(event)) subscribers.set(event, new Set())
    subscribers.get(event)!.add(callback)
    return () => {
      subscribers.get(event)?.delete(callback)
    }
  }

  // ========== WebSocket（复用全局持久化 FMO RPC 连接池） ==========
  async function connect(addr: string, proto: string): Promise<void> {
    const ok = await ensureFmoRpcConnected(addr, proto)
    connected.value = ok
    emit('onDeviceStatusChange', { status: ok ? 'connected' : 'error' })
    if (!ok) {
      throw new Error('WebSocket connection failed')
    }
  }

  function clearMessages() {
    listRequestSeq++
    messageList.value = []
    hasMore.value = true
    nextAnchorId.value = 0
  }

  function disconnect(clear = false) {
    connected.value = false
    if (clear) {
      clearMessages()
    }
  }

  function handleNewMessageSummary(data: any) {
    const summary: MessageSummary = {
      messageId: data.messageId ?? data.id,
      from: data.from || data.callsign,
      timestamp: data.timestamp,
      isRead: data.isRead === true || data.isRead === 1
    }
    const exists = messageList.value.some((m) => m.messageId === summary.messageId)
    if (!exists) {
      messageList.value.splice(0, 0, summary)
      emit('newMessage', summary)
    }
  }

  async function requestWithConnection(addr: string, proto: string, subType: string, data: any) {
    pendingCount.value++
    try {
      const resData = await sendFmoRpc<any>(addr, 'message', subType, data, proto)
      connected.value = true
      const resultData =
        subType === 'getDetail' && resData && resData.message
          ? { ...resData.message, status: 'success' }
          : { ...(resData || {}), status: 'success' }
      emit(subType, resultData)
      return resultData
    } finally {
      pendingCount.value = Math.max(0, pendingCount.value - 1)
    }
  }

  // ========== API 方法 ==========
  async function getList(addr: string, proto: string, anchorId = 0, pageSize = 20) {
    const seq = ++listRequestSeq
    const result = await requestWithConnection(addr, proto, 'getList', { pageSize, anchorId })
    if (seq !== listRequestSeq) return result

    if (result.status === 'success') {
      const list: MessageSummary[] = result.list || []
      if (anchorId === 0) {
        messageList.value.splice(0, messageList.value.length, ...list)
      } else {
        const existingIds = new Set(messageList.value.map((m) => m.messageId))
        const newItems = list.filter((m) => !existingIds.has(m.messageId))
        messageList.value.push(...newItems)
      }
      nextAnchorId.value = result.nextAnchorId || 0
      hasMore.value = nextAnchorId.value !== 0
    }
    return result
  }

  function getDetail(addr: string, proto: string, messageId: string | number) {
    return requestWithConnection(addr, proto, 'getDetail', { messageId })
  }

  async function setRead(addr: string, proto: string, messageId: string | number) {
    const result = await requestWithConnection(addr, proto, 'setRead', { messageId })
    if (result.status === 'success' && result.result === 0) {
      const msg = messageList.value.find((m) => m.messageId === messageId)
      if (msg) msg.isRead = true
    }
    return result
  }

  function send(addr: string, proto: string, callsign: string, ssid: number, message: string) {
    return requestWithConnection(addr, proto, 'send', { callsign, ssid, message })
  }

  async function deleteItem(addr: string, proto: string, messageId: string | number) {
    const result = await requestWithConnection(addr, proto, 'deleteItem', { messageId })
    if (result.status === 'success' && result.result === 0) {
      const index = messageList.value.findIndex((m) => m.messageId === messageId)
      if (index > -1) messageList.value.splice(index, 1)
    }
    return result
  }

  async function deleteAll(addr: string, proto: string) {
    const result = await requestWithConnection(addr, proto, 'deleteAll', {})
    if (result.status === 'success' && result.result === 0) {
      messageList.value = []
      hasMore.value = false
      nextAnchorId.value = 0
    }
    return result
  }

  function isBusy() {
    return busy.value
  }
  function isConnected() {
    return connected.value
  }

  return {
    // state (ref)
    connected,
    busy,
    messageList,
    hasMore,
    nextAnchorId,
    // actions
    connect,
    disconnect,
    clearMessages,
    handleNewMessageSummary,
    subscribe,
    getList,
    getDetail,
    setRead,
    send,
    deleteItem,
    deleteAll,
    isBusy,
    isConnected
  }
})
