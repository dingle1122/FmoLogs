import type { RealtimeSpeakingEvent } from './eventBus'

export interface SpeakingHistoryItem {
  sourceId: string
  callsign: string
  grid?: string
  relayName?: string
  startedAt: number
  lastSeenAt: number
}

const DEFAULT_WINDOW_MS = 60 * 60 * 1000 // 1 小时

/**
 * 纯 TS 1 小时发言窗口状态追踪器（零 Vue/DOM 依赖，按 sourceId 隔离）。
 */
export class SpeakingWindowTracker {
  private readonly currentBySource = new Map<string, SpeakingHistoryItem | null>()
  private readonly historyBySource = new Map<string, SpeakingHistoryItem[]>()

  constructor(
    private readonly windowMs: number = DEFAULT_WINDOW_MS,
    private readonly currentTtlMs: number = windowMs
  ) {}

  record(event: RealtimeSpeakingEvent): void {
    const callsign = event.callsign.trim().toUpperCase()
    const now = event.timestamp

    if (!event.isSpeaking || !callsign) {
      this.currentBySource.set(event.sourceId, null)
      this.prune(event.sourceId, now)
      return
    }

    const active: SpeakingHistoryItem = {
      sourceId: event.sourceId,
      callsign,
      grid: event.grid,
      relayName: event.relayName,
      startedAt: now,
      lastSeenAt: now
    }
    this.currentBySource.set(event.sourceId, active)

    const list = this.historyBySource.get(event.sourceId) ?? []
    const existingIdx = list.findIndex((item) => item.callsign === callsign)
    if (existingIdx >= 0) {
      const prev = list[existingIdx]!
      list.splice(existingIdx, 1)
      list.unshift({
        ...prev,
        grid: event.grid || prev.grid,
        relayName: event.relayName || prev.relayName,
        lastSeenAt: now
      })
    } else {
      list.unshift(active)
    }

    this.historyBySource.set(event.sourceId, list)
    this.prune(event.sourceId, now)
  }

  getCurrent(sourceId: string, nowMs = Date.now()): SpeakingHistoryItem | null {
    const active = this.currentBySource.get(sourceId) ?? null
    if (!active) return null
    if (nowMs - active.lastSeenAt > this.currentTtlMs) {
      this.currentBySource.set(sourceId, null)
      return null
    }
    return active
  }

  getHistory(sourceId: string, nowMs = Date.now()): SpeakingHistoryItem[] {
    this.prune(sourceId, nowMs)
    return [...(this.historyBySource.get(sourceId) ?? [])]
  }

  hydrate(sourceId: string, items: SpeakingHistoryItem[], nowMs = Date.now()): void {
    const cutoff = nowMs - this.windowMs
    const valid = items
      .filter((item) => item && item.callsign && item.lastSeenAt >= cutoff)
      .map((item) => ({
        ...item,
        sourceId,
        callsign: item.callsign.trim().toUpperCase()
      }))
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    this.historyBySource.set(sourceId, valid)
  }

  clearSource(sourceId: string): void {
    this.currentBySource.delete(sourceId)
    this.historyBySource.delete(sourceId)
  }

  private prune(sourceId: string, nowMs: number): void {
    const list = this.historyBySource.get(sourceId)
    if (!list) return
    const cutoff = nowMs - this.windowMs
    const filtered = list.filter((item) => item.lastSeenAt >= cutoff)
    this.historyBySource.set(sourceId, filtered)
  }
}
