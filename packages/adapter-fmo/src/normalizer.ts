import { convertLegacyFmoFreqToHz, type RawQsoInput } from '@fmologs/qso-core'

export interface FmoRawQsoRecord {
  logId?: number | string
  timestamp?: number
  freqHz?: number | string | null
  fromCallsign?: string
  fromGrid?: string
  toCallsign?: string
  toGrid?: string
  toComment?: string
  comment?: string
  mode?: string
  relayName?: string
  relayAdmin?: string
  [key: string]: unknown
}

export function normalizeFmoRecord(raw: FmoRawQsoRecord): RawQsoInput {
  return {
    timestamp: raw.timestamp,
    fromCallsign: raw.fromCallsign,
    toCallsign: raw.toCallsign,
    fromGrid: raw.fromGrid ?? '',
    toGrid: raw.toGrid ?? '',
    freqHz: convertLegacyFmoFreqToHz(raw.freqHz),
    mode: raw.mode ?? 'FMO',
    relayName: raw.relayName ?? '',
    relayAdmin: raw.relayAdmin ?? '',
    comment: raw.comment !== undefined ? raw.comment : (raw.toComment ?? ''),
    sourceRecordId: raw.logId !== undefined && raw.logId !== null ? String(raw.logId) : undefined
  }
}

/**
 * 标准 Hz 还原为 FMO 百赫兹（如 145450000 Hz -> 1454500）。
 */
export function toFmoRawFreq(freqHz: number | null): number {
  if (!freqHz || !Number.isFinite(freqHz) || freqHz <= 0) return 0
  return Math.round(freqHz / 100)
}

/**
 * 拆分 FMO /events 可能粘包的 JSON 文本帧（如 `{...}{...}`）。
 */
export function splitStickyJsonFrames(rawText: string): string[] {
  const trimmed = rawText.trim()
  if (!trimmed) return []

  const frames: string[] = []
  let depth = 0
  let inString = false
  let escaped = false
  let start = -1

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
      continue
    }

    if (ch === '{') {
      if (depth === 0) start = i
      depth++
    } else if (ch === '}' && depth > 0) {
      depth--
      if (depth === 0 && start !== -1) {
        frames.push(trimmed.slice(start, i + 1))
        start = -1
      }
    }
  }

  return frames
}

export interface FmoEndpoints {
  wsUrl: string
  eventsUrl: string
  audioUrl: string
  httpBaseUrl: string
  backupUrl: string
}

export function normalizeFmoHost(host: string): string {
  return host
    .trim()
    .replace(/^(https?|wss?):\/\//i, '')
    .replace(/\/(ws|events|audio)\/?$/i, '')
    .replace(/\/+$/, '')
}

export function buildFmoEndpoints(host: string, protocol = 'ws'): FmoEndpoints {
  const cleanHost = normalizeFmoHost(host)
  const wsProto =
    protocol.toLowerCase().startsWith('wss') || protocol.toLowerCase() === 'https' ? 'wss' : 'ws'
  const httpProto = wsProto === 'wss' ? 'https' : 'http'

  return {
    wsUrl: `${wsProto}://${cleanHost}/ws`,
    eventsUrl: `${wsProto}://${cleanHost}/events`,
    audioUrl: `${wsProto}://${cleanHost}/audio`,
    httpBaseUrl: `${httpProto}://${cleanHost}`,
    backupUrl: `${httpProto}://${cleanHost}/api/qso/backup`
  }
}
