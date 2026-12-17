export interface PassportSourceConfigData {
  host: string
  protocol?: 'http' | 'https'
  userInfo?: {
    callsign?: string
    grid?: string
  } | null
}

export interface PassportEndpoints {
  httpBaseUrl: string
  infoUrl: string
  rollUrl: string
  qsoUrl: string
  muteUrl: string
  stampsUrl: string
  relayUrl: string
  dumpUrl: string
}

export interface PassportRollEvent {
  /** 事件序号（单调递增，设备重启后重置） */
  s: number
  /** 发言者呼号 */
  c: string
  /** 设备单调时钟（uptime 毫秒） */
  t: number
  /** 频率（MHz 字符串，可选） */
  f?: string
  /** 设备/机型（可选） */
  r?: string
  /** QTH 位置（可选；设备广播的 ANT/a 字段语义为 QTH） */
  a?: string
  /** 梅登黑德网格（可选） */
  g?: string
}

export interface PassportRollResponse {
  /** 设备当前单调时钟（uptime 毫秒） */
  now: number
  /** 设备当前最新事件序号 */
  seq: number
  /** 满足 s > since 的事件数组 */
  evt: PassportRollEvent[]
}

export interface PassportQsoEvent {
  /** 盖章事件序号（单调递增，设备重启后重置） */
  s: number
  /** 对方呼号 */
  c: string
  /** 落印时刻（设备单调时钟，uptime 毫秒） */
  t: number
  /** 对方印章编号（内置 G001~G012 或云端发行章如 P001/C040/A002，可选） */
  st?: string
  /** 盖章时定格的 QSO 寄语（可选） */
  b?: string
}

export interface PassportQsoResponse {
  /** 设备当前单调时钟（uptime 毫秒） */
  now: number
  /** 设备当前最新盖章事件序号 */
  seq: number
  /** 满足 s > since 的盖章事件数组 */
  evt: PassportQsoEvent[]
}

export interface PassportMuteItem {
  call: string
}

export interface PassportMuteListResponse {
  items: PassportMuteItem[]
}

export type PassportMuteOp = 'add' | 'del'

export interface PassportMuteMutationResponse {
  ok: boolean
  error?: string
  [key: string]: unknown
}

export interface PassportRelayRawItem {
  /** 中继名称 */
  n: string
  /** 中继呼号 */
  c: string
  /** 在线人数 */
  on: number
  /** 是否收藏（0/1） */
  fav: number
  /** 是否离线/关闭（0/1） */
  off: number
  /** 是否自建/拥有（0/1） */
  own: number
  /** 是否可连接（0/1，仅 1 可切换） */
  can: number
}

export interface PassportInfoResponse {
  /** 本机呼号 */
  call: string
  /** 本机网格 */
  grid: string
  /** 当前中继名称 */
  relay: string
  /** 当前中继在线人数 */
  online: number
  /** 峰值在线人数 */
  peak: number
  /** 中继列表（下标对应 POST /api/relay 的 idx） */
  relays: PassportRelayRawItem[]
}

export interface PassportStampItem {
  /** 呼号 */
  c: string
  /** 盖章/通联次数 */
  t: number
  /** 首次时间戳（Unix 秒） */
  f: number
  /** 最近时间戳（Unix 秒） */
  l: number
}

export interface PassportStampsResponse {
  /** 去重后的总条数 */
  total: number
  /** 当前页条目 */
  page: PassportStampItem[]
}

export interface PassportStampStyleItem {
  /** 呼号 */
  c: string
  /** 印章样式 ID（内置 G001~G012 或云端发行章如 P001/C040/A002） */
  id: string
}

export interface PassportDumpStyleResponse {
  ok: boolean
  v?: number
  call?: string
  style: PassportStampStyleItem[]
  err?: string
}

export interface PassportSwitchRelayResponse {
  ok: boolean
  idx: number
  async: boolean
  error?: string
}

export interface PassportRollProfile {
  callsign: string
  freqMhz?: string
  freqHz?: number | null
  device?: string
  qth?: string
  grid?: string
}
