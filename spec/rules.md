# FmoLogs v2 跨语言核心算法与数据规范

本文档定义 `packages/core` 以及未来 Go / Kotlin 原生实现必须 100% 一致遵守的核心规则。

## 1. 字段清洗与校验规则

- **呼号（`fromCallsign` / `toCallsign`）**：`trim()` + 转大写；任一为空则判定为脏数据，进入 `quarantine_logs`。
- **时间戳（`timestamp`）**：
  - 必须是有限整数，范围 `[1, 2147483647]`；
  - 若为毫秒级（例如 > `10_000_000_000`），清洗器不隐式放行超范围值，仅接受规范秒级整数（具体插件若上游是毫秒需在插件 Normalizer 显式转换）；
  - 不得超过 `nowSeconds + 120`（未来时间容差 120 秒）。
- **UTC 日期（`utcDate`）**：由 `timestamp` 按 UTC 派生，格式固定 `YYYY-MM-DD`。
- **频率（`freqHz`）**：
  - 统一单位为真实赫兹 **Hz**（正整数），如 `145450000` 表示 `145.4500 MHz`；无值或 <= 0 时为 `null`。
  - FMO 原始协议/SQLite 的 `freqHz` 实为百赫兹（如 `1454500`），由 `@fmologs/adapter-fmo` Normalizer 与 v1→v2 迁移器换算为标准 Hz（×100，带范围保护：仅当 `freq > 0 && freq < 10_000_000` 时乘以 100，防止对已是标准 Hz 的记录重复乘以 100）。
  - 导出 FMO `.db/.zip` 时由 FMO Exporter 还原（`Math.round(freqHz / 100)`）；ADIF 与 UI 统一使用 `freqHz / 1_000_000`（MHz）。
- **网格（`fromGrid` / `toGrid`）**：`trim()` + 转大写；不合法网格不丢弃整条日志，可保留清洗后的大写字符串或由校验函数单独标记。
- **文本字段（`mode` / `relayName` / `relayAdmin` / `comment`）**：`null`/`undefined` 归一化为 `''`，`mode` 转大写，`relayAdmin` 去首尾空白并转大写，其余字段去首尾空白。

## 2. 去重策略（`IDedupPolicy`）

| 策略 ID | `dedupKey`（唯一索引） | `matchKey`（升级/防重索引） |
| --- | --- | --- |
| `daily-per-device` | 有 `uid`：`${type}:uid:${uid}:${from}:${to}:${utcDate}`<br>无 `uid`：`noid:day:${from}:${to}:${utcDate}` | `day:${from}:${to}:${utcDate}` |
| `exact-event` | 有 `uid`：`${type}:uid:${uid}:${from}:${to}:${ts}:${mode}:${relay}`<br>无 `uid`：`noid:evt:${from}:${to}:${ts}:${mode}:${relay}` | `evt:${from}:${to}:${ts}:${mode}:${relay}` |
| `stable-external-id` | `${type}:ext:${uid}:${externalId}` | `evt:${from}:${to}:${ts}:${mode}:${relay}` |

## 3. 入库合并与双向防重规则

1. **命中 `&dedupKey`**：原地更新合并，`id` 永不改变：
   - `timestamp`（及派生 `utcDate`）：取较新的合法时间戳；
   - 业务字段（`fromGrid`、`toGrid`、`freqHz`、`mode`、`relayName`、`relayAdmin`、`comment`）：新值非空（非 `''` / 非 `null`）则覆盖，新值为空则保留已有非空值；
   - 溯源数组（`sourceAddressIds`、`sourceTypes`）：取去重并集；
   - `createdAt` 保留较早值，`updatedAt` 更新为当前写入时间，`sourceRecordId` 若新值非空则更新为新值。
2. **未命中 `&dedupKey`，带 `uid` 记录入库**：
   - 查询 `matchKey`，仅当命中无 `uid` 记录（`dedupKey` 以 `noid:` 开头）时，原地合并并将 `dedupKey` 升级为带 `uid` 键，写入 `sourceUid`；
   - 若命中的是另一台不同 `uid` 的设备记录，则各自独立保留，生成新 `id` 插入。
3. **未命中 `&dedupKey`，无 `uid` 记录入库**（如文件/ADIF 导入）：
   - 查询 `matchKey`：
     - 命中 0 条：生成新 `id`，写入 `noid:...`；
     - 命中唯一 1 条记录：原地补全缺失字段，不新建重复行；
     - 命中多条不同 `uid` 设备记录：优先按时间戳误差 `<= 5s` 或 `relayName` 精确匹配缩小至唯一 1 条并归并；若仍无法唯一确定，则**跳过该条并计入 `ambiguous` 报告**，绝不盲插。

## 4. `dailyIndex` 编号规则

- 按 `(fromCallsign, utcDate)` 分组；
- 组内按 `timestamp` 升序排列（若 `timestamp` 相同，按 `createdAt` 升序、再按 `id` 字典序升序作为稳定决胜键）；
- 从 `1` 开始连续编号。
