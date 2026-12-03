import { CoreError } from '../../domain/qso/errors'
import { convertLegacyFmoFreqToHz } from '../../domain/qso/normalizer'
import { ingestQsoBatch } from '../../domain/qso/pipeline'
import type { MigrationState, RawQsoInput, SourceConfig } from '../../domain/qso/types'
import type { IQsoStorage } from '../interfaces'

export const META_MIGRATED_FROM_V1 = 'migratedFromV1'
export const META_MIGRATION_LOCK = 'migrationLock'
export const LEGACY_LOGS_DB_NAME = 'FmoLogsData'
export const LEGACY_STORAGE_DB_NAME = 'FmoLogsStorage'
export const LEGACY_STORAGE_STORE_NAME = 'dirHandles'

const DEFAULT_LOCK_TTL_MS = 30_000
const DEFAULT_CHUNK_SIZE = 500

export interface MigrationLease {
  ownerId: string
  expiresAt: number
}

export interface LegacyAddressItem {
  id: string
  numId?: number
  name: string
  host: string
  protocol: string
  userInfo?: {
    callsign?: string
    uid?: number | string | null
    wlanIP?: string
  }
}

export interface LegacyAddressStorage {
  addresses: LegacyAddressItem[]
  activeId: string | null
  selectedIds: string[]
  multiSelectMode: boolean
}

export interface LegacyDbReader {
  readLegacyLogs(): Promise<Array<{ storeCallsign: string; records: Record<string, unknown>[] }>>
  readLegacyAddresses(): Promise<LegacyAddressStorage | null>
}

export interface AutoMigrationResult {
  skipped: boolean
  reason?: 'already-migrated' | 'locked'
  migratedRecords: number
  quarantined: number
  migratedSources: number
  legacyViewScope?: {
    primarySourceId: string | null
    selectedSourceIds: string[]
    multiSelectMode: boolean
  }
}

export interface AutoMigratorOptions {
  ownerId?: string
  lockTtlMs?: number
  chunkSize?: number
  nowMs?: () => number
  reader?: LegacyDbReader
  onProgress?: (state: MigrationState) => void
}

function defaultOwnerId(): string {
  return `migrator_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

interface MinimalIdbRequest<T = any> {
  result: T
  error: unknown
  onerror: ((ev?: unknown) => void) | null
  onsuccess: ((ev?: unknown) => void) | null
  onupgradeneeded?: ((ev?: unknown) => void) | null
}

interface MinimalIdbObjectStore {
  getAll(): MinimalIdbRequest<any[]>
  get(key: string): MinimalIdbRequest<any>
}

interface MinimalIdbTransaction {
  objectStore(name: string): MinimalIdbObjectStore
}

interface MinimalIdbDatabase {
  objectStoreNames: { length: number; contains(name: string): boolean; [index: number]: string }
  transaction(storeName: string, mode: 'readonly' | 'readwrite'): MinimalIdbTransaction
  close(): void
}

interface MinimalIdbFactory {
  open(name: string): MinimalIdbRequest<MinimalIdbDatabase>
  deleteDatabase(name: string): MinimalIdbRequest
}

function getGlobalIndexedDb(): MinimalIdbFactory | undefined {
  return (globalThis as { indexedDB?: MinimalIdbFactory }).indexedDB
}

async function openExistingIdb(dbName: string): Promise<MinimalIdbDatabase | null> {
  const idb = getGlobalIndexedDb()
  if (!idb) return null

  return new Promise((resolve) => {
    let createdEmpty = false
    const req = idb.open(dbName)
    req.onupgradeneeded = () => {
      // 如果旧库原本不存在，避免创建空库残留
      createdEmpty = true
    }
    req.onerror = () => resolve(null)
    req.onsuccess = () => {
      const db = req.result
      if (createdEmpty && db.objectStoreNames.length === 0) {
        db.close()
        try {
          idb.deleteDatabase(dbName)
        } catch {
          /* ignore */
        }
        resolve(null)
        return
      }
      resolve(db)
    }
  })
}

async function readAllFromStore(db: MinimalIdbDatabase, storeName: string): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly')
    const store = tx.objectStore(storeName)
    const req = store.getAll()
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : [])
  })
}

async function readKeyFromStore(
  db: MinimalIdbDatabase,
  storeName: string,
  key: string
): Promise<any> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly')
    const store = tx.objectStore(storeName)
    const req = store.get(key)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

export function createIndexedDbLegacyReader(
  logsDbName = LEGACY_LOGS_DB_NAME,
  storageDbName = LEGACY_STORAGE_DB_NAME
): LegacyDbReader {
  return {
    async readLegacyLogs() {
      const db = await openExistingIdb(logsDbName)
      if (!db) return []
      try {
        const result: Array<{ storeCallsign: string; records: Record<string, unknown>[] }> = []
        const storeNames: string[] = []
        for (let i = 0; i < db.objectStoreNames.length; i++) {
          const name = db.objectStoreNames[i]
          if (typeof name === 'string') storeNames.push(name)
        }
        for (const name of storeNames) {
          if (!name.startsWith('logs_from_')) continue
          const storeCallsign = name.slice('logs_from_'.length).trim().toUpperCase()
          const rows = await readAllFromStore(db, name)
          result.push({ storeCallsign, records: rows })
        }
        return result
      } finally {
        db.close()
      }
    },

    async readLegacyAddresses() {
      const db = await openExistingIdb(storageDbName)
      if (!db) return null
      try {
        if (!db.objectStoreNames.contains(LEGACY_STORAGE_STORE_NAME)) {
          return null
        }
        const raw = await readKeyFromStore(db, LEGACY_STORAGE_STORE_NAME, 'fmoAddress')
        if (!raw) return null
        if (typeof raw === 'string') {
          const trimmed = raw.trim()
          // 兼容最早期纯字符串格式（如 'ws://192.168.1.10' 或 '192.168.1.10'）
          if (trimmed && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
            const protoMatch = /^(wss?|https?):\/\//i.exec(trimmed)
            const protocol =
              protoMatch?.[1]?.toLowerCase().startsWith('wss') ||
              protoMatch?.[1]?.toLowerCase() === 'https'
                ? 'wss'
                : 'ws'
            const host = trimmed.replace(/^(wss?|https?):\/\//i, '').replace(/\/+$/, '')
            if (!host) return null
            const id = 'legacy-default-fmo'
            return {
              addresses: [{ id, name: host, host, protocol }],
              activeId: id,
              selectedIds: [id],
              multiSelectMode: false
            }
          }
        }
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!parsed || !Array.isArray(parsed.addresses)) return null
        return {
          addresses: parsed.addresses,
          activeId: typeof parsed.activeId === 'string' ? parsed.activeId : null,
          selectedIds: Array.isArray(parsed.selectedIds)
            ? parsed.selectedIds.filter((x: unknown): x is string => typeof x === 'string')
            : parsed.activeId
              ? [parsed.activeId]
              : [],
          multiSelectMode: Boolean(parsed.multiSelectMode)
        }
      } catch {
        return null
      } finally {
        db.close()
      }
    }
  }
}

export async function acquireMigrationLease(
  storage: IQsoStorage,
  ownerId: string,
  ttlMs = DEFAULT_LOCK_TTL_MS,
  nowMs = Date.now()
): Promise<boolean> {
  if (typeof storage.acquireLease === 'function') {
    return storage.acquireLease(META_MIGRATION_LOCK, ownerId, ttlMs, nowMs)
  }
  const existing = await storage.getMeta<MigrationLease>(META_MIGRATION_LOCK)
  if (existing && existing.ownerId !== ownerId && existing.expiresAt > nowMs) {
    return false
  }
  await storage.setMeta<MigrationLease>(META_MIGRATION_LOCK, {
    ownerId,
    expiresAt: nowMs + ttlMs
  })
  const verified = await storage.getMeta<MigrationLease>(META_MIGRATION_LOCK)
  return Boolean(verified && verified.ownerId === ownerId)
}

export async function releaseMigrationLease(storage: IQsoStorage, ownerId: string): Promise<void> {
  const existing = await storage.getMeta<MigrationLease>(META_MIGRATION_LOCK)
  if (existing && existing.ownerId === ownerId) {
    await storage.deleteMeta(META_MIGRATION_LOCK)
  }
}

/**
 * 存量数据自动迁移器：
 * 1. 通过 FmoLogsV2.meta 租约锁防多标签页并发竞态（兼容 Chrome 51）；
 * 2. 每批 500 条分块幂等提交，脏数据写入 quarantine_logs 不中断；
 * 3. 旧库百赫兹 freqHz 带范围保护换算为标准 Hz；
 * 4. 全部完成后写 migratedFromV1 = true，保留旧库不删除。
 */
export async function runAutoMigration(
  storage: IQsoStorage,
  options: AutoMigratorOptions = {}
): Promise<AutoMigrationResult> {
  const nowFn = options.nowMs ?? (() => Date.now())
  const ownerId = options.ownerId ?? defaultOwnerId()
  const lockTtlMs = options.lockTtlMs ?? DEFAULT_LOCK_TTL_MS
  const chunkSize = Math.max(1, options.chunkSize ?? DEFAULT_CHUNK_SIZE)
  const reader = options.reader ?? createIndexedDbLegacyReader()

  const alreadyMigrated = await storage.getMeta<boolean>(META_MIGRATED_FROM_V1)
  if (alreadyMigrated === true) {
    options.onProgress?.({ status: 'done', processed: 0, total: 0, quarantined: 0 })
    return {
      skipped: true,
      reason: 'already-migrated',
      migratedRecords: 0,
      quarantined: 0,
      migratedSources: 0
    }
  }

  const acquired = await acquireMigrationLease(storage, ownerId, lockTtlMs, nowFn())
  if (!acquired) {
    return {
      skipped: true,
      reason: 'locked',
      migratedRecords: 0,
      quarantined: 0,
      migratedSources: 0
    }
  }

  try {
    // 双检避免在抢锁窗口内另一标签页已完成迁移
    if ((await storage.getMeta<boolean>(META_MIGRATED_FROM_V1)) === true) {
      options.onProgress?.({ status: 'done', processed: 0, total: 0, quarantined: 0 })
      return {
        skipped: true,
        reason: 'already-migrated',
        migratedRecords: 0,
        quarantined: 0,
        migratedSources: 0
      }
    }

    const legacyStores = await reader.readLegacyLogs()
    const total = legacyStores.reduce((sum, s) => sum + s.records.length, 0)
    let processed = 0
    let migratedRecords = 0
    let quarantined = 0

    options.onProgress?.({ status: 'running', processed: 0, total, quarantined: 0 })

    for (const store of legacyStores) {
      const normalizedInputs: RawQsoInput[] = store.records.map((rec) => ({
        timestamp: rec.timestamp,
        fromCallsign: rec.fromCallsign || store.storeCallsign,
        toCallsign: rec.toCallsign,
        fromGrid: rec.fromGrid,
        toGrid: rec.toGrid,
        freqHz: convertLegacyFmoFreqToHz(rec.freqHz),
        mode: rec.mode || 'FMO',
        relayName: rec.relayName,
        relayAdmin: rec.relayAdmin,
        comment: rec.comment !== undefined ? rec.comment : rec.toComment,
        sourceRecordId:
          rec.logId !== undefined && rec.logId !== null ? String(rec.logId) : undefined
      }))

      for (let i = 0; i < normalizedInputs.length; i += chunkSize) {
        // 续约租约锁，若已被其他标签页抢占则立即中止
        const renewed = await acquireMigrationLease(storage, ownerId, lockTtlMs, nowFn())
        if (!renewed) {
          throw new CoreError('ERR_MIGRATION_LOCKED', { ownerId })
        }
        const chunk = normalizedInputs.slice(i, i + chunkSize)
        const nowMs = nowFn()
        const res = await ingestQsoBatch(storage, chunk, {
          sourceType: 'legacy',
          dedupPolicy: 'daily-per-device',
          nowMs,
          nowSeconds: Math.floor(nowMs / 1000)
        })
        migratedRecords += res.inserted + res.updated + res.upgraded
        quarantined += res.quarantined
        processed += chunk.length
        options.onProgress?.({ status: 'running', processed, total, quarantined })
      }
    }

    // 迁移旧 FMO 地址配置到 sources 表
    let migratedSources = 0
    let legacyViewScope: AutoMigrationResult['legacyViewScope']
    const legacyAddresses = await reader.readLegacyAddresses()
    if (legacyAddresses) {
      const nowMs = nowFn()
      for (const addr of legacyAddresses.addresses) {
        if (!addr || !addr.id) continue
        const existing = await storage.getSource(addr.id)
        if (!existing) {
          const uidVal =
            addr.userInfo?.uid !== undefined && addr.userInfo?.uid !== null
              ? String(addr.userInfo.uid).trim() || undefined
              : undefined
          const sourceConfig: SourceConfig = {
            id: addr.id,
            type: 'fmo',
            name: addr.name || addr.host || addr.id,
            enabled: true,
            uid: uidVal,
            config: {
              host: addr.host || '',
              protocol: addr.protocol || 'ws',
              numId: addr.numId,
              userInfo: addr.userInfo ?? null
            },
            createdAt: nowMs,
            updatedAt: nowMs
          }
          await storage.putSource(sourceConfig)
          migratedSources++
        }
      }
      legacyViewScope = {
        primarySourceId: legacyAddresses.activeId,
        selectedSourceIds: legacyAddresses.selectedIds,
        multiSelectMode: legacyAddresses.multiSelectMode
      }
    }

    await storage.setMeta(META_MIGRATED_FROM_V1, true)
    options.onProgress?.({ status: 'done', processed, total, quarantined })

    return {
      skipped: false,
      migratedRecords,
      quarantined,
      migratedSources,
      legacyViewScope
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    options.onProgress?.({
      status: 'error',
      processed: 0,
      total: 0,
      quarantined: 0,
      error: message
    })
    throw err
  } finally {
    try {
      await releaseMigrationLease(storage, ownerId)
    } catch {
      /* ignore lease release errors */
    }
  }
}
