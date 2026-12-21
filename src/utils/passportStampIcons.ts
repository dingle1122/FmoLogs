import { getBridge } from '@/bridge'
import { formatDateTimeParts } from '@/utils/dateTime'

export interface PassportStampSvgShape {
  tag: 'circle' | 'rect' | 'polygon' | 'path' | 'line'
  attrs: Record<string, string>
}

export interface PassportCloudEntitleStamp {
  id: string
  exp?: number
  note?: string
  why?: string
  img?: string
}

export interface PassportResolvedStampIcon {
  id: string
  img?: string
  source: 'device' | 'cloud'
  updatedAt: number
}

export const PASSPORT_STAMP_CLOUD_BASE = 'https://fmo.simy.live/stamp'
const PASSPORT_STAMP_ALLOWED_HOSTS = new Set(['fmo.simy.live'])

const STROKE_BASE = {
  fill: 'none',
  stroke: 'currentColor'
}

/**
 * 固件内置的 12 款基础几何章（G001 ~ G012），源自设备 /passport 与设置页内联 SVG。
 */
export const BUILTIN_PASSPORT_STAMP_SHAPES: Record<string, PassportStampSvgShape[]> = {
  G001: [
    {
      tag: 'circle',
      attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '45', 'stroke-width': '4.5' }
    },
    {
      tag: 'circle',
      attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '38', 'stroke-width': '1.4' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '37', x2: '71', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '78', x2: '71', y2: '78', 'stroke-width': '2' }
    }
  ],
  G002: [
    {
      tag: 'circle',
      attrs: {
        ...STROKE_BASE,
        cx: '50',
        cy: '50',
        r: '43',
        'stroke-width': '9',
        'stroke-dasharray': '2.4 4.3'
      }
    },
    {
      tag: 'circle',
      attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '36', 'stroke-width': '1.4' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '37', x2: '71', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '78', x2: '71', y2: '78', 'stroke-width': '2' }
    }
  ],
  G003: [
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '6',
        y: '6',
        width: '88',
        height: '88',
        rx: '5',
        'stroke-width': '4.5'
      }
    },
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '18',
        y: '18',
        width: '64',
        height: '64',
        rx: '3',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '27', y1: '37', x2: '73', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '27', y1: '78', x2: '73', y2: '78', 'stroke-width': '2' }
    }
  ],
  G004: [
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '5',
        y: '5',
        width: '90',
        height: '90',
        rx: '9',
        'stroke-width': '4.5'
      }
    },
    { tag: 'circle', attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '33', 'stroke-width': '2' } },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '31', y1: '37', x2: '69', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '31', y1: '78', x2: '69', y2: '78', 'stroke-width': '2' }
    }
  ],
  G005: [
    { tag: 'circle', attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '45', 'stroke-width': '8' } },
    { tag: 'circle', attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '34', 'stroke-width': '2' } },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '37', x2: '71', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '78', x2: '71', y2: '78', 'stroke-width': '2' }
    }
  ],
  G006: [
    {
      tag: 'circle',
      attrs: { ...STROKE_BASE, cx: '50', cy: '50', r: '45', 'stroke-width': '4.5' }
    },
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '17',
        y: '17',
        width: '66',
        height: '66',
        rx: '3',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '37', x2: '71', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '78', x2: '71', y2: '78', 'stroke-width': '2' }
    }
  ],
  G007: [
    {
      tag: 'polygon',
      attrs: {
        ...STROKE_BASE,
        points: '26,4 74,4 96,26 96,74 74,96 26,96 4,74 4,26',
        'stroke-width': '4.5'
      }
    },
    {
      tag: 'polygon',
      attrs: {
        ...STROKE_BASE,
        points: '30,17 70,17 83,30 83,70 70,83 30,83 17,70 17,30',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '37', x2: '71', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '29', y1: '78', x2: '71', y2: '78', 'stroke-width': '2' }
    }
  ],
  G008: [
    {
      tag: 'path',
      attrs: {
        ...STROKE_BASE,
        d: 'M8 8 H92 V58 C92 82 78 94 50 97 C22 94 8 82 8 58 Z',
        'stroke-width': '4.5'
      }
    },
    {
      tag: 'path',
      attrs: {
        ...STROKE_BASE,
        d: 'M17 17 H83 V58 C83 76 70 86 50 89 C30 86 17 76 17 58 Z',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '30', y1: '37', x2: '70', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '30', y1: '78', x2: '70', y2: '78', 'stroke-width': '2' }
    }
  ],
  G009: [
    {
      tag: 'polygon',
      attrs: {
        ...STROKE_BASE,
        points: '50,2 91.6,26 91.6,74 50,98 8.4,74 8.4,26',
        'stroke-width': '4.5'
      }
    },
    {
      tag: 'polygon',
      attrs: {
        ...STROKE_BASE,
        points: '50,10 84.6,30 84.6,70 50,90 15.4,70 15.4,30',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '27', y1: '37', x2: '73', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '27', y1: '78', x2: '73', y2: '78', 'stroke-width': '2' }
    }
  ],
  G010: [
    {
      tag: 'path',
      attrs: {
        ...STROKE_BASE,
        d: 'M50,89.99C19.64,62.25 4,47.98 4,30.47C4,16.21 15.13,5 29.3,5C37.3,5 44.99,8.75 50,14.68C55.01,8.75 62.7,5 70.7,5C84.87,5 96,16.21 96,30.47C96,47.98 80.36,62.25 50,89.99Z',
        'stroke-width': '3.6',
        'stroke-linejoin': 'round'
      }
    },
    {
      tag: 'path',
      attrs: {
        ...STROKE_BASE,
        d: 'M50,85.99C22.68,61.02 8.6,48.18 8.6,32.42C8.6,19.58 18.62,9.5 31.37,9.5C38.57,9.5 45.49,12.87 50,16C54.51,12.87 61.43,9.5 68.63,9.5C81.38,9.5 91.4,19.58 91.4,32.42C91.4,48.18 77.32,61.02 50,85.99Z',
        'stroke-width': '1.2',
        'stroke-linejoin': 'round'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '38', y1: '71', x2: '62', y2: '71', 'stroke-width': '2' }
    }
  ],
  G011: [
    {
      tag: 'polygon',
      attrs: { ...STROKE_BASE, points: '50,3 97,50 50,97 3,50', 'stroke-width': '4.5' }
    },
    {
      tag: 'polygon',
      attrs: { ...STROKE_BASE, points: '50,14 86,50 50,86 14,50', 'stroke-width': '1.4' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '32', y1: '37', x2: '68', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '32', y1: '78', x2: '68', y2: '78', 'stroke-width': '2' }
    }
  ],
  G012: [
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '5',
        y: '5',
        width: '90',
        height: '90',
        'stroke-width': '6',
        'stroke-dasharray': '2.4 4.4'
      }
    },
    {
      tag: 'rect',
      attrs: {
        ...STROKE_BASE,
        x: '16',
        y: '16',
        width: '68',
        height: '68',
        rx: '2',
        'stroke-width': '1.4'
      }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '26', y1: '37', x2: '74', y2: '37', 'stroke-width': '2' }
    },
    {
      tag: 'line',
      attrs: { stroke: 'currentColor', x1: '26', y1: '78', x2: '74', y2: '78', 'stroke-width': '2' }
    }
  ]
}

export interface PassportStampSvgTextLayout {
  count: string
  countAttrs: Record<string, string>
  call: string
  callAttrs: Record<string, string>
  date: string
  dateAttrs: Record<string, string>
}

export function formatPassportStampDate(timestamp?: number | null): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return ''
  }
  const ms = timestamp > 1e12 ? timestamp : timestamp * 1000
  const { date } = formatDateTimeParts(ms, {
    timeZone: 'local',
    dateFormat: 'YYYY-MM-DD',
    timeFormat: 'none'
  })
  return date.length >= 10 ? date.slice(2) : ''
}

function cleanStampSvgCallText(callsign?: string | null): string {
  let value = String(callsign || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
  if (!value) return ''
  // 带 / 的呼号（如 BI4BQD/P、P/BI4BQD）只取主呼号段
  if (value.includes('/')) {
    const parts = value.split('/').filter(Boolean)
    const mainPart = parts.find(
      (part) => /^[A-Z0-9]{3,7}$/.test(part) && /[A-Z]/.test(part) && /\d/.test(part)
    )
    value = mainPart || parts[0] || value
  }
  // 剥离 P- / P. 前缀、.后缀（如 .R）、-SSID（如 -1 ~ -99）
  value = value.replace(/^P[-.]/, '')
  value = value.replace(/\.[A-Z0-9]+$/, '')
  value = value.replace(/-\d{1,2}$/, '')
  // 去除首尾非字母数字字符
  value = value.replace(/^[^A-Z0-9]+/, '').replace(/[^A-Z0-9]+$/, '')
  return value
}

function buildStampSvgTextAttrs(
  text: string,
  y: number,
  charWidth: number,
  maxWidth: number
): Record<string, string> {
  const attrs: Record<string, string> = {
    x: '50',
    y: String(y),
    dy: '0.35em',
    'text-anchor': 'middle'
  }
  if (text && text.length * charWidth > maxWidth) {
    attrs.textLength = String(maxWidth)
    attrs.lengthAdjust = 'spacingAndGlyphs'
  }
  return attrs
}

/**
 * 计算 Passport 内置几何章 SVG 三段文本（顶部次数 / 中部呼号 / 底部最近通联日期）与排版坐标。
 */
export function getPassportStampSvgTextLayout(params: {
  callsign?: string | null
  count?: number | null
  timestamp?: number | null
  stampId?: string | null
}): PassportStampSvgTextLayout {
  const key = normalizeStampId(params.stampId)
  const isHeart = key === 'G010'
  const isDiamond = key === 'G011'

  const count =
    typeof params.count === 'number' && Number.isFinite(params.count) && params.count > 0
      ? String(Math.floor(params.count))
      : ''
  const call = cleanStampSvgCallText(params.callsign)
  const date = formatPassportStampDate(params.timestamp)

  const countY = isHeart ? 27.5 : 26.5
  const countMaxWidth = isDiamond ? 22 : 26
  const callY = date ? (isHeart ? 44 : 52.5) : isHeart ? 49 : 57.5
  const callMaxWidth = isDiamond ? 48 : isHeart ? 50 : 54
  const dateY = isHeart ? 60.5 : 69
  const dateMaxWidth = isDiamond ? 32 : isHeart ? 34 : 42

  return {
    count,
    countAttrs: buildStampSvgTextAttrs(count, countY, 8.4, countMaxWidth),
    call,
    callAttrs: buildStampSvgTextAttrs(call, callY, 8.4, callMaxWidth),
    date,
    dateAttrs: buildStampSvgTextAttrs(date, dateY, 5.4, dateMaxWidth)
  }
}

export function normalizeStampId(id: string | null | undefined): string {
  return String(id || '')
    .trim()
    .toUpperCase()
}

export function isBuiltinPassportStampId(id: string | null | undefined): boolean {
  const key = normalizeStampId(id)
  return Object.prototype.hasOwnProperty.call(BUILTIN_PASSPORT_STAMP_SHAPES, key)
}

export function getBuiltinPassportStampShapes(id?: string | null): PassportStampSvgShape[] {
  const key = normalizeStampId(id)
  return BUILTIN_PASSPORT_STAMP_SHAPES[key] || BUILTIN_PASSPORT_STAMP_SHAPES.G001
}

export function isTrustedPassportStampImageUrl(rawUrl?: string | null): boolean {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return (
      parsed.protocol === 'https:' &&
      PASSPORT_STAMP_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
    )
  } catch {
    return false
  }
}

export function getPassportStampImageUrl(id: string, imgOverride?: string): string {
  if (imgOverride && isTrustedPassportStampImageUrl(imgOverride)) {
    return imgOverride.trim()
  }
  const cleanId = normalizeStampId(id)
  return `${PASSPORT_STAMP_CLOUD_BASE}/img/${encodeURIComponent(cleanId)}.png`
}

/**
 * 从云端 /stamp/entitle 返回的授权章列表中挑选最具代表性的印章：
 * 优先个人专属章 (why === 'call') > 活动纪念章 (why === 'award') > 公共发行章 (why === 'all')。
 */
export function pickPreferredEntitleStamp(
  stamps: PassportCloudEntitleStamp[] | null | undefined
): { id: string; img?: string } | null {
  if (!Array.isArray(stamps) || stamps.length === 0) return null
  const valid = stamps
    .map((s) => ({
      id: normalizeStampId(s?.id),
      why: String(s?.why || '').toLowerCase(),
      img: typeof s?.img === 'string' && s.img.trim() ? s.img.trim() : undefined
    }))
    .filter((s) => s.id.length > 0)

  if (valid.length === 0) return null

  const byWhy = (why: string) => valid.find((s) => s.why === why)
  const picked = byWhy('call') || byWhy('award') || byWhy('all') || valid[0]
  return { id: picked.id, img: picked.img }
}

const CLOUD_ENTITLE_TIMEOUT_MS = 6000

function resolveCloudHttpFetch(): typeof fetch | null {
  try {
    const bridge = getBridge()
    if (typeof bridge?.engine?.hooks?.httpFetch === 'function') {
      return bridge.engine.hooks.httpFetch
    }
  } catch {
    /* ignore when bridge is unavailable in tests */
  }
  return typeof fetch === 'function' ? fetch : null
}

export async function fetchCloudEntitleStamp(
  callsign: string
): Promise<{ id: string; img?: string } | null> {
  const cleanCall = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!cleanCall) return null

  const httpFetch = resolveCloudHttpFetch()
  if (!httpFetch) return null

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    const url = `${PASSPORT_STAMP_CLOUD_BASE}/entitle?call=${encodeURIComponent(cleanCall)}`
    let res: Response
    if (controller) {
      timer = setTimeout(() => controller.abort(), CLOUD_ENTITLE_TIMEOUT_MS)
      res = await httpFetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      })
    } else {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Passport cloud entitle request timeout'))
        }, CLOUD_ENTITLE_TIMEOUT_MS)
      })
      res = await Promise.race([
        httpFetch(url, {
          method: 'GET',
          cache: 'no-store'
        }),
        timeoutPromise
      ])
    }
    if (!res.ok) return null
    const data = (await res.json()) as {
      ok?: boolean
      stamps?: PassportCloudEntitleStamp[]
    }
    if (!data?.ok) return null
    return pickPreferredEntitleStamp(data.stamps)
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}
