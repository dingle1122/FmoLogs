# FMO Passport 设备 API 文档

本文档整理自 FMO Passport 设备 Web 页面（示例地址 `http://192.168.2.38`）及其内嵌点名台页面（`https://fmo.simy.live/roll/?embed=1&tab=doc`），并结合设备只读接口实测结果补充字段说明与示例。

> 设备端行为以固件实现为准；当前设备 API 未做本机鉴权，执行写操作前请确认连接的是自己的设备。

## 1. 基础信息

- **协议与格式**：HTTP/1.1 + JSON（`Content-Type: application/json; charset=utf-8`）
- **基础地址**：`http://{host}`（例如 `http://192.168.2.38`）
- **缓存控制**：设备响应均带 `Cache-Control: no-store`
- **CORS 响应头**（实测 `GET /api/info`）：
  - `Access-Control-Allow-Origin: *`
  - `Access-Control-Allow-Private-Network: true`
  - `Access-Control-Allow-Methods: GET, OPTIONS`
  - `Access-Control-Allow-Headers: *`
  - `Access-Control-Max-Age: 86400`
- **连接约束**：设备在点名模式下仅预留极少并发连接（页面源码注明仅留 1 个 socket），**请使用短连接轮询，切勿使用长连接或并发高频请求**。

### 接口一览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/roll?since=N` | 增量获取语音事件流 |
| `GET` | `/api/mute` | 获取当前禁言名单 |
| `POST` | `/api/mute` | 新增或移除禁言呼号 |
| `GET` | `/api/info` | 获取本机信息与中继列表 |
| `GET` | `/api/stamps?off=&lim=` | 分页获取章册清单（按呼号去重） |
| `POST` | `/api/relay` | 异步切换当前中继 |

---

## 2. 语音事件流：`GET /api/roll`

增量返回设备环形缓冲中序号 `s > since` 的语音事件。建议 **1 秒轮询一次**，勿用长连接。

### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `since` | integer | 建议传入 | 仅返回 `s > since` 的事件。传 `0` 可获取当前缓冲内全部事件；传超大值（如 `999999999`）可用于初始化对齐基线（仅拿当前 `seq` 和 `now`，不拉历史事件） |

### 响应格式

```json
{
  "now": 3003996,
  "seq": 292,
  "evt": [
    {
      "s": 277,
      "c": "BG2IKH",
      "t": 2929460,
      "f": "438.500",
      "r": "Passport，摩",
      "a": "吉林-长春 555m"
    }
  ]
}
```

#### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `now` | number | 设备单调时钟（uptime，单位：毫秒） |
| `seq` | number | 设备当前最新事件序号 |
| `evt` | array | 满足 `s > since` 的语音事件数组 |

#### `evt[]` 事件字段

| 字段 | 类型 | 必现 | 说明 |
| --- | --- | --- | --- |
| `s` | number | 是 | 事件序号，单调递增（设备重启后会重置） |
| `c` | string | 是 | 发言者呼号 |
| `t` | number | 是 | 设备收到该呼号语音的时刻（设备单调时钟，单位：毫秒） |
| `f` | string | 否 | 频率（MHz 字符串，如 `"145.550"`、`"438.500"`） |
| `r` | string | 否 | 设备/机型名称（如 `"FT-5DR"`） |
| `a` | string | 否 | QTH 位置信息（注意：设备广播的 `ANT`/`a` 字段语义为 QTH 位置，而非天线） |

### 客户端处理建议（参考官方点名台实现）

1. **基线对齐**：开始记录前先请求 `GET /api/roll?since=999999999`，以返回的 `seq` 作为初始 `since`，避免把历史缓冲误计入当前会话。
2. **时间换算**：通过请求往返中点估算时钟偏移 `offset = Date.now() - (t1 - t0) / 2 - now`（可取最近 8 次中位数），事件本地墙钟时间约为 `offset + evt.t`。
3. **设备重启检测**：若返回 `j.seq < since` 或 `j.now < lastNow - 500`，说明设备已重启，应清空偏移缓存并将 `since` 重置为新的 `j.seq`。
4. **画像字段补齐**：对方首次发言时可能尚未发送 BEACON（对方说满 3 秒才会顺带发一条，且自身有 15 分钟节流），`f`/`r`/`a` 可能缺失；后续事件带出时按「非空才覆盖」补齐。

---

## 3. 禁言名单：`GET / POST /api/mute`

对应官方持久禁言名单（`FMO/REGU/MUTELIST`）。`GET` 查看当前名单，`POST` 执行增删；写操作会转发到网络服务，按角色权限裁决。官方名单持久有效，不会自动到期，需手动解禁。

### 3.1 查询禁言名单：`GET /api/mute`

#### 响应示例

```json
{
  "items": [
    {
      "call": "BG1ABC"
    }
  ]
}
```

无禁言记录时返回 `{"items":[]}`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `items` | array | 禁言条目列表 |
| `items[].call` | string | 禁言呼号（裸号） |

### 3.2 新增 / 移除禁言：`POST /api/mute`

#### 请求头

`Content-Type: application/json`

#### 请求体

```json
{
  "op": "add",
  "call": "BG1ABC"
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `op` | string | 是 | 操作类型：`"add"`（加入禁言）或 `"del"`（解除禁言） |
| `call` | string | 是 | 目标呼号（建议使用归一化后的裸号） |

#### 响应示例

```json
{
  "ok": true
}
```

失败时通常返回 `{"ok": false, "error": "..."}`（或非 2xx HTTP 状态码）。

#### 呼号归一化与校验规则（参考官方前端）

- 转大写并去除首尾空白
- 剥离前缀 `P-` / `P.`
- 剥离点号后缀（如 `.R`）与 `-SSID`（如 `-1` ~ `-99`）
- 校验：长度 3~7 位，仅含 `A-Z` 和 `0-9`，至少 2 个字母和 1 个数字（数字开头时至少 2 个数字），且必须以字母结尾

---

## 4. 本机与中继信息：`GET /api/info`

返回本机呼号、网格、当前连接中继、在线人数及完整中继列表。

### 响应示例（实测）

```json
{
  "call": "BH5HSJ",
  "grid": "PM00bd",
  "relay": "甘肃御花园",
  "online": 41,
  "peak": 450,
  "relays": [
    {
      "n": "PASSPORT官方",
      "c": "BI4TES",
      "on": 0,
      "fav": 1,
      "off": 1,
      "own": 0,
      "can": 1
    },
    {
      "n": "甘肃御花园",
      "c": "BG9JQD",
      "on": 39,
      "fav": 1,
      "off": 0,
      "own": 0,
      "can": 1
    }
  ]
}
```

#### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `call` | string | 本机呼号 |
| `grid` | string | 本机梅登黑德网格（如 `"PM00bd"`） |
| `relay` | string | 当前连接的中继名称 |
| `online` | number | 当前中继在线人数 |
| `peak` | number | 峰值在线人数 |
| `relays` | array | 中继列表（数组下标即 `POST /api/relay` 的 `idx`） |

#### `relays[]` 中继字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `n` | string | 中继名称 |
| `c` | string | 中继呼号 |
| `on` | number | 该中继当前在线人数 |
| `fav` | number | 标志位（`0`/`1`，固件未公开正式语义，暂不直接等同于收藏） |
| `off` | number | 标志位（`0`/`1`，固件未公开正式语义，实测官方中继为 `1`） |
| `own` | number | 标志位（`0`/`1`，固件未公开正式语义） |
| `can` | number | 是否可连接（仅 `can === 1` 时允许通过 `POST /api/relay` 切换） |

> 注意：实测部分较长的中继名称末尾可能存在定长字节截断导致的无效 UTF-8 替换字符（`U+FFFD`），客户端解析 JSON 时应做好容错（例如使用 UTF-8 宽松解码）。

---

## 5. 章册清单：`GET /api/stamps`

按呼号去重分页返回章册记录。

### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `off` | integer | 是 | 偏移量，从 `0` 开始 |
| `lim` | integer | 是 | 每页条数，最大 `32`（`lim <= 32`） |

### 响应示例（实测）

```json
{
  "total": 12,
  "page": [
    {
      "c": "BG5JAH",
      "t": 2,
      "f": 1795449600,
      "l": 1795526760
    },
    {
      "c": "BG3HIT",
      "t": 1,
      "f": 1795449600,
      "l": 1795526940
    }
  ]
}
```

#### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `total` | number | 去重后的总呼号数量 |
| `page` | array | 当前页条目列表 |

#### `page[]` 条目字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `c` | string | 呼号 |
| `t` | number | 次数（印章/通联计数） |
| `f` | number | 首次时间戳（Unix 秒） |
| `l` | number | 最近时间戳（Unix 秒） |

> 注意：当 `total > 0` 但 `page` 为空数组时，表示设备端数据尚未就绪，客户端应稍后重试。

---

## 6. 切换中继：`POST /api/relay`

异步切换设备当前连接的中继。切换过程中语音会中断数秒。

### 请求头

`Content-Type: application/json`

### 请求体

```json
{
  "idx": 0
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `idx` | integer | 是 | 目标中继在 `GET /api/info` 返回的 `relays` 数组中的下标（需满足 `relays[idx].can === 1`） |

### 响应示例

```json
{
  "ok": true,
  "idx": 0,
  "async": true
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 请求是否已被设备接受 |
| `idx` | number | 受理的中继下标 |
| `async` | boolean | 固定为 `true`，表示异步执行，需回查 `GET /api/info` 确认 `relay` 已切换 |

---

## 7. 附录：设备 Web 壳页与桥接机制

访问 `http://{host}/` 时，设备返回一个轻量 HTML 壳页，内嵌 `https://fmo.simy.live/roll/?embed=1&tab=doc` 的 `<iframe>`，并通过 `window.postMessage` 将子页面的 `/api/*` 请求代理到设备同源 HTTP 接口：

- 子页 -> 父页：`{ type: "fmo-api-req", id, path, method, body }`
- 父页 -> 子页：`{ type: "fmo-api-res", id, ok, status, body, error }`

原生客户端（如 Tauri / Android / 后端服务）或局域网同源/允许跨域的前端可直接请求 `http://{host}/api/*`，无需经过该 iframe 桥接。
