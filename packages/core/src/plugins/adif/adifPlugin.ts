import type { RawQsoInput, StandardQsoRecord } from '../../domain/qso/types'
import type {
  IQsoExporter,
  IQsoImporter,
  IQsoPlugin,
  ParsedImportChunk,
  PluginRegisterApi
} from '../types'
import { AdifFormatter, AdifParser } from './adifCodec'

export function parseAdifDateTime(qsoDate?: string, timeOn?: string): number {
  if (!qsoDate || !timeOn) return 0
  const cleanDate = qsoDate.trim()
  const cleanTime = timeOn.trim()
  if (!/^\d{8}$/.test(cleanDate) || !/^\d{4}(\d{2})?$/.test(cleanTime)) return 0

  const year = parseInt(cleanDate.substring(0, 4), 10)
  const month = parseInt(cleanDate.substring(4, 6), 10)
  const day = parseInt(cleanDate.substring(6, 8), 10)
  const hour = parseInt(cleanTime.substring(0, 2), 10)
  const minute = parseInt(cleanTime.substring(2, 4), 10)
  const second = cleanTime.length === 6 ? parseInt(cleanTime.substring(4, 6), 10) : 0

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return 0
  }

  const ms = Date.UTC(year, month - 1, day, hour, minute, second)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return 0
  }
  return Math.floor(ms / 1000)
}

export function getBandFromFreqHz(freqHz: number | null): string {
  if (!freqHz || freqHz <= 0) return ''
  const mhz = freqHz / 1_000_000
  if (mhz >= 1.8 && mhz <= 2.0) return '160m'
  if (mhz >= 3.5 && mhz <= 4.0) return '80m'
  if (mhz >= 5.0 && mhz <= 5.5) return '60m'
  if (mhz >= 7.0 && mhz <= 7.3) return '40m'
  if (mhz >= 10.1 && mhz <= 10.15) return '30m'
  if (mhz >= 14.0 && mhz <= 14.35) return '20m'
  if (mhz >= 18.068 && mhz <= 18.168) return '17m'
  if (mhz >= 21.0 && mhz <= 21.45) return '15m'
  if (mhz >= 24.89 && mhz <= 24.99) return '12m'
  if (mhz >= 28.0 && mhz <= 29.7) return '10m'
  if (mhz >= 50.0 && mhz <= 54.0) return '6m'
  if (mhz >= 144.0 && mhz <= 148.0) return '2m'
  if (mhz >= 219.0 && mhz <= 225.0) return '1.25m'
  if (mhz >= 420.0 && mhz <= 450.0) return '70cm'
  if (mhz >= 1240.0 && mhz <= 1300.0) return '23cm'
  return ''
}

function parseAdifFreqToHz(rawFreq?: string): number | null {
  if (!rawFreq) return null
  const mhz = parseFloat(rawFreq.trim())
  if (!Number.isFinite(mhz) || mhz <= 0) return null
  return Math.round(mhz * 1_000_000)
}

export const adifImporter: IQsoImporter = {
  id: 'adif',
  label: 'ADIF (.adi / .adif)',
  labelKey: 'logs.import.adif',
  extensions: ['.adi', '.adif'],

  async parse(input: Uint8Array | ArrayBuffer | string): Promise<ParsedImportChunk[]> {
    const parsed = AdifParser.parseAdi(input)
    const rawList = parsed.records ?? []

    const fmoDailyRecords: RawQsoInput[] = []
    const generalExactRecords: RawQsoInput[] = []

    for (const r of rawList) {
      const hasFmoMode = Boolean(r.app_fmo_mode && r.app_fmo_mode.trim() !== '')
      const rawComment =
        r.app_fmo_comment_utf8 ||
        (hasFmoMode && r.comment?.trim() === 'via FMO network' ? '' : r.comment) ||
        ''
      const item: RawQsoInput = {
        timestamp: parseAdifDateTime(r.qso_date, r.time_on),
        freqHz: parseAdifFreqToHz(r.freq),
        fromCallsign: r.station_callsign || r.operator || '',
        fromGrid: r.my_gridsquare || '',
        toCallsign: r.call || '',
        toGrid: r.gridsquare || '',
        comment: rawComment,
        mode: r.app_fmo_mode || r.mode || '',
        relayName: r.app_fmo_relayname || '',
        relayAdmin: r.app_fmo_relayadmin || '',
        sourceRecordId: r.app_fmo_logid || undefined
      }

      if (hasFmoMode) {
        fmoDailyRecords.push(item)
      } else {
        generalExactRecords.push(item)
      }
    }

    const chunks: ParsedImportChunk[] = []
    if (fmoDailyRecords.length > 0) {
      chunks.push({
        dedupPolicy: 'daily-per-device',
        sourceType: 'adif',
        records: fmoDailyRecords
      })
    }
    if (generalExactRecords.length > 0) {
      chunks.push({
        dedupPolicy: 'exact-event',
        sourceType: 'adif',
        records: generalExactRecords
      })
    }
    return chunks
  }
}

export const adifExporter: IQsoExporter = {
  id: 'adif',
  label: 'ADIF (.adi)',
  labelKey: 'logs.export.adif',
  extension: '.adi',
  mimeType: 'text/plain;charset=utf-8',

  async export(records: StandardQsoRecord[], options?: Record<string, unknown>): Promise<string> {
    const appVersion = typeof options?.appVersion === 'string' ? options.appVersion : '2.0.0'
    const now = options?.now instanceof Date ? options.now : new Date()
    const createdTimestamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')} ${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(2, '0')}${String(now.getUTCSeconds()).padStart(2, '0')}`

    const sortedRecords = [...records].sort((a, b) => a.timestamp - b.timestamp)

    const formattedRecords: Record<string, string>[] = sortedRecords.map((record, index) => {
      const date = new Date(record.timestamp * 1000)
      const qsoDate = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`
      const timeOn = `${String(date.getUTCHours()).padStart(2, '0')}${String(date.getUTCMinutes()).padStart(2, '0')}${String(date.getUTCSeconds()).padStart(2, '0')}`

      const rec: Record<string, string> = {
        call: record.toCallsign || '',
        station_callsign: record.fromCallsign || '',
        qso_date: qsoDate,
        time_on: timeOn,
        freq: record.freqHz ? (record.freqHz / 1_000_000).toFixed(4) : '',
        band: getBandFromFreqHz(record.freqHz),
        mode: record.mode === 'FMO' || !record.mode ? 'FM' : record.mode,
        rst_sent: '59',
        rst_rcvd: '59'
      }

      if (
        record.sourceType === 'fmo' ||
        record.sourceTypes.includes('fmo') ||
        record.mode === 'FMO'
      ) {
        rec.comment = 'via FMO network'
        rec.app_fmo_mode = record.mode || 'FMO'
        rec.app_fmo_logid = record.sourceRecordId || String(index + 1)
      } else if (record.comment) {
        rec.comment = record.comment
      }

      if (record.fromGrid) {
        rec.my_gridsquare = record.fromGrid
      }
      if (record.toGrid) {
        rec.gridsquare = record.toGrid
      }
      if (record.comment) {
        rec.app_fmo_comment_utf8 = record.comment
      }
      if (record.relayName) {
        rec.app_fmo_relayname = record.relayName
      }
      if (record.relayAdmin) {
        rec.app_fmo_relayadmin = record.relayAdmin
      }

      return rec
    })

    return AdifFormatter.formatAdi({
      header: {
        text: '',
        adif_ver: '3.1.6',
        programid: 'FmoLogs',
        programversion: appVersion,
        created_timestamp: createdTimestamp
      },
      records: formattedRecords
    })
  }
}

export function createAdifPlugin(): IQsoPlugin {
  return {
    name: '@fmologs/plugin-adif',
    register(api: PluginRegisterApi) {
      api.registerImporter(adifImporter)
      api.registerExporter(adifExporter)
    }
  }
}
