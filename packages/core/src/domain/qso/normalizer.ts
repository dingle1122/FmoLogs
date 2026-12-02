import { DEFAULT_FUTURE_TOLERANCE_SECONDS, MAX_UNIX_TIMESTAMP_32 } from './schema'
import type { NormalizedQsoInput, QuarantineReasonCode, RawQsoInput } from './types'

export type NormalizeResult =
  | { ok: true; data: NormalizedQsoInput }
  | { ok: false; reasonCode: QuarantineReasonCode; reason: string }

export function formatUtcDate(timestampSeconds: number): string {
  const date = new Date(timestampSeconds * 1000)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function normalizeCallsign(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().toUpperCase()
}

export function normalizeUpperText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().toUpperCase()
}

export function normalizeTrimText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim()
}

/**
 * 将 FMO 原始百赫兹频率（如 1454500）安全换算为真实赫兹 Hz（145450000）。
 * 带范围保护：仅当 0 < freq < 10_000_000 时乘以 100，避免对已是标准 Hz 的值重复乘以 100。
 */
export function convertLegacyFmoFreqToHz(rawFreq: unknown): number | null {
  if (rawFreq === null || rawFreq === undefined || rawFreq === '') return null
  const num = typeof rawFreq === 'number' ? rawFreq : Number(rawFreq)
  if (!Number.isFinite(num) || num <= 0) return null
  const rounded = Math.round(num)
  if (rounded < 1) return null
  if (rounded < 10_000_000) {
    return rounded * 100
  }
  return rounded
}

export function normalizeFreqHz(rawFreq: unknown): number | null {
  if (rawFreq === null || rawFreq === undefined || rawFreq === '') return null
  const num = typeof rawFreq === 'number' ? rawFreq : Number(rawFreq)
  if (!Number.isFinite(num) || num <= 0) return null
  const rounded = Math.round(num)
  return rounded >= 1 ? rounded : null
}

export function normalizeRawQso(
  raw: RawQsoInput,
  options?: { nowSeconds?: number; futureToleranceSeconds?: number }
): NormalizeResult {
  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000)
  const tolerance = options?.futureToleranceSeconds ?? DEFAULT_FUTURE_TOLERANCE_SECONDS

  // 1. 校验时间戳
  if (typeof raw.timestamp !== 'number' || !Number.isFinite(raw.timestamp)) {
    return {
      ok: false,
      reasonCode: 'INVALID_TIMESTAMP',
      reason: `Non-finite timestamp: ${String(raw.timestamp)}`
    }
  }
  const timestamp = Math.trunc(raw.timestamp)
  if (timestamp !== raw.timestamp || timestamp < 1 || timestamp > MAX_UNIX_TIMESTAMP_32) {
    return {
      ok: false,
      reasonCode: 'INVALID_TIMESTAMP',
      reason: `Timestamp out of valid integer range [1, ${MAX_UNIX_TIMESTAMP_32}]: ${String(raw.timestamp)}`
    }
  }
  if (timestamp > nowSeconds + tolerance) {
    return {
      ok: false,
      reasonCode: 'FUTURE_TIMESTAMP',
      reason: `Timestamp exceeds future tolerance (${timestamp} > ${nowSeconds + tolerance})`
    }
  }

  // 2. 校验呼号
  const fromCallsign = normalizeCallsign(raw.fromCallsign)
  const toCallsign = normalizeCallsign(raw.toCallsign)
  if (!fromCallsign || !toCallsign) {
    return {
      ok: false,
      reasonCode: 'MISSING_CALLSIGN',
      reason: `Missing required callsign (from="${fromCallsign}", to="${toCallsign}")`
    }
  }

  // 3. 归一化其余业务字段
  const commentRaw = raw.comment !== undefined ? raw.comment : raw.toComment
  const sourceRecordId =
    raw.sourceRecordId !== undefined && raw.sourceRecordId !== null
      ? String(raw.sourceRecordId).trim() || undefined
      : undefined

  return {
    ok: true,
    data: {
      timestamp,
      utcDate: formatUtcDate(timestamp),
      fromCallsign,
      toCallsign,
      fromGrid: normalizeUpperText(raw.fromGrid),
      toGrid: normalizeUpperText(raw.toGrid),
      freqHz: normalizeFreqHz(raw.freqHz),
      mode: normalizeUpperText(raw.mode),
      relayName: normalizeTrimText(raw.relayName),
      relayAdmin: normalizeUpperText(raw.relayAdmin),
      comment: normalizeTrimText(commentRaw),
      sourceRecordId,
      rawExt: raw.rawExt && typeof raw.rawExt === 'object' ? { ...raw.rawExt } : undefined
    }
  }
}
