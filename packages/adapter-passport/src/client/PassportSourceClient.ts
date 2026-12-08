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
import { PassportMuteControl } from '../capabilities/muteControl'
import { PassportStationControl } from '../capabilities/stationControl'
import {
  buildPassportEndpoints,
  extractRollProfilePatch,
  normalizePassportHost,
  normalizePassportStampRecord
} from '../normalizer'
import type {
  PassportEndpoints,
  PassportInfoResponse,
  PassportRollEvent,
  PassportRollProfile,
  PassportSourceConfigData,
  PassportStampItem
} from '../types'
import {
  PassportHttpClient,
  type PassportGetAllStampsOptions,
  type PassportHttpClientOptions
} from './PassportHttpClient'

export interface PassportClientOptions extends PassportHttpClientOptions {
  /** 语音事件流轮询间隔（毫秒），默认 1000ms */
  rollPollIntervalMs?: number
  /** 中继与本机信息轮询间隔（毫秒），默认 15000ms；设 <=0 可禁用 */
  infoPollIntervalMs?: number
  /** 是否在 connect() 时自动开启轮询，默认 true */
  autoPoll?: boolean
}

export const PASSPORT_CAPABILITIES: SourceCapabilities = {
  qsoSync: true,
  realtimeEvents: true,
  stationControl: true,
  messaging: false,
  audioStream: false,
  deviceConfig: false,
  manualEntry: false
}

const DEFAULT_ROLL_POLL_INTERVAL_MS = 1000
const DEFAULT_INFO_POLL_INTERVAL_MS = 15000
const MAX_CLOCK_OFFSET_SAMPLES = 8

export class PassportSourceClient implements ISourceClient {
  readonly sourceId: string
  readonly type = 'passport' as const
  readonly capabilities: SourceCapabilities = { ...PASSPORT_CAPABILITIES }
  readonly endpointKey: string
  readonly endpoints: PassportEndpoints
  readonly http: PassportHttpClient
  readonly stationControl: PassportStationControl
  readonly muteControl: PassportMuteControl

  private readonly rollPollIntervalMs: number
  private readonly infoPollIntervalMs: number
  private readonly autoPoll: boolean
  private readonly configData: PassportSourceConfigData

  private state: ConnectionSnapshot
  private readonly stateListeners = new Set<(state: ConnectionSnapshot) => void>()
  private readonly realtimeListeners = new Set<(event: SourceRealtimeEvent) => void>()

  private latestInfo: PassportInfoResponse | null = null
  private since: number | null = null
  private lastDevNow: number | null = null
  private clockOffsets: number[] = []
  private clockOffsetMs: number | null = null
  private readonly profiles = new Map<string, PassportRollProfile>()

  private rollTimer: ReturnType<typeof setInterval> | null = null
  private infoTimer: ReturnType<typeof setInterval> | null = null
  private rollPollingInFlight = false
  private disposed = false

  constructor(source: SourceConfig, hooks: EngineHostHooks, options: PassportClientOptions = {}) {
    this.sourceId = source.id
    this.configData = (source.config || {}) as unknown as PassportSourceConfigData
    const host = normalizePassportHost(String(this.configData.host || ''))
    const protocol = this.configData.protocol || 'http'
    this.endpoints = buildPassportEndpoints(host, protocol)
    this.endpointKey = `${protocol}://${host}`

    this.rollPollIntervalMs = options.rollPollIntervalMs ?? DEFAULT_ROLL_POLL_INTERVAL_MS
    this.infoPollIntervalMs = options.infoPollIntervalMs ?? DEFAULT_INFO_POLL_INTERVAL_MS
    this.autoPoll = options.autoPoll ?? true

    this.http = new PassportHttpClient(this.endpoints, hooks.httpFetch, {
      requestTimeoutMs: options.requestTimeoutMs,
      emptyPageMaxRetries: options.emptyPageMaxRetries,
      emptyPageRetryDelayMs: options.emptyPageRetryDelayMs
    })

    this.stationControl = new PassportStationControl(this.http, (info) => {
      this.applyInfo(info)
    })
    this.muteControl = new PassportMuteControl(this.http)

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

  private setState(status: ConnectionStatus, lastError?: string): void {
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
      qth: patch.qth ?? existing.qth
    }
    this.profiles.set(callsign, updated)

    this.emitRealtime({
      kind: 'speaking',
      sourceId: this.sourceId,
      callsign,
      isSpeaking: true,
      relayName: this.latestInfo?.relay || undefined,
      timestamp: Math.round(wallMs),
      raw: {
        event: evt,
        profile: updated
      }
    })
  }

  async connect(): Promise<void> {
    if (this.disposed) {
      throw new Error('PassportSourceClient has been disposed')
    }
    this.stopTimers()
    this.setState('connecting')
    try {
      const info = await this.http.getInfo()
      this.applyInfo(info)

      const t0 = Date.now()
      const baseline = await this.http.baselineRoll()
      const t1 = Date.now()
      this.since = baseline.seq
      this.lastDevNow = baseline.now
      this.clockOffsets = []
      if (Number.isFinite(baseline.now)) {
        this.noteClockOffset(baseline.now, t0, t1)
      }

      this.setState('connected')
      if (this.autoPoll) {
        this.startTimers()
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setState('error', message)
      throw err
    }
  }

  async pollRollOnce(): Promise<PassportRollEvent[]> {
    if (this.disposed || this.rollPollingInFlight) return []
    this.rollPollingInFlight = true
    try {
      const querySince = this.since ?? 0
      const t0 = Date.now()
      const res = await this.http.getRoll(querySince)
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
        const wallMs = (this.clockOffsetMs ?? Date.now()) + evt.t
        this.handleRollEvent(evt, wallMs)
        processed.push(evt)
        if (this.since === null || evt.s > this.since) {
          this.since = evt.s
        }
      }

      if (this.since === null || res.seq > this.since) {
        this.since = res.seq
      }
      return processed
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!this.disposed) {
        this.setState('reconnecting', message)
      }
      return []
    } finally {
      this.rollPollingInFlight = false
    }
  }

  async probeHealth(): Promise<void> {
    const info = await this.http.getInfo()
    this.applyInfo(info)
    if (this.state.status !== 'connected') {
      this.setState('connected')
    }
  }

  async refreshServerInfo(): Promise<void> {
    const info = await this.http.getInfo()
    this.applyInfo(info)
  }

  async getAllStamps(
    options: PassportGetAllStampsOptions = {}
  ): Promise<{ total: number; items: PassportStampItem[] }> {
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

  private startTimers(): void {
    if (this.rollPollIntervalMs > 0 && !this.rollTimer) {
      this.rollTimer = setInterval(() => {
        void this.pollRollOnce()
      }, this.rollPollIntervalMs)
    }
    if (this.infoPollIntervalMs > 0 && !this.infoTimer) {
      this.infoTimer = setInterval(() => {
        if (this.state.status === 'connected') {
          void this.refreshServerInfo().catch(() => {
            /* ignore periodic info refresh errors; roll poll handles state */
          })
        }
      }, this.infoPollIntervalMs)
    }
  }

  private stopTimers(): void {
    if (this.rollTimer) {
      clearInterval(this.rollTimer)
      this.rollTimer = null
    }
    if (this.infoTimer) {
      clearInterval(this.infoTimer)
      this.infoTimer = null
    }
  }

  async disconnect(): Promise<void> {
    this.stopTimers()
    if (this.state.status !== 'disconnected') {
      this.setState('disconnected')
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    await this.disconnect()
    this.stateListeners.clear()
    this.realtimeListeners.clear()
  }
}
