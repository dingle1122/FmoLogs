import type { RawQsoInput } from '@fmologs/qso-core'
import type {
  PassportEndpoints,
  PassportInfoResponse,
  PassportRollEvent,
  PassportStampItem
} from './types'

export const PASSPORT_MAX_STAMPS_LIMIT = 32
export const PASSPORT_BASELINE_SINCE = 999999999

export function normalizePassportHost(host: string): string {
  return host
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/api(?:\/.*)?$/i, '')
    .replace(/\/+$/, '')
}

export function buildPassportEndpoints(host: string, protocol = 'http'): PassportEndpoints {
  const cleanHost = normalizePassportHost(host)
  const httpProto = protocol.toLowerCase().startsWith('https') ? 'https' : 'http'
  const httpBaseUrl = `${httpProto}://${cleanHost}`

  return {
    httpBaseUrl,
    infoUrl: `${httpBaseUrl}/api/info`,
    rollUrl: `${httpBaseUrl}/api/roll`,
    qsoUrl: `${httpBaseUrl}/api/qso`,
    muteUrl: `${httpBaseUrl}/api/mute`,
    stampsUrl: `${httpBaseUrl}/api/stamps`,
    relayUrl: `${httpBaseUrl}/api/relay`,
    dumpUrl: `${httpBaseUrl}/api/dump`
  }
}

/**
 * 按设备口径归一化呼号（裸号）：
 * 转大写去空格，剥离 P- / P. 前缀、/后缀（如 /P）、.后缀（如 .R）、-SSID（如 -1 ~ -99）。
 */
export function normalizePassportCallsign(raw: string): string {
  const cleanSegment = (part: string): string => {
    let s = part.replace(/^P[-.]/, '')
    s = s.replace(/\.[A-Z0-9]+$/, '')
    s = s.replace(/-\d{1,2}$/, '')
    s = s.replace(/^[^A-Z0-9]+/, '').replace(/[^A-Z0-9]+$/, '')
    return s
  }
  const normalized = String(raw || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '')
  if (!normalized) return ''
  if (normalized.includes('/')) {
    const segments = normalized.split('/').map(cleanSegment).filter(Boolean)
    const main =
      segments.find(
        (part) => /^[A-Z0-9]{3,7}$/.test(part) && /[A-Z]/.test(part) && /\d/.test(part)
      ) ||
      segments.sort((a, b) => b.length - a.length)[0] ||
      ''
    return main
  }
  return cleanSegment(normalized)
}

/**
 * 校验归一化后的裸呼号是否符合设备端规则：
 * 3~7 位、仅含 A-Z0-9、至少 2 个字母和 1 个数字（数字开头时至少 2 个数字）、字母收尾。
 */
export function isValidPassportCallsign(callsign: string): boolean {
  const c = normalizePassportCallsign(callsign)
  if (c.length < 3 || c.length > 7) return false
  if (!/^[A-Z0-9]+$/.test(c)) return false
  const letters = (c.match(/[A-Z]/g) || []).length
  const digits = (c.match(/\d/g) || []).length
  if (digits < 1 || letters < 2) return false
  if (/^\d/.test(c) && digits < 2) return false
  if (!/[A-Z]$/.test(c)) return false
  return true
}

/**
 * 将 Passport 返回的频率字符串（MHz，如 "438.500" / "145.550"）转换为标准整数 Hz。
 */
export function parsePassportFreqMhzToHz(
  freqMhz: string | number | null | undefined
): number | null {
  if (freqMhz === null || freqMhz === undefined) return null
  const num = typeof freqMhz === 'number' ? freqMhz : Number(String(freqMhz).trim())
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 1_000_000)
}

/**
 * 将章册条目转换为 @fmologs/qso-core 的 RawQsoInput。
 */
export function normalizePassportStampRecord(
  stamp: PassportStampItem,
  deviceInfo: Pick<PassportInfoResponse, 'call' | 'grid'>
): RawQsoInput {
  const toCallsign = String(stamp.c || '')
    .trim()
    .toUpperCase()
  const timestamp = Number.isFinite(stamp.l) && stamp.l > 0 ? stamp.l : stamp.f
  return {
    timestamp,
    fromCallsign: String(deviceInfo.call || '')
      .trim()
      .toUpperCase(),
    toCallsign,
    fromGrid: String(deviceInfo.grid || '').trim(),
    toGrid: '',
    freqHz: null,
    mode: 'PASSPORT',
    relayName: '',
    relayAdmin: '',
    comment: '',
    sourceRecordId: `stamp:${toCallsign}:${timestamp}`,
    rawExt: {
      passportStamp: {
        count: stamp.t,
        firstTimestamp: stamp.f,
        lastTimestamp: stamp.l
      }
    }
  }
}

/**
 * 从语音事件中提取非空画像字段（非空才覆盖）。
 */
export function extractRollProfilePatch(evt: PassportRollEvent): {
  freqMhz?: string
  freqHz?: number | null
  device?: string
  qth?: string
  grid?: string
} {
  const patch: {
    freqMhz?: string
    freqHz?: number | null
    device?: string
    qth?: string
    grid?: string
  } = {}
  const f = typeof evt.f === 'string' ? evt.f.trim() : ''
  const r = typeof evt.r === 'string' ? evt.r.trim() : ''
  const a = typeof evt.a === 'string' ? evt.a.trim() : ''
  const g = typeof evt.g === 'string' ? evt.g.trim() : ''
  if (f) {
    patch.freqMhz = f
    patch.freqHz = parsePassportFreqMhzToHz(f)
  }
  if (r) patch.device = r
  if (a) patch.qth = a
  if (g) patch.grid = g
  return patch
}
