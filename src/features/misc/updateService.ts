import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { reactive } from 'vue'
import packageInfo from '../../../package.json'
import confirmDialog from '@/composables/useConfirm'
import toast from '@/composables/useToast'
import { t } from '@/i18n'
import { isAndroidNativeRuntimeAvailable } from '@/platform/runtime'

interface CurrentVersion {
  versionName: string
  versionCode: number
}

interface UpdateManifest {
  platform: string
  versionName: string
  versionCode: number
  apkUrl: string
  sha256?: string
  releaseNotes?: string
  force?: boolean
  publishedAt?: string
}

interface FmoUpdaterPlugin {
  getCurrentVersion(): Promise<CurrentVersion>
  downloadAndInstall(opts: { apkUrl: string; sha256?: string }): Promise<{ path: string }>
  cancelUpdate(): Promise<{ cancelled: boolean }>
  installDownloadedUpdate(): Promise<{ path: string }>
  addListener(
    event: 'progress',
    cb: (data: {
      percent: number
      downloadedBytes: number
      totalBytes: number
      status: string
    }) => void
  ): Promise<{ remove: () => Promise<void> }>
}

const FmoUpdater = registerPlugin<FmoUpdaterPlugin>('FmoUpdater')

let listenerInstalled = false
let listenerPromise: Promise<void> | null = null
let _progressHandle: { remove: () => Promise<void> } | null = null

export const updateState = reactive({
  visible: false,
  phase: 'idle',
  active: false,
  downloadable: false,
  title: '',
  message: '',
  currentVersion: '',
  latestVersion: '',
  percent: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  status: ''
})

function isAndroidNative(): boolean {
  return isAndroidNativeRuntimeAvailable()
}

export function isAndroidAppRuntime(): boolean {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return true
    }
  } catch {
    /* ignore */
  }
  const ua = globalThis.navigator?.userAgent || ''
  const host = globalThis.location?.hostname || ''
  return /Android/i.test(ua) && /;\s*wv\)/i.test(ua) && host === 'localhost'
}

function getFallbackVersionCode(versionName: string): number {
  const [major = 0, minor = 0, patch = 0] = versionName
    .replace(/[^0-9.].*$/, '')
    .split('.')
    .map((part) => Number(part) || 0)

  return major * 10000 + minor * 100 + patch
}

function getWebCurrentVersion(): CurrentVersion {
  const versionName = packageInfo.version
  return {
    versionName,
    versionCode: getFallbackVersionCode(versionName)
  }
}

function getManifestUrl(): string {
  return import.meta.env.VITE_ANDROID_UPDATE_MANIFEST_URL?.trim() || ''
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function setUpdateState(partial: Partial<typeof updateState>): void {
  Object.assign(updateState, partial)
}

let checkInFlight = false
let apkDownloadInFlight = false
let updateCancelled = false

async function installProgressListener(): Promise<void> {
  if (listenerInstalled || !isAndroidNative()) return
  if (listenerPromise) return listenerPromise
  listenerPromise = (async () => {
    try {
      _progressHandle = await FmoUpdater.addListener('progress', (payload) => {
        if (updateCancelled || !updateState.active) return
        setUpdateState({
          visible: true,
          phase: payload.status === 'installing' ? 'installing' : 'downloading',
          percent: Math.max(0, Math.min(100, Math.round(payload.percent || 0))),
          downloadedBytes: Number(payload.downloadedBytes || 0),
          totalBytes: Number(payload.totalBytes || 0),
          status: payload.status || ''
        })
      })
      listenerInstalled = true
    } catch (err) {
      listenerInstalled = false
      throw err
    } finally {
      listenerPromise = null
    }
  })()
  return listenerPromise
}

export function resetUpdateState(): void {
  setUpdateState({
    visible: false,
    phase: 'idle',
    active: false,
    downloadable: false,
    title: '',
    message: '',
    currentVersion: '',
    latestVersion: '',
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    status: ''
  })
}

async function fetchManifest(): Promise<UpdateManifest> {
  const manifestUrl = getManifestUrl()
  if (!manifestUrl) {
    throw new Error(t('settings.update.notConfigured'))
  }

  const url = `${manifestUrl}${manifestUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`
  const manifest = isAndroidNative()
    ? await fetchManifestWithNativeHttp(url)
    : await fetchManifestWithWebHttp(url)

  validateManifest(manifest)
  manifest.versionCode = Number(manifest.versionCode)
  return manifest
}

async function fetchManifestWithNativeHttp(url: string): Promise<UpdateManifest> {
  const response = await CapacitorHttp.request({
    method: 'GET',
    url,
    headers: {
      'Cache-Control': 'no-cache'
    }
  })
  if (response.status < 200 || response.status >= 300) {
    throw new Error(t('settings.update.checkFailedHttp', { status: response.status }))
  }

  return typeof response.data === 'string'
    ? (JSON.parse(response.data) as UpdateManifest)
    : (response.data as UpdateManifest)
}

async function fetchManifestWithWebHttp(url: string): Promise<UpdateManifest> {
  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store'
  })
  if (!response.ok) {
    throw new Error(t('settings.update.checkFailedHttp', { status: response.status }))
  }

  return (await response.json()) as UpdateManifest
}

function isAllowedApkHost(apkHost: string, manifestHost: string): boolean {
  const normalizedApk = apkHost.toLowerCase().replace(/\.$/, '')
  const normalizedManifest = manifestHost.toLowerCase().replace(/\.$/, '')
  if (!normalizedApk || !normalizedManifest) return false
  return normalizedApk === normalizedManifest || normalizedApk.endsWith(`.${normalizedManifest}`)
}

function validateManifest(manifest: UpdateManifest): void {
  if (manifest.platform !== 'android') {
    throw new Error(t('settings.update.platformMismatch'))
  }
  if (!manifest.versionName || !Number.isFinite(Number(manifest.versionCode)) || !manifest.apkUrl) {
    throw new Error(t('settings.update.manifestIncomplete'))
  }

  let parsedApkUrl: URL
  try {
    parsedApkUrl = new URL(manifest.apkUrl)
  } catch {
    throw new Error(t('settings.update.invalidApkUrl'))
  }
  if (parsedApkUrl.protocol !== 'https:' || !parsedApkUrl.hostname) {
    throw new Error(t('settings.update.httpsRequired'))
  }
  if (parsedApkUrl.username || parsedApkUrl.password) {
    throw new Error(t('settings.update.invalidApkCredentials'))
  }

  const manifestUrl = getManifestUrl()
  if (manifestUrl) {
    let parsedManifestUrl: URL
    try {
      parsedManifestUrl = new URL(manifestUrl)
    } catch {
      throw new Error(t('settings.update.invalidManifestUrl'))
    }
    if (!isAllowedApkHost(parsedApkUrl.hostname, parsedManifestUrl.hostname)) {
      throw new Error(t('settings.update.apkHostNotAllowed'))
    }
  }

  if (manifest.sha256 !== undefined && manifest.sha256 !== null && manifest.sha256 !== '') {
    if (typeof manifest.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(manifest.sha256.trim())) {
      throw new Error(t('settings.update.invalidChecksum'))
    }
    manifest.sha256 = manifest.sha256.trim()
  }
}

function buildUpdateMessage(current: CurrentVersion, manifest: UpdateManifest): string {
  const lines = [
    t('settings.update.currentVersionLine', {
      version: current.versionName,
      code: current.versionCode
    }),
    t('settings.update.latestVersionLine', {
      version: manifest.versionName,
      code: manifest.versionCode
    })
  ]

  if (manifest.releaseNotes?.trim()) {
    lines.push('', manifest.releaseNotes.trim())
  }

  return lines.join('\n')
}

export async function cancelAndroidUpdate(): Promise<void> {
  if (!isAndroidNative()) return
  updateCancelled = true
  resetUpdateState()
  try {
    await FmoUpdater.cancelUpdate()
  } finally {
    resetUpdateState()
  }
}

function isUpdateDownloadingState(): boolean {
  return updateState.active && updateState.phase === 'downloading'
}

export async function checkForAndroidUpdate(options: { silent?: boolean } = {}): Promise<boolean> {
  if (!isAndroidAppRuntime()) {
    if (!options.silent) toast.info(t('settings.update.platformUnsupported'))
    return false
  }
  if (checkInFlight || updateState.active) {
    return false
  }
  checkInFlight = true
  updateCancelled = false

  try {
    const useNativeUpdater = isAndroidNative()
    if (useNativeUpdater) {
      await installProgressListener()
    }

    const [current, manifest] = await Promise.all([
      useNativeUpdater ? FmoUpdater.getCurrentVersion() : getWebCurrentVersion(),
      fetchManifest()
    ])

    if (manifest.versionCode <= Number(current.versionCode)) {
      if (!options.silent) toast.success(t('settings.update.alreadyLatest'))
      return false
    }

    const confirmed = await confirmDialog.show({
      title: t('settings.update.newVersionTitle'),
      message: manifest.releaseNotes?.trim() || buildUpdateMessage(current, manifest),
      confirmText: t('settings.update.startDownload'),
      cancelText: t('common.actions.cancel'),
      showCancel: !manifest.force
    })

    if (!confirmed) return true

    if (!useNativeUpdater) {
      openUpdateUrl(manifest.apkUrl)
      setUpdateState({
        visible: true,
        phase: 'downloaded',
        active: false,
        downloadable: false,
        title: t('settings.update.downloadStartedTitle'),
        message: t('settings.update.versionCompare', {
          current: current.versionName,
          latest: manifest.versionName
        }),
        currentVersion: current.versionName,
        latestVersion: manifest.versionName,
        percent: 100,
        downloadedBytes: 0,
        totalBytes: 0,
        status: 'web-download'
      })
      toast.info(t('settings.update.webDownloadToast'))
      return true
    }

    setUpdateState({
      visible: true,
      phase: 'downloading',
      active: true,
      downloadable: false,
      title: t('settings.update.downloadingTitle'),
      message: t('settings.update.versionCompare', {
        current: current.versionName,
        latest: manifest.versionName
      }),
      currentVersion: current.versionName,
      latestVersion: manifest.versionName,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      status: 'downloading'
    })
    await FmoUpdater.downloadAndInstall({
      apkUrl: manifest.apkUrl,
      sha256: manifest.sha256
    })
    if (updateCancelled) return false
    setUpdateState({
      phase: 'installing',
      active: false,
      downloadable: false,
      percent: 100,
      status: 'installing',
      title: t('settings.update.openingInstallerTitle'),
      message: t('settings.update.followSystemInstall')
    })
    return true
  } catch (err) {
    console.error('checkForAndroidUpdate failed:', err)
    resetUpdateState()
    if (!options.silent && !updateCancelled) {
      toast.error(err instanceof Error ? err.message : t('settings.update.checkFailed'))
    }
    return false
  } finally {
    checkInFlight = false
  }
}

function triggerBrowserDownload(apkUrl: string): void {
  globalThis.location?.assign?.(apkUrl)
}

function openUpdateUrl(apkUrl: string): void {
  if (isAndroidAppRuntime()) {
    globalThis.location?.assign?.(`fmologs://webview-download?url=${encodeURIComponent(apkUrl)}`)
    return
  }
  triggerBrowserDownload(apkUrl)
}

export async function downloadLatestAndroidApk(): Promise<boolean> {
  if (apkDownloadInFlight) {
    return false
  }
  if (!getManifestUrl()) {
    toast.error(t('settings.update.notConfigured'))
    return false
  }

  apkDownloadInFlight = true
  try {
    const manifest = await fetchManifest()
    triggerBrowserDownload(manifest.apkUrl)
    toast.info(t('misc.about.apkDownloadStarted', { version: manifest.versionName }))
    return true
  } catch (err) {
    console.error('downloadLatestAndroidApk failed:', err)
    toast.error(err instanceof Error ? err.message : t('misc.about.apkDownloadFailed'))
    return false
  } finally {
    apkDownloadInFlight = false
  }
}

export async function checkAndroidUpdateOnStartup(): Promise<void> {
  if (!isAndroidAppRuntime() || !getManifestUrl()) return
  await checkForAndroidUpdate({ silent: true })
}

export function hasAndroidUpdateManifest(): boolean {
  return Boolean(getManifestUrl())
}

export function isAndroidUpdateEnabled(): boolean {
  return isAndroidAppRuntime() && hasAndroidUpdateManifest()
}

export function getUpdateProgressText(): string {
  if (updateState.status === 'web-download') return ''

  const total = updateState.totalBytes > 0 ? formatBytes(updateState.totalBytes) : ''
  const current = formatBytes(updateState.downloadedBytes)
  return total ? `${current} / ${total}` : current
}

export function isUpdateDownloading(): boolean {
  return isUpdateDownloadingState()
}

export async function installDownloadedAndroidUpdate(): Promise<void> {
  if (!isAndroidNative()) return
  await FmoUpdater.installDownloadedUpdate()
  resetUpdateState()
}
