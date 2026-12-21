import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { watch } from 'vue'
import type { PassportAllStampsResult } from '@fmologs/adapter-passport'

const getAllStampsMock = vi.fn<() => Promise<PassportAllStampsResult>>()
const httpFetchMock = vi.fn<typeof fetch>()

vi.mock('@/bridge', () => ({
  getBridge: () => ({
    engine: {
      hooks: {
        httpFetch: httpFetchMock
      }
    }
  }),
  getPooledFmoClient: () => ({
    getAllStamps: getAllStampsMock
  })
}))

vi.mock('./settingsStore', () => ({
  useSettingsStore: () => ({
    addressList: [
      {
        id: 'passport-1',
        sourceType: 'passport',
        host: '192.168.2.38',
        protocol: 'http'
      }
    ]
  })
}))

import { usePassportStampsStore } from './passportStampsStore'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    }
  }
}

describe('usePassportStampsStore', () => {
  let memoryStorage: Storage

  beforeEach(() => {
    memoryStorage = createMemoryStorage()
    vi.stubGlobal('localStorage', memoryStorage)
    setActivePinia(createPinia())
    getAllStampsMock.mockReset()
    httpFetchMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loadStamps 返回 styles 时整份覆盖旧缓存、归一化呼号并清理过期条目', async () => {
    memoryStorage.setItem(
      'fmologs_passport_stamp_styles_v1:passport-1',
      JSON.stringify({
        BG9OLD: { id: 'G001', source: 'device', updatedAt: 1000 },
        BG8CLD: { id: 'P001', source: 'cloud', updatedAt: 1000 }
      })
    )
    getAllStampsMock.mockResolvedValue({
      total: 1,
      items: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
      styles: [
        { c: ' p-bg5jah-7 ', id: ' p001 ' },
        { c: 'BG3HIT', id: 'G008' }
      ]
    })

    const store = usePassportStampsStore()
    await store.loadStamps('passport-1', { force: true })

    const styles = store.getStampStyleMap('passport-1')
    expect(Object.keys(styles).sort()).toEqual(['BG3HIT', 'BG5JAH'])
    expect(styles.BG5JAH).toMatchObject({ id: 'P001', source: 'device' })
    expect(styles.BG3HIT).toMatchObject({ id: 'G008', source: 'device' })
    expect(styles.BG9OLD).toBeUndefined()
    expect(styles.BG8CLD).toBeUndefined()
  })

  it('老固件未返回 styles 时保留现有缓存样式', async () => {
    memoryStorage.setItem(
      'fmologs_passport_stamp_styles_v1:passport-1',
      JSON.stringify({
        BG9OLD: { id: 'G003', source: 'device', updatedAt: 1000 }
      })
    )
    getAllStampsMock.mockResolvedValue({
      total: 1,
      items: [{ c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }]
    })

    const store = usePassportStampsStore()
    await store.loadStamps('passport-1', { force: true })

    expect(store.getStampStyle('passport-1', 'BG9OLD')).toMatchObject({
      id: 'G003',
      source: 'device'
    })
  })

  it('getAllStamps 在途期间收到的实时 recordStampStyle 不会被覆盖丢失', async () => {
    let resolveStamps: ((value: PassportAllStampsResult) => void) | null = null
    getAllStampsMock.mockReturnValue(
      new Promise<PassportAllStampsResult>((resolve) => {
        resolveStamps = resolve
      })
    )

    const store = usePassportStampsStore()
    const loadPromise = store.loadStamps('passport-1', { force: true })

    // 模拟分页请求在途期间 /api/qso 推送的新盖章事件
    store.recordStampStyle('passport-1', 'p-bg1new-3', 'a002')

    resolveStamps!({
      total: 1,
      items: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
      styles: [{ c: 'BG5JAH', id: 'P001' }]
    })
    await loadPromise

    expect(store.getStampStyle('passport-1', 'BG5JAH')).toMatchObject({
      id: 'P001',
      source: 'device'
    })
    expect(store.getStampStyle('passport-1', 'BG1NEW')).toMatchObject({
      id: 'A002',
      source: 'device'
    })
  })

  it('设备返回 styles 后跳过云端 /stamp/entitle 反查', async () => {
    getAllStampsMock.mockResolvedValue({
      total: 1,
      items: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
      styles: [{ c: 'BG5JAH', id: 'G008' }]
    })

    const store = usePassportStampsStore()
    await store.loadStamps('passport-1', { force: true })

    expect(store.hasDeviceStyleTable('passport-1')).toBe(true)
    await store.ensureStampStylesForCallsigns('passport-1', ['BG5JAH', 'BG9MISS'])
    expect(httpFetchMock).not.toHaveBeenCalled()
  })

  it('在途云端 entitle 响应晚于设备 style[] 到达时不会污染样式表', async () => {
    let resolveEntitle: ((res: Response) => void) | null = null
    httpFetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveEntitle = resolve
      })
    )
    getAllStampsMock.mockResolvedValue({
      total: 1,
      items: [{ c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }],
      styles: [{ c: 'BG5JAH', id: 'G008' }]
    })

    const store = usePassportStampsStore()
    const cloudPromise = store.ensureStampStylesForCallsigns('passport-1', ['BG9MISS'])
    await vi.waitFor(() => expect(resolveEntitle).not.toBeNull())

    await store.loadStamps('passport-1', { force: true })

    resolveEntitle!({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        call: 'BG9MISS',
        stamps: [{ id: 'P001', why: 'all', img: 'https://fmo.simy.live/stamp/img/P001.png?v=0' }]
      })
    } as unknown as Response)
    await cloudPromise

    expect(store.getStampStyle('passport-1', 'BG9MISS')).toBeNull()
    expect(store.getStampStyle('passport-1', 'BG5JAH')).toMatchObject({
      id: 'G008',
      source: 'device'
    })
  })

  it('加载进行中调用 loadStamps({ force: true }) 会排队补拉而非被吞掉', async () => {
    let resolveFirst: ((value: PassportAllStampsResult) => void) | null = null
    getAllStampsMock
      .mockImplementationOnce(
        () =>
          new Promise<PassportAllStampsResult>((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockResolvedValueOnce({
        total: 2,
        items: [
          { c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 },
          { c: 'BG1NEW', t: 1, f: 1795526800, l: 1795526800 }
        ],
        styles: [{ c: 'BG1NEW', id: 'A002' }]
      })

    const store = usePassportStampsStore()
    const firstPromise = store.loadStamps('passport-1', { force: true, silent: true })
    await vi.waitFor(() => expect(resolveFirst).not.toBeNull())

    const secondPromise = store.loadStamps('passport-1', { force: true, silent: true })
    resolveFirst!({
      total: 1,
      items: [{ c: 'BG5JAH', t: 2, f: 1795449600, l: 1795526760 }],
      styles: [{ c: 'BG5JAH', id: 'P001' }]
    })

    await Promise.all([firstPromise, secondPromise])
    expect(getAllStampsMock).toHaveBeenCalledTimes(2)
    expect(store.getStamps('passport-1').map((item) => item.c)).toEqual(['BG5JAH', 'BG1NEW'])
    expect(store.getStampStyle('passport-1', 'BG1NEW')).toMatchObject({
      id: 'A002',
      source: 'device'
    })
  })

  it('getHitCountMap 同时支持原始呼号和归一化裸呼号查询', async () => {
    getAllStampsMock.mockResolvedValue({
      total: 1,
      items: [{ c: ' P-BG5JAH-7 ', t: 5, f: 1795449600, l: 1795526760 }]
    })

    const store = usePassportStampsStore()
    await store.loadStamps('passport-1', { force: true })

    const map = store.getHitCountMap('passport-1')
    expect(map.get('P-BG5JAH-7')).toBe(5)
    expect(map.get('BG5JAH')).toBe(5)
  })

  it('未确认或离线失败时 shouldUseCloudStyleFallback 为 false，确认老固件后才为 true', async () => {
    const store = usePassportStampsStore()
    expect(store.hasDeviceStyleTable('passport-1')).toBe(false)
    expect(store.shouldUseCloudStyleFallback('passport-1')).toBe(false)

    // 离线拉取失败：仍保持未知状态，不触发云端兜底
    getAllStampsMock.mockRejectedValueOnce(new Error('offline'))
    await store.loadStamps('passport-1', { force: true, silent: true })
    expect(store.hasDeviceStyleTable('passport-1')).toBe(false)
    expect(store.shouldUseCloudStyleFallback('passport-1')).toBe(false)

    // 成功返回但无 styles 字段：确认为老固件，启用云端兜底
    getAllStampsMock.mockResolvedValueOnce({
      total: 1,
      items: [{ c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }]
    })
    await store.loadStamps('passport-1', { force: true })
    expect(store.hasDeviceStyleTable('passport-1')).toBe(false)
    expect(store.shouldUseCloudStyleFallback('passport-1')).toBe(true)

    // 固件升级后返回 styles：关闭云端兜底
    getAllStampsMock.mockResolvedValueOnce({
      total: 1,
      items: [{ c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }],
      styles: [{ c: 'BG5JAH', id: 'P001' }]
    })
    await store.loadStamps('passport-1', { force: true })
    expect(store.hasDeviceStyleTable('passport-1')).toBe(true)
    expect(store.shouldUseCloudStyleFallback('passport-1')).toBe(false)
  })

  it('排队 force reload 失败时尊重各调用方 silent 参数，且切换期间 loading 不闪烁', async () => {
    let resolveFirst: ((value: PassportAllStampsResult) => void) | null = null
    getAllStampsMock
      .mockImplementationOnce(
        () =>
          new Promise<PassportAllStampsResult>((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockRejectedValueOnce(new Error('device busy'))

    const store = usePassportStampsStore()
    const loadingTransitions: boolean[] = []
    const stopWatch = watch(
      () => store.isLoading('passport-1'),
      (val) => loadingTransitions.push(val),
      { flush: 'sync' }
    )

    try {
      const firstPromise = store.loadStamps('passport-1', { force: true, silent: true })
      await vi.waitFor(() => expect(resolveFirst).not.toBeNull())

      const queuedSilentPromise = store.loadStamps('passport-1', { force: true, silent: true })
      const queuedLoudPromise = store.loadStamps('passport-1', { force: true, silent: false })

      resolveFirst!({
        total: 1,
        items: [{ c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }],
        styles: [{ c: 'BG5JAH', id: 'P001' }]
      })

      await firstPromise
      await expect(queuedSilentPromise).resolves.toEqual([
        { c: 'BG5JAH', t: 1, f: 1795449600, l: 1795526760 }
      ])
      await expect(queuedLoudPromise).rejects.toThrow('device busy')
      expect(loadingTransitions).toEqual([true, false])
    } finally {
      stopWatch()
    }
  })
})
