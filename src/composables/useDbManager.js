import { ref } from 'vue'
import { t } from '@/i18n'
import {
  readBinaryDbFiles,
  importFmoBackupFiles,
  importAdifFiles,
  queryAvailableFromCallsigns,
  clearAllQsoRecords,
  queryQsoSummaryCounts,
  repairQsoRecords
} from '@/bridge'

function normalizeCallsign(callsign) {
  return typeof callsign === 'string' ? callsign.trim().toUpperCase() : ''
}

export function useDbManager() {
  const dbLoaded = ref(false)
  const dbCount = ref(0)
  const availableFromCallsigns = ref([])
  const selectedFromCallsign = ref('')
  const importProgress = ref(null)
  const loading = ref(false)
  const error = ref(null)

  // 统计数据
  const totalLogs = ref(0)
  const todayLogs = ref(0)
  const uniqueCallsigns = ref(0)

  async function loadImportFiles(files) {
    importProgress.value = { current: 0, total: 0 }

    // 按文件类型分组
    const dbFiles = []
    const adifFiles = []

    for (const file of files) {
      const name = file.name.toLowerCase()
      if (name.endsWith('.db') || name.endsWith('.sqlite') || name.endsWith('.zip')) {
        dbFiles.push(file)
      } else if (name.endsWith('.adi') || name.endsWith('.adif')) {
        adifFiles.push(file)
      }
    }

    // 顺序导入，避免多类文件并发写库或互相覆盖进度
    let results
    try {
      const dbResult =
        dbFiles.length > 0
          ? await importFmoBackupFiles(dbFiles, (progress) => {
              importProgress.value = progress
            })
          : { totalRecords: 0, callsigns: [] }
      const adifResult =
        adifFiles.length > 0
          ? await importAdifFiles(adifFiles, (progress) => {
              importProgress.value = progress
            })
          : { totalRecords: 0, callsigns: [] }
      results = [dbResult, adifResult]
    } finally {
      importProgress.value = null
    }

    // 合并结果
    const totalRecords = results[0].totalRecords + results[1].totalRecords
    const allCallsigns = [...new Set([...results[0].callsigns, ...results[1].callsigns])]

    if (totalRecords === 0 && allCallsigns.length === 0) {
      const existingCallsigns = await queryAvailableFromCallsigns()
      if (existingCallsigns.length === 0) {
        error.value = t('runtime.db.noDataImported')
        return false
      }
      availableFromCallsigns.value = existingCallsigns
    } else {
      const currentCallsigns = await queryAvailableFromCallsigns()
      availableFromCallsigns.value = currentCallsigns
    }

    selectedFromCallsign.value = normalizeCallsign(selectedFromCallsign.value)
    if (
      !selectedFromCallsign.value ||
      !availableFromCallsigns.value.includes(selectedFromCallsign.value)
    ) {
      selectedFromCallsign.value = availableFromCallsigns.value[0] || ''
    }

    await updateStats()

    dbCount.value = files.length
    dbLoaded.value = true

    return true
  }

  async function updateStats() {
    if (!selectedFromCallsign.value) {
      totalLogs.value = 0
      todayLogs.value = 0
      uniqueCallsigns.value = 0
      return
    }
    const stats = await queryQsoSummaryCounts(selectedFromCallsign.value)
    totalLogs.value = stats.totalCount
    todayLogs.value = stats.todayCount
    uniqueCallsigns.value = stats.uniqueCallsigns
  }

  async function tryRestoreDirectory() {
    try {
      const callsigns = await queryAvailableFromCallsigns()
      if (callsigns.length > 0) {
        availableFromCallsigns.value = callsigns
        selectedFromCallsign.value = normalizeCallsign(callsigns[0])
        await updateStats()
        dbLoaded.value = true
        dbCount.value = callsigns.length
        return true
      }
    } catch {
      loading.value = false
    }
    return false
  }

  async function selectFiles(files) {
    if (!files || files.length === 0) return false

    loading.value = true
    error.value = null

    try {
      // 验证文件类型
      const validFiles = []
      for (const file of files) {
        const name = file.name.toLowerCase()
        if (
          name.endsWith('.db') ||
          name.endsWith('.zip') ||
          name.endsWith('.adi') ||
          name.endsWith('.adif')
        ) {
          validFiles.push(file)
        }
      }

      if (validFiles.length === 0) {
        error.value = t('runtime.db.selectValidFiles')
        loading.value = false
        return false
      }

      // .db 文件需要先读取二进制
      const dbFiles = await readBinaryDbFiles(validFiles)
      const adifFiles = validFiles.filter((f) => f.name.toLowerCase().match(/\.(adi|adif)$/))

      if (dbFiles.length === 0 && adifFiles.length === 0) {
        error.value = t('runtime.db.noValidDataFiles')
        loading.value = false
        return false
      }

      // 合并验证后的文件
      const allFiles = [...dbFiles.map((f) => ({ name: f.name, data: f.data })), ...adifFiles]

      const success = await loadImportFiles(allFiles)
      loading.value = false
      return success
    } catch (err) {
      error.value = t('runtime.db.loadFileFailed', { error: err.message })
      loading.value = false
      return false
    }
  }

  async function clearAllData() {
    await clearAllQsoRecords()
    dbLoaded.value = false
    dbCount.value = 0
    totalLogs.value = 0
    todayLogs.value = 0
    uniqueCallsigns.value = 0
    availableFromCallsigns.value = []
    selectedFromCallsign.value = ''
  }

  async function repairAbnormalData() {
    const result = await repairQsoRecords()
    const callsigns = await queryAvailableFromCallsigns()
    availableFromCallsigns.value = callsigns
    selectedFromCallsign.value = normalizeCallsign(selectedFromCallsign.value)
    if (
      !selectedFromCallsign.value ||
      !availableFromCallsigns.value.includes(selectedFromCallsign.value)
    ) {
      selectedFromCallsign.value = availableFromCallsigns.value[0] || ''
    }
    dbLoaded.value = callsigns.length > 0
    dbCount.value = callsigns.length
    await updateStats()
    return result
  }

  return {
    dbLoaded,
    dbCount,
    availableFromCallsigns,
    selectedFromCallsign,
    importProgress,
    loading,
    error,
    totalLogs,
    todayLogs,
    uniqueCallsigns,
    updateStats,
    tryRestoreDirectory,
    selectFiles,
    clearAllData,
    repairAbnormalData
  }
}
