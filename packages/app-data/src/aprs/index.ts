import { z } from 'zod'
import type { IKeyValueStorage } from '../storagePort'

export const APRS_KEYS = {
  PARAMS: 'fmo_aprs_params',
  HISTORY: 'fmo_aprs_history',
  COUNTER: 'fmo_aprs_counter',
  SERVER_LIST: 'fmo_aprs_server_list',
  ACTIVE_SERVER_ID: 'fmo_aprs_active_server_id'
} as const

export const DEFAULT_APRS_SERVER_URL = 'wss://fmoac.srv.ink/api/ws'

export const AprsServerItemSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  isDefault: z.boolean()
})

export const AprsHistoryRecordSchema = z.object({
  operationType: z.enum(['send', 'success', 'fail']),
  success: z.boolean().nullable(),
  type: z.string(),
  message: z.string(),
  raw: z.string().optional(),
  timestamp: z.string()
})

export type AprsServerItem = z.infer<typeof AprsServerItemSchema>
export type AprsHistoryRecord = z.infer<typeof AprsHistoryRecordSchema>

export const DEFAULT_APRS_SERVER_ITEM: AprsServerItem = {
  id: 'default',
  url: DEFAULT_APRS_SERVER_URL,
  isDefault: true
}

const MAX_APRS_HISTORY = 20

export class AprsRepository {
  constructor(private readonly storage: IKeyValueStorage) {}

  async getServerList(): Promise<AprsServerItem[]> {
    const raw = await this.storage.getItem(APRS_KEYS.SERVER_LIST)
    if (!raw) return [{ ...DEFAULT_APRS_SERVER_ITEM }]
    try {
      const parsed = z.array(AprsServerItemSchema).safeParse(JSON.parse(raw))
      if (parsed.success && parsed.data.length > 0) {
        const hasDefault = parsed.data.some((s) => s.id === 'default')
        return hasDefault ? parsed.data : [{ ...DEFAULT_APRS_SERVER_ITEM }, ...parsed.data]
      }
    } catch {
      /* ignore */
    }
    return [{ ...DEFAULT_APRS_SERVER_ITEM }]
  }

  async saveServerList(list: AprsServerItem[]): Promise<void> {
    z.array(AprsServerItemSchema).parse(list)
    await this.storage.setItem(APRS_KEYS.SERVER_LIST, JSON.stringify(list))
  }

  async getActiveServerId(): Promise<string> {
    const raw = await this.storage.getItem(APRS_KEYS.ACTIVE_SERVER_ID)
    return raw && raw.trim() ? raw.trim() : 'default'
  }

  async setActiveServerId(id: string): Promise<void> {
    await this.storage.setItem(APRS_KEYS.ACTIVE_SERVER_ID, id.trim() || 'default')
  }

  async getHistory(): Promise<AprsHistoryRecord[]> {
    const raw = await this.storage.getItem(APRS_KEYS.HISTORY)
    if (!raw) return []
    try {
      const parsed = z.array(AprsHistoryRecordSchema).safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : []
    } catch {
      return []
    }
  }

  async appendHistory(
    record: Omit<AprsHistoryRecord, 'timestamp'> & { timestamp?: string }
  ): Promise<AprsHistoryRecord[]> {
    const history = await this.getHistory()
    const entry: AprsHistoryRecord = {
      ...record,
      timestamp: record.timestamp ?? new Date().toISOString()
    }
    AprsHistoryRecordSchema.parse(entry)
    const next = [entry, ...history].slice(0, MAX_APRS_HISTORY)
    await this.storage.setItem(APRS_KEYS.HISTORY, JSON.stringify(next))
    return next
  }

  async clearHistory(): Promise<void> {
    await this.storage.removeItem(APRS_KEYS.HISTORY)
  }

  async getRawParams(): Promise<string | null> {
    return this.storage.getItem(APRS_KEYS.PARAMS)
  }

  async setRawParams(encoded: string): Promise<void> {
    await this.storage.setItem(APRS_KEYS.PARAMS, encoded)
  }

  async getRawCounter(): Promise<string | null> {
    return this.storage.getItem(APRS_KEYS.COUNTER)
  }

  async setRawCounter(serialized: string): Promise<void> {
    await this.storage.setItem(APRS_KEYS.COUNTER, serialized)
  }
}
