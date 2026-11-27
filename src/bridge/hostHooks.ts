import type { EngineHostHooks, NativeEventsBridge } from '@fmologs/qso-core'
import { getPlatform } from '@/platform'

let cachedSqlJs: unknown = null

async function loadSqlJsWithFallback(): Promise<unknown> {
  if (cachedSqlJs) return cachedSqlJs
  // @ts-ignore sql.js has no bundled type declarations
  const mod = await import('sql.js')
  const initSqlJs = mod.default ?? mod
  cachedSqlJs = await initSqlJs({
    locateFile: (file: string) => `/${file}`
  })
  return cachedSqlJs
}

function saveFileInBrowser(filename: string, data: Uint8Array | string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('当前环境不支持浏览器文件下载')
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
    async downloadBinary(url: string) {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} 下载失败: ${url}`)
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
