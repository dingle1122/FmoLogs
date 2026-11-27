import type { EngineHostHooks, NativeEventsBridge } from '@fmologs/qso-core'
// @ts-ignore vite ?url asset import for Chrome 51 asm.js fallback
import sqlJsAsmUrl from 'sql.js/dist/sql-asm.js?url'
import { getPlatform } from '@/platform'

let cachedSqlJs: unknown = null
let sqlJsAsmLoader: Promise<any> | null = null

async function smokeTestSqlJs(sql: any): Promise<void> {
  const db = new sql.Database()
  try {
    db.exec('SELECT 1')
  } finally {
    db.close()
  }
}

function loadSqlJsAsmScript(): Promise<any> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('sql-asm.js fallback requires browser DOM'))
  }
  const win = window as any
  if (typeof win.initSqlJs === 'function') {
    return Promise.resolve(win.initSqlJs)
  }
  if (!sqlJsAsmLoader) {
    sqlJsAsmLoader = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = sqlJsAsmUrl
      script.async = true
      script.onload = () => {
        if (typeof win.initSqlJs === 'function') {
          resolve(win.initSqlJs)
        } else {
          reject(new Error('initSqlJs not found after loading sql-asm.js'))
        }
      }
      script.onerror = () => reject(new Error('Failed to load sql-asm.js'))
      document.head.appendChild(script)
    })
  }
  return sqlJsAsmLoader
}

/**
 * 兼容 Chrome 51 的 sql.js 加载器：优先加载 wasm，不支持 WebAssembly 时自动回退到 sql-asm.js。
 */
async function loadSqlJsWithFallback(): Promise<unknown> {
  if (cachedSqlJs) return cachedSqlJs
  try {
    // @ts-ignore sql.js has no bundled type declarations
    const mod = await import('sql.js')
    const initSqlJs = mod.default ?? mod
    const wasmSql = await initSqlJs({
      locateFile: (file: string) => `/${file}`
    })
    await smokeTestSqlJs(wasmSql)
    cachedSqlJs = wasmSql
    return cachedSqlJs
  } catch (err) {
    console.warn('[sql.js] wasm unavailable, falling back to asm.js:', err)
    const initAsm = await loadSqlJsAsmScript()
    const asmSql = await initAsm()
    await smokeTestSqlJs(asmSql)
    cachedSqlJs = asmSql
    return cachedSqlJs
  }
}

function triggerFormPostInBrowser(url: string): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('No DOM available for no-cors form POST'))
  }
  return new Promise((resolve, reject) => {
    const frameName = `fmo-post-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const iframe = document.createElement('iframe')
    iframe.name = frameName
    iframe.style.display = 'none'

    const form = document.createElement('form')
    form.method = 'POST'
    form.action = url
    form.target = frameName
    form.style.display = 'none'

    let settled = false
    const cleanup = () => {
      iframe.onload = null
      iframe.onerror = null
      setTimeout(() => {
        form.remove()
        iframe.remove()
      }, 0)
    }
    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      cleanup()
      if (err) reject(err)
      else resolve()
    }

    let submitted = false
    iframe.onload = () => {
      if (submitted) finish()
    }
    iframe.onerror = () => finish(new Error('FORM_POST_FAILED'))

    document.body.appendChild(iframe)
    document.body.appendChild(form)

    try {
      submitted = true
      form.submit()
    } catch (err) {
      finish(err instanceof Error ? err : new Error(String(err)))
      return
    }

    setTimeout(() => finish(), 1200)
  })
}

function saveFileInBrowser(filename: string, data: Uint8Array | string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser file download unavailable')
  }
  const blobPart: BlobPart =
    typeof data === 'string'
      ? data
      : new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength)
  const blob = new Blob([blobPart], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  setTimeout(() => {
    link.remove()
    URL.revokeObjectURL(url)
  }, 100)
}

export function createHostHooks(): EngineHostHooks {
  const platform = getPlatform()

  const nativeEventsBridge: NativeEventsBridge | undefined = platform.capabilities.hasNativeEvents
    ? {
        isNativeManaged: true,
        connect: (opts) => platform.events.connect(opts),
        disconnect: (addressId) => platform.events.disconnect(addressId),
        setPrimary: (addressId) => platform.events.setPrimary(addressId),
        getSnapshot: (addressId) => platform.events.getSnapshot(addressId),
        refreshServerInfo: (addressId) => platform.events.refreshServerInfo(addressId),
        onMessage: (cb) => platform.events.onMessage(cb),
        onStatus: (cb) => platform.events.onStatus(cb),
        onServerInfo: (cb) => platform.events.onServerInfo(cb)
      }
    : undefined

  return {
    httpFetch: (input, init) => fetch(input, init),
    triggerNoCorsPost:
      !platform.capabilities.hasNativeEvents && typeof document !== 'undefined'
        ? triggerFormPostInBrowser
        : undefined,
    async downloadBinary(url: string) {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = new Uint8Array(await response.arrayBuffer())
      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value
      })
      return { data, headers }
    },
    async saveFile(filename: string, data: Uint8Array | string, mimeType: string) {
      saveFileInBrowser(filename, data, mimeType)
      return { filename }
    },
    loadSqlJs: loadSqlJsWithFallback,
    nativeEventsBridge
  }
}

/**
 * 绑定浏览器 online 与 visibilitychange 事件触发连接健康探测。
 */
export function bindHostLifecycleProbes(onProbe: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {}
  }

  const handleOnline = () => onProbe()
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      onProbe()
    }
  }

  window.addEventListener('online', handleOnline)
  document.addEventListener('visibilitychange', handleVisibility)

  return () => {
    window.removeEventListener('online', handleOnline)
    document.removeEventListener('visibilitychange', handleVisibility)
  }
}
