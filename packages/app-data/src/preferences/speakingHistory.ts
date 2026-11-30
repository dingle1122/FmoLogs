import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const SPEAKING_HISTORY_PREFIX = 'fmo_speaking_history_'
export const LEGACY_SINGLE_SPEAKING_KEYS = [
  'fmo_speaking_history_single',
  'fmo_history_events_single'
] as const

const ONE_HOUR_MS = 60 * 60 * 1000

export const PersistedSpeakingItemSchema = z.object({
  sourceId: z.string().min(1),
  callsign: z.string().min(1),
  grid: z.string().optional(),
  relayName: z.string().optional(),
  serverUid: z.string().optional(),
  serverName: z.string().optional(),
  startedAt: z.number().int().min(0),
  lastSeenAt: z.number().int().min(0)
})

export type PersistedSpeakingItem = z.infer<typeof PersistedSpeakingItemSchema>

export class SpeakingHistoryRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  private keyFor(sourceId: string): string {
    return `${SPEAKING_HISTORY_PREFIX}${sourceId}`
  }

  async cleanupLegacySingleKeys(): Promise<void> {
    await Promise.all(LEGACY_SINGLE_SPEAKING_KEYS.map((key) => this.storage.removeItem(key)))
  }

  async load(sourceId: string, nowMs = Date.now()): Promise<PersistedSpeakingItem[]> {
    if (!sourceId) return []
    const raw = await this.storage.getItem(this.keyFor(sourceId))
    if (!raw) return []
    try {
      const parsed = z.array(PersistedSpeakingItemSchema).safeParse(JSON.parse(raw))
      if (!parsed.success) return []
      const cutoff = nowMs - ONE_HOUR_MS
      return parsed.data.filter((item) => item.lastSeenAt >= cutoff)
    } catch {
      return []
    }
  }

  async save(
    sourceId: string,
    items: PersistedSpeakingItem[],
    nowMs = Date.now()
  ): Promise<PersistedSpeakingItem[]> {
    if (!sourceId) return []
    const cutoff = nowMs - ONE_HOUR_MS
    const pruned = items.filter((item) => item.lastSeenAt >= cutoff)
    z.array(PersistedSpeakingItemSchema).parse(pruned)
    await this.storage.setItem(this.keyFor(sourceId), JSON.stringify(pruned))
    return pruned
  }

  async clear(sourceId: string): Promise<void> {
    if (!sourceId) return
    await this.storage.removeItem(this.keyFor(sourceId))
  }
}
