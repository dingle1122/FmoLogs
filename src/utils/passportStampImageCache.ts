import { Capacitor } from '@capacitor/core'
import { getBridge } from '@/bridge'
import { isAndroidNativeRuntimeAvailable } from '@/platform/runtime'
import {
  getPassportStampImageUrl,
  isBuiltinPassportStampId,
  normalizeStampId
} from './passportStampIcons'

function isNativeBinaryFetchAvailable(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    (Capacitor.getPlatform() !== 'android' || isAndroidNativeRuntimeAvailable())
  )
}

const STAMP_IMAGE_DB_NAME = 'fmologs-passport-stamp-images'
const STAMP_IMAGE_DB_VERSION = 1
const STAMP_IMAGE_STORE_NAME = 'images'

export const STAMP_IMAGE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const STAMP_IMAGE_FETCH_TIMEOUT_MS = 10000

interface CachedStampImageRecord {
  id: string
  blob: Blob
  rev: string
  cachedAt: number
}

const memoryUrlMap = new Map<string, string>()
const memoryRevMap = new Map<string, string>()
const inFlightMap = new Map<string, Promise<string | null>>()
const failedStampIds = new Set<string>()
const failedStampRevMap = new Map<string, string>()

/**
 * 从印章图片覆盖 URL 中提取非零 ?v= 版本号，没有或为 "0" 时返回空串。
 */
export function extractStampImageRev(imgOverride?: string): string {
  const raw = typeof imgOverride === 'string' ? imgOverride.trim() : ''
  if (!raw) return ''
  const match = /[?&]v=([^&#]+)/.exec(raw)
  if (!match || !match[1]) return ''
  let rev: string
  try {
    rev = decodeURIComponent(match[1]).trim()
  } catch {
    rev = match[1].trim()
  }
  if (!rev || rev === '0') return ''
  return rev
}

function needsRefresh(storedRev: string, targetRev: string): boolean {
  return targetRev !== '' && storedRev !== '' && storedRev !== targetRev
}

function createLocalObjectUrl(blob: Blob): string | null {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null
  }
  try {
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}

function revokeLocalObjectUrl(url: string | undefined): void {
  if (!url || !url.startsWith('blob:')) return
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return
  try {
    URL.revokeObjectURL(url)
  } catch {
    /* ignore */
  }
}

const REVOKE_DELAY_MS = 1500

function setMemoryEntry(id: string, url: string, rev: string): void {
  const prev = memoryUrlMap.get(id)
  if (prev && prev !== url) {
    setTimeout(() => {
      if (memoryUrlMap.get(id) !== prev) {
        revokeLocalObjectUrl(prev)
      }
    }, REVOKE_DELAY_MS)
  }
  memoryUrlMap.set(id, url)
  memoryRevMap.set(id, rev)
}

function openStampImageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'))
      return
    }
    const request = indexedDB.open(STAMP_IMAGE_DB_NAME, STAMP_IMAGE_DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STAMP_IMAGE_STORE_NAME)) {
        db.createObjectStore(STAMP_IMAGE_STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open stamp image cache DB'))
    request.onblocked = () => reject(new Error('Stamp image cache DB is blocked'))
  })
}

async function readRecordFromDb(id: string): Promise<CachedStampImageRecord | null> {
  if (typeof indexedDB === 'undefined') return null
  let db: IDBDatabase | null = null
  try {
    db = await openStampImageDb()
    return await new Promise((resolve) => {
      const tx = db!.transaction(STAMP_IMAGE_STORE_NAME, 'readonly')
      const req = tx.objectStore(STAMP_IMAGE_STORE_NAME).get(id)
      req.onsuccess = () => resolve((req.result as CachedStampImageRecord | undefined) ?? null)
      req.onerror = () => resolve(null)
    })
  } catch {
    return null
  } finally {
    db?.close()
  }
}

async function writeRecordToDb(record: CachedStampImageRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  let db: IDBDatabase | null = null
  try {
    db = await openStampImageDb()
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(STAMP_IMAGE_STORE_NAME, 'readwrite')
      tx.objectStore(STAMP_IMAGE_STORE_NAME).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    /* ignore IDB write failures (e.g., private browsing / quota) */
  } finally {
    db?.close()
  }
}

/**
 * 同步读取 L1 内存缓存中的印章本地 URL（如 blob: URL）。
 */
export function getMemoryCachedStampImageUrl(id: string): string | null {
  const cleanId = normalizeStampId(id)
  if (!cleanId) return null
  return memoryUrlMap.get(cleanId) ?? null
}

/**
 * 按印章编号加载并持久化缓存云端印章 PNG 图片。
 * 优先命中 L1 内存映射，其次命中 IndexedDB，未命中时仅发起单次网络请求并落盘。
 */
export async function loadCachedStampImageUrl(
  id: string,
  imgOverride?: string
): Promise<string | null> {
  const cleanId = normalizeStampId(id)
  if (!cleanId || isBuiltinPassportStampId(cleanId)) {
    return null
  }

  const targetRev = extractStampImageRev(imgOverride)
  const memUrl = memoryUrlMap.get(cleanId)
  const memRev = memoryRevMap.get(cleanId) ?? ''
  if (memUrl && !needsRefresh(memRev, targetRev)) {
    return memUrl
  }

  if (failedStampIds.has(cleanId)) {
    const failedRev = failedStampRevMap.get(cleanId) ?? ''
    if (!targetRev || failedRev === targetRev) {
      return null
    }
  }

  const inFlight = inFlightMap.get(cleanId)
  if (inFlight) {
    return inFlight
  }

  const task = (async (): Promise<string | null> => {
    const remoteUrl = getPassportStampImageUrl(cleanId, imgOverride)

    // 步骤 A：检查 IndexedDB 持久化缓存
    const cached = await readRecordFromDb(cleanId)
    if (
      cached &&
      cached.blob &&
      typeof cached.blob.size === 'number' &&
      cached.blob.size > 0 &&
      typeof cached.cachedAt === 'number' &&
      Date.now() - cached.cachedAt < STAMP_IMAGE_CACHE_TTL_MS &&
      !needsRefresh(cached.rev || '', targetRev)
    ) {
      const localUrl = createLocalObjectUrl(cached.blob) ?? remoteUrl
      setMemoryEntry(cleanId, localUrl, cached.rev || targetRev)
      return localUrl
    }

    // 步骤 B：网络拉取并写入 IndexedDB
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      let blob: Blob
      if (isNativeBinaryFetchAvailable()) {
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Stamp image fetch timeout'))
          }, STAMP_IMAGE_FETCH_TIMEOUT_MS)
        })
        const { data, headers } = await Promise.race([
          getBridge().engine.hooks.downloadBinary(remoteUrl),
          timeoutPromise
        ])
        if (!data || data.byteLength <= 0) {
          return null
        }
        const mime = String(headers?.['content-type'] || 'image/png').toLowerCase()
        if (mime.includes('json') || mime.includes('html')) {
          return null
        }
        blob = new Blob([new Uint8Array(data)], { type: headers?.['content-type'] || 'image/png' })
      } else {
        if (typeof fetch !== 'function') return null
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
        let res: Response
        if (controller) {
          timer = setTimeout(() => controller.abort(), STAMP_IMAGE_FETCH_TIMEOUT_MS)
          res = await fetch(remoteUrl, {
            method: 'GET',
            signal: controller.signal
          })
        } else {
          const timeoutPromise = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              reject(new Error('Stamp image fetch timeout'))
            }, STAMP_IMAGE_FETCH_TIMEOUT_MS)
          })
          res = await Promise.race([
            fetch(remoteUrl, {
              method: 'GET'
            }),
            timeoutPromise
          ])
        }
        if (res.status === 404) {
          failedStampIds.add(cleanId)
          failedStampRevMap.set(cleanId, targetRev)
          return null
        }
        if (!res.ok) {
          return null
        }

        blob = await res.blob()
        if (!blob || typeof blob.size !== 'number' || blob.size <= 0) {
          return null
        }
        const mime = String(blob.type || '').toLowerCase()
        if (mime.includes('json') || mime.includes('html')) {
          return null
        }
      }

      failedStampIds.delete(cleanId)
      failedStampRevMap.delete(cleanId)

      await writeRecordToDb({
        id: cleanId,
        blob,
        rev: targetRev,
        cachedAt: Date.now()
      })

      const localUrl = createLocalObjectUrl(blob) ?? remoteUrl
      setMemoryEntry(cleanId, localUrl, targetRev)
      return localUrl
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('HTTP 404')) {
        failedStampIds.add(cleanId)
        failedStampRevMap.set(cleanId, targetRev)
      }
      return null
    } finally {
      if (timer) clearTimeout(timer)
    }
  })().finally(() => {
    inFlightMap.delete(cleanId)
  })

  inFlightMap.set(cleanId, task)
  return task
}

/**
 * 仅清理 L1 内存缓存与在途状态（保留 IndexedDB），用于单测模拟页面重启。
 */
export function resetStampImageMemoryCacheForTest(): void {
  for (const url of memoryUrlMap.values()) {
    revokeLocalObjectUrl(url)
  }
  memoryUrlMap.clear()
  memoryRevMap.clear()
  inFlightMap.clear()
  failedStampIds.clear()
  failedStampRevMap.clear()
}

/**
 * 清空印章图片的内存与 IndexedDB 全部本地缓存。
 */
export async function clearStampImageCache(): Promise<void> {
  resetStampImageMemoryCacheForTest()
  if (typeof indexedDB === 'undefined') return
  let db: IDBDatabase | null = null
  try {
    db = await openStampImageDb()
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(STAMP_IMAGE_STORE_NAME, 'readwrite')
      tx.objectStore(STAMP_IMAGE_STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    /* ignore */
  } finally {
    db?.close()
  }
}
