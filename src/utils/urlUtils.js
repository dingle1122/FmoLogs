/**
 * 标准化地址，移除协议前缀和尾部斜杠
 * @param {string} address - 原始地址
 * @returns {string} - 标准化后的主机名
 */
export function normalizeHost(address) {
  if (!address) return ''
  return String(address)
    .trim()
    .replace(/^(https?|wss?):\/\//i, '')
    .replace(/\/+$/, '')
}

/**
 * 严格校验 URL 是否为安全的 http: 或 https: 协议
 * @param {unknown} rawUrl
 * @returns {boolean}
 */
export function isSafeHttpUrl(rawUrl) {
  if (rawUrl == null) return false
  const trimmed = String(rawUrl).trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * 净化文件名，防止路径穿越与非法字符
 * @param {unknown} name
 * @param {string} [fallback='download']
 * @returns {string}
 */
export function sanitizeFilename(name, fallback = 'download') {
  const raw = String(name ?? '').trim()
  if (!raw) return fallback

  const segments = raw.split(/[\\/]+/)
  const base = (segments[segments.length - 1] || '').trim()
  if (!base || base === '.' || base === '..') return fallback

  // eslint-disable-next-line no-control-regex
  const illegalChars = /[\x00-\x1f\x7f<>:"|?*]/g
  let cleaned = base.replace(illegalChars, '_').replace(/^\.+/, '').trim()
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback

  if (cleaned.length > 180) {
    cleaned = cleaned.slice(0, 180)
  }
  return cleaned
}

export function resolveWebSocketProtocol(addressOrProtocol, fallback = 'ws') {
  const value = String(addressOrProtocol || '')
    .trim()
    .toLowerCase()
  const fallbackValue = String(fallback || '')
    .trim()
    .toLowerCase()

  if (
    value === 'wss' ||
    value === 'https' ||
    value.startsWith('wss://') ||
    value.startsWith('https://')
  ) {
    return 'wss'
  }
  if (
    value === 'ws' ||
    value === 'http' ||
    value.startsWith('ws://') ||
    value.startsWith('http://')
  ) {
    return 'ws'
  }
  if (fallbackValue === 'wss' || fallbackValue === 'https') {
    return 'wss'
  }
  return 'ws'
}

export function buildWebSocketUrl(address, path = '/ws', fallbackProtocol = 'ws') {
  const host = normalizeHost(address)
  if (!host) return ''
  const protocol = resolveWebSocketProtocol(address, fallbackProtocol)
  const normalizedPath = path ? `/${String(path).replace(/^\/+/, '')}` : ''

  if (!normalizedPath || host.endsWith(normalizedPath)) {
    return `${protocol}://${host}`
  }
  return `${protocol}://${host}${normalizedPath}`
}

export function resolveHttpProtocol(addressOrProtocol, fallback = 'http') {
  const wsProtocol = resolveWebSocketProtocol(addressOrProtocol, fallback)
  return wsProtocol === 'wss' ? 'https' : 'http'
}

export function buildHttpUrl(address, path = '', fallbackProtocol = 'http') {
  const host = normalizeHost(address)
  if (!host) return ''
  const protocol = resolveHttpProtocol(address, fallbackProtocol)
  const normalizedPath = path ? `/${String(path).replace(/^\/+/, '')}` : ''

  if (!normalizedPath || host.endsWith(normalizedPath)) {
    return `${protocol}://${host}`
  }
  return `${protocol}://${host}${normalizedPath}`
}

export function normalizeWebSocketEndpoint(address, fallbackProtocol = 'ws') {
  return {
    host: normalizeHost(address),
    protocol: resolveWebSocketProtocol(address, fallbackProtocol)
  }
}
