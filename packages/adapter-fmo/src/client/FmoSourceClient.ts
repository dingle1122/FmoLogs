import {
  CoreError,
  type ConnectionSnapshot,
  type ConnectionStatus,
  type EngineHostHooks,
  type ISourceClient,
  type SourceBackupDownloadResult,
  type SourceBackupProgress,
  type SourceCapabilities,
  type SourceConfig,
  type SyncPullContext,
  type SyncPullResult
} from '@fmologs/qso-core'
import { downloadFmoBackup } from '../backup/backupDownload'
import {
  buildFmoEndpoints,
  normalizeFmoRecord,
  splitStickyJsonFrames,
  type FmoEndpoints,
  type FmoRawQsoRecord
} from '../normalizer'
import { FmoDeviceConfigCapability } from '../capabilities/deviceConfig'
import { FmoStationControl } from '../capabilities/stationControl'
import { FmoMessagingCapability } from '../capabilities/messaging'

export interface MinimalWebSocket {
  readonly readyState: number
  onopen: ((ev?: unknown) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onerror: ((ev?: unknown) => void) | null
  onclose: ((ev?: unknown) => void) | null
  send(data: string): void
  close(): void
}

export type WebSocketFactory = (url: string) => MinimalWebSocket

export const WS_READY_STATE = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3
} as const

export interface FmoSourceConfigData {
  host: string
  protocol?: string
  numId?: number
  userInfo?: {
    callsign?: string
    uid?: number | string | null
    wlanIP?: string
  } | null
}

export type FmoRealtimeEvent =
  | {
      kind: 'speaking'
      sourceId: string
      callsign: string
      isSpeaking: boolean
      grid?: string
      relayName?: string
      timestamp: number
      raw: unknown
    }
  | {
      kind: 'history'
      sourceId: string
      items: unknown[]
      timestamp: number
      isSnapshot?: boolean
    }
  | {
      kind: 'messageSummary'
      sourceId: string
      messageId?: string | number
      from?: string
      isRead?: boolean
      unreadCount?: number
      timestamp: number
      raw: unknown
    }
  | {
      kind: 'backupProgress'
      sourceId: string
      stage: string
      percent: number
      error: boolean
      timestamp: number
    }
  | {
      kind: 'station'
      sourceId: string
      uid?: string
      name: string
      timestamp: number
    }
  | {
      kind: 'stationImport'
      sourceId: string
      code?: number
      data?: unknown
      timestamp: number
      raw?: unknown
    }

interface QueuedRpcTask {
  type: string
  subType: string
  data: Record<string, unknown>
  timeoutMs: number
  resolve: (value: any) => void
  reject: (err: Error) => void
}

interface ActiveRpcTask {
  key: string
  resolve: (value: any) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export interface FmoClientOptions {
  wsFactory?: WebSocketFactory
  requestTimeoutMs?: number
  connectTimeoutMs?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
  serverInfoPollIntervalMs?: number
}

const DEFAULT_WS_FACTORY: WebSocketFactory = (url: string) => {
  const WS = (globalThis as { WebSocket?: new (u: string) => MinimalWebSocket }).WebSocket
  if (!WS) {
    throw new CoreError('ERR_WS_UNSUPPORTED')
  }
  return new WS(url)
}

export const FMO_CAPABILITIES: SourceCapabilities = {
  qsoSync: true,
  realtimeEvents: true,
  stationControl: true,
  messaging: true,
  audioStream: true,
  deviceConfig: true,
  manualEntry: false
}

/**
 * FMO 数据源客户端：
 * 1. /ws RPC 按 `${type}:${subType}` 串行排队，断线立即 reject 所有 pending 与排队请求；
 * 2. 指数退避重连 + probeHealth 健康探测；
 * 3. Android nativeEventsBridge.isNativeManaged === true 时 /events 运行在被动代理模式，
 *    仅镜像原生事件与快照，禁用 JS /events 重连与 station:getCurrent 轮询。
 */
export class FmoSourceClient implements ISourceClient {
  readonly sourceId: string
  readonly type = 'fmo' as const
  readonly capabilities: SourceCapabilities = FMO_CAPABILITIES
  readonly endpoints: FmoEndpoints
  readonly endpointKey: string
  readonly deviceConfig: FmoDeviceConfigCapability
  readonly stationControl: FmoStationControl
  readonly messaging: FmoMessagingCapability

  private readonly wsFactory: WebSocketFactory
  private readonly requestTimeoutMs: number
  private readonly connectTimeoutMs: number
  private readonly reconnectBaseDelayMs: number
  private readonly reconnectMaxDelayMs: number
  private readonly serverInfoPollIntervalMs: number

  private state: ConnectionSnapshot
  private readonly stateListeners = new Set<(state: ConnectionSnapshot) => void>()
  private readonly realtimeListeners = new Set<(event: FmoRealtimeEvent) => void>()

  // /ws RPC 连接与按 key 串行队列
  private rpcSocket: MinimalWebSocket | null = null
  private rpcConnectPromise: Promise<void> | null = null
  private rpcConnectReject: ((err: Error) => void) | null = null
  private readonly pumpingKeys = new Set<string>()
  private readonly activeRpcByKey = new Map<string, ActiveRpcTask>()
  private readonly queueByKey = new Map<string, QueuedRpcTask[]>()

  // /events 通道状态
  private eventsSocket: MinimalWebSocket | null = null
  private eventsReconnectTimer: ReturnType<typeof setTimeout> | null = null
  private eventsReconnectAttempt = 0
  private serverInfoTimer: ReturnType<typeof setInterval> | null = null
  private nativeUnsubs: Array<() => void> = []

  private disposed = false
  private manualDisconnect = false

  constructor(
    private readonly source: SourceConfig,
    private readonly hooks: EngineHostHooks,
    options: FmoClientOptions = {}
  ) {
    this.sourceId = source.id
    const cfg = source.config as unknown as FmoSourceConfigData
    this.endpoints = buildFmoEndpoints(cfg?.host || '', cfg?.protocol || 'ws')
    this.endpointKey = this.endpoints.wsUrl
    this.deviceConfig = new FmoDeviceConfigCapability(this)
    this.stationControl = new FmoStationControl(this)
    this.messaging = new FmoMessagingCapability(this)
    this.wsFactory = options.wsFactory ?? DEFAULT_WS_FACTORY
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000
    this.connectTimeoutMs = options.connectTimeoutMs ?? 5_000
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? 1_000
    this.reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? 30_000
    this.serverInfoPollIntervalMs = options.serverInfoPollIntervalMs ?? 30_000

    this.state = {
      sourceId: this.sourceId,
      type: this.type,
      status: 'idle',
      updatedAt: Date.now()
    }
  }

  get isNativeEventsManaged(): boolean {
    return Boolean(this.hooks.nativeEventsBridge?.isNativeManaged)
  }

  getAudioStreamUrl(): string {
    return this.endpoints.audioUrl
  }

  async downloadBackup(
    onProgress?: (progress: SourceBackupProgress) => void
  ): Promise<SourceBackupDownloadResult> {
    const cfg = this.source.config as unknown as FmoSourceConfigData
    return downloadFmoBackup({
      host: cfg?.host || '',
      protocol: cfg?.protocol || 'ws',
      hooks: this.hooks,
      client: this,
      onProgress
    })
  }

  getState(): ConnectionSnapshot {
    return { ...this.state }
  }

  onStateChange(listener: (state: ConnectionSnapshot) => void): () => void {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }

  onRealtimeEvent(listener: (event: FmoRealtimeEvent) => void): () => void {
    this.realtimeListeners.add(listener)
    return () => {
      this.realtimeListeners.delete(listener)
    }
  }

  private setStatus(status: ConnectionStatus, lastError?: string): void {
    this.state = {
      sourceId: this.sourceId,
      type: this.type,
      status,
      lastError,
      updatedAt: Date.now()
    }
    const snap = this.getState()
    for (const cb of Array.from(this.stateListeners)) {
      try {
        cb(snap)
      } catch {
        /* ignore */
      }
    }
  }

  private emitRealtime(event: FmoRealtimeEvent): void {
    for (const cb of Array.from(this.realtimeListeners)) {
      try {
        cb(event)
      } catch {
        /* ignore */
      }
    }
  }

  // === 生命周期 ===

  async connect(): Promise<void> {
    if (this.disposed) {
      throw new CoreError('ERR_WS_DISPOSED', { sourceId: this.sourceId })
    }
    this.manualDisconnect = false

    if (this.isNativeEventsManaged) {
      this.setStatus('connecting')
      await this.attachNativeEventsProxy()
    } else {
      if (this.eventsSocket && this.eventsSocket.readyState === WS_READY_STATE.OPEN) {
        if (this.state.status !== 'connected') {
          this.setStatus('connected')
        }
        return
      }
      this.setStatus('connecting')
      this.openEventsSocket()
    }
  }

  async disconnect(): Promise<void> {
    this.manualDisconnect = true
    this.clearEventsTimers()

    if (this.isNativeEventsManaged) {
      this.detachNativeEventsProxy()
      await this.hooks.nativeEventsBridge?.disconnect(this.sourceId).catch(() => {})
    } else if (this.eventsSocket) {
      const sock = this.eventsSocket
      this.eventsSocket = null
      try {
        sock.onopen = null
        sock.onmessage = null
        sock.onerror = null
        sock.onclose = null
        sock.close()
      } catch {
        /* ignore */
      }
    }

    this.closeRpcSocket(new CoreError('ERR_WS_DISCONNECTED', { sourceId: this.sourceId }))
    this.setStatus('disconnected')
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    await this.disconnect()
    this.stateListeners.clear()
    this.realtimeListeners.clear()
  }

  /**
   * 供宿主 online / visibilitychange 调用的健康探测。
   */
  async probeHealth(): Promise<void> {
    if (this.disposed || this.manualDisconnect) return
    if (this.isNativeEventsManaged) {
      const snap = await this.hooks.nativeEventsBridge?.getSnapshot(this.sourceId).catch(() => null)
      if (snap) {
        this.applyNativeSnapshot(snap)
      }
      return
    }
    if (!this.eventsSocket || this.eventsSocket.readyState !== WS_READY_STATE.OPEN) {
      this.eventsReconnectAttempt = 0
      this.openEventsSocket()
    }
  }

  // === /ws RPC 串行排队 ===

  async request<T = any>(
    type: string,
    subType: string,
    data: Record<string, unknown> = {},
    timeoutMs = this.requestTimeoutMs
  ): Promise<T> {
    if (this.disposed) {
      throw new CoreError('ERR_WS_DISPOSED', { sourceId: this.sourceId })
    }
    const key = `${type}:${subType}`

    return new Promise<T>((resolve, reject) => {
      const task: QueuedRpcTask = {
        type,
        subType,
        data,
        timeoutMs,
        resolve,
        reject
      }
      let queue = this.queueByKey.get(key)
      if (!queue) {
        queue = []
        this.queueByKey.set(key, queue)
      }
      queue.push(task)
      void this.pumpRpcQueue(key)
    })
  }

  private async pumpRpcQueue(key: string): Promise<void> {
    if (this.pumpingKeys.has(key) || this.activeRpcByKey.has(key)) return
    const queue = this.queueByKey.get(key)
    if (!queue || queue.length === 0) return

    this.pumpingKeys.add(key)
    const task = queue.shift()!
    if (queue.length === 0) {
      this.queueByKey.delete(key)
    }

    try {
      await this.ensureRpcConnected()
    } catch (err) {
      this.pumpingKeys.delete(key)
      const error = err instanceof Error ? err : new Error(String(err))
      task.reject(error)
      this.rejectAllRpc(error)
      return
    }

    if (!this.rpcSocket || this.rpcSocket.readyState !== WS_READY_STATE.OPEN) {
      this.pumpingKeys.delete(key)
      const error = new CoreError('ERR_WS_DISCONNECTED', { sourceId: this.sourceId })
      task.reject(error)
      this.rejectAllRpc(error)
      return
    }

    const timer = setTimeout(() => {
      const active = this.activeRpcByKey.get(key)
      if (active) {
        this.activeRpcByKey.delete(key)
        active.reject(new CoreError('ERR_WS_RPC_TIMEOUT', { key }))
        this.resetRpcSocketAfterTimeout(key)
      }
    }, task.timeoutMs)

    this.activeRpcByKey.set(key, {
      key,
      resolve: task.resolve,
      reject: task.reject,
      timer
    })
    this.pumpingKeys.delete(key)

    try {
      this.rpcSocket.send(
        JSON.stringify({
          type: task.type,
          subType: task.subType,
          data: task.data
        })
      )
    } catch (err) {
      const active = this.activeRpcByKey.get(key)
      if (active) {
        clearTimeout(active.timer)
        this.activeRpcByKey.delete(key)
        active.reject(err instanceof Error ? err : new Error(String(err)))
      }
      void this.pumpRpcQueue(key)
    }
  }

  connectRpc(): Promise<void> {
    if (this.disposed) {
      return Promise.reject(new CoreError('ERR_WS_DISPOSED', { sourceId: this.sourceId }))
    }
    return this.ensureRpcConnected()
  }

  private ensureRpcConnected(): Promise<void> {
    if (this.rpcSocket && this.rpcSocket.readyState === WS_READY_STATE.OPEN) {
      return Promise.resolve()
    }
    if (this.rpcConnectPromise) {
      return this.rpcConnectPromise
    }

    this.rpcConnectPromise = new Promise<void>((resolve, reject) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      const clearConnectTimer = () => {
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
      }
      const settleResolve = () => {
        if (settled) return
        settled = true
        clearConnectTimer()
        this.rpcConnectPromise = null
        this.rpcConnectReject = null
        resolve()
      }
      const settleReject = (err: Error) => {
        if (settled) return
        settled = true
        clearConnectTimer()
        this.rpcConnectPromise = null
        this.rpcConnectReject = null
        reject(err)
      }
      this.rpcConnectReject = settleReject

      let socket: MinimalWebSocket
      try {
        socket = this.wsFactory(this.endpoints.wsUrl)
      } catch (err) {
        settleReject(err instanceof Error ? err : new Error(String(err)))
        return
      }

      this.rpcSocket = socket
      timer = setTimeout(() => {
        try {
          socket.onopen = null
          socket.onmessage = null
          socket.onerror = null
          socket.onclose = null
          socket.close()
        } catch {
          /* ignore */
        }
        if (this.rpcSocket === socket) {
          this.rpcSocket = null
        }
        settleReject(new CoreError('ERR_WS_CONNECT_TIMEOUT', { sourceId: this.sourceId }))
      }, this.connectTimeoutMs)

      socket.onopen = () => {
        if (this.rpcSocket !== socket || this.disposed) return
        settleResolve()
      }

      socket.onmessage = (ev) => {
        if (this.rpcSocket !== socket || this.disposed) return
        this.handleRpcMessage(String(ev.data))
      }

      socket.onerror = () => {
        const err = new CoreError('ERR_WS_DISCONNECTED', { sourceId: this.sourceId })
        settleReject(err)
        if (this.rpcSocket === socket) {
          this.rpcSocket = null
          try {
            socket.onopen = null
            socket.onmessage = null
            socket.onerror = null
            socket.onclose = null
            socket.close()
          } catch {
            /* ignore */
          }
          this.rejectAllRpc(err)
        }
      }

      socket.onclose = () => {
        const err = new CoreError('ERR_WS_DISCONNECTED', { sourceId: this.sourceId })
        settleReject(err)
        if (this.rpcSocket === socket) {
          this.rpcSocket = null
          this.rejectAllRpc(err)
        }
      }
    })

    return this.rpcConnectPromise
  }

  private handleRpcMessage(rawText: string): void {
    let msg: any
    try {
      msg = JSON.parse(rawText)
    } catch {
      return
    }
    if (!msg || typeof msg.type !== 'string' || typeof msg.subType !== 'string') {
      return
    }

    let requestSubType = msg.subType.replace(/Response$/, '')
    if (msg.type === 'station' && requestSubType === 'getList') {
      requestSubType = 'getListRange'
    }
    const key = `${msg.type}:${requestSubType}`

    const active = this.activeRpcByKey.get(key)
    if (!active) return

    clearTimeout(active.timer)
    this.activeRpcByKey.delete(key)

    if (msg.code === 0 || msg.code === undefined) {
      active.resolve(msg.data)
    } else {
      active.reject(new CoreError('ERR_WS_API_ERROR', { code: Number(msg.code) || -1 }))
    }

    void this.pumpRpcQueue(key)
  }

  /**
   * 某条 RPC 超时后主动重置共享 /ws 连接，避免旧连接上迟到的无序响应错配给后续同类型请求。
   * 仅中止旧连接上其它已发出但未响应的请求，队列中尚未发出的请求将在新连接上继续发送。
   */
  private resetRpcSocketAfterTimeout(timedOutKey: string): void {
    if (this.rpcSocket) {
      const sock = this.rpcSocket
      this.rpcSocket = null
      try {
        sock.onopen = null
        sock.onmessage = null
        sock.onclose = null
        sock.onerror = null
        sock.close()
      } catch {
        /* ignore */
      }
    }
    const resetErr = new CoreError('ERR_WS_DISCONNECTED', {
      sourceId: this.sourceId,
      reason: `rpc-timeout-reset:${timedOutKey}`
    })
    for (const [otherKey, active] of this.activeRpcByKey.entries()) {
      clearTimeout(active.timer)
      this.activeRpcByKey.delete(otherKey)
      active.reject(resetErr)
    }
    const keysToPump = new Set<string>([timedOutKey, ...this.queueByKey.keys()])
    for (const qKey of keysToPump) {
      const queue = this.queueByKey.get(qKey)
      if (queue && queue.length > 0) {
        void this.pumpRpcQueue(qKey)
      }
    }
  }

  private closeRpcSocket(reason: Error): void {
    const rejectConnect = this.rpcConnectReject
    this.rpcConnectReject = null
    this.rpcConnectPromise = null
    if (rejectConnect) {
      rejectConnect(reason)
    }
    if (this.rpcSocket) {
      const sock = this.rpcSocket
      this.rpcSocket = null
      try {
        sock.onopen = null
        sock.onmessage = null
        sock.onclose = null
        sock.onerror = null
        sock.close()
      } catch {
        /* ignore */
      }
    }
    this.rejectAllRpc(reason)
  }

  private rejectAllRpc(reason: Error): void {
    for (const active of this.activeRpcByKey.values()) {
      clearTimeout(active.timer)
      active.reject(reason)
    }
    this.activeRpcByKey.clear()

    for (const queue of this.queueByKey.values()) {
      for (const task of queue) {
        task.reject(reason)
      }
    }
    this.queueByKey.clear()
  }

  // === QSO 增量/全量同步拉取 ===

  async pullQsoLogs(ctx: SyncPullContext): Promise<SyncPullResult> {
    const lastTimestamp =
      !ctx.fullSync && typeof ctx.cursor?.lastTimestamp === 'number' ? ctx.cursor.lastTimestamp : 0

    let sourceUid = ctx.source.uid
    if (!sourceUid) {
      try {
        const userInfo = await this.request<{ uid?: number | string }>('user', 'getInfo', {})
        if (userInfo?.uid !== undefined && userInfo?.uid !== null) {
          sourceUid = String(userInfo.uid)
        }
      } catch {
        /* ignore */
      }
    }

    const pageSize = 20
    const maxPages = 500
    let page = 0
    let maxSeenTimestamp = lastTimestamp
    let earliestFailedTimestamp: number | null = null
    let hasUnknownFailedTimestamp = false
    const seenLogIds = new Set<string>()
    const rawRecords: FmoRawQsoRecord[] = []

    while (page < maxPages) {
      const listRes = await this.request<{ list?: Array<{ logId: number; timestamp?: number }> }>(
        'qso',
        'getList',
        { page, pageSize }
      )
      const list = Array.isArray(listRes?.list) ? listRes.list : []
      if (list.length === 0) break

      let reachedCursor = false
      let newIdsInPage = 0
      for (const summary of list) {
        const idKey =
          summary.logId !== undefined && summary.logId !== null ? String(summary.logId) : ''
        if (idKey) {
          if (seenLogIds.has(idKey)) continue
          seenLogIds.add(idKey)
        }
        newIdsInPage++

        const summaryTs = typeof summary.timestamp === 'number' ? summary.timestamp : 0
        if (!ctx.fullSync && lastTimestamp > 0 && summaryTs > 0 && summaryTs < lastTimestamp) {
          reachedCursor = true
          break
        }
        let detailRes: ({ log?: FmoRawQsoRecord } & FmoRawQsoRecord) | null = null
        try {
          detailRes = await this.request<{ log?: FmoRawQsoRecord } & FmoRawQsoRecord>(
            'qso',
            'getDetail',
            {
              logId: summary.logId
            }
          )
        } catch {
          // 单条详情拉取失败跳过，不中断整次同步，同时限制游标不越过最早失败时间戳
          if (summaryTs > 0) {
            earliestFailedTimestamp =
              earliestFailedTimestamp === null
                ? summaryTs
                : Math.min(earliestFailedTimestamp, summaryTs)
          } else {
            hasUnknownFailedTimestamp = true
          }
          continue
        }
        const record: FmoRawQsoRecord | undefined =
          detailRes &&
          typeof detailRes === 'object' &&
          detailRes.log &&
          typeof detailRes.log === 'object'
            ? detailRes.log
            : detailRes
        if (record) {
          rawRecords.push(record)
          const nowLimit = Math.floor(Date.now() / 1000) + 120
          if (
            typeof record.timestamp === 'number' &&
            record.timestamp > maxSeenTimestamp &&
            record.timestamp <= nowLimit
          ) {
            maxSeenTimestamp = record.timestamp
          }
        }
        ctx.onProgress?.(rawRecords.length, rawRecords.length)
      }

      if (reachedCursor || newIdsInPage === 0 || list.length < pageSize) break
      page++
    }

    let nextTimestamp = maxSeenTimestamp
    if (hasUnknownFailedTimestamp) {
      nextTimestamp = lastTimestamp
    } else if (earliestFailedTimestamp !== null) {
      nextTimestamp = Math.min(maxSeenTimestamp, earliestFailedTimestamp)
      if (nextTimestamp < lastTimestamp) {
        nextTimestamp = lastTimestamp
      }
    }

    return {
      records: rawRecords.map(normalizeFmoRecord),
      dedupPolicy: 'daily-per-device',
      sourceUid,
      nextCursor: { lastTimestamp: nextTimestamp }
    }
  }

  // === /events 通道（Web 主动连接 vs Android 被动代理） ===

  private async attachNativeEventsProxy(): Promise<void> {
    const bridge = this.hooks.nativeEventsBridge
    if (!bridge) return
    this.detachNativeEventsProxy()

    const unsubStatus = bridge.onStatus((addressId, status) => {
      if (addressId !== this.sourceId) return
      const mapped: ConnectionStatus =
        status === 'connected' ||
        status === 'connecting' ||
        status === 'reconnecting' ||
        status === 'disconnected' ||
        status === 'error'
          ? status
          : 'idle'
      this.setStatus(mapped)
    })

    const unsubMsg = bridge.onMessage((addressId, data) => {
      if (addressId !== this.sourceId) return
      this.handleEventsPayload(data)
    })

    const unsubInfo = bridge.onServerInfo((addressId, info: any) => {
      if (addressId !== this.sourceId) return
      if (info && (info.uid || info.name)) {
        this.emitRealtime({
          kind: 'station',
          sourceId: this.sourceId,
          uid: info.uid !== undefined ? String(info.uid) : undefined,
          name: String(info.name ?? ''),
          timestamp: Date.now()
        })
      }
    })

    this.nativeUnsubs = [unsubStatus, unsubMsg, unsubInfo]

    try {
      await bridge.connect({
        addressId: this.sourceId,
        url: this.endpoints.eventsUrl,
        apiUrl: this.endpoints.wsUrl
      })
    } catch (err) {
      this.detachNativeEventsProxy()
      if (!this.disposed && !this.manualDisconnect) {
        this.setStatus('error')
      }
      throw err
    }
    if (this.disposed || this.manualDisconnect) {
      void bridge.disconnect(this.sourceId).catch(() => {})
      return
    }

    const initialSnap = await bridge.getSnapshot(this.sourceId).catch(() => null)
    if (this.disposed || this.manualDisconnect) return
    if (initialSnap) {
      this.applyNativeSnapshot(initialSnap)
    }
  }

  private applyNativeSnapshot(snapshot: unknown): void {
    if (!snapshot || typeof snapshot !== 'object') return
    const connections = Array.isArray((snapshot as { connections?: unknown[] }).connections)
      ? (snapshot as { connections: any[] }).connections
      : []
    const now = Date.now()

    for (const entry of connections) {
      if (!entry || entry.addressId !== this.sourceId) continue

      if (typeof entry.status === 'string') {
        if (entry.status === 'connected') this.setStatus('connected')
        else if (entry.status === 'reconnecting') this.setStatus('reconnecting')
        else if (entry.status === 'connecting') this.setStatus('connecting')
        else if (entry.status === 'disconnected') this.setStatus('disconnected')
      }

      if (entry.serverInfo && (entry.serverInfo.uid || entry.serverInfo.name)) {
        this.emitRealtime({
          kind: 'station',
          sourceId: this.sourceId,
          uid: entry.serverInfo.uid !== undefined ? String(entry.serverInfo.uid) : undefined,
          name: String(entry.serverInfo.name ?? ''),
          timestamp: now
        })
      }

      if (Array.isArray(entry.history) && entry.history.length > 0) {
        this.emitRealtime({
          kind: 'history',
          sourceId: this.sourceId,
          items: entry.history,
          timestamp: now,
          isSnapshot: true
        })
      }

      this.emitRealtime({
        kind: 'speaking',
        sourceId: this.sourceId,
        callsign: String(entry.currentSpeaker ?? ''),
        isSpeaking: Boolean(entry.currentSpeaker),
        grid: typeof entry.currentGrid === 'string' ? entry.currentGrid : undefined,
        timestamp: now,
        raw: entry
      })
    }
  }

  private detachNativeEventsProxy(): void {
    for (const unsub of this.nativeUnsubs) {
      try {
        unsub()
      } catch {
        /* ignore */
      }
    }
    this.nativeUnsubs = []
  }

  private openEventsSocket(): void {
    if (this.disposed || this.manualDisconnect || this.isNativeEventsManaged) return
    if (this.eventsReconnectTimer) {
      clearTimeout(this.eventsReconnectTimer)
      this.eventsReconnectTimer = null
    }
    if (
      this.eventsSocket &&
      (this.eventsSocket.readyState === WS_READY_STATE.OPEN ||
        this.eventsSocket.readyState === WS_READY_STATE.CONNECTING)
    ) {
      return
    }

    let socket: MinimalWebSocket
    try {
      socket = this.wsFactory(this.endpoints.eventsUrl)
    } catch (err) {
      this.setStatus('error', err instanceof Error ? err.message : String(err))
      this.scheduleEventsReconnect()
      return
    }

    this.eventsSocket = socket

    socket.onopen = () => {
      if (this.eventsSocket !== socket || this.disposed || this.manualDisconnect) return
      this.eventsReconnectAttempt = 0
      this.setStatus('connected')
      this.startServerInfoPolling()
    }

    socket.onmessage = (ev) => {
      if (this.eventsSocket !== socket || this.disposed || this.manualDisconnect) return
      this.handleEventsPayload(String(ev.data))
    }

    socket.onerror = () => {
      if (this.eventsSocket !== socket || this.disposed || this.manualDisconnect) return
      this.setStatus('error', 'ERR_WS_DISCONNECTED')
    }

    socket.onclose = () => {
      if (this.eventsSocket !== socket) return
      this.stopServerInfoPolling()
      this.eventsSocket = null
      if (this.manualDisconnect || this.disposed) {
        this.setStatus('disconnected')
      } else {
        this.setStatus('reconnecting')
        this.scheduleEventsReconnect()
      }
    }
  }

  private scheduleEventsReconnect(): void {
    if (this.disposed || this.manualDisconnect || this.isNativeEventsManaged) return
    if (this.eventsReconnectTimer) return

    const delay = Math.min(
      this.reconnectMaxDelayMs,
      this.reconnectBaseDelayMs * Math.pow(2, this.eventsReconnectAttempt)
    )
    this.eventsReconnectAttempt++

    this.eventsReconnectTimer = setTimeout(() => {
      this.eventsReconnectTimer = null
      this.openEventsSocket()
    }, delay)
  }

  async refreshServerInfo(): Promise<void> {
    if (this.disposed) return
    if (this.isNativeEventsManaged) {
      await this.hooks.nativeEventsBridge?.refreshServerInfo(this.sourceId)
      return
    }
    try {
      const data = await this.request<{ uid?: number | string; name?: string }>(
        'station',
        'getCurrent',
        {}
      )
      if (data && (data.uid !== undefined || data.name)) {
        this.emitRealtime({
          kind: 'station',
          sourceId: this.sourceId,
          uid: data.uid !== undefined ? String(data.uid) : undefined,
          name: String(data.name ?? ''),
          timestamp: Date.now()
        })
      }
    } catch {
      /* ignore transient errors */
    }
  }

  private startServerInfoPolling(): void {
    if (this.isNativeEventsManaged || this.serverInfoTimer) return
    const poll = () => {
      void this.refreshServerInfo()
    }
    poll()
    this.serverInfoTimer = setInterval(poll, this.serverInfoPollIntervalMs)
  }

  private stopServerInfoPolling(): void {
    if (this.serverInfoTimer) {
      clearInterval(this.serverInfoTimer)
      this.serverInfoTimer = null
    }
  }

  private clearEventsTimers(): void {
    if (this.eventsReconnectTimer) {
      clearTimeout(this.eventsReconnectTimer)
      this.eventsReconnectTimer = null
    }
    this.stopServerInfoPolling()
  }

  private handleEventsPayload(rawText: string): void {
    const frames = splitStickyJsonFrames(rawText)
    const now = Date.now()

    for (const frame of frames) {
      let msg: any
      try {
        msg = JSON.parse(frame)
      } catch {
        continue
      }
      if (!msg || typeof msg !== 'object') continue

      if (msg.type === 'qso' && msg.subType === 'callsign') {
        const d = msg.data ?? {}
        this.emitRealtime({
          kind: 'speaking',
          sourceId: this.sourceId,
          callsign: String(d.callsign ?? ''),
          isSpeaking: Boolean(d.isSpeaking ?? d.callsign),
          grid: typeof d.grid === 'string' ? d.grid : undefined,
          relayName: typeof d.relayName === 'string' ? d.relayName : undefined,
          timestamp: now,
          raw: d
        })
      } else if (msg.type === 'qso' && msg.subType === 'history') {
        const items = Array.isArray(msg.data)
          ? msg.data
          : Array.isArray(msg.data?.list)
            ? msg.data.list
            : []
        this.emitRealtime({
          kind: 'history',
          sourceId: this.sourceId,
          items,
          timestamp: now
        })
      } else if (msg.type === 'qso' && msg.subType === 'progress') {
        const d = msg.data ?? {}
        this.emitRealtime({
          kind: 'backupProgress',
          sourceId: this.sourceId,
          stage: String(d.stage ?? ''),
          percent: Number(d.percent ?? 0),
          error: Boolean(d.error),
          timestamp: now
        })
      } else if (msg.type === 'station' && msg.subType === 'import') {
        this.emitRealtime({
          kind: 'stationImport',
          sourceId: this.sourceId,
          code: typeof msg.code === 'number' ? msg.code : undefined,
          data: msg.data,
          timestamp: now,
          raw: msg
        })
      } else if (msg.type === 'message' && msg.subType === 'summary') {
        const d = msg.data ?? {}
        const rawUnread = d.unreadCount ?? d.unread
        const unreadNum = rawUnread !== undefined ? Number(rawUnread) : undefined
        const rawTs =
          typeof d.timestamp === 'number' && Number.isFinite(d.timestamp) && d.timestamp > 0
            ? d.timestamp < 1e12
              ? d.timestamp * 1000
              : d.timestamp
            : now
        this.emitRealtime({
          kind: 'messageSummary',
          sourceId: this.sourceId,
          messageId: d.messageId ?? d.id,
          from:
            typeof d.from === 'string'
              ? d.from
              : typeof d.callsign === 'string'
                ? d.callsign
                : undefined,
          isRead: d.isRead === undefined ? undefined : d.isRead === true || d.isRead === 1,
          unreadCount:
            unreadNum !== undefined && Number.isFinite(unreadNum) ? unreadNum : undefined,
          timestamp: rawTs,
          raw: d
        })
      }
    }
  }
}
