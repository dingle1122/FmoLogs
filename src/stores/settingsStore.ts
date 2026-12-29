import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { SourceCapabilities } from '@fmologs/qso-core'
import { FMO_CAPABILITIES } from '@fmologs/adapter-fmo'
import { PASSPORT_CAPABILITIES, normalizePassportHost } from '@fmologs/adapter-passport'
import { validateThemeCss } from '@fmologs/app-data'
import { t } from '@/i18n'
import { getTodayUtcDateString } from '@/utils/dateTime'
import {
  getBridge,
  saveFmoSourceList,
  loadFmoSourceList,
  queryContactCounts,
  ensureFmoRpcConnected,
  getFmoDeviceConfig,
  probePassportInfo,
  downloadFmoBackupToFile,
  type BackupProgressState,
  type DeviceSourceType
} from '@/bridge'
// @ts-ignore - legacy JS
import { buildHttpUrl, normalizeHost, normalizeWebSocketEndpoint } from '../utils/urlUtils'
import {
  DEFAULT_THEME_ID,
  applyThemeCss,
  clearAppliedThemeCss,
  normalizeThemeCss,
  type CustomThemePreset,
  type ThemeActionResult
} from '../utils/themeManager'

export type DashboardPanelId =
  | 'reachability-info'
  | 'recent-speaking'
  | 'speaking-history'
  | 'today-contacts'

export interface DashboardPanelLayout {
  id: DashboardPanelId
  visible: boolean
}

export type DashboardStationInfoCardId =
  | 'station'
  | 'contact-stats'
  | 'device'
  | 'radio-setup'
  | 'coordinate'
  | 'grid'
  | 'audio-control'
  | 'screen-mode'

export interface DashboardStationInfoCardLayout {
  id: DashboardStationInfoCardId
  visible: boolean
}

export type DashboardHeroElementId =
  | 'local-time'
  | 'utc-time'
  | 'watermark'
  | 'callsign'
  | 'contact-meta'
  | 'server-name'
  | 'grid'
  | 'address'
  | 'geo'
  | 'duration'

export type DashboardHeroElementVisibility = Record<DashboardHeroElementId, boolean>

const DEFAULT_DASHBOARD_LAYOUT: DashboardPanelLayout[] = [
  { id: 'reachability-info', visible: true },
  { id: 'recent-speaking', visible: true },
  { id: 'speaking-history', visible: true },
  { id: 'today-contacts', visible: true }
]

const DEFAULT_DASHBOARD_STATION_INFO_LAYOUT: DashboardStationInfoCardLayout[] = [
  { id: 'station', visible: true },
  { id: 'contact-stats', visible: true },
  { id: 'device', visible: true },
  { id: 'radio-setup', visible: true },
  { id: 'coordinate', visible: true },
  { id: 'grid', visible: true },
  { id: 'screen-mode', visible: true },
  { id: 'audio-control', visible: true }
]

const DEFAULT_DASHBOARD_HERO_ELEMENTS: DashboardHeroElementVisibility = {
  'local-time': true,
  'utc-time': true,
  watermark: true,
  callsign: true,
  'contact-meta': true,
  'server-name': true,
  grid: true,
  address: true,
  geo: true,
  duration: true
}

interface UserInfo {
  callsign: string
  uid: number | null
  wlanIP: string
  grid?: string
}

interface AddressItem {
  id: string
  numId?: number
  sourceType?: DeviceSourceType
  name: string
  host: string
  protocol: string
  userInfo?: UserInfo
}

interface AddressStorage {
  addresses: AddressItem[]
  activeId: string | null
  selectedIds: string[]
  multiSelectMode?: boolean
}

function normalizeCallsign(callsign: unknown): string {
  return typeof callsign === 'string' ? callsign.trim().toUpperCase() : ''
}

interface ActionResult {
  success: boolean
  message?: string
  reconnect?: boolean
  id?: string
}

interface ThemeStorage {
  themes: CustomThemePreset[]
  activeId: string
}

/**
 * 设置/存储 store（替代 composables/useSettings.js）。
 *
 * 职责：
 * - 多地址管理（fmoAddresses 通过 db.js 的 IndexedDB 读写）
 * - 全局音量、音频播放状态（通过 platform.storage 跨端持久化）
 * - 今日通联呼号、通联次数（从 IndexedDB 派生）
 * - 备份导出、连接验证、用户信息刷新等 actions
 */
export const useSettingsStore = defineStore('settings', () => {
  // ========== state ==========
  const fmoAddressStorage = ref<AddressStorage>({
    addresses: [],
    activeId: null,
    selectedIds: []
  })
  const todayContactedCallsigns = ref<Set<string>>(new Set())
  const contactCounts = ref<Map<string, number>>(new Map())

  const selectedAddressIds = ref<string[]>([])
  const multiSelectMode = ref(false)

  const audioVolume = ref(100)
  const audioPlaying = ref(false)
  const prioritizeToday = ref(false)
  const customThemes = ref<CustomThemePreset[]>([])
  const activeThemeId = ref(DEFAULT_THEME_ID)
  const dashboardLayout = ref<DashboardPanelLayout[]>(cloneDefaultDashboardLayout())
  const dashboardStationInfoLayout = ref<DashboardStationInfoCardLayout[]>(
    cloneDefaultDashboardStationInfoLayout()
  )
  const dashboardHeroElements = ref<DashboardHeroElementVisibility>(
    cloneDefaultDashboardHeroElements()
  )

  const isHttps = window.location.protocol === 'https:'
  const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  )

  // ========== getters ==========
  const activeAddress = computed<AddressItem | null>(() => {
    if (!fmoAddressStorage.value.activeId) return null
    return (
      fmoAddressStorage.value.addresses.find((a) => a.id === fmoAddressStorage.value.activeId) ||
      null
    )
  })

  const fmoAddress = computed(() => activeAddress.value?.host || '')
  const activeSourceType = computed<DeviceSourceType>(() =>
    activeAddress.value?.sourceType === 'passport' ? 'passport' : 'fmo'
  )
  const activeCapabilities = computed<SourceCapabilities>(() =>
    activeSourceType.value === 'passport' ? PASSPORT_CAPABILITIES : FMO_CAPABILITIES
  )
  const hasPassportSource = computed(() =>
    fmoAddressStorage.value.addresses.some((a) => a.sourceType === 'passport')
  )
  const protocol = computed(
    () => activeAddress.value?.protocol || (activeSourceType.value === 'passport' ? 'http' : 'ws')
  )
  const addressList = computed(() => fmoAddressStorage.value.addresses)
  const activeAddressId = computed(() => fmoAddressStorage.value.activeId)

  const remoteControlUrl = computed(() => {
    if (!fmoAddress.value) return '#'
    if (activeSourceType.value === 'passport') {
      return buildHttpUrl(fmoAddress.value, '/', protocol.value)
    }
    return buildHttpUrl(fmoAddress.value, '/remote.html', protocol.value)
  })

  const themeList = computed(() => [
    {
      id: DEFAULT_THEME_ID,
      name: t('runtime.settings.defaultTheme'),
      css: '',
      createdAt: 0,
      updatedAt: 0,
      builtin: true
    },
    ...customThemes.value.map((theme) => ({
      ...theme,
      builtin: false
    }))
  ])

  function normalizeEndpointForType(
    host: string,
    proto: string,
    sourceType: DeviceSourceType = 'fmo'
  ): { host: string; protocol: string } {
    if (sourceType === 'passport') {
      const raw = String(host || '').trim()
      const explicitHttps = /^https:\/\//i.test(raw)
      const explicitHttp = /^http:\/\//i.test(raw)
      const resolvedProto = explicitHttps
        ? 'https'
        : explicitHttp
          ? 'http'
          : String(proto || '')
                .toLowerCase()
                .startsWith('https')
            ? 'https'
            : 'http'
      return {
        host: normalizePassportHost(raw),
        protocol: resolvedProto
      }
    }
    return normalizeWebSocketEndpoint(host, proto)
  }

  function normalizeAddressItem(address: AddressItem): boolean {
    const sourceType: DeviceSourceType = address.sourceType === 'passport' ? 'passport' : 'fmo'
    const endpoint = normalizeEndpointForType(address.host, address.protocol, sourceType)
    if (!endpoint.host) return false

    const changed =
      address.host !== endpoint.host ||
      address.protocol !== endpoint.protocol ||
      address.sourceType !== sourceType
    if (changed) {
      address.sourceType = sourceType
      address.host = endpoint.host
      address.protocol = endpoint.protocol
    }
    return changed
  }

  async function fetchDeviceUserInfo(
    host: string,
    proto: string,
    sourceType: DeviceSourceType = 'fmo'
  ): Promise<UserInfo | null> {
    if (sourceType === 'passport') {
      const info = await probePassportInfo(host, proto)
      return {
        callsign: normalizeCallsign(info.call),
        uid: info.uid || null,
        wlanIP: '',
        grid: info.grid || ''
      }
    }
    const deviceConfig = getFmoDeviceConfig(host, proto)
    const userInfo: any = await deviceConfig.getUserInfo()
    if (!userInfo) return null
    return {
      callsign: normalizeCallsign(userInfo.callsign),
      uid: userInfo.uid || null,
      wlanIP: userInfo.wlanIP || ''
    }
  }

  function cloneDefaultDashboardLayout(): DashboardPanelLayout[] {
    return DEFAULT_DASHBOARD_LAYOUT.map((panel) => ({ ...panel }))
  }

  function cloneDefaultDashboardStationInfoLayout(): DashboardStationInfoCardLayout[] {
    return DEFAULT_DASHBOARD_STATION_INFO_LAYOUT.map((card) => ({ ...card }))
  }

  function cloneDefaultDashboardHeroElements(): DashboardHeroElementVisibility {
    return { ...DEFAULT_DASHBOARD_HERO_ELEMENTS }
  }

  function normalizeDashboardLayout(value: unknown): DashboardPanelLayout[] {
    const knownIds = new Set(DEFAULT_DASHBOARD_LAYOUT.map((panel) => panel.id))
    const normalized: DashboardPanelLayout[] = []

    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === 'object' &&
          'id' in item &&
          typeof item.id === 'string' &&
          knownIds.has(item.id as DashboardPanelId) &&
          !normalized.some((panel) => panel.id === item.id)
        ) {
          normalized.push({
            id: item.id as DashboardPanelId,
            visible: !('visible' in item) || item.visible !== false
          })
        }
      }
    }

    for (const [defaultIndex, panel] of DEFAULT_DASHBOARD_LAYOUT.entries()) {
      if (!normalized.some((item) => item.id === panel.id)) {
        normalized.splice(Math.min(defaultIndex, normalized.length), 0, { ...panel })
      }
    }

    return normalized
  }

  function normalizeDashboardStationInfoLayout(value: unknown): DashboardStationInfoCardLayout[] {
    const knownIds = new Set(DEFAULT_DASHBOARD_STATION_INFO_LAYOUT.map((card) => card.id))
    const normalized: DashboardStationInfoCardLayout[] = []

    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === 'object' &&
          'id' in item &&
          typeof item.id === 'string' &&
          knownIds.has(item.id as DashboardStationInfoCardId) &&
          !normalized.some((card) => card.id === item.id)
        ) {
          normalized.push({
            id: item.id as DashboardStationInfoCardId,
            visible: !('visible' in item) || item.visible !== false
          })
        }
      }
    }

    for (const [defaultIndex, card] of DEFAULT_DASHBOARD_STATION_INFO_LAYOUT.entries()) {
      if (!normalized.some((item) => item.id === card.id)) {
        normalized.splice(Math.min(defaultIndex, normalized.length), 0, { ...card })
      }
    }

    return normalized
  }

  function normalizeDashboardHeroElements(value: unknown): DashboardHeroElementVisibility {
    if (!value || typeof value !== 'object') return cloneDefaultDashboardHeroElements()

    const parsed = value as Record<string, unknown>
    const legacyClockVisible = typeof parsed.clock === 'boolean' ? parsed.clock : undefined
    const legacySpeakerDetailsVisible =
      typeof parsed['speaker-details'] === 'boolean' ? parsed['speaker-details'] : undefined

    return Object.fromEntries(
      Object.entries(DEFAULT_DASHBOARD_HERO_ELEMENTS).map(([id, defaultVisible]) => {
        let visible = typeof parsed[id] === 'boolean' ? parsed[id] : defaultVisible
        if ((id === 'local-time' || id === 'utc-time') && legacyClockVisible !== undefined) {
          visible = legacyClockVisible
        }
        if (
          (id === 'server-name' || id === 'grid' || id === 'address') &&
          legacySpeakerDetailsVisible !== undefined
        ) {
          visible = legacySpeakerDetailsVisible
        }
        return [id, visible]
      })
    ) as DashboardHeroElementVisibility
  }

  async function persistDashboardConfig() {
    await getBridge().appData.dashboard.save({
      layout: dashboardLayout.value,
      heroElements: dashboardHeroElements.value,
      stationInfoLayout: dashboardStationInfoLayout.value
    })
  }

  async function initDashboardLayout() {
    const cfg = await getBridge().appData.dashboard.load()
    dashboardLayout.value = normalizeDashboardLayout(cfg.layout)
    dashboardStationInfoLayout.value = normalizeDashboardStationInfoLayout(cfg.stationInfoLayout)
    dashboardHeroElements.value = normalizeDashboardHeroElements(cfg.heroElements)
  }

  async function moveDashboardPanel(id: DashboardPanelId, direction: -1 | 1) {
    const currentIndex = dashboardLayout.value.findIndex((panel) => panel.id === id)
    if (currentIndex < 0) {
      return
    }

    let targetIndex = currentIndex + direction
    while (
      targetIndex >= 0 &&
      targetIndex < dashboardLayout.value.length &&
      !dashboardLayout.value[targetIndex].visible
    ) {
      targetIndex += direction
    }

    if (targetIndex < 0 || targetIndex >= dashboardLayout.value.length) return

    const nextLayout = [...dashboardLayout.value]
    const targetPanel = nextLayout[targetIndex]
    nextLayout[targetIndex] = nextLayout[currentIndex]
    nextLayout[currentIndex] = targetPanel
    dashboardLayout.value = nextLayout
    await persistDashboardConfig()
  }

  async function setDashboardPanelVisible(id: DashboardPanelId, visible: boolean) {
    dashboardLayout.value = dashboardLayout.value.map((panel) =>
      panel.id === id ? { ...panel, visible } : panel
    )
    await persistDashboardConfig()
  }

  async function moveDashboardStationInfoCard(id: DashboardStationInfoCardId, direction: -1 | 1) {
    const currentIndex = dashboardStationInfoLayout.value.findIndex((card) => card.id === id)
    if (currentIndex < 0) {
      return
    }

    let targetIndex = currentIndex + direction
    while (
      targetIndex >= 0 &&
      targetIndex < dashboardStationInfoLayout.value.length &&
      !dashboardStationInfoLayout.value[targetIndex].visible
    ) {
      targetIndex += direction
    }

    if (targetIndex < 0 || targetIndex >= dashboardStationInfoLayout.value.length) return

    const nextLayout = [...dashboardStationInfoLayout.value]
    const targetCard = nextLayout[targetIndex]
    nextLayout[targetIndex] = nextLayout[currentIndex]
    nextLayout[currentIndex] = targetCard
    dashboardStationInfoLayout.value = nextLayout
    await persistDashboardConfig()
  }

  async function setDashboardStationInfoCardVisible(
    id: DashboardStationInfoCardId,
    visible: boolean
  ) {
    dashboardStationInfoLayout.value = dashboardStationInfoLayout.value.map((card) =>
      card.id === id ? { ...card, visible } : card
    )
    await persistDashboardConfig()
  }

  async function resetDashboardLayout() {
    dashboardLayout.value = cloneDefaultDashboardLayout()
    dashboardStationInfoLayout.value = cloneDefaultDashboardStationInfoLayout()
    dashboardHeroElements.value = cloneDefaultDashboardHeroElements()
    await persistDashboardConfig()
  }

  async function setDashboardHeroElementVisible(id: DashboardHeroElementId, visible: boolean) {
    dashboardHeroElements.value = {
      ...dashboardHeroElements.value,
      [id]: visible
    }
    await persistDashboardConfig()
  }

  // ========== 音量 / 播放状态（经 @fmologs/app-data PreferencesRepository 管理） ==========
  async function initAudioVolume() {
    audioVolume.value = await getBridge().appData.preferences.getAudioVolume()
  }

  async function setAudioVolume(value: number | string) {
    const num = Number(value)
    audioVolume.value = await getBridge().appData.preferences.setAudioVolume(
      Number.isNaN(num) ? 100 : num
    )
  }

  async function initAudioPlaying() {
    audioPlaying.value = await getBridge().appData.preferences.getAudioPlaying()
  }

  async function setAudioPlaying(value: boolean) {
    audioPlaying.value = !!value
    await getBridge().appData.preferences.setAudioPlaying(audioPlaying.value)
  }

  async function initPrioritizeToday() {
    prioritizeToday.value = await getBridge().appData.preferences.getPrioritizeToday()
  }

  async function setPrioritizeToday(value: boolean) {
    prioritizeToday.value = !!value
    await getBridge().appData.preferences.setPrioritizeToday(prioritizeToday.value)
  }

  async function loadThemeStorage(): Promise<ThemeStorage> {
    const appData = getBridge().appData
    const [themes, activeId] = await Promise.all([
      appData.theme.listThemes(),
      appData.theme.getActiveThemeId()
    ])
    return {
      themes: themes.map((item) => ({
        id: item.id || '',
        name: item.name || '',
        css: normalizeThemeCss(item.css || ''),
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now()
      })),
      activeId: activeId || DEFAULT_THEME_ID
    }
  }

  async function persistThemeStorage() {
    const appData = getBridge().appData
    await appData.theme.saveThemes(customThemes.value)
    await appData.theme.setActiveThemeId(activeThemeId.value)
  }

  function applyActiveTheme() {
    if (activeThemeId.value === DEFAULT_THEME_ID) {
      clearAppliedThemeCss()
      return
    }

    const activeTheme = customThemes.value.find((theme) => theme.id === activeThemeId.value)
    if (!activeTheme || !validateThemeCss(activeTheme.css).valid) {
      activeThemeId.value = DEFAULT_THEME_ID
      clearAppliedThemeCss()
      return
    }

    if (!applyThemeCss(activeTheme.css)) {
      activeThemeId.value = DEFAULT_THEME_ID
      clearAppliedThemeCss()
    }
  }

  async function initThemeSettings() {
    const storage = await loadThemeStorage()
    customThemes.value = storage.themes
    activeThemeId.value = storage.activeId

    if (
      activeThemeId.value !== DEFAULT_THEME_ID &&
      !customThemes.value.some((theme) => theme.id === activeThemeId.value)
    ) {
      activeThemeId.value = DEFAULT_THEME_ID
    }

    applyActiveTheme()
    await persistThemeStorage()
  }

  async function fetchThemeCssFromUrl(
    url: string
  ): Promise<{ ok: boolean; status: number; cssText: string }> {
    const response = await getBridge().engine.hooks.httpFetch(url, { cache: 'no-store' })
    if (!response.ok) {
      return { ok: false, status: response.status, cssText: '' }
    }
    const cssText = await response.text()
    return { ok: true, status: response.status, cssText }
  }

  async function importCustomTheme(name: string, cssText: string): Promise<ThemeActionResult> {
    const normalizedCss = normalizeThemeCss(cssText)
    const trimmedName = name.trim()

    if (!trimmedName) {
      return { success: false, message: t('runtime.settings.themeNameRequired') }
    }

    if (!normalizedCss) {
      return { success: false, message: t('runtime.settings.themeCssEmpty') }
    }

    if (normalizedCss.length > 200 * 1024) {
      return { success: false, message: t('runtime.settings.themeTooLarge') }
    }

    const cssCheck = validateThemeCss(normalizedCss)
    if (!cssCheck.valid) {
      if (cssCheck.errorCode === 'CSS_EMPTY') {
        return { success: false, message: t('runtime.settings.themeCssEmpty') }
      }
      if (cssCheck.errorCode === 'CSS_TOO_LARGE') {
        return { success: false, message: t('runtime.settings.themeTooLarge') }
      }
      return { success: false, message: t('runtime.settings.themeCssInvalid') }
    }

    const now = Date.now()
    const existing = customThemes.value.find((theme) => theme.name === trimmedName)

    if (existing) {
      existing.css = normalizedCss
      existing.updatedAt = now
      activeThemeId.value = existing.id
      applyActiveTheme()
      await persistThemeStorage()
      return { success: true, message: t('runtime.settings.themeUpdated', { name: trimmedName }) }
    }

    const theme: CustomThemePreset = {
      id: `theme_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      css: normalizedCss,
      createdAt: now,
      updatedAt: now
    }

    customThemes.value.unshift(theme)
    activeThemeId.value = theme.id
    applyActiveTheme()
    await persistThemeStorage()
    return { success: true, message: t('runtime.settings.themeImported', { name: trimmedName }) }
  }

  async function setActiveTheme(themeId: string): Promise<ThemeActionResult> {
    if (themeId !== DEFAULT_THEME_ID && !customThemes.value.some((theme) => theme.id === themeId)) {
      return { success: false, message: t('runtime.settings.themeNotFound') }
    }

    activeThemeId.value = themeId
    applyActiveTheme()
    await persistThemeStorage()

    if (themeId !== DEFAULT_THEME_ID && activeThemeId.value !== themeId) {
      return {
        success: false,
        message: t('runtime.settings.themeCssInvalid')
      }
    }

    return {
      success: true,
      message:
        themeId === DEFAULT_THEME_ID
          ? t('runtime.settings.themeSwitchedDefault')
          : t('runtime.settings.themeSwitched')
    }
  }

  async function deleteCustomTheme(themeId: string): Promise<ThemeActionResult> {
    const index = customThemes.value.findIndex((theme) => theme.id === themeId)
    if (index === -1) {
      return { success: false, message: t('runtime.settings.themeNotFound') }
    }

    const [removedTheme] = customThemes.value.splice(index, 1)
    if (activeThemeId.value === themeId) {
      activeThemeId.value = DEFAULT_THEME_ID
      clearAppliedThemeCss()
    }

    await persistThemeStorage()

    return {
      success: true,
      message: t('runtime.settings.themeDeletedName', { name: removedTheme.name })
    }
  }

  async function renameCustomTheme(themeId: string, name: string): Promise<ThemeActionResult> {
    const trimmedName = name.trim()
    if (!trimmedName) {
      return { success: false, message: t('runtime.settings.themeNameRequired') }
    }

    const targetTheme = customThemes.value.find((theme) => theme.id === themeId)
    if (!targetTheme) {
      return { success: false, message: t('runtime.settings.themeNotFound') }
    }

    const duplicateTheme = customThemes.value.find(
      (theme) => theme.id !== themeId && theme.name === trimmedName
    )
    if (duplicateTheme) {
      return { success: false, message: t('runtime.settings.themeDuplicateName') }
    }

    targetTheme.name = trimmedName
    targetTheme.updatedAt = Date.now()
    await persistThemeStorage()

    return { success: true, message: t('runtime.settings.themeRenamed', { name: trimmedName }) }
  }

  // ========== 地址初始化与管理 ==========
  async function initFmoAddress(): Promise<boolean> {
    await initAudioVolume()
    await initAudioPlaying()
    await initPrioritizeToday()
    await initThemeSettings()
    await initDashboardLayout()

    const storage: AddressStorage = (await loadFmoSourceList()) as unknown as AddressStorage
    let addressStorageChanged = false
    storage.addresses.forEach((address) => {
      if (normalizeAddressItem(address)) addressStorageChanged = true
    })
    fmoAddressStorage.value = storage

    selectedAddressIds.value = storage.selectedIds || []
    multiSelectMode.value = storage.multiSelectMode || false

    if (storage.addresses.length > 0) {
      if (addressStorageChanged) await saveFmoSourceList(storage)

      if (storage.activeId) {
        const activeAddr = storage.addresses.find((a) => a.id === storage.activeId)
        if (activeAddr && !activeAddr.userInfo?.callsign) {
          try {
            const addrType: DeviceSourceType =
              activeAddr.sourceType === 'passport' ? 'passport' : 'fmo'
            const host =
              addrType === 'passport'
                ? normalizePassportHost(activeAddr.host)
                : normalizeHost(activeAddr.host)
            const userInfo = await fetchDeviceUserInfo(host, activeAddr.protocol, addrType)

            const index = fmoAddressStorage.value.addresses.findIndex(
              (a) => a.id === storage.activeId
            )
            if (index !== -1 && userInfo) {
              fmoAddressStorage.value.addresses[index] = {
                ...fmoAddressStorage.value.addresses[index],
                userInfo
              }
              await saveFmoSourceList(fmoAddressStorage.value)
            }
          } catch (err) {
            console.log('初始化时获取用户信息失败:', err)
          }
        }
      }

      return true
    }

    return false
  }

  async function validateConnection(
    host: string,
    proto: string,
    sourceType: DeviceSourceType = 'fmo'
  ): Promise<boolean> {
    return ensureFmoRpcConnected(host, proto, sourceType)
  }

  function generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 11)
  }

  function generateNumId(): number {
    const usedIds = new Set(fmoAddressStorage.value.addresses.map((a) => a.numId).filter(Boolean))
    let id = 1
    while (usedIds.has(id)) id++
    return id
  }

  async function toggleAddressSelection(id: string) {
    const index = selectedAddressIds.value.indexOf(id)
    if (index === -1) {
      selectedAddressIds.value.push(id)
    } else {
      selectedAddressIds.value.splice(index, 1)
    }
    fmoAddressStorage.value.selectedIds = [...selectedAddressIds.value]
    await saveFmoSourceList(fmoAddressStorage.value)
  }

  async function setMultiSelectMode(value: boolean) {
    multiSelectMode.value = value
    fmoAddressStorage.value.multiSelectMode = value
    await saveFmoSourceList(fmoAddressStorage.value)
  }

  function isValidHostAddress(address: string): boolean {
    let host = normalizeHost(address).replace(/\/.*$/, '')
    if (!host) return false

    // 处理 IPv6（如 [::1] 或 [::1]:8080）
    const ipv6Match = host.match(/^\[([0-9a-fA-F:]+)\](?::(\d+))?$/)
    if (ipv6Match) {
      if (ipv6Match[2]) {
        const port = parseInt(ipv6Match[2], 10)
        if (port < 1 || port > 65535) return false
      }
      return true
    }

    const portMatch = host.match(/^(.+):(\d+)$/)
    if (portMatch) {
      host = portMatch[1]
      const port = parseInt(portMatch[2], 10)
      if (port < 1 || port > 65535) return false
    }

    const ipv4Regex =
      /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/
    const domainRegex =
      /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/
    return ipv4Regex.test(host) || domainRegex.test(host)
  }

  async function addFmoAddress(
    name: string,
    host: string,
    proto: string,
    sourceType: DeviceSourceType = 'fmo'
  ): Promise<ActionResult> {
    const resolvedType: DeviceSourceType = sourceType === 'passport' ? 'passport' : 'fmo'
    const endpoint = normalizeEndpointForType(host, proto, resolvedType)
    if (!isValidHostAddress(endpoint.host)) {
      return { success: false, message: t('runtime.settings.invalidHost') }
    }

    const exists = fmoAddressStorage.value.addresses.some((a) => {
      const aType: DeviceSourceType = a.sourceType === 'passport' ? 'passport' : 'fmo'
      const current = normalizeEndpointForType(a.host, a.protocol, aType)
      return (
        aType === resolvedType &&
        current.host === endpoint.host &&
        current.protocol === endpoint.protocol
      )
    })
    if (exists) {
      return { success: false, message: t('runtime.settings.addressDuplicate') }
    }

    const id = generateId()
    const numId = generateNumId()
    const newAddress: AddressItem = {
      id,
      numId,
      sourceType: resolvedType,
      name: name || endpoint.host,
      host: endpoint.host,
      protocol: endpoint.protocol
    }

    try {
      const userInfo = await fetchDeviceUserInfo(endpoint.host, endpoint.protocol, resolvedType)
      if (userInfo) {
        newAddress.userInfo = userInfo
      }
    } catch (err) {
      console.log('获取用户信息失败:', err)
    }

    fmoAddressStorage.value.addresses.push(newAddress)
    fmoAddressStorage.value.activeId = id

    await saveFmoSourceList(fmoAddressStorage.value)
    return { success: true, message: t('runtime.settings.addressAdded'), id, reconnect: true }
  }

  async function updateFmoAddress(
    id: string,
    name: string,
    host: string,
    proto: string,
    sourceType?: DeviceSourceType
  ): Promise<ActionResult> {
    const index = fmoAddressStorage.value.addresses.findIndex((a) => a.id === id)
    if (index === -1) {
      return { success: false, message: t('runtime.settings.addressNotFound') }
    }

    const prevAddr = fmoAddressStorage.value.addresses[index]
    const prevType: DeviceSourceType = prevAddr.sourceType === 'passport' ? 'passport' : 'fmo'
    const resolvedType: DeviceSourceType = sourceType
      ? sourceType === 'passport'
        ? 'passport'
        : 'fmo'
      : prevType
    const endpoint = normalizeEndpointForType(host, proto, resolvedType)
    if (!isValidHostAddress(endpoint.host)) {
      return { success: false, message: t('runtime.settings.invalidHost') }
    }

    const duplicate = fmoAddressStorage.value.addresses.some((a, i) => {
      if (i === index) return false
      const aType: DeviceSourceType = a.sourceType === 'passport' ? 'passport' : 'fmo'
      const current = normalizeEndpointForType(a.host, a.protocol, aType)
      return (
        aType === resolvedType &&
        current.host === endpoint.host &&
        current.protocol === endpoint.protocol
      )
    })
    if (duplicate) {
      return { success: false, message: t('runtime.settings.addressDuplicate') }
    }

    const prevEndpoint = normalizeEndpointForType(prevAddr.host, prevAddr.protocol, prevType)
    const endpointChanged =
      prevEndpoint.host !== endpoint.host ||
      prevEndpoint.protocol !== endpoint.protocol ||
      prevType !== resolvedType

    const nextAddr: AddressItem = {
      ...prevAddr,
      sourceType: resolvedType,
      name: name || endpoint.host,
      host: endpoint.host,
      protocol: endpoint.protocol
    }
    if (endpointChanged) {
      delete nextAddr.userInfo
    }
    fmoAddressStorage.value.addresses[index] = nextAddr

    if (endpointChanged && (prevType === 'passport' || resolvedType === 'passport')) {
      const { usePassportStampsStore } = await import('./passportStampsStore')
      usePassportStampsStore().invalidateDeviceCache(id, true)
    }

    await saveFmoSourceList(fmoAddressStorage.value)
    return { success: true, message: t('runtime.settings.addressUpdated') }
  }

  async function deleteFmoAddress(id: string): Promise<ActionResult> {
    const index = fmoAddressStorage.value.addresses.findIndex((a) => a.id === id)
    if (index === -1) {
      return { success: false, message: t('runtime.settings.addressNotFound') }
    }

    const removed = fmoAddressStorage.value.addresses[index]
    const wasActive = fmoAddressStorage.value.activeId === id
    fmoAddressStorage.value.addresses.splice(index, 1)

    if (wasActive) {
      if (fmoAddressStorage.value.addresses.length > 0) {
        fmoAddressStorage.value.activeId = fmoAddressStorage.value.addresses[0].id
      } else {
        fmoAddressStorage.value.activeId = null
      }
    }

    const selectedIndex = selectedAddressIds.value.indexOf(id)
    if (selectedIndex !== -1) {
      selectedAddressIds.value.splice(selectedIndex, 1)
    }

    if (removed.sourceType === 'passport') {
      const { usePassportStampsStore } = await import('./passportStampsStore')
      usePassportStampsStore().invalidateDeviceCache(id, true)
    }

    fmoAddressStorage.value.selectedIds = [...selectedAddressIds.value]
    await saveFmoSourceList(fmoAddressStorage.value)
    return { success: true, message: t('runtime.settings.addressDeleted'), reconnect: wasActive }
  }

  async function selectFmoAddress(id: string): Promise<ActionResult> {
    const address = fmoAddressStorage.value.addresses.find((a) => a.id === id)
    if (!address) {
      return { success: false, message: t('runtime.settings.addressNotFound') }
    }

    const addrType: DeviceSourceType = address.sourceType === 'passport' ? 'passport' : 'fmo'
    const isConnected = await validateConnection(address.host, address.protocol, addrType)

    if (isConnected) {
      fmoAddressStorage.value.activeId = id

      try {
        const host =
          addrType === 'passport'
            ? normalizePassportHost(address.host)
            : normalizeHost(address.host)
        const userInfo = await fetchDeviceUserInfo(host, address.protocol, addrType)

        const index = fmoAddressStorage.value.addresses.findIndex((a) => a.id === id)
        if (index !== -1 && userInfo) {
          fmoAddressStorage.value.addresses[index] = {
            ...fmoAddressStorage.value.addresses[index],
            userInfo
          }
        }
      } catch (err) {
        console.log('获取用户信息失败:', err)
      }

      await saveFmoSourceList(fmoAddressStorage.value)
      return {
        success: true,
        message: t('runtime.settings.switchedTo', { name: address.name }),
        reconnect: true
      }
    } else {
      if (isHttps && (address.protocol === 'ws' || address.protocol === 'http')) {
        return {
          success: false,
          message: t('runtime.settings.connectFailedHttps')
        }
      } else {
        return { success: false, message: t('runtime.settings.connectFailedCheck') }
      }
    }
  }

  async function clearAllAddresses(): Promise<ActionResult> {
    const hadAddresses = fmoAddressStorage.value.addresses.length > 0
    fmoAddressStorage.value.addresses = []
    fmoAddressStorage.value.activeId = null
    selectedAddressIds.value = []
    fmoAddressStorage.value.selectedIds = []
    const { usePassportStampsStore } = await import('./passportStampsStore')
    usePassportStampsStore().clearAllDeviceCaches(true)
    await saveFmoSourceList(fmoAddressStorage.value)
    return { success: true, reconnect: hadAddresses }
  }

  async function refreshUserInfo(id: string): Promise<ActionResult> {
    const address = fmoAddressStorage.value.addresses.find((a) => a.id === id)
    if (!address) {
      return { success: false, message: t('runtime.settings.addressNotFound') }
    }

    try {
      const addrType: DeviceSourceType = address.sourceType === 'passport' ? 'passport' : 'fmo'
      const host =
        addrType === 'passport' ? normalizePassportHost(address.host) : normalizeHost(address.host)
      const userInfo = await fetchDeviceUserInfo(host, address.protocol, addrType)

      const index = fmoAddressStorage.value.addresses.findIndex((a) => a.id === id)
      if (index !== -1 && userInfo) {
        fmoAddressStorage.value.addresses[index] = {
          ...fmoAddressStorage.value.addresses[index],
          userInfo
        }
        await saveFmoSourceList(fmoAddressStorage.value)
      }
      return { success: true, message: t('runtime.settings.userInfoUpdated') }
    } catch (err) {
      console.log('刷新用户信息失败:', err)
      return { success: false, message: t('runtime.settings.userInfoFailed') }
    }
  }

  async function syncPassportDeviceUserInfo(
    id: string,
    info: { call?: string; uid?: number; grid?: string }
  ): Promise<void> {
    const address = fmoAddressStorage.value.addresses.find(
      (a) => a.id === id && a.sourceType === 'passport'
    )
    if (!address) return
    const nextCallsign = info.call ? normalizeCallsign(info.call) : address.userInfo?.callsign || ''
    const nextUid =
      typeof info.uid === 'number' && info.uid > 0
        ? Math.floor(info.uid)
        : (address.userInfo?.uid ?? null)
    const nextGrid = info.grid ? info.grid.trim() : address.userInfo?.grid || ''
    if (
      nextCallsign === (address.userInfo?.callsign || '') &&
      nextUid === (address.userInfo?.uid ?? null) &&
      nextGrid === (address.userInfo?.grid || '')
    ) {
      return
    }
    address.userInfo = {
      ...(address.userInfo || { uid: null, wlanIP: '' }),
      callsign: nextCallsign,
      uid: nextUid,
      grid: nextGrid
    }
    await saveFmoSourceList(fmoAddressStorage.value)
  }

  async function updateAddressCallsign(id: string, callsign: string): Promise<boolean> {
    const address = fmoAddressStorage.value.addresses.find((item) => item.id === id)
    if (!address) return false

    address.userInfo = {
      ...(address.userInfo || { uid: null, wlanIP: '' }),
      callsign: normalizeCallsign(callsign)
    }
    await saveFmoSourceList(fmoAddressStorage.value)
    return true
  }

  async function validateAndSaveFmoAddress(): Promise<ActionResult> {
    const address = fmoAddress.value
    if (!address) {
      return { success: true, message: t('runtime.settings.saved') }
    }

    const isConnected = await validateConnection(address, protocol.value)
    if (isConnected) {
      return { success: true, message: t('runtime.settings.saved'), reconnect: true }
    } else {
      if (isHttps && protocol.value === 'ws') {
        return {
          success: false,
          message: t('runtime.settings.httpsWarning')
        }
      } else {
        return { success: false, message: t('runtime.settings.confirmAddress') }
      }
    }
  }

  async function backupLogs(onProgress?: (state: BackupProgressState) => void) {
    if (!fmoAddress.value) return

    return await downloadFmoBackupToFile(fmoAddress.value, protocol.value, onProgress)
  }

  async function loadTodayContactedCallsigns(selectedFromCallsign: string) {
    if (!selectedFromCallsign) {
      todayContactedCallsigns.value = new Set()
      return
    }

    try {
      const todayUtc = getTodayUtcDateString()
      const bridge = getBridge()
      await bridge.init()
      const fromList = Array.isArray(selectedFromCallsign)
        ? selectedFromCallsign
        : [selectedFromCallsign]
      const todayRecords = await bridge.engine.storage.queryAllForExport({
        fromCallsigns: fromList.map((c) => normalizeCallsign(c)).filter(Boolean),
        startUtcDate: todayUtc,
        endUtcDate: todayUtc
      })
      const callsigns = new Set<string>()
      for (const record of todayRecords) {
        if (record.toCallsign) {
          callsigns.add(record.toCallsign)
        }
      }

      todayContactedCallsigns.value = callsigns
    } catch (error) {
      console.error('查询今日通联呼号失败:', error)
      todayContactedCallsigns.value = new Set()
    }
  }

  async function loadContactCounts(selectedFromCallsign: string) {
    if (!selectedFromCallsign) {
      contactCounts.value = new Map()
      return
    }

    try {
      contactCounts.value = await queryContactCounts(selectedFromCallsign)
    } catch (error) {
      console.error('加载通联次数失败:', error)
      contactCounts.value = new Map()
    }
  }

  async function setActiveAddressId(id: string) {
    fmoAddressStorage.value.activeId = id
    await saveFmoSourceList(fmoAddressStorage.value)
  }

  return {
    // state / getters
    fmoAddress,
    protocol,
    activeSourceType,
    activeCapabilities,
    hasPassportSource,
    todayContactedCallsigns,
    isHttps,
    isMobileDevice,
    remoteControlUrl,
    addressList,
    activeAddressId,
    activeAddress,
    contactCounts,
    selectedAddressIds,
    multiSelectMode,
    audioVolume,
    audioPlaying,
    prioritizeToday,
    customThemes,
    activeThemeId,
    themeList,
    dashboardLayout,
    dashboardStationInfoLayout,
    dashboardHeroElements,
    // actions
    initFmoAddress,
    validateAndSaveFmoAddress,
    backupLogs,
    loadTodayContactedCallsigns,
    loadContactCounts,
    addFmoAddress,
    updateFmoAddress,
    deleteFmoAddress,
    selectFmoAddress,
    clearAllAddresses,
    refreshUserInfo,
    syncPassportDeviceUserInfo,
    updateAddressCallsign,
    validateConnection,
    toggleAddressSelection,
    setMultiSelectMode,
    setActiveAddressId,
    setAudioVolume,
    setAudioPlaying,
    setPrioritizeToday,
    fetchThemeCssFromUrl,
    importCustomTheme,
    setActiveTheme,
    deleteCustomTheme,
    renameCustomTheme,
    moveDashboardPanel,
    setDashboardPanelVisible,
    moveDashboardStationInfoCard,
    setDashboardStationInfoCardVisible,
    setDashboardHeroElementVisible,
    resetDashboardLayout
  }
})
