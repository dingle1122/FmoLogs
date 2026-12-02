import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  DexieQsoStorage,
  QsoEngine,
  SpeakingWindowTracker,
  createIndexedDbLegacyReader,
  ingestQsoBatch,
  runAutoMigration
} from '../src/index'

function makeDbName(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function getIdb(): any {
  return (globalThis as any).indexedDB
}

async function seedRealLegacyIdb(logsDbName: string, storageDbName: string): Promise<void> {
  const idb = getIdb()
  await new Promise<void>((resolve, reject) => {
    const req = idb.open(logsDbName, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('logs_from_BG5ABC', { keyPath: 'id', autoIncrement: true })
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('logs_from_BG5ABC', 'readwrite')
      tx.objectStore('logs_from_BG5ABC').add({
        timestamp: 1759968100,
        fromCallsign: 'BG5ABC',
        toCallsign: 'BD4REAL',
        freqHz: 1454500,
        toComment: '真实旧库记录',
        relayName: '杭州中继'
      })
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
    }
  })

  await new Promise<void>((resolve, reject) => {
    const req = idb.open(storageDbName, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('dirHandles')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('dirHandles', 'readwrite')
      tx.objectStore('dirHandles').put(
        JSON.stringify({
          addresses: [
            {
              id: 'real-fmo-1',
              name: '真实旧地址',
              host: '192.168.1.88',
              protocol: 'ws',
              userInfo: { callsign: 'BG5ABC', uid: 2048 }
            }
          ],
          activeId: 'real-fmo-1',
          selectedIds: ['real-fmo-1'],
          multiSelectMode: false
        }),
        'fmoAddress'
      )
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}

describe('端到端真实 IDB 迁移、Dexie 高级查询、SpeakingWindowTracker 与 Manual 插件', () => {
  it('createIndexedDbLegacyReader 端到端真实 IndexedDB 迁移无损跑通', async () => {
    const legacyLogsDb = makeDbName('LegacyLogs')
    const legacyStorageDb = makeDbName('LegacyStorage')
    const v2Db = makeDbName('V2Migrated')

    await seedRealLegacyIdb(legacyLogsDb, legacyStorageDb)
    const storage = new DexieQsoStorage(v2Db)

    try {
      const res = await runAutoMigration(storage, {
        nowMs: () => 1760000000 * 1000,
        reader: createIndexedDbLegacyReader(legacyLogsDb, legacyStorageDb)
      })

      expect(res.skipped).toBe(false)
      expect(res.migratedRecords).toBe(1)
      expect(res.migratedSources).toBe(1)
      expect(res.legacyViewScope?.primarySourceId).toBe('real-fmo-1')

      const records = await storage.queryAllForExport({})
      expect(records[0]?.toCallsign).toBe('BD4REAL')
      expect(records[0]?.freqHz).toBe(145450000)
      expect(records[0]?.comment).toBe('真实旧库记录')

      const sources = await storage.listSources()
      expect(sources[0]?.id).toBe('real-fmo-1')
      expect(sources[0]?.uid).toBe('2048')
    } finally {
      await storage.close()
      await storage.db.delete()
      getIdb().deleteDatabase(legacyLogsDb)
      getIdb().deleteDatabase(legacyStorageDb)
    }
  })

  it('DexieQsoStorage 多呼号聚合分页、关键词搜索、listByCallsign 与 deleteByFilter', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_advanced_query'))
    const nowSeconds = 1760000000
    try {
      await ingestQsoBatch(
        storage,
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4AAA',
            relayName: '杭州西湖中继',
            comment: '测试关键词ALPHA'
          },
          {
            timestamp: 1759968200,
            fromCallsign: 'BH1ZZZ',
            toCallsign: 'BD4AAA',
            relayName: '北京中继',
            comment: '普通备注'
          },
          {
            timestamp: 1759968300,
            fromCallsign: 'BH1ZZZ',
            toCallsign: 'BD4BBB',
            relayName: '上海中继',
            comment: '测试关键词BETA'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'u1', nowSeconds }
      )

      expect(await storage.getDistinctFromCallsigns()).toEqual(['BG5ABC', 'BH1ZZZ'])

      // 多呼号聚合分页
      const page1 = await storage.queryPage({
        fromCallsigns: ['BG5ABC', 'BH1ZZZ'],
        page: 1,
        pageSize: 2
      })
      expect(page1.total).toBe(3)
      expect(page1.totalPages).toBe(2)
      expect(page1.items.length).toBe(2)
      expect(page1.items[0]?.toCallsign).toBe('BD4BBB')

      // 关键词跨字段模糊匹配（中继名 / 备注）
      const byKeyword = await storage.queryPage({ keyword: '西湖', page: 1, pageSize: 10 })
      expect(byKeyword.total).toBe(1)
      expect(byKeyword.items[0]?.fromCallsign).toBe('BG5ABC')

      // listByCallsign
      const byCall = await storage.listByCallsign('bd4aaa')
      expect(byCall.length).toBe(2)

      // deleteByFilter 仅删除指定呼号
      const deleted = await storage.deleteByFilter({ fromCallsigns: ['BG5ABC'] })
      expect(deleted).toBe(1)
      expect(await storage.countAll()).toBe(2)
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('SpeakingWindowTracker 按 sourceId 隔离、重复呼号前置并裁剪 1 小时外记录', () => {
    const tracker = new SpeakingWindowTracker(3600_000)
    const t0 = 1_760_000_000_000

    tracker.record({
      sourceId: 'src-1',
      callsign: 'bg5aaa',
      isSpeaking: true,
      grid: 'PM00AA',
      timestamp: t0
    })
    tracker.record({
      sourceId: 'src-2',
      callsign: 'bh1bbb',
      isSpeaking: true,
      timestamp: t0 + 10_000
    })
    tracker.record({
      sourceId: 'src-1',
      callsign: 'bd4ccc',
      isSpeaking: true,
      timestamp: t0 + 20_000
    })
    // 同一呼号再次发言应前置且不重复
    tracker.record({
      sourceId: 'src-1',
      callsign: 'bg5aaa',
      isSpeaking: true,
      timestamp: t0 + 1_800_000
    })

    expect(tracker.getCurrent('src-1', t0 + 1_800_000)?.callsign).toBe('BG5AAA')
    expect(tracker.getCurrent('src-1', t0 + 1_800_000 + 3_600_001)).toBeNull()
    expect(tracker.getHistory('src-1', t0 + 1_800_000).map((i) => i.callsign)).toEqual([
      'BG5AAA',
      'BD4CCC'
    ])
    expect(tracker.getHistory('src-2', t0 + 1_800_000).map((i) => i.callsign)).toEqual(['BH1BBB'])

    // 超过 1 小时后，BD4CCC 应被自动裁剪，仅保留 BG5AAA
    expect(tracker.getHistory('src-1', t0 + 3_700_000).map((i) => i.callsign)).toEqual(['BG5AAA'])
  })

  it('内置 manual 插件支持手工录入且走 exact-event 策略', async () => {
    const engine = new QsoEngine({ dbName: makeDbName('core_manual') })
    const nowMs = 1760000000 * 1000
    try {
      const r1 = await engine.addManualRecord(
        {
          fromCallsign: 'BG5ABC',
          toCallsign: 'BD4MAN',
          timestamp: 1759968100,
          freqHz: 145500000,
          mode: 'FM',
          comment: '手工记录 1'
        },
        { nowMs }
      )
      const r2 = await engine.addManualRecord(
        {
          fromCallsign: 'BG5ABC',
          toCallsign: 'BD4MAN',
          timestamp: 1759968200,
          freqHz: 145500000,
          mode: 'FM',
          comment: '手工记录 2'
        },
        { nowMs }
      )
      expect(r1.inserted).toBe(1)
      expect(r2.inserted).toBe(1)
      expect(await engine.storage.countAll()).toBe(2)
    } finally {
      await engine.dispose()
      if ('db' in engine.storage) await (engine.storage as any).db.delete()
    }
  })

  it('回归测试：QsoEngine 统计缓存在 batch/delete 后接单条写入时不发生 revision 跳变失真', async () => {
    const engine = new QsoEngine({ dbName: makeDbName('core_stats_rev') })
    const nowSeconds = 1760000000
    const nowMs = nowSeconds * 1000
    try {
      // 1. 插入初始 1 条并建立统计缓存
      const r1 = await engine.ingest(
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4AAA'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'u1', nowMs, nowSeconds }
      )
      const s1 = await engine.getStats({}, nowSeconds)
      expect(s1.totalCount).toBe(1)

      // 2. 删除该条（revision 递增，但未重新 getStats）
      await engine.deleteRecord(r1.lastRecord!.id)

      // 3. 紧接着单条插入另一条（revision 跳过中间值，不能误用旧缓存）
      await engine.ingest(
        [
          {
            timestamp: 1759968200,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4BBB'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'u1', nowMs, nowSeconds }
      )

      const s2 = await engine.getStats({}, nowSeconds)
      expect(s2.totalCount).toBe(1)
      expect(s2.uniqueCallsigns).toBe(1)
      expect(s2.top20[0]?.callsign).toBe('BD4BBB')
    } finally {
      await engine.dispose()
      if ('db' in engine.storage) await (engine.storage as any).db.delete()
    }
  })
})
