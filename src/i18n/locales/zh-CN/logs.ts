export const logs = {
  title: '通联日志',
  filters: {
    keywordPlaceholder: '搜索呼号、网格、中继或备注',
    toCallsignPlaceholder: '对方呼号',
    searchCallsignPlaceholder: '搜索呼号',
    datePlaceholder: '筛选日期',
    all: '全部',
    today: '今日',
    yesterday: '昨日',
    week: '本周',
    last7days: '近 7 天',
    last30days: '近 30 天',
    thisMonth: '本月',
    oldFriendsCount: '老友数：{count}',
    prioritizeToday: '今日已通联'
  },
  stats: {
    total: '总通联数',
    today: '今日通联',
    uniqueCallsigns: '友台数',
    peopleCount: '({count}人)',
    todayLogsAlt: '今日日志'
  },
  columns: {
    dailyIndex: '序号',
    timestamp: '日期',
    fromCallsign: '本台呼号',
    fromGrid: '发射网格',
    toCallsign: '对方呼号',
    freq: '频率(MHz)',
    mode: '模式',
    grid: '接收网格',
    relay: '信道',
    comment: '留言',
    count: '计数'
  },
  empty: {
    noDataTitle: '暂无通联数据',
    noDataDesc: '导入数据库文件或同步FMO服务器即可查看',
    noMatchTitle: '暂无匹配结果',
    noMatchDesc: '尝试调整筛选条件或导入更多数据',
    noMore: '没有更多了',
    noMoreData: '没有更多数据',
    importingData: '正在导入数据...'
  },
  top20: {
    toCallsignTitle: '对方呼号 TOP20',
    toGridTitle: '接收网格 TOP20',
    relayNameTitle: '信道名称 TOP20'
  },
  oldFriends: {
    firstContact: '首次：',
    latestContact: '最新：',
    emptyTitle: '暂无老朋友',
    emptyDesc: '导入数据后即可查看老朋友统计'
  },
  recordsModal: {
    date: '日期：',
    receiver: '接收方：',
    sender: '发送方：',
    freq: '频率：',
    mode: '模式：',
    grid: '网格：',
    relay: '信道：',
    comment: '留言：',
    empty: '暂无记录'
  },
  calendar: {
    yearSuffix: '年',
    months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    selectDate: '选择日期'
  },
  pagination: {
    totalRecords: '共 {total} 条',
    jumpTitle: '点击修改页码',
    jumpAriaLabel: '跳转页码'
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
