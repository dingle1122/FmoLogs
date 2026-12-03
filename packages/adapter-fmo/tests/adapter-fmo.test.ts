import 'fake-indexeddb/auto'
import { crc32 as zlibCrc32, deflateRawSync } from 'node:zlib'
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
  createStoreZip,
  decodeFmoSqliteDb,
  downloadFmoBackup,
  encodeFmoSqliteDb,
  extractZipEntries,
  isZipBuffer,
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
        const checksum = zlibCrc32(dbBytes) >>> 0
        const nameBytes = new TextEncoder().encode('qso_logs.db')
        const lh = new Uint8Array(30)
        const lv = new DataView(lh.buffer)
        lv.setUint32(0, 0x04034b50, true)
        lv.setUint16(4, 20, true)
        lv.setUint16(8, 8, true) // DEFLATE
        lv.setUint32(14, checksum, true)
        lv.setUint32(18, compressed.length, true)
        lv.setUint32(22, dbBytes.length, true)
        lv.setUint16(26, nameBytes.length, true)

        const ch = new Uint8Array(46)
        const cv = new DataView(ch.buffer)
        cv.setUint32(0, 0x02014b50, true)
        cv.setUint16(4, 20, true)
        cv.setUint16(6, 20, true)
        cv.setUint16(10, 8, true) // DEFLATE
        cv.setUint32(16, checksum, true)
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
                    { logId: 101, timestamp: 1759968100 },
                    { logId: 100, timestamp: 1759968099 }
                  ]
                }
              })
            } else if (req.type === 'qso' && req.subType === 'getDetail') {
              // 真实 FMO 设备的 getDetailResponse 把详情包在 data.log 中，freqHz 为百赫兹
              const logId = req.data?.logId
              ws.receive({
                type: 'qso',
                subType: 'getDetailResponse',
                code: 0,
                data: {
                  log: {
                    logId,
                    timestamp: logId === 102 ? 1759968200 : 1759968100,
                    fromCallsign: 'BG5ABC',
                    toCallsign: logId === 102 ? 'BD4REAL' : 'BD4SAME',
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
    // summaryTs < lastTimestamp 才停止，同秒 (1759968100) 会拉取交由去重处理，1759968099 停止
    expect(res.records.length).toBe(2)
    expect(res.records[0]?.toCallsign).toBe('BD4REAL')
    expect(res.records[0]?.freqHz).toBe(145450000)
    expect(res.records[0]?.comment).toBe('真实协议解包')
    expect(res.records[1]?.toCallsign).toBe('BD4SAME')
    expect(res.nextCursor).toEqual({ lastTimestamp: 1759968200 })

    await client.dispose()
  })

  it('10. zipCodec 防 Zip Bomb/CRC32/魔数/EOCD 校验，backupDownload 文件名净化，fmoBackupCodec 事务与防污染', async () => {
    // 魔数精确校验
    expect(isZipBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true)
    expect(isZipBuffer(new Uint8Array([0x50, 0x4b, 0x05, 0x06]))).toBe(true)
    expect(isZipBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x06]))).toBe(false)
    expect(isZipBuffer(new Uint8Array([0x50, 0x4b, 0x05, 0x04]))).toBe(false)

    // STORE zip CRC32 篡改校验 & 大小上限保护
    const validZip = createStoreZip([
      { name: 'a.txt', data: new TextEncoder().encode('hello world') }
    ])
    const extracted = await extractZipEntries(validZip)
    expect(extracted.length).toBe(1)

    await expect(extractZipEntries(validZip, { maxEntryBytes: 5 })).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_ZIP_INVALID'
    )

    // 篡改 EOCD 后的尾部垃圾字节，EOCD 注释长度不匹配应拒绝
    const trailingGarbage = new Uint8Array(validZip.length + 4)
    trailingGarbage.set(validZip, 0)
    await expect(extractZipEntries(trailingGarbage)).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_ZIP_INVALID'
    )

    // 篡改数据区字节触发 CRC32 校验失败
    const badCrcZip = new Uint8Array(validZip)
    badCrcZip[30 + 5] = badCrcZip[30 + 5]! ^ 0xff
    await expect(extractZipEntries(badCrcZip)).rejects.toSatisfy(
      (err: unknown) => err instanceof CoreError && err.code === 'ERR_ZIP_INVALID'
    )

    // 文件名净化
    expect(
      parseBackupFilenameFromHeaders({
        'content-disposition': 'attachment; filename="../../etc/passwd"'
      })
    ).toBe('passwd')
    expect(
      parseBackupFilenameFromHeaders({
        'content-disposition': 'attachment; filename="..\\..\\evil.db"'
      })
    ).toBe('evil.db')
    expect(
      parseBackupFilenameFromHeaders({ 'content-disposition': 'attachment; filename=".."' })
    ).toBe('fmo-backup.db')
    expect(
      parseBackupFilenameFromHeaders({
        'content-disposition': "attachment; filename*=UTF-8''dir%2Fsub%2Fclean%0D%0A.db"
      })
    ).toBe('clean.db')

    // encodeFmoSqliteDb 使用事务，decodeFmoSqliteDb 防止 __proto__ 列名污染
    const ranSqls: string[] = []
    const fakeSql = {
      Database: class {
        run(sql: string) {
          ranSqls.push(sql.trim())
        }
        exec(sql: string) {
          if (sql.includes('sqlite_master')) return [{ columns: ['name'], values: [['qso_logs']] }]
          return [
            {
              columns: ['__proto__', 'timestamp', 'fromCallsign', 'toCallsign'],
              values: [[{ polluted: true }, 1759968100, 'BG5ABC', 'BD4XYZ']]
            }
          ]
        }
        export() {
          return new Uint8Array([1, 2, 3])
        }
        close() {}
      }
    }
    encodeFmoSqliteDb(fakeSql, [])
    expect(ranSqls).toContain('BEGIN TRANSACTION')
    expect(ranSqls).toContain('COMMIT')

    const decoded = decodeFmoSqliteDb(fakeSql, new Uint8Array([1, 2, 3]))
    expect(decoded.length).toBe(1)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('11. FmoSourceClient connect 不降级、RPC onerror 清理、pullQsoLogs 游标保护、台站分页去重与 messageSummary 毫秒统一', async () => {
    const sockets: MockWebSocket[] = []
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        sockets.push(ws)
        return ws
      }
    })

    // connect() 在 eventsSocket 已 OPEN 时保持 connected 不降级
    await client.connect()
    const eventsWs = sockets[0]!
    eventsWs.open()
    expect(client.getState().status).toBe('connected')
    const statuses: string[] = []
    client.onStateChange((s) => statuses.push(s.status))
    await client.connect()
    expect(client.getState().status).toBe('connected')
    expect(statuses).not.toContain('connecting')

    // realtime:messageSummary 秒级时间戳自动转毫秒
    const receivedMsgs: Array<{ timestamp: number }> = []
    client.onRealtimeEvent((ev) => {
      if (ev.kind === 'messageSummary') receivedMsgs.push({ timestamp: ev.timestamp })
    })
    eventsWs.receive({
      type: 'message',
      subType: 'summary',
      data: { messageId: 1, timestamp: 1759968100 }
    })
    eventsWs.receive({
      type: 'message',
      subType: 'summary',
      data: { messageId: 2, timestamp: 1759968100123 }
    })
    expect(receivedMsgs).toEqual([{ timestamp: 1759968100000 }, { timestamp: 1759968100123 }])

    await client.dispose()

    // pullQsoLogs: getDetail 失败时不推进游标越过最早失败时间戳，且重复页去重不死循环
    let pullListCalls = 0
    const pullClient = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url) => {
        const ws = new MockWebSocket(url)
        const origSend = ws.send.bind(ws)
        ws.send = (data: string) => {
          origSend(data)
          const req = JSON.parse(data)
          queueMicrotask(() => {
            if (req.type === 'qso' && req.subType === 'getList') {
              pullListCalls++
              ws.receive({
                type: 'qso',
                subType: 'getListResponse',
                code: 0,
                data: {
                  list: [
                    { logId: 202, timestamp: 1759968300 },
                    { logId: 201, timestamp: 1759968200 }
                  ]
                }
              })
            } else if (req.type === 'qso' && req.subType === 'getDetail') {
              if (req.data?.logId === 201) {
                ws.receive({
                  type: 'qso',
                  subType: 'getDetailResponse',
                  code: 500,
                  data: null
                })
              } else {
                ws.receive({
                  type: 'qso',
                  subType: 'getDetailResponse',
                  code: 0,
                  data: {
                    log: {
                      logId: 202,
                      timestamp: 1759968300,
                      fromCallsign: 'BG5ABC',
                      toCallsign: 'BD4OK',
                      freqHz: 1454500
                    }
                  }
                })
              }
            } else if (
              req.type === 'station' &&
              (req.subType === 'getListRange' || req.subType === 'getPinnedList')
            ) {
              // 模拟设备不断返回满页重复台站，验证去重后立即终止不死循环
              const count = req.data?.count ?? 20
              const repeated = Array.from({ length: count }, (_, idx) => ({
                uid: idx + 1,
                name: `ST-${idx + 1}`
              }))
              ws.receive({
                type: 'station',
                subType:
                  req.subType === 'getListRange' ? 'getListResponse' : 'getPinnedListResponse',
                code: 0,
                data: { list: repeated }
              })
            }
          })
        }
        queueMicrotask(() => ws.open())
        return ws
      }
    })

    const pullRes = await pullClient.pullQsoLogs({
      source: sampleSource,
      cursor: { lastTimestamp: 1759968100 }
    })
    expect(pullListCalls).toBe(1)
    expect(pullRes.records.length).toBe(1)
    // logId 202 (1759968300) 成功，但 logId 201 (1759968200) 失败，游标不得越过 1759968200
    expect(pullRes.nextCursor).toEqual({ lastTimestamp: 1759968200 })

    const stations = await pullClient.stationControl.getAllStations()
    expect(stations.length).toBe(20)
    const pinned = await pullClient.stationControl.getPinnedStations()
    expect(pinned.length).toBe(10)

    await pullClient.dispose()
  })

  it('RPC wsFactory 同步抛错返回真实 CoreError，且 RPC 超时后重置连接避免响应错位', async () => {
    // 1. wsFactory 同步抛错不应触发 timer TDZ ReferenceError
    const failingClient = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: () => {
        throw new Error('ws-sync-boom')
      }
    })
    await expect(failingClient.connectRpc()).rejects.toThrow('ws-sync-boom')
    await failingClient.dispose()

    // 2. RPC 超时后重置 /ws 连接，旧连接上迟到的响应不得错配给新请求
    const rpcSockets: MockWebSocket[] = []
    const client = new FmoSourceClient(sampleSource, dummyHooks, {
      wsFactory: (url: string) => {
        const ws = new MockWebSocket(url)
        rpcSockets.push(ws)
        const sockIndex = rpcSockets.length
        const origSend = ws.send.bind(ws)
        ws.send = (raw: string) => {
          origSend(raw)
          const req = JSON.parse(raw)
          if (sockIndex === 1) {
            // 第一次连接故意不响应，触发超时；稍后再模拟迟到响应
            setTimeout(() => {
              ws.receive({
                type: req.type,
                subType: `${req.subType}Response`,
                code: 0,
                data: { logId: 101, stale: true }
              })
            }, 80)
          } else {
            // 重建后的第二条连接正常返回新请求的响应
            queueMicrotask(() => {
              ws.receive({
                type: req.type,
                subType: `${req.subType}Response`,
                code: 0,
                data: { logId: req.data.logId, stale: false }
              })
            })
          }
        }
        queueMicrotask(() => ws.open())
        return ws
      }
    })

    await expect(client.request('qso', 'getDetail', { logId: 101 }, 40)).rejects.toThrow(
      'ERR_WS_RPC_TIMEOUT'
    )
    expect(rpcSockets.length).toBe(1)
    expect(rpcSockets[0]!.readyState).toBe(3) // 旧连接已被关闭重置

    const nextRes = await client.request<{ logId: number; stale: boolean }>(
      'qso',
      'getDetail',
      { logId: 102 },
      200
    )
    expect(rpcSockets.length).toBe(2) // 已重建新连接
    expect(nextRes).toEqual({ logId: 102, stale: false })

    await client.dispose()
  })
})
