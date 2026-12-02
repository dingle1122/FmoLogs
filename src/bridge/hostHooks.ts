import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { EngineHostHooks, NativeEventsBridge } from '@fmologs/qso-core'
// @ts-ignore vite ?url asset import for Chrome 51 asm.js fallback
import sqlJsAsmUrl from 'sql.js/dist/sql-asm.js?url'
import { getPlatform } from '@/platform'
// @ts-ignore - legacy JS
import { sanitizeFilename } from '@/utils/urlUtils'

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
          sqlJsAsmLoader = null
          script.remove()
          reject(new Error('initSqlJs not found after loading sql-asm.js'))
        }
      }
      script.onerror = () => {
        sqlJsAsmLoader = null
        script.remove()
        reject(new Error('Failed to load sql-asm.js'))
      }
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

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...sub)
  }
  return btoa(binary)
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function saveFileOnNativeAndroid(
  filename: string,
  data: Uint8Array | string
): Promise<{ filename: string; uri?: string; displayPath?: string }> {
  const safeFilename = sanitizeFilename(filename)
  const path = `FmoLogs/${safeFilename}`
  if (typeof data === 'string') {
    await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true
    })
  } else {
    await Filesystem.writeFile({
      path,
      data: uint8ToBase64(data),
      directory: Directory.Documents,
      recursive: true
    })
  }
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Documents })
  try {
    await Share.share({ title: safeFilename, url: uri })
  } catch {
    /* ignore user cancel */
  }
  return { filename: safeFilename, uri, displayPath: `Documents/${path}` }
}

function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error) return reason
  const err = new Error(
    typeof reason === 'string' && reason ? reason : 'The operation was aborted.'
  )
  err.name = 'AbortError'
  return err
}

async function nativeHttpFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const signal = init?.signal
  if (signal?.aborted) {
    throw createAbortError((signal as { reason?: unknown }).reason)
  }

  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const method = (init?.method || 'GET').toUpperCase()
  const headers: Record<string, string> = {}
  if (init?.headers) {
    if (init.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        headers[k] = v
      })
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) headers[k] = v
    } else {
      Object.assign(headers, init.headers)
    }
  }

  let onAbort: (() => void) | null = null
  const requestPromise = CapacitorHttp.request({
    method,
    url,
    headers,
    data: init?.body,
    responseType: 'text'
  })

  const res = await (
    signal
      ? new Promise<Awaited<typeof requestPromise>>((resolve, reject) => {
          onAbort = () => reject(createAbortError((signal as { reason?: unknown }).reason))
          signal.addEventListener('abort', onAbort, { once: true })
          requestPromise.then(resolve, reject)
        })
      : requestPromise
  ).finally(() => {
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort)
    }
  })

  if (signal?.aborted) {
    throw createAbortError((signal as { reason?: unknown }).reason)
  }

  const textBody =
    res.data == null ? '' : typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
  const ok = res.status >= 200 && res.status < 300
  const safeHeaders = new Headers()
  for (const [k, v] of Object.entries(res.headers || {})) {
    try {
      safeHeaders.append(k, String(v))
    } catch {
      /* ignore invalid native header name/value */
    }
  }
  return {
    ok,
    status: res.status,
    statusText: String(res.status),
    headers: safeHeaders,
    text: async () => textBody,
    json: async () => (typeof res.data === 'string' ? JSON.parse(res.data) : res.data),
    arrayBuffer: async () => {
      const encoded = new TextEncoder().encode(textBody)
      return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength)
    },
    blob: async () =>
      new Blob([textBody], {
        type: safeHeaders.get('content-type') || 'text/plain;charset=utf-8'
      })
  } as Response
}

export function createHostHooks(): EngineHostHooks {
  const platform = getPlatform()
  const isNative = Capacitor.isNativePlatform()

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
    httpFetch: isNative ? nativeHttpFetch : (input, init) => fetch(input, init),
    triggerNoCorsPost:
      !isNative && typeof document !== 'undefined' ? triggerFormPostInBrowser : undefined,
    async downloadBinary(url: string) {
      if (isNative) {
        const res = await CapacitorHttp.request({
          method: 'GET',
          url,
          responseType: 'blob'
        })
        if (res.status < 200 || res.status >= 300) {
          throw new Error(`HTTP ${res.status}`)
        }
        const headers: Record<string, string> = {}
        for (const [k, v] of Object.entries(res.headers || {})) {
          headers[k.toLowerCase()] = String(v)
        }
        const data = typeof res.data === 'string' ? base64ToUint8(res.data) : new Uint8Array()
        return { data, headers }
      }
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
      if (isNative) {
        return saveFileOnNativeAndroid(filename, data)
      }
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
