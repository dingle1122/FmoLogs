import 'fake-indexeddb/auto'
import { deflateRawSync } from 'node:zlib'
// @ts-expect-error sql.js has no bundled type declarations
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import {
  CoreError,
  QsoEngine,
  type EngineHostHooks,
  type NativeEventsBridge,
  type SourceConfig
} from '@fmologs/qso-core'
import {
  FmoDeviceConfigCapability,
  FmoMessagingCapability,
  FmoSourceClient,
  FmoStationControl,
  WS_READY_STATE,
  createFmoPlugin,
  downloadFmoBackup,
  parseBackupFilenameFromHeaders,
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

    // 再压入一个同 key 排队请求，然后模拟断线 → 活跃与排队请求必须全部立即以 CoreError reject
    const p4 = client.request('qso', 'getDetail', { logId: 3 })
    ws.close()

    await expect(p2).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_WS_DISCONNECTED'
    )
    await expect(p4).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_WS_DISCONNECTED'
    )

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
        return {
          connections: [
            {
              addressId: 'fmo-1',
              currentSpeaker: 'BG5SNAP',
              currentGrid: 'PM00AA',
              history: [{ callsign: 'BG5SNAP', grid: 'PM00AA', startTime: Date.now() - 5000 }],
              serverInfo: { uid: '777', name: '快照中继' }
            }
          ]
        }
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
    // 连接时自动应用初始原生快照（station + history + speaking）
    expect(received).toEqual(['station', 'history', 'speaking'])

    callbacks.status?.('fmo-1', 'connected')
    expect(client.getState().status).toBe('connected')

    callbacks.msg?.(
      'fmo-1',
      '{"type":"qso","subType":"callsign","data":{"callsign":"BD4XYZ","isSpeaking":true}}'
    )
    callbacks.info?.('fmo-1', { uid: '888', name: '原生中继' })

    expect(received).toEqual(['station', 'history', 'speaking', 'speaking', 'station'])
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

        // 4. 构造标准 DEFLATE (method=8) 压缩的 .zip 并验证无损解压导入
        const dbBytes = dbExport.data as Uint8Array
        const compressed = new Uint8Array(deflateRawSync(dbBytes))
        const nameBytes = new TextEncoder().encode('qso_logs.db')
        const lh = new Uint8Array(30)
        const lv = new DataView(lh.buffer)
        lv.setUint32(0, 0x04034b50, true)
        lv.setUint16(4, 20, true)
        lv.setUint16(8, 8, true) // DEFLATE
        lv.setUint32(18, compressed.length, true)
        lv.setUint32(22, dbBytes.length, true)
        lv.setUint16(26, nameBytes.length, true)

        const ch = new Uint8Array(46)
        const cv = new DataView(ch.buffer)
        cv.setUint32(0, 0x02014b50, true)
        cv.setUint16(4, 20, true)
        cv.setUint16(6, 20, true)
        cv.setUint16(10, 8, true) // DEFLATE
        cv.setUint32(20, compressed.length, true)
        cv.setUint32(24, dbBytes.length, true)
        cv.setUint16(28, nameBytes.length, true)
        cv.setUint32(42, 0, true)

        const localTotal = lh.length + nameBytes.length + compressed.length
        const centralTotal = ch.length + nameBytes.length
        const eocd = new Uint8Array(22)
        const ev = new DataView(eocd.buffer)
        ev.setUint32(0, 0x06054b50, true)
        ev.setUint16(8, 1, true)
        ev.setUint16(10, 1, true)
        ev.setUint32(12, centralTotal, true)
        ev.setUint32(16, localTotal, true)

        const deflateZip = new Uint8Array(localTotal + centralTotal + eocd.length)
        let off = 0
        for (const p of [lh, nameBytes, compressed, ch, nameBytes, eocd]) {
          deflateZip.set(p, off)
          off += p.length
        }

        const deflateRes = await engine2.importData('fmo-backup', deflateZip, { nowMs })
        expect(deflateRes.updated).toBe(2)

        // 5. 回归测试：损坏的 DEFLATE 流应抛出 CoreError('ERR_ZIP_INVALID') 且无 UnhandledPromiseRejection
        const corruptedZip = new Uint8Array(deflateZip)
        // 破坏本地数据区中的压缩字节
        corruptedZip[lh.length + nameBytes.length] = 0xff
        corruptedZip[lh.length + nameBytes.length + 1] = 0xff
        let unhandled = false
        const onUnhandled = () => {
          unhandled = true
        }
        process.on('unhandledRejection', onUnhandled)
        try {
          await expect(engine2.importData('fmo-backup', corruptedZip, { nowMs })).rejects.toSatisfy(
            (err: unknown) => err instanceof CoreError && err.code === 'ERR_ZIP_INVALID'
          )
          await new Promise((r) => setTimeout(r, 10))
          expect(unhandled).toBe(false)
        } finally {
          process.off('unhandledRejection', onUnhandled)
        }
      } finally {
        await engine2.dispose()
        if ('db' in engine2.storage) await (engine2.storage as any).db.delete()
      }
    } finally {
      await engine.dispose()
      if ('db' in engine.storage) await (engine.storage as any).db.delete()
    }
  })

  it('Web 模式 /events 粘包帧、台站/消息/设备配置能力复用单 /ws 连接', async () => {
    const sockets: MockWebSocket[] = []
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        sockets.push(ws)
        return ws
      },
      serverInfoPollIntervalMs: 60_000
    })

    const realtimeKinds: string[] = []
    client.onRealtimeEvent((ev) => realtimeKinds.push(ev.kind))

    await client.connect()
    const eventsWs = sockets.find((s) => s.url.endsWith('/events'))!
    expect(eventsWs).toBeDefined()
    eventsWs.open()

    // 收到粘包帧（真实 FMO message:summary 含 messageId/from/timestamp/isRead）
    eventsWs.receive(
      '{"type":"qso","subType":"callsign","data":{"callsign":"BG5AAA","isSpeaking":true}}{"type":"message","subType":"summary","data":{"messageId":99,"from":"BD4XYZ","timestamp":1760000000,"isRead":false}}'
    )
    expect(realtimeKinds).toEqual(['speaking', 'messageSummary'])

    // 复用同一个 /ws 连接调用台站、真实消息协议与 ui:getScreenMode
    const stationCap = new FmoStationControl(client)
    const msgCap = new FmoMessagingCapability(client)
    const cfgCap = new FmoDeviceConfigCapability(client)

    const pList = stationCap.getStationList(0, 10)
    const pMsg = msgCap.sendMessage('bd4xyz', 7, 'hello')
    const pRead = msgCap.setRead(99)
    const pScreen = cfgCap.getScreenMode()

    await Promise.resolve()
    const rpcWs = sockets.find((s) => s.url.endsWith('/ws'))!
    expect(rpcWs).toBeDefined()
    rpcWs.open()
    await Promise.resolve()
    await Promise.resolve()

    // 校验发出的协议字段严格符合真实 FMO 协议
    expect(
      rpcWs.sent.some((s) => s.includes('"callsign":"BD4XYZ"') && s.includes('"ssid":7'))
    ).toBe(true)
    expect(
      rpcWs.sent.some((s) => s.includes('"subType":"setRead"') && s.includes('"messageId":99'))
    ).toBe(true)
    expect(
      rpcWs.sent.some((s) => s.includes('"type":"ui"') && s.includes('"subType":"getScreenMode"'))
    ).toBe(true)

    // 响应轮询触发的 station:getCurrent → 应发出 station 实时事件
    rpcWs.receive({
      type: 'station',
      subType: 'getCurrentResponse',
      code: 0,
      data: { uid: 1, name: 'S1' }
    })
    rpcWs.receive({
      type: 'station',
      subType: 'getListResponse',
      code: 0,
      data: { list: [{ uid: 1, name: 'S1' }] }
    })
    rpcWs.receive({ type: 'message', subType: 'sendResponse', code: 0, data: { ok: true } })
    rpcWs.receive({ type: 'message', subType: 'setReadResponse', code: 0, data: { result: 0 } })
    rpcWs.receive({ type: 'ui', subType: 'getScreenModeResponse', code: 0, data: { mode: 1 } })

    expect(await pList).toEqual({ list: [{ uid: 1, name: 'S1' }] })
    expect(await pMsg).toEqual({ ok: true })
    expect(await pRead).toEqual({ result: 0 })
    expect(await pScreen).toEqual({ mode: 1 })
    expect(realtimeKinds).toContain('station')

    await client.dispose()
  })

  it('回归测试：RPC 握手期调用 disconnect() 立即 reject，不悬挂至超时', async () => {
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => new MockWebSocket(url), // 永不 open
      connectTimeoutMs: 10_000
    })

    const reqPromise = client.request('user', 'getInfo', {})
    await Promise.resolve()
    const t0 = Date.now()
    await client.disconnect()

    await expect(reqPromise).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_WS_DISCONNECTED'
    )
    expect(Date.now() - t0).toBeLessThan(500)
    await client.dispose()
  })

  it('downloadFmoBackup 支持新固件等待 qso:progress(100%) 后下载，以及老固件 405 自动回退', async () => {
    expect(
      parseBackupFilenameFromHeaders({
        'content-disposition': "attachment; filename*=UTF-8''fmo_2025.zip"
      })
    ).toBe('fmo_2025.zip')

    // 1. 新固件异步导出：必须等到 qso:progress percent=100 才触发 downloadBinary
    const sockets: MockWebSocket[] = []
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        sockets.push(ws)
        return ws
      },
      serverInfoPollIntervalMs: 60_000
    })
    await client.connect()
    const eventsWs = sockets.find((s) => s.url.endsWith('/events'))!
    eventsWs.open()

    let downloadedAt = 0
    const mockBytes = new Uint8Array([9, 8, 7])
    const asyncHooks: EngineHostHooks = {
      httpFetch: async () => ({ status: 202, ok: true }) as Response,
      downloadBinary: async () => {
        downloadedAt = Date.now()
        return {
          data: mockBytes,
          headers: { 'content-disposition': 'attachment; filename="async.zip"' }
        }
      },
      saveFile: async () => undefined
    }

    const dlPromise = downloadFmoBackup({
      host: '192.168.1.10',
      protocol: 'ws',
      hooks: asyncHooks,
      client
    })

    await Promise.resolve()
    await Promise.resolve()
    // 尚未收到 percent=100 前不应提前下载
    expect(downloadedAt).toBe(0)

    eventsWs.receive({
      type: 'qso',
      subType: 'progress',
      data: { stage: 'export', percent: 100 }
    })

    const asyncRes = await dlPromise
    expect(asyncRes.mode).toBe('async')
    expect(asyncRes.filename).toBe('async.zip')
    expect(downloadedAt).toBeGreaterThan(0)
    await client.dispose()

    // 2. 老固件 405 自动回退直接 GET 下载（即使传入 client 也会立即 cancel 进度监听不泄漏）
    const client2 = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => new MockWebSocket(url),
      serverInfoPollIntervalMs: 60_000
    })
    let listenerAdded = 0
    let listenerRemoved = 0
    const origOnRealtime = client2.onRealtimeEvent.bind(client2)
    client2.onRealtimeEvent = (cb) => {
      listenerAdded++
      const unsub = origOnRealtime(cb)
      return () => {
        listenerRemoved++
        unsub()
      }
    }

    const legacyHooks: EngineHostHooks = {
      httpFetch: async () => ({ status: 405, ok: false }) as Response,
      downloadBinary: async () => ({
        data: mockBytes,
        headers: { 'content-disposition': 'attachment; filename="legacy.db"' }
      }),
      saveFile: async () => undefined
    }

    const res = await downloadFmoBackup({
      host: '192.168.1.10',
      protocol: 'ws',
      hooks: legacyHooks,
      client: client2
    })
    expect(res.mode).toBe('legacy')
    expect(res.filename).toBe('legacy.db')
    expect(res.data).toEqual(mockBytes)
    expect(listenerAdded).toBe(1)
    expect(listenerRemoved).toBe(1)

    // 3. 回归测试：POST 挂起期间提前收到 error 进度且随后 POST 返回 405，不产生 UnhandledPromiseRejection
    const client3Sockets: MockWebSocket[] = []
    const client3 = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        client3Sockets.push(ws)
        return ws
      },
      serverInfoPollIntervalMs: 60_000
    })
    await client3.connect()
    const eventsWs3 = client3Sockets.find((s) => s.url.endsWith('/events'))!
    eventsWs3.open()

    let unhandledCalled = false
    const onUnhandled = () => {
      unhandledCalled = true
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      const raceHooks: EngineHostHooks = {
        httpFetch: async () => {
          eventsWs3.receive({
            type: 'qso',
            subType: 'progress',
            data: { stage: 'export', percent: 10, error: true }
          })
          await new Promise((r) => setTimeout(r, 10))
          return { status: 405, ok: false } as Response
        },
        downloadBinary: async () => ({
          data: mockBytes,
          headers: { 'content-disposition': 'attachment; filename="fallback.db"' }
        }),
        saveFile: async () => undefined
      }
      const raceRes = await downloadFmoBackup({
        host: '192.168.1.10',
        protocol: 'ws',
        hooks: raceHooks,
        client: client3
      })
      await new Promise((r) => setTimeout(r, 10))
      expect(raceRes.mode).toBe('legacy')
      expect(unhandledCalled).toBe(false)
    } finally {
      process.off('unhandledRejection', onUnhandled)
      await client3.dispose()
    }

    await client2.dispose()
  })

  it('pullQsoLogs 正确解包真实 FMO { log: {...} } 嵌套详情并按游标增量停止', async () => {
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        const origSend = ws.send.bind(ws)
        ws.send = (data: string) => {
          origSend(data)
          const req = JSON.parse(data)
          queueMicrotask(() => {
            if (req.type === 'qso' && req.subType === 'getList') {
              ws.receive({
                type: 'qso',
                subType: 'getListResponse',
                code: 0,
                data: {
                  list: [
                    { logId: 102, timestamp: 1759968200 },
                    { logId: 101, timestamp: 1759968100 }
                  ]
                }
              })
            } else if (req.type === 'qso' && req.subType === 'getDetail') {
              // 真实 FMO 设备的 getDetailResponse 把详情包在 data.log 中，freqHz 为百赫兹
              ws.receive({
                type: 'qso',
                subType: 'getDetailResponse',
                code: 0,
                data: {
                  log: {
                    logId: 102,
                    timestamp: 1759968200,
                    fromCallsign: 'BG5ABC',
                    toCallsign: 'BD4REAL',
                    freqHz: 1454500,
                    toComment: '真实协议解包'
                  }
                }
              })
            }
          })
        }
        queueMicrotask(() => ws.open())
        return ws
      }
    })

    const res = await client.pullQsoLogs({
      source: sampleSource,
      cursor: { lastTimestamp: 1759968100 }
    })
    expect(res.records.length).toBe(1)
    expect(res.records[0]?.toCallsign).toBe('BD4REAL')
    expect(res.records[0]?.freqHz).toBe(145450000)
    expect(res.records[0]?.comment).toBe('真实协议解包')
    expect(res.nextCursor).toEqual({ lastTimestamp: 1759968200 })

    await client.dispose()
  })
})
