export const misc = {
  about: {
    title: '关于',
    version: '当前版本',
    checkUpdate: '检查更新',
    upToDate: '当前已是最新版本',
    desc1:
      'FmoLogs 是一款业余无线电通联日志管理工具，支持导入本地日志文件、实时同步远程通联记录，还能查询和统计通联数据。',
    desc2: '所有数据都保存在你的设备中，不上传云端，充分保护隐私安全。',
    github: 'GitHub 仓库',
    issues: '问题反馈',
    thanksTitle: '特别感谢',
    sponsorsTitle: '赞助名单',
    coffeeTitle: '请作者喝杯咖啡',
    coffeeHint: '如果这个项目对你有帮助，欢迎支持一下',
    footerAuthor: '由 BH5HSJ 后视镜 贡献',
    footerOpenSource: '开源项目 · 欢迎贡献'
  },
  friendLinks: {
    title: '友情链接',
    empty: '暂无友情链接',
    dataSource: '数据来源：',
    loadFailed: '加载失败',
    otherCategory: '其他'
  },
  moreDesc: {
    logs: '查询、筛选与浏览全部通联日志',
    oldFriends: '查看常通联友台、通联次数与最近记录',
    messages: '收发站内消息与查看历史会话',
    dashboard: '查看实时发言、事件流与历史发言',
    top20: '查看通联统计排行',
    settings: 'FMO地址、播放与数据管理',
    themes: '上传、切换与管理自定义主题',
    sstv: '从 PD90、PD120 或 Robot36 音频恢复图像',
    passport: '查看 Passport 设备状态、章册记录与点名台',
    remoteControl: 'APRS 远程设备控制',
    friendLinks: '业余无线电相关站点',
    locationReport: '定时上报GPS定位到FMO',
    about: '版本信息与特别感谢'
  },
  location: {
    fmoCoord: 'FMO 当前坐标',
    currentGps: '当前 GPS 定位',
    lat: '纬度',
    lng: '经度',
    fmoEmpty: '点击刷新获取 FMO 当前坐标',
    gpsEmpty: '点击获取当前 GPS 定位',
    fetchGps: '获取定位',
    autoReport: '自动上报',
    enableAutoReport: '开启自动上报',
    interval: '上报间隔',
    shortIntervalHint: '短间隔（≤60秒）会启用 GPS 持续监听，定位更准，但耗电增加。',
    statusTitle: '上报状态',
    lastReport: '上次上报',
    result: '结果',
    notReported: '尚未上报',
    reportNow: '立即上报',
    phaseLocating: '正在获取定位…',
    phaseReporting: '正在上报…',
    phaseAwaiting: '等待 FMO 回执…',
    phaseProcessing: '处理中…'
  }
} as const
