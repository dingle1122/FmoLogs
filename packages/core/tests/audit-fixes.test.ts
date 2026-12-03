import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import {
  AdifParser,
  CoreError,
  DexieQsoStorage,
  IncrementalStatsTracker,
  META_MIGRATED_FROM_V1,
  QsoEngine,
  SpeakingWindowTracker,
  convertLegacyFmoFreqToHz,
  ingestQsoBatch,
  isCoreError,
  parseAdifDateTime,
  runAutoMigration,
  validateGrid,
  type IQsoPlugin,
  type ISourceClient,
  type SourceConfig
} from '../src/index'

function makeDbName(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

describe('packages/core 审核修复回归测试', () => {
  it('1&2. getStats 并发写期间不缓存过期快照，且 IncrementalStatsTracker 按需缓存快照', async () => {
    const engine = new QsoEngine({ dbName: makeDbName('core_stats_race') })
    const nowSeconds = 1760000000
    try {
      await engine.ingest(
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4ONE',
            mode: 'FMO'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', nowSeconds }
      )

      // 拦截 queryAllForExport，在查询挂起期间并发写入第二条记录
      const origQuery = engine.storage.queryAllForExport.bind(engine.storage)
      let releaseQuery!: () => void
      const queryBlocked = new Promise<void>((r) => {
        releaseQuery = r
      })
      let intercepted = false
      vi.spyOn(engine.storage, 'queryAllForExport').mockImplementation(async (filter) => {
        const rows = await origQuery(filter)
        if (!intercepted) {
          intercepted = true
          await queryBlocked
        }
        return rows
      })

      const staleStatsPromise = engine.getStats({}, nowSeconds)
      // 并发写入新记录，推进 engine.revision
      await engine.ingest(
        [
          {
            timestamp: 1759968200,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4TWO',
            mode: 'FMO'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', nowSeconds }
      )
      releaseQuery()

      const staleStats = await staleStatsPromise
      expect(staleStats.totalCount).toBe(1)

      // 再次调用 getStats 必须拿到最新 2 条，不能被过期快照永久污染
      const freshStats = await engine.getStats({}, nowSeconds)
      expect(freshStats.totalCount).toBe(2)

      // 验证 IncrementalStatsTracker.applySingle 返回 boolean 且 getSnapshot 按 revision 缓存
      const tracker = new IncrementalStatsTracker()
      const all = await origQuery({})
      const snap1 = tracker.rebuild([all[0]!], 1, nowSeconds)
      expect(tracker.getSnapshot()).toBe(snap1)
      expect(tracker.applySingle(all[1]!, 2, nowSeconds)).toBe(true)
      const snap2 = tracker.getSnapshot()
      expect(snap2).not.toBe(snap1)
      expect(snap2.totalCount).toBe(2)
      expect(tracker.getSnapshot()).toBe(snap2)
    } finally {
      await engine.dispose()
      await (engine.storage as DexieQsoStorage).db.delete()
    }
  })

  it('3&4. ingestQsoBatch 使用写事务，且 Dexie v2 索引支持 getDistinctFromCallsigns、listByCallsign 与纯日期查询', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_tx_idx'))
    const nowSeconds = 1760100000
    try {
      const txSpy = vi.spyOn(storage, 'runInWriteTransaction')
      // 并发提交同一条记录，写事务串行化保证不抛 ConstraintError
      const payload = [
        {
          timestamp: 1759968100, // 2025-10-09
          fromCallsign: 'BG5AAA',
          toCallsign: 'BD4TARGET',
          mode: 'FMO'
        },
        {
          timestamp: 1760054500, // 2025-10-10
          fromCallsign: 'BG5BBB',
          toCallsign: 'BD4TARGET',
          mode: 'FMO'
        }
      ]
      await Promise.all([
        ingestQsoBatch(storage, payload, { sourceType: 'fmo', sourceUid: 'u1', nowSeconds }),
        ingestQsoBatch(storage, payload, { sourceType: 'fmo', sourceUid: 'u1', nowSeconds })
      ])
      expect(txSpy).toHaveBeenCalled()

      expect(await storage.getDistinctFromCallsigns()).toEqual(['BG5AAA', 'BG5BBB'])

      const byTo = await storage.listByCallsign('BD4TARGET')
      expect(byTo.length).toBe(2)
      expect(byTo[0]!.timestamp).toBeGreaterThan(byTo[1]!.timestamp)

      const dateOnly = await storage.queryAllForExport({
        startUtcDate: '2025-10-10',
        endUtcDate: '2025-10-10'
      })
      expect(dateOnly.length).toBe(1)
      expect(dateOnly[0]!.fromCallsign).toBe('BG5BBB')
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('5. Dexie acquireLease 原子互斥，AutoMigrator 双检触发 done 进度、空白 uid 归 undefined 且容错释放锁', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_lease'))
    try {
      const [a, b] = await Promise.all([
        storage.acquireLease('testLock', 'owner-a', 10_000, 1000),
        storage.acquireLease('testLock', 'owner-b', 10_000, 1000)
      ])
      expect(Number(a) + Number(b)).toBe(1)

      // 模拟在首次检查 migratedFromV1=false 后、拿到锁后双检发现已迁移
      let metaReads = 0
      const origGetMeta = storage.getMeta.bind(storage)
      vi.spyOn(storage, 'getMeta').mockImplementation(async (key) => {
        if (key === META_MIGRATED_FROM_V1) {
          metaReads++
          return (metaReads >= 2 ? true : undefined) as any
        }
        return origGetMeta(key)
      })
      vi.spyOn(storage, 'deleteMeta').mockRejectedValueOnce(new Error('storage closed'))

      const statuses: string[] = []
      const res = await runAutoMigration(storage, {
        reader: {
          readLegacyLogs: async () => [],
          readLegacyAddresses: async () => null
        },
        onProgress: (s) => statuses.push(s.status)
      })
      expect(res.skipped).toBe(true)
      expect(res.reason).toBe('already-migrated')
      expect(statuses).toContain('done')

      // 验证空白 uid 被规范化为 undefined
      vi.restoreAllMocks()
      const storage2 = new DexieQsoStorage(makeDbName('core_lease_uid'))
      try {
        await runAutoMigration(storage2, {
          reader: {
            readLegacyLogs: async () => [],
            readLegacyAddresses: async () => ({
              addresses: [
                {
                  id: 'addr-1',
                  name: 'Test',
                  host: '192.168.1.1',
                  protocol: 'ws',
                  userInfo: { uid: '   ' }
                }
              ],
              activeId: 'addr-1',
              selectedIds: ['addr-1'],
              multiSelectMode: false
            })
          }
        })
        const migratedSource = await storage2.getSource('addr-1')
        expect(migratedSource?.uid).toBeUndefined()
      } finally {
        await storage2.close()
        await storage2.db.delete()
      }
    } finally {
      await storage.close()
      await storage.db.delete()
    }
  })

  it('6&7. ConnectionManager 并发串行化+配置签名覆盖 port/token，SyncOrchestrator 拦截禁用源并补跑 fullSync', async () => {
    const engine = new QsoEngine({ dbName: makeDbName('core_conn_sync') })
    let createdCount = 0
    let disposedCount = 0
    const syncCalls: Array<{ fullSync: boolean }> = []
    let releaseFirstSync!: () => void
    const firstSyncBlocked = new Promise<void>((r) => {
      releaseFirstSync = r
    })

    const mockPlugin: IQsoPlugin = {
      name: 'mock-sync-plugin',
      register(api) {
        api.registerSourceClientFactory({
          type: 'fmo',
          create(source): ISourceClient {
            createdCount++
            const listeners = new Set<(s: any) => void>()
            return {
              sourceId: source.id,
              type: source.type,
              endpointKey: `${String(source.config.host)}:${String(source.config.port ?? 80)}`,
              capabilities: {
                qsoSync: true,
                realtimeEvents: false,
                stationControl: false,
                messaging: false,
                audioStream: false,
                deviceConfig: false,
                manualEntry: false
              },
              connect: async () => {},
              disconnect: async () => {},
              dispose: async () => {
                await new Promise((r) => setTimeout(r, 15))
                disposedCount++
                listeners.clear()
              },
              getState: () => ({
                sourceId: source.id,
                type: source.type,
                status: 'connected',
                updatedAt: Date.now()
              }),
              onStateChange: (cb) => {
                listeners.add(cb)
                return () => listeners.delete(cb)
              },
              pullQsoLogs: async (ctx) => {
                syncCalls.push({ fullSync: Boolean(ctx.fullSync) })
                if (syncCalls.length === 1) {
                  await firstSyncBlocked
                }
                return {
                  records: [],
                  dedupPolicy: 'daily-per-device',
                  nextCursor: { lastTimestamp: 1759968100 }
                }
              }
            }
          }
        })
      }
    }

    try {
      engine.use(mockPlugin)
      const baseSource: SourceConfig = {
        id: 'src-1',
        type: 'fmo',
        name: 'Device 1',
        enabled: true,
        config: {
          host: '10.0.0.1',
          protocol: 'ws',
          port: 8080,
          token: 'abc',
          userInfo: { callsign: 'BG5AAA' }
        },
        createdAt: 1,
        updatedAt: 1
      }

      // 并发 ensureClient：串行化后只创建一个实例
      const [c1, c2] = await Promise.all([
        engine.connections.ensureClient(baseSource),
        engine.connections.ensureClient(baseSource)
      ])
      expect(c1).toBe(c2)
      expect(createdCount).toBe(1)

      // 修改非连接元数据 userInfo 不重建
      const c3 = await engine.connections.ensureClient({
        ...baseSource,
        config: { ...baseSource.config, userInfo: { callsign: 'BG5BBB' }, numId: 99 }
      })
      expect(c3).toBe(c1)
      expect(createdCount).toBe(1)

      // 修改 port 或 token 必须销毁旧客户端并重建
      const c4 = await engine.connections.ensureClient({
        ...baseSource,
        config: { ...baseSource.config, port: 9090, token: 'xyz' }
      })
      expect(c4).not.toBe(c1)
      expect(createdCount).toBe(2)
      expect(disposedCount).toBe(1)

      // 禁用数据源触发 ERR_SOURCE_DISABLED
      await engine.storage.putSource({ ...baseSource, id: 'disabled-src', enabled: false })
      await expect(engine.syncSource('disabled-src')).rejects.toSatisfy(
        (err: unknown) => err instanceof CoreError && err.code === 'ERR_SOURCE_DISABLED'
      )

      // 增量同步进行中收到 fullSync: true，完成后自动补跑全量同步
      await engine.storage.putSource({
        ...baseSource,
        config: { ...baseSource.config, port: 9090, token: 'xyz' }
      })
      const pInc = engine.syncSource('src-1', { fullSync: false })
      const pFull = engine.syncSource('src-1', { fullSync: true })
      releaseFirstSync()
      await Promise.all([pInc, pFull])
      expect(syncCalls).toEqual([{ fullSync: false }, { fullSync: true }])
    } finally {
      await engine.dispose()
      await (engine.storage as DexieQsoStorage).db.delete()
    }
  })

  it('8. AdifParser BOM/超长头/原型污染防护/严格长度校验 与 parseAdifDateTime 防滚动校验', () => {
    // BOM + 前导空白 + 超过 2048 字节的 header + __proto__ 字段
    const longComment = 'A'.repeat(2500)
    const adiWithBom =
      '\uFEFF   \n' +
      `<ADIF_VER:5>3.1.6 <USERDEF1:${longComment.length}>${longComment} <EOH>\n` +
      '<__proto__:4>evil <constructor:4>evil <prototype:4>evil <CALL:6>BD4XYZ <QSO_DATE:8>20251009 <TIME_ON:6>010203 <EOR>\n'

    const parsed = AdifParser.parseAdi(adiWithBom)
    expect(parsed.header?.adif_ver).toBe('3.1.6')
    expect(parsed.records?.length).toBe(1)
    const rec = parsed.records![0]!
    expect(Object.getPrototypeOf(rec)).toBeNull()
    expect('__proto__' in rec).toBe(false)
    expect('constructor' in rec).toBe(false)
    expect('prototype' in rec).toBe(false)
    expect(rec.call).toBe('BD4XYZ')

    // 非纯数字长度与越界长度抛错
    expect(() => AdifParser.parseAdi('<CALL:4abc>BD4X <EOR>')).toThrow()
    expect(() => AdifParser.parseAdi('<CALL:50>BD4X')).toThrow()

    // parseAdifDateTime 严格校验格式与日历无滚动
    expect(parseAdifDateTime('20251009', '010203')).toBe(Date.UTC(2025, 9, 9, 1, 2, 3) / 1000)
    expect(parseAdifDateTime('20251009', '0102')).toBe(Date.UTC(2025, 9, 9, 1, 2, 0) / 1000)
    expect(parseAdifDateTime('20250230', '010203')).toBe(0) // 2月30日滚动
    expect(parseAdifDateTime('20251301', '010203')).toBe(0) // 13月
    expect(parseAdifDateTime('20251009', '250000')).toBe(0) // 25点
    expect(parseAdifDateTime('2025-10-', '010203')).toBe(0) // 非数字
  })

  it('9. normalizer、isCoreError、validateGrid 与 SpeakingWindowTracker TTL 边界修复', () => {
    expect(convertLegacyFmoFreqToHz(0.2)).toBeNull()
    expect(convertLegacyFmoFreqToHz(1454500)).toBe(145450000)

    expect(isCoreError(new CoreError('ERR_UNKNOWN'))).toBe(true)
    expect(isCoreError({ code: 'ERR_WS_DISCONNECTED' })).toBe(true)
    expect(isCoreError({ name: 'CoreError', code: 'CUSTOM' })).toBe(true)
    expect(isCoreError({ code: 'ENOENT' })).toBe(false)

    expect(validateGrid('   ')).toEqual({
      valid: false,
      errorCode: 'GRID_EMPTY',
      error: 'GRID_EMPTY'
    })

    const tracker = new SpeakingWindowTracker(60_000, 10_000)
    tracker.record({ sourceId: 's1', callsign: 'BG5AAA', isSpeaking: true, timestamp: 1000 })
    expect(tracker.getCurrent('s1', 5000)?.callsign).toBe('BG5AAA')
    expect(tracker.getCurrent('s1', 12_000)).toBeNull()
  })

  it('10. DexieQsoStorage 倒挂日期范围返回空集而不抛 IndexedDB DataError', async () => {
    const storage = new DexieQsoStorage(makeDbName('core_inverted_date'))
    try {
      const page = await storage.queryPage({
        startUtcDate: '2025-10-10',
        endUtcDate: '2025-10-01',
        page: 1,
        pageSize: 20
      })
      expect(page.total).toBe(0)
      expect(page.items).toEqual([])
      expect(await storage.countAll({ startUtcDate: '2025-10-10', endUtcDate: '2025-10-01' })).toBe(
        0
      )
    } finally {
      await storage.close()
    }
  })
})
