import 'fake-indexeddb/auto'
// @ts-expect-error sql.js has no bundled type declarations
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import {
  QsoEngine,
  type EngineHostHooks,
  type NativeEventsBridge,
  type SourceConfig
} from '@fmologs/qso-core'
import {
  FmoSourceClient,
  WS_READY_STATE,
  createFmoPlugin,
  splitStickyJsonFrames,
  type MinimalWebSocket
} from '../src/index'

class MockWebSocket implements MinimalWebSocket {
  readyState: number = WS_READY_STATE.CONNECTING
  onopen: ((ev?: unknown) => void) | null = null
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onerror: ((ev?: unknown) => void) | null = null
  onclose: ((ev?: unknown) => void) | null = null
  sent: string[] = []
  closed = false

  constructor(public readonly url: string) {}

  open() {
    this.readyState = WS_READY_STATE.OPEN
    this.onopen?.({})
  }

  receive(payload: unknown) {
    this.onmessage?.({
      data: typeof payload === 'string' ? payload : JSON.stringify(payload)
    })
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.closed = true
    this.readyState = WS_READY_STATE.CLOSED
    this.onclose?.({})
  }
}

const dummyHooks: EngineHostHooks = {
  httpFetch: fetch,
  downloadBinary: async () => ({ data: new Uint8Array(), headers: {} }),
  saveFile: async () => undefined
}

const sampleSource: SourceConfig = {
  id: 'fmo-1',
  type: 'fmo',
  name: '客厅 FMO',
  enabled: true,
  uid: '10086',
  config: { host: '192.168.1.10', protocol: 'ws' },
  createdAt: 1000,
  updatedAt: 1000
}

describe('@fmologs/adapter-fmo 核心行为测试', () => {
  it('/ws RPC 按 ${type}:${subType} 串行排队，且断线时立即 reject 所有 pending 与 queued 请求', async () => {
    const sockets: MockWebSocket[] = []
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        sockets.push(ws)
        return ws
      }
    })

    // 并发发起 2 个同 key (qso:getDetail) 请求和 1 个不同 key (station:getCurrent) 请求
    const p1 = client.request('qso', 'getDetail', { logId: 1 })
    const p2 = client.request('qso', 'getDetail', { logId: 2 })
    const p3 = client.request('station', 'getCurrent', {})

    // 等待微任务让 wsFactory 创建完成
    await Promise.resolve()
    expect(sockets.length).toBe(1)
    const ws = sockets[0]!
    ws.open()
    await Promise.resolve()
    await Promise.resolve()

    // 此时只应发送了第 1 个 qso:getDetail 和 station:getCurrent，第 2 个 qso:getDetail 仍在队列中
    expect(ws.sent.length).toBe(2)
    expect(ws.sent.some((s) => s.includes('"logId":1'))).toBe(true)
    expect(ws.sent.some((s) => s.includes('"logId":2'))).toBe(false)
    expect(ws.sent.some((s) => s.includes('"getCurrent"'))).toBe(true)

    // 响应 station:getCurrent 与第一个 qso:getDetail
    ws.receive({ type: 'station', subType: 'getCurrentResponse', code: 0, data: { name: 'S1' } })
    ws.receive({ type: 'qso', subType: 'getDetailResponse', code: 0, data: { logId: 1 } })

    expect(await p3).toEqual({ name: 'S1' })
    expect(await p1).toEqual({ logId: 1 })

    // 第一个完成后，队列中的第二个自动发出
    await Promise.resolve()
    await Promise.resolve()
    expect(ws.sent.some((s) => s.includes('"logId":2'))).toBe(true)

    // 再压入一个同 key 排队请求，然后模拟断线 → 活跃与排队请求必须全部立即 reject
    const p4 = client.request('qso', 'getDetail', { logId: 3 })
    ws.close()

    await expect(p2).rejects.toThrow('FMO /ws 连接已断开')
    await expect(p4).rejects.toThrow('FMO /ws 连接已断开')

    await client.dispose()
  })

  it('/events 支持拆粘包 }{ 并正确触发实时事件', () => {
    const frames = splitStickyJsonFrames(
      '{"type":"qso","subType":"callsign","data":{"callsign":"BG5ABC"}}{"type":"message","subType":"summary","data":{"unreadCount":3}}'
    )
    expect(frames.length).toBe(2)
    expect(JSON.parse(frames[0]!).subType).toBe('callsign')
    expect(JSON.parse(frames[1]!).data.unreadCount).toBe(3)
  })

  it('Android 被动代理模式：镜像原生事件与状态，零 JS WebSocket 且禁用 station:getCurrent 轮询', async () => {
    const sockets: MockWebSocket[] = []
    const callbacks: {
      status?: (id: string, status: string) => void
      msg?: (id: string, data: string) => void
      info?: (id: string, info: unknown) => void
    } = {}
    let connectCalled = false

    const nativeBridge: NativeEventsBridge = {
      isNativeManaged: true,
      async connect() {
        connectCalled = true
      },
      async disconnect() {},
      async setPrimary() {},
      async getSnapshot() {
        return { connections: [] }
      },
      async refreshServerInfo() {},
      onMessage(cb) {
        callbacks.msg = cb
        return () => {}
      },
      onStatus(cb) {
        callbacks.status = cb
        return () => {}
      },
      onServerInfo(cb) {
        callbacks.info = cb
        return () => {}
      }
    }

    const client = new FmoSourceClient(
      sampleSource,
      { ...dummyHooks, nativeEventsBridge: nativeBridge },
      {
        wsFactory: (url) => {
          const ws = new MockWebSocket(url)
          sockets.push(ws)
          return ws
        }
      }
    )

    const received: string[] = []
    client.onRealtimeEvent((ev) => received.push(ev.kind))

    await client.connect()
    expect(connectCalled).toBe(true)
    expect(sockets.length).toBe(0) // 绝不创建 JS WebSocket

    callbacks.status?.('fmo-1', 'connected')
    expect(client.getState().status).toBe('connected')

    callbacks.msg?.(
      'fmo-1',
      '{"type":"qso","subType":"callsign","data":{"callsign":"BD4XYZ","isSpeaking":true}}'
    )
    callbacks.info?.('fmo-1', { uid: '888', name: '原生中继' })

    expect(received).toEqual(['speaking', 'station'])
    expect(sockets.length).toBe(0) // 仍无任何轮询 WS

    await client.dispose()
  })

  it('FMO 备份 .db 与分片 .zip 双向编解码（百赫兹 <-> 标准 Hz 无损往返）', async () => {
    const sql = await initSqlJs()
    const engine = new QsoEngine({ dbName: `fmo_backup_${Date.now()}` })
    engine.use(createFmoPlugin({ loadSqlJs: async () => sql }))

    const nowMs = 1760000000 * 1000
    try {
      await engine.ingest(
        [
          {
            timestamp: 1759968100,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4AAA',
            fromGrid: 'PM00AA',
            toGrid: 'OM89BB',
            freqHz: 145450000,
            mode: 'FMO',
            relayName: '杭州中继',
            relayAdmin: 'BG5ADM',
            comment: '测试备份 1'
          },
          {
            timestamp: 1759968200,
            fromCallsign: 'BG5ABC',
            toCallsign: 'BD4BBB',
            freqHz: 438500000,
            mode: 'FMO',
            relayName: '上海中继',
            comment: '测试备份 2'
          }
        ],
        { sourceType: 'fmo', sourceUid: 'dev-1', nowMs, nowSeconds: Math.floor(nowMs / 1000) }
      )

      // 1. 导出单 .db 并验证往返
      const dbExport = await engine.exportService.run('fmo-db')
      expect(dbExport.recordCount).toBe(2)
      expect(dbExport.data).toBeInstanceOf(Uint8Array)

      // 2. 导出分片 .zip（每分片 1 条，应生成 2 个 .db 分片）
      const zipExport = await engine.exportService.run('fmo-zip', {}, { shardSize: 1 })
      expect(zipExport.recordCount).toBe(2)
      expect(zipExport.data).toBeInstanceOf(Uint8Array)

      // 3. 在全新引擎中导入 .zip 还原，校验频率与中文备注无损
      const engine2 = new QsoEngine({ dbName: `fmo_backup_restore_${Date.now()}` })
      engine2.use(createFmoPlugin({ loadSqlJs: async () => sql }))
      try {
        const importRes = await engine2.importData('fmo-backup', zipExport.data, { nowMs })
        expect(importRes.inserted).toBe(2)
        const restored = await engine2.storage.queryAllForExport({})
        expect(restored.length).toBe(2)
        const r1 = restored.find((r) => r.toCallsign === 'BD4AAA')
        const r2 = restored.find((r) => r.toCallsign === 'BD4BBB')
        expect(r1?.freqHz).toBe(145450000)
        expect(r1?.comment).toBe('测试备份 1')
        expect(r2?.freqHz).toBe(438500000)
      } finally {
        await engine2.dispose()
        if ('db' in engine2.storage) await (engine2.storage as any).db.delete()
      }
    } finally {
      await engine.dispose()
      if ('db' in engine.storage) await (engine.storage as any).db.delete()
    }
  })
})
