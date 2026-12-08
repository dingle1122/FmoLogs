import {
  DEFAULT_FUTURE_TOLERANCE_SECONDS,
  MAX_UNIX_TIMESTAMP_32,
  convertLegacyFmoFreqToHz,
  formatUtcDate,
  normalizeCallsign as coreNormalizeCallsign,
  type QsoRecordWithDailyIndex,
  type StandardQsoRecord
} from '@fmologs/qso-core'
import { getBridge } from './engineInstance'
import { readBlobAsArrayBuffer, readBlobAsText } from '@/utils/blobReader'
// @ts-ignore - legacy JS
import { sanitizeFilename } from '@/utils/urlUtils'

export interface QsoViewRow {
  id: string
  logId?: number
  timestamp: number
  utcDate: string
  dailyIndex?: number
  freqHz: number
  fromCallsign: string
  fromGrid: string
  toCallsign: string
  toGrid: string
  toComment: string
  comment: string
  mode: string
  relayName: string
  relayAdmin: string
}

export type DeviceSourceType = 'fmo' | 'passport'

export interface FmoAddressEntry {
  id: string
  numId?: number
  sourceType?: DeviceSourceType
  name: string
  host: string
  protocol: string
  userInfo?: Record<string, any>
}

export interface FmoAddressStorage {
  addresses: FmoAddressEntry[]
  list: FmoAddressEntry[]
  activeId: string
  selectedIds: string[]
  multiSelectMode: boolean
}

function normCallsign(callsign: unknown): string {
  return typeof callsign === 'string' ? coreNormalizeCallsign(callsign) : ''
}

function toCallsignList(fromCallsign?: string | string[] | null): string[] | undefined {
  if (!fromCallsign) return undefined
  if (Array.isArray(fromCallsign)) {
    const list = fromCallsign.map(normCallsign).filter(Boolean)
    return list.length > 0 ? list : undefined
  }
  const single = normCallsign(fromCallsign)
  return single ? [single] : undefined
}

function toViewRow(rec: StandardQsoRecord | QsoRecordWithDailyIndex): QsoViewRow {
  return {
    id: rec.id,
    logId: rec.sourceRecordId ? Number(rec.sourceRecordId) || undefined : undefined,
    timestamp: rec.timestamp,
    utcDate: rec.utcDate,
    dailyIndex: 'dailyIndex' in rec ? rec.dailyIndex : undefined,
    freqHz: rec.freqHz ?? 0,
    fromCallsign: rec.fromCallsign,
    fromGrid: rec.fromGrid || '',
    toCallsign: rec.toCallsign,
    toGrid: rec.toGrid || '',
    toComment: rec.comment || '',
    comment: rec.comment || '',
    mode: rec.mode || '',
    relayName: rec.relayName || '',
    relayAdmin: rec.relayAdmin || ''
  }
}

async function ensureBridge() {
  const bridge = getBridge()
  await bridge.init()
  return bridge
}

async function resolveSourceUid(
  bridge: ReturnType<typeof getBridge>,
  sourceAddressId?: string,
  explicitUid?: string
): Promise<string | undefined> {
  if (explicitUid && explicitUid.trim()) return explicitUid.trim()
  if (!sourceAddressId) return undefined
  const src =
    bridge.sources.value.find((s) => s.id === sourceAddressId) ??
    (await bridge.engine.storage.getSource(sourceAddressId))
  if (src?.uid) return String(src.uid)
  const userUid = (src?.config?.userInfo as { uid?: string | number | null } | undefined)?.uid
  if (userUid !== undefined && userUid !== null && String(userUid).trim()) {
    return String(userUid).trim()
  }
  return undefined
}

// ==================== FMO 数据源配置（FmoLogsV2.sources + ViewScope） ====================

export async function saveFmoSourceList(storage: Partial<FmoAddressStorage>): Promise<void> {
  const bridge = await ensureBridge()
  const list = Array.isArray(storage?.addresses)
    ? storage.addresses
    : Array.isArray(storage?.list)
      ? storage.list
      : []
  const existing = await bridge.engine.listSources()
  const incomingIds = new Set(list.map((a) => a.id))

  for (const old of existing) {
    if ((old.type === 'fmo' || old.type === 'passport') && !incomingIds.has(old.id)) {
      await bridge.engine.removeSource(old.id)
    }
  }

  const now = Date.now()
  for (const item of list) {
    const prev = existing.find((s) => s.id === item.id)
    const sourceType: DeviceSourceType = item.sourceType === 'passport' ? 'passport' : 'fmo'
    const defaultProto = sourceType === 'passport' ? 'http' : 'ws'
    const plainUserInfo = item.userInfo
      ? {
          callsign: String(item.userInfo.callsign || ''),
          uid: item.userInfo.uid ?? null,
          wlanIP: String(item.userInfo.wlanIP || ''),
          ...(item.userInfo.grid ? { grid: String(item.userInfo.grid) } : {})
        }
      : undefined
    const uidFromItem =
      plainUserInfo?.uid != null
        ? String(plainUserInfo.uid)
        : sourceType === 'passport' && plainUserInfo?.callsign
          ? plainUserInfo.callsign
          : prev?.uid
    await bridge.engine.upsertSource({
      id: item.id,
      type: sourceType,
      name: item.name || item.host || (sourceType === 'passport' ? 'Passport' : 'FMO'),
      enabled: true,
      uid: uidFromItem,
      config: {
        host: item.host || '',
        protocol: item.protocol || defaultProto,
        numId: item.numId,
        userInfo: plainUserInfo,
        callsign: plainUserInfo?.callsign || prev?.config?.callsign
      },
      createdAt: prev?.createdAt ?? now,
      updatedAt: now
    })
  }

  await bridge.appData.preferences.setViewScope({
    primarySourceId: storage?.activeId || null,
    selectedSourceIds: Array.isArray(storage?.selectedIds) ? [...storage.selectedIds] : [],
    multiSelectMode: Boolean(storage?.multiSelectMode)
  })
  const updatedSources = await bridge.engine.listSources()
  await bridge.viewScope.hydrate(updatedSources)
  await bridge.refreshSources()
}

export async function loadFmoSourceList(): Promise<FmoAddressStorage> {
  const bridge = await ensureBridge()
  const sources = await bridge.engine.listSources()
  const scope = await bridge.appData.preferences.getViewScope()

  const list: FmoAddressEntry[] = sources
    .filter((s) => s.type === 'fmo' || s.type === 'passport')
    .map((s, idx) => {
      const sourceType: DeviceSourceType = s.type === 'passport' ? 'passport' : 'fmo'
      return {
        id: s.id,
        numId: typeof s.config?.numId === 'number' ? s.config.numId : idx + 1,
        sourceType,
        name: s.name,
        host: String(s.config?.host || ''),
        protocol: String(s.config?.protocol || (sourceType === 'passport' ? 'http' : 'ws')),
        userInfo: (s.config?.userInfo as Record<string, any>) || undefined
      }
    })

  const activeId =
    scope.primarySourceId && list.some((a) => a.id === scope.primarySourceId)
      ? scope.primarySourceId
      : list[0]?.id || ''

  return {
    addresses: list,
    list,
    activeId,
    selectedIds: scope.selectedSourceIds.filter((id) => list.some((a) => a.id === id)),
    multiSelectMode: scope.multiSelectMode
  }
}

// ==================== 文件导入（QsoEngine Importers） ====================

export async function readBinaryDbFiles(
  files: Iterable<File>
): Promise<Array<{ name: string; data: Uint8Array }>> {
  const result: Array<{ name: string; data: Uint8Array }> = []
  for (const file of files) {
    const name = file.name.toLowerCase()
    if (name.endsWith('.db') || name.endsWith('.sqlite') || name.endsWith('.zip')) {
      const buf = await readBlobAsArrayBuffer(file)
      result.push({ name: file.name, data: new Uint8Array(buf) })
    }
  }
  return result
}

export async function importFmoBackupFiles(
  dbFiles: Array<File | { name: string; data: Uint8Array }>,
  onProgress?: ((p: { current: number; total: number }) => void) | null
): Promise<{ totalRecords: number; callsigns: string[] }> {
  const bridge = await ensureBridge()
  let totalRecords = 0
  const callsignSet = new Set<string>()
  const total = dbFiles.length

  for (let i = 0; i < total; i++) {
    const file = dbFiles[i]
    if (onProgress) onProgress({ current: i + 1, total })
    const bytes =
      'data' in file && file.data instanceof Uint8Array
        ? file.data
        : new Uint8Array(await readBlobAsArrayBuffer(file as File))
    const res = await bridge.engine.importData('fmo-backup', bytes, {
      importerOptions: { fileName: file.name }
    })
    totalRecords += res.inserted + res.updated + res.upgraded
    for (const cs of res.affectedCallsigns) callsignSet.add(cs)
  }

  return { totalRecords, callsigns: Array.from(callsignSet) }
}

export async function importFmoBackupPayload(
  backupFile: Uint8Array | File | { name?: string; data: Uint8Array },
  onProgress?: ((p: { callsign?: string; current: number; total: number }) => void) | null,
  options?: Record<string, unknown>
): Promise<{ totalRecords: number; callsigns: string[] }> {
  const bridge = await ensureBridge()
  const bytes =
    backupFile instanceof Uint8Array
      ? backupFile
      : 'data' in backupFile && backupFile.data instanceof Uint8Array
        ? backupFile.data
        : new Uint8Array(await readBlobAsArrayBuffer(backupFile as File))
  const fileName = backupFile instanceof Uint8Array ? 'backup.zip' : backupFile.name || 'backup.zip'
  if (onProgress) onProgress({ callsign: fileName, current: 1, total: 1 })
  const sourceAddressId =
    typeof options?.sourceAddressId === 'string' && options.sourceAddressId
      ? options.sourceAddressId
      : undefined
  const sourceUid = await resolveSourceUid(
    bridge,
    sourceAddressId,
    typeof options?.sourceUid === 'string' ? options.sourceUid : undefined
  )
  const res = await bridge.engine.importData('fmo-backup', bytes, {
    sourceAddressId,
    sourceUid,
    importerOptions: {
      fileName,
      ...(options || {})
    }
  })
  return {
    totalRecords: res.inserted + res.updated + res.upgraded,
    callsigns: res.affectedCallsigns
  }
}

export async function importAdifFiles(
  adifFiles: Array<File | string>,
  onProgress?: ((p: { current: number; total: number }) => void) | null
): Promise<{ totalRecords: number; callsigns: string[] }> {
  const bridge = await ensureBridge()
  let totalRecords = 0
  const callsignSet = new Set<string>()
  const total = adifFiles.length

  for (let i = 0; i < total; i++) {
    const file = adifFiles[i]
    if (onProgress) onProgress({ current: i + 1, total })
    const text = typeof file === 'string' ? file : await readBlobAsText(file)
    const res = await bridge.engine.importData('adif', text, {
      importerOptions: { fileName: typeof file === 'string' ? 'import.adi' : file.name }
    })
    totalRecords += res.inserted + res.updated + res.upgraded
    for (const cs of res.affectedCallsigns) callsignSet.add(cs)
  }

  return { totalRecords, callsigns: Array.from(callsignSet) }
}

// ==================== 查询与统计（QsoEngine + Dexie v3） ====================

async function fetchScopeRows(fromCallsign?: string | string[] | null): Promise<QsoViewRow[]> {
  const bridge = await ensureBridge()
  const items = await bridge.engine.storage.queryAllForExport({
    fromCallsigns: toCallsignList(fromCallsign)
  })
  return items.map(toViewRow)
}

export async function queryAvailableFromCallsigns(): Promise<string[]> {
  const bridge = await ensureBridge()
  return bridge.engine.storage.getDistinctFromCallsigns()
}

export async function queryTop20Stats(fromCallsign?: string | string[] | null) {
  if (!fromCallsign) return { toCallsign: [], toGrid: [], relayName: [] }
  const allRecords = await fetchScopeRows(fromCallsign)

  const toCallsignMap = new Map<string, number>()
  const toGridMap = new Map<string, number>()
  const relayMap = new Map<string, { relayName: string; relayAdmin: string; count: number }>()

  for (const record of allRecords) {
    const cs = record.toCallsign || ''
    toCallsignMap.set(cs, (toCallsignMap.get(cs) || 0) + 1)

    const grid = record.toGrid || ''
    toGridMap.set(grid, (toGridMap.get(grid) || 0) + 1)

    const relayKey = `${record.relayName || ''}|${record.relayAdmin || ''}`
    if (!relayMap.has(relayKey)) {
      relayMap.set(relayKey, {
        relayName: record.relayName,
        relayAdmin: record.relayAdmin,
        count: 0
      })
    }
    relayMap.get(relayKey)!.count++
  }

  return {
    toCallsign: Array.from(toCallsignMap.entries())
      .map(([toCallsign, count]) => ({ toCallsign, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    toGrid: Array.from(toGridMap.entries())
      .map(([toGrid, count]) => ({ toGrid, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    relayName: Array.from(relayMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
  }
}

export async function queryOldFriends(searchKeyword = '', fromCallsign?: string | string[] | null) {
  if (!fromCallsign) return []
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  const q = (searchKeyword || '').trim().toLowerCase()

  return stats.oldFriends
    .filter((f) => !q || f.callsign.toLowerCase().includes(q))
    .map((f) => ({
      toCallsign: f.callsign,
      toGrid: f.lastGrid || '',
      count: f.count,
      firstTime: f.firstTimestamp,
      latestTime: f.lastTimestamp
    }))
}

export async function queryContactCounts(
  fromCallsign?: string | string[] | null
): Promise<Map<string, number>> {
  const countsMap = new Map<string, number>()
  if (!fromCallsign) return countsMap
  const bridge = await ensureBridge()
  const items = await bridge.engine.storage.queryAllForExport({
    fromCallsigns: toCallsignList(fromCallsign)
  })
  for (const r of items) {
    if (!r.toCallsign) continue
    countsMap.set(r.toCallsign, (countsMap.get(r.toCallsign) || 0) + 1)
  }
  return countsMap
}

export async function queryCallsignHistory(
  callsign: string,
  fromCallsign?: string | string[] | null
) {
  const columns = ['timestamp', 'toCallsign', 'toGrid', 'freqHz', 'toComment', 'mode', 'relayName']
  if (!fromCallsign || !callsign) {
    return { data: [] as QsoViewRow[], total: 0, columns }
  }
  const bridge = await ensureBridge()
  const list = await bridge.engine.listByCallsign(normCallsign(callsign), {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const rows = list.map(toViewRow).sort((a, b) => b.timestamp - a.timestamp)
  return { data: rows, total: rows.length, columns }
}

export async function queryQsoRecordsPage(
  page = 1,
  pageSize = 20,
  searchKeyword = '',
  fromCallsign?: string | string[] | null,
  filterDate?: string | { start?: string; end?: string } | null
) {
  const columns = [
    'dailyIndex',
    'timestamp',
    'toCallsign',
    'freqHz',
    'toComment',
    'mode',
    'relayName'
  ]
  if (!fromCallsign) {
    return { data: [] as QsoViewRow[], total: 0, page, pageSize, totalPages: 0, columns }
  }

  let startUtcDate: string | undefined
  let endUtcDate: string | undefined
  if (typeof filterDate === 'string' && filterDate.trim()) {
    startUtcDate = filterDate.trim()
    endUtcDate = filterDate.trim()
  } else if (filterDate && typeof filterDate === 'object') {
    startUtcDate = filterDate.start || undefined
    endUtcDate = filterDate.end || undefined
  }

  const bridge = await ensureBridge()
  const res = await bridge.engine.queryPage({
    fromCallsigns: toCallsignList(fromCallsign),
    keyword: searchKeyword ? searchKeyword.trim() : undefined,
    startUtcDate,
    endUtcDate,
    page,
    pageSize
  })

  return {
    data: res.items.map(toViewRow),
    total: res.total,
    page: res.page,
    pageSize: res.pageSize,
    totalPages: res.totalPages,
    columns
  }
}

export async function queryQsoSummaryCounts(fromCallsign?: string | string[] | null) {
  if (!fromCallsign) return { totalCount: 0, todayCount: 0, uniqueCallsigns: 0 }
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  return {
    totalCount: stats.totalCount,
    todayCount: stats.todayCount,
    uniqueCallsigns: stats.uniqueCallsigns
  }
}

export async function queryMonthlyCalendarStats(
  fromCallsign: string | string[] | null | undefined,
  year: number,
  month: number,
  visibleRange?: { startDate: string; endDate: string }
) {
  if (!fromCallsign)
    return { dailyStats: {} as Record<string, number>, monthTotal: 0, yearTotal: 0 }
  const bridge = await ensureBridge()
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31`
  const startUtcDate =
    visibleRange?.startDate && visibleRange.startDate < yearStart
      ? visibleRange.startDate
      : yearStart
  const endUtcDate =
    visibleRange?.endDate && visibleRange.endDate > yearEnd ? visibleRange.endDate : yearEnd

  const items = await bridge.engine.storage.queryAllForExport({
    fromCallsigns: toCallsignList(fromCallsign),
    startUtcDate,
    endUtcDate
  })

  const yearPrefix = `${year}-`
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`
  const dailyStats: Record<string, number> = {}
  let monthTotal = 0
  let yearTotal = 0

  for (const r of items) {
    const utcDate = r.utcDate
    if (!utcDate) continue
    if (utcDate.startsWith(yearPrefix)) {
      yearTotal++
      if (utcDate.startsWith(monthPrefix)) monthTotal++
    }
    if (
      visibleRange
        ? utcDate >= visibleRange.startDate && utcDate <= visibleRange.endDate
        : utcDate.startsWith(monthPrefix)
    ) {
      dailyStats[utcDate] = (dailyStats[utcDate] || 0) + 1
    }
  }

  return { dailyStats, monthTotal, yearTotal }
}

export async function checkQsoExists(
  fromCallsign: string,
  timestamp: number,
  toCallsign: string,
  sourceAddressId?: string
): Promise<boolean> {
  const fromCs = normCallsign(fromCallsign)
  const toCs = normCallsign(toCallsign)
  if (!fromCs || !toCs || !timestamp) return false
  const bridge = await ensureBridge()
  const sourceUid = await resolveSourceUid(bridge, sourceAddressId)
  const utcDate = formatUtcDate(timestamp)
  const list = await bridge.engine.listByCallsign(toCs, {
    fromCallsigns: [fromCs],
    startUtcDate: utcDate,
    endUtcDate: utcDate
  })
  return list.some((r) => {
    if (r.toCallsign !== toCs || r.utcDate !== utcDate) return false
    // 若已知当前同步设备的 sourceUid，则按 daily-per-device 语义比对，
    // 既避免多设备同日同呼号互相误判跳过，也允许增量同步将旧 noid 记录就地升级为 uid 记录
    if (sourceUid) {
      return r.sourceUid === sourceUid
    }
    return true
  })
}

export async function ingestSingleFmoQso(
  record: Record<string, any>,
  options?: { sourceAddressId?: string; sourceUid?: string }
): Promise<boolean> {
  const bridge = await ensureBridge()
  const freqHz = convertLegacyFmoFreqToHz(record?.freqHz)
  const sourceUid = await resolveSourceUid(bridge, options?.sourceAddressId, options?.sourceUid)
  const res = await bridge.engine.ingest(
    [
      {
        timestamp: Number(record?.timestamp),
        fromCallsign: record?.fromCallsign,
        toCallsign: record?.toCallsign,
        fromGrid: record?.fromGrid || '',
        toGrid: record?.toGrid || '',
        freqHz,
        mode: record?.mode || '',
        relayName: record?.relayName || '',
        relayAdmin: record?.relayAdmin || '',
        comment: record?.toComment ?? record?.comment ?? '',
        sourceRecordId: record?.logId != null ? String(record.logId) : undefined
      }
    ],
    {
      sourceType: 'fmo',
      dedupPolicy: 'daily-per-device',
      sourceAddressId: options?.sourceAddressId,
      sourceUid
    }
  )
  return res.inserted + res.updated + res.upgraded > 0
}

export async function clearAllQsoRecords(): Promise<void> {
  const bridge = await ensureBridge()
  await bridge.engine.deleteByFilter({})
}

export async function repairQsoRecords(): Promise<{
  scanned: number
  removed: number
  repaired: number
}> {
  const bridge = await ensureBridge()
  const nowSeconds = Math.floor(Date.now() / 1000)
  const maxAllowedTs = nowSeconds + DEFAULT_FUTURE_TOLERANCE_SECONDS
  const invalidIds: string[] = []
  let scanned = 0
  let page = 1
  const pageSize = 500

  while (true) {
    const res = await bridge.engine.queryPage({ page, pageSize })
    if (res.items.length === 0) break
    scanned += res.items.length
    for (const rec of res.items) {
      const invalidTs =
        !Number.isFinite(rec.timestamp) ||
        rec.timestamp < 1 ||
        rec.timestamp > MAX_UNIX_TIMESTAMP_32 ||
        rec.timestamp > maxAllowedTs
      const invalidCallsign = !rec.fromCallsign?.trim() || !rec.toCallsign?.trim()
      if (invalidTs || invalidCallsign) {
        invalidIds.push(rec.id)
      }
    }
    if (page >= res.totalPages) break
    page++
  }

  let removed = 0
  for (const id of invalidIds) {
    if (await bridge.engine.deleteRecord(id)) {
      removed++
    }
  }
  return { scanned, removed, repaired: 0 }
}

// ==================== 导出（QsoEngine ExportService） ====================

function buildExportCallsignLabel(fromCallsign?: string | string[] | null): string {
  const list = toCallsignList(fromCallsign)
  if (!list || list.length === 0) return 'all'
  if (list.length === 1) {
    return sanitizeFilename(list[0].replace(/[\\/]+/g, '_'), 'all')
  }
  return `multi_${list.length}`
}

export async function exportQsoToDb(fromCallsign?: string | string[] | null) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('fmo-db', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const ts = Date.now()
  const filename = sanitizeFilename(
    `qso_${buildExportCallsignLabel(fromCallsign)}_${ts}.db`,
    `qso_all_${ts}.db`
  )
  const saved = (await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)) as
    | { displayPath?: string }
    | undefined
  return { filename, count: res.recordCount, displayPath: saved?.displayPath }
}

export async function exportQsoToFmoZip(fromCallsign?: string | string[] | null) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('fmo-zip', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const ts = Date.now()
  const filename = sanitizeFilename(
    `qso_${buildExportCallsignLabel(fromCallsign)}_${ts}.zip`,
    `qso_all_${ts}.zip`
  )
  const saved = (await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)) as
    | { displayPath?: string }
    | undefined
  return { filename, count: res.recordCount, displayPath: saved?.displayPath }
}

export async function exportQsoToAdif(fromCallsign?: string | string[] | null) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('adif', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const ts = Date.now()
  const filename = sanitizeFilename(
    `qso_${buildExportCallsignLabel(fromCallsign)}_${ts}.adi`,
    `qso_all_${ts}.adi`
  )
  const saved = (await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)) as
    | { displayPath?: string }
    | undefined
  return { filename, count: res.recordCount, displayPath: saved?.displayPath }
}
