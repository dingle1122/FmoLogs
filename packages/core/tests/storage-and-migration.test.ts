import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  DexieQsoStorage,
  IncrementalStatsTracker,
  acquireMigrationLease,
  convertLegacyFmoFreqToHz,
  ingestQsoBatch,
  releaseMigrationLease,
  runAutoMigration,
  type LegacyDbReader
} from '../src/index'

function makeDbName(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

describe('DexieQsoStorage、去重策略、统计与 AutoMigrator', () => {
  it('支持无 uid 记录按 <=5s 或 relayName 精确归并多 uid 候选，否则跳过计入 ambiguous', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_ambiguous'))
    const nowSeconds = 1760000000
    try {
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            freqHz: 145450000,
            mode: 'FM',
            relayName: '中继A',
            comment: ''
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', nowSeconds }
      )

      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759972000,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            freqHz: 438500000,
            mode: 'FM',
            relayName: '中继B',
            comment: ''
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-2', nowSeconds }
      )

      // 1. 时间戳误差 <= 5s，唯一命中 dev-1
      const byTime = await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968103,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            comment: 'matched-by-time'
          }
        ],
        { sourceType: 'adif', nowSeconds }
      )
      expect(byTime.updated).toBe(1)
      expect(byTime.ambiguous).toBe(0)

      // 2. relayName 唯一命中 dev-2
      const byRelay = await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759975000,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            relayName: '中继B',
            comment: 'matched-by-relay'
          }
        ],
        { sourceType: 'adif', nowSeconds }
      )
      expect(byRelay.updated).toBe(1)
      expect(byRelay.ambiguous).toBe(0)

      // 3. 均无法唯一匹配 → ambiguous
      const unresolved = await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759979000,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            relayName: '中继C',
            comment: 'ambiguous'
          }
        ],
        { sourceType: 'adif', nowSeconds }
      )
      expect(unresolved.ambiguous).toBe(1)
      expect(await storage.countAll()).toBe(2)
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('支持 exact-event 与 stable-external-id 去重策略', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_policies'))
    const nowSeconds = 1760000000
    try {
      // exact-event 允许同日不同时间戳独立保留
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            mode: 'DMR',
            relayName: 'TG460'
          },
          {
            timestamp: 1759968200,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4XYZ',
            mode: 'DMR',
            relayName: 'TG460'
          }
        ],
        { sourceType: 'mmdvm', sourceUid: 'hot-1', dedupPolicy: 'exact-event', nowSeconds }
      )
      expect(await storage.countAll()).toBe(2)

      // stable-external-id 按外部 ID 去重更新
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968300,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BH1AAA',
            sourceRecordId: 'cloud-999',
            comment: 'v1'
          },
          {
            timestamp: 1759968350,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BH1AAA',
            sourceRecordId: 'cloud-999',
            comment: 'v2'
          }
        ],
        { sourceType: 'cloud', sourceUid: 'u1', dedupPolicy: 'stable-external-id', nowSeconds }
      )
      expect(await storage.countAll()).toBe(3)
      const list = await storage.listByCallsign('BH1AAA')
      expect(list[0]?.comment).toBe('v2')
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('AutoMigrator 支持租约锁、百赫兹安全换算、脏数据隔离与幂等重跑', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_migrate'))
    const fixedNowMs = 1760000000 * 1000
    const mockReader: LegacyDbReader = {
      async readLegacyLogs() {
        return [
          {
            storeCallsign: 'BG5ABC',
            records: [
              {
                timestamp: 1759968100,
                fromCallsign: 'BG5ABC',
                toCallsign: 'BD4XYZ',
                freqHz: 1454500, // 旧百赫兹 → 145450000 Hz
                toComment: '旧备注',
                relayName: '杭州中继'
              },
              {
                timestamp: 1759968200,
                fromCallsign: 'BG5ABC',
                toCallsign: 'BH1AAA',
                freqHz: 145450000, // 已是标准 Hz，不应重复乘 100
                comment: '标准Hz'
              },
              {
                timestamp: 0, // 脏数据进 quarantine_logs，不中断迁移
                fromCallsign: 'BG5ABC',
                toCallsign: 'BAD000'
              }
            ]
          }
        ]
      },
      async readLegacyAddresses() {
        return {
          addresses: [
            {
              id: 'addr-1',
              name: '客厅 FMO',
              host: '192.168.1.10',
              protocol: 'ws',
              userInfo: { callsign: 'BG5ABC', uid: 10086, wlanIP: '192.168.1.10' }
            }
          ],
          activeId: 'addr-1',
          selectedIds: ['addr-1'],
          multiSelectMode: false
        }
      }
    }

    try {
      // 1. 模拟另一标签页持有活跃租约锁 → 拦截并发迁移
      const locked = await acquireMigrationLease(storage, 'other-tab', 30_000, fixedNowMs)
      expect(locked).toBe(true)
      const blockedResult = await runAutoMigration(storage, {
        ownerId: 'tab-2',
        nowMs: () => fixedNowMs + 5_000,
        reader: mockReader
      })
      expect(blockedResult.skipped).toBe(true)
      expect(blockedResult.reason).toBe('locked')

      // 2. 释放锁（或租约过期）后正常执行分块迁移
      await releaseMigrationLease(storage, 'other-tab')
      const res1 = await runAutoMigration(storage, {
        ownerId: 'tab-2',
        chunkSize: 1,
        nowMs: () => fixedNowMs + 10_000,
        reader: mockReader
      })
      expect(res1.skipped).toBe(false)
      expect(res1.migratedRecords).toBe(2)
      expect(res1.quarantined).toBe(1)
      expect(res1.migratedSources).toBe(1)
      expect(res1.legacyViewScope?.primarySourceId).toBe('addr-1')

      // 校验频率换算与范围保护
      expect(convertLegacyFmoFreqToHz(1454500)).toBe(145450000)
      expect(convertLegacyFmoFreqToHz(145450000)).toBe(145450000)
      const records = await storage.queryAllForExport({})
      expect(records.length).toBe(2)
      const r1 = records.find((r) => r.toCallsign === 'BD4XYZ')
      const r2 = records.find((r) => r.toCallsign === 'BH1AAA')
      expect(r1?.freqHz).toBe(145450000)
      expect(r1?.comment).toBe('旧备注')
      expect(r2?.freqHz).toBe(145450000)
      expect(await storage.countQuarantine()).toBe(1)

      // 3. 幂等校验：再次调用直接跳过
      const res2 = await runAutoMigration(storage, {
        ownerId: 'tab-3',
        nowMs: () => fixedNowMs + 20_000,
        reader: mockReader
      })
      expect(res2.skipped).toBe(true)
      expect(res2.reason).toBe('already-migrated')
      expect(await storage.countAll()).toBe(2)
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('分页查询、UTC 日期筛选、dailyIndex 与增量统计准确工作', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_query_stats'))
    const nowSeconds = 1760000000 // 2025-10-09 UTC
    try {
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759967900, // 2025-10-08
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4AAA',
            relayName: '中继1'
          },
          {
            timestamp: 1759968100, // 2025-10-09 #1
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4AAA',
            relayName: '中继1'
          },
          {
            timestamp: 1759968200, // 2025-10-09 #2
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4BBB',
            relayName: '中继2'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', sourceAddressId: 'addr-1', nowSeconds }
      )

      const page = await storage.queryPage({
        fromCallsigns: ['BG5ABC'],
        startUtcDate: '2025-10-09',
        endUtcDate: '2025-10-09',
        page: 1,
        pageSize: 10
      })
      expect(page.total).toBe(2)
      expect(page.items[0]?.toCallsign).toBe('BD4BBB')
      expect(page.items[0]?.dailyIndex).toBe(2)
      expect(page.items[1]?.toCallsign).toBe('BD4AAA')
      expect(page.items[1]?.dailyIndex).toBe(1)

      const all = await storage.queryAllForExport({})
      const tracker = new IncrementalStatsTracker()
      const summary = tracker.rebuild(all, 1, nowSeconds)
      expect(summary.totalCount).toBe(3)
      expect(summary.todayCount).toBe(2)
      expect(summary.uniqueCallsigns).toBe(2)
      expect(summary.top20[0]?.callsign).toBe('BD4AAA')
      expect(summary.top20[0]?.count).toBe(2)
      expect(summary.oldFriends.length).toBe(2)
      expect(summary.oldFriends[0]?.callsign).toBe('BD4AAA')
      expect(summary.oldFriends[1]?.callsign).toBe('BD4BBB')
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('DexieQsoStorage 写入包含嵌套 Proxy（模拟 Vue reactive）的数据源不会触发 DataCloneError', async () => {
    const storage = new DexieQsoStorage(
      `test-proxy-${Date.now()}-${Math.random().toString(36).slice(2)}`
    )
    try {
      const reactiveUserInfo = new Proxy(
        { callsign: 'BG5XYZ', uid: 9527, wlanIP: '192.168.1.99' },
        {}
      )
      const sharedMeta = { tag: 'shared' }
      const reactiveConfig = new Proxy(
        {
          host: '192.168.1.99',
          protocol: 'ws',
          userInfo: reactiveUserInfo,
          metaA: sharedMeta,
          metaB: sharedMeta
        },
        {}
      )
      await storage.putSource({
        id: 'addr-proxy-1',
        type: 'fmo',
        name: '客厅 FMO',
        enabled: true,
        uid: '9527',
        config: reactiveConfig,
        createdAt: 1000,
        updatedAt: 2000
      })

      const loaded = await storage.listSources()
      expect(loaded.length).toBe(1)
      expect(loaded[0]?.config?.userInfo).toEqual({
        callsign: 'BG5XYZ',
        uid: 9527,
        wlanIP: '192.168.1.99'
      })
      expect(loaded[0]?.config?.metaA).toEqual({ tag: 'shared' })
      expect(loaded[0]?.config?.metaB).toEqual({ tag: 'shared' })
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })
})
