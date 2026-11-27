# FmoLogs 工程化重构架构设计与实施蓝图

> **状态**：架构设计定稿（分支 `refactor/engineering`，基于 `v1.2.28`，目标版本 **`v2.0.0`**）  
> **重构策略**：采用 **归档重建模式（Clean-Slate）**——在本地 `refactor/engineering` 分支将旧 `src/` 归档至 `_legacy/src/` 作为迁移对照，原地保留 `android/`、`src-tauri/`、`public/`、`scripts/`，从零重建干净的新 `src/` 与 `packages/*`；全部功能验收通过并删除 `_legacy/` 前不推送远端，避免触发自动打包。  
> **用途**：可直接作为后续独立开发会话（Phase 0 ~ Phase 4）的完整技术规范与验收标准。  
> **Git 规范**：遵循 [AGENTS.md](../AGENTS.md)，所有 Git 提交信息使用中文。

---

## 一、核心目标与已拍板的技术决策

1. **核心域**：围绕 **通联日志（QSO）** 整理，全面提升代码**稳定性**与**可接入性**，保留全部现有功能，纯前端运行环境（Web / Capacitor Android / Tauri 桌面端共用内核）。
2. **四层单向解耦架构**：`spec/`（跨语言规范）→ `packages/*`（纯 TS 数据与控制包，零 Vue/DOM 依赖）→ `src/bridge/`（统一桥接层）→ `src/ui/ + src/layout/ + src/features/`（Vue 3 展示层）。
3. **3 个独立 Workspace 包（npm Workspaces）**：
   - `packages/core`（`@fmologs/qso-core`，**可开源**）：纯平台无关 QSO 内核，零任何设备协议代码。
   - `packages/adapter-fmo`（`@fmologs/adapter-fmo`，**可开源**）：FMO 协议插件，与未来 `adapter-mmdvm` / `adapter-reddv` 完全平级，通过 `engine.use(plugin)` 注册。
   - `packages/app-data`（`@fmologs/app-data`，**`private: true`**）：应用私有业务数据层（偏好、自定义菜单排序、主题、Dashboard 布局、APRS/定位配置持久化）。
4. **Chrome 51 硬兼容底线**：必须继续兼容 **Chrome 51 WebView**（支持老安卓网页直开与 Capacitor Android）。
   - 锁定依赖版本：**`dexie@^3.2`**、**`zod@^3.24`**、**`tailwindcss@^3`**。
   - Tailwind v3 关闭 `*Opacity` 核心插件，严禁 `rgb(var(--x) / <alpha>)`、flex `gap` 与 `:where()`。
   - Phase 0 建立 `dist/` 构建产物兼容性自动扫描脚本。
5. **跨语言演进路线（Spec-First）**：通过 `spec/` 维护 JSON Schema、标准 SQLite 表结构（`sqlite-v2.sql`）、算法规范与黄金测试集 JSON，保障未来 Go / Android 原生实现与 TS 内核 100% 行为和数据互通。

---

## 二、目标架构与目录结构

```mermaid
flowchart TD
    Spec["0. 跨语言规范层 (spec/)<br/>JSON Schema · sqlite-v2.sql · rules.md · 黄金测试向量"]

    subgraph UI["3. 展示层 Presentation (src/ui + src/layout + src/features)"]
        Shell["AppShell / 配置驱动菜单导航 / 业务页面 Views"]
        UiKit["可复用组件库 (src/ui/primitives · qso · source)"]
        Theme["Tailwind v3 (Chrome 51安全配置) + 主题兼容层"]
    end

    subgraph Bridge["2. 统一桥接层 Bridge (src/bridge)"]
        EngineHost["engineInstance<br/>注入 Web/Capacitor/Tauri 宿主钩子"]
        VueAdapter["Vue 响应式 Composables<br/>useQsoLogs / useSources / useSync / useAppData"]
        ViewScope["ViewScope 视图作用域<br/>primarySourceId + selectedSourceIds"]
    end

    subgraph Packages["1. 纯 TS 数据与控制包 (packages/* · 零 Vue/DOM 依赖)"]
        subgraph Core["@fmologs/qso-core (可开源 · 零设备协议)"]
            Facade["QsoEngine (Commands / Queries / EventBus / use)"]
            Domain["Domain: 模型 · Zod校验 · 可插拔DedupPolicy · 增量统计"]
            ConnMgr["SourceConnectionManager (按sourceId单例池) & SyncOrchestrator"]
            Storage["IQsoStorage 抽象 + Dexie v3 实现 + AutoMigrator"]
        end
        FmoPkg["@fmologs/adapter-fmo (可开源 · 平级插件)<br/>WS单例排队 · 备份DB/ZIP · 台站/消息/设备配置"]
        FuturePkg["未来同级插件<br/>@fmologs/adapter-mmdvm · adapter-reddv"]
        AppDataPkg["@fmologs/app-data (private: true)<br/>偏好 · 菜单排序 · 主题 · Dashboard · APRS/定位配置"]
    end

    Spec -.->|约束模型与黄金测试| Core & FmoPkg
    Shell --> UiKit --> VueAdapter
    Shell --> ViewScope --> VueAdapter
    VueAdapter --> EngineHost --> Facade
    VueAdapter --> AppDataPkg
    FmoPkg & FuturePkg -.->|engine.use 注册| Facade
    Facade --> Domain & ConnMgr & Storage
```

### 目录规划

```text
FmoLogs/
├── package.json                         # workspaces: ["packages/*"]
├── spec/                                # 跨语言规范层（TS / Go / Kotlin 唯一事实来源）
│   ├── schemas/
│   │   ├── qso-record.schema.json
│   │   └── source-config.schema.json
│   ├── sqlite-v2.sql
│   ├── rules.md
│   └── test-vectors/
│       ├── dedup-and-merge.json
│       ├── dirty-data-cleaning.json
│       └── analytics-daily-index.json
├── packages/
│   ├── core/                            # @fmologs/qso-core (dexie@^3.2, zod@^3.24, strict: true)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── engine/                  # qsoEngine.ts、eventBus.ts、hostHooks.ts
│   │   │   ├── domain/qso/              # types、schema、dedupPolicies、normalizer、pipeline、analytics
│   │   │   ├── storage/                 # interfaces、dexie/、migrations/
│   │   │   ├── connection/              # types、connectionManager.ts
│   │   │   ├── plugins/                 # types、registry、adif/、manual/
│   │   │   └── sync/                    # syncOrchestrator.ts
│   │   └── tests/
│   ├── adapter-fmo/                     # @fmologs/adapter-fmo (strict: true)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts                 # createFmoPlugin()
│   │   │   ├── client/                  # FmoSourceClient（WS 串行队列、重连、Android 被动代理）
│   │   │   ├── normalizer.ts
│   │   │   ├── backup/                  # 备份下载、SQLite .db / 分片 .zip 导入导出器
│   │   │   └── capabilities/            # stationControl、messaging、deviceConfig
│   │   └── tests/
│   └── app-data/                        # @fmologs/app-data (private: true, zod@^3.24, strict: true)
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/
│       │   ├── index.ts
│       │   ├── storagePort.ts           # IKeyValueStorage
│       │   ├── preferences/             # 音量、播放状态、老朋友今日优先、ViewScope、语言偏好（locale）
│       │   ├── navigation/              # 自定义菜单排序与显隐
│       │   ├── theme/                   # 自定义主题预设管理与 CSS 校验
│       │   ├── dashboard/               # Dashboard 布局与 LEGACY_DASHBOARD_* 迁移
│       │   ├── aprs/                    # APRS 遥控服务器与操作历史
│       │   └── location/                # 定位上报配置
│       └── tests/
├── scripts/
│   └── check-chrome51-dist.mjs          # 构建产物 Chrome 51 语法/CSS 扫描门禁
└── src/
    ├── bridge/                          # 统一装配 qso-core + adapter-fmo + app-data + platform 钩子
    ├── i18n/                            # 国际化实例、语言解析、Chrome 51 安全格式化与 locales/{zh-CN,en-US}
    ├── layout/                          # AppShell、AppHeader、MobileBottomNav、QuickNavDrawer、PullToRefresh
    ├── ui/                              # primitives/（含返回键支持）、qso/、source/
    ├── features/                        # logs/、settings/、dashboard/、realtime/、aprs/、messages/、sstv/、misc/
    ├── platform/                        # 保留 Web / Capacitor 平台抽象（并将 FmoMicrophone 收口至此）
    ├── router/                          # 路由懒加载 + navRegistry.ts
    └── styles/                          # Tailwind v3（Chrome 51 安全配置）+ 主题变量兼容层
```

---

## 三、核心数据模型与开发级接口契约

### 1. 标准通联日志模型（`StandardQsoRecord`）

```ts
export type BuiltinSourceType = 'fmo' | 'mmdvm' | 'reddv' | 'manual' | 'adif' | 'file' | 'legacy'
export type SourceType = BuiltinSourceType | (string & {})

export type DedupPolicyId = 'daily-per-device' | 'exact-event' | 'stable-external-id' | (string & {})

export interface StandardQsoRecord {
  /** 稳定代理主键（ULID/UUID），首次创建生成后永不改变 */
  id: string
  /** 唯一业务去重键（受 &dedupKey 唯一索引约束） */
  dedupKey: string
  /** 跨层级升级/防重匹配键（非唯一索引） */
  matchKey: string
  dedupPolicy: DedupPolicyId

  // === 核心通联业务字段（平台无关） ===
  /** UTC Unix 秒级整数，范围 [1, 2147483647]，且 <= now + 120s */
  timestamp: number
  /** UTC 日期 'YYYY-MM-DD'（派生索引字段） */
  utcDate: string
  /** 本台/发起方呼号（trim + 大写，必填非空） */
  fromCallsign: string
  /** 对方呼号（trim + 大写，必填非空） */
  toCallsign: string
  fromGrid: string
  toGrid: string
  /** 标准频率，单位为真实赫兹 Hz（整数，如 145450000 表示 145.4500 MHz）；无值时为 null。
   *  注意：FMO 原始协议/SQLite 的 freqHz 字段实为百赫兹（如 1454500），
   *  必须由 adapter-fmo 的 Normalizer（及 v1->v2 迁移器）统一换算为标准 Hz（×100，范围保护防重复乘），
   *  导出 FMO .db/.zip 时由 FMO Exporter 还原（÷100）；ADIF 与 UI 展示统一用 freqHz / 1_000_000。 */
  freqHz: number | null
  mode: string
  relayName: string
  relayAdmin: string
  comment: string

  // === 来源溯源 ===
  sourceType: SourceType
  /** 记录所有合并过的来源类型，如 ['legacy', 'fmo'] */
  sourceTypes: SourceType[]
  /** 设备/平台用户唯一标识（如 FMO userInfo.uid） */
  sourceUid?: string
  /** 上游记录 ID（如 FMO logId，仅溯源不参与主键） */
  sourceRecordId?: string
  /** 同步过该条记录的数据源配置 ID 列表（仅用于多地址展示/溯源） */
  sourceAddressIds: string[]
  /** 平台扩展字段（如 MMDVM TG/Slot、REDDV 房间等） */
  rawExt?: Record<string, unknown>

  createdAt: number
  updatedAt: number
}
```

### 2. 数据源配置模型（`SourceConfig`）

```ts
export interface SourceConfig {
  id: string
  type: SourceType
  name: string
  enabled: boolean
  /** 设备/平台唯一 ID（如 FMO uid） */
  uid?: string
  /** 平台专属连接配置（如 FMO: { host, protocol, numId, userInfo }） */
  config: Record<string, unknown>
  createdAt: number
  updatedAt: number
}
```

### 3. 核心接口契约（`QsoEngine` / `IQsoPlugin` / `ISourceClient` / `EngineHostHooks`）

```ts
export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'disconnected'

export interface ConnectionSnapshot {
  sourceId: string
  type: SourceType
  status: ConnectionStatus
  lastError?: string
  updatedAt: number
}

export interface SourceCapabilities {
  qsoSync: boolean
  realtimeEvents: boolean
  stationControl: boolean
  messaging: boolean
  audioStream: boolean
  deviceConfig: boolean
  manualEntry: boolean
}

export interface ISourceClient {
  readonly sourceId: string
  readonly type: SourceType
  readonly capabilities: SourceCapabilities
  getState(): ConnectionSnapshot
  onStateChange(listener: (state: ConnectionSnapshot) => void): () => void
  connect(): Promise<void>
  disconnect(): Promise<void>
  dispose(): Promise<void>
}

export interface IDedupPolicy {
  readonly id: DedupPolicyId
  buildDedupKey(record: NormalizedQsoInput, ctx: IngestContext): string
  buildMatchKey(record: NormalizedQsoInput): string
}

export interface IQsoExporter {
  readonly id: string
  readonly label: string
  readonly extension: string
  readonly mimeType: string
  export(records: StandardQsoRecord[], options?: Record<string, unknown>): Promise<Uint8Array | string>
}

export interface IQsoPlugin {
  readonly name: string
  register(api: PluginRegisterApi): void
}

export interface EngineHostHooks {
  httpFetch: typeof fetch
  triggerNoCorsPost?: (url: string) => Promise<void>
  downloadBinary: (url: string) => Promise<{ data: Uint8Array; headers: Record<string, string> }>
  saveFile: (filename: string, data: Uint8Array | string, mimeType: string) => Promise<unknown>
  loadSqlJs?: () => Promise<unknown>
  nativeEventsBridge?: {
    isNativeManaged: boolean
    connect: (opts: { addressId: string; url: string; apiUrl: string }) => Promise<void>
    disconnect: (addressId: string) => Promise<void>
    setPrimary: (addressId: string) => Promise<void>
    getSnapshot: (addressId?: string) => Promise<unknown>
    refreshServerInfo: (addressId: string) => Promise<void>
    onMessage: (cb: (addressId: string, data: string) => void) => () => void
    onStatus: (cb: (addressId: string, status: string) => void) => () => void
    onServerInfo: (cb: (addressId: string, info: unknown) => void) => () => void
  }
}
```

### 4. Core `EventBus` 标准事件

- `qso:changed`：`{ revision: number; kind: 'single' | 'batch' | 'delete' | 'migrate'; affectedCallsigns: string[]; record?: StandardQsoRecord }`
- `connection:state`：`ConnectionSnapshot`
- `sync:progress` / `sync:finished`
- `realtime:speaking` / `realtime:station` / `realtime:messageSummary`

---

## 四、存储、去重策略、时区与自动迁移方案

### 1. Dexie v3 存储 Schema（`FmoLogsV2`）

| ObjectStore | 主键 | 索引 | 用途 |
| --- | --- | --- | --- |
| `qso_logs` | `id`（稳定代理主键 ULID/UUID） | `&dedupKey`, `matchKey`, `[fromCallsign+timestamp]`, `[fromCallsign+utcDate]`, `[fromCallsign+toCallsign]`, `[sourceType+sourceUid]`, `timestamp`, `utcDate` | 统一存储所有来源与呼号的通联日志 |
| `sources` | `id` | `type`, `uid`, `enabled` | 统一数据源配置 |
| `sync_cursors` | `sourceId` | `updatedAt` | 各数据源增量同步水位/断点 |
| `quarantine_logs` | `++id` | `sourceType`, `createdAt` | 异常/脏数据隔离区 |
| `meta` | `key` | - | Schema 版本、迁移租约锁与状态、统计版本号 |

### 2. 插件可声明去重策略（`IDedupPolicy`）

| 内置策略预设 | `&dedupKey`（唯一索引） | `matchKey`（升级/防重索引） | 适用平台 / 场景 |
| --- | --- | --- | --- |
| **`daily-per-device`** | 有 `uid`：`${type}:uid:${uid}:${from}:${to}:${utcDate}`<br>无 `uid`：`noid:day:${from}:${to}:${utcDate}` | `day:${from}:${to}:${utcDate}` | **FMO**、旧版迁移、含 `app_fmo_mode` 的 ADIF |
| **`exact-event`** | 有 `uid`：`${type}:uid:${uid}:${from}:${to}:${ts}:${mode}:${relay}`<br>无 `uid`：`noid:evt:${from}:${to}:${ts}:${mode}:${relay}` | `evt:${from}:${to}:${ts}:${mode}:${relay}` | **MMDVM**、**REDDV**、**手工录入**、**普通 ADIF** |
| **`stable-external-id`** | `${type}:ext:${uid}:${externalId}` | `evt:${from}:${to}:${ts}:${mode}:${relay}` | 未来具备稳定全局 ID 的云平台 |

**入库合并与双向防重流程**：
1. **命中 `&dedupKey`**：原地 `update` 合并字段，`id` 永不改变。合并优先级明确为：
   - `timestamp`（及派生 `utcDate`）：取较新的合法时间戳（对齐 FMO 同日更新语义）；
   - 业务字段（`fromGrid`、`toGrid`、`freqHz`、`mode`、`relayName`、`relayAdmin`、`comment`）：新值非空则覆盖更新，新值为空/null 则保留已有非空值；
   - 数组溯源字段（`sourceAddressIds`、`sourceTypes`）：取去重并集；
   - `createdAt` 保留较早值，`updatedAt` 更新为当前写入时间，`sourceRecordId` 更新为最新值。
2. **未命中 `&dedupKey`，带 `uid` 记录入库**：查 `matchKey`，仅当命中无 `uid` 记录（`noid:...`）时原地合并并升级 `dedupKey` 与 `sourceUid`；若命中的是另一台不同 `uid` 的设备记录，各自独立保留。
3. **未命中 `&dedupKey`，无 `uid` 文件导入**（ADIF 按是否含 `app_fmo_mode` 自动选策略）：查 `matchKey`：
   - 命中 0 条 → 生成新 `id`，写入 `noid:...`；
   - 命中唯一 1 条带 `uid` 记录 → 原地补全缺失字段，不新建重复行；
   - 命中多条不同 `uid` 设备记录 → 优先按时间戳误差（≤5s）或 `relayName` 归并；仍无法区分则**跳过并记入 `ambiguous` 报告**，绝不盲插幽灵记录。

### 3. UTC 日期、分页与 `dailyIndex` 统一契约
- 查询条件明确为 `{ fromCallsigns?: string[]; sourceIds?: string[]; keyword?: string; startUtcDate?: string; endUtcDate?: string; page: number; pageSize: number }`（修正原 `LogsView.vue` 快捷筛选使用本地日期导致 UTC+8 00:00~08:00 查出 0 条的 Bug）。
- `dailyIndex` 按 `(fromCallsign, utcDate)` 组内按 `timestamp` 升序从 1 编号，仅查询当前页涉及到的日期组，不再全表扫描。
- 单呼号分页走 `[fromCallsign+timestamp]` 复合索引；多呼号聚合分页走 `timestamp` 索引倒序游标扫描 + 呼号过滤。
- 统计缓存（总数/今日数/友台数/TOP20/老朋友）：单条实时写入增量更新，批量导入/删除按 `revision` 重建。

### 4. 存量数据自动迁移（`AutoMigrator`）
- **触发时机与 UI 状态**：在应用启动初始化（`engineInstance.init()`）阶段执行并暴露 `migrationState`（`idle | running | done | error` + 进度），UI 展示轻量迁移提示，迁移完成后再触发首次日志查询。
- **租约锁（兼容 Chrome 51）**：在 `FmoLogsV2.meta` 写带 TTL 的 `migrationLock`，防止多标签页并发竞态。
- **分块幂等提交**：每批 500 条分块写入，脏数据进 `quarantine_logs` 不中断流程；全部完成后写 `migratedFromV1 = true`；保留旧库不物理删除。
- **导出范围契约**：`exportService.run(exporterId, queryFilter)` 接收当前 `ViewScope` 对应的查询过滤条件（忽略分页，导出当前作用域全量记录），确保单地址与多地址导出语义一致。
- **存量键拆分映射**：
  - `FmoLogsData.logs_from_*` → `FmoLogsV2.qso_logs`（按 `daily-per-device` + `noid:day:...` 迁移，并同步将旧库百赫兹 `freqHz` 换算为标准 `Hz`，带范围保护防重复乘）；
  - `FmoLogsStorage.fmoAddress` → 地址条目迁入 `FmoLogsV2.sources`，`activeId / selectedIds / multiSelectMode` 迁入 `@fmologs/app-data` 的 `ViewScope`；
  - `LEGACY_DASHBOARD_*` → `@fmologs/app-data/dashboard`；
  - `fmo_speaking_history_*` / `fmo_history_events_*` → 清理旧 `'single'` 键，按真实 `sourceId` 隔离。

---

## 五、连接池、`@fmologs/adapter-fmo` 与跨端协调

- **按 `sourceId` 单例化（`SourceConnectionManager`）**：每个启用数据源对应唯一 `ISourceClient`；修改配置/停用/删除时自动 `dispose()` 并按需重建。
- **`FmoSourceClient` 核心保障**：
  1. `/ws` RPC 按 `${type}:${subType}` 串行排队，收拢原 `messageStore` 的 `/ws` 连接；
  2. 指数退避重连 + `online`/`visibilitychange` 健康探测，断线时立即 reject 所有 pending 请求；
  3. Android `hasNativeEvents === true` 时 `/events` 运行在**被动代理模式**（仅镜像 `NativeEventsService` 状态与 `getSnapshot()`，禁用 JS 重连与 `station:getCurrent` 轮询）；
  4. 完整声明 `qsoSync` / `realtimeEvents` / `stationControl` / `messaging` / `audioStream` / `deviceConfig`（坐标/电台参数/屏幕模式）。
- **`ViewScope` 双作用域**：`primarySourceId` 独占驱动音频、消息、台站切换、定位上报、Android 通知栏；`selectedSourceIds` 驱动日志与统计筛选/聚合。

### 实时推送（`/events`）四层流转职责

| 层次 | 位置 | 职责边界 |
| --- | --- | --- |
| **1. 协议接入与解析** | `packages/adapter-fmo/src/client/` | Web/Tauri 维护 `/events` 长连、拆粘包 `}{`、解析 `qso:callsign` / `qso:history` / `message:summary`；Android 通过 `nativeEventsBridge` 走被动代理模式 |
| **2. 标准事件与 1h 状态追踪** | `packages/core/src/engine/` | 定义 `SourceCapabilities.realtimeEvents`、`EventBus` 标准事件（`realtime:speaking` / `realtime:station`）及纯 TS 1 小时发言窗口状态追踪（可跨框架复用） |
| **3. 响应式桥接与地址补全** | `src/bridge/` | 订阅 Core 事件映射为 Vue 响应式状态，按 `ViewScope` 派生单/多设备视图，调用 `gridService` 解析归属地，Web 端 1h 历史走 `@fmologs/app-data` |
| **4. 展示组件** | `src/ui/source/SpeakingTicker.vue` 等 | 顶部发言条、发言历史弹窗、Dashboard 发言卡片纯展示消费，不接触协议与 WS |

---

## 六、样式、展示组件、自定义菜单与现有模块对照

### 1. Chrome 51 安全的 Tailwind v3 与主题兼容
- 锁定 `tailwindcss@^3`，关闭 `*Opacity` 核心插件，禁用 `rgb(var(--x) / <alpha>)`、flex `gap` 与 `:where()`。
- 保留 `colors.css` 对外公开的 `--brand-*` / `--theme-*` / `--component-*` 变量与关键容器类名兼容层，保护老用户自定义主题。

### 2. 展示组件 3 层拆分 & 配置驱动自定义菜单
1. `src/ui/primitives/`：`BaseModal` / `BaseDrawer`（内置 `useModalBackHandler` 支持 Android 返回键）、`BaseDatePicker`、`BasePagination`、`ToastHost`、`ConfirmHost`。
2. `src/ui/qso/` & `src/ui/source/`：`QsoLogTable`、`QsoFilterBar`、`QsoStatsBar`、`CallsignBadge`、`CallsignHistoryDialog`、`Top20RankingCard`、`OldFriendCard`、`SourceStatusBadge`、`SourceConnectionCard`、`SourceSelector`、`SpeakingTicker`。
3. `src/layout/` & `src/features/`：拆解 `MainLayout.vue`（2,133 行）、`SettingsView.vue`（2,181 行）、`DashboardView.vue`（3,374 行）。
4. `src/router/navRegistry.ts` + `@fmologs/app-data/navigation`：静态菜单元数据（含 `badgeKey`、`visibleWhen(capabilities)`）+ 持久化用户排序与显隐（新增菜单自动补齐、移动端溢出折叠进“更多”、一键恢复默认）。

### 3. 现有模块保留/迁移全量对照表

| 现有模块 / 契约 | 归属位置 | 关键说明 |
| --- | --- | --- |
| `updateService.ts` + `FmoUpdaterPlugin.java` | `src/features/misc/` + `src/platform/` | **现状**：当前仅 Android 端实现了自动升级校验与 APK 下载安装（`build-web-with-update-env.sh`），Web 端与 Tauri 桌面端尚未实现自动升级校验。<br>**重构约定**：在 `src/platform/` 抽象统一更新能力接口（`IUpdateService`），保持 Android 现有更新链路无损（建议后续将 `sha256` 设为必填并补 manifest 签名校验），并为未来 Web 版本检测提示与 Tauri Updater 预留同级实现入口 |
| `gridValidator.ts`（纯网格数学校验/经纬度） | `packages/core/src/domain/qso/` | 纯数学计算、零平台依赖，归属开源核心包与 `spec/` |
| `gridService.js` + `FmoGridCache` + `FmoGridPlugin` | `src/platform/` + `src/services/gridService.ts` | 中文省市逆地理编码依赖外部服务/原生包，留在宿主层按需调用 |
| `fmoMapApi.js` + `fmoStationPacket.ts` | `src/features/realtime/` | 保留在线地图台站导入，给 `AbortController` 补 Chrome 51 兜底 |
| `src/core/aprsCodec.ts` + `aprsPasscode.ts` | `src/features/aprs/core/` | 迁入 APRS 业务域，完成后移除旧 `src/core/` 目录避免与 `packages/core` 混淆 |
| `src/core/sstv/*` + `sstvRealtime.worker.ts` + `sstvHistory.ts` | `src/features/sstv/` + `src/platform/` | 保留独立 Blob IDB（不混入 KV `app-data`）；将 `FmoMicrophone` 收口至 `src/platform/` |
| `audioPlayer.js` + `audioPlayerStore.ts` + `FmoAudioPlugin` | `src/platform/` + `src/features/realtime/` | `qso-core` 仅声明 `audioStream` 能力、`adapter-fmo` 提供流地址；播放引擎留在 `src/platform/{web,native-capacitor}/AudioService`，状态控制归 `features/realtime/`（绑定 `primarySourceId`、PCM 旁路给 SSTV） |
| `FmoEventsPlugin` / `BackgroundMode` / `SystemUi` / 物理返回键 | `src/platform/native-capacitor/` + `src/bridge/` + `src/ui/primitives/` | **所有 Android 原生监听与插件完全隔离在 `src/platform/native-capacitor/` 与 `src/bridge/`，零污染 `packages/*`**：原生 `/events` 经 `EngineHostHooks.nativeEventsBridge` 以被动代理模式注入；物理返回键内置于 `BaseModal` / `BaseDrawer`；其余原生能力原封不动保留 |
| `scripts/about-data-plugin.mjs` + Tauri CSP | 保持现状 | 保留 `virtual:about-config` 与 `src-tauri/tauri.conf.json` CSP |

---

## 七、分阶段实施路线与完成验收标准（DoD）

> **执行纪律（归档重建模式）**：
> - 全程在本地 `refactor/engineering` 分支开发，**Phase 4 全部验收通过并清理 `_legacy/` 前不执行 `git push`**，避免触发自动打包发布。
> - 旧前端源码归档至 `_legacy/src/`（ESLint / `tsconfig` / Vite 均忽略 `_legacy/**`），仅作功能对照与逐模块迁移参考；`android/`、`src-tauri/`、`public/`、`scripts/` 保持原地不动。
> - 不为未开发平台（MMDVM/REDDV）写多余空壳，仅通过模拟插件单测验证扩展性；每完成一个 Phase 必须通过验收并按中文提交信息提交 Git。

### Phase 0：旧源码归档 + 升级 `v2.0.0` + Spec & Workspaces + 工程门禁
- **工作项**：
  - 将旧 `src/` 移入 `_legacy/src/`（配置 ESLint、`tsconfig.json` 忽略 `_legacy/**`）；保留 `android/`、`src-tauri/`、`public/`、`scripts/` 原地不动。
  - 将项目版本号升级至 **`2.0.0`**（同步 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 及 `android/app/build.gradle` 的 `versionName` / 递增 `versionCode`）。
  - 建立 `spec/` 骨架（JSON Schema、`sqlite-v2.sql`、`rules.md`、`test-vectors/`）。
  - 根目录开启 `workspaces: ["packages/*"]`，初始化 `packages/{core,adapter-fmo,app-data}`（开发期源码直连，`vite.config.js` `optimizeDeps.exclude` 排除 `@fmologs/*` 确保走 Chrome 51 降级）。
  - 初始化全新干净的 `src/` 最小可运行骨架（迁移保留 `src/platform/` 与入口路由懒加载）。
  - 安装锁定依赖：`dexie@^3.2`、`zod@^3.24`、`vitest`、`fake-indexeddb`、`typescript-eslint`。
  - 修复 ESLint（拆分 `lint` 只检与 `lint:fix`，补全 `ignores`）；根 `typecheck` 串联校验所有子包；`npm test` 纳管 Vitest 与存量测试；新增 `scripts/check-chrome51-dist.mjs` 扫描 `dist/` 残留不兼容 CSS/JS。
- **验收标准（DoD）**：`npm run lint`、`npm run typecheck`、`npm run test`、`npm run build`、`node scripts/check-chrome51-dist.mjs` 全部 0 错误通过；新骨架可正常启动并挂载。

### Phase 1：`@fmologs/qso-core` 数据内核 + `@fmologs/app-data`
- **工作项**：
  - 实现 `packages/core`：`StandardQsoRecord`、Zod Schema、分源清洗管线、3 种内置 `IDedupPolicy`、`IQsoStorage` + Dexie v3 实现、租约锁分块 `AutoMigrator`、增量统计与分页算法、内置 ADIF 插件。
  - 实现 `packages/app-data`：偏好、自定义菜单排序、主题、Dashboard 布局（含 `LEGACY_DASHBOARD_*` 迁移）、APRS/定位配置模块。
- **验收标准（DoD）**：核心包与 `app-data` 零 Vue/DOM 引用；`spec/test-vectors/*.json` 黄金测试集 100% 通过；覆盖迁移幂等性、租约锁、无 `uid` 跨来源防重、多 `uid` 歧义跳过、ADIF 双向导入导出单测。

### Phase 2：连接池骨架 + `@fmologs/adapter-fmo` 插件
- **工作项**：
  - 在 `packages/core` 实现 `SourceConnectionManager`、`SyncOrchestrator` 与 `engine.use(plugin)`。
  - 在 `packages/adapter-fmo` 实现 `FmoSourceClient`（WS 串行队列、重连、Android 被动代理模式）、FMO 清洗器、备份 `.db/.zip` 导入导出器、台站/消息/设备配置能力。
- **验收标准（DoD）**：通过模拟第二插件单测证明 Core 零 FMO 硬编码；通过同 key 并发排队、断线 reject、Android 被动代理、FMO 备份编解码全套单测。

### Phase 3：`src/bridge` 桥接层与存量逻辑替换
- **工作项**：
  - 实现 `src/bridge/`（注入 `EngineHostHooks`、收口 `FmoMicrophone`、暴露响应式 Composables 与双作用域 `ViewScope`）。
  - 落地 `src/i18n/` 基础设施，并在 `@fmologs/app-data/preferences` 补齐 `locale` 持久化与 `useLocale` 响应式切换（详见第八章）。
  - 用 Bridge 替换旧 `db.js` / `settingsStore.ts` / `syncStore.ts` / `speakingStore.ts`；修正 UTC 筛选 Bug；彻底移除 `window.location.reload()`。
- **验收标准（DoD）**：旧库自动迁移在真实浏览器与单测中无损跑通；多地址同步与切换无页面重载；语言切换与持久化可用；全量 `lint` + `typecheck` + `test` + `build` + Chrome 51 产物扫描通过。

### Phase 4：Tailwind v3、展示组件化、自定义菜单排序、页面重建与收尾清理
- **工作项**：
  - 配置 Chrome 51 安全版 Tailwind v3 与 `colors.css` 主题变量兼容层。
  - 落地 `src/ui/{primitives,qso,source}`（含 Android 返回键支持）与 `src/layout/`（全新 `AppShell` 替代原 `MainLayout.vue`）。
  - 落地 `navRegistry.ts`（使用 `titleKey` 对接 i18n）与设置页自定义菜单排序、语言切换 UI；对照 `_legacy/src/` 完成全部业务页面（`logs` / `settings` / `dashboard` / `realtime` / `aprs` / `messages` / `sstv` / `misc`）模块化重建，页面文案统一走 `t()`。
  - 对照功能清单确认无遗漏后，**彻底删除 `_legacy/` 目录**。
- **验收标准（DoD）**：`_legacy/` 已清理；老用户数据自动迁移与自定义 CSS 主题正常生效；移动端/桌面端菜单自定义排序与溢出折叠正常；中/英文（`zh-CN` / `en-US`）切换无刷新生效且无明显硬编码残留；全量 `lint` + `typecheck` + `test` + `build` + `check-chrome51-dist.mjs` 全部通过，准备推送发布 `v2.0.0`。

---

## 八、补充规范：国际化（i18n）支持方案

为在不破坏四层解耦架构、**Chrome 51 兼容底线**与 **Tauri CSP 安全策略**的前提下支持多语言，补充如下国际化规范。

### 1. 目标与支持范围
- **首批语言**：简体中文（`zh-CN`，基准与兜底语言）+ 英文（`en-US`）；架构上支持后续零侵入扩展繁体中文、日文等语言包。
- **默认策略**：默认 `auto`（根据 `navigator.languages` / `navigator.language` 自动匹配，未命中时回退至 `zh-CN`），支持用户在设置页随时无刷新切换并持久化。
- **无重载切换**：切换语言时实时响应式更新全部 UI 文案、路由标题与 `<html lang="...">`，严禁依赖 `window.location.reload()`。

### 2. 分层职责边界（严格遵循四层架构）

| 层次 | 位置 | i18n 职责约定 |
| --- | --- | --- |
| **1. 核心与插件包** | `packages/core`、`packages/adapter-fmo` | **零 i18n 框架依赖、零面向用户的自然语言硬编码**。错误与校验反馈统一暴露结构化 `code`（如 `ERR_WS_TIMEOUT`、`ERR_INVALID_CALLSIGN`）与 `params`，由展示层映射翻译；`IQsoExporter` 等元数据通过 `id` 或可选 `labelKey` 交由展示层本地化。领域数据（呼号、网格、UTC 日期、标准 `freqHz`）保持语言无关。 |
| **2. 应用数据层** | `packages/app-data/src/preferences/` | 新增 `locale: LocalePreference`（`'auto' | 'zh-CN' | 'en-US'`，默认 `'auto'`）持久化字段，与其他偏好统一存储，跨 Web / Capacitor / Tauri 一致生效。 |
| **3. 国际化模块与桥接层** | `src/i18n/`、`src/bridge/` | 维护 `i18n` 实例、语言解析/回退、类型安全的字典加载、Chrome 51 安全格式化工具，以及 `useLocale()` 组合式 API（负责读写 `app-data` 偏好并同步 `document.documentElement.lang`）。 |
| **4. 展示层与配置** | `src/router/`、`src/layout/`、`src/ui/`、`src/features/` | 所有可见文案统一通过 `t('namespace.key', params)` 渲染；`navRegistry.ts` 与路由 `meta` 使用 `titleKey` 替代硬编码中文标题；在设置页提供语言选择器。 |

### 3. 技术选型与 Chrome 51 / Tauri CSP 兼容约束
- **依赖方案**：优先采用 **`vue-i18n@^9`**（Composition API 模式：`legacy: false`、`globalInjection: false` 或按需 `useI18n()`）。
- **禁用运行时动态编译（硬性要求）**：
  - Tauri CSP 禁止 `unsafe-eval`，且 Chrome 51 环境应尽量避免运行时模板解析。
  - 若使用 `vue-i18n`，需通过 `@intlify/unplugin-vue-i18n` 在构建期预编译语言包，或使用纯静态消息对象 + 构建期编译，确保产物中**不含 `new Function` / `eval`**（纳入 `scripts/check-chrome51-dist.mjs` 扫描范围）。
  - 备选轻量化方案：若后续评估 `vue-i18n` 产物体积或 Chrome 51 语法降级成本过高，可在 `src/i18n/` 以相同接口契约（`t(key, params)` + `locale` ref）实现零依赖轻量引擎，展示层调用代码零改动。
- **日期 / 数字 / 相对时间格式化兼容**：
  - **禁止直接使用 Chrome 51 尚未支持的 Intl API**（如 `Intl.RelativeTimeFormat`、`Intl.ListFormat`、`Intl.Segmenter`）。
  - 统一经由 `src/i18n/format.ts` 封装：日期时间与数字可使用 Chrome 51 原生支持的 `Intl.DateTimeFormat` / `Intl.NumberFormat`（带 `try/catch` 回退），相对时间（如“3 分钟前” / “3m ago”）通过字典键 + 算术换算实现。

### 4. 目录结构与类型安全约束

```text
src/i18n/
├── index.ts                # 初始化 i18n、resolveLocale('auto')、setLocale()
├── format.ts               # Chrome 51 安全的日期/时间/频率/相对时间格式化
├── types.ts                # SupportedLocale、LocalePreference、MessageSchema（以 zh-CN 为基准派生）
└── locales/
    ├── zh-CN/              # 基准语言（Fallback Locale），按业务域拆分避免单文件膨胀
    │   ├── index.ts
    │   ├── common.ts       # 通用按钮、状态、时间单位、分页、确认弹窗
    │   ├── nav.ts          # 菜单与路由标题（对应 navRegistry.ts 的 titleKey）
    │   ├── logs.ts         # 通联日志列表、筛选、导入导出、迁移提示
    │   ├── dashboard.ts    # Dashboard 卡片与统计文案
    │   ├── realtime.ts     # 实时发言、台站、音频、地图导入
    │   ├── settings.ts     # 设置页、数据源、主题、菜单排序、语言设置
    │   ├── aprs.ts         # APRS 遥控与历史
    │   ├── messages.ts     # 消息页
    │   ├── sstv.ts         # SSTV 编解码与历史
    │   ├── misc.ts         # 关于页、更新提示等
    │   └── errors.ts       # Core / 插件结构化 errorCode 到本地化文案的映射
    └── en-US/              # 结构与 zh-CN 严格对齐，受 TypeScript satisfies MessageSchema 约束
        └── ...
```

- **编译期防漏翻**：`en-US` 及后续新增语言包必须通过 TypeScript 类型约束（`satisfies MessageSchema`），确保 `npm run typecheck` 自动拦截缺失键、多余键或嵌套结构不一致问题。

### 5. 特殊场景约定
1. **网格逆地理编码（`src/services/gridService.ts`）**：中文省市逆地理编码属于宿主层能力；在 `zh-CN` 下按既有逻辑展示中文归属地，在非中文语言下若无对应英文地名数据，优先展示 Maidenhead 网格坐标（避免在英文界面混入突兀的中文地名）。
2. **自定义菜单与用户数据**：用户自定义的菜单顺序/显隐只存菜单 `id`（不持久化翻译后的标题文本），切换语言时菜单名称自动跟随 `navRegistry.ts` 的 `titleKey` 更新。
3. **Android 原生层文案**：`NativeEventsService` 等原生前台通知栏标题暂保留独立处理；后续如需要同步语言，可通过 `EngineHostHooks` / Capacitor 插件在启动与切换语言时将本地化标题传入原生层。
4. **实施切入点**：
   - **Phase 2**：`packages/adapter-fmo` 与 `packages/core` 新增错误场景统一使用结构化错误码，不新增面向用户的硬编码中文报错。
   - **Phase 3**：在 `@fmologs/app-data/preferences` 补齐 `locale` 字段，搭建 `src/i18n/`、`src/i18n/format.ts` 与 `useLocale()`。
   - **Phase 4**：组件库、`navRegistry.ts` 与所有重建页面自始采用 `t()` 编写，同步补齐 `zh-CN` 与 `en-US` 字典并在设置页开放语言切换入口，避免后期二次大面积抽离文案。
