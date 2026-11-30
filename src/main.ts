import { App as CapacitorApp } from '@capacitor/app'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import pinia from './stores'
import { getBridge } from './bridge'
import { useLocationStore } from './stores/locationStore'
import { getPlatform, isAndroidNativeRuntimeAvailable } from './platform'
import { applySafeAreaInsets } from './platform/native-capacitor/SystemUiService.native'
import { applyViewportCssVars } from './utils/viewport'
import {
  checkAndroidUpdateOnStartup,
  installDownloadedAndroidUpdate
} from '@/features/misc/updateService'
import './styles/main.css'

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

const locationStore = useLocationStore()
locationStore.init()
checkAndroidUpdateOnStartup()
