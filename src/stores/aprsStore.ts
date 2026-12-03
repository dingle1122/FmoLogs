import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
  parseCallsignSsid,
  buildAPRSPacket,
  nextCounter,
  type CounterState
} from '../features/aprs/core/aprsCodec'
import { validateAPRS } from '../features/aprs/core/aprsPasscode'
import { getBridge } from '@/bridge'
import { t } from '@/i18n'
import { getPlatform } from '../platform'

const PARAMS_PREFIX = 'gz1:'

const DEFAULT_SERVER = 'wss://fmoac.srv.ink/api/ws'
const DEFAULT_SERVER_ITEM = {
  id: 'default',
  url: DEFAULT_SERVER,
  isDefault: true
}
const AUTO_DISCONNECT_DELAY = 60000

// 呼号/密钥验证规则
const VALIDATION = {
  CALLSIGN: /^B[A-Z][0-9][A-Z]{2,3}$/,
  SECRET: /^[A-Z0-9]{12}$/,
  PASSCODE: /^\d{1,5}$/
}

interface HistoryRecord {
  operationType: 'send' | 'success' | 'fail'
  success: boolean | null
  type: string
  message: string
  raw?: string
  timestamp: string
}

interface ServerItem {
  id: string
  url: string
  isDefault: boolean
}

interface AprsParams {
  mycall: string
  passcode: string
  secret: string
  tocall: string
}

const RAW_PARAMS_PREFIX = 'raw1:'

// ========== 本地存储辅助（经 @fmologs/app-data AprsRepository 统一管理） ==========
async function saveParams(p: AprsParams) {
  const packed = serializeParams(p)
  if (typeof CompressionStream === 'function') {
    const encoded = bytesToBase64(await compressGzip(packed))
    await getBridge().appData.aprs.setRawParams(`${PARAMS_PREFIX}${encoded}`)
  } else {
    // Chrome 51–79 不支持 CompressionStream，回退无压缩 base64 编码
    const encoded = bytesToBase64(packed)
    await getBridge().appData.aprs.setRawParams(`${RAW_PARAMS_PREFIX}${encoded}`)
  }
}
async function loadParams(): Promise<AprsParams | null> {
  const data = await getBridge().appData.aprs.getRawParams()
  if (!data) return null
  try {
    if (data.startsWith(PARAMS_PREFIX)) {
      const bytes = await decompressGzip(base64ToBytes(data.slice(PARAMS_PREFIX.length)))
      return deserializeParams(bytes)
    }
    if (data.startsWith(RAW_PARAMS_PREFIX)) {
      return deserializeParams(base64ToBytes(data.slice(RAW_PARAMS_PREFIX.length)))
    }
  } catch {
    return null
  }
  return null
}
async function saveHistoryRecord(record: HistoryRecord): Promise<HistoryRecord[]> {
  return (await getBridge().appData.aprs.appendHistory(record)) as HistoryRecord[]
}
async function loadHistoryFromStorage(): Promise<HistoryRecord[]> {
  return (await getBridge().appData.aprs.getHistory()) as HistoryRecord[]
}
async function clearHistoryStorage(): Promise<void> {
  await getBridge().appData.aprs.clearHistory()
}
async function loadCounterState(): Promise<CounterState | null> {
  const data = await getBridge().appData.aprs.getRawCounter()
  if (!data) return null
  try {
    return JSON.parse(data)
  } catch {
    return null
  }
}
async function saveCounterState(state: CounterState): Promise<void> {
  await getBridge().appData.aprs.setRawCounter(
    JSON.stringify({ ...state, last_updated: new Date().toISOString() })
  )
}
async function saveServerList(list: ServerItem[]): Promise<void> {
  await getBridge().appData.aprs.saveServerList(list)
}
async function loadServerList(): Promise<ServerItem[]> {
  return (await getBridge().appData.aprs.getServerList()) as ServerItem[]
}
async function saveActiveServerId(id: string): Promise<void> {
  await getBridge().appData.aprs.setActiveServerId(id)
}
async function loadActiveServerId(): Promise<string> {
  return getBridge().appData.aprs.getActiveServerId()
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function serializeParams(p: AprsParams): Uint8Array {
  const fields = [p.mycall, p.passcode, p.secret, p.tocall]
  const parts = fields.map((value) => new TextEncoder().encode(String(value)))
  let size = 1
  for (const part of parts) {
    size += 4 + part.byteLength
  }
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  bytes[0] = 1
  let offset = 1
  for (const part of parts) {
    view.setUint32(offset, part.byteLength)
    offset += 4
    bytes.set(part, offset)
    offset += part.byteLength
  }
  return bytes
}

function deserializeParams(bytes: Uint8Array): AprsParams {
  if (bytes.length === 0 || bytes[0] !== 1) {
    throw new Error(t('runtime.aprs.invalidParams'))
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  let offset = 1
  const fields: string[] = []
  for (let i = 0; i < 4; i++) {
    if (offset + 4 > bytes.byteLength) {
      throw new Error(t('runtime.aprs.invalidParams'))
    }
    const len = view.getUint32(offset)
    offset += 4
    if (offset + len > bytes.byteLength) {
      throw new Error(t('runtime.aprs.invalidParams'))
    }
    fields.push(decoder.decode(bytes.slice(offset, offset + len)))
    offset += len
  }
  return {
    mycall: fields[0] || '',
    passcode: fields[1] || '',
    secret: fields[2] || '',
    tocall: fields[3] || ''
  }
}

async function compressGzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error(t('runtime.aprs.gzipCompressUnsupported'))
  }
  const stream = bytesToBlob(bytes).stream().pipeThrough(new CompressionStream('gzip'))
  return await streamToUint8Array(stream)
}

async function decompressGzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(t('runtime.aprs.gzipDecompressUnsupported'))
  }
  const stream = bytesToBlob(bytes).stream().pipeThrough(new DecompressionStream('gzip'))
  return await streamToUint8Array(stream)
}

function bytesToBlob(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  return new Blob([copy.buffer])
}

async function streamToUint8Array(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      length += value.length
    }
  }
  const result = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result
}

/**
 * APRS 远程控制 store（替代原 composables/useAprsControl.js）。
 *
 * Android 原生：直接走 platform.aprs.sendCommand（TCP 直连 APRS-IS）。
 * Web/Tauri：连 WebSocket 中转服务，登录后发送 rawPacket 并等 ACK。
 * 两条路径的 UI 状态由本 store 统一承载，上层组件只订阅 state、调用 actions。
 */
export const useAprsStore = defineStore('aprs', () => {
  // ========== state ==========
  const ws = ref<WebSocket | null>(null)
  const wsConnected = ref(false)
  const wsConnecting = ref(false)
  const statusMessage = ref(t('runtime.aprs.disconnected'))
  const statusType = ref<'info' | 'success'>('info')
  const history = ref<HistoryRecord[]>([])
  const sending = ref(false)

  const serverList = ref<ServerItem[]>([DEFAULT_SERVER_ITEM])
  const activeServerId = ref('default')
  const mycall = ref('')
  const passcode = ref('')
  const secret = ref('')
  const tocall = ref('')

  let autoDisconnectTimer: any = null

  const currentServerUrl = computed(() => {
    const s = serverList.value.find((x) => x.id === activeServerId.value)
    return s ? s.url : DEFAULT_SERVER
  })

  const canSend = computed(() => {
    if (sending.value) return false
    try {
      const { call: myCallBase } = parseCallsignSsid(mycall.value)
      if (!VALIDATION.CALLSIGN.test(myCallBase)) return false
    } catch {
      return false
    }
    try {
      const { call: toCallBase } = parseCallsignSsid(tocall.value)
      if (!VALIDATION.CALLSIGN.test(toCallBase)) return false
    } catch {
      return false
    }
    if (!VALIDATION.PASSCODE.test(passcode.value)) return false
    try {
      const { call: myCallBase } = parseCallsignSsid(mycall.value)
      if (!validateAPRS(myCallBase, passcode.value)) return false
    } catch {
      return false
    }
    if (!VALIDATION.SECRET.test(secret.value)) return false
    return true
  })

  // ========== 定时器 ==========
  function clearAutoDisconnectTimer() {
    if (autoDisconnectTimer) {
      clearTimeout(autoDisconnectTimer)
      autoDisconnectTimer = null
    }
  }
  function resetAutoDisconnectTimer() {
    clearAutoDisconnectTimer()
    autoDisconnectTimer = setTimeout(() => {
      if (wsConnected.value && !sending.value) {
        disconnectWebSocket()
      }
    }, AUTO_DISCONNECT_DELAY)
  }

  // ========== WebSocket 连接（Web 中转路径） ==========
  let pendingConnect: {
    promise: Promise<void>
    resolve: () => void
    reject: (err: Error) => void
  } | null = null

  function settlePendingConnect(err?: Error) {
    if (!pendingConnect) return
    const current = pendingConnect
    pendingConnect = null
    if (err) {
      current.reject(err)
    } else {
      current.resolve()
    }
  }

  function testWebSocketConnection(serverUrl: string): Promise<void> {
    statusMessage.value = t('runtime.aprs.connecting')
    statusType.value = 'info'

    return new Promise((resolve, reject) => {
      let settled = false
      let testSocket: WebSocket | null = null
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null
      const cleanup = () => {
        if (timeoutTimer !== null) {
          clearTimeout(timeoutTimer)
          timeoutTimer = null
        }
        if (testSocket) {
          testSocket.onopen = null
          testSocket.onmessage = null
          testSocket.onerror = null
          testSocket.onclose = null
        }
      }
      const finish = (err?: Error) => {
        if (settled) return
        settled = true
        cleanup()
        if (err) reject(err)
        else resolve()
      }

      try {
        testSocket = new WebSocket(serverUrl)
      } catch (err: any) {
        statusMessage.value = t('runtime.aprs.connectFailed', { error: err?.message || err })
        statusType.value = 'info'
        finish(err instanceof Error ? err : new Error(String(err)))
        return
      }

      timeoutTimer = setTimeout(() => {
        statusMessage.value = t('runtime.aprs.connectionError')
        statusType.value = 'info'
        const sock = testSocket
        cleanup()
        try {
          sock?.close()
        } catch {
          /* ignore */
        }
        finish(new Error(t('runtime.aprs.connectionError')))
      }, 10000)

      testSocket.onopen = () => {
        statusMessage.value = t('runtime.aprs.testSuccess')
        statusType.value = 'success'
        const sock = testSocket
        cleanup()
        try {
          sock?.close()
        } catch {
          /* ignore */
        }
        finish()
      }
      testSocket.onerror = () => {
        statusMessage.value = t('runtime.aprs.connectionError')
        statusType.value = 'info'
        const sock = testSocket
        cleanup()
        try {
          sock?.close()
        } catch {
          /* ignore */
        }
        finish(new Error(t('runtime.aprs.connectionError')))
      }
      testSocket.onclose = () => {
        cleanup()
        if (!settled) {
          statusMessage.value = t('runtime.aprs.connectionClosed')
          statusType.value = 'info'
          finish(new Error(t('runtime.aprs.connectionClosed')))
        }
      }
    })
  }

  function connectWebSocket(testOnly = false): Promise<void> {
    const serverUrl = currentServerUrl.value
    if (!serverUrl) {
      statusMessage.value = t('runtime.aprs.selectServerFirst')
      statusType.value = 'info'
      return Promise.reject(new Error(t('runtime.aprs.selectServerFirst')))
    }

    if (testOnly) {
      return testWebSocketConnection(serverUrl)
    }

    if (ws.value && ws.value.readyState === WebSocket.OPEN) {
      resetAutoDisconnectTimer()
      return Promise.resolve()
    }
    if (wsConnected.value && (!ws.value || ws.value.readyState !== WebSocket.OPEN)) {
      wsConnected.value = false
    }
    if (pendingConnect) {
      return pendingConnect.promise
    }

    wsConnecting.value = true
    statusMessage.value = t('runtime.aprs.connecting')
    statusType.value = 'info'

    let resolveFn!: () => void
    let rejectFn!: (err: Error) => void
    const promise = new Promise<void>((resolve, reject) => {
      resolveFn = resolve
      rejectFn = reject
    })
    pendingConnect = { promise, resolve: resolveFn, reject: rejectFn }

    let socket: WebSocket
    try {
      socket = new WebSocket(serverUrl)
    } catch (err: any) {
      wsConnecting.value = false
      statusMessage.value = t('runtime.aprs.connectFailed', { error: err?.message || err })
      statusType.value = 'info'
      settlePendingConnect(err instanceof Error ? err : new Error(String(err)))
      return promise
    }

    ws.value = socket
    socket.onopen = () => {
      if (ws.value !== socket) return
      wsConnecting.value = false
      wsConnected.value = true
      statusMessage.value = t('runtime.aprs.connected')
      statusType.value = 'success'
      resetAutoDisconnectTimer()
      settlePendingConnect()
    }
    socket.onclose = () => {
      if (ws.value !== socket) return
      ws.value = null
      wsConnecting.value = false
      wsConnected.value = false
      clearAutoDisconnectTimer()
      clearSendTimeoutTimer()
      if (sending.value) {
        sending.value = false
        statusMessage.value = t('runtime.aprs.connectionClosed')
        statusType.value = 'info'
      } else if (statusType.value !== 'success') {
        statusMessage.value = t('runtime.aprs.connectionClosed')
        statusType.value = 'info'
      }
      settlePendingConnect(new Error(t('runtime.aprs.connectionClosed')))
    }
    socket.onerror = () => {
      if (ws.value !== socket) return
      wsConnecting.value = false
      wsConnected.value = false
      sending.value = false
      clearAutoDisconnectTimer()
      clearSendTimeoutTimer()
      statusMessage.value = t('runtime.aprs.connectionError')
      statusType.value = 'info'
      settlePendingConnect(new Error(t('runtime.aprs.connectionError')))
    }
    socket.onmessage = (event) => {
      if (ws.value !== socket) return
      try {
        handleServerResponse(JSON.parse(event.data))
      } catch {
        console.error('[APRS] 消息解析失败')
      }
      resetAutoDisconnectTimer()
    }

    return promise
  }

  let sendTimeoutTimer: ReturnType<typeof setTimeout> | null = null

  function clearSendTimeoutTimer() {
    if (sendTimeoutTimer) {
      clearTimeout(sendTimeoutTimer)
      sendTimeoutTimer = null
    }
  }

  function disconnectWebSocket() {
    clearAutoDisconnectTimer()
    clearSendTimeoutTimer()
    if (ws.value) {
      const sock = ws.value
      ws.value = null
      sock.onopen = null
      sock.onmessage = null
      sock.onerror = null
      sock.onclose = null
      sock.close()
    }
    wsConnected.value = false
    wsConnecting.value = false
    sending.value = false
    settlePendingConnect(new Error(t('runtime.aprs.connectionClosed')))
  }

  function handleServerResponse(result: any) {
    clearSendTimeoutTimer()
    sending.value = false
    const { success, type, message, raw, timestamp } = result || {}
    const safeSuccess = typeof success === 'boolean' ? success : null
    const safeMessage = String(message ?? '')
    void saveHistoryRecord({
      operationType: safeSuccess ? 'success' : 'fail',
      success: safeSuccess,
      type: String(type ?? 'response'),
      message: safeMessage,
      raw: raw ? String(raw) : '',
      timestamp: typeof timestamp === 'string' && timestamp ? timestamp : new Date().toISOString()
    })
      .then((nextHistory) => {
        history.value = nextHistory
      })
      .catch((err) => {
        console.warn('[APRS] saveHistoryRecord failed:', err)
      })
    statusMessage.value = safeSuccess ? `✅ ${safeMessage}` : `❌ ${safeMessage}`
    statusType.value = safeSuccess ? 'success' : 'info'
  }

  // ========== 发送指令（Android 走 platform.aprs；Web 走 WS 中转） ==========
  async function sendCommand(action: string) {
    if (sending.value) return
    sending.value = true
    try {
      const mycallInput = mycall.value.trim()
      const passcodeInput = passcode.value.trim()
      const secretInput = secret.value.trim()
      let tocallInput = tocall.value.trim()
      if (!mycallInput) throw new Error(t('runtime.aprs.enterMycall'))
      if (!passcodeInput) throw new Error(t('runtime.aprs.enterPasscode'))
      if (!secretInput) throw new Error(t('runtime.aprs.enterSecret'))
      if (!tocallInput) tocallInput = mycallInput

      const { call: myCall, ssid: mySsid } = parseCallsignSsid(mycallInput)
      const { call: toCall, ssid: toSsid } = parseCallsignSsid(tocallInput)
      if (!validateAPRS(myCall, passcodeInput)) {
        throw new Error(t('runtime.aprs.passcodeMismatch'))
      }
      await saveParams({
        mycall: mycallInput,
        passcode: passcodeInput,
        secret: secretInput,
        tocall: tocallInput
      })

      const timeSlot = Math.floor(Date.now() / 1000 / 60)
      const { counter, next } = nextCounter(await loadCounterState(), timeSlot)
      await saveCounterState(next)

      const rawPacket = buildAPRSPacket({
        mycall: myCall,
        mySSID: mySsid,
        tocall: toCall,
        toSSID: toSsid,
        action,
        secret: secretInput,
        timeSlot,
        counter
      })
      const mycallFull = `${myCall}-${mySsid}`
      const tocallFull = `${toCall}-${toSsid}`

      const actionMap: Record<string, string> = {
        NORMAL: t('runtime.aprs.actionNormal'),
        STANDBY: t('runtime.aprs.actionStandby'),
        REBOOT: t('runtime.aprs.actionReboot')
      }
      const actionText = actionMap[action] || action
      history.value = await saveHistoryRecord({
        operationType: 'send',
        success: null,
        type: 'send',
        message: t('runtime.aprs.sendHistoryMsg', {
          from: mycallFull,
          to: tocallFull,
          action: actionText
        }),
        raw: rawPacket,
        timestamp: new Date().toISOString()
      })

      const platform = getPlatform()
      if (platform.capabilities.hasNativeAprs && platform.aprs.isAvailable()) {
        // Android：直连 APRS-IS
        statusMessage.value = t('runtime.aprs.sendingCommand', { action })
        statusType.value = 'info'
        try {
          const result = await platform.aprs.sendCommand({
            mycall: mycallFull,
            passcode: passcodeInput,
            tocall: tocallFull,
            rawPacket,
            waitAck: 20
          })
          handleServerResponse(result)
        } catch (err: any) {
          handleServerResponse({
            success: false,
            type: 'error',
            message: err?.message || String(err),
            raw: '',
            timestamp: new Date().toISOString()
          })
        }
        return
      }

      // Web：按需连 WebSocket 中转
      await connectWebSocket()
      if (!ws.value || ws.value.readyState !== WebSocket.OPEN) {
        throw new Error(t('runtime.aprs.wsNotConnected'))
      }
      const request = {
        type: 'send',
        mycall: mycallFull,
        passcode: passcodeInput,
        tocall: tocallFull,
        rawPacket,
        waitAck: 20
      }
      ws.value.send(JSON.stringify(request))
      clearSendTimeoutTimer()
      sendTimeoutTimer = setTimeout(() => {
        sendTimeoutTimer = null
        if (sending.value) {
          sending.value = false
          statusMessage.value = t('runtime.aprs.connectionError')
          statusType.value = 'info'
        }
      }, 25000)
      statusMessage.value = t('runtime.aprs.sendingCommand', { action })
      statusType.value = 'info'
      resetAutoDisconnectTimer()
    } catch (err: any) {
      clearSendTimeoutTimer()
      sending.value = false
      statusMessage.value = t('runtime.aprs.errorPrefix', { error: err.message })
      statusType.value = 'info'
    }
  }

  // ========== 初始化 ==========
  async function init() {
    const params = await loadParams()
    if (params) {
      mycall.value = params.mycall || ''
      passcode.value = params.passcode || ''
      secret.value = params.secret || ''
      tocall.value = params.tocall || ''
    }
    history.value = await loadHistoryFromStorage()
    serverList.value = await loadServerList()
    activeServerId.value = await loadActiveServerId()
    return params
  }

  async function saveCurrentParams() {
    await saveParams({
      mycall: mycall.value,
      passcode: passcode.value,
      secret: secret.value,
      tocall: tocall.value
    })
  }

  function clearHistory() {
    void clearHistoryStorage()
    history.value = []
  }

  function addServer(_name: string, url: string) {
    const s: ServerItem = { id: Date.now().toString(), url, isDefault: false }
    serverList.value.push(s)
    void saveServerList(serverList.value)
    return s.id
  }

  function deleteServer(serverId: string) {
    if (serverId === 'default') return
    serverList.value = serverList.value.filter((s) => s.id !== serverId)
    void saveServerList(serverList.value)
    if (activeServerId.value === serverId) selectServer('default')
  }

  function updateServer(serverId: string, _name: string, url: string) {
    if (serverId === 'default') return
    const s = serverList.value.find((x) => x.id === serverId)
    if (s) {
      s.url = url
      void saveServerList(serverList.value)
    }
  }

  function selectServer(serverId: string) {
    activeServerId.value = serverId
    void saveActiveServerId(serverId)
    if (wsConnected.value || wsConnecting.value) disconnectWebSocket()
    statusMessage.value = t('runtime.aprs.testingConnection')
    statusType.value = 'info'
    connectWebSocket(true).catch((err) => {
      statusMessage.value = t('runtime.aprs.connectFailed', { error: err.message })
      statusType.value = 'info'
    })
  }

  function updateCallsign(newCallsign: string) {
    if (newCallsign && typeof newCallsign === 'string') {
      const prev = mycall.value
      const next = newCallsign.toUpperCase()
      mycall.value = next
      if (!tocall.value || tocall.value === prev) {
        tocall.value = next
      }
    }
  }

  return {
    // state
    wsConnected,
    wsConnecting,
    statusMessage,
    statusType,
    history,
    sending,
    canSend,
    serverList,
    activeServerId,
    currentServerUrl,
    mycall,
    passcode,
    secret,
    tocall,
    // actions
    init,
    connectWebSocket,
    disconnectWebSocket,
    sendCommand,
    clearHistory,
    addServer,
    deleteServer,
    updateServer,
    selectServer,
    updateCallsign,
    saveCurrentParams
  }
})
