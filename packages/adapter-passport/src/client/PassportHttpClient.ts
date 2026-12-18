import {
  PASSPORT_BASELINE_SINCE,
  PASSPORT_MAX_STAMPS_LIMIT,
  isValidPassportCallsign,
  normalizePassportCallsign
} from '../normalizer'
import type {
  PassportDumpStyleResponse,
  PassportEndpoints,
  PassportInfoResponse,
  PassportMuteListResponse,
  PassportMuteMutationResponse,
  PassportMuteOp,
  PassportQsoResponse,
  PassportRollResponse,
  PassportStampItem,
  PassportStampStyleItem,
  PassportStampsResponse,
  PassportSwitchRelayResponse
} from '../types'

export interface PassportHttpClientOptions {
  requestTimeoutMs?: number
  emptyPageMaxRetries?: number
  emptyPageRetryDelayMs?: number
}

export interface PassportGetAllStampsOptions {
  pageSize?: number
  maxPages?: number
  onProgress?: (current: number, total: number) => void
}

const DEFAULT_TIMEOUT_MS = 8000
const DEFAULT_EMPTY_PAGE_MAX_RETRIES = 3
const DEFAULT_EMPTY_PAGE_RETRY_DELAY_MS = 500
const DEFAULT_MAX_STAMP_PAGES = 500

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * FMO Passport HTTP 客户端。
 *
 * 设备端在点名模式下仅预留 1 个并发 socket，因此所有请求均通过内部串行队列依次发送，
 * 避免轮询与控制/同步请求并发抢占连接。
 */
export class PassportHttpClient {
  private readonly timeoutMs: number
  private readonly emptyPageMaxRetries: number
  private readonly emptyPageRetryDelayMs: number
  private queueTail: Promise<void> = Promise.resolve()

  constructor(
    private readonly endpoints: PassportEndpoints,
    private readonly httpFetch: typeof fetch,
    options: PassportHttpClientOptions = {}
  ) {
    this.timeoutMs = options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS
    this.emptyPageMaxRetries = options.emptyPageMaxRetries ?? DEFAULT_EMPTY_PAGE_MAX_RETRIES
    this.emptyPageRetryDelayMs = options.emptyPageRetryDelayMs ?? DEFAULT_EMPTY_PAGE_RETRY_DELAY_MS
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queueTail.then(task, task)
    this.queueTail = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    return this.enqueue(async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      let timer: ReturnType<typeof setTimeout> | null = null
      try {
        if (controller) {
          timer = setTimeout(() => controller.abort(), this.timeoutMs)
          const res = await this.httpFetch(url, {
            ...init,
            cache: 'no-store',
            signal: controller.signal
          })
          if (!res.ok) {
            throw new Error(`Passport HTTP ${res.status} (${url})`)
          }
          return (await res.json()) as T
        }

        // Chrome 51 等旧 WebView 缺少 AbortController，使用 Promise.race 兜底超时防止串行队列永久死锁
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`Passport HTTP timeout after ${this.timeoutMs}ms (${url})`))
          }, this.timeoutMs)
        })
        return await Promise.race([
          (async () => {
            const res = await this.httpFetch(url, {
              ...init,
              cache: 'no-store'
            })
            if (!res.ok) {
              throw new Error(`Passport HTTP ${res.status} (${url})`)
            }
            return (await res.json()) as T
          })(),
          timeoutPromise
        ])
      } finally {
        if (timer) clearTimeout(timer)
      }
    })
  }

  async getInfo(): Promise<PassportInfoResponse> {
    const data = await this.requestJson<PassportInfoResponse>(this.endpoints.infoUrl, {
      method: 'GET'
    })
    return {
      call: String(data?.call || ''),
      grid: String(data?.grid || ''),
      relay: String(data?.relay || ''),
      online: Number(data?.online || 0),
      peak: Number(data?.peak || 0),
      relays: Array.isArray(data?.relays) ? data.relays : []
    }
  }

  async getRoll(since = 0): Promise<PassportRollResponse> {
    const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0
    const url = `${this.endpoints.rollUrl}?since=${safeSince}`
    const data = await this.requestJson<PassportRollResponse>(url, { method: 'GET' })
    return {
      now: Number(data?.now ?? 0),
      seq: Number(data?.seq ?? 0),
      evt: Array.isArray(data?.evt) ? data.evt : []
    }
  }

  async baselineRoll(): Promise<PassportRollResponse> {
    return this.getRoll(PASSPORT_BASELINE_SINCE)
  }

  async getQso(since = 0): Promise<PassportQsoResponse> {
    const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0
    const url = `${this.endpoints.qsoUrl}?since=${safeSince}`
    const data = await this.requestJson<PassportQsoResponse>(url, { method: 'GET' })
    return {
      now: Number(data?.now ?? 0),
      seq: Number(data?.seq ?? 0),
      evt: Array.isArray(data?.evt) ? data.evt : []
    }
  }

  async baselineQso(): Promise<PassportQsoResponse> {
    return this.getQso(PASSPORT_BASELINE_SINCE)
  }

  async getMuteList(): Promise<PassportMuteListResponse> {
    const data = await this.requestJson<PassportMuteListResponse>(this.endpoints.muteUrl, {
      method: 'GET'
    })
    const items = Array.isArray(data?.items)
      ? data.items
          .map((item) => ({ call: normalizePassportCallsign(item?.call || '') }))
          .filter((item) => item.call.length > 0)
      : []
    return { items }
  }

  async setMute(callsign: string, op: PassportMuteOp): Promise<PassportMuteMutationResponse> {
    const bare = normalizePassportCallsign(callsign)
    if (!isValidPassportCallsign(bare)) {
      throw new Error(`Invalid Passport callsign: "${callsign}"`)
    }
    const res = await this.requestJson<PassportMuteMutationResponse>(this.endpoints.muteUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, call: bare })
    })
    if (!res || !res.ok) {
      throw new Error(res?.error || `Passport mute ${op} failed for ${bare}`)
    }
    return res
  }

  async addMute(callsign: string): Promise<PassportMuteMutationResponse> {
    return this.setMute(callsign, 'add')
  }

  async removeMute(callsign: string): Promise<PassportMuteMutationResponse> {
    return this.setMute(callsign, 'del')
  }

  async getStampsPage(off = 0, lim = PASSPORT_MAX_STAMPS_LIMIT): Promise<PassportStampsResponse> {
    const safeOff = Number.isFinite(off) && off >= 0 ? Math.floor(off) : 0
    const safeLim = Math.max(
      1,
      Math.min(
        PASSPORT_MAX_STAMPS_LIMIT,
        Number.isFinite(lim) ? Math.floor(lim) : PASSPORT_MAX_STAMPS_LIMIT
      )
    )
    const url = `${this.endpoints.stampsUrl}?off=${safeOff}&lim=${safeLim}`
    const data = await this.requestJson<PassportStampsResponse>(url, { method: 'GET' })
    return {
      total: Number(data?.total ?? 0),
      page: Array.isArray(data?.page) ? data.page : []
    }
  }

  async getAllStamps(options: PassportGetAllStampsOptions = {}): Promise<{
    total: number
    items: PassportStampItem[]
  }> {
    const pageSize = Math.max(
      1,
      Math.min(PASSPORT_MAX_STAMPS_LIMIT, options.pageSize ?? PASSPORT_MAX_STAMPS_LIMIT)
    )
    const maxPages = options.maxPages ?? DEFAULT_MAX_STAMP_PAGES
    const items: PassportStampItem[] = []
    const seen = new Set<string>()
    let off = 0
    let total = 0

    for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
      let res = await this.getStampsPage(off, pageSize)
      total = res.total

      // 设备端说明：total > 0 但 page 为空时表示数据尚未就绪，稍后重试
      let retries = 0
      while (
        res.total > 0 &&
        res.page.length === 0 &&
        off < res.total &&
        retries < this.emptyPageMaxRetries
      ) {
        retries++
        if (this.emptyPageRetryDelayMs > 0) {
          await delay(this.emptyPageRetryDelayMs)
        }
        res = await this.getStampsPage(off, pageSize)
        total = res.total
      }

      if (res.page.length === 0) break

      let added = 0
      for (const entry of res.page) {
        const key = String(entry.c || '')
          .trim()
          .toUpperCase()
        if (!key || seen.has(key)) continue
        seen.add(key)
        items.push(entry)
        added++
      }

      options.onProgress?.(items.length, total)
      off += res.page.length

      if (added === 0 || (total > 0 && off >= total) || res.page.length < pageSize) {
        break
      }
    }

    return { total, items }
  }

  /**
   * 获取设备后台保存的「呼号 -> 印章样式 ID」列表（`GET /api/dump?what=style`）。
   * 仅在设备处于后台网页设置模式或固件支持该路由时可用。
   */
  async getStampStyles(): Promise<PassportStampStyleItem[]> {
    const url = `${this.endpoints.dumpUrl}?what=style`
    const data = await this.requestJson<PassportDumpStyleResponse>(url, { method: 'GET' })
    if (!data?.ok || !Array.isArray(data.style)) {
      throw new Error(data?.err || `Passport dump style failed (${url})`)
    }
    return data.style
      .map((item) => ({
        c: String(item?.c || '')
          .trim()
          .toUpperCase(),
        id: String(item?.id || '')
          .trim()
          .toUpperCase()
      }))
      .filter((item) => item.c.length > 0 && item.id.length > 0)
  }

  async switchRelay(idx: number): Promise<PassportSwitchRelayResponse> {
    if (!Number.isInteger(idx) || idx < 0) {
      throw new Error(`Invalid relay idx: ${idx}`)
    }
    const res = await this.requestJson<PassportSwitchRelayResponse>(this.endpoints.relayUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idx })
    })
    if (!res || !res.ok) {
      throw new Error(res?.error || `Passport relay switch failed for idx=${idx}`)
    }
    return res
  }
}
