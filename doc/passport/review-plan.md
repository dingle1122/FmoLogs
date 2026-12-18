# Passport 功能审核与优化建议

## 结论

当前 Passport 的整体规划与项目方向一致。它已经通过 `@fmologs/adapter-passport` 接入统一数据源架构，并覆盖设备切换、实时事件、信道控制、章册和点名台等主要功能。现阶段主要技术债务集中在页面职责过重、轮询职责重叠和状态来源重复。

## 已有实现中值得保留的部分

- 通过统一的 `ISourceClient` 接入 Passport，没有将设备请求散落到页面。
- `PASSPORT_CAPABILITIES` 明确声明了 Passport 的能力边界。
- 轮询支持空闲退避、错误退避、后台降频和定时器清理。
- `passportStampsStore` 为 Passport 页面和顶部发言条提供共享章册缓存。
- 设备信息、章册、实时盖章事件和页面布局均有缓存或持久化处理。
- Dashboard 对 Passport 不支持的能力提供了明确提示。

## 优先优化事项

### 1. 拆分 Passport 页面

`src/views/PassportView.vue` 当前承担页面布局、设备信息、发言历史、章册、点名台、轮询、布局编辑、缓存和事件订阅等职责，文件规模已经较大。建议先拆分 composable，再拆分展示组件。

建议的目录结构如下：

```text
src/views/passport/
  PassportView.vue
  PassportHero.vue
  PassportInfoCards.vue
  PassportSpeakingHistory.vue
  PassportStampsPanel.vue
  PassportRollPanel.vue
  PassportLayoutEditor.vue
  usePassportDevice.ts
  usePassportSpeaking.ts
  usePassportRoll.ts
  usePassportLayout.ts
```

### 2. 统一轮询职责

`PassportSourceClient` 已负责实时事件、设备信息、连接状态和退避策略，`PassportView.vue` 仍保留设备信息定时刷新和点名台本地轮询。两套机制可能对同一设备重复请求，也增加了设备切换时的竞态风险。

建议让 adapter 负责设备通信和实时事件，页面只负责展示与交互。点名台需要专用轮询时，应封装到 capability 或 composable 中，避免继续堆积在 View 内。

### 3. 明确状态归属

目前设备客户端、`passportStampsStore`、`PassportView.vue` 和 `MainLayout.vue` 都参与 Passport 数据更新。建议按以下边界收敛：

| 数据 | 建议归属 |
| --- | --- |
| 连接状态 | `PassportSourceClient` / engine |
| 设备信息 | source client 或专用 store |
| 章册数据 | `passportStampsStore` |
| 发言历史 | 专用 store |
| 筛选、排序、布局 | 页面 composable |
| CSV 导出 | 独立工具函数 |

### 4. 增加请求竞态保护

设备切换时，旧设备请求可能晚于新设备请求返回。设备信息、章册、点名台状态和印章图片加载都应统一使用请求序号、`AbortController` 或 source ID 校验，确保旧响应不会覆盖当前设备状态。

### 5. 统一本地缓存策略

当前 Passport 使用多组 localStorage key 保存章册、印章样式、发言历史和布局。建议补充统一 storage helper，并增加缓存版本、最大条数或过期时间、设备删除时的清理，以及设备地址变化时的校验。

缓存标识不应只依赖本地设备 ID。可以结合规范化后的 `sourceType`、`protocol` 和 `host`，或在缓存内容中保存设备地址并校验。

### 6. 补充专项测试

建议优先覆盖以下行为：

- 主机地址规范化和 API 响应 normalizer
- 轮询退避和后台降频
- 重复实时事件去重
- 设备时间偏移修正
- 章册缓存读写和印章样式优先级
- 设备切换后的旧请求隔离
- `dispose()` 后不再触发事件

## 工程检查备注

当前工作区执行 `npm run typecheck` 时，workspace 包自身检查通过，但根项目报告找不到 `@fmologs/adapter-passport`。检查发现本地缺少 `node_modules/@fmologs/adapter-passport` 链接，属于依赖安装状态问题。重新执行 `npm install` 后应再次运行完整类型检查。

## 建议实施顺序

1. 恢复 workspace 依赖并完成完整 typecheck。
2. 统一 adapter 与页面的轮询职责。
3. 增加设备切换和请求竞态保护。
4. 补充 Passport adapter 和 store 测试。
5. 拆分 `PassportView.vue` 的 composable 和组件。
6. 统一缓存版本、容量和清理策略。

