import Dexie, { type Table } from 'dexie'
import type {
  QuarantineRecord,
  SourceConfig,
  StandardQsoRecord,
  SyncCursor
} from '../../domain/qso/types'

export interface MetaEntry {
  key: string
  value: unknown
}

export const FMOLOGS_V2_DB_NAME = 'FmoLogsV2'

export class FmoLogsV2Db extends Dexie {
  qso_logs!: Table<StandardQsoRecord, string>
  sources!: Table<SourceConfig, string>
  sync_cursors!: Table<SyncCursor, string>
  quarantine_logs!: Table<QuarantineRecord, number>
  meta!: Table<MetaEntry, string>

  constructor(name: string = FMOLOGS_V2_DB_NAME) {
    super(name)
    this.version(1).stores({
      qso_logs:
        'id, &dedupKey, matchKey, [fromCallsign+timestamp], [fromCallsign+utcDate], [fromCallsign+toCallsign], [sourceType+sourceUid], timestamp, utcDate',
      sources: 'id, type, uid, enabled',
      sync_cursors: 'sourceId, updatedAt',
      quarantine_logs: '++id, sourceType, createdAt',
      meta: 'key'
    })
    this.version(2).stores({
      qso_logs:
        'id, &dedupKey, matchKey, fromCallsign, toCallsign, [fromCallsign+timestamp], [fromCallsign+utcDate], [fromCallsign+toCallsign], [sourceType+sourceUid], timestamp, utcDate',
      sources: 'id, type, uid, enabled',
      sync_cursors: 'sourceId, updatedAt',
      quarantine_logs: '++id, sourceType, createdAt',
      meta: 'key'
    })
  }
}
