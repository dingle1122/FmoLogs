export const errors = {
  ERR_UNKNOWN: '发生未知错误',
  ERR_INVALID_TIMESTAMP: '无效的时间戳',
  ERR_FUTURE_TIMESTAMP: '时间戳超过允许的未来容差',
  ERR_MISSING_CALLSIGN: '缺少必填呼号',
  ERR_INVALID_GRID: '梅登黑德网格格式无效',
  ERR_SOURCE_NOT_FOUND: '未找到指定数据源',
  ERR_PLUGIN_NOT_FOUND: '未找到对应的协议插件',
  ERR_SYNC_UNSUPPORTED: '当前数据源不支持通联日志同步',
  ERR_EXPORTER_NOT_FOUND: '未找到对应的导出器',
  ERR_IMPORTER_NOT_FOUND: '未找到对应的导入器',
  ERR_WS_CONNECT_TIMEOUT: 'WebSocket 连接超时',
  ERR_WS_DISCONNECTED: 'WebSocket 连接已断开',
  ERR_WS_RPC_TIMEOUT: '设备接口响应超时',
  ERR_WS_API_ERROR: '设备返回错误 (code: {code})',
  ERR_ZIP_INVALID: '无效的 ZIP 备份文件',
  ERR_MIGRATION_LOCKED: '另一页面正在执行数据迁移，请稍候'
} as const
