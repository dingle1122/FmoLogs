import type {
  IQsoExporter,
  IQsoImporter,
  ParsedImportChunk,
  RawQsoInput,
  StandardQsoRecord
} from '@fmologs/qso-core'
import { normalizeFmoRecord, toFmoRawFreq, type FmoRawQsoRecord } from '../normalizer'
import { createStoreZip, extractZipEntries, isZipBuffer, type ZipEntry } from './zipCodec'

export const FMO_EXPORT_SHARD_SIZE = 500

export interface SqlJsDatabaseLike {
  run(sql: string, params?: any[]): void
  exec(sql: string): Array<{ columns: string[]; values: any[][] }>
  export(): Uint8Array
  close(): void
}

export interface SqlJsLike {
  Database: new (data?: Uint8Array) => SqlJsDatabaseLike
}

export type SqlJsLoader = () => Promise<SqlJsLike>

const CREATE_FMO_QSO_TABLE_SQL =
  'CREATE TABLE qso_logs (logId INTEGER PRIMARY KEY,timestamp INTEGER,freqHz INTEGER,fromCallsign TEXT,fromGrid TEXT,toCallsign TEXT,toGrid TEXT,toComment TEXT,mode TEXT,relayName TEXT,relayAdmin TEXT)'

const FORBIDDEN_COLUMN_NAMES = new Set(['__proto__', 'constructor', 'prototype'])

export function encodeFmoSqliteDb(sql: SqlJsLike, records: StandardQsoRecord[]): Uint8Array {
  const db = new sql.Database()
  try {
    db.run(CREATE_FMO_QSO_TABLE_SQL)
    const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp)
    db.run('BEGIN TRANSACTION')
    try {
      for (let i = 0; i < sorted.length; i++) {
        const rec = sorted[i]!
        db.run(
          `INSERT INTO qso_logs (logId, timestamp, freqHz, fromCallsign, fromGrid, toCallsign, toGrid, toComment, mode, relayName, relayAdmin)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            i + 1,
            rec.timestamp,
            toFmoRawFreq(rec.freqHz),
            rec.fromCallsign,
            rec.fromGrid,
            rec.toCallsign,
            rec.toGrid,
            rec.comment,
            rec.mode || 'FMO',
            rec.relayName,
            rec.relayAdmin
          ]
        )
      }
      db.run('COMMIT')
    } catch (err) {
      try {
        db.run('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw err
    }
    return db.export()
  } finally {
    db.close()
  }
}

export function decodeFmoSqliteDb(sql: SqlJsLike, dbBytes: Uint8Array): RawQsoInput[] {
  const db = new sql.Database(dbBytes)
  try {
    const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='qso_logs'")
    if (tables.length === 0) return []

    const query = db.exec('SELECT * FROM qso_logs')
    if (query.length === 0) return []

    const { columns, values } = query[0]!
    const out: RawQsoInput[] = []
    for (const row of values) {
      const obj = Object.create(null) as FmoRawQsoRecord
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i]!
        if (FORBIDDEN_COLUMN_NAMES.has(col)) continue
        obj[col] = row[i]
      }
      out.push(normalizeFmoRecord(obj))
    }
    return out
  } finally {
    db.close()
  }
}

function toUint8Array(input: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  return new TextEncoder().encode(input)
}

export function createFmoBackupImporter(loadSqlJs: SqlJsLoader): IQsoImporter {
  return {
    id: 'fmo-backup',
    label: 'FMO Backup (.db / .zip)',
    labelKey: 'logs.import.fmoBackup',
    extensions: ['.db', '.sqlite', '.zip'],

    async parse(
      input: Uint8Array | ArrayBuffer | string,
      options?: Record<string, unknown>
    ): Promise<ParsedImportChunk[]> {
      const bytes = toUint8Array(input)
      const sql = await loadSqlJs()
      let records: RawQsoInput[] = []

      if (isZipBuffer(bytes)) {
        const entries = await extractZipEntries(bytes)
        for (const entry of entries) {
          const normalizedName = entry.name.replace(/\\/g, '/')
          const baseName = normalizedName.split('/').pop() || ''
          if (normalizedName.startsWith('__MACOSX/') || baseName.startsWith('._')) continue
          const lower = baseName.toLowerCase()
          if (!lower.endsWith('.db') && !lower.endsWith('.sqlite')) continue
          records.push(...decodeFmoSqliteDb(sql, entry.data))
        }
      } else {
        records.push(...decodeFmoSqliteDb(sql, bytes))
      }

      const expectedFrom =
        typeof options?.fromCallsign === 'string' ? options.fromCallsign.trim().toUpperCase() : ''
      if (expectedFrom) {
        records = records.filter(
          (rec) =>
            String(rec.fromCallsign || '')
              .trim()
              .toUpperCase() === expectedFrom
        )
      }

      if (records.length === 0) return []
      return [
        {
          dedupPolicy: 'daily-per-device',
          sourceType: 'fmo',
          records
        }
      ]
    }
  }
}

export function createFmoDbExporter(loadSqlJs: SqlJsLoader): IQsoExporter {
  return {
    id: 'fmo-db',
    label: 'FMO SQLite (.db)',
    labelKey: 'logs.export.fmoDb',
    extension: '.db',
    mimeType: 'application/octet-stream',

    async export(records: StandardQsoRecord[]): Promise<Uint8Array> {
      const sql = await loadSqlJs()
      return encodeFmoSqliteDb(sql, records)
    }
  }
}

export function createFmoZipExporter(loadSqlJs: SqlJsLoader): IQsoExporter {
  return {
    id: 'fmo-zip',
    label: 'FMO Sharded Backup (.zip)',
    labelKey: 'logs.export.fmoZip',
    extension: '.zip',
    mimeType: 'application/zip',

    async export(
      records: StandardQsoRecord[],
      options?: Record<string, unknown>
    ): Promise<Uint8Array> {
      const sql = await loadSqlJs()
      const parsedShardSize =
        typeof options?.shardSize === 'number' && Number.isFinite(options.shardSize)
          ? Math.trunc(options.shardSize)
          : FMO_EXPORT_SHARD_SIZE
      const shardSize = parsedShardSize >= 1 ? parsedShardSize : FMO_EXPORT_SHARD_SIZE
      const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp)

      const entries: ZipEntry[] = []
      if (sorted.length === 0) {
        entries.push({
          name: 'qso_logs_001.db',
          data: encodeFmoSqliteDb(sql, [])
        })
      } else {
        for (let i = 0; i < sorted.length; i += shardSize) {
          const shardIndex = Math.floor(i / shardSize) + 1
          const shardRecords = sorted.slice(i, i + shardSize)
          entries.push({
            name: `qso_logs_${String(shardIndex).padStart(3, '0')}.db`,
            data: encodeFmoSqliteDb(sql, shardRecords)
          })
        }
      }

      return createStoreZip(entries)
    }
  }
}
