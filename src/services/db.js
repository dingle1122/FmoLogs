import {
  convertLegacyFmoFreqToHz,
  formatUtcDate,
  normalizeCallsign as coreNormalizeCallsign
} from '@fmologs/qso-core'
import { getBridge } from '../bridge'

export const QueryTypes = {
  ALL: 'all',
  TOP20_SUMMARY: 'top20Summary',
  OLD_FRIENDS: 'oldFriends',
  TO_CALLSIGN: 'toCallsign',
  RELAY_NAME: 'relayName',
  TO_GRID: 'toGrid'
}

export const ColumnNames = {
  dailyIndex: '序号',
  timestamp: '日期',
  freqHz: '频率(MHz)',
  toCallsign: '对方呼号',
  toGrid: '接收网格',
  toComment: '留言',
  mode: '模式',
  relayName: '信道',
  count: '计数'
}

function normalizeCallsign(callsign) {
  return typeof callsign === 'string' ? coreNormalizeCallsign(callsign) : ''
}

function toCallsignList(fromCallsign) {
  if (!fromCallsign) return undefined
  if (Array.isArray(fromCallsign)) {
    const list = fromCallsign.map(normalizeCallsign).filter(Boolean)
    return list.length > 0 ? list : undefined
  }
  const single = normalizeCallsign(fromCallsign)
  return single ? [single] : undefined
}

function toLegacyRow(rec) {
  return {
    id: rec.id,
    logId: rec.sourceRecordId ? Number(rec.sourceRecordId) || undefined : undefined,
    timestamp: rec.timestamp,
    utcDate: rec.utcDate,
    dailyIndex: rec.dailyIndex,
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

export function formatFreqHz(freqHz) {
  if (!freqHz || !Number.isFinite(Number(freqHz))) return ''
  const num = Number(freqHz)
  if (num <= 0) return ''
  // 标准 Hz（如 145450000）除以 1e6；兼容旧百赫兹值（< 1e7）除以 1e4
  return num >= 10_000_000 ? (num / 1_000_000).toFixed(4) : (num / 10_000).toFixed(4)
}

export function formatTimestamp(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

async function ensureBridge() {
  const bridge = getBridge()
  await bridge.init()
  return bridge
}

// ==================== 数据源地址配置（桥接至 FmoLogsV2.sources + ViewScope） ====================

export async function saveFmoAddresses(storage) {
  const bridge = await ensureBridge()
  const list = Array.isArray(storage?.addresses)
    ? storage.addresses
    : Array.isArray(storage?.list)
      ? storage.list
      : []
  const existing = await bridge.engine.listSources()
  const incomingIds = new Set(list.map((a) => a.id))

  for (const old of existing) {
    if (old.type === 'fmo' && !incomingIds.has(old.id)) {
      await bridge.engine.removeSource(old.id)
    }
  }

  const now = Date.now()
  for (const item of list) {
    const prev = existing.find((s) => s.id === item.id)
    await bridge.engine.upsertSource({
      id: item.id,
      type: 'fmo',
      name: item.name || item.host || 'FMO',
      enabled: true,
      uid: item.userInfo?.uid != null ? String(item.userInfo.uid) : prev?.uid,
      config: {
        host: item.host || '',
        protocol: item.protocol || 'http',
        numId: item.numId,
        userInfo: item.userInfo,
        callsign: item.userInfo?.callsign || prev?.config?.callsign
      },
      createdAt: prev?.createdAt ?? now,
      updatedAt: now
    })
  }

  await bridge.appData.preferences.setViewScope({
    primarySourceId: storage?.activeId || null,
    selectedSourceIds: Array.isArray(storage?.selectedIds) ? storage.selectedIds : [],
    multiSelectMode: Boolean(storage?.multiSelectMode)
  })
  await bridge.refreshSources()
}

export async function getFmoAddresses() {
  const bridge = await ensureBridge()
  const sources = await bridge.engine.listSources()
  const scope = await bridge.appData.preferences.getViewScope()

  const list = sources
    .filter((s) => s.type === 'fmo')
    .map((s, idx) => ({
      id: s.id,
      numId: typeof s.config?.numId === 'number' ? s.config.numId : idx + 1,
      name: s.name,
      host: String(s.config?.host || ''),
      protocol: String(s.config?.protocol || 'http'),
      userInfo: s.config?.userInfo || undefined
    }))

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

export async function saveFmoAddress(address) {
  const current = await getFmoAddresses()
  const idx = current.addresses.findIndex((a) => a.id === address.id)
  if (idx >= 0) {
    current.addresses[idx] = { ...current.addresses[idx], ...address }
  } else {
    current.addresses.push(address)
  }
  await saveFmoAddresses(current)
}

// ==================== 文件导入（桥接至 QsoEngine Importers） ====================

export async function loadDbFilesFromFileList(files) {
  const result = []
  for (const file of files) {
    const name = file.name.toLowerCase()
    if (name.endsWith('.db') || name.endsWith('.sqlite') || name.endsWith('.zip')) {
      const buf = await file.arrayBuffer()
      result.push({ name: file.name, data: new Uint8Array(buf) })
    }
  }
  return result
}

export async function importFmoDbFilesToIndexedDB(dbFiles, onProgress = null, _options = {}) {
  const bridge = await ensureBridge()
  let totalRecords = 0
  const callsignSet = new Set()
  const total = dbFiles.length

  for (let i = 0; i < total; i++) {
    const file = dbFiles[i]
    if (onProgress) onProgress({ current: i + 1, total })
    const bytes =
      file.data instanceof Uint8Array ? file.data : new Uint8Array(await file.arrayBuffer())
    const res = await bridge.engine.importData('fmo-backup', bytes, {
      importerOptions: { fileName: file.name }
    })
    totalRecords += res.inserted + res.updated + res.upgraded
    for (const cs of res.affectedCallsigns) callsignSet.add(cs)
  }

  return { totalRecords, callsigns: Array.from(callsignSet) }
}

export async function importFmoBackupDataToIndexedDB(backupFile, onProgress = null, _options = {}) {
  const bridge = await ensureBridge()
  if (onProgress) onProgress({ current: 1, total: 1 })
  const bytes =
    backupFile instanceof Uint8Array
      ? backupFile
      : backupFile?.data instanceof Uint8Array
        ? backupFile.data
        : new Uint8Array(await backupFile.arrayBuffer())
  const res = await bridge.engine.importData('fmo-backup', bytes, {
    importerOptions: { fileName: backupFile?.name || 'backup.zip' }
  })
  return {
    totalRecords: res.inserted + res.updated + res.upgraded,
    callsigns: res.affectedCallsigns
  }
}

export async function importDbFilesToIndexedDB(dbFiles, onProgress = null) {
  return importFmoDbFilesToIndexedDB(dbFiles, onProgress)
}

export async function importAdifFilesToIndexedDB(adifFiles, onProgress = null) {
  const bridge = await ensureBridge()
  let totalRecords = 0
  const callsignSet = new Set()
  const total = adifFiles.length

  for (let i = 0; i < total; i++) {
    const file = adifFiles[i]
    if (onProgress) onProgress({ current: i + 1, total })
    const text = typeof file === 'string' ? file : await file.text()
    const res = await bridge.engine.importData('adif', text, {
      importerOptions: { fileName: file.name || 'import.adi' }
    })
    totalRecords += res.inserted + res.updated + res.upgraded
    for (const cs of res.affectedCallsigns) callsignSet.add(cs)
  }

  return { totalRecords, callsigns: Array.from(callsignSet) }
}

// ==================== 查询与统计（桥接至 FmoLogsV2 Dexie v3） ====================

async function fetchAllRecordsForScope(fromCallsign) {
  const bridge = await ensureBridge()
  const fromCallsigns = toCallsignList(fromCallsign)
  const page = await bridge.engine.queryPage({
    fromCallsigns,
    page: 1,
    pageSize: 100000
  })
  return page.items.map(toLegacyRow)
}

export async function getAvailableFromCallsigns() {
  const bridge = await ensureBridge()
  const page = await bridge.engine.queryPage({ page: 1, pageSize: 100000 })
  const set = new Set()
  for (const r of page.items) {
    if (r.fromCallsign) set.add(r.fromCallsign)
  }
  return Array.from(set).sort()
}

export async function getDataFromIndexedDB(fromCallsign) {
  if (!fromCallsign) return []
  return fetchAllRecordsForScope(fromCallsign)
}

export async function getTop20StatsFromIndexedDB(fromCallsign = null) {
  if (!fromCallsign) return { toCallsign: [], toGrid: [], relayName: [] }
  const allRecords = await fetchAllRecordsForScope(fromCallsign)

  const toCallsignMap = new Map()
  const toGridMap = new Map()
  const relayMap = new Map()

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
    relayMap.get(relayKey).count++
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

export async function getAllOldFriendsFromIndexedDB(searchKeyword = '', fromCallsign = null) {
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

export async function getContactCountsFromIndexedDB(fromCallsign = null) {
  const countsMap = new Map()
  if (!fromCallsign) return countsMap
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  for (const f of stats.oldFriends) {
    countsMap.set(f.callsign, f.count)
  }
  return countsMap
}

export async function getCallsignRecordsFromIndexedDB(callsign, fromCallsign = null) {
  const columns = ['timestamp', 'toCallsign', 'toGrid', 'freqHz', 'toComment', 'mode', 'relayName']
  if (!fromCallsign || !callsign) {
    return { data: [], total: 0, columns }
  }
  const bridge = await ensureBridge()
  const list = await bridge.engine.listByCallsign(normalizeCallsign(callsign), {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const rows = list.map(toLegacyRow).sort((a, b) => b.timestamp - a.timestamp)
  return { data: rows, total: rows.length, columns }
}

export async function getAllRecordsFromIndexedDB(
  page = 1,
  pageSize = 10,
  searchKeyword = '',
  fromCallsign = null,
  filterDate = null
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
    return { data: [], total: 0, page, pageSize, totalPages: 0, columns }
  }

  const bridge = await ensureBridge()
  const res = await bridge.engine.queryPage({
    fromCallsigns: toCallsignList(fromCallsign),
    keyword: searchKeyword ? searchKeyword.trim() : undefined,
    startUtcDate: filterDate || undefined,
    page,
    pageSize
  })

  return {
    data: res.items.map(toLegacyRow),
    total: res.total,
    page: res.page,
    pageSize: res.pageSize,
    totalPages: res.totalPages,
    columns
  }
}

export async function clearIndexedDBData() {
  const bridge = await ensureBridge()
  await bridge.engine.deleteByFilter({})
}

export async function repairQsoData() {
  // v2 存储已在入库管线中通过 Zod + 未来时间戳容差清洗隔离脏数据
  await ensureBridge()
  return { scanned: 0, removed: 0, updated: 0 }
}

export async function getTotalRecordsCountFromIndexedDB(fromCallsign = null) {
  if (!fromCallsign) return 0
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  return stats.totalCount
}

export async function getTodayRecordsCountFromIndexedDB(fromCallsign = null) {
  if (!fromCallsign) return 0
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  return stats.todayCount
}

export async function getUniqueCallsignCountFromIndexedDB(fromCallsign = null) {
  if (!fromCallsign) return 0
  const bridge = await ensureBridge()
  const stats = await bridge.engine.getStats({ fromCallsigns: toCallsignList(fromCallsign) })
  return stats.uniqueCallsigns
}

export async function getDailyContactStatsFromIndexedDB(fromCallsign = null) {
  if (!fromCallsign) return {}
  const rows = await fetchAllRecordsForScope(fromCallsign)
  const map = {}
  for (const r of rows) {
    const key = r.utcDate || formatUtcDate(r.timestamp)
    map[key] = (map[key] || 0) + 1
  }
  return map
}

export async function getMonthlyContactStatsFromIndexedDB(fromCallsign, year, month, visibleRange) {
  if (!fromCallsign) return { dailyStats: {}, monthTotal: 0, yearTotal: 0 }
  const bridge = await ensureBridge()
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31`
  const startUtcDate =
    visibleRange?.startDate && visibleRange.startDate < yearStart
      ? visibleRange.startDate
      : yearStart
  const endUtcDate =
    visibleRange?.endDate && visibleRange.endDate > yearEnd ? visibleRange.endDate : yearEnd

  const res = await bridge.engine.queryPage({
    fromCallsigns: toCallsignList(fromCallsign),
    startUtcDate,
    endUtcDate,
    page: 1,
    pageSize: 100000
  })

  const yearPrefix = `${year}-`
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`
  const dailyStats = {}
  let monthTotal = 0
  let yearTotal = 0

  for (const r of res.items) {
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

export async function isQsoExistsInIndexedDB(fromCallsign, timestamp, toCallsign) {
  const fromCs = normalizeCallsign(fromCallsign)
  const toCs = normalizeCallsign(toCallsign)
  if (!fromCs || !toCs || !timestamp) return false
  const bridge = await ensureBridge()
  const utcDate = formatUtcDate(timestamp)
  const res = await bridge.engine.queryPage({
    fromCallsigns: [fromCs],
    keyword: toCs,
    startUtcDate: utcDate,
    endUtcDate: utcDate,
    page: 1,
    pageSize: 50
  })
  return res.items.some((r) => r.toCallsign === toCs && r.utcDate === utcDate)
}

export async function saveSingleQsoToIndexedDB(record) {
  const bridge = await ensureBridge()
  const freqHz = convertLegacyFmoFreqToHz(record?.freqHz)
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
      dedupPolicy: 'daily-per-device'
    }
  )
  return res.inserted + res.updated + res.upgraded > 0
}

// ==================== 导出（桥接至 QsoEngine ExportService） ====================

export async function exportDataToDbFile(fromCallsign) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('fmo-db', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const filename = `qso_${normalizeCallsign(fromCallsign) || 'all'}_${Date.now()}.db`
  await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)
  return { filename, count: res.recordCount }
}

export async function exportDataToFmoZip(fromCallsign) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('fmo-zip', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const filename = `qso_${normalizeCallsign(fromCallsign) || 'all'}_${Date.now()}.zip`
  await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)
  return { filename, count: res.recordCount }
}

export async function exportDataToAdif(fromCallsign) {
  const bridge = await ensureBridge()
  const res = await bridge.engine.exportService.run('adif', {
    fromCallsigns: toCallsignList(fromCallsign)
  })
  const filename = `qso_${normalizeCallsign(fromCallsign) || 'all'}_${Date.now()}.adi`
  await bridge.engine.hooks.saveFile(filename, res.data, res.mimeType)
  return { filename, count: res.recordCount }
}
