export const dashboard = {
  title: '仪表盘',
  unsupported: {
    title: '当前设备暂不支持仪表盘',
    hint: '仪表盘目前为 FMO 设备专用，当前选中的是 FMO Passport，请前往 Passport 页面查看设备状态与章册记录。',
    goPassport: '前往 Passport'
  },
  hero: {
    doubleClickFullscreen: '双击切换全屏',
    currentTime: '当前时间',
    selfSpeaking: '您正在发言',
    durationActive: '持续时间',
    durationIdle: '发言时长',
    noRemoteSpeaker: '暂时没有对方发言',
    noSpeaker: '暂时没人发言',
    waitReplyHint: '等待对方回应时会保留在这里',
    newSpeakerHint: '有新发言时会显示在这里',
    cardTitle: '当前发言卡片',
    elements: {
      localTime: '本地时间',
      utcTime: 'UTC 时间',
      watermark: '背景呼号',
      callsign: '呼号',
      contactMeta: '通联次数/星标',
      serverName: '信道',
      grid: 'Grid',
      address: '地址',
      geo: '方位距离',
      duration: '发言时长'
    }
  },
  panels: {
    reachabilityInfo: '可达性信息',
    recentSpeaking: '最近发言',
    speakingHistory: '历史发言记录',
    todayContacts: '今日通联记录'
  },
  cards: {
    station: '当前信道',
    contactStats: '通联统计',
    device: '电台信息',
    radioSetup: '电台参数',
    radioSetupTitle: '工作频率 / 天线高度 / 天线信息',
    coordinate: '用户坐标',
    grid: 'Grid / 地址',
    screenMode: '设备模式',
    audioControl: '音频播放'
  },
  actions: {
    moveUp: '上移',
    moveDown: '下移',
    moveLeft: '左移',
    moveRight: '右移',
    hide: '隐藏',
    hiddenCards: '已隐藏卡片',
    hiddenPanels: '已隐藏',
    editLayout: '编辑布局',
    finishEdit: '完成',
    finishEditTitle: '完成布局编辑',
    resetDefault: '恢复默认',
    resetDefaultTitle: '恢复默认布局'
  },
  screenMode: {
    standby: '待机模式',
    standard: '标准模式',
    refresh: '刷新',
    refreshTitle: '刷新模式',
    switchToStandard: '切换到标准',
    switchToStandby: '切换到待机',
    switchMode: '切换模式'
  },
  audio: {
    idle: '暂未播放',
    mutedPlaying: '静音播放',
    playing: '正在播放',
    stop: '停止',
    play: '播放',
    unmute: '取消静音',
    mute: '静音',
    currentVolume: '当前音量',
    volume: '音量',
    volumeDown: '降低音量',
    volumeUp: '提高音量'
  },
  empty: {
    reachabilityTitle: '暂无可达性信息',
    reachabilityDesc: '连接设备后会显示在这里',
    recentTitle: '暂无最近发言',
    recentDesc: '有新发言时会显示在这里',
    historyTitle: '暂无历史发言记录',
    historyDesc: '有发言记录时会显示在这里',
    todayTitle: '暂无今日通联记录',
    todayDesc: '同步到今日通联后会显示在这里'
  },
  labels: {
    peopleCount: '{count}人',
    self: '您',
    speaking: '发言中',
    unknownService: '未知服务'
  },
  directions: {
    n: '北',
    ne: '东北',
    e: '东',
    se: '东南',
    s: '南',
    sw: '西南',
    w: '西',
    nw: '西北'
  }
} as const
