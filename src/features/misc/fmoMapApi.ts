const DEFAULT_API_BASE_URL = 'https://map.srv.ink/v401'
const DEFAULT_QUERY_TIMEOUT = 12000

function getApiBaseUrl(): string {
  return (import.meta.env.VITE_FMO_MAP_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '')
}

export function getFmoMapDeviceQueryPath(input: string): string | null {
  const query = input.trim().toUpperCase()
  const uidMatch = query.match(/^#(\d+)$/)
  if (uidMatch) return `/api/devices/uid/${encodeURIComponent(uidMatch[1])}`

  const callsignSsidMatch = query.match(/^([A-Z0-9]{1,15})-(1[0-5]|[0-9])$/)
  if (callsignSsidMatch) {
    const callsign = callsignSsidMatch[1]
    return `/api/devices/${encodeURIComponent(callsignSsidMatch[2] === '0' ? callsign : query)}`
  }

  if (/^[A-Z0-9]{1,15}$/.test(query)) return `/api/devices/${encodeURIComponent(query)}`
  return null
}

/**
 * 查询公开地图并仅保留可直接导入的中继 APRS 原始报文（兼容 Chrome 51 无 AbortController 环境）。
 */
export async function queryFmoMapStationPackets(
  input: string,
  options: { signal?: AbortSignal; timeout?: number } = {}
): Promise<string[]> {
  const path = getFmoMapDeviceQueryPath(input)
  if (!path) return []

  const timeout = options.timeout ?? DEFAULT_QUERY_TIMEOUT
  const hasAbortController = typeof AbortController === 'function'
  const controller = hasAbortController ? new AbortController() : null
  let timedOut = false
  const abort = () => {
    if (controller) controller.abort()
  }

  if (options.signal) {
    if (options.signal.aborted) abort()
    else options.signal.addEventListener('abort', abort, { once: true })
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      timedOut = true
      abort()
      reject(new Error('ERR_HTTP_TIMEOUT'))
    }, timeout)
  })

  try {
    const fetchInit: RequestInit = {
      headers: { Accept: 'application/json' }
    }
    if (controller) {
      fetchInit.signal = controller.signal
    }
    const response = await Promise.race([
      fetch(`${getApiBaseUrl()}${path}`, fetchInit),
      timeoutPromise
    ])
    if (response.status === 404) return []
    if (!response.ok) throw new Error(`ERR_HTTP_DOWNLOAD_FAILED`)

    const body = await response.json()
    const devices = Array.isArray(body) ? body : [body]
    return devices
      .map((device: any) => device?.Relay?.rawAprs)
      .filter(
        (rawPacket: unknown): rawPacket is string =>
          typeof rawPacket === 'string' && rawPacket.trim().length > 0
      )
  } catch (error) {
    if (timedOut) return []
    throw error
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId)
    if (options.signal) {
      options.signal.removeEventListener('abort', abort)
    }
  }
}

export function isFmoMapQueryAbort(error: unknown): boolean {
  return (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'AbortError'
  )
}
