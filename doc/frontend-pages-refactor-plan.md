# 前端页面与组件拆分 / 合并整理方案

> 审核分支：`refactor/engineering`  
> 审核范围：`src/views/`（14 个文件）与 `src/components/`（23 个文件），共 37 个 `.vue` 文件。

---

## 一、全量页面与组件规模盘点

按总行数降序统计（含 `<template>` / `<script>` / `<style>` 行数分布）：

| 优先级 | 文件 | 总行数 | Template | Script | Style | 现状诊断 |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **P0 拆分** | `src/views/DashboardView.vue` | **3,390** | 614 | 873 | 1,757 | 超大单体，含 4 个面板 + 全屏 Hero + 布局编辑 + 地理数学 + RPC |
| **P0 拆分** | `src/views/SettingsView.vue` | **2,392** | 494 | 688 | 1,207 | 超大单体，含 6 个独立设置区块 + 2 个 Teleport 弹框 |
| **P0 拆分** | `src/views/MainLayout.vue` | **2,253** | 236 | **1,699** | 315 | 全应用总控“上帝脚本”，多处重连/同步/导入编排重复 |
| **P1 拆分** | `src/views/SstvView.vue` | **1,765** | 290 | **984** | 488 | 采集/Worker 调度/预览渲染/历史管理逻辑全耦合在视图内 |
| **P1 拆分** | `src/views/MessageView.vue` | **1,418** | 263 | 373 | 779 | 列表、详情抽屉、发送表单耦合在单文件 |
| **P1 合并+拆分** | `src/components/home/modals/AprsRemoteControl.vue` + `src/views/RemoteControlView.vue` | **1,280 + 29** | 289 | 419 | 595 | `RemoteControlView` 是 29 行空壳；主组件放错在 `modals/` 且过长 |
| **P1 拆分** | `src/views/ThemeSettingsView.vue` | **1,231** | 140 | 508 | 524 | 导入表单、主题卡片列表、示例面板、预览弹框混在一起 |
| 观察 | `src/components/sstv/SstvHistoryPanel.vue` | 751 | 46 | 88 | 463 | 逻辑精简，主要是样式，暂无需拆 |
| 观察 | `src/components/home/LogDataTable.vue` | 749 | 124 | 194 | 414 | 桌面表格 + 移动卡片双形态，结构内聚 |
| 观察 | `src/views/LocationReportView.vue` | 676 | 137 | 182 | 354 | 规模适中，职责清晰 |
| **P2 合并** | `src/views/Top20View.vue` + `src/components/home/Top20Summary.vue` | **73 + 435** | 107 | 97 | 296 | `Top20Summary` 仅单处引用，`Top20View` 仅薄壳透传 |
| **P2 可选合并** | `src/views/OldFriendsView.vue` + `src/components/home/OldFriendsList.vue` | **148 + 461** | 89 | 292 | 201 | `OldFriendsList` 仅单处引用，合并或归位到 `components/logs/` 均可 |
| 健康 | 其余 22 个视图与组件 | 47 ~ 648 | — | — | — | 职责单一、规模合理，保持即可 |

---

## 二、需要拆分的文件清单（按优先级）

### 1. [P0] `src/views/DashboardView.vue`（3,390 行）

**问题**：单文件承担 6 类以上职责，样式高达 1,757 行，局部改动成本极高。

**建议拆分方案**：
- **抽离纯工具**：`src/utils/geo.ts`（网格转经纬度、距离与方位角计算，供仪表盘和定位页复用）。
- **抽离 5 个子组件**（新建 `src/components/dashboard/`）：
  1. `SpeakerHeroCard.vue`：顶部当前发言大卡片、全屏模式与可配置元素展示。
  2. `StationReachabilityPanel.vue`：台站/设备信息、坐标、屏幕模式切换与音频快捷控制。
  3. `RecentSpeakersPanel.vue`：最近发言列表面板。
  4. `TodayContactsPanel.vue`：今日通联记录面板。
  5. `DashboardLayoutToolbar.vue`：布局编辑模式工具条与隐藏卡片/面板恢复抽屉。
- 拆分后 `DashboardView.vue` 仅保留布局编排与数据绑定（预计缩减至 ~400 行）。

---

### 2. [P0] `src/views/MainLayout.vue`（2,253 行，脚本 1,699 行）

**问题**：`<script setup>` 占 1,699 行，充当了“全局状态机 + 路由壳 + 文件导入导出调度 + 6 处重复地址切换重连编排 + 下拉刷新”。

**建议拆分方案**（以抽离 Composable 为主，保持模板轻薄）：
1. `src/composables/usePullToRefresh.ts`：下拉刷新手势与滚动容器检测逻辑。
2. `src/composables/useStationOrchestrator.ts`：台站切换（上一/下一/指定）、列表刷新、在线地图导入及统一 `reconnectServices()`（消除目前在增删改切地址中重复写的 6+ 遍 WS / Message / AutoSync 重连代码）。
3. `src/composables/useLogTransfer.ts`：本地文件导入、数据库/ZIP/ADIF 导出、FMO 备份与异常数据修复流程编排。
4. **状态升级（P2 配合）**：将 `useDataQuery` 升级为 Pinia store（`useDataQueryStore`），彻底消除 `MainLayout` 向 `LogsView` / `OldFriendsView` / `Top20View` 透传 `dataQuery` prop 的耦合。

---

### 3. [P0] `src/views/SettingsView.vue`（2,392 行）

**问题**：把 6 个互不相干的设置区块和 2 个 Teleport 弹窗全部塞在一个文件里。

**建议拆分方案**（放在 `src/components/settings/`，该目录已存在 `NavConfigEditor.vue`）：
1. `FmoServerSection.vue`：FMO 服务器列表、多选同步开关、同步/备份操作按钮。
2. `FmoAddressDialog.vue`：新增/编辑 FMO 地址 Teleport 弹框与连接校验。
3. `FmoPreviewModal.vue`：FMO Web UI `iframe` 预览弹框与回退控制。
4. `AudioAndLanguageSection.vue`：防误触音量调节条与语言选择。
5. `AppUpdateSection.vue`：Android 应用版本与更新进度卡片。
6. `DataManagementSection.vue`：导入、导出（DB/ZIP/ADIF）、修复与清理缓存区块。

---

### 4. [P1] `src/views/SstvView.vue`（1,765 行，脚本 984 行）

**问题**：UI 展示与底层实时音频订阅、麦克风采集、Worker 消息背压和离线解码全部混在同一个组件里。

**建议拆分方案**：
1. `src/features/sstv/composables/useSstvLiveCapture.ts`：封装 FMO 实时 PCM 订阅、Web/Android 麦克风采集、Worker 生命周期与 `postPcmChunk` 背压队列。
2. `src/components/sstv/SstvAdvancedPanel.vue`：高级设置与解析诊断折叠面板（解码模式、麦克风选择、起点微调、诊断信息）。
3. `src/components/sstv/SstvPreviewStage.vue`：实时预览/成品图像展示、重命名与导出栏。

---

### 5. [P1] `src/views/MessageView.vue`（1,418 行）

**建议拆分方案**（新建 `src/components/messages/`）：
1. `MessageListItem.vue` 或 `MessageList.vue`：消息列表与分页加载。
2. `MessageDetailModal.vue`：消息详情查看与快捷回复。
3. `MessageComposeModal.vue`：发送新消息表单弹窗。

---

### 6. [P1] `src/views/ThemeSettingsView.vue`（1,231 行）

**建议拆分方案**（放在 `src/components/settings/`）：
1. `ThemeImportBar.vue`：本地 `.css` 上传与 URL 导入栏。
2. `ThemeSamplePanel.vue`：默认主题示例预览、复制与文档下载。
3. `ThemePresetCard.vue`：单张主题卡片（含隔离 `iframe` 预览、启用/重命名/下载/删除）。

---

## 三、需要合并或去壳归位的文件清单

### 1. [P1] 合并并拆分 `RemoteControlView.vue`（29 行）+ `components/home/modals/AprsRemoteControl.vue`（1,280 行）

- **现状**：`RemoteControlView.vue` 仅 29 行纯透传空壳；`AprsRemoteControl.vue` 仅被它唯一引用，且早已不是弹窗，放在 `components/home/modals/` 下造成语义误导。
- **建议**：
  - 将主页面内容上移至 `src/views/RemoteControlView.vue`，删除 `src/components/home/modals/AprsRemoteControl.vue`；
  - 从中拆出 `src/components/aprs/AprsServerModal.vue`（服务器增改弹窗）和 `src/components/aprs/AprsHistoryList.vue`（操作记录），使主视图保持在 ~500 行以内。

### 2. [P2] 合并 `Top20View.vue`（73 行）+ `components/home/Top20Summary.vue`（435 行）

- **现状**：`Top20Summary.vue` 仅被 `Top20View.vue` 一处引用，`Top20View.vue` 只包了一层 `StatusHints` 和 `onMounted` 查询触发。
- **建议**：直接将 `Top20Summary.vue` 合并进 `Top20View.vue`（合并后约 480 行，结构清晰、少一层无意义 props 透传），删除 `Top20Summary.vue`。

### 3. [P2 可选] `OldFriendsView.vue`（148 行）+ `components/home/OldFriendsList.vue`（461 行）

- **现状**：`OldFriendsList.vue` 仅被 `OldFriendsView.vue` 一处引用。
- **建议**：
  - 方案 A：合并为一个 `OldFriendsView.vue`（约 580 行），减少单次引用的中间层；
  - 方案 B：若后续计划在其他页复用老朋友列表，则保持拆分，但在目录整理时从 `components/home/` 迁至 `components/logs/`。

---

## 四、组件目录归位整理建议（消除历史 `components/home/` 大杂烩）

当前 `src/components/home/` 是早期单页 `HomeView` 拆分后的历史遗留目录，目前已不存在 `HomeView`，建议按功能域逐步归位：

```text
src/components/
├── common/        # 通用基础组件（保持现状，可将 MarqueeScroll.vue 迁入此处）
├── layout/        # AppHeader.vue、SpeakingBar.vue、StationControl.vue、QuickNavModal.vue、SpeakingHistoryModal.vue、StationListModal.vue
├── logs/          # QuerySection.vue、LogDataTable.vue、PaginationControl.vue、CallsignRecordsModal.vue、（OldFriendsList.vue）
├── dashboard/     # 从 DashboardView.vue 拆出的面板组件
├── settings/      # NavConfigEditor.vue + 从 SettingsView / ThemeSettingsView 拆出的子组件
├── sstv/          # SstvHistoryPanel.vue + 从 SstvView 拆出的子组件
├── messages/      # 从 MessageView 拆出的子组件
└── aprs/          # 从 RemoteControlView 拆出的子组件
```

---

## 五、推荐分阶段执行顺序（低风险渐进重构）

- [ ] **阶段 1（去壳与小收益整理）**：合并 `Top20View` + `Top20Summary`；清理 `RemoteControlView` 空壳并移出 `modals/AprsRemoteControl.vue`；将 `MarqueeScroll.vue` 归位至 `components/common/`。
- [ ] **阶段 2（解耦总控脚本）**：从 `MainLayout.vue` 抽离 `usePullToRefresh`、`useStationOrchestrator`、`useLogTransfer`，消除重复重连编排；将 `useDataQuery` 升级为 Pinia store。
- [ ] **阶段 3（拆分两大超重视图）**：按区块拆分 `SettingsView.vue`（2,392 行）与 `DashboardView.vue`（3,390 行）。
- [ ] **阶段 4（拆分其余中等偏重视图 & 目录归位）**：拆分 `SstvView.vue`、`MessageView.vue`、`ThemeSettingsView.vue`，并将 `components/home/` 迁至按业务域划分的目录。
