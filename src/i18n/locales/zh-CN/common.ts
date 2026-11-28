export const common = {
  appName: 'FMO 日志查看器',
  actions: {
    confirm: '确认',
    cancel: '取消',
    save: '保存',
    delete: '删除',
    edit: '编辑',
    add: '添加',
    refresh: '刷新',
    sync: '同步',
    import: '导入',
    export: '导出',
    reset: '恢复默认',
    close: '关闭',
    search: '搜索',
    clear: '清空',
    copy: '复制'
  },
  status: {
    loading: '加载中...',
    refreshing: '刷新中...',
    empty: '暂无数据',
    idle: '空闲',
    connecting: '连接中...',
    connected: '已连接',
    reconnecting: '重连中...',
    disconnected: '未连接',
    error: '连接异常',
    migrating: '正在迁移历史数据 ({processed}/{total})...'
  },
  pullRefresh: {
    refreshing: '刷新中...',
    release: '松开刷新',
    pull: '下拉刷新',
    success: '刷新成功',
    failed: '刷新失败'
  },
  app: {
    confirmExit: '确定要退出应用吗？',
    confirmClearAllLogs: '确定要清空所有通联日志吗？此操作不可恢复。',
    repairTitle: '修复异常通联数据',
    repairMessage:
      '将检查本地通联日志，删除明显异常的数据，并按剩余数据重建索引。正常数据会保留。',
    repairConfirm: '开始修复',
    repairDoneRemoved: '修复完成，已移除异常数据 {removed} 条，保留 {repaired} 条',
    repairDoneClean: '检查完成，未发现异常数据',
    repairFailed: '修复失败: {reason}',
    savedToPath: '已保存到 {path}',
    exportFailed: '导出失败: {reason}',
    exportFmoZipFailed: '导出FMO ZIP失败: {reason}',
    exportAdifFailed: '导出ADIF失败: {reason}',
    backupStarting: '正在启动备份',
    backupDone: '备份完成',
    backupFailed: '备份失败',
    syncFailed: '同步失败: {reason}',
    syncIncrementalFailed: '增量同步失败: {reason}',
    syncFullFailed: '全量同步失败: {reason}',
    noAddressSelected: '未选择任何地址',
    multiSyncPartialFailed: '以下服务器同步失败: {names}',
    multiSyncFailed: '多地址同步失败: {reason}',
    connectFailedHost: '连接失败: {host}',
    connectValidateFailed: '连接验证失败: {reason}',
    stationRefreshed: '信道信息已刷新'
  },
  time: {
    justNow: '刚刚',
    secondsAgo: '{count} 秒前',
    minutesAgo: '{count} 分钟前',
    hoursAgo: '{count} 小时前',
    daysAgo: '{count} 天前'
  },
  pagination: {
    summary: '共 {total} 条，第 {page}/{totalPages} 页',
    prev: '上一页',
    next: '下一页'
  }
} as const
