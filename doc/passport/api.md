# FMO Passport 设备 API 文档

本文档整理自 FMO Passport 设备（示例地址 `http://192.168.2.38`）在两种运行模式下的 Web 页面源码与只读接口实测结果：

- **第一部分：点名模式接口（Roll / 点名台模式）**：设备处于点名模式时提供的轻量轮询与控制接口，以及内嵌点名台（`https://fmo.simy.live/roll/?embed=1&tab=doc`）的桥接协议。
- **第二部分：后台网页接口（设备设置 / Web 管理后台模式）**：设备处于设置后台模式时提供的配置、证书、固件升级、数据导出及页面接口（基于固件 `(内测)0.6.39` 实测整理）。

> **模式隔离说明**：两套接口由设备在不同模式下分别挂载，**不会同时可用**。实测在后台网页设置模式下请求 `/api/info`、`/api/roll`、`/api/qso`、`/api/stamps`、`/api/mute` 会直接断开连接（空响应）。
>
> 设备端行为以固件实现为准；当前设备本地 API 均未做本机鉴权，执行写操作前请确认连接的是自己的设备。

---

# 第一部分：点名模式接口（Roll / 点名台）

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
| `GET` | `/api/qso?since=N` | 增量获取盖章事件流（对方章号与 QSO 寄语） |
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

## 4. 禁言名单：`GET / POST /api/mute`

对应官方持久禁言名单（`FMO/REGU/MUTELIST`）。`GET` 查看当前名单，`POST` 执行增删；写操作会转发到网络服务，按角色权限裁决。官方名单持久有效，不会自动到期，需手动解禁。

### 4.1 查询禁言名单：`GET /api/mute`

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

### 4.2 新增 / 移除禁言：`POST /api/mute`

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

## 5. 本机与中继信息：`GET /api/info`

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

## 6. 章册清单：`GET /api/stamps`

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

> 注意：
> - 当 `total > 0` 但 `page` 为空数组时，表示设备端数据尚未就绪，客户端应稍后重试。
> - 对方印章编号不在本接口返回，而是由点名模式盖章事件流 `GET /api/qso` 的 `st` 字段实时推送（或通过后台网页模式 `GET /api/dump?what=style` 一次性导出）。

---

## 7. 切换中继：`POST /api/relay`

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

## 8. 附录：点名模式 Web 壳页与桥接机制

在点名模式下访问 `http://{host}/` 时，设备返回一个轻量 HTML 壳页，内嵌 `https://fmo.simy.live/roll/?embed=1&tab=doc` 的 `<iframe>`，并通过 `window.postMessage` 将子页面的 `/api/*` 请求代理到设备同源 HTTP 接口：

- 子页 -> 父页：`{ type: "fmo-api-req", id, path, method, body }`
- 父页 -> 子页：`{ type: "fmo-api-res", id, ok, status, body, error }`

原生客户端（如 Tauri / Android / 后端服务）或局域网同源/允许跨域的前端可直接请求 `http://{host}/api/*`，无需经过该 iframe 桥接。

---

# 第二部分：后台网页接口（设备设置 / Web 管理后台）

当设备进入设置后台模式时，访问 `http://{host}/` 会展示「FMO Passport 设置」网页，并提供一组面向设备配置、证书管理、数据导出与 OTA 升级的本地 HTTP 接口。

## 1. 基础信息与接口一览

- **基础地址**：`http://{host}`（例如 `http://192.168.2.38`）
- **响应格式**：
  - JSON 数据接口返回 `application/json`（部分带 `; charset=utf-8`），通常含 `Cache-Control: no-store`
  - 表单提交接口使用 `application/x-www-form-urlencoded`
  - 二进制/文本直传接口（`/cred`、`/ent`、`/fw/upload`）直接提交原始请求体
- **CORS 说明**：实测仅 `GET /api/pubkey` 返回 `Access-Control-Allow-Origin: *`，其余后台接口未附带 CORS 响应头，浏览器跨域直接调用会受同源策略限制（原生客户端或同源页面不受限）。

### 1.1 JSON 数据接口一览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/pubkey` | 获取本机公钥、证书呼号与证书指纹 |
| `GET` | `/api/dump?what=qso\|style` | 导出本机 QSO 通联清单或收集到的印章样式列表 |
| `GET` | `/api/wifi_scan` | 扫描附近 WiFi 热点列表 |
| `GET` | `/api/beep/list` | 查询当前生效的结束信令音 ID |
| `POST` | `/api/beep` | 切换/下载结束信令音 |
| `GET` | `/api/gallery/remote` | 获取设备缓存的云端发行章列表 |
| `POST` | `/api/gallery/sync` | 触发设备向云端同步发行章列表 |

### 1.2 配置、证书与固件操作接口一览

| 方法 | 路径 | 请求体类型 | 用途 |
| --- | --- | --- | --- |
| `POST` | `/save` | `application/x-www-form-urlencoded` | 保存设备核心配置并重启设备 |
| `POST` | `/wifi_add` | `application/x-www-form-urlencoded` | 添加或更新已保存 WiFi 并重启生效 |
| `GET` | `/wifi_del?i=N` | — | 按索引删除已保存的 WiFi |
| `POST` | `/dns` | `application/x-www-form-urlencoded` | 保存主/备自定义 DNS |
| `POST` | `/server` | `application/x-www-form-urlencoded` | 保存自建中继服务器配置或导入中继报文 |
| `POST` | `/cred` | 原始二进制字节流 | 导入云端签发的设备证书 |
| `POST` | `/ent` | 纯文本 | 写入增值授权令牌或传 `clear` 清除授权 |
| `POST` | `/fw/upload?ch=beta\|stable` | `application/octet-stream` | 上传固件二进制镜像执行 OTA 升级并重启 |

### 1.3 后台网页与静态资源一览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/` | 设备设置首页（状态展示、WiFi/DNS、设备配置、印章/信令音/大卡配色、固件更新） |
| `GET` | `/cred` | 设备身份与证书管理页 |
| `GET` | `/server` | 自建中继服务器配置页 |
| `GET` | `/bi4tes.json` | 下载 FMO Passport Root CA 根证书（JSON 附件） |
| `GET` | `/passport` | 我的护照页（支持 `?call=呼号` 查找与 `?p=页码` 前端分页） |
| `GET` | `/peers` | 护照广场壳页（内嵌 `https://fmo.simy.live/stamp/plaza?embed=1`） |
| `GET` | `/qsl` | QSL 卡片交换壳页（内嵌 `https://fmo.simy.live/qsl/?embed=1&call=...&pk=...`） |

---

## 2. JSON 数据接口详情

### 2.1 设备公钥与证书摘要：`GET /api/pubkey`

返回设备 Ed25519 公钥及当前已导入证书的呼号与指纹。响应头包含 `Access-Control-Allow-Origin: *`。

#### 响应示例（实测）

```json
{
  "pubkey": "s8ArMyZlmijM7wTy6pxU41TpBBGnLpSUf2BSbrLgwOc",
  "certCall": "P-BH5HSJ",
  "fingerprint": "EarNxs68wf5fyPo5xy3BDIawGe2k8Zr0x19PwXsPrsw"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `pubkey` | string | 设备公钥（Base64URL 编码） |
| `certCall` | string | 证书绑定的呼号（带 `P-` 前缀） |
| `fingerprint` | string | 当前证书指纹（未导入证书时可能为空或占位符） |

---

### 2.2 导出通联记录与印章样式：`GET /api/dump`

一次性导出本机保存的 QSO 统计或收到的印章样式列表。`/qsl` 页面通过本接口获取通联名单并传递给云端 QSL 交换页面。

#### 请求参数（Query）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `what` | string | 是 | 导出内容类型，仅支持 `"qso"` 或 `"style"` |

缺参或传入非法值时返回 `HTTP 400 Bad Request`：

```json
{
  "ok": false,
  "err": "need what=qso|style"
}
```

#### 响应示例：`GET /api/dump?what=qso`（实测）

```json
{
  "ok": true,
  "v": 1,
  "call": "BH5HSJ",
  "qso": [
    {
      "c": "BG5JAH",
      "f": 1795449600,
      "l": 1795526760,
      "n": 2
    },
    {
      "c": "BG3HIT",
      "f": 1795449600,
      "l": 1795526940,
      "n": 1
    }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 是否成功 |
| `v` | number | 数据格式版本号（当前为 `1`） |
| `call` | string | 本机呼号 |
| `qso` | array | 按呼号聚合的通联记录数组 |
| `qso[].c` | string | 对方呼号 |
| `qso[].f` | number | 首次时间戳（Unix 秒） |
| `qso[].l` | number | 最近时间戳（Unix 秒） |
| `qso[].n` | number | 通联/印章次数（与点名模式 `/api/stamps` 中的 `t` 对应） |

#### 响应示例：`GET /api/dump?what=style`（实测）

```json
{
  "ok": true,
  "v": 1,
  "call": "BH5HSJ",
  "style": [
    {
      "c": "BG4LYF",
      "id": "C040"
    },
    {
      "c": "BG9JQD",
      "id": "G008"
    }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `style` | array | 收集到的印章样式记录数组（同一呼号可能有多条不同印章 ID） |
| `style[].c` | string | 对方呼号 |
| `style[].id` | string | 印章样式 ID（如基础章 `G001`~`G012`、公共章 `Pxxx`、发行/专属章 `Cxxx`/`Axxx`） |

---

### 2.3 扫描附近 WiFi：`GET /api/wifi_scan`

触发设备执行一次周边 WiFi 扫描并返回热点数组。扫描耗时约 **1~3 秒**，期间设备 Web 服务会短暂停顿。

#### 响应示例（实测结构）

```json
[
  {
    "s": "Xiaomi_CEAC",
    "r": -51,
    "e": 1
  },
  {
    "s": "OpenWiFi",
    "r": -88,
    "e": 0
  }
]
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `s` | string | WiFi 名称（SSID），列表中可能存在同名多 BSSID 条目，前端按信号强度去重 |
| `r` | number | 信号强度 RSSI（dBm，负数，越大信号越强） |
| `e` | number | 是否加密（`1` = 加密，`0` = 开放网络） |

> 当设备正在执行 OTA 升级时，本接口返回带 `err` 字段的 JSON 对象（如 `{"err":"..."}`），此时不允许扫描。

---

### 2.4 结束信令音：`GET /api/beep/list` 与 `POST /api/beep`

#### 查询当前信令音：`GET /api/beep/list`

```json
{
  "current": 0
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `current` | number | 当前生效的信令音 ID；`0` 表示内置双音（默认），正整数表示自定义音色 ID（音色清单由云端 `https://fmo.simy.live/fw/beep/list.json` 提供） |

#### 切换 / 下载信令音：`POST /api/beep`

- **请求头**：`Content-Type: application/x-www-form-urlencoded`
- **请求体**：`id={number}`（`0` 切回内置双音；正整数则由设备从云端下载对应音色并在下次发射结束时生效）
- **响应示例**：

```json
{
  "ok": true,
  "current": 0
}
```

---

### 2.5 云端发行章缓存与同步：`GET /api/gallery/remote` 与 `POST /api/gallery/sync`

#### 查询缓存的发行章列表：`GET /api/gallery/remote`

```json
{
  "ok": true,
  "known": true,
  "mine": ["P001"],
  "mrev": [699819383],
  "pub": ["P001"],
  "prev": [699819383]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 请求是否成功 |
| `known` | boolean | 设备是否已从云端拉取过发行章列表 |
| `mine` | string[] | 本呼号可用发行章 ID 列表（开通增值后使用） |
| `mrev` | number[] | 与 `mine` 一一对应的图片版本号（拼接 `?v=` 破除缓存） |
| `pub` | string[] | 公共发行章 ID 列表（未开通增值时使用） |
| `prev` | number[] | 与 `pub` 一一对应的图片版本号 |

#### 触发云端同步：`POST /api/gallery/sync`

无请求体。向设备发起一次异步刷新，随后可间隔约 `300ms` 轮询 `GET /api/gallery/remote`（官方前端最多轮询 7 次）直到列表快照变化。

---

## 3. 配置、证书与固件操作接口详情

### 3.1 保存设备配置并重启：`POST /save`

- **请求头**：`Content-Type: application/x-www-form-urlencoded`
- **副作用**：保存成功后设备会**立即重启**（约 10 秒后恢复访问）。

| 表单字段 | 类型 / 格式 | 必填 | 说明 |
| --- | --- | --- | --- |
| `locked` | `"0"` \| `"1"` | 是 | 表单锁定标记（正常编辑为 `"0"`） |
| `call` | string（最长 7） | 是 | 裸呼号（不含 `-N` 后缀，自动大写） |
| `ssid` | `"1"` ~ `"15"` | 是 | APRS SSID 后缀（对应 `-1` ~ `-15`） |
| `grid` | string（6 位） | 是 | Maidenhead 6 位网格（如 `PM00bd`） |
| `bcn_comment` | string（最多 63 字节） | 否 | 个性化消息 / APRS 位置包自由文字 / QSO 祝语（UTF-8 按字节截断，留空不发） |
| `beacon_freq` | string（最长 9） | 否 | 常用守听频率（MHz，仅数字和英文句点，如 `439.750`） |
| `beacon_rig` | string（最长 42） | 否 | 设备型号（RIG，留空不发送） |
| `beacon_ant` | string（最多 23 字节） | 否 | QTH 位置（不能含双引号，留空不发送） |
| `beacon_h` | integer（最长 4 位） | 否 | 天线高度（米），`0` 或留空表示不发送 |
| `sty` | string | 否 | 选中的印章样式 ID（内置 `G001`~`G012` 或发行章 ID 如 `P001`） |
| `ccol` | `#RRGGBB` | 否 | 大卡底色（十六进制 RGB，设备端按 RGB565 量化，默认 `#FF7918`） |
| `cink` | `#RRGGBB` | 否 | 大卡文字色（需增值授权方可生效，默认 `#FFFFFF`） |
| `cink_auto` | `"1"` \| `"0"` | 否 | 文字色是否自动取对比色（`"1"` = 自动，`"0"` = 手动使用 `cink`） |

---

### 3.2 WiFi 与 DNS 管理

#### 添加 / 更新 WiFi：`POST /wifi_add`

- **请求头**：`Content-Type: application/x-www-form-urlencoded`
- **副作用**：最多保存 5 个 WiFi；重复添加同一 SSID 仅更新密码；**添加后设备重启生效**。

| 表单字段 | 说明 |
| --- | --- |
| `ssid` | WiFi 名称（最长 32 字符） |
| `pass` | WiFi 密码（最长 64 字符，开放网络留空） |

#### 删除已保存 WiFi：`GET /wifi_del?i=N`

| Query 参数 | 说明 |
| --- | --- |
| `i` | 已保存 WiFi 列表中的下标（从 `0` 开始） |

#### 保存自定义 DNS：`POST /dns`

- **请求头**：`Content-Type: application/x-www-form-urlencoded`

| 表单字段 | 说明 |
| --- | --- |
| `dns1` | 主 DNS IPv4 地址（最长 15 字符，留空 = 自动获取） |
| `dns2` | 备用 DNS IPv4 地址（最长 15 字符，留空 = 自动获取） |

---

### 3.3 自建中继服务器配置：`POST /server`

- **请求头**：`Content-Type: application/x-www-form-urlencoded`

支持两种提交模式（通过隐藏字段 `mode` 区分）：

1. **手动配置自建中继（`mode=2`）**：
   - `url`：服务器 IP / 域名（最长 47 字符）
   - `port`：端口（`1` ~ `65535`，默认 `1883`）
   - `name`：中继名称（最多 27 字节，约 9 个汉字）
2. **导入中继报文（`mode=import`）**：
   - `frame`：完整服务器报文，或以 `FMO-V4,STATION` 开头的正文；提交后加入中继列表并收藏。

---

### 3.4 导入设备证书：`POST /cred`

将云端 CA（`https://fmo.simy.live/ca/status` 返回的 Base64 字段 `cert`）解码后的原始二进制字节流直接提交到设备。

- **请求体**：原始二进制证书数据（`Uint8Array`）
- **响应**：纯文本；**空字符串表示导入成功**，非空字符串为失败提示信息。

---

### 3.5 更新 / 清除增值授权：`POST /ent`

- **请求体**：纯文本
  - 写入授权：传入云端返回的授权令牌字符串（`j.ent`）
  - 清除授权：传入字面量 `clear`
- **响应**：纯文本状态说明（激活成功时以 `"已激活"` 开头）。

---

### 3.6 固件 OTA 上传：`POST /fw/upload`

将固件二进制镜像直接写入设备的另一 OTA 分区，中途失败不影响当前运行固件；写入成功后设备自动重启（约 20 秒恢复）。

- **Query 参数**：`ch=beta`（内测通道）或 `ch=stable`（稳定通道）
- **请求头**：`Content-Type: application/octet-stream`
- **请求体**：固件原始二进制流（`.bin`）
- **响应示例**：

```json
{
  "ok": true
}
```

失败时返回：

```json
{
  "ok": false,
  "err": "错误原因"
}
```

---

## 4. 后台静态资源与页面桥接补充

### 4.1 根证书下载：`GET /bi4tes.json`

下载设备内置的 FMO Passport Root CA 证书文件（响应头含 `Content-Disposition: attachment; filename=bi4tes.json`），供自建中继服务器校验客户端设备证书使用。

```json
{
  "sn": 9610001,
  "type": "rootCA",
  "issuer": {
    "name": "FMO Passport Root CA",
    "email": "root@passport.local"
  },
  "subject": {
    "name": "FMO Passport Root CA",
    "publicKey": "QJGn93YtVCiU6klgM_fynYJ5s228OoILw77HSTLTeyc"
  },
  "extensions": {
    "isCA": true,
    "pathLen": 1,
    "crl": "https://fmo.simy.live/ca/crl/root-9610001.json",
    "license": "",
    "keyId": "passport-root-2026"
  },
  "iat": 1793035893,
  "exp": 2739115893,
  "signatureAlgorithm": "Ed25519",
  "signature": "..."
}
```

### 4.2 QSL 卡片交换壳页桥接：`GET /qsl`

`/qsl` 内嵌 `https://fmo.simy.live/qsl/?embed=1&call={call}&pk={pubkey}` 的 `<iframe>`，页面加载时调用 `GET /api/dump?what=qso` 并在 `iframe` 加载完成或收到 `{ type: "fmo-ready" }` 时，通过 `postMessage` 推送通联记录：

```json
{
  "type": "fmo-qso",
  "v": 1,
  "call": "BH5HSJ",
  "qso": [
    { "c": "BG5JAH", "f": 1795449600, "l": 1795526760, "n": 2 }
  ]
}
```

---

## 5. 印章 ID 规则与云端图片获取

**设备端本身不提供返回印章图片二进制的本地接口**，仅返回印章 ID（或页面内联 SVG）。实际展示印章时，按 ID 类型区分渲染方式：

### 5.1 印章 ID 分类与来源

| ID 格式 | 类别 | 生成与渲染方式 |
| --- | --- | --- |
| `G001` ~ `G012` | 内置基础几何章 | 固件内置的 12 款免费印章，不走图片 URL，直接由 `/` 与 `/passport` 页面中的内联 `<svg>` 绘制（默认色 `#FF7A1A`） |
| `Pxxx`（如 `P001`） | 云端公共发行章 | 官方云端统一发行（免费可用），图片从云端拉取 |
| `Cxxx` / `Axxx` 等 | 云端增值 / 专属章 | 云端发行或用户通过 `POST https://fmo.simy.live/stamp/mine` 上传正方形 PNG 审核通过后自动分配编号，图片从云端拉取 |

### 5.2 获取印章 ID 的入口

1. **实时盖章事件（点名模式，推荐用于发言/实时展示）**
   - 调用设备接口 `GET /api/qso?since=N`，从 `evt[]` 中直接读取 `{ "c": "呼号", "st": "印章ID", "b": "QSO寄语" }`。
2. **已收集的友台印章（后台设置模式，护照 / 章册全量导出）**
   - 调用设备接口 `GET /api/dump?what=style`，读取 `style[]` 中的 `{ "c": "呼号", "id": "印章ID" }`（对方在自己设备通过 `POST /save` 的 `sty` 字段设定，通联时同步到本机；同一呼号换过章时可能存在多条记录）。
3. **本机可选的云端发行章（设置 / 选章）**
   - 调用设备接口 `GET /api/gallery/remote`（可先 `POST /api/gallery/sync` 触发刷新），从 `mine`（本呼号可用）或 `pub`（公共章）数组获取 ID，并结合 `mrev` / `prev` 作为图片版本号。
   - 如需查询本呼号名下授权的专属章，设备前端还会直接请求云端：`GET https://fmo.simy.live/stamp/entitle?call={呼号}`（读取 `stamps[].id` 与 `stamps[].img`）。

### 5.3 云端印章图片地址

对于非 `G001`~`G012` 的所有印章 ID，可通过官方云端接口按印章编号获取 PNG 图片（不带 `.png` 后缀与带 `.png` 后缀均可，实测返回完全一致的图片内容与 `ETag`）：

```text
GET https://fmo.simy.live/stamp/img/{id}
GET https://fmo.simy.live/stamp/img/{id}.png
```

- **路径参数 `{id}`**：印章编号（如 `P001`、`C040`、`A002`），实测不区分大小写（`p001` 与 `P001` 返回相同图片）。
- **可选查询参数**：`?v={rev}`（传入 `GET /api/gallery/remote` 返回的 `mrev` / `prev` 对应值，或直接使用 `GET /stamp/entitle` 返回的 `stamps[].img` 地址以破除缓存）。
- **响应说明（实测）**：
  - 成功：`HTTP 200`，响应头包含 `Content-Type: image/png`、`ETag`、`Cache-Control: no-cache`、`Access-Control-Allow-Origin: *`。
  - 不存在（含仅内置 SVG 渲染的 `G001`~`G012`）：`HTTP 404`，返回 `{"error": "not found"}`（`Content-Type: application/json; charset=utf-8`）。
  - 方法限制：仅支持 `GET`，`HEAD` 请求会返回 `HTTP 501`。
