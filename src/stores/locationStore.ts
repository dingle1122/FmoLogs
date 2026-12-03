import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { getBridge, getFmoDeviceConfig } from '@/bridge'
import { t } from '@/i18n'
import { formatCompactLocalDateTime, formatDateTime } from '@/utils/dateTime'
// @ts-ignore - legacy JS
import { normalizeHost } from '../utils/urlUtils'
import { getPlatform } from '../platform'
import { useSettingsStore } from './settingsStore'

// 上报间隔选项（秒）
export const INTERVAL_OPTIONS = [
  { value: 10, label: '10秒' },
  { value: 15, label: '15秒' },
  { value: 30, label: '30秒' },
  { value: 60, label: '1分钟' },
  { value: 120, label: '2分钟' },
  { value: 180, label: '3分钟' },
  { value: 300, label: '5分钟' },
  { value: 600, label: '10分钟' },
  { value: 900, label: '15分钟' },
  { value: 1200, label: '20分钟' },
  { value: 1800, label: '30分钟' }
]

// 滑动条上每个选项对应的位置（0–100 非线性），使 10 分钟落在视觉中间（50%）
// 前段压缩（短间隔密集），后段拉伸（长间隔稀疏）
export const SLIDER_POSITIONS = [0, 5, 10, 16, 23, 31, 40, 50, 64, 80, 100]

// 获取默认间隔（秒），默认 10 分钟
export function getDefaultInterval(): number {
  return 600
}

/**
 * 定位上报 store。
 *
 * 职责：
 * - 管理自动上报开关与间隔配置（持久化到 platform.storage）
 * - 通过 FmoApiClient 与 FMO /ws 接口通信（getCordinate / setCordinate）
 * - 通过 platform.location（Android 原生插件）获取 GPS 定位与前台服务
 * - 定时任务生命周期管理
 */
export const useLocationStore = defineStore('location', () => {
  // ========== state ==========
  const enabled = ref(false)
  const intervalSeconds = ref(getDefaultInterval())
  const currentGps = ref<{ lat: number; lng: number } | null>(null)
  const fmoCoordinate = ref<{ lat: number; lng: number } | null>(null)
  const isReporting = ref(false)
  const displayNow = ref(Date.now())
  const lastReportTimestamp = ref<number | null>(null)
  const lastReportTime = computed(() =>
    lastReportTimestamp.value
      ? formatCompactLocalDateTime(lastReportTimestamp.value, { now: displayNow.value })
      : ''
  )
  const lastReportResult = ref('')
  /** 定位权限是否已授予 */
  const permissionGranted = ref(false)
  /** 后台定位权限是否已授予（Android 10+） */
  const backgroundGranted = ref(false)
  /** 是否正在请求权限中 */
  const isRequestingPermission = ref(false)
  /** 上一次成功上报的坐标（用于漂移过滤） */
  const lastReportedPos = ref<{ lat: number; lng: number } | null>(null)
  /** 最近一次检查时间（即使跳过上报也更新通知） */
  const lastCheckTimestamp = ref<number | null>(null)
  const lastCheckTime = computed(() =>
    lastCheckTimestamp.value
      ? formatCompactLocalDateTime(lastCheckTimestamp.value, { now: displayNow.value })
      : ''
  )
  /** 手动上报中标志（用于 UI 按钮 loading 状态） */
  const isManualReporting = ref(false)
  /**
   * 手动上报当前阶段（用于 UI 显示进度）：
   *   '' / 'locating' / 'reporting' / 'awaiting'
   */
  const reportingPhase = ref<'' | 'locating' | 'reporting' | 'awaiting'>('')
  /** 手动刷新 GPS 中标志（用于"获取定位"按钮 loading） */
  const isRefreshingGps = ref(false)
  /** 拉取 FMO 坐标中标志（用于"刷新 FMO 坐标"按钮 loading） */
  const isFetchingFmo = ref(false)

  // GPS 可靠性阈值（与原生侧 FmoLocationService 对齐）
  const ACCURACY_THRESHOLD = 30 // 精度 > 30m 视为不可靠，放弃本次上报
  const DRIFT_THRESHOLD = 1 // 偏移 < 1m 视为未移动，跳过上报（仅刷新通知时间）
  const MAX_REASONABLE_SPEED = 50 // 速度 > 50m/s (180km/h) 视为疑似漂移

  // ========== 内部状态 ==========
  let isTearingDown = false
  let _initCalled = false

  // ========== 帮助方法 ==========

  /** 获取当前活跃的 FMO 地址信息 */
  function getActiveAddress(): { host: string; protocol: string } | null {
    const settingsStore = useSettingsStore()
    const host = settingsStore.fmoAddress as string
    const proto = settingsStore.protocol as string
    if (!host) return null
    return { host, protocol: proto || 'ws' }
  }

  /** 获取当前 FMO 服务器的 WebSocket URL */
  function getFmoUrl(): string {
    const addr = getActiveAddress()
    if (!addr) return ''
    const host = normalizeHost(addr.host)
    return `${addr.protocol}://${host}/ws`
  }

  /** 获取当前活跃地址的 FmoDeviceConfigCapability */
  function createClient() {
    const addr = getActiveAddress()
    if (!addr) return null
    return getFmoDeviceConfig(normalizeHost(addr.host), addr.protocol)
  }

  /** 计算两点间近似距离（米），适用于短距离 < 1km */
  function calcDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const R = 111320 // meters per degree latitude
    const dLat = (b.lat - a.lat) * R
    const dLng = (b.lng - a.lng) * R * Math.cos((a.lat * Math.PI) / 180)
    return Math.sqrt(dLat * dLat + dLng * dLng)
  }

  // ========== actions ==========

  /** 从持久化存储恢复状态，并自动处理权限与GPS */
  async function init(options: { requestPermissions?: boolean } = {}) {
    isTearingDown = false
    displayNow.value = Date.now()
    const isColdStart = !_initCalled
    if (!_initCalled) {
      _initCalled = true

      // 注册原生上报状态监听（仅一次）
      getPlatform().location.onReportStatus((result) => {
        lastReportResult.value = result.message
        if (result.isFmoCoord) {
          // FMO 坐标回执
          fmoCoordinate.value = { lat: result.latitude, lng: result.longitude }
          return
        }
        const eventTs =
          typeof result.timestamp === 'number' &&
          Number.isFinite(result.timestamp) &&
          result.timestamp > 0
            ? result.timestamp
            : Date.now()
        displayNow.value = Date.now()
        if (result.success) {
          lastReportTimestamp.value = eventTs
          currentGps.value = { lat: result.latitude, lng: result.longitude }
        }
        lastCheckTimestamp.value = eventTs
      })

      // 恢复持久化设置（经 @fmologs/app-data LocationRepository，仅一次）
      const savedConfig = await getBridge().appData.location.load()
      enabled.value = savedConfig.enabled
      const validOption = INTERVAL_OPTIONS.find((opt) => opt.value === savedConfig.intervalSeconds)
      if (validOption) {
        intervalSeconds.value = validOption.value
      }

      // 如果之前开启了，冷启动静默检查权限并恢复上报（不主动弹窗）
      if (enabled.value) {
        const settingsStore = useSettingsStore()
        // FMO 地址可能尚未加载（IndexedDB 异步），等待就绪后再启动
        if (settingsStore.fmoAddress) {
          await checkPermission()
          if (enabled.value && permissionGranted.value) {
            await startReporting()
          }
        } else {
          if (coldStartUnwatch) {
            coldStartUnwatch()
            coldStartUnwatch = null
          }
          coldStartUnwatch = watch(
            [() => settingsStore.fmoAddress, () => enabled.value],
            async ([addr, isEnabled]) => {
              if (!isEnabled || isReporting.value) {
                coldStartUnwatch?.()
                coldStartUnwatch = null
                return
              }
              if (!addr) return
              coldStartUnwatch?.()
              coldStartUnwatch = null
              await checkPermission()
              if (enabled.value && !isReporting.value && permissionGranted.value) {
                await startReporting()
              }
            }
          )
        }
      }
    }

    // 冷启动仅做静默初始化与恢复，绝不在冷启动主动弹窗请求权限
    if (isColdStart && !options.requestPermissions) {
      await checkPermission()
      return
    }

    // 以下每次进入自动定位页面都执行
    // 检查权限状态
    await checkPermission()

    // 没有权限则自动发起系统权限请求
    if (!permissionGranted.value) {
      await requestPermission()
      // 请求后再检查一次确保状态同步
      await checkPermission()
    }

    // 前台定位已授权，尝试请求后台定位（即使已授予也再调一次确保弹框）
    if (permissionGranted.value) {
      await getPlatform().location.requestBackgroundPermission()
      await checkPermission()
    }

    // 权限已授予，自动获取 GPS 坐标展示
    if (permissionGranted.value) {
      await refreshGps()
      // 同时拉取 FMO 当前坐标（server 端已知的最新位置）
      // 注意：冷启动时 settingsStore.fmoAddress 可能尚未从 IndexedDB 加载完毕，
      // 如果地址为空则静默跳过，避免误报"未配置 FMO 地址"
      if (getActiveAddress()) {
        fetchFmoCoordinate()
      }
    }

    // 如果之前开启了但还没启动（比如之前权限不足），补启动上报
    // 注意：冷启动时地址可能尚未从 IndexedDB 加载完毕，
    // 此时若跳过则交由上方的 watch 在地址就绪后补启动，
    // 避免以空地址启动原生服务导致通知栏显示"未配置地址"
    if (enabled.value && !isReporting.value && permissionGranted.value && getActiveAddress()) {
      await startReporting()
    }
  }

  /** 切换自动上报开关 */
  async function toggleEnabled() {
    enabled.value = !enabled.value
    await getBridge().appData.location.setEnabled(enabled.value)
    if (enabled.value) {
      // 开启前先确保权限已授予
      if (!permissionGranted.value) {
        await requestPermission()
      }
      if (permissionGranted.value) {
        await startReporting()
      } else {
        // 权限未授予，回退开关
        enabled.value = false
        await getBridge().appData.location.setEnabled(false)
        lastReportResult.value = t('runtime.location.needPermission')
      }
    } else {
      await stopReporting()
    }
  }

  /** 设置上报间隔（秒），从预设选项中选择最近的
   * @deprecated 使用 setIntervalByIndex 更精确
   */
  async function setInterval(seconds: number) {
    // 找到最接近的预设值
    const closest = INTERVAL_OPTIONS.reduce((prev, curr) => {
      return Math.abs(curr.value - seconds) < Math.abs(prev.value - seconds) ? curr : prev
    })
    intervalSeconds.value = closest.value
    await getBridge().appData.location.setIntervalSeconds(closest.value)
    // 如果正在上报，重启服务以应用新间隔
    if (enabled.value && isReporting.value) {
      await stopReporting()
      await startReporting()
    }
  }

  /** 通过索引设置间隔（精确选择预设选项） */
  async function setIntervalByIndex(index: number) {
    if (index < 0 || index >= INTERVAL_OPTIONS.length) return
    const option = INTERVAL_OPTIONS[index]
    intervalSeconds.value = option.value
    await getBridge().appData.location.setIntervalSeconds(option.value)
    // 如果正在上报，重启服务以应用新间隔
    if (enabled.value && isReporting.value) {
      await stopReporting()
      await startReporting()
    }
  }

  /** 获取当前间隔选项的索引 */
  function getIntervalIndex(): number {
    const index = INTERVAL_OPTIONS.findIndex((opt) => opt.value === intervalSeconds.value)
    return index >= 0 ? index : INTERVAL_OPTIONS.findIndex((opt) => opt.value === 600) // 默认10分钟
  }

  /** 格式化间隔时间为友好显示 */
  function formatInterval(seconds: number): string {
    if (seconds < 60) {
      return t('runtime.location.secondsUnit', { count: seconds })
    }
    return t('runtime.location.minutesUnit', { count: Math.round(seconds / 60) })
  }

  /**
   * 检查权限状态（不弹框），并更新 permissionGranted。
   * 仅初始化后后台静默调用；页面 UI 也通过此方法获取最新状态。
   */
  async function checkPermission(): Promise<boolean> {
    const result = await getPlatform().location.checkPermission()
    permissionGranted.value = result.granted
    backgroundGranted.value = result.backgroundGranted
    return result.granted
  }

  /**
   * 发起系统权限请求（弹出系统对话框），等待用户操作后更新状态。
   * 返回 true 表示所有权限均已授予。
   */
  async function requestPermission(): Promise<boolean> {
    if (isRequestingPermission.value) return permissionGranted.value
    isRequestingPermission.value = true
    try {
      const granted = await getPlatform().location.requestPermission()
      permissionGranted.value = granted
      return granted
    } finally {
      isRequestingPermission.value = false
    }
  }
  async function fetchFmoCoordinate(): Promise<boolean> {
    if (isFetchingFmo.value) return false
    const client = createClient()
    if (!client) {
      lastReportResult.value = t('runtime.location.noAddress')
      return false
    }
    isFetchingFmo.value = true
    try {
      const data = await client.getCoordinate()
      if (data && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        fmoCoordinate.value = { lat: data.latitude, lng: data.longitude }
        return true
      }
      return false
    } catch (err: any) {
      console.error('获取 FMO 坐标失败:', err)
      return false
    } finally {
      // 持久化连接由连接池托管，无需关闭
      isFetchingFmo.value = false
    }
  }

  /** 立即上报一次定位（带分阶段状态反馈） */
  async function reportLocation(): Promise<boolean> {
    if (isManualReporting.value) {
      // 防止重复点击
      return false
    }
    isManualReporting.value = true
    reportingPhase.value = 'locating'
    lastReportResult.value = t('runtime.location.gettingGps')

    try {
      const platform = getPlatform()

      // 阶段 1：获取 GPS
      const rawPos = await platform.location.getCurrentPosition()
      const checkTimestamp = Date.now()
      displayNow.value = checkTimestamp
      lastCheckTimestamp.value = checkTimestamp

      if (!rawPos) {
        lastReportResult.value = t('runtime.location.gpsFailed')
        return false
      }

      // 更新 GPS 展示（始终更新，即使不上报）
      currentGps.value = { lat: rawPos.latitude, lng: rawPos.longitude }

      // --- 精度门限检查 ---
      if (rawPos.accuracy > ACCURACY_THRESHOLD) {
        lastReportResult.value = t('runtime.location.lowAccuracy', {
          accuracy: rawPos.accuracy.toFixed(0),
          threshold: ACCURACY_THRESHOLD
        })
        return false
      }

      // --- 漂移过滤：与上次上报位置比较 ---
      if (lastReportedPos.value && lastReportTimestamp.value) {
        const dist = calcDistance(lastReportedPos.value, currentGps.value)
        const dtSec = (Date.now() - lastReportTimestamp.value) / 1000
        if (dtSec > 0) {
          const speed = dist / dtSec
          if (speed > MAX_REASONABLE_SPEED) {
            lastReportResult.value = t('runtime.location.abnormalSpeed', {
              speed: speed.toFixed(1)
            })
            return false
          }
        }
        if (dist < DRIFT_THRESHOLD) {
          lastReportResult.value = t('runtime.location.unchangedPos', {
            dist: dist.toFixed(1),
            threshold: DRIFT_THRESHOLD
          })
          return true
        }
      }

      // 阶段 2：上报到 FMO
      reportingPhase.value = 'reporting'
      lastReportResult.value = t('runtime.location.reportingToFmo')

      const client = createClient()
      if (!client) {
        lastReportResult.value = t('runtime.location.noAddress')
        return false
      }
      try {
        await client.setCoordinate(rawPos.latitude, rawPos.longitude)
        lastReportTimestamp.value = checkTimestamp
        lastReportedPos.value = { lat: rawPos.latitude, lng: rawPos.longitude }
        lastReportResult.value = t('runtime.location.reportSuccessTime', {
          time: formatDateTime(checkTimestamp, { dateFormat: 'none', timeFormat: 'HH:mm:ss' })
        })

        // 阶段 3：等 FMO 回执（不阻塞 reportLocation 返回，但更新 UI 状态）
        reportingPhase.value = 'awaiting'
        if (awaitingTimer !== null) {
          window.clearTimeout(awaitingTimer)
        }
        awaitingTimer = window.setTimeout(() => {
          awaitingTimer = null
          if (!isTearingDown) {
            fetchFmoCoordinate()
          }
          // 5s 后清除"等待中"状态
          if (reportingPhase.value === 'awaiting') {
            reportingPhase.value = ''
          }
        }, 5000)
        return true
      } catch (err: any) {
        lastReportResult.value = t('runtime.location.reportFailedTime', {
          time: formatDateTime(Date.now(), { dateFormat: 'none', timeFormat: 'HH:mm:ss' }),
          error: err?.message || String(err)
        })
        return false
      } finally {
        // 持久化连接由连接池托管，无需关闭
      }
    } finally {
      isManualReporting.value = false
      // 注意：reportingPhase 在 'awaiting' 状态下由 setTimeout 自行清理；
      // 其他失败/跳过分支这里立即清空
      if (reportingPhase.value !== 'awaiting') {
        reportingPhase.value = ''
      }
    }
  }

  /** 仅获取 GPS 坐标（不上报） */
  async function refreshGps(): Promise<boolean> {
    if (isRefreshingGps.value) return false
    if (!permissionGranted.value) {
      await checkPermission()
      if (!permissionGranted.value) {
        lastReportResult.value = t('runtime.location.noPermission')
        return false
      }
    }
    isRefreshingGps.value = true
    try {
      const pos = await getPlatform().location.getCurrentPosition()
      if (pos) {
        currentGps.value = { lat: pos.latitude, lng: pos.longitude }
        return true
      }
      return false
    } finally {
      isRefreshingGps.value = false
    }
  }

  /** 设置 FMO 配置到原生侧（用于息屏定时上报） */
  async function setFmoConfigAction() {
    const fmoUrl = getFmoUrl()
    if (!fmoUrl) return
    try {
      await getPlatform().location.setFmoConfig(fmoUrl, intervalSeconds.value)
    } catch (e) {
      console.warn('[locationStore] setFmoConfig failed:', e)
    }
  }

  /** 启动定时上报 */
  async function startReporting() {
    if (isTearingDown || isReporting.value) return

    // 再次确认权限（toggleEnabled 已请求过，此处做兜底检查）
    if (!permissionGranted.value) {
      await checkPermission()
    }
    if (!permissionGranted.value) {
      console.warn('[locationStore] 定位权限未授予，无法启动上报')
      return
    }

    // 配置 FMO URL 到原生侧
    await setFmoConfigAction()

    // 启动前台服务（原生侧接管定时上报 + 通知栏管理）
    try {
      await getPlatform().location.startForegroundService(
        t('runtime.location.foregroundTitle'),
        t('runtime.location.foregroundWaiting', {
          interval: formatInterval(intervalSeconds.value)
        }),
        intervalSeconds.value
      )
      isReporting.value = true
    } catch (e) {
      console.warn('[locationStore] 启动前台服务失败:', e)
    }
  }

  /** 停止定时上报 */
  async function stopReporting() {
    isReporting.value = false

    try {
      await getPlatform().location.stopForegroundService()
    } catch (e) {
      console.warn('[locationStore] 停止前台服务失败:', e)
    }
  }

  let awaitingTimer: number | null = null
  let coldStartUnwatch: (() => void) | null = null

  /** 组件卸载时清理 */
  function teardown() {
    isTearingDown = true
    if (coldStartUnwatch) {
      coldStartUnwatch()
      coldStartUnwatch = null
    }
    if (awaitingTimer !== null) {
      window.clearTimeout(awaitingTimer)
      awaitingTimer = null
    }
    if (reportingPhase.value === 'awaiting') {
      reportingPhase.value = ''
    }
  }

  return {
    // state
    enabled,
    intervalSeconds,
    currentGps,
    fmoCoordinate,
    isReporting,
    lastReportTimestamp,
    lastReportTime,
    lastReportResult,
    permissionGranted,
    backgroundGranted,
    isRequestingPermission,
    lastReportedPos,
    lastCheckTimestamp,
    lastCheckTime,
    isManualReporting,
    reportingPhase,
    isRefreshingGps,
    isFetchingFmo,
    // actions
    init,
    toggleEnabled,
    setInterval,
    setIntervalByIndex,
    getIntervalIndex,
    fetchFmoCoordinate,
    reportLocation,
    refreshGps,
    startReporting,
    stopReporting,
    teardown,
    checkPermission,
    requestPermission,
    // constants & utils
    INTERVAL_OPTIONS,
    formatInterval
  }
})
