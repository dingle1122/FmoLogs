import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import legacy from '@vitejs/plugin-legacy'
import { fileURLToPath, URL } from 'node:url'
import { aboutConfigPlugin } from './scripts/about-data-plugin.mjs'
import { postcssChrome51Compat } from './scripts/postcss-chrome51-compat.mjs'

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd())

  return {
    css: {
      postcss: {
        plugins: [postcssChrome51Compat()]
      }
    },
    plugins: [
      vue(),
      aboutConfigPlugin(env),
      legacy({
        targets: ['Chrome >= 51'],
        modernPolyfills: true,
        renderLegacyChunks: true
      })
    ],
    esbuild: {
      // 开发服务器的 HMR 依赖 import.meta，不能降级成 Chrome 51 语法。
      target: command === 'serve' ? 'esnext' : 'chrome51'
    },
    optimizeDeps: {
      exclude: [
        '@fmologs/qso-core',
        '@fmologs/adapter-fmo',
        '@fmologs/adapter-passport',
        '@fmologs/app-data'
      ],
      esbuildOptions: {
        target: 'chrome51'
      }
    },
    build: {
      // 兼容旧版 Android System WebView，避免保留过新的 JS/CSS 语法。
      cssTarget: ['chrome51', 'safari12'],
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/')

            if (
              normalizedId.includes('/packages/') ||
              normalizedId.includes('/node_modules/@fmologs/')
            ) {
              return 'fmologs-core'
            }

            if (!normalizedId.includes('node_modules')) {
              return
            }

            if (normalizedId.includes('/sql.js/')) {
              return 'vendor-sql'
            }

            if (normalizedId.includes('/@capacitor/') || normalizedId.includes('/@anuradev/')) {
              return 'vendor-native'
            }

            if (
              normalizedId.includes('/vue/') ||
              normalizedId.includes('/vue-router/') ||
              normalizedId.includes('/pinia/')
            ) {
              return 'vendor-vue'
            }

            return 'vendor'
          }
        }
      }
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    server: env.VITE_DEV_HOST ? { host: env.VITE_DEV_HOST } : {}
  }
})
