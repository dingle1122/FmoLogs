import { App as CapacitorApp } from '@capacitor/app'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import pinia from './stores'
import { getBridge } from './bridge'
import {
  FALLBACK_LOCALE,
  resolveLocale,
  setLocalePreference,
  setLocalePreferenceAsync,
  type LocalePreference
} from './i18n'
import { getPlatform, isAndroidNativeRuntimeAvailable } from './platform'
import { applySafeAreaInsets } from './platform/native-capacitor/SystemUiService.native'
import { applyViewportCssVars } from './utils/viewport'
import {
  checkAndroidUpdateOnStartup,
  installDownloadedAndroidUpdate
} from '@/features/misc/updateService'
import './styles/main.css'

function readInitialLocalePreference(): LocalePreference {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('fmo_locale')
      if (saved === 'zh-CN' || saved === 'en-US' || saved === 'auto') {
        return saved
      }
    }
  } catch {
    /* ignore storage errors */
  }
  return 'auto'
}

const initialLocalePreference = readInitialLocalePreference()

applyViewportCssVars()

if (isAndroidNativeRuntimeAvailable()) {
  applySafeAreaInsets()
}

getPlatform()

// 初始化 v2.0 工程化内核（含自动迁移、app-data 与 i18n 语言偏好水合）
void getBridge()
  .init()
  .catch(() => {
    /* 启动后台静默容错，页面按需提示 */
  })

function finishMount(): void {
  const app = createApp(App)

  app.use(pinia)
  app.use(router)

  if (isAndroidNativeRuntimeAvailable()) {
    CapacitorApp.addListener('appUrlOpen', (data) => {
      try {
        const url = new URL(data.url)
        if (url.host === 'location-report') {
          void router.push('/location-report')
        } else if (url.host === 'update-install') {
          void installDownloadedAndroidUpdate()
        }
      } catch {
        /* ignore invalid URL */
      }
    })
  }

  app.mount('#app')

  if (getPlatform().capabilities.hasNativeLocation) {
    void import('./stores/locationStore')
      .then(({ useLocationStore }) => {
        const locationStore = useLocationStore()
        void locationStore.init()
      })
      .catch((err) => {
        console.warn('[locationStore] 动态加载失败:', err)
      })
  }
  checkAndroidUpdateOnStartup()
}

if (resolveLocale(initialLocalePreference) === FALLBACK_LOCALE) {
  setLocalePreference(initialLocalePreference)
  finishMount()
} else {
  void setLocalePreferenceAsync(initialLocalePreference)
    .catch((err) => {
      console.warn('[i18n] 启动加载语言包失败，回退默认语言:', err)
      setLocalePreference(initialLocalePreference)
    })
    .finally(() => {
      finishMount()
    })
}
