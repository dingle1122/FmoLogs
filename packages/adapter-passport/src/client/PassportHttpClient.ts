import { PASSPORT_BASELINE_SINCE, PASSPORT_MAX_STAMPS_LIMIT } from '../normalizer'
import type {
  PassportAllStampsResult,
  PassportEndpoints,
  PassportInfoResponse,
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
 * 设备端在 API 模式下仅预留 1 个并发 socket，因此所有请求均通过内部串行队列依次发送，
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

  private async parseJsonResponse<T>(res: Response, url: string): Promise<T> {
    if (typeof res.text === 'function') {
      const text = await res.text()
      try {
        return JSON.parse(text) as T
      } catch (err) {
        if (/^\s*<!doctype|^\s*<html/i.test(text)) {
          throw new Error(
            `Passport returned HTML instead of JSON — device may not be in API mode (${url})`
          )
        }
        throw new Error(
          `Passport invalid JSON response (${url}): ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }
    return (await res.json()) as T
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
          return await this.parseJsonResponse<T>(res, url)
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
            return await this.parseJsonResponse<T>(res, url)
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
    const rawUid = Number(data?.uid)
    return {
      call: String(data?.call || ''),
      grid: String(data?.grid || ''),
      uid: Number.isFinite(rawUid) && rawUid > 0 ? Math.floor(rawUid) : 0,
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
    const res: PassportStampsResponse = {
      total: Number(data?.total ?? 0),
      page: Array.isArray(data?.page) ? data.page : []
    }
    if (Array.isArray(data?.style)) {
      res.style = data.style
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
    return res
  }

  async getAllStamps(options: PassportGetAllStampsOptions = {}): Promise<PassportAllStampsResult> {
    const pageSize = Math.max(
      1,
      Math.min(PASSPORT_MAX_STAMPS_LIMIT, options.pageSize ?? PASSPORT_MAX_STAMPS_LIMIT)
    )
    const maxPages = options.maxPages ?? DEFAULT_MAX_STAMP_PAGES
    const items: PassportStampItem[] = []
    const seen = new Set<string>()
    let off = 0
    let total = 0
    let styles: PassportStampStyleItem[] | undefined

    for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
      let res = await this.getStampsPage(off, pageSize)
      total = res.total
      if (off === 0 && res.style !== undefined) {
        styles = res.style
      }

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
        if (off === 0 && res.style !== undefined) {
          styles = res.style
        }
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

    return styles === undefined ? { total, items } : { total, items, styles }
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
