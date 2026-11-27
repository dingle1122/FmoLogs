import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { MemoryKeyValueStorage } from '@fmologs/app-data'
import type { EngineHostHooks, LegacyDbReader } from '@fmologs/qso-core'
import {
  createBridgeContext,
  getUtcDateRangePreset,
  useQsoLogs,
  useQsoStats,
  useRealtimeSpeaking
} from './index'

const testHooks: EngineHostHooks = {
  httpFetch: fetch,
  downloadBinary: async () => ({ data: new Uint8Array(), headers: {} }),
  saveFile: async () => undefined
}

describe('src/bridge 桥接层（迁移、多地址无缝切换、UTC 筛选、实时发言）', () => {
  it('旧库自动迁移无损跑通，自动恢复 ViewScope，且多地址切换无需重载页面', async () => {
    const kv = new MemoryKeyValueStorage()
    const bridge = createBridgeContext({
      dbName: `bridge_test_${Date.now()}`,
      kvStorage: kv,
      hooks: testHooks,
      bindLifecycleProbes: false
    })

    const fixedNowSeconds = 1760000000 // 2025-10-09 08:53:20 UTC
    const mockReader: LegacyDbReader = {
      async readLegacyLogs() {
        return [
          {
            storeCallsign: 'BG5ABC',
            records: [
              {
                timestamp: 1759968100, // 2025-10-09 00:01:40 UTC
                fromCallsign: 'BG5ABC',
                toCallsign: 'BD4AAA',
                freqHz: 1454500,
                toComment: 'FMO-1 通联'
              }
            ]
          },
          {
            storeCallsign: 'BH1ZZZ',
            records: [
              {
                timestamp: 1759968200, // 2025-10-09 00:03:20 UTC
                fromCallsign: 'BH1ZZZ',
                toCallsign: 'BD4BBB',
                freqHz: 4385000,
                toComment: 'FMO-2 通联'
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
              name: '设备 1',
              host: '192.168.1.10',
              protocol: 'ws',
              userInfo: { callsign: 'BG5ABC', uid: 101 }
            },
            {
              id: 'addr-2',
              name: '设备 2',
              host: '192.168.1.11',
              protocol: 'ws',
              userInfo: { callsign: 'BH1ZZZ', uid: 102 }
            }
          ],
          activeId: 'addr-1',
          selectedIds: ['addr-1'],
          multiSelectMode: false
        }
      }
    }

    try {
      await bridge.init({
        reader: mockReader,
        nowMs: () => fixedNowSeconds * 1000
      })

      expect(bridge.initialized.value).toBe(true)
      expect(bridge.migrationState.status).toBe('done')
      expect(bridge.sources.value.length).toBe(2)
      expect(bridge.viewScope.state.primarySourceId).toBe('addr-1')
      expect(bridge.viewScope.activeQueryCallsigns.value).toEqual(['BG5ABC'])

      const logs = useQsoLogs(bridge)
      const stats = useQsoStats(bridge)
      await logs.refresh()
      await stats.refresh(fixedNowSeconds)
      expect(logs.result.value.total).toBe(1)
      expect(logs.result.value.items[0]?.toCallsign).toBe('BD4AAA')
      expect(logs.result.value.items[0]?.freqHz).toBe(145450000)
      expect(stats.stats.value?.totalCount).toBe(1)

      // 切换到多地址聚合视图（无任何 reload）
      await bridge.viewScope.setMultiSelectMode(true)
      await bridge.viewScope.setSelectedSources(['addr-1', 'addr-2'])
      await logs.refresh()
      await stats.refresh(fixedNowSeconds)
      expect(logs.result.value.total).toBe(2)
      expect(stats.stats.value?.totalCount).toBe(2)

      // 切换主设备至 addr-2（单选模式）
      await bridge.viewScope.setMultiSelectMode(false)
      await bridge.viewScope.setPrimarySource('addr-2')
      await logs.refresh()
      expect(logs.result.value.total).toBe(1)
      expect(logs.result.value.items[0]?.toCallsign).toBe('BD4BBB')

      // 实时发言事件响应式更新并自动持久化到 appData.speakingHistory
      const speaking = useRealtimeSpeaking(bridge)
      const nowMs = Date.now()
      bridge.engine.events.emit('realtime:speaking', {
        sourceId: 'addr-2',
        callsign: 'bd4bbb',
        isSpeaking: true,
        grid: 'OM89BB',
        timestamp: nowMs
      })
      expect(speaking.currentPrimarySpeaking.value?.callsign).toBe('BD4BBB')
      expect(speaking.primaryHistory.value.length).toBe(1)
      speaking.dispose()

      // 等待异步持久化完成后，验证持久化写入及新实例启动水合
      await Promise.resolve()
      await Promise.resolve()
      const savedHistory = await bridge.appData.speakingHistory.load('addr-2', nowMs)
      expect(savedHistory.length).toBe(1)
      expect(savedHistory[0]?.callsign).toBe('BD4BBB')

      // 模拟页面刷新：新建 BridgeContext 共用同一 db 与 kv，init() 应自动水合 1h 历史
      const dbName = (bridge.engine.storage as any).db.name as string
      await bridge.dispose()

      const bridge2 = createBridgeContext({
        dbName,
        kvStorage: kv,
        hooks: testHooks,
        bindLifecycleProbes: false
      })
      try {
        await bridge2.init()
        expect(bridge2.engine.speaking.getHistory('addr-2', nowMs)[0]?.callsign).toBe('BD4BBB')
      } finally {
        await bridge2.dispose()
        if ('db' in bridge2.engine.storage) {
          await (bridge2.engine.storage as any).db.delete()
        }
      }
    } finally {
      await bridge.dispose().catch(() => {})
      if ('db' in bridge.engine.storage) {
        await (bridge.engine.storage as any).db.delete().catch(() => {})
      }
    }
  })

  it('UTC 快捷筛选修正：UTC+8 凌晨 02:00（UTC 前一日 18:00）仍准确按 UTC 日期筛选', () => {
    // 2025-10-08 18:00:00 UTC（在 UTC+8 是 2025-10-09 02:00:00）
    const utcEvening = Math.floor(Date.UTC(2025, 9, 8, 18, 0, 0) / 1000)
    expect(getUtcDateRangePreset('today', utcEvening)).toEqual({
      startUtcDate: '2025-10-08',
      endUtcDate: '2025-10-08'
    })
    expect(getUtcDateRangePreset('yesterday', utcEvening)).toEqual({
      startUtcDate: '2025-10-07',
      endUtcDate: '2025-10-07'
    })
    expect(getUtcDateRangePreset('last7days', utcEvening)).toEqual({
      startUtcDate: '2025-10-02',
      endUtcDate: '2025-10-08'
    })
    expect(getUtcDateRangePreset('thisMonth', utcEvening)).toEqual({
      startUtcDate: '2025-10-01',
      endUtcDate: '2025-10-08'
    })
  })

  it('回归测试：修改数据源配置重建客户端后，实时事件持续送达不断流', async () => {
    const kv = new MemoryKeyValueStorage()
    const createdSockets: Array<{ url: string; onopen?: any; onmessage?: any; close: () => void }> =
      []
    const bridge = createBridgeContext({
      dbName: `bridge_rewire_${Date.now()}`,
      kvStorage: kv,
      hooks: testHooks,
      bindLifecycleProbes: false,
      fmoClientOptions: {
        wsFactory: (url) => {
          const sock: any = {
            readyState: 1,
            url,
            onopen: null,
            onmessage: null,
            onerror: null,
            onclose: null,
            send() {},
            close() {}
          }
          createdSockets.push(sock)
          return sock
        },
        serverInfoPollIntervalMs: 60_000
      }
    })

    try {
      await bridge.init({
        reader: { readLegacyLogs: async () => [], readLegacyAddresses: async () => null }
      })

      await bridge.engine.upsertSource({
        id: 'fmo-r1',
        type: 'fmo',
        name: 'FMO',
        enabled: true,
        config: { host: '192.168.1.10', protocol: 'ws' },
        createdAt: 1000,
        updatedAt: 1000
      })
      await bridge.refreshSources()

      // 修改 host 触发同 sourceId 重建新客户端
      await bridge.engine.upsertSource({
        id: 'fmo-r1',
        type: 'fmo',
        name: 'FMO',
        enabled: true,
        config: { host: '192.168.1.20', protocol: 'ws' },
        createdAt: 1000,
        updatedAt: 2000
      })
      await bridge.refreshSources()

      const received: string[] = []
      bridge.engine.events.on('realtime:speaking', (ev) => received.push(ev.callsign))

      const newClient = bridge.engine.getSourceClient('fmo-r1')!
      await newClient.connect()
      const latestEventsWs = createdSockets
        .filter((s) => s.url.includes('192.168.1.20/events'))
        .pop()!
      latestEventsWs.onopen?.({})
      latestEventsWs.onmessage?.({
        data: JSON.stringify({
          type: 'qso',
          subType: 'callsign',
          data: { callsign: 'BG5REWIRE', isSpeaking: true }
        })
      })

      expect(received).toContain('BG5REWIRE')

      // 验证仅收到独立 qso:history 帧（含 FMO 原生秒级 utcTime）时 primaryHistory 立即响应式更新并换算毫秒
      const speaking = useRealtimeSpeaking(bridge)
      const utcSec = Math.floor(Date.now() / 1000) - 30
      latestEventsWs.onmessage?.({
        data: JSON.stringify({
          type: 'qso',
          subType: 'history',
          data: [{ callsign: 'BD4HIST', utcTime: utcSec }]
        })
      })
      const histItem = speaking.primaryHistory.value.find((i) => i.callsign === 'BD4HIST')
      expect(histItem).toBeDefined()
      expect(histItem?.startedAt).toBe(utcSec * 1000)
      expect(histItem?.lastSeenAt).toBe(utcSec * 1000)
    } finally {
      await bridge.dispose()
      if ('db' in bridge.engine.storage) {
        await (bridge.engine.storage as any).db.delete()
      }
    }
  })
})
