/**
 * 跨平台文件导出工具
 * - Web 端：走浏览器原生下载
 * - Android/iOS：优先直接保存到公共 Documents 目录（FmoLogs 子目录），方便用户在文件管理器中查看
 *   如需分享，可调用单独导出的 shareFile() 发起系统分享
 */

import { CapacitorHttp } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { getEffectivePlatform } from '../platform/runtime'
import { isSafeHttpUrl, sanitizeFilename } from './urlUtils'

// 原生端统一写入到 Documents/FmoLogs 子目录，便于用户查找
const NATIVE_SUBDIR = 'FmoLogs'

/**
 * 将 Blob 转换为 Base64 字符串
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1] || ''
      resolve(base64)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/**
 * 触发浏览器原生下载
 * @param {string} filename
 * @param {Blob} blob
 */
function downloadInBrowser(filename, blob) {
  const safeName = sanitizeFilename(filename)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

function triggerDirectAnchorDownload(url) {
  if (!isSafeHttpUrl(url)) {
    throw new Error('Unsupported download URL protocol')
  }
  const link = document.createElement('a')
  link.href = url
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

function base64ToUint8Array(base64) {
  const binary = atob(base64 || '')
  const data = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    data[i] = binary.charCodeAt(i)
  }
  return data
}

function isSameOriginUrl(url) {
  try {
    return new URL(url, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

/**
 * 将入参统一转换为 Blob
 */
function toBlob(data, mimeType) {
  if (data instanceof Blob) return data
  if (data instanceof Uint8Array) return new Blob([data], { type: mimeType })
  return new Blob([data], { type: mimeType || 'text/plain' })
}

/**
 * 跨平台文件导出
 * @param {string} filename - 文件名
 * @param {Uint8Array|string|Blob} data - 文件数据
 * @param {string} mimeType - MIME 类型
 * @returns {Promise<{platform: string, savedPath?: string, uri?: string, displayPath?: string}>}
 *   - platform: 'web' | 'android' | 'ios'
 *   - savedPath: 原生端保存时在存储中的相对路径（如 FmoLogs/xxx.adi）
 *   - displayPath: 面向用户展示的路径（如 文档/FmoLogs/xxx.adi）
 *   - uri: 原生端的文件 URI，可用于后续分享
 */
export async function exportFile(filename, data, mimeType) {
  const platform = getEffectivePlatform()
  const safeFilename = sanitizeFilename(filename)

  // ========== Web 端：保持原有浏览器下载体验 ==========
  if (platform === 'web') {
    downloadInBrowser(safeFilename, toBlob(data, mimeType))
    return { platform }
  }

  // ========== Android/iOS：直接保存到 Documents 目录 ==========
  const base64 = await blobToBase64(toBlob(data, mimeType))
  const relativePath = `${NATIVE_SUBDIR}/${safeFilename}`

  let result
  try {
    // 优先写入公共 Documents 目录（用户可在系统文件管理器的"文档"中直接找到）
    result = await Filesystem.writeFile({
      path: relativePath,
      data: base64,
      directory: Directory.Documents,
      recursive: true
    })
  } catch (err) {
    // 某些设备/权限下 Documents 不可写，回退到应用数据目录
    console.warn('[exportFile] 写入 Documents 失败，回退到 Data 目录:', err)
    result = await Filesystem.writeFile({
      path: relativePath,
      data: base64,
      directory: Directory.Data,
      recursive: true
    })
    return {
      platform,
      savedPath: relativePath,
      uri: result.uri,
      displayPath: `应用目录/${relativePath}`
    }
  }

  return {
    platform,
    savedPath: relativePath,
    uri: result.uri,
    displayPath: `文档/${relativePath}`
  }
}

/**
 * 主动分享一个已经保存的文件（如果调用方需要分享入口，可以调用此函数）
 * @param {string} uri - Filesystem 返回的文件 URI
 * @param {string} filename - 文件名（用于对话框标题）
 */
export async function shareFile(uri, filename) {
  if (!uri) return
  await Share.share({
    title: `分享 ${filename}`,
    files: [uri],
    dialogTitle: '选择分享方式'
  })
}

/**
 * 从响应头解析 filename，解析失败回退到 fallback
 * @param {Record<string,string>} headers
 * @param {string} fallback
 */
export function parseFilenameFromHeaders(headers, fallback = 'download') {
  const safeFallback = sanitizeFilename(fallback, 'download')
  const getHeader = (name) => {
    const lower = name.toLowerCase()
    for (const key of Object.keys(headers || {})) {
      if (key.toLowerCase() === lower) return headers[key]
    }
    return ''
  }
  const disposition = getHeader('Content-Disposition') || ''
  const matchStar = disposition.match(/filename\*=(?:UTF-8'')?([^;]+)/i)
  const matchPlain = disposition.match(/filename="?([^";]+)"?/i)
  if (matchStar && matchStar[1]) {
    try {
      return sanitizeFilename(decodeURIComponent(matchStar[1].trim()), safeFallback)
    } catch {
      return sanitizeFilename(matchStar[1].trim(), safeFallback)
    }
  }
  if (matchPlain && matchPlain[1]) return sanitizeFilename(matchPlain[1].trim(), safeFallback)
  return safeFallback
}

export function fallbackFilenameFromUrl(url, fallback = 'download') {
  try {
    const pathname = new URL(url, window.location.href).pathname || ''
    const last = pathname.split('/').filter(Boolean).pop() || ''
    return last || fallback
  } catch {
    return fallback
  }
}

/**
 * 跨平台下载远程文件并落盘。
 * - Web：交给浏览器原生下载（由服务器决定文件名）
 * - Android/iOS：走 CapacitorHttp 绕过 WebView CORS，拿到 blob 后按 Content-Disposition 命名，复用 exportFile 写入
 *
 * @param {string} url 远程 URL
 * @param {string} fallbackFilename Content-Disposition 解析失败时的兜底文件名
 * @returns {Promise<{platform: string, savedPath?: string, uri?: string, displayPath?: string}|undefined>}
 */
export async function downloadRemoteFile(url, fallbackFilename) {
  const platform = getEffectivePlatform()

  if (platform === 'web') {
    if (!isSameOriginUrl(url)) {
      triggerDirectAnchorDownload(url)
      return { platform }
    }

    try {
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'include'
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const headers = Object.fromEntries(response.headers.entries())
      const filename = parseFilenameFromHeaders(
        headers,
        fallbackFilename || fallbackFilenameFromUrl(url)
      )
      downloadInBrowser(filename, await response.blob())
      return { platform }
    } catch (err) {
      console.warn('[exportFile] web download fetch failed, fallback to direct navigation:', err)
      triggerDirectAnchorDownload(url)
    }
    return { platform }
  }

  const httpResponse = await CapacitorHttp.request({
    method: 'GET',
    url,
    responseType: 'blob'
  })

  if (httpResponse.status < 200 || httpResponse.status >= 300) {
    throw new Error(`HTTP ${httpResponse.status}`)
  }

  const headers = httpResponse.headers || {}
  const filename = parseFilenameFromHeaders(
    headers,
    fallbackFilename || fallbackFilenameFromUrl(url)
  )

  const data = base64ToUint8Array(httpResponse.data || '')
  const mimeType = headers['Content-Type'] || headers['content-type'] || 'application/octet-stream'

  return await exportFile(filename, data, mimeType)
}

/**
 * 跨平台下载远程文件到内存。
 * - Web：走 fetch，需要目标服务允许当前页面访问。
 * - Android/iOS：走 CapacitorHttp，避免 WebView CORS 限制。
 *
 * @param {string} url 远程 URL
 * @returns {Promise<{data: Uint8Array, headers: Record<string,string>, status: number}>}
 */
export async function downloadRemoteFileData(url) {
  const platform = getEffectivePlatform()

  if (platform === 'web') {
    if (!isSameOriginUrl(url)) {
      throw new Error('WEB_CROSS_ORIGIN_DOWNLOAD_DATA_UNSUPPORTED')
    }

    const response = await fetch(url, { cache: 'no-store', credentials: 'include' })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    return {
      data: new Uint8Array(await response.arrayBuffer()),
      headers: Object.fromEntries(response.headers.entries()),
      status: response.status
    }
  }

  const httpResponse = await CapacitorHttp.request({
    method: 'GET',
    url,
    responseType: 'blob',
    headers: {
      'Cache-Control': 'no-cache'
    }
  })

  if (httpResponse.status < 200 || httpResponse.status >= 300) {
    throw new Error(`HTTP ${httpResponse.status}`)
  }

  return {
    data: base64ToUint8Array(httpResponse.data || ''),
    headers: httpResponse.headers || {},
    status: httpResponse.status
  }
}
