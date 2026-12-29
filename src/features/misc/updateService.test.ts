import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const capacitorMock = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  getPlatform: vi.fn(() => 'web'),
  isPluginAvailable: vi.fn(() => false),
  httpRequest: vi.fn()
}))

const toastMock = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))

const confirmMock = vi.hoisted(() => ({
  show: vi.fn(async () => false)
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: capacitorMock.isNativePlatform,
    getPlatform: capacitorMock.getPlatform,
    isPluginAvailable: capacitorMock.isPluginAvailable
  },
  CapacitorHttp: {
    request: capacitorMock.httpRequest
  },
  registerPlugin: vi.fn(() => ({}))
}))

vi.mock('@/composables/useToast', () => ({
  default: toastMock
}))

vi.mock('@/composables/useConfirm', () => ({
  default: confirmMock
}))

import { setLocalePreference } from '@/i18n'
import {
  downloadLatestAndroidApk,
  hasAndroidUpdateManifest,
  isAndroidAppRuntime,
  isAndroidUpdateEnabled
} from './updateService'

const MANIFEST_URL = 'https://cdn.example.com/fmologs/android/latest.json'
const APK_URL = 'https://cdn.example.com/fmologs/android/v2.0.4/FmoLogs-v2.0.4-android.apk'

function stubRuntime({ userAgent = '', hostname = 'example.com', assign = vi.fn() } = {}) {
  vi.stubGlobal('navigator', { userAgent })
  vi.stubGlobal('location', { hostname, assign })
  return assign
}

describe('updateService', () => {
  beforeEach(() => {
    setLocalePreference('zh-CN')
    capacitorMock.isNativePlatform.mockReturnValue(false)
    capacitorMock.getPlatform.mockReturnValue('web')
    capacitorMock.isPluginAvailable.mockReturnValue(false)
    capacitorMock.httpRequest.mockReset()
    toastMock.info.mockReset()
    toastMock.success.mockReset()
    toastMock.error.mockReset()
    confirmMock.show.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  describe('isAndroidAppRuntime', () => {
    it('Capacitor Android 原生容器返回 true', () => {
      capacitorMock.isNativePlatform.mockReturnValue(true)
      capacitorMock.getPlatform.mockReturnValue('android')
      stubRuntime({ userAgent: 'Mozilla/5.0', hostname: 'localhost' })
      expect(isAndroidAppRuntime()).toBe(true)
    })

    it('旧版 Android WebView 壳（含 ; wv) 且 hostname 为 localhost）返回 true', () => {
      stubRuntime({
        userAgent:
          'Mozilla/5.0 (Linux; Android 7.0; Phone Build/NRD90M; wv) AppleWebKit/537.36 Version/4.0 Chrome/55.0.2883.91 Mobile Safari/537.36',
        hostname: 'localhost'
      })
      expect(isAndroidAppRuntime()).toBe(true)
    })

    it('安卓手机 Chrome 浏览器返回 false', () => {
      stubRuntime({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        hostname: 'fmologs.example.com'
      })
      expect(isAndroidAppRuntime()).toBe(false)
    })

    it('安卓第三方 WebView 打开公网域名返回 false', () => {
      stubRuntime({
        userAgent:
          'Mozilla/5.0 (Linux; Android 13; Phone Build/TQ3A; wv) AppleWebKit/537.36 MicroMessenger/8.0 Chrome/116.0.0.0 Mobile Safari/537.36',
        hostname: 'fmologs.example.com'
      })
      expect(isAndroidAppRuntime()).toBe(false)
    })

    it('桌面浏览器返回 false', () => {
      stubRuntime({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        hostname: 'localhost'
      })
      expect(isAndroidAppRuntime()).toBe(false)
    })
  })

  describe('hasAndroidUpdateManifest / isAndroidUpdateEnabled', () => {
    it('未配置 manifest 地址时两者均返回 false', () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', '')
      capacitorMock.isNativePlatform.mockReturnValue(true)
      capacitorMock.getPlatform.mockReturnValue('android')
      expect(hasAndroidUpdateManifest()).toBe(false)
      expect(isAndroidUpdateEnabled()).toBe(false)
    })

    it('配置 manifest 地址时，网页端仅 hasAndroidUpdateManifest 为 true，安卓 App 端两者均为 true', () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      stubRuntime({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile',
        hostname: 'fmologs.example.com'
      })
      expect(hasAndroidUpdateManifest()).toBe(true)
      expect(isAndroidUpdateEnabled()).toBe(false)

      capacitorMock.isNativePlatform.mockReturnValue(true)
      capacitorMock.getPlatform.mockReturnValue('android')
      expect(isAndroidUpdateEnabled()).toBe(true)
    })
  })

  describe('downloadLatestAndroidApk', () => {
    it('未配置 manifest 地址时提示错误且不发起 fetch', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', '')
      const fetchMock = vi.fn()
      const assign = stubRuntime()
      vi.stubGlobal('fetch', fetchMock)

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(false)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(assign).not.toHaveBeenCalled()
      expect(toastMock.error).toHaveBeenCalledWith('未配置更新地址')
    })

    it('有效 manifest 时不发送自定义 Cache-Control 头，直接触发下载并提示版本号', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      const assign = stubRuntime()
      const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
        ok: true,
        status: 200,
        json: async () => ({
          platform: 'android',
          versionName: '2.0.4',
          versionCode: 20004,
          apkUrl: APK_URL
        })
      }))
      vi.stubGlobal('fetch', fetchMock)

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(true)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [requestedUrl, requestInit] = fetchMock.mock.calls[0]
      expect(requestedUrl).toContain(`${MANIFEST_URL}?_t=`)
      expect(requestInit).toEqual({
        method: 'GET',
        cache: 'no-store'
      })
      expect(requestInit.headers).toBeUndefined()
      expect(assign).toHaveBeenCalledWith(APK_URL)
      expect(toastMock.info).toHaveBeenCalledWith('已开始下载 v2.0.4 安卓安装包')
    })

    it('apkUrl 域名不在白名单时拒绝下载并提示错误', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const assign = stubRuntime()
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            platform: 'android',
            versionName: '2.0.4',
            versionCode: 20004,
            apkUrl: 'https://evil.example.org/app.apk'
          })
        }))
      )

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(false)
      expect(assign).not.toHaveBeenCalled()
      expect(toastMock.error).toHaveBeenCalledWith('更新包下载地址域名不在允许范围内')
    })

    it('apkUrl 使用 HTTP 时拒绝下载并提示错误', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const assign = stubRuntime()
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            platform: 'android',
            versionName: '2.0.4',
            versionCode: 20004,
            apkUrl: 'http://cdn.example.com/fmologs/android/app.apk'
          })
        }))
      )

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(false)
      expect(assign).not.toHaveBeenCalled()
      expect(toastMock.error).toHaveBeenCalledWith('更新包下载地址必须使用安全的 HTTPS 协议')
    })

    it('HTTP 非 2xx 时提示错误且不触发下载', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const assign = stubRuntime()
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 502,
          json: async () => ({})
        }))
      )

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(false)
      expect(assign).not.toHaveBeenCalled()
      expect(toastMock.error).toHaveBeenCalledWith('检查更新失败: HTTP 502')
    })

    it('网络异常时提示错误且不触发下载', async () => {
      vi.stubEnv('VITE_ANDROID_UPDATE_MANIFEST_URL', MANIFEST_URL)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const assign = stubRuntime()
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error('Failed to fetch')
        })
      )

      const ok = await downloadLatestAndroidApk()

      expect(ok).toBe(false)
      expect(assign).not.toHaveBeenCalled()
      expect(toastMock.error).toHaveBeenCalledWith('Failed to fetch')
    })
  })
})
