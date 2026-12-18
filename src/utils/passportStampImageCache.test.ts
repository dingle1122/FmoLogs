import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearStampImageCache,
  extractStampImageRev,
  getMemoryCachedStampImageUrl,
  loadCachedStampImageUrl,
  resetStampImageMemoryCacheForTest
} from './passportStampImageCache'

function makePngResponse(bytes: number[] = [137, 80, 78, 71], status = 200) {
  const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' })
  return {
    ok: status >= 200 && status < 300,
    status,
    blob: async () => blob
  } as unknown as Response
}

describe('passportStampImageCache', () => {
  beforeEach(async () => {
    await clearStampImageCache()
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await clearStampImageCache()
  })

  it('首次拉取某印章仅发起 1 次 fetch 并存入本地缓存，后续命中内存零请求', async () => {
    const fetchMock = vi.fn(async () => makePngResponse())
    vi.stubGlobal('fetch', fetchMock)

    const url1 = await loadCachedStampImageUrl('p001')
    expect(url1).toBeTruthy()
    expect(url1?.startsWith('blob:')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getMemoryCachedStampImageUrl('P001')).toBe(url1)

    const url2 = await loadCachedStampImageUrl('P001')
    expect(url2).toBe(url1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('同一印章编号并发请求合并为单次 fetch', async () => {
    let resolveFetch: ((res: Response) => void) | null = null
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    const p1 = loadCachedStampImageUrl('A002', 'https://fmo.simy.live/stamp/img/A002.png?v=1797')
    const p2 = loadCachedStampImageUrl('a002')
    const p3 = loadCachedStampImageUrl(' A002 ')

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(resolveFetch).not.toBeNull()
    })
    resolveFetch!(makePngResponse())

    const [u1, u2, u3] = await Promise.all([p1, p2, p3])
    expect(u1).toBeTruthy()
    expect(u2).toBe(u1)
    expect(u3).toBe(u1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('清空内存模拟页面重启后，再次加载直接命中 IndexedDB 且 0 次网络请求', async () => {
    const fetchMock = vi.fn(async () => makePngResponse([1, 2, 3, 4]))
    vi.stubGlobal('fetch', fetchMock)

    const initialUrl = await loadCachedStampImageUrl('C040')
    expect(initialUrl).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // 模拟刷新/重启页面：清空 L1 内存，保留 IndexedDB
    resetStampImageMemoryCacheForTest()
    expect(getMemoryCachedStampImageUrl('C040')).toBeNull()

    const reloadedUrl = await loadCachedStampImageUrl('C040')
    expect(reloadedUrl).toBeTruthy()
    expect(reloadedUrl?.startsWith('blob:')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('内置几何章 G001~G012 直接返回 null 不请求；404 负缓存不重复请求；非零 rev 变更才刷新', async () => {
    expect(extractStampImageRev('https://fmo.simy.live/stamp/img/P001.png?v=0')).toBe('')
    expect(extractStampImageRev('https://fmo.simy.live/stamp/img/P001.png?v=1797724800')).toBe(
      '1797724800'
    )

    let status404Calls = 0
    let p001Calls = 0
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('X999')) {
        status404Calls++
        return makePngResponse([], 404)
      }
      if (url.includes('P001')) {
        p001Calls++
        return makePngResponse([10, 20, 30, p001Calls])
      }
      throw new Error(`Unexpected URL: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    // 1. 内置几何章不请求网络
    expect(await loadCachedStampImageUrl('G001')).toBeNull()
    expect(await loadCachedStampImageUrl('g012')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(0)

    // 2. 404 负缓存
    expect(await loadCachedStampImageUrl('X999')).toBeNull()
    expect(await loadCachedStampImageUrl('X999')).toBeNull()
    expect(status404Calls).toBe(1)

    // 3. v=0 复用缓存，非零 rev 变更才刷新
    const v1Url = await loadCachedStampImageUrl(
      'P001',
      'https://fmo.simy.live/stamp/img/P001.png?v=100'
    )
    expect(v1Url).toBeTruthy()
    expect(p001Calls).toBe(1)

    // 传 v=0 或无 v 时复用现有缓存
    expect(
      await loadCachedStampImageUrl('P001', 'https://fmo.simy.live/stamp/img/P001.png?v=0')
    ).toBe(v1Url)
    expect(await loadCachedStampImageUrl('P001')).toBe(v1Url)
    expect(p001Calls).toBe(1)

    // 同 rev=100 命中缓存
    expect(
      await loadCachedStampImageUrl('P001', 'https://fmo.simy.live/stamp/img/P001.png?v=100')
    ).toBe(v1Url)
    expect(p001Calls).toBe(1)

    // rev 变为 200 时刷新缓存
    const v2Url = await loadCachedStampImageUrl(
      'P001',
      'https://fmo.simy.live/stamp/img/P001.png?v=200'
    )
    expect(v2Url).toBeTruthy()
    expect(v2Url).not.toBe(v1Url)
    expect(p001Calls).toBe(2)

    // 重启后传 v=200 仍命中 IndexedDB，传 v=300 刷新
    resetStampImageMemoryCacheForTest()
    expect(
      await loadCachedStampImageUrl('P001', 'https://fmo.simy.live/stamp/img/P001.png?v=200')
    ).toBeTruthy()
    expect(p001Calls).toBe(2)

    expect(
      await loadCachedStampImageUrl('P001', 'https://fmo.simy.live/stamp/img/P001.png?v=300')
    ).toBeTruthy()
    expect(p001Calls).toBe(3)
  })
})
