import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  QsoEngine,
  type ConnectionSnapshot,
  type IQsoPlugin,
  type ISourceClient,
  type SourceConfig,
  type SyncPullContext,
  type SyncPullResult
} from '../src/index'

/**
 * 模拟第二协议插件（mock-mmdvm），用于证明 @fmologs/qso-core 零 FMO 硬编码，
 * 任何新设备协议只需通过 engine.use(plugin) 即可获得连接池、同步、去重与导出全套能力。
 */
function createMockMmdvmPlugin(stateLog: { created: number; disposed: number }): IQsoPlugin {
  return {
    name: '@fmologs/mock-mmdvm',
    register(api) {
      api.registerSourceClientFactory({
        type: 'mmdvm',
        create(source: SourceConfig): ISourceClient {
          stateLog.created++
          let snap: ConnectionSnapshot = {
            sourceId: source.id,
            type: 'mmdvm',
            status: 'idle',
            updatedAt: Date.now()
          }
          const listeners = new Set<(s: ConnectionSnapshot) => void>()
          const emit = (status: ConnectionSnapshot['status']) => {
            snap = { ...snap, status, updatedAt: Date.now() }
            for (const l of listeners) l(snap)
          }

          return {
            sourceId: source.id,
            type: 'mmdvm',
            capabilities: {
              qsoSync: true,
              realtimeEvents: false,
              stationControl: false,
              messaging: false,
              audioStream: false,
              deviceConfig: false,
              manualEntry: false
            },
            getState: () => ({ ...snap }),
            onStateChange(listener) {
              listeners.add(listener)
              return () => listeners.delete(listener)
            },
            async connect() {
              emit('connected')
            },
            async disconnect() {
              emit('disconnected')
            },
            async dispose() {
              stateLog.disposed++
              emit('disconnected')
              listeners.clear()
            },
            async pullQsoLogs(_ctx: SyncPullContext): Promise<SyncPullResult> {
              return {
                dedupPolicy: 'exact-event',
                sourceUid: source.uid ?? 'mmdvm-01',
                nextCursor: { lastSeq: 2 },
                records: [
                  {
                    timestamp: 1759968100,
                    fromCallsign: 'BG5ABC',
                    toCallsign: 'BD4MMD',
                    freqHz: 438500000,
                    mode: 'DMR',
                    relayName: 'TG460',
                    rawExt: { slot: 2, tg: 460 }
                  },
                  {
                    timestamp: 1759968200,
                    fromCallsign: 'BG5ABC',
                    toCallsign: 'BD4MMD',
                    freqHz: 438500000,
                    mode: 'DMR',
                    relayName: 'TG460',
                    rawExt: { slot: 2, tg: 460 }
                  }
                ]
              }
            }
          }
        }
      })
    }
  }
}

describe('QsoEngine + 连接池 + SyncOrchestrator（模拟第二插件扩展性验证）', () => {
  it('Core 零 FMO 硬编码：通过模拟 MMDVM 插件完成连接池单例、配置变更自动重建、同步与导出', async () => {
    const tracker = { created: 0, disposed: 0 }
    const engine = new QsoEngine({ dbName: `engine_mock_${Date.now()}` })
    engine.use(createMockMmdvmPlugin(tracker))

    const events: string[] = []
    engine.events.on('connection:state', (s) => events.push(`conn:${s.status}`))
    engine.events.on('sync:finished', (s) => events.push(`sync:${s.inserted}`))
    engine.events.on('qso:changed', (e) => events.push(`qso:${e.kind}`))

    try {
      const source: SourceConfig = {
        id: 'mmdvm-1',
        type: 'mmdvm',
        name: 'MMDVM 热点',
        enabled: true,
        uid: 'mmdvm-uid-1',
        config: { host: '192.168.1.50' },
        createdAt: 1000,
        updatedAt: 1000
      }

      await engine.upsertSource(source)
      expect(tracker.created).toBe(1)
      expect(tracker.disposed).toBe(0)

      // 同配置重复 upsert 保持单例，不重建
      await engine.upsertSource({ ...source })
      expect(tracker.created).toBe(1)

      // 修改配置自动 dispose 旧客户端并重建
      await engine.upsertSource({ ...source, config: { host: '192.168.1.51' }, updatedAt: 2000 })
      expect(tracker.created).toBe(2)
      expect(tracker.disposed).toBe(1)

      // 通过 SyncOrchestrator 同步
      const syncRes = await engine.syncSource('mmdvm-1', { nowMs: 1760000000 * 1000 })
      expect(syncRes.inserted).toBe(2)
      expect(events).toContain('sync:2')
      expect(events).toContain('qso:batch')

      // 导出当前作用域全量 ADIF
      const exported = await engine.exportService.run('adif', { fromCallsigns: ['BG5ABC'] })
      expect(exported.recordCount).toBe(2)
      expect(String(exported.data)).toContain('BD4MMD')

      // 删除数据源自动 dispose
      await engine.removeSource('mmdvm-1')
      expect(tracker.disposed).toBe(2)
      expect(engine.getSourceClient('mmdvm-1')).toBeUndefined()
    } finally {
      await engine.dispose()
      if ('db' in engine.storage) {
        await (engine.storage as any).db.delete()
      }
    }
  })
})
