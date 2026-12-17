import type { ConnectionSnapshot, StandardQsoRecord } from '../domain/qso/types'

export interface QsoChangedEvent {
  revision: number
  kind: 'single' | 'batch' | 'delete' | 'migrate'
  affectedCallsigns: string[]
  record?: StandardQsoRecord
}

export interface SyncProgressEvent {
  sourceId: string
  stage: 'connecting' | 'fetching' | 'ingesting' | 'done' | 'error'
  current: number
  total: number
  message?: string
}

export interface SyncFinishedEvent {
  sourceId: string
  inserted: number
  updated: number
  upgraded: number
  quarantined: number
  ambiguous: number
  error?: string
}

export interface RealtimeSpeakingEvent {
  sourceId: string
  callsign: string
  isSpeaking: boolean
  grid?: string
  relayName?: string
  timestamp: number
  raw?: unknown
}

export interface RealtimeStationEvent {
  sourceId: string
  uid?: string
  name: string
  timestamp: number
}

export interface RealtimeMessageSummaryEvent {
  sourceId: string
  messageId?: string | number
  from?: string
  isRead?: boolean
  unreadCount?: number
  timestamp: number
  raw?: unknown
}

export interface RealtimeHistoryEvent {
  sourceId: string
  items: Array<{ callsign: string; utcTime: number }>
  timestamp: number
  isSnapshot?: boolean
  records?: Array<{
    callsign: string
    grid?: string
    startTime: number
    endTime: number | null
  }>
}

export interface RealtimeStationImportEvent {
  sourceId: string
  code?: number
  data?: unknown
  timestamp: number
  raw?: unknown
}

export interface RealtimeStampEvent {
  sourceId: string
  callsign: string
  stampId?: string
  blessing?: string
  timestamp: number
  raw?: unknown
}

export interface CoreEventMap {
  'qso:changed': QsoChangedEvent
  'connection:state': ConnectionSnapshot
  'sync:progress': SyncProgressEvent
  'sync:finished': SyncFinishedEvent
  'realtime:speaking': RealtimeSpeakingEvent
  'realtime:station': RealtimeStationEvent
  'realtime:stationImport': RealtimeStationImportEvent
  'realtime:messageSummary': RealtimeMessageSummaryEvent
  'realtime:history': RealtimeHistoryEvent
  'realtime:stamp': RealtimeStampEvent
}

export type CoreEventName = keyof CoreEventMap

export class CoreEventBus {
  private readonly listeners = new Map<CoreEventName, Set<(payload: any) => void>>()

  on<K extends CoreEventName>(event: K, listener: (payload: CoreEventMap[K]) => void): () => void {
    let bucket = this.listeners.get(event)
    if (!bucket) {
      bucket = new Set()
      this.listeners.set(event, bucket)
    }
    bucket.add(listener)
    return () => {
      bucket?.delete(listener)
    }
  }

  emit<K extends CoreEventName>(event: K, payload: CoreEventMap[K]): void {
    const bucket = this.listeners.get(event)
    if (!bucket || bucket.size === 0) return
    for (const listener of Array.from(bucket)) {
      try {
        listener(payload)
      } catch (err) {
        console.warn(`[CoreEventBus] listener error on "${event}":`, err)
      }
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}
