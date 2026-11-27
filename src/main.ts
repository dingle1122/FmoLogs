import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/main.css'
import { applyViewportCssVars } from './styles/viewport'

applyViewportCssVars()

const app = createApp(App)
app.use(router)
app.mount('#app')
