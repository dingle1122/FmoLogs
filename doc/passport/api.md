# FMO Passport 设备 API 文档

本文档仅整理 FMO Passport 设备在 **API 模式** 下提供的本地接口，以及设备依赖的 **在线（云端）接口信息**。

> **最近核对（2026-12-21，参考官方 API 模式文档页（`https://fmo.simy.live/roll/?embed=1&tab=doc`）与云端实测接口）**：
> - API 模式仅保留 `/api/roll`、`/api/qso`、`/api/info`、`/api/stamps`、`/api/relay` 五个接口。
> - `/api/info` 已包含本机 `uid`（护照编号）。
> - `/api/stamps` 在 `off=0` 首页新增全量 `style` 字段（「裸呼号 → 印章编号」映射），客户端可直接用设备下发的章号拼章图，无需再通过后台网页模式导出。
> - 原 `/api/mute` 已于 2026-12-14 下线；`/api/dump` 属于后台网页设置模式，不属于 API 模式接口。
> - 设备本地 API 均未做本机鉴权，执行写操作前请确认连接的是自己的设备；设备端行为以固件实现为准。

---

# 第一部分：API 模式接口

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
- **连接约束**：设备在 API 模式下仅预留极少并发连接（页面源码注明仅留 1 个 socket），**请使用短连接轮询，切勿使用长连接或并发高频请求**。

### 接口一览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/roll?since=N` | 增量获取语音事件流 |
| `GET` | `/api/qso?since=N` | 增量获取盖章事件流（对方章号与 QSO 寄语） |
| `GET` | `/api/info` | 获取本机信息、在线人数与中继列表 |
| `GET` | `/api/stamps?off=&lim=` | 分页获取章册清单（按呼号去重），首页带全量印章样式映射 |
| `POST` | `/api/relay` | 异步切换当前中继 |

---

## 2. 语音事件流：`GET /api/roll`

增量返回设备环形缓冲中序号 `s > since` 的语音事件。建议 **1 秒轮询一次**，勿用长连接。

### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `since` | integer | 建议传入 | 仅返回 `s > since` 的事件。传 `0` 可获取当前缓冲内全部事件；传超大值（如 `999999999`）可用于初始化对齐基线（仅拿当前 `seq` 和 `now`，不拉历史事件） |

### 响应格式（实测）

```json
{
  "now": 487036,
  "seq": 22,
  "evt": [
    {
      "s": 7,
      "c": "BA3GG",
      "t": 398641,
      "f": "145.100",
      "r": "Huawei Rflink",
      "a": "songjiang 20m",
      "g": "PM01OA"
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
| `g` | string | 否 | 发言者梅登黑德网格（如 `"PM01OA"`、`"PN23QW"`） |

### 客户端处理建议（参考官方点名台实现）

1. **基线对齐**：开始记录前先请求 `GET /api/roll?since=999999999`，以返回的 `seq` 作为初始 `since`，避免把历史缓冲误计入当前会话。
2. **时间换算**：通过请求往返中点估算时钟偏移 `offset = Date.now() - (t1 - t0) / 2 - now`（可取最近 8 次中位数），事件本地墙钟时间约为 `offset + evt.t`。
3. **设备重启检测**：若返回 `j.seq < since` 或 `j.now < lastNow - 500`，说明设备已重启，应清空偏移缓存并将 `since` 重置为新的 `j.seq`。
4. **画像字段补齐**：对方首次发言时可能尚未发送 BEACON（对方说满 3 秒才会顺带发一条，且自身有 15 分钟节流），`f`/`r`/`a`/`g` 可能缺失；后续事件带出时按「非空才覆盖」补齐。

---

## 3. 盖章事件流：`GET /api/qso`

每次成功落印产生一条记录，增量返回设备环形缓冲中序号 `s > since` 的盖章事件。响应头与 CORS 策略同 `/api/roll`。

### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `since` | integer | 建议传入 | 仅返回 `s > since` 的盖章事件。传 `0` 可获取当前缓冲内全部盖章事件；传超大值（如 `999999999`）可用于对齐基线 |

### 响应格式

```json
{
  "now": 123456,
  "seq": 5,
  "evt": [
    {
      "s": 5,
      "c": "BG1ABC",
      "t": 123000,
      "st": "A002",
      "b": "73, good QSO"
    }
  ]
}
```

无盖章事件时返回 `{"now": 518721, "seq": 0, "evt": []}`（实测）。

#### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `now` | number | 设备单调时钟（uptime，单位：毫秒） |
| `seq` | number | 设备当前最新盖章事件序号 |
| `evt` | array | 满足 `s > since` 的盖章事件数组 |

#### `evt[]` 事件字段

| 字段 | 类型 | 必现 | 说明 |
| --- | --- | --- | --- |
| `s` | number | 是 | 盖章事件序号，单调递增（设备重启后会重置） |
| `c` | string | 是 | 对方呼号 |
| `t` | number | 是 | 落印时刻（设备单调时钟，单位：毫秒） |
| `st` | string | 否 | 对方印章编号（如内置几何章 `G001`~`G012` 或云端发行章 `P001`/`C040`/`A002`） |
| `b` | string | 否 | 盖章时定格的 QSO 寄语（如 `"73, good QSO"`） |

---

## 4. 本机与中继信息：`GET /api/info`

返回本机呼号、网格、本机 uid、当前连接中继、在线人数及完整中继列表。

### 响应示例（实测）

```json
{
  "call": "BH5HSJ",
  "grid": "PM00bd",
  "uid": 1845,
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
| `uid` | number | 本机护照编号（页面显示为 `No.xxxx`；未分配/老固件可能为 `0` 或缺失） |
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
| `fav` | number | 标志位（`0`/`1`，固件未正式声明语义，实测不直接等同于收藏） |
| `off` | number | 标志位（`0`/`1`，实测官方中继为 `1`，固件 API 文档未正式声明语义） |
| `own` | number | 标志位（`0`/`1`，固件 API 文档未正式声明语义） |
| `can` | number | 是否可连接（仅 `can === 1` 时允许通过 `POST /api/relay` 切换） |

> 注意：实测部分较长的中继名称末尾可能存在定长字节截断导致的无效 UTF-8 替换字符（`U+FFFD`），客户端解析 JSON 时应做好容错（例如使用 UTF-8 宽松解码）。

---

## 5. 章册清单与印章样式：`GET /api/stamps`

按呼号去重分页返回章册记录；首页（`off=0`）还会带出设备保存的全量对端印章样式映射 `style`。

### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `off` | integer | 是 | 偏移量，从 `0` 开始 |
| `lim` | integer | 是 | 每页条数，最大 `32`（`lim <= 32`） |

### 响应示例（实测 + 官方文档）

```json
{
  "total": 12,
  "page": [
    {
      "c": "BG5JAH",
      "t": 2,
      "f": 1795449600,
      "l": 1795526760
    }
  ],
  "style": [
    {
      "c": "BG5JAH",
      "id": "P001"
    },
    {
      "c": "BG3HIT",
      "id": "G008"
    }
  ]
}
```

#### 顶层字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `total` | number | 去重后的总呼号数量 |
| `page` | array | 当前页条目列表 |
| `style` | array | 可选，仅 `off=0` 时带出；全量「裸呼号 → 印章编号」映射，客户端可按 `c` 对齐直接拼章图 |

#### `page[]` 条目字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `c` | string | 呼号 |
| `t` | number | 次数（印章/通联计数） |
| `f` | number | 首次时间戳（Unix 秒） |
| `l` | number | 最近时间戳（Unix 秒） |

#### `style[]` 条目字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `c` | string | 对方裸呼号（如 `BG1ABC`，不带 `P-` 前缀或 SSID） |
| `id` | string | 对方印章样式 ID（内置 `G001`~`G012` 或云端发行章如 `P001`/`C040`/`A002`） |

> 注意：
> - 当 `total > 0` 但 `page` 为空数组时，表示设备端数据尚未就绪，客户端应稍后重试。
> - `style` 为设备权威数据，仅首页下发；客户端应在每次全量刷新时「整份覆盖」本地样式映射。老固件可能不返回 `style`，此时可回退到盖章事件流 `GET /api/qso` 的 `st` 字段或在线接口补齐。
> - 客户端按 `style[].c` 对齐后，可直接拼接 `https://fmo.simy.live/stamp/img/{id}.png`（官方值守台对缺失映射的呼号统一回退 `P001`，不逐台反查云端）。
> - 实时落印事件中的 `st` 仍由 `GET /api/qso` 推送；`/api/stamps` 的 `style` 用于章册/历史发言等全量展示。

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

## 7. 附录：API 模式 Web 壳页与桥接机制

在 API 模式下访问 `http://{host}/` 时，设备返回一个轻量 HTML 壳页，内嵌 `https://fmo.simy.live/roll/?embed=1&tab=doc` 的 `<iframe>`（支持的 `tab` 参数：`doc` 为 API 文档［默认］、`roll` 为点名台、`dock` 为值守台、`mute` 为管理工作台·最近发言），并通过 `window.postMessage` 将子页面的 `/api/*` 请求代理到设备同源 HTTP 接口：

- 子页 -> 父页：`{ type: "fmo-api-req", id, path, method, body }`
- 父页 -> 子页：`{ type: "fmo-api-res", id, ok, status, body, error }`

原生客户端（如 Tauri / Android / 后端服务）或局域网同源/允许跨域的前端可直接请求 `http://{host}/api/*`，无需经过该 iframe 桥接。

---

# 第二部分：在线接口信息（云端服务）

## 1. 印章 ID 规则

**设备端本身不提供返回印章图片二进制的本地接口**，仅返回印章 ID（或页面内联 SVG）。实际展示印章时，按 ID 类型区分渲染方式：

| ID 格式 | 类别 | 生成与渲染方式 |
| --- | --- | --- |
| `G001` ~ `G012` | 内置基础几何章 | 固件内置的 12 款免费印章，不走图片 URL，由客户端使用内置 SVG 绘制（默认色 `#FF7A1A`） |
| `Pxxx`（如 `P001`） | 云端公共发行章 | 官方云端统一发行（免费可用），图片从云端拉取 |
| `Cxxx` / `Axxx` 等 | 云端增值 / 专属章 | 云端发行或用户上传审核后分配编号，图片从云端拉取 |

### 获取印章 ID 的入口

1. **实时盖章事件**：`GET /api/qso?since=N`，读取 `evt[]` 中的 `st` 与 `b`。
2. **章册全量样式**：`GET /api/stamps?off=0&lim=32`，读取 `style[]` 中的 `{ "c": "呼号", "id": "印章ID" }`。
3. **本机可用发行章 / 专属章**：调用在线接口 `GET https://fmo.simy.live/stamp/entitle?call={呼号}` 获取 `stamps[].id` 与 `stamps[].img`。

## 2. 云端印章图片：`GET https://fmo.simy.live/stamp/img/{id}`

对于非 `G001`~`G012` 的所有印章 ID，可通过官方云端接口按印章编号获取 PNG 图片（不带 `.png` 后缀与带 `.png` 后缀均可，实测返回一致图片内容与 `ETag`）：

```text
GET https://fmo.simy.live/stamp/img/{id}
GET https://fmo.simy.live/stamp/img/{id}.png
```

- **路径参数 `{id}`**：印章编号（如 `P001`、`C040`、`A002`），实测不区分大小写（`p001` 与 `P001` 返回相同图片）。
- **可选查询参数**：`?v={rev}`（传入版本号以破除缓存，或直接使用 `/stamp/entitle` 返回的 `stamps[].img` 地址）。
- **响应说明（实测）**：
  - 成功：`HTTP 200`，响应头包含 `Content-Type: image/png`、`ETag`、`Cache-Control: no-cache`、`Access-Control-Allow-Origin: *`。
  - 不存在（含仅内置 SVG 渲染的 `G001`~`G012`）：`HTTP 404`，返回 `{"error": "not found"}`（`Content-Type: application/json; charset=utf-8`）。
  - 方法限制：仅支持 `GET`，`HEAD` 请求会返回 `HTTP 501`。

## 3. 云端印章授权/专属章查询：`GET https://fmo.simy.live/stamp/entitle?call={呼号}`

返回该呼号名下可用的云端印章信息，常用于客户端推断对方当前使用的代表章：

```text
GET https://fmo.simy.live/stamp/entitle?call=BH5HSJ
```

响应示意（实测，响应头包含 `Content-Type: application/json; charset=utf-8`、`Access-Control-Allow-Origin: *`）：

```json
{
  "ok": true,
  "call": "BH5HSJ",
  "stamps": [
    {
      "id": "P001",
      "why": "all",
      "img": "https://fmo.simy.live/stamp/img/P001.png?v=0",
      "exp": 0,
      "note": ""
    }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 请求是否成功 |
| `call` | string | 查询的目标呼号 |
| `stamps[].id` | string | 印章编号 |
| `stamps[].why` | string | 来源类别，常见 `call`（专属）/ `award`（活动）/ `all`（公共） |
| `stamps[].img` | string | 云端图片地址（带缓存版本参数） |
| `stamps[].exp` | number | 过期时间（如适用） |
| `stamps[].note` | string | 备注（如适用） |

## 4. 护照广场 / 云端榜单：`GET https://fmo.simy.live/stamp/plaza?embed=1`

官方 API 模式值守台会直接拉取该 HTML 页面并解析内嵌脚本中的以下数据结构：

- `var SNAP = { ts, periods, boards, sty, totals }`：榜单快照与呼号样式表。其中 `sty[call]` 为 `[stampId, inkColor, kind]` 三元组：
  - `kind = 0`：内置基础几何章 `G001`~`G012`（使用内联 SVG 渲染）
  - `kind = 1`：A8 蒙版上色 PNG（`https://fmo.simy.live/stamp/img/{id}.png` 作为 mask，`inkColor` 上色）
  - `kind = 2`：全彩 PNG（直接使用 `https://fmo.simy.live/stamp/img/{id}.png`）
- `var SVG = [...]`：与 `G001`~`G012` 对应的 12 段内联 SVG 图形定义。

## 5. 其他官方页面与在线入口

| 地址 | 用途 |
| --- | --- |
| `https://fmo.simy.live/roll/?embed=1&tab={doc\|roll\|dock\|mute}` | API 模式在线前端（API 文档 / 点名台 / 值守台 / 最近发言，由设备壳页内嵌） |
| `https://fmo.simy.live/stamp/plaza?embed=1` | 护照广场与云端榜单页（含 `SNAP` 榜单与 `SVG` 几何章定义） |
| `https://fmo.simy.live/qsl/?embed=1&call={call}&pk={pubkey}` | QSL 卡片交换页 |
| `https://fmo.simy.live/ca/status?pk={pubkey}` | 云端 CA 证书状态查询（必填 `pk`，缺参实测返回 `HTTP 400 {"error":"missing pk"}`） |
| `https://fmo.simy.live/ca/crl/root-9610001.json` | Root CA 证书吊销列表（JSON，`Access-Control-Allow-Origin: *`） |
| `https://fmo.simy.live/fw/beep/list.json` | 结束信令音自定义音色清单（JSON，`Access-Control-Allow-Origin: *`，`Cache-Control: no-store`，结构 `{ "<id>": { "n": "名称", "s": "all"\|"call", "c"?: ["呼号"] } }`） |

> 在线接口的可用性、字段和地址由官方云端决定；客户端应做好超时、404 与异常降级处理。
