import { describe, expect, it, vi } from 'vitest'
import type { EngineHostHooks, SourceConfig, SourceRealtimeEvent } from '@fmologs/qso-core'
import {
  PassportHttpClient,
  PassportSourceClient,
  buildPassportEndpoints,
  createPassportPlugin,
  isValidPassportCallsign,
  normalizePassportCallsign,
  normalizePassportHost,
  normalizePassportStampRecord,
  parsePassportFreqMhzToHz,
  type PassportInfoResponse
} from '../src/index'

function makeJsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  } as unknown as Response
}

function makeSource(host = '192.168.2.38'): SourceConfig {
  return {
    id: 'passport-1',
    type: 'passport',
    name: 'My Passport',
    enabled: true,
    config: { host, protocol: 'http' },
    createdAt: 1700000000000,
    updatedAt: 1700000000000
  }
}

function makeHooks(httpFetch: typeof fetch): EngineHostHooks {
  return {
    httpFetch,
    downloadBinary: vi.fn(),
    saveFile: vi.fn()
  }
}

const SAMPLE_INFO: PassportInfoResponse = {
  call: 'BH5HSJ',
  grid: 'PM00bd',
  uid: 1845,
  relay: '甘肃御花园',
  online: 41,
  peak: 450,
  relays: [
    { n: 'PASSPORT官方', c: 'BI4TES', on: 0, fav: 1, off: 1, own: 0, can: 1 },
    { n: '甘肃御花园', c: 'BG9JQD', on: 39, fav: 1, off: 0, own: 0, can: 1 },
    { n: '杭州FMO中继', c: 'BH5BSD', on: 10, fav: 0, off: 0, own: 0, can: 1 },
    { n: '重庆火锅（渝）', c: 'BG8LAK', on: 0, fav: 0, off: 0, own: 0, can: 0 }
  ]
}

describe('@fmologs/adapter-passport normalizer', () => {
  it('规范化 host 与 endpoints', () => {
    expect(normalizePassportHost('http://192.168.2.38/api/info')).toBe('192.168.2.38')
    expect(normalizePassportHost(' https://passport.local/ ')).toBe('passport.local')

    const ep = buildPassportEndpoints('http://192.168.2.38/', 'http')
    expect(ep.httpBaseUrl).toBe('http://192.168.2.38')
    expect(ep.infoUrl).toBe('http://192.168.2.38/api/info')
    expect(ep.rollUrl).toBe('http://192.168.2.38/api/roll')
    expect(ep.qsoUrl).toBe('http://192.168.2.38/api/qso')
    expect(ep.stampsUrl).toBe('http://192.168.2.38/api/stamps')
    expect(ep.relayUrl).toBe('http://192.168.2.38/api/relay')
    expect(Object.keys(ep).sort()).toEqual(
      ['httpBaseUrl', 'infoUrl', 'qsoUrl', 'relayUrl', 'rollUrl', 'stampsUrl'].sort()
    )
  })

  it('归一化并校验呼号规则', () => {
    expect(normalizePassportCallsign(' p-bi4tes.r ')).toBe('BI4TES')
    expect(normalizePassportCallsign('P.BG1ABC-7')).toBe('BG1ABC')
    expect(normalizePassportCallsign('ba4jkj-12')).toBe('BA4JKJ')
    expect(normalizePassportCallsign('BI4BQD/P')).toBe('BI4BQD')
    expect(normalizePassportCallsign('P/BI4BQD-7')).toBe('BI4BQD')

    expect(isValidPassportCallsign('BI4TES')).toBe(true)
    expect(isValidPassportCallsign('P-BG1ABC-7')).toBe(true)
    expect(isValidPassportCallsign('3W1A')).toBe(true)
    expect(isValidPassportCallsign('AB')).toBe(false)
    expect(isValidPassportCallsign('BI4TE1')).toBe(false)
    expect(isValidPassportCallsign('3ABC')).toBe(false)
    expect(isValidPassportCallsign('ABCDEFGH')).toBe(false)
  })

  it('转换频率字符串与章册记录', () => {
    expect(parsePassportFreqMhzToHz('438.500')).toBe(438_500_000)
    expect(parsePassportFreqMhzToHz('145.550')).toBe(145_550_000)
    expect(parsePassportFreqMhzToHz('')).toBeNull()
    expect(parsePassportFreqMhzToHz('invalid')).toBeNull()

    const qso = normalizePassportStampRecord(
      { c: 'bg5jah', t: 2, f: 1795449600, l: 1795526760 },
      { call: 'bh5hsj', grid: 'PM00bd' }
    )
    expect(qso.fromCallsign).toBe('BH5HSJ')
    expect(qso.toCallsign).toBe('BG5JAH')
    expect(qso.fromGrid).toBe('PM00bd')
    expect(qso.timestamp).toBe(1795526760)
    expect(qso.mode).toBe('PASSPORT')
    expect(qso.rawExt).toEqual({
      passportStamp: { count: 2, firstTimestamp: 1795449600, lastTimestamp: 1795526760 }
    })
  })
})

describe('PassportHttpClient', () => {
  it('串行队列保证单 socket 设备同一时刻最多 1 个在途请求', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const mockFetch = vi.fn(async () => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 15))
      inFlight--
      return makeJsonResponse(SAMPLE_INFO)
    }) as unknown as typeof fetch

    const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch)
    await Promise.all([client.getInfo(), client.getInfo(), client.getInfo()])

    expect(maxInFlight).toBe(1)
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it('解析 /api/info 的 uid 与 /api/stamps 首页 style 全量映射', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/info')) {
        return makeJsonResponse({ ...SAMPLE_INFO, uid: 1845 })
      }
      if (url.includes('/api/stamps?off=0')) {
        return makeJsonResponse({
          total: 2,
          page: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
          style: [
            { c: ' bg5jah ', id: ' p001 ' },
            { c: 'BG3HIT', id: 'G008' }
          ]
        })
      }
      if (url.includes('/api/stamps?off=1')) {
        return makeJsonResponse({
          total: 2,
          page: [{ c: 'BG3HIT', t: 1, f: 1795449600, l: 1795526940 }]
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch)
    await expect(client.getInfo()).resolves.toMatchObject({ uid: 1845, call: 'BH5HSJ' })

    const res = await client.getAllStamps({ pageSize: 1 })
    expect(res.total).toBe(2)
    expect(res.items.map((i) => i.c)).toEqual(['BG5JAH', 'BG3HIT'])
    expect(res.styles).toEqual([
      { c: 'BG5JAH', id: 'P001' },
      { c: 'BG3HIT', id: 'G008' }
    ])
  })

  it('getInfo 对异常 uid 归一化为 0，且 getAllStamps 首页重试后仍捕获 style', async () => {
    let infoIdx = 0
    const uidInputs: unknown[] = [undefined, 'not-a-number', -5]
    let stampsCalls = 0
    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/info')) {
        const uid = uidInputs[infoIdx++]
        return makeJsonResponse({ ...SAMPLE_INFO, uid })
      }
      if (url.includes('/api/stamps?off=0')) {
        stampsCalls++
        if (stampsCalls === 1) {
          return makeJsonResponse({ total: 2, page: [] })
        }
        return makeJsonResponse({
          total: 2,
          page: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
          style: [{ c: 'BG5JAH', id: 'P001' }]
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch, {
      emptyPageRetryDelayMs: 0,
      emptyPageMaxRetries: 2
    })
    await expect(client.getInfo()).resolves.toMatchObject({ uid: 0 })
    await expect(client.getInfo()).resolves.toMatchObject({ uid: 0 })
    await expect(client.getInfo()).resolves.toMatchObject({ uid: 0 })

    const res = await client.getAllStamps({ pageSize: 2 })
    expect(stampsCalls).toBe(2)
    expect(res.total).toBe(2)
    expect(res.items.map((i) => i.c)).toEqual(['BG5JAH'])
    expect(res.styles).toEqual([{ c: 'BG5JAH', id: 'P001' }])
  })

  it('响应体为 HTML 时抛出明确的 API 模式错误提示', async () => {
    const mockFetch = vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          text: async () => '<!DOCTYPE html><html><body>FMO Passport 设置</body></html>'
        }) as unknown as Response
    ) as unknown as typeof fetch

    const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch)
    await expect(client.getInfo()).rejects.toThrow(/HTML.*API mode/i)
  })

  it('stamps 分页与 total > 0 但 page 为空时自动重试', async () => {
    let calls = 0
    const mockFetch = vi.fn(async (url: string) => {
      calls++
      if (calls === 1) {
        expect(url).toContain('/api/stamps?off=0&lim=2')
        return makeJsonResponse({ total: 3, page: [] })
      }
      if (calls === 2) {
        return makeJsonResponse({
          total: 3,
          page: [
            { c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 },
            { c: 'BG3HIT', t: 1, f: 1795449600, l: 1795526940 }
          ]
        })
      }
      expect(url).toContain('/api/stamps?off=2&lim=2')
      return makeJsonResponse({
        total: 3,
        page: [{ c: 'BI4TES', t: 2, f: 1794153600, l: 1795094220 }]
      })
    }) as unknown as typeof fetch

    const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch, {
      emptyPageRetryDelayMs: 0,
      emptyPageMaxRetries: 2
    })
    const progress: Array<[number, number]> = []
    const res = await client.getAllStamps({
      pageSize: 2,
      onProgress: (c, t) => progress.push([c, t])
    })

    expect(res.total).toBe(3)
    expect(res.items.map((i) => i.c)).toEqual(['BG5JAH', 'BG3HIT', 'BI4TES'])
    expect(progress).toEqual([
      [2, 3],
      [3, 3]
    ])
  })
})

describe('PassportSourceClient & Capabilities', () => {
  it('connect 对齐基线、轮询语音事件补齐画像并检测设备重启', async () => {
    let rollStep = 0
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/api/info')) {
        return makeJsonResponse(SAMPLE_INFO)
      }
      if (url.includes('/api/roll')) {
        rollStep++
        if (rollStep === 1) {
          expect(url).toContain('since=999999999')
          return makeJsonResponse({ now: 10000, seq: 50, evt: [] })
        }
        if (rollStep === 2) {
          expect(url).toContain('since=50')
          return makeJsonResponse({
            now: 11000,
            seq: 51,
            evt: [{ s: 51, c: 'BG2IKH', t: 10900 }]
          })
        }
        if (rollStep === 3) {
          expect(url).toContain('since=51')
          return makeJsonResponse({
            now: 12000,
            seq: 52,
            evt: [{ s: 52, c: 'BG2IKH', t: 11900, f: '438.500', r: 'FT-5DR', a: '吉林-长春' }]
          })
        }
        if (rollStep === 4) {
          // 模拟设备重启：seq 倒退且 now 变小
          return makeJsonResponse({
            now: 2000,
            seq: 1,
            evt: [{ s: 1, c: 'BI4TES', t: 1900, f: '145.550' }]
          })
        }
        // 重启后新事件 s=2 应能被正常收到
        expect(url).toContain('since=1')
        return makeJsonResponse({
          now: 3000,
          seq: 2,
          evt: [{ s: 2, c: 'BI4TES', t: 2900, f: '145.550' }]
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: false
    })

    const events: SourceRealtimeEvent[] = []
    client.onRealtimeEvent((ev) => events.push(ev))

    await client.connect()
    expect(client.getState().status).toBe('connected')
    expect(events[0]).toMatchObject({ kind: 'station', name: '甘肃御花园', uid: '1' })

    await client.pollRollOnce()
    expect(client.getRollProfile('BG2IKH')).toEqual({
      callsign: 'BG2IKH',
      freqMhz: undefined,
      freqHz: undefined,
      device: undefined,
      qth: undefined
    })

    await client.pollRollOnce()
    expect(client.getRollProfile('BG2IKH')).toEqual({
      callsign: 'BG2IKH',
      freqMhz: '438.500',
      freqHz: 438_500_000,
      device: 'FT-5DR',
      qth: '吉林-长春'
    })

    // 设备重启后 seq=1 对齐，后续 s=2 正常收到，不再卡死在旧 since=52
    await client.pollRollOnce()
    await client.pollRollOnce()
    const speakingEvents = events.filter((e) => e.kind === 'speaking')
    expect(speakingEvents.length).toBe(3)
    expect(speakingEvents[2]).toMatchObject({ kind: 'speaking', callsign: 'BI4TES' })

    await client.dispose()
  })

  it('stationControl 不映射收藏列表、拒绝不可连中继与上下切换', async () => {
    const switched: number[] = []
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/relay') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { idx: number }
        switched.push(body.idx)
        return makeJsonResponse({ ok: true, idx: body.idx, async: true })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: false
    })

    const all = await client.stationControl.getAllStations()
    expect(all.map((s) => ({ uid: s.uid, name: s.name }))).toEqual([
      { uid: 0, name: 'PASSPORT官方' },
      { uid: 1, name: '甘肃御花园' },
      { uid: 2, name: '杭州FMO中继' }
    ])

    const pinned = await client.stationControl.getPinnedStations()
    expect(pinned).toEqual([])

    const current = await client.stationControl.getCurrentStation()
    expect(current?.uid).toBe(1)

    await expect(client.stationControl.setCurrentStation(3)).rejects.toThrow(/not connectable/)
    await client.stationControl.setCurrentStation(2)
    await client.stationControl.nextStation()
    await client.stationControl.prevStation()

    expect(switched).toEqual([2, 2, 0])
    await client.dispose()
  })

  it('pullQsoLogs 拉取章册并生成标准 RawQsoInput，且插件注册工厂类型 passport', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/stamps')) {
        return makeJsonResponse({
          total: 1,
          page: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }]
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const plugin = createPassportPlugin({ clientOptions: { autoPoll: false } })
    let registeredType = ''
    let createdClient: PassportSourceClient | null = null
    plugin.register({
      registerDedupPolicy: vi.fn(),
      registerExporter: vi.fn(),
      registerImporter: vi.fn(),
      registerSourceClientFactory(factory) {
        registeredType = factory.type
        createdClient = factory.create(makeSource(), makeHooks(mockFetch)) as PassportSourceClient
      }
    })

    expect(registeredType).toBe('passport')
    expect(createdClient).toBeInstanceOf(PassportSourceClient)

    const pullRes = await createdClient!.pullQsoLogs({ source: makeSource() })
    expect(pullRes.sourceUid).toBe('BH5HSJ')
    expect(pullRes.records).toHaveLength(1)
    expect(pullRes.records[0]?.toCallsign).toBe('BG5JAH')

    await createdClient!.dispose()
  })

  it('roll 轮询支持动态退避、有事件立即恢复最快间隔与异常退避', async () => {
    let mode: 'empty' | 'event' | 'error' = 'empty'
    let seq = 10
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll')) {
        if (url.includes('since=999999999')) {
          return makeJsonResponse({ now: 1000, seq, evt: [] })
        }
        if (mode === 'error') {
          throw new Error('network down')
        }
        if (mode === 'event') {
          seq++
          return makeJsonResponse({
            now: 1000 + seq * 1000,
            seq,
            evt: [{ s: seq, c: 'BG2IKH', t: 1000 + seq * 1000 }]
          })
        }
        return makeJsonResponse({ now: 1000 + seq * 1000, seq, evt: [] })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: false,
      rollPollIntervalMs: 1000,
      rollPollMaxIntervalMs: 5000,
      rollIdleGracePolls: 2,
      rollErrorMaxIntervalMs: 10000
    })

    await client.connect()
    expect(client.getCurrentRollIntervalMs()).toBe(1000)

    // 宽限期内（2 次空轮询）维持 1000ms
    await client.pollRollOnce()
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(1000)

    // 超出宽限期后阶梯退避：2000 -> 3000 -> 4000 -> 5000（封顶）
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(2000)
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(3000)
    await client.pollRollOnce()
    await client.pollRollOnce()
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(5000)

    // 一旦有新语音事件，立即恢复 1000ms
    mode = 'event'
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(1000)

    // 异常/断线时指数退避，最高 10000ms
    mode = 'error'
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(2000)
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(4000)
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(8000)
    await client.pollRollOnce()
    expect(client.getCurrentRollIntervalMs()).toBe(10000)

    await client.dispose()
  })

  it('语音事件解析 g 网格字段，并通过 /api/qso 盖章事件流同步轮询并推送 stamp 事件', async () => {
    let rollSeq = 10
    let qsoSeq = 0
    let emitRollEvent = true
    let emitQsoEvent = false
    let qsoPollCount = 0
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll?since=999999999')) {
        return makeJsonResponse({ now: 10000, seq: rollSeq, evt: [] })
      }
      if (url.includes('/api/roll')) {
        if (emitRollEvent) {
          emitRollEvent = false
          rollSeq++
          return makeJsonResponse({
            now: 12000,
            seq: rollSeq,
            evt: [
              {
                s: rollSeq,
                c: 'BA3GG',
                t: 11500,
                f: '145.100',
                r: 'Huawei Rflink',
                a: 'songjiang 20m',
                g: 'PM01OA'
              }
            ]
          })
        }
        return makeJsonResponse({ now: 13000, seq: rollSeq, evt: [] })
      }
      if (url.includes('/api/qso')) {
        qsoPollCount++
        const now = 10000 + qsoPollCount * 1000
        if (emitQsoEvent) {
          emitQsoEvent = false
          qsoSeq++
          return makeJsonResponse({
            now,
            seq: qsoSeq,
            evt: [{ s: qsoSeq, c: 'ba3gg', t: 11800, st: 'a002', b: '73, good QSO' }]
          })
        }
        return makeJsonResponse({ now, seq: qsoSeq, evt: [] })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: false,
      rollPollIntervalMs: 1000,
      rollPollMaxIntervalMs: 5000,
      rollIdleGracePolls: 1
    })
    const events: SourceRealtimeEvent[] = []
    client.onRealtimeEvent((ev) => events.push(ev))

    await client.connect()
    expect(qsoPollCount).toBe(1)

    emitQsoEvent = true
    await client.pollRollOnce()

    const speakingEv = events.find((e) => e.kind === 'speaking')
    expect(speakingEv).toMatchObject({
      kind: 'speaking',
      callsign: 'BA3GG',
      grid: 'PM01OA'
    })
    expect(client.getRollProfile('BA3GG')?.grid).toBe('PM01OA')

    const stampEv = events.find((e) => e.kind === 'stamp')
    expect(stampEv).toMatchObject({
      kind: 'stamp',
      callsign: 'BA3GG',
      stampId: 'A002',
      blessing: '73, good QSO'
    })
    expect(qsoPollCount).toBe(2)

    // 连续空 /api/roll 轮询时仍同步检查 /api/qso，并在超过宽限期后进入退避
    await client.pollRollOnce()
    expect(qsoPollCount).toBe(3)
    expect(client.getCurrentRollIntervalMs()).toBe(1000)

    await client.pollRollOnce()
    expect(qsoPollCount).toBe(4)
    expect(client.getCurrentRollIntervalMs()).toBe(2000)

    // 即使 /api/roll 本轮无新语音，只要 /api/qso 返回新盖章事件即恢复活跃最小轮询间隔
    emitQsoEvent = true
    await client.pollRollOnce()
    expect(qsoPollCount).toBe(5)
    expect(client.getCurrentRollIntervalMs()).toBe(1000)

    await client.dispose()
  })

  it('老固件 /api/qso 返回 404 时静默降级且不再重复请求', async () => {
    let qsoCalls = 0
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll?since=999999999')) {
        return makeJsonResponse({ now: 1000, seq: 0, evt: [] })
      }
      if (url.includes('/api/roll')) {
        return makeJsonResponse({
          now: 2000,
          seq: 1,
          evt: [{ s: 1, c: 'BG1ABC', t: 1900 }]
        })
      }
      if (url.includes('/api/qso')) {
        qsoCalls++
        return makeJsonResponse({ error: 'not found' }, 404)
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), { autoPoll: false })
    await client.connect()
    await client.pollRollOnce()
    await client.pollQsoOnce()

    expect(qsoCalls).toBe(1)
    await client.dispose()
  })

  it('connect 对 /api/qso 执行基线对齐，不重放历史缓冲，仅推送后续新盖章事件', async () => {
    const qsoUrls: string[] = []
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll?since=999999999')) {
        return makeJsonResponse({ now: 10000, seq: 10, evt: [] })
      }
      if (url.includes('/api/roll')) {
        return makeJsonResponse({ now: 11000, seq: 10, evt: [] })
      }
      if (url.includes('/api/qso')) {
        qsoUrls.push(url)
        if (url.includes('since=999999999')) {
          return makeJsonResponse({
            now: 10000,
            seq: 5,
            evt: [{ s: 5, c: 'BG9OLD', t: 9000, st: 'P001', b: 'old' }]
          })
        }
        return makeJsonResponse({
          now: 11000,
          seq: 6,
          evt: [{ s: 6, c: 'BG1NEW', t: 10500, st: 'A002', b: '73' }]
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), { autoPoll: false })
    const events: SourceRealtimeEvent[] = []
    client.onRealtimeEvent((ev) => events.push(ev))

    await client.connect()
    expect(qsoUrls[0]).toContain('/api/qso?since=999999999')
    expect(events.filter((e) => e.kind === 'stamp')).toHaveLength(0)

    await client.pollRollOnce()
    expect(qsoUrls[1]).toContain('/api/qso?since=5')
    expect(events.filter((e) => e.kind === 'stamp')).toEqual([
      expect.objectContaining({
        kind: 'stamp',
        callsign: 'BG1NEW',
        stampId: 'A002',
        blessing: '73'
      })
    ])

    await client.dispose()
  })

  it('无 AbortController 时仍触发请求超时且不死锁后续串行队列', async () => {
    vi.stubGlobal('AbortController', undefined)
    try {
      let callCount = 0
      const mockFetch = vi.fn(async () => {
        callCount++
        if (callCount === 1) {
          return await new Promise<Response>(() => {})
        }
        return makeJsonResponse(SAMPLE_INFO)
      }) as unknown as typeof fetch

      const client = new PassportHttpClient(buildPassportEndpoints('192.168.2.38'), mockFetch, {
        requestTimeoutMs: 25
      })

      await expect(client.getInfo()).rejects.toThrow(/timeout/i)
      await expect(client.getInfo()).resolves.toMatchObject({ call: 'BH5HSJ' })
      expect(callCount).toBe(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('首次离线 connect 失败后可通过 probeHealth 恢复基线与轮询，且临时客户端不启动定时器', async () => {
    let online = false
    let rollSeq = 20
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (!online) {
        throw new Error('device offline')
      }
      if (url.endsWith('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll?since=999999999')) {
        return makeJsonResponse({ now: 1000, seq: rollSeq, evt: [] })
      }
      if (url.includes('/api/roll')) {
        rollSeq++
        return makeJsonResponse({
          now: 2000,
          seq: rollSeq,
          evt: [{ s: rollSeq, c: 'BG7XYZ', t: 1900 }]
        })
      }
      if (url.includes('/api/qso')) {
        return makeJsonResponse({ now: 2000, seq: 0, evt: [] })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: true,
      rollPollIntervalMs: 30,
      rollErrorMaxIntervalMs: 120,
      infoPollIntervalMs: 0
    })
    const events: SourceRealtimeEvent[] = []
    client.onRealtimeEvent((ev) => events.push(ev))

    try {
      await expect(client.connect()).rejects.toThrow(/device offline/)
      expect(client.getState().status).toBe('error')

      online = true
      await client.probeHealth()
      expect(client.getState().status).toBe('connected')

      await vi.waitFor(() => {
        expect(events.some((e) => e.kind === 'speaking' && e.callsign === 'BG7XYZ')).toBe(true)
      })
    } finally {
      await client.dispose()
    }

    // 临时客户端（未调用 connect）调用 probeHealth 仅探测 /api/info，不启动轮询定时器
    const transientCalls: string[] = []
    const transientFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      transientCalls.push(url)
      return makeJsonResponse(SAMPLE_INFO)
    }) as unknown as typeof fetch
    const transientClient = new PassportSourceClient(makeSource(), makeHooks(transientFetch), {
      autoPoll: true,
      rollPollIntervalMs: 20,
      infoPollIntervalMs: 20
    })
    try {
      await transientClient.probeHealth()
      expect(transientClient.getState().status).toBe('connected')
      await new Promise((r) => setTimeout(r, 60))
      expect(transientCalls).toHaveLength(1)
      expect(transientCalls[0]).toContain('/api/info')
    } finally {
      await transientClient.dispose()
    }
  })

  it('connect 在途期间调用 dispose 不会发射后续事件或泄漏定时器与监听', async () => {
    const docListeners = new Set<() => void>()
    vi.stubGlobal('document', {
      hidden: false,
      addEventListener: vi.fn((_type: string, fn: () => void) => docListeners.add(fn)),
      removeEventListener: vi.fn((_type: string, fn: () => void) => docListeners.delete(fn))
    })

    let resolveInfo: ((res: Response) => void) | null = null
    const calledUrls: string[] = []
    const mockFetch = vi.fn((input: string | URL | Request) => {
      const url = String(input)
      calledUrls.push(url)
      if (url.endsWith('/api/info')) {
        return new Promise<Response>((resolve) => {
          resolveInfo = resolve
        })
      }
      return Promise.resolve(makeJsonResponse({ now: 1000, seq: 0, evt: [] }))
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), {
      autoPoll: true,
      rollPollIntervalMs: 20,
      infoPollIntervalMs: 20
    })

    const states: string[] = []
    const events: SourceRealtimeEvent[] = []
    client.onStateChange((s) => states.push(s.status))
    client.onRealtimeEvent((e) => events.push(e))

    try {
      const connectPromise = client.connect()
      await vi.waitFor(() => expect(resolveInfo).not.toBeNull())

      await client.dispose()
      const stateCountAfterDispose = states.length
      resolveInfo!(makeJsonResponse(SAMPLE_INFO))
      await connectPromise

      await new Promise((r) => setTimeout(r, 50))
      expect(calledUrls).toHaveLength(1)
      expect(states).toHaveLength(stateCountAfterDispose)
      expect(events).toHaveLength(0)
      expect(docListeners.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('clockOffsetMs 为 null 时不会将设备 uptime 加到当前时间产生未来时间戳', async () => {
    vi.useFakeTimers()
    const fixedNow = 1_700_000_000_000
    vi.setSystemTime(fixedNow)

    let rollStep = 0
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/api/info')) return makeJsonResponse(SAMPLE_INFO)
      if (url.includes('/api/roll')) {
        rollStep++
        if (rollStep === 1) {
          return makeJsonResponse({ now: Number.NaN, seq: 10, evt: [] })
        }
        return makeJsonResponse({
          now: Number.NaN,
          seq: 11,
          evt: [{ s: 11, c: 'BG1ABC', t: 25_000 }]
        })
      }
      if (url.includes('/api/qso')) {
        return makeJsonResponse({ now: Number.NaN, seq: 0, evt: [] })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }) as unknown as typeof fetch

    const client = new PassportSourceClient(makeSource(), makeHooks(mockFetch), { autoPoll: false })
    const events: SourceRealtimeEvent[] = []
    client.onRealtimeEvent((ev) => events.push(ev))

    try {
      await client.connect()
      await client.pollRollOnce()
      const speakingEv = events.find((e) => e.kind === 'speaking')
      expect(speakingEv?.timestamp).toBe(fixedNow)
    } finally {
      await client.dispose()
      vi.useRealTimers()
    }
  })
})
