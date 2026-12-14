import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { PassportSourceClient, PassportStampItem } from '@fmologs/adapter-passport'
import { getPooledFmoClient } from '@/bridge'
import {
  fetchCloudEntitleStamp,
  normalizeStampId,
  type PassportResolvedStampIcon
} from '@/utils/passportStampIcons'
import { useSettingsStore } from './settingsStore'

const STAMPS_LS_PREFIX = 'fmologs_passport_stamps_v1:'
const STAMP_STYLES_LS_PREFIX = 'fmologs_passport_stamp_styles_v1:'
const AUTO_REFRESH_DEBOUNCE_MS = 3000
const AUTO_REFRESH_COOLDOWN_MS = 15000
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
  const hitCountMapByDevice = ref<Map<string, Map<string, number>>>(new Map())
  const loadingByDevice = ref<Record<string, boolean>>({})
  const progressByDevice = ref<Record<string, PassportStampsProgress>>({})

  const refreshedInSession = new Set<string>()
  const deviceStylesTriedInSession = new Set<string>()
  const cloudInFlightKeys = new Set<string>()
  const cloudMissedInSession = new Set<string>()
  const lastRefreshAtByDevice = new Map<string, number>()
  const scheduledTimers = new Map<string, ReturnType<typeof setTimeout>>()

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

    deviceStylesTriedInSession.add(deviceId)
    try {
      const client = getPooledFmoClient(
        dev.host,
        dev.protocol || 'http',
        'passport'
      ) as PassportSourceClient
      const list = await client.getStampStyles()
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

    let cursor = 0
    const workerCount = Math.min(CLOUD_STYLE_CONCURRENCY, pending.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < pending.length) {
        const call = pending[cursor++]
        const key = `${deviceId}:${call}`
        try {
          const resolved = await fetchCloudEntitleStamp(call)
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

  function cancelScheduledRefresh(deviceId: string): void {
    const timer = scheduledTimers.get(deviceId)
    if (timer) {
      clearTimeout(timer)
      scheduledTimers.delete(deviceId)
    }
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

    cancelScheduledRefresh(deviceId)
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
              progressByDevice.value = {
                ...progressByDevice.value,
                [deviceId]: { current, total }
              }
            }
      })
      refreshedInSession.add(deviceId)
      lastRefreshAtByDevice.set(deviceId, Date.now())
      setDeviceStamps(deviceId, res.items, true)
      return res.items
    } catch (err) {
      if (!silent) {
        throw err
      }
      return stampsByDevice.value[deviceId] || EMPTY_STAMPS
    } finally {
      loadingByDevice.value = { ...loadingByDevice.value, [deviceId]: false }
    }
  }

  /**
   * 语音事件到达 / 序号变化时调度静默章册刷新：
   * - 防抖 3 秒（连续发言合并为停顿 3 秒后刷新）
   * - 最小冷却 15 秒（防止繁忙中继持续占满单 socket）
   */
  function scheduleRefreshOnActivity(deviceId: string): void {
    if (!deviceId) return
    const dev = settingsStore.addressList.find(
      (a) => a.id === deviceId && a.sourceType === 'passport'
    )
    if (!dev) return

    cancelScheduledRefresh(deviceId)
    const lastAt = lastRefreshAtByDevice.get(deviceId) || 0
    const elapsed = Date.now() - lastAt
    const delayMs = Math.max(AUTO_REFRESH_DEBOUNCE_MS, AUTO_REFRESH_COOLDOWN_MS - elapsed)

    const timer = setTimeout(() => {
      scheduledTimers.delete(deviceId)
      if (loadingByDevice.value[deviceId]) return
      void loadStamps(deviceId, { force: true, silent: true })
    }, delayMs)

    scheduledTimers.set(deviceId, timer)
  }

  return {
    stampsByDevice,
    stampStylesByDevice,
    hitCountMapByDevice,
    loadingByDevice,
    progressByDevice,
    hydrateFromCache,
    hydrateStampStylesFromCache,
    getStamps,
    getStampStyleMap,
    getStampStyle,
    getHitCountMap,
    isLoading,
    getProgress,
    loadStamps,
    loadStampStylesFromDevice,
    ensureStampStylesForCallsigns,
    scheduleRefreshOnActivity,
    cancelScheduledRefresh
  }
})
