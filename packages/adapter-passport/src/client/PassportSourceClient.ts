import {
  type ConnectionSnapshot,
  type ConnectionStatus,
  type EngineHostHooks,
  type ISourceClient,
  type SourceCapabilities,
  type SourceConfig,
  type SourceRealtimeEvent,
  type SyncPullContext,
  type SyncPullResult
} from '@fmologs/qso-core'
import { PassportStationControl } from '../capabilities/stationControl'
import {
  buildPassportEndpoints,
  extractRollProfilePatch,
  normalizePassportCallsign,
  normalizePassportHost,
  normalizePassportStampRecord
} from '../normalizer'
import type {
  PassportAllStampsResult,
  PassportEndpoints,
  PassportInfoResponse,
  PassportQsoEvent,
  PassportRollEvent,
  PassportRollProfile,
  PassportSourceConfigData
} from '../types'
import {
  PassportHttpClient,
  type PassportGetAllStampsOptions,
  type PassportHttpClientOptions
} from './PassportHttpClient'

export interface PassportClientOptions extends PassportHttpClientOptions {
  /** 活跃期语音事件流最小轮询间隔（毫秒），默认 1000ms；设 <=0 可禁用 */
  rollPollIntervalMs?: number
  /** 空闲退避最大轮询间隔（毫秒），默认 5000ms */
  rollPollMaxIntervalMs?: number
  /** 连续无新事件多少次后开始退避，默认 5 次 */
  rollIdleGracePolls?: number
  /** 异常/断线时的最大退避间隔（毫秒），默认 10000ms */
  rollErrorMaxIntervalMs?: number
  /** 页面处于后台时的轮询间隔（毫秒），默认 8000ms */
  rollHiddenIntervalMs?: number
  /** 中继与本机信息轮询间隔（毫秒），默认 300000ms（5 分钟）；设 <=0 可禁用 */
  infoPollIntervalMs?: number
  /** 是否在 connect() 时自动开启轮询，默认 true */
  autoPoll?: boolean
}

export const PASSPORT_CAPABILITIES: SourceCapabilities = {
  /** Passport 仅提供按呼号去重的章册汇总（/api/stamps），并非逐条通联 QSO 日志 */
  qsoSync: false,
  realtimeEvents: true,
  stationControl: true,
  messaging: false,
  audioStream: false,
  deviceConfig: false,
  manualEntry: false
}

const DEFAULT_ROLL_POLL_INTERVAL_MS = 1000
const DEFAULT_ROLL_POLL_MAX_INTERVAL_MS = 5000
const DEFAULT_ROLL_IDLE_GRACE_POLLS = 5
const DEFAULT_ROLL_ERROR_MAX_INTERVAL_MS = 10000
const DEFAULT_ROLL_HIDDEN_INTERVAL_MS = 8000
const DEFAULT_INFO_POLL_INTERVAL_MS = 5 * 60 * 1000
const MAX_CLOCK_OFFSET_SAMPLES = 8

interface MinimalDocumentLike {
  hidden?: boolean
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

function getGlobalDocument(): MinimalDocumentLike | undefined {
  return (globalThis as { document?: MinimalDocumentLike }).document
}

export class PassportSourceClient implements ISourceClient {
  readonly sourceId: string
  readonly type = 'passport' as const
  readonly capabilities: SourceCapabilities = { ...PASSPORT_CAPABILITIES }
  readonly endpointKey: string
  readonly endpoints: PassportEndpoints
  readonly http: PassportHttpClient
  readonly stationControl: PassportStationControl

  private readonly rollPollIntervalMs: number
  private readonly rollPollMaxIntervalMs: number
  private readonly rollIdleGracePolls: number
  private readonly rollErrorMaxIntervalMs: number
  private readonly rollHiddenIntervalMs: number
  private readonly infoPollIntervalMs: number
  private readonly autoPoll: boolean
  private readonly configData: PassportSourceConfigData

  private state: ConnectionSnapshot
  private readonly stateListeners = new Set<(state: ConnectionSnapshot) => void>()
  private readonly realtimeListeners = new Set<(event: SourceRealtimeEvent) => void>()

  private latestInfo: PassportInfoResponse | null = null
  private since: number | null = null
  private lastDevNow: number | null = null
  private qsoSince: number | null = null
  private qsoLastDevNow: number | null = null
  private qsoSupported = true
  private clockOffsets: number[] = []
  private clockOffsetMs: number | null = null
  private readonly profiles = new Map<string, PassportRollProfile>()

  private rollTimer: ReturnType<typeof setTimeout> | null = null
  private infoTimer: ReturnType<typeof setInterval> | null = null
  private rollPollingActive = false
  private rollPollingInFlight = false
  private consecutiveEmptyPolls = 0
  private consecutiveErrorPolls = 0
  private currentRollIntervalMs: number
  private visibilityCleanup: (() => void) | null = null
  private connectGen = 0
  private connectionRequested = false
  private disposed = false

  constructor(source: SourceConfig, hooks: EngineHostHooks, options: PassportClientOptions = {}) {
    this.sourceId = source.id
    this.configData = (source.config || {}) as unknown as PassportSourceConfigData
    const host = normalizePassportHost(String(this.configData.host || ''))
    const protocol = this.configData.protocol || 'http'
    this.endpoints = buildPassportEndpoints(host, protocol)
    this.endpointKey = `${protocol}://${host}`

    this.rollPollIntervalMs = options.rollPollIntervalMs ?? DEFAULT_ROLL_POLL_INTERVAL_MS
    this.rollPollMaxIntervalMs = Math.max(
      this.rollPollIntervalMs,
      options.rollPollMaxIntervalMs ?? DEFAULT_ROLL_POLL_MAX_INTERVAL_MS
    )
    this.rollIdleGracePolls = Math.max(
      0,
      options.rollIdleGracePolls ?? DEFAULT_ROLL_IDLE_GRACE_POLLS
    )
    this.rollErrorMaxIntervalMs = Math.max(
      this.rollPollMaxIntervalMs,
      options.rollErrorMaxIntervalMs ?? DEFAULT_ROLL_ERROR_MAX_INTERVAL_MS
    )
    this.rollHiddenIntervalMs = Math.max(
      this.rollPollIntervalMs,
      options.rollHiddenIntervalMs ?? DEFAULT_ROLL_HIDDEN_INTERVAL_MS
    )
    this.currentRollIntervalMs = this.rollPollIntervalMs
    this.infoPollIntervalMs = options.infoPollIntervalMs ?? DEFAULT_INFO_POLL_INTERVAL_MS
    this.autoPoll = options.autoPoll ?? true

    this.http = new PassportHttpClient(this.endpoints, hooks.httpFetch, {
      requestTimeoutMs: options.requestTimeoutMs,
      emptyPageMaxRetries: options.emptyPageMaxRetries,
      emptyPageRetryDelayMs: options.emptyPageRetryDelayMs
    })

    this.stationControl = new PassportStationControl(this.http, (info) => {
      if (!this.disposed) {
        this.applyInfo(info)
      }
    })

    this.state = {
      sourceId: this.sourceId,
      type: this.type,
      status: 'idle',
      updatedAt: Date.now()
    }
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

  onRealtimeEvent(listener: (event: SourceRealtimeEvent) => void): () => void {
    this.realtimeListeners.add(listener)
    return () => {
      this.realtimeListeners.delete(listener)
    }
  }

  getLatestInfo(): PassportInfoResponse | null {
    return this.latestInfo ? { ...this.latestInfo, relays: [...this.latestInfo.relays] } : null
  }

  getRollProfile(callsign: string): PassportRollProfile | null {
    const key = String(callsign || '')
      .trim()
      .toUpperCase()
    const found = this.profiles.get(key)
    return found ? { ...found } : null
  }

  getAllRollProfiles(): PassportRollProfile[] {
    return Array.from(this.profiles.values(), (p) => ({ ...p }))
  }

  getCurrentRollIntervalMs(): number {
    return this.currentRollIntervalMs
  }

  private computeNextRollIntervalMs(): number {
    const base = this.rollPollIntervalMs
    if (base <= 0) return 0

    let next: number
    if (this.consecutiveErrorPolls > 0) {
      const exp = Math.min(4, this.consecutiveErrorPolls)
      next = Math.min(this.rollErrorMaxIntervalMs, base * 2 ** exp)
    } else if (this.consecutiveEmptyPolls <= this.rollIdleGracePolls) {
      next = base
    } else {
      // 超过宽限次数后平滑阶梯退避：base -> 2*base -> 3*base -> maxInterval
      const steps = this.consecutiveEmptyPolls - this.rollIdleGracePolls
      next = Math.min(this.rollPollMaxIntervalMs, base * (1 + steps))
    }

    const doc = getGlobalDocument()
    if (doc?.hidden) {
      next = Math.max(next, this.rollHiddenIntervalMs)
    }
    return next
  }

  private setState(status: ConnectionStatus, lastError?: string): void {
    if (this.disposed) return
    this.state = {
      sourceId: this.sourceId,
      type: this.type,
      status,
      lastError,
      updatedAt: Date.now()
    }
    const snapshot = this.getState()
    for (const listener of this.stateListeners) {
      listener(snapshot)
    }
  }

  private emitRealtime(event: SourceRealtimeEvent): void {
    if (this.disposed) return
    for (const listener of this.realtimeListeners) {
      listener(event)
    }
  }

  private applyInfo(info: PassportInfoResponse): void {
    const prevRelay = this.latestInfo?.relay
    this.latestInfo = info
    if (info.relay && info.relay !== prevRelay) {
      const idx = info.relays.findIndex((r) => r.n === info.relay)
      this.emitRealtime({
        kind: 'station',
        sourceId: this.sourceId,
        uid: idx >= 0 ? String(idx) : undefined,
        name: info.relay,
        timestamp: Date.now()
      })
    }
  }

  private noteClockOffset(devNow: number, t0: number, t1: number): void {
    const off = Date.now() - (t1 - t0) / 2 - devNow
    this.clockOffsets.push(off)
    if (this.clockOffsets.length > MAX_CLOCK_OFFSET_SAMPLES) {
      this.clockOffsets.shift()
    }
    const sorted = [...this.clockOffsets].sort((a, b) => a - b)
    this.clockOffsetMs = sorted[Math.floor(sorted.length / 2)] ?? off
  }

  private handleRollEvent(evt: PassportRollEvent, wallMs: number): void {
    const callsign = String(evt.c || '')
      .trim()
      .toUpperCase()
    if (!callsign) return

    const existing = this.profiles.get(callsign) || { callsign }
    const patch = extractRollProfilePatch(evt)
    const updated: PassportRollProfile = {
      callsign,
      freqMhz: patch.freqMhz ?? existing.freqMhz,
      freqHz: patch.freqHz !== undefined ? patch.freqHz : existing.freqHz,
      device: patch.device ?? existing.device,
      qth: patch.qth ?? existing.qth,
      grid: patch.grid ?? existing.grid
    }
    this.profiles.set(callsign, updated)

    this.emitRealtime({
      kind: 'speaking',
      sourceId: this.sourceId,
      callsign,
      isSpeaking: true,
      grid: updated.grid,
      relayName: this.latestInfo?.relay || undefined,
      timestamp: Math.round(wallMs),
      raw: {
        event: evt,
        profile: updated
      }
    })
  }

  private handleQsoEvent(evt: PassportQsoEvent, wallMs: number): void {
    const callsign = normalizePassportCallsign(String(evt.c || ''))
    if (!callsign) return

    const stampId = typeof evt.st === 'string' ? evt.st.trim().toUpperCase() : ''
    const blessing = typeof evt.b === 'string' ? evt.b.trim() : ''

    this.emitRealtime({
      kind: 'stamp',
      sourceId: this.sourceId,
      callsign,
      stampId: stampId || undefined,
      blessing: blessing || undefined,
      timestamp: Math.round(wallMs),
      raw: evt
    })
  }

  async pollQsoOnce(expectedGen = this.connectGen): Promise<PassportQsoEvent[]> {
    if (this.disposed || !this.qsoSupported || expectedGen !== this.connectGen) return []
    try {
      const querySince = this.qsoSince ?? 0
      const res = await this.http.getQso(querySince)
      if (this.disposed || expectedGen !== this.connectGen) return []

      if (Number.isFinite(res.now)) {
        if (
          (this.qsoSince !== null && res.seq < this.qsoSince) ||
          (this.qsoLastDevNow !== null && res.now < this.qsoLastDevNow - 500)
        ) {
          this.qsoLastDevNow = res.now
          this.qsoSince = res.seq
        } else {
          this.qsoLastDevNow = res.now
        }
      }

      const processed: PassportQsoEvent[] = []
      for (const evt of res.evt) {
        if (this.qsoSince !== null && evt.s <= this.qsoSince) continue
        const wallMs =
          this.clockOffsetMs !== null && Number.isFinite(evt.t)
            ? this.clockOffsetMs + evt.t
            : Date.now()
        this.handleQsoEvent(evt, wallMs)
        processed.push(evt)
        if (this.qsoSince === null || evt.s > this.qsoSince) {
          this.qsoSince = evt.s
        }
      }

      if (this.qsoSince === null || res.seq > this.qsoSince) {
        this.qsoSince = res.seq
      }
      return processed
    } catch (err) {
      if (this.disposed || expectedGen !== this.connectGen) return []
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('HTTP 404')) {
        this.qsoSupported = false
      }
      return []
    }
  }

  private async bootstrapRollAndQso(gen: number): Promise<boolean> {
    const isStale = () => this.disposed || !this.connectionRequested || gen !== this.connectGen
    if (isStale()) return false

    const info = await this.http.getInfo()
    if (isStale()) return false
    this.applyInfo(info)

    const t0 = Date.now()
    const baseline = await this.http.baselineRoll()
    if (isStale()) return false
    const t1 = Date.now()

    this.since = baseline.seq
    this.lastDevNow = baseline.now
    this.qsoSince = null
    this.qsoLastDevNow = null
    this.qsoSupported = true
    this.clockOffsets = []
    this.clockOffsetMs = null
    if (Number.isFinite(baseline.now)) {
      this.noteClockOffset(baseline.now, t0, t1)
    }

    // 对齐盖章事件基线，避免每次连接/重连重放历史环形缓冲；老固件返回 404 时静默降级
    try {
      const qsoBaseline = await this.http.baselineQso()
      if (isStale()) return false
      this.qsoSince = qsoBaseline.seq
      this.qsoLastDevNow = Number.isFinite(qsoBaseline.now) ? qsoBaseline.now : null
    } catch (err) {
      if (isStale()) return false
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('HTTP 404')) {
        this.qsoSupported = false
      }
    }
    if (isStale()) return false
    return true
  }

  async connect(): Promise<void> {
    if (this.disposed) {
      throw new Error('PassportSourceClient has been disposed')
    }
    const gen = ++this.connectGen
    this.connectionRequested = true
    this.stopTimers()
    this.setState('connecting')
    try {
      const ok = await this.bootstrapRollAndQso(gen)
      if (!ok || this.disposed || !this.connectionRequested || gen !== this.connectGen) {
        return
      }

      this.consecutiveErrorPolls = 0
      this.consecutiveEmptyPolls = 0
      this.currentRollIntervalMs = this.rollPollIntervalMs
      this.setState('connected')
      if (this.autoPoll) {
        this.startTimers()
      }
    } catch (err) {
      if (this.disposed || !this.connectionRequested || gen !== this.connectGen) {
        throw err
      }
      const message = err instanceof Error ? err.message : String(err)
      this.consecutiveErrorPolls = Math.max(1, this.consecutiveErrorPolls + 1)
      this.currentRollIntervalMs = this.computeNextRollIntervalMs()
      this.setState('error', message)
      // 首次离线启动失败后继续按错误退避重连，避免永久卡死在 error 状态
      if (this.autoPoll && this.rollPollIntervalMs > 0) {
        this.rollPollingActive = true
        this.bindVisibilityListener()
        this.scheduleNextRollPoll()
      }
      throw err
    }
  }

  async pollRollOnce(): Promise<PassportRollEvent[]> {
    const gen = this.connectGen
    if (this.disposed || this.rollPollingInFlight) return []
    this.rollPollingInFlight = true
    try {
      if (this.connectionRequested && this.since === null) {
        const ok = await this.bootstrapRollAndQso(gen)
        if (!ok || this.disposed || gen !== this.connectGen) return []
        this.consecutiveErrorPolls = 0
        this.consecutiveEmptyPolls = 0
        this.currentRollIntervalMs = this.computeNextRollIntervalMs()
        if (this.state.status !== 'connected') {
          this.setState('connected')
        }
        if (this.autoPoll) {
          this.ensureInfoTimer()
        }
        return []
      }

      const querySince = this.since ?? 0
      const t0 = Date.now()
      const res = await this.http.getRoll(querySince)
      if (this.disposed || gen !== this.connectGen) return []
      const t1 = Date.now()

      if (this.state.status !== 'connected') {
        this.setState('connected')
      }

      if (Number.isFinite(res.now)) {
        // 设备重启检测：seq 倒退或 uptime 明显变小
        if (
          (this.since !== null && res.seq < this.since) ||
          (this.lastDevNow !== null && res.now < this.lastDevNow - 500)
        ) {
          this.clockOffsets = []
          this.clockOffsetMs = null
          this.lastDevNow = res.now
          this.since = res.seq
        } else {
          this.lastDevNow = res.now
        }
        this.noteClockOffset(res.now, t0, t1)
      }

      const processed: PassportRollEvent[] = []
      for (const evt of res.evt) {
        if (this.since !== null && evt.s <= this.since) continue
        const wallMs =
          this.clockOffsetMs !== null && Number.isFinite(evt.t)
            ? this.clockOffsetMs + evt.t
            : Date.now()
        this.handleRollEvent(evt, wallMs)
        processed.push(evt)
        if (this.since === null || evt.s > this.since) {
          this.since = evt.s
        }
      }

      if (this.since === null || res.seq > this.since) {
        this.since = res.seq
      }

      this.consecutiveErrorPolls = 0
      const qsoProcessed =
        this.qsoSupported && !this.disposed && gen === this.connectGen
          ? await this.pollQsoOnce(gen)
          : []
      if (this.disposed || gen !== this.connectGen) return []

      if (processed.length > 0 || qsoProcessed.length > 0) {
        this.consecutiveEmptyPolls = 0
      } else {
        this.consecutiveEmptyPolls++
      }

      this.currentRollIntervalMs = this.computeNextRollIntervalMs()
      return processed
    } catch (err) {
      if (this.disposed || gen !== this.connectGen) return []
      const message = err instanceof Error ? err.message : String(err)
      this.consecutiveErrorPolls++
      this.currentRollIntervalMs = this.computeNextRollIntervalMs()
      this.setState('reconnecting', message)
      return []
    } finally {
      this.rollPollingInFlight = false
    }
  }

  async probeHealth(): Promise<void> {
    if (this.disposed) return
    if (this.connectionRequested && this.since === null) {
      await this.connect()
      return
    }
    const gen = this.connectGen
    const info = await this.http.getInfo()
    if (this.disposed || gen !== this.connectGen) return
    this.applyInfo(info)
    if (this.state.status !== 'connected') {
      this.setState('connected')
    }
    if (
      this.connectionRequested &&
      this.autoPoll &&
      !this.rollPollingActive &&
      this.rollPollIntervalMs > 0
    ) {
      this.startTimers()
    }
  }

  async refreshServerInfo(): Promise<void> {
    if (this.disposed) return
    const gen = this.connectGen
    const info = await this.http.getInfo()
    if (this.disposed || gen !== this.connectGen) return
    this.applyInfo(info)
  }

  async getAllStamps(options: PassportGetAllStampsOptions = {}): Promise<PassportAllStampsResult> {
    return this.http.getAllStamps(options)
  }

  async pullQsoLogs(ctx: SyncPullContext): Promise<SyncPullResult> {
    let info = this.latestInfo
    if (!info) {
      info = await this.http.getInfo()
      this.applyInfo(info)
    }

    const fromCall = info.call || String(this.configData.userInfo?.callsign || '')
    const fromGrid = info.grid || String(this.configData.userInfo?.grid || '')

    const { items } = await this.http.getAllStamps({
      onProgress: (current, total) => {
        ctx.onProgress?.(current, total)
      }
    })

    const records = items.map((stamp) =>
      normalizePassportStampRecord(stamp, {
        call: fromCall,
        grid: fromGrid
      })
    )

    return {
      records,
      dedupPolicy: 'daily-per-device',
      sourceUid: fromCall || undefined,
      nextCursor: {
        stampTotal: items.length,
        syncedAt: Math.floor(Date.now() / 1000)
      }
    }
  }

  private scheduleNextRollPoll(delayMs?: number): void {
    if (!this.rollPollingActive || this.disposed || this.rollPollIntervalMs <= 0) return
    if (this.rollTimer) {
      clearTimeout(this.rollTimer)
      this.rollTimer = null
    }
    const waitMs = delayMs ?? this.computeNextRollIntervalMs()
    this.currentRollIntervalMs = waitMs
    this.rollTimer = setTimeout(() => {
      this.rollTimer = null
      if (!this.rollPollingActive || this.disposed) return
      void this.pollRollOnce().finally(() => {
        if (this.rollPollingActive && !this.disposed) {
          this.scheduleNextRollPoll()
        }
      })
    }, waitMs)
  }

  private bindVisibilityListener(): void {
    if (this.visibilityCleanup) return
    const doc = getGlobalDocument()
    if (!doc?.addEventListener || !doc.removeEventListener) return
    const onVisibilityChange = () => {
      if (!this.rollPollingActive || this.disposed) return
      if (!doc.hidden) {
        // 回到前台立即补拉一次并恢复灵敏间隔
        this.consecutiveEmptyPolls = 0
        this.scheduleNextRollPoll(0)
      } else {
        this.scheduleNextRollPoll()
      }
    }
    doc.addEventListener('visibilitychange', onVisibilityChange)
    this.visibilityCleanup = () => {
      doc.removeEventListener?.('visibilitychange', onVisibilityChange)
    }
  }

  private unbindVisibilityListener(): void {
    if (this.visibilityCleanup) {
      this.visibilityCleanup()
      this.visibilityCleanup = null
    }
  }

  private ensureInfoTimer(): void {
    if (this.infoPollIntervalMs > 0 && !this.infoTimer && !this.disposed) {
      this.infoTimer = setInterval(() => {
        if (!this.disposed && this.state.status === 'connected' && !getGlobalDocument()?.hidden) {
          void this.refreshServerInfo().catch(() => {
            /* ignore periodic info refresh errors; roll poll handles state */
          })
        }
      }, this.infoPollIntervalMs)
    }
  }

  private startTimers(): void {
    this.consecutiveEmptyPolls = 0
    this.consecutiveErrorPolls = 0
    this.currentRollIntervalMs = this.rollPollIntervalMs
    if (this.rollPollIntervalMs > 0) {
      this.rollPollingActive = true
      this.bindVisibilityListener()
      this.scheduleNextRollPoll(this.rollPollIntervalMs)
    }
    this.ensureInfoTimer()
  }

  private stopTimers(): void {
    this.rollPollingActive = false
    this.unbindVisibilityListener()
    if (this.rollTimer) {
      clearTimeout(this.rollTimer)
      this.rollTimer = null
    }
    if (this.infoTimer) {
      clearInterval(this.infoTimer)
      this.infoTimer = null
    }
  }

  async disconnect(): Promise<void> {
    this.connectGen++
    this.connectionRequested = false
    this.stopTimers()
    if (!this.disposed && this.state.status !== 'disconnected') {
      this.setState('disconnected')
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.connectGen++
    this.connectionRequested = false
    this.stopTimers()
    this.stateListeners.clear()
    this.realtimeListeners.clear()
  }
}
