import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { PassportSourceClient, PassportStampItem } from '@fmologs/adapter-passport'
import { getPooledFmoClient } from '@/bridge'
import {
  fetchCloudEntitleStamp,
  isBuiltinPassportStampId,
  normalizeStampId,
  type PassportResolvedStampIcon
} from '@/utils/passportStampIcons'
import {
  extractStampImageRev,
  getMemoryCachedStampImageUrl,
  loadCachedStampImageUrl
} from '@/utils/passportStampImageCache'
import { useSettingsStore } from './settingsStore'

const STAMPS_LS_PREFIX = 'fmologs_passport_stamps_v1:'
const STAMP_STYLES_LS_PREFIX = 'fmologs_passport_stamp_styles_v1:'
const ROLL_LS_PREFIX = 'fmologs_passport_roll_v1:'
const SPEAKING_META_LS_PREFIX = 'fmologs_passport_speaking_meta_v1:'
const CLOUD_STYLE_TTL_MS = 24 * 60 * 60 * 1000
const CLOUD_STYLE_CONCURRENCY = 4

const EMPTY_STAMPS: PassportStampItem[] = []
const EMPTY_HIT_COUNT_MAP = new Map<string, number>()
const EMPTY_STYLE_MAP: Record<string, PassportResolvedStampIcon> = {}

export interface PassportStampsProgress {
  current: number
  total: number
}

export interface LoadPassportStampsOptions {
  force?: boolean
  silent?: boolean
}

function buildHitCountMap(items: PassportStampItem[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const item of items) {
    const key = String(item.c || '')
      .trim()
      .toUpperCase()
    if (key) map.set(key, item.t)
  }
  return map
}

function readCachedStampsFromStorage(deviceId: string): PassportStampItem[] | null {
  try {
    const raw = localStorage.getItem(`${STAMPS_LS_PREFIX}${deviceId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function writeCachedStampsToStorage(deviceId: string, items: PassportStampItem[]): void {
  try {
    localStorage.setItem(`${STAMPS_LS_PREFIX}${deviceId}`, JSON.stringify(items))
  } catch {
    /* ignore storage quota */
  }
}

function readCachedStampStylesFromStorage(
  deviceId: string
): Record<string, PassportResolvedStampIcon> | null {
  try {
    const raw = localStorage.getItem(`${STAMP_STYLES_LS_PREFIX}${deviceId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, PassportResolvedStampIcon>)
      : null
  } catch {
    return null
  }
}

function writeCachedStampStylesToStorage(
  deviceId: string,
  styles: Record<string, PassportResolvedStampIcon>
): void {
  try {
    localStorage.setItem(`${STAMP_STYLES_LS_PREFIX}${deviceId}`, JSON.stringify(styles))
  } catch {
    /* ignore storage quota */
  }
}

export const usePassportStampsStore = defineStore('passportStamps', () => {
  const settingsStore = useSettingsStore()

  const stampsByDevice = ref<Record<string, PassportStampItem[]>>({})
  const stampStylesByDevice = ref<Record<string, Record<string, PassportResolvedStampIcon>>>({})
  const stampImageUrlById = ref<Record<string, string>>({})
  const hitCountMapByDevice = ref<Map<string, Map<string, number>>>(new Map())
  const loadingByDevice = ref<Record<string, boolean>>({})
  const progressByDevice = ref<Record<string, PassportStampsProgress>>({})

  const refreshedInSession = new Set<string>()
  const deviceStylesTriedInSession = new Set<string>()
  const cloudInFlightKeys = new Set<string>()
  const cloudMissedInSession = new Set<string>()
  const stampImageRevById = new Map<string, string>()
  const deviceEpochById = new Map<string, number>()

  function getDeviceEpoch(deviceId: string): number {
    return deviceEpochById.get(deviceId) ?? 0
  }

  function hydrateStampStylesFromCache(
    deviceId: string
  ): Record<string, PassportResolvedStampIcon> {
    if (!deviceId) return EMPTY_STYLE_MAP
    const existing = stampStylesByDevice.value[deviceId]
    if (existing) return existing
    const cached = readCachedStampStylesFromStorage(deviceId)
    if (cached) {
      stampStylesByDevice.value = {
        ...stampStylesByDevice.value,
        [deviceId]: cached
      }
      return cached
    }
    return EMPTY_STYLE_MAP
  }

  function mergeDeviceStampStyles(
    deviceId: string,
    patch: Record<string, PassportResolvedStampIcon>,
    persist = true
  ): void {
    if (!deviceId || Object.keys(patch).length === 0) return
    const prev =
      stampStylesByDevice.value[deviceId] || readCachedStampStylesFromStorage(deviceId) || {}
    const next: Record<string, PassportResolvedStampIcon> = { ...prev }
    for (const [call, entry] of Object.entries(patch)) {
      const cur = next[call]
      // 设备 /api/dump?what=style 返回的是实际收集到的印章，优先级高于云端推断结果
      if (cur && cur.source === 'device' && entry.source === 'cloud') continue
      next[call] = entry
    }
    stampStylesByDevice.value = {
      ...stampStylesByDevice.value,
      [deviceId]: next
    }
    if (persist) {
      writeCachedStampStylesToStorage(deviceId, next)
    }
  }

  function getStampStyleMap(deviceId: string): Record<string, PassportResolvedStampIcon> {
    if (!deviceId) return EMPTY_STYLE_MAP
    return stampStylesByDevice.value[deviceId] || EMPTY_STYLE_MAP
  }

  function getStampStyle(deviceId: string, callsign: string): PassportResolvedStampIcon | null {
    if (!deviceId || !callsign) return null
    const key = String(callsign).trim().toUpperCase()
    if (!key) return null
    return stampStylesByDevice.value[deviceId]?.[key] || null
  }

  function getCachedStampImageUrl(id: string): string | null {
    const cleanId = normalizeStampId(id)
    if (!cleanId || isBuiltinPassportStampId(cleanId)) return null
    return stampImageUrlById.value[cleanId] || getMemoryCachedStampImageUrl(cleanId) || null
  }

  /**
   * 按印章编号批量预加载并持久化缓存云端印章 PNG，避免重复请求云端无缓存图片接口。
   */
  async function ensureStampImagesCached(
    entries: Array<{ id: string; img?: string }>
  ): Promise<void> {
    if (!Array.isArray(entries) || entries.length === 0) return

    const dedup = new Map<string, { id: string; img?: string; rev: string }>()
    for (const entry of entries) {
      const id = normalizeStampId(entry?.id)
      if (!id || isBuiltinPassportStampId(id)) continue
      const rev = extractStampImageRev(entry?.img)
      const existing = dedup.get(id)
      if (!existing || (!existing.rev && rev)) {
        dedup.set(id, { id, img: entry?.img, rev })
      }
    }

    const pending: Array<{ id: string; img?: string; rev: string }> = []
    for (const item of dedup.values()) {
      const hasReactiveUrl = Boolean(stampImageUrlById.value[item.id])
      if (hasReactiveUrl) {
        const storedRev = stampImageRevById.get(item.id) ?? ''
        const shouldRefresh = item.rev !== '' && storedRev !== '' && storedRev !== item.rev
        if (!shouldRefresh) continue
      }
      pending.push(item)
    }

    if (pending.length === 0) return

    let cursor = 0
    const workerCount = Math.min(CLOUD_STYLE_CONCURRENCY, pending.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < pending.length) {
        const item = pending[cursor++]
        const blobUrl = await loadCachedStampImageUrl(item.id, item.img)
        if (blobUrl) {
          if (item.rev) {
            stampImageRevById.set(item.id, item.rev)
          }
          if (stampImageUrlById.value[item.id] !== blobUrl) {
            stampImageUrlById.value = {
              ...stampImageUrlById.value,
              [item.id]: blobUrl
            }
          }
        }
      }
    })

    await Promise.all(workers)
  }

  /**
   * 记录由设备实时盖章事件（GET /api/qso）推送的对方印章编号，
   * 标记为 source: 'device'，优先级高于云端推断并持久化到 localStorage。
   */
  function recordStampStyle(deviceId: string, callsign: string, stampId: string): void {
    if (!deviceId || !callsign || !stampId) return
    const call = String(callsign).trim().toUpperCase()
    const id = normalizeStampId(stampId)
    if (!call || !id) return
    hydrateStampStylesFromCache(deviceId)
    mergeDeviceStampStyles(
      deviceId,
      {
        [call]: {
          id,
          source: 'device',
          updatedAt: Date.now()
        }
      },
      true
    )
  }

  /**
   * 尝试从设备后台接口（GET /api/dump?what=style）同步实际收集的印章样式映射。
   * 点名模式下该路由不可用，因此失败时静默忽略，不影响主流程。
   */
  async function loadStampStylesFromDevice(deviceId: string, force = false): Promise<boolean> {
    if (!deviceId) return false
    hydrateStampStylesFromCache(deviceId)
    if (!force && deviceStylesTriedInSession.has(deviceId)) return false
    const dev = settingsStore.addressList.find(
      (a) => a.id === deviceId && a.sourceType === 'passport'
    )
    if (!dev) return false

    const epoch = getDeviceEpoch(deviceId)
    deviceStylesTriedInSession.add(deviceId)
    try {
      const client = getPooledFmoClient(
        dev.host,
        dev.protocol || 'http',
        'passport'
      ) as PassportSourceClient
      const list = await client.getStampStyles()
      if (getDeviceEpoch(deviceId) !== epoch) return false
      if (!list.length) return false
      const now = Date.now()
      const patch: Record<string, PassportResolvedStampIcon> = {}
      for (const item of list) {
        const call = String(item.c || '')
          .trim()
          .toUpperCase()
        const id = normalizeStampId(item.id)
        if (!call || !id) continue
        patch[call] = { id, source: 'device', updatedAt: now }
      }
      mergeDeviceStampStyles(deviceId, patch, true)
      return true
    } catch {
      return false
    }
  }

  /**
   * 为当前可见呼号按需补齐云端印章图标（GET https://fmo.simy.live/stamp/entitle?call=...）。
   * 已有设备同步记录或 24h 内云端缓存的呼号会直接跳过。
   */
  async function ensureStampStylesForCallsigns(
    deviceId: string,
    callsigns: string[]
  ): Promise<void> {
    if (!deviceId || callsigns.length === 0) return
    const existing = hydrateStampStylesFromCache(deviceId)
    const now = Date.now()

    const pending: string[] = []
    const seen = new Set<string>()
    for (const raw of callsigns) {
      const call = String(raw || '')
        .trim()
        .toUpperCase()
      if (!call || seen.has(call)) continue
      seen.add(call)
      const cached = existing[call]
      if (cached) {
        if (cached.source === 'device') continue
        if (now - cached.updatedAt < CLOUD_STYLE_TTL_MS) continue
      }
      const key = `${deviceId}:${call}`
      if (cloudInFlightKeys.has(key) || cloudMissedInSession.has(key)) continue
      cloudInFlightKeys.add(key)
      pending.push(call)
    }

    if (pending.length === 0) return

    const epoch = getDeviceEpoch(deviceId)
    let cursor = 0
    const workerCount = Math.min(CLOUD_STYLE_CONCURRENCY, pending.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < pending.length) {
        const call = pending[cursor++]
        const key = `${deviceId}:${call}`
        try {
          const resolved = await fetchCloudEntitleStamp(call)
          if (getDeviceEpoch(deviceId) !== epoch) continue
          if (resolved?.id) {
            mergeDeviceStampStyles(
              deviceId,
              {
                [call]: {
                  id: resolved.id,
                  img: resolved.img,
                  source: 'cloud',
                  updatedAt: Date.now()
                }
              },
              true
            )
          } else {
            cloudMissedInSession.add(key)
          }
        } finally {
          cloudInFlightKeys.delete(key)
        }
      }
    })

    await Promise.all(workers)
  }

  function setDeviceStamps(deviceId: string, items: PassportStampItem[], persist = false): void {
    stampsByDevice.value = {
      ...stampsByDevice.value,
      [deviceId]: items
    }
    const nextMap = new Map(hitCountMapByDevice.value)
    nextMap.set(deviceId, buildHitCountMap(items))
    hitCountMapByDevice.value = nextMap
    if (persist) {
      writeCachedStampsToStorage(deviceId, items)
    }
  }

  function hydrateFromCache(deviceId: string): PassportStampItem[] | null {
    if (!deviceId) return null
    hydrateStampStylesFromCache(deviceId)
    const existing = stampsByDevice.value[deviceId]
    if (existing) return existing
    const cached = readCachedStampsFromStorage(deviceId)
    if (cached) {
      setDeviceStamps(deviceId, cached, false)
      return cached
    }
    return null
  }

  function getStamps(deviceId: string): PassportStampItem[] {
    if (!deviceId) return EMPTY_STAMPS
    return stampsByDevice.value[deviceId] || EMPTY_STAMPS
  }

  function getHitCountMap(deviceId: string): Map<string, number> {
    if (!deviceId) return EMPTY_HIT_COUNT_MAP
    return hitCountMapByDevice.value.get(deviceId) || EMPTY_HIT_COUNT_MAP
  }

  function isLoading(deviceId: string): boolean {
    if (!deviceId) return false
    return Boolean(loadingByDevice.value[deviceId])
  }

  function getProgress(deviceId: string): PassportStampsProgress {
    if (!deviceId) return { current: 0, total: 0 }
    return progressByDevice.value[deviceId] || { current: 0, total: 0 }
  }

  async function loadStamps(
    deviceId: string,
    options: LoadPassportStampsOptions = {}
  ): Promise<PassportStampItem[]> {
    const { force = false, silent = false } = options
    if (!deviceId) return EMPTY_STAMPS

    const dev = settingsStore.addressList.find(
      (a) => a.id === deviceId && a.sourceType === 'passport'
    )
    if (!dev) return EMPTY_STAMPS

    const cached = hydrateFromCache(deviceId)
    if (!force && refreshedInSession.has(deviceId) && cached) {
      return cached
    }
    if (loadingByDevice.value[deviceId]) {
      return stampsByDevice.value[deviceId] || EMPTY_STAMPS
    }

    const epoch = getDeviceEpoch(deviceId)
    loadingByDevice.value = { ...loadingByDevice.value, [deviceId]: true }
    if (!silent) {
      progressByDevice.value = {
        ...progressByDevice.value,
        [deviceId]: { current: 0, total: 0 }
      }
    }

    try {
      const client = getPooledFmoClient(
        dev.host,
        dev.protocol || 'http',
        'passport'
      ) as PassportSourceClient
      const res = await client.getAllStamps({
        onProgress: silent
          ? undefined
          : (current, total) => {
              if (getDeviceEpoch(deviceId) !== epoch) return
              progressByDevice.value = {
                ...progressByDevice.value,
                [deviceId]: { current, total }
              }
            }
      })
      if (getDeviceEpoch(deviceId) !== epoch) {
        return stampsByDevice.value[deviceId] || EMPTY_STAMPS
      }
      refreshedInSession.add(deviceId)
      setDeviceStamps(deviceId, res.items, true)
      return res.items
    } catch (err) {
      if (getDeviceEpoch(deviceId) !== epoch) {
        return stampsByDevice.value[deviceId] || EMPTY_STAMPS
      }
      if (!silent) {
        throw err
      }
      return stampsByDevice.value[deviceId] || EMPTY_STAMPS
    } finally {
      if (getDeviceEpoch(deviceId) === epoch || loadingByDevice.value[deviceId]) {
        loadingByDevice.value = { ...loadingByDevice.value, [deviceId]: false }
      }
    }
  }

  function invalidateDeviceCache(deviceId: string, clearStorage = true): void {
    if (!deviceId) return
    deviceEpochById.set(deviceId, getDeviceEpoch(deviceId) + 1)
    refreshedInSession.delete(deviceId)
    deviceStylesTriedInSession.delete(deviceId)
    const prefix = `${deviceId}:`
    for (const key of Array.from(cloudInFlightKeys)) {
      if (key.startsWith(prefix)) cloudInFlightKeys.delete(key)
    }
    for (const key of Array.from(cloudMissedInSession)) {
      if (key.startsWith(prefix)) cloudMissedInSession.delete(key)
    }

    if (deviceId in stampsByDevice.value) {
      const next = { ...stampsByDevice.value }
      delete next[deviceId]
      stampsByDevice.value = next
    }
    if (deviceId in stampStylesByDevice.value) {
      const next = { ...stampStylesByDevice.value }
      delete next[deviceId]
      stampStylesByDevice.value = next
    }
    if (deviceId in progressByDevice.value) {
      const next = { ...progressByDevice.value }
      delete next[deviceId]
      progressByDevice.value = next
    }
    if (loadingByDevice.value[deviceId]) {
      loadingByDevice.value = { ...loadingByDevice.value, [deviceId]: false }
    }
    if (hitCountMapByDevice.value.has(deviceId)) {
      const nextMap = new Map(hitCountMapByDevice.value)
      nextMap.delete(deviceId)
      hitCountMapByDevice.value = nextMap
    }

    if (clearStorage && typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(`${STAMPS_LS_PREFIX}${deviceId}`)
        localStorage.removeItem(`${STAMP_STYLES_LS_PREFIX}${deviceId}`)
        localStorage.removeItem(`${ROLL_LS_PREFIX}${deviceId}`)
        localStorage.removeItem(`${SPEAKING_META_LS_PREFIX}${deviceId}`)
      } catch {
        /* ignore */
      }
    }
  }

  function clearAllDeviceCaches(clearStorage = true): void {
    const ids = new Set<string>([
      ...Object.keys(stampsByDevice.value),
      ...Object.keys(stampStylesByDevice.value),
      ...Object.keys(progressByDevice.value),
      ...Object.keys(loadingByDevice.value),
      ...Array.from(hitCountMapByDevice.value.keys()),
      ...Array.from(refreshedInSession),
      ...Array.from(deviceStylesTriedInSession)
    ])
    for (const id of ids) {
      invalidateDeviceCache(id, clearStorage)
    }
    if (clearStorage && typeof localStorage !== 'undefined') {
      try {
        const prefixes = [
          STAMPS_LS_PREFIX,
          STAMP_STYLES_LS_PREFIX,
          ROLL_LS_PREFIX,
          SPEAKING_META_LS_PREFIX
        ]
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i)
          if (key && prefixes.some((p) => key.startsWith(p))) {
            localStorage.removeItem(key)
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  return {
    stampsByDevice,
    stampStylesByDevice,
    stampImageUrlById,
    hitCountMapByDevice,
    loadingByDevice,
    progressByDevice,
    hydrateFromCache,
    hydrateStampStylesFromCache,
    getStamps,
    getStampStyleMap,
    getStampStyle,
    getCachedStampImageUrl,
    ensureStampImagesCached,
    recordStampStyle,
    getHitCountMap,
    isLoading,
    getProgress,
    loadStamps,
    loadStampStylesFromDevice,
    ensureStampStylesForCallsigns,
    invalidateDeviceCache,
    clearAllDeviceCaches
  }
})
