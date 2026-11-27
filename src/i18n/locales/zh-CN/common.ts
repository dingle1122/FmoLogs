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
    empty: '暂无数据',
    idle: '空闲',
    connecting: '连接中...',
    connected: '已连接',
    reconnecting: '重连中...',
    disconnected: '未连接',
    error: '连接异常',
    migrating: '正在迁移历史数据 ({processed}/{total})...'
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
