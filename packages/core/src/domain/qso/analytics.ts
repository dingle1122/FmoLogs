import { formatUtcDate } from './normalizer'
import type { OldFriendItem, QsoStatsSummary, StandardQsoRecord, TopCallsignItem } from './types'

export interface DailyIndexComparable {
  id: string
  fromCallsign: string
  utcDate: string
  timestamp: number
  createdAt: number
}

/**
 * 按 (fromCallsign, utcDate) 分组，组内按 timestamp 升序、createdAt 升序、id 字典序升序，从 1 开始编号。
 */
export function computeDailyIndexMap(records: DailyIndexComparable[]): Map<string, number> {
  const groups = new Map<string, DailyIndexComparable[]>()
  for (const rec of records) {
    const key = `${rec.fromCallsign}\u0000${rec.utcDate}`
    let list = groups.get(key)
    if (!list) {
      list = []
      groups.set(key, list)
    }
    list.push(rec)
  }

  const indexMap = new Map<string, number>()
  for (const group of groups.values()) {
    group.sort((a, b) => {
      if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
    for (let i = 0; i < group.length; i++) {
      const item = group[i]
      if (item) {
        indexMap.set(item.id, i + 1)
      }
    }
  }
  return indexMap
}

interface CallsignBucket {
  callsign: string
  count: number
  firstTimestamp: number
  lastTimestamp: number
  todayCount: number
  lastGrid: string
  lastRelayName: string
}

/**
 * 增量统计缓存器：支持单条实时增量更新，以及批量导入/删除时按 revision 全量重建。
 */
export class IncrementalStatsTracker {
  private revision = -1
  private todayUtcDate = ''
  private totalCount = 0
  private todayCount = 0
  private readonly byCallsign = new Map<string, CallsignBucket>()
  private readonly seenIds = new Set<string>()
  private cachedSnapshot: QsoStatsSummary | null = null
  private cachedSnapshotRevision = -1

  rebuild(
    records: StandardQsoRecord[],
    revision: number,
    nowSeconds = Math.floor(Date.now() / 1000)
  ): QsoStatsSummary {
    this.revision = revision
    this.todayUtcDate = formatUtcDate(nowSeconds)
    this.totalCount = 0
    this.todayCount = 0
    this.byCallsign.clear()
    this.seenIds.clear()
    this.cachedSnapshot = null
    this.cachedSnapshotRevision = -1

    for (const rec of records) {
      this.applyRecord(rec, true)
    }

    return this.getSnapshot()
  }

  applySingle(
    record: StandardQsoRecord,
    revision: number,
    nowSeconds = Math.floor(Date.now() / 1000)
  ): boolean {
    const today = formatUtcDate(nowSeconds)
    if (
      this.revision < 0 ||
      revision !== this.revision + 1 ||
      today !== this.todayUtcDate ||
      this.seenIds.has(record.id)
    ) {
      // 未初始化、跳过了中间 revision、跨日或原地更新已有记录时，由调用方下次查询全量重建
      return false
    }
    this.revision = revision
    this.applyRecord(record, true)
    this.cachedSnapshot = null
    this.cachedSnapshotRevision = -1
    return true
  }

  private applyRecord(rec: StandardQsoRecord, trackId: boolean): void {
    if (trackId) {
      this.seenIds.add(rec.id)
    }
    this.totalCount++
    const isToday = rec.utcDate === this.todayUtcDate
    if (isToday) {
      this.todayCount++
    }

    const callsign = rec.toCallsign
    const existing = this.byCallsign.get(callsign)
    if (!existing) {
      this.byCallsign.set(callsign, {
        callsign,
        count: 1,
        firstTimestamp: rec.timestamp,
        lastTimestamp: rec.timestamp,
        todayCount: isToday ? 1 : 0,
        lastGrid: rec.toGrid,
        lastRelayName: rec.relayName
      })
      return
    }

    existing.count++
    if (isToday) {
      existing.todayCount++
    }
    if (rec.timestamp < existing.firstTimestamp) {
      existing.firstTimestamp = rec.timestamp
    }
    if (rec.timestamp >= existing.lastTimestamp) {
      existing.lastTimestamp = rec.timestamp
      if (rec.toGrid) existing.lastGrid = rec.toGrid
      if (rec.relayName) existing.lastRelayName = rec.relayName
    }
  }

  getRevision(): number {
    return this.revision
  }

  getSnapshot(): QsoStatsSummary {
    if (this.cachedSnapshot && this.cachedSnapshotRevision === this.revision) {
      return this.cachedSnapshot
    }

    const all = Array.from(this.byCallsign.values())

    const top20: TopCallsignItem[] = [...all]
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count
        if (b.lastTimestamp !== a.lastTimestamp) return b.lastTimestamp - a.lastTimestamp
        return a.callsign.localeCompare(b.callsign)
      })
      .slice(0, 20)
      .map((item) => ({
        callsign: item.callsign,
        count: item.count,
        lastTimestamp: item.lastTimestamp,
        lastGrid: item.lastGrid,
        lastRelayName: item.lastRelayName
      }))

    const oldFriends: OldFriendItem[] = all
      .filter((item) => item.count >= 2)
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count
        if (b.lastTimestamp !== a.lastTimestamp) return b.lastTimestamp - a.lastTimestamp
        return a.callsign.localeCompare(b.callsign)
      })
      .map((item) => ({
        callsign: item.callsign,
        count: item.count,
        firstTimestamp: item.firstTimestamp,
        lastTimestamp: item.lastTimestamp,
        todayCount: item.todayCount,
        lastGrid: item.lastGrid,
        lastRelayName: item.lastRelayName
      }))

    const snapshot: QsoStatsSummary = {
      revision: this.revision,
      totalCount: this.totalCount,
      todayCount: this.todayCount,
      uniqueCallsigns: this.byCallsign.size,
      todayUtcDate: this.todayUtcDate,
      top20,
      oldFriends
    }
    this.cachedSnapshot = snapshot
    this.cachedSnapshotRevision = this.revision
    return snapshot
  }
}
