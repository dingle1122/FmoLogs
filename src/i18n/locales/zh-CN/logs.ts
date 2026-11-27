export const logs = {
  title: '通联日志',
  filters: {
    keywordPlaceholder: '搜索呼号、网格、中继或备注',
    all: '全部',
    today: '今日 (UTC)',
    yesterday: '昨日 (UTC)',
    last7days: '近 7 天',
    last30days: '近 30 天',
    thisMonth: '本月'
  },
  stats: {
    total: '总通联数',
    today: '今日通联',
    uniqueCallsigns: '友台数'
  },
  columns: {
    dailyIndex: '当日序号',
    utcTime: 'UTC 时间',
    fromCallsign: '本台呼号',
    toCallsign: '对方呼号',
    freq: '频率',
    mode: '模式',
    grid: '网格',
    relay: '中继',
    comment: '备注'
  },
  export: {
    adif: '导出 ADIF (.adi)',
    fmoDb: '导出 FMO 数据库 (.db)',
    fmoZip: '导出 FMO 分片备份 (.zip)'
  },
  import: {
    adif: '导入 ADIF 文件',
    fmoBackup: '导入 FMO 备份 (.db / .zip)'
  }
} as const
