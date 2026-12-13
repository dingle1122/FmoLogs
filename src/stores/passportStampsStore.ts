import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { PassportSourceClient, PassportStampItem } from '@fmologs/adapter-passport'
import { getPooledFmoClient } from '@/bridge'
import { useSettingsStore } from './settingsStore'

const STAMPS_LS_PREFIX = 'fmologs_passport_stamps_v1:'
const AUTO_REFRESH_DEBOUNCE_MS = 3000
const AUTO_REFRESH_COOLDOWN_MS = 15000

const EMPTY_STAMPS: PassportStampItem[] = []
const EMPTY_HIT_COUNT_MAP = new Map<string, number>()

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

export const usePassportStampsStore = defineStore('passportStamps', () => {
  const settingsStore = useSettingsStore()

  const stampsByDevice = ref<Record<string, PassportStampItem[]>>({})
  const hitCountMapByDevice = ref<Map<string, Map<string, number>>>(new Map())
  const loadingByDevice = ref<Record<string, boolean>>({})
  const progressByDevice = ref<Record<string, PassportStampsProgress>>({})

  const refreshedInSession = new Set<string>()
  const lastRefreshAtByDevice = new Map<string, number>()
  const scheduledTimers = new Map<string, ReturnType<typeof setTimeout>>()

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
    hitCountMapByDevice,
    loadingByDevice,
    progressByDevice,
    hydrateFromCache,
    getStamps,
    getHitCountMap,
    isLoading,
    getProgress,
    loadStamps,
    scheduleRefreshOnActivity,
    cancelScheduledRefresh
  }
})
