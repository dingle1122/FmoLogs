import Dexie from 'dexie'
import { computeDailyIndexMap } from '../../domain/qso/analytics'
import type {
  QsoPageResult,
  QsoQueryFilter,
  QsoRecordWithDailyIndex,
  QuarantineRecord,
  SourceConfig,
  StandardQsoRecord,
  SyncCursor
} from '../../domain/qso/types'
import type { IQsoStorage, QsoExportFilter } from '../interfaces'
import { FMOLOGS_V2_DB_NAME, FmoLogsV2Db } from './FmoLogsV2Db'

function normalizeCallsignList(list?: string[]): string[] {
  if (!list || list.length === 0) return []
  const set = new Set<string>()
  for (const item of list) {
    const norm = item.trim().toUpperCase()
    if (norm) set.add(norm)
  }
  return Array.from(set)
}

function matchesCommonFilter(rec: StandardQsoRecord, filter: QsoExportFilter): boolean {
  if (filter.startUtcDate && rec.utcDate < filter.startUtcDate) {
    return false
  }
  if (filter.endUtcDate && rec.utcDate > filter.endUtcDate) {
    return false
  }
  if (filter.sourceIds && filter.sourceIds.length > 0) {
    const matchedSource = filter.sourceIds.some((id) => rec.sourceAddressIds.includes(id))
    if (!matchedSource) return false
  }
  if (filter.keyword && filter.keyword.trim() !== '') {
    const kw = filter.keyword.trim().toUpperCase()
    const hit =
      rec.toCallsign.toUpperCase().includes(kw) ||
      rec.fromCallsign.toUpperCase().includes(kw) ||
      rec.relayName.toUpperCase().includes(kw) ||
      rec.relayAdmin.toUpperCase().includes(kw) ||
      rec.toGrid.toUpperCase().includes(kw) ||
      rec.fromGrid.toUpperCase().includes(kw) ||
      rec.comment.toUpperCase().includes(kw)
    if (!hit) return false
  }
  return true
}

function toPlainData<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T
  if (value instanceof Uint8Array) return new Uint8Array(value) as unknown as T
  if (value instanceof ArrayBuffer) return value.slice(0) as unknown as T
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as unknown as T
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value
  const obj = value as unknown as object
  if (seen.has(obj)) return '[Circular]' as unknown as T
  seen.add(obj)
  try {
    if (Array.isArray(value)) return value.map((item) => toPlainData(item, seen)) as unknown as T
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>)) {
      const v = (value as Record<string, unknown>)[key]
      if (v !== undefined) {
        out[key] = toPlainData(v, seen)
      }
    }
    return out as T
  } finally {
    seen.delete(obj)
  }
}

export class DexieQsoStorage implements IQsoStorage {
  readonly db: FmoLogsV2Db

  constructor(dbName: string = FMOLOGS_V2_DB_NAME) {
    this.db = new FmoLogsV2Db(dbName)
  }

  // === IPipelineStoragePort ===

  getByDedupKey(dedupKey: string): Promise<StandardQsoRecord | undefined> {
    return this.db.qso_logs.where('dedupKey').equals(dedupKey).first()
  }

  findByMatchKey(matchKey: string): Promise<StandardQsoRecord[]> {
    return this.db.qso_logs.where('matchKey').equals(matchKey).toArray()
  }

  putRecord(record: StandardQsoRecord): Promise<void> {
    return this.db.qso_logs.put(toPlainData(record)).then(() => undefined)
  }

  addQuarantine(item: Omit<QuarantineRecord, 'id'>): Promise<void> {
    return this.db.quarantine_logs.add(toPlainData(item) as QuarantineRecord).then(() => undefined)
  }

  runInWriteTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction('rw', this.db.qso_logs, this.db.quarantine_logs, fn)
  }

  // === qso_logs ===

  async getById(id: string): Promise<StandardQsoRecord | undefined> {
    return this.db.qso_logs.get(id)
  }

  async deleteById(id: string): Promise<boolean> {
    const existing = await this.db.qso_logs.get(id)
    if (!existing) return false
    await this.db.qso_logs.delete(id)
    return true
  }

  async deleteByFilter(filter: QsoExportFilter): Promise<number> {
    const matched = await this.queryAllForExport(filter)
    if (matched.length === 0) return 0
    await this.db.qso_logs.bulkDelete(matched.map((r) => r.id))
    return matched.length
  }

  private async collectMatchingOrdered(filter: QsoExportFilter): Promise<StandardQsoRecord[]> {
    const fromCallsigns = normalizeCallsignList(filter.fromCallsigns)
    const hasFilterPredicate =
      Boolean(filter.startUtcDate) ||
      Boolean(filter.endUtcDate) ||
      Boolean(filter.sourceIds && filter.sourceIds.length > 0) ||
      Boolean(filter.keyword && filter.keyword.trim() !== '')

    // 单呼号走 [fromCallsign+timestamp] 复合索引倒序
    if (fromCallsigns.length === 1) {
      const call = fromCallsigns[0]!
      const collection = this.db.qso_logs
        .where('[fromCallsign+timestamp]')
        .between([call, Dexie.minKey], [call, Dexie.maxKey])
        .reverse()
      if (!hasFilterPredicate) {
        return collection.toArray()
      }
      return collection.filter((rec) => matchesCommonFilter(rec, filter)).toArray()
    }

    // 纯日期区间查询走 utcDate 索引
    if (fromCallsigns.length === 0 && (filter.startUtcDate || filter.endUtcDate)) {
      if (filter.startUtcDate && filter.endUtcDate && filter.startUtcDate > filter.endUtcDate) {
        return []
      }
      const lower = filter.startUtcDate || Dexie.minKey
      const upper = filter.endUtcDate || Dexie.maxKey
      const hasExtraPredicate =
        Boolean(filter.sourceIds && filter.sourceIds.length > 0) ||
        Boolean(filter.keyword && filter.keyword.trim() !== '')
      const collection = this.db.qso_logs.where('utcDate').between(lower, upper, true, true)
      const rows = hasExtraPredicate
        ? await collection.filter((rec) => matchesCommonFilter(rec, filter)).toArray()
        : await collection.toArray()
      return rows.sort((a, b) => b.timestamp - a.timestamp)
    }

    // 多呼号或全量走 timestamp 倒序游标扫描
    const callSet = fromCallsigns.length > 1 ? new Set(fromCallsigns) : null
    const collection = this.db.qso_logs.orderBy('timestamp').reverse()
    if (!callSet && !hasFilterPredicate) {
      return collection.toArray()
    }
    return collection
      .filter((rec) => {
        if (callSet && !callSet.has(rec.fromCallsign)) return false
        return matchesCommonFilter(rec, filter)
      })
      .toArray()
  }

  async queryPage(filter: QsoQueryFilter): Promise<QsoPageResult> {
    const page = Math.max(1, Math.trunc(filter.page || 1))
    const pageSize = Math.max(1, Math.trunc(filter.pageSize || 50))
    const offset = (page - 1) * pageSize
    const fromCallsigns = normalizeCallsignList(filter.fromCallsigns)
    const hasFilterPredicate =
      Boolean(filter.startUtcDate) ||
      Boolean(filter.endUtcDate) ||
      Boolean(filter.sourceIds && filter.sourceIds.length > 0) ||
      Boolean(filter.keyword && filter.keyword.trim() !== '')

    let total: number
    let slice: StandardQsoRecord[]

    // 快速路径：无额外过滤条件时，直接走 Dexie 索引的 count + offset + limit，避免全表载入内存
    if (!hasFilterPredicate && fromCallsigns.length === 0) {
      total = await this.db.qso_logs.count()
      slice = await this.db.qso_logs
        .orderBy('timestamp')
        .reverse()
        .offset(offset)
        .limit(pageSize)
        .toArray()
    } else if (!hasFilterPredicate && fromCallsigns.length === 1) {
      const call = fromCallsigns[0]!
      const range = () =>
        this.db.qso_logs
          .where('[fromCallsign+timestamp]')
          .between([call, Dexie.minKey], [call, Dexie.maxKey])
      total = await range().count()
      slice = await range().reverse().offset(offset).limit(pageSize).toArray()
    } else {
      const allMatched = await this.collectMatchingOrdered(filter)
      total = allMatched.length
      slice = allMatched.slice(offset, offset + pageSize)
    }

    const totalPages = Math.max(1, Math.ceil(total / pageSize))

    // 仅查询当前页涉及到的 (fromCallsign, utcDate) 日期组计算 dailyIndex，不扫全表
    const dateGroups = new Map<string, [string, string]>()
    for (const rec of slice) {
      const key = `${rec.fromCallsign}\u0000${rec.utcDate}`
      if (!dateGroups.has(key)) {
        dateGroups.set(key, [rec.fromCallsign, rec.utcDate])
      }
    }

    const groupRecords: StandardQsoRecord[] = []
    for (const tuple of dateGroups.values()) {
      const rows = await this.db.qso_logs.where('[fromCallsign+utcDate]').equals(tuple).toArray()
      for (const r of rows) {
        groupRecords.push(r)
      }
    }

    const dailyIndexMap = computeDailyIndexMap(groupRecords)
    const items: QsoRecordWithDailyIndex[] = slice.map((rec) => ({
      ...rec,
      dailyIndex: dailyIndexMap.get(rec.id) ?? 1
    }))

    return {
      items,
      total,
      page,
      pageSize,
      totalPages
    }
  }

  async queryAllForExport(filter: QsoExportFilter): Promise<StandardQsoRecord[]> {
    return this.collectMatchingOrdered(filter)
  }

  async listByCallsign(toCallsign: string, filter?: QsoExportFilter): Promise<StandardQsoRecord[]> {
    const target = toCallsign.trim().toUpperCase()
    if (!target) return []
    const fromCallsigns = normalizeCallsignList(filter?.fromCallsigns)
    const callSet = fromCallsigns.length > 0 ? new Set(fromCallsigns) : null

    if (fromCallsigns.length === 1) {
      const rows = await this.db.qso_logs
        .where('[fromCallsign+toCallsign]')
        .equals([fromCallsigns[0]!, target])
        .toArray()
      return rows
        .filter((rec) => (filter ? matchesCommonFilter(rec, filter) : true))
        .sort((a, b) => b.timestamp - a.timestamp)
    }

    const rows = await this.db.qso_logs
      .where('toCallsign')
      .equals(target)
      .filter((rec) => {
        if (callSet && !callSet.has(rec.fromCallsign)) return false
        return filter ? matchesCommonFilter(rec, filter) : true
      })
      .toArray()
    return rows.sort((a, b) => b.timestamp - a.timestamp)
  }

  async countAll(filter?: QsoExportFilter): Promise<number> {
    if (!filter) {
      return this.db.qso_logs.count()
    }
    const matched = await this.collectMatchingOrdered(filter)
    return matched.length
  }

  async getDistinctFromCallsigns(): Promise<string[]> {
    const keys = await this.db.qso_logs.orderBy('fromCallsign').uniqueKeys()
    return keys.filter((k): k is string => typeof k === 'string' && k.length > 0).sort()
  }

  // === sources ===

  async listSources(): Promise<SourceConfig[]> {
    return this.db.sources.toArray()
  }

  async getSource(id: string): Promise<SourceConfig | undefined> {
    return this.db.sources.get(id)
  }

  async putSource(source: SourceConfig): Promise<void> {
    await this.db.sources.put(toPlainData(source))
  }

  async deleteSource(id: string): Promise<void> {
    await this.db.sources.delete(id)
  }

  // === sync_cursors ===

  async getSyncCursor(sourceId: string): Promise<SyncCursor | undefined> {
    return this.db.sync_cursors.get(sourceId)
  }

  async putSyncCursor(cursor: SyncCursor): Promise<void> {
    await this.db.sync_cursors.put(toPlainData(cursor))
  }

  async deleteSyncCursor(sourceId: string): Promise<void> {
    await this.db.sync_cursors.delete(sourceId)
  }

  // === quarantine_logs ===

  async listQuarantine(limit = 200): Promise<QuarantineRecord[]> {
    return this.db.quarantine_logs.orderBy('createdAt').reverse().limit(limit).toArray()
  }

  async countQuarantine(): Promise<number> {
    return this.db.quarantine_logs.count()
  }

  async clearQuarantine(): Promise<void> {
    await this.db.quarantine_logs.clear()
  }

  // === meta ===

  async getMeta<T = unknown>(key: string): Promise<T | undefined> {
    const row = await this.db.meta.get(key)
    return row ? (row.value as T) : undefined
  }

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    await this.db.meta.put({ key, value: toPlainData(value) })
  }

  async deleteMeta(key: string): Promise<void> {
    await this.db.meta.delete(key)
  }

  async acquireLease(key: string, ownerId: string, ttlMs: number, nowMs: number): Promise<boolean> {
    return this.db.transaction('rw', this.db.meta, async () => {
      const row = await this.db.meta.get(key)
      const existing = row?.value as { ownerId?: string; expiresAt?: number } | undefined
      if (
        existing &&
        typeof existing.ownerId === 'string' &&
        existing.ownerId !== ownerId &&
        typeof existing.expiresAt === 'number' &&
        existing.expiresAt > nowMs
      ) {
        return false
      }
      await this.db.meta.put({
        key,
        value: { ownerId, expiresAt: nowMs + ttlMs }
      })
      return true
    })
  }

  async close(): Promise<void> {
    this.db.close()
  }
}
