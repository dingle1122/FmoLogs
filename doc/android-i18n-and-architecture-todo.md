# Android 端 i18n 缺口与原生架构重构待办

> 记录分支：`refactor/engineering`  
> 本文档整理 Android 端尚未完成的国际化（i18n）适配项及原生 Java 层的类设计与重构规划，供后续专项迭代使用。

---

## 一、Android 端 i18n 未适配清单

目前 `android/app/src/main/res/` 下仅有一份默认 `values/strings.xml`（缺少 `values-zh/` / `values-en/`），且原生 Java 与部分 `src/platform/native-capacitor/` TS 桥接代码中存在大量用户可见的硬编码中文。

### 1. 系统通知栏与通知渠道（高优先）

| 模块 | 文件与位置 | 当前硬编码中文示例 |
| :--- | :--- | :--- |
| 音频后台服务通知 | `android/app/src/main/java/com/fmologs/app/FmoAudioService.java` (L49-50, L284-308, L373-383) | `FMO 音频播放中`、`当前无人发言`、操作按钮 `继续` / `暂停` / `停止`、渠道名 `FMO 音频播放` / `保持音频流在后台持续播放` |
| 音频插件默认文案 | `android/app/src/main/java/com/fmologs/app/FmoAudioPlugin.java` (L82-83, L230-232) | `FMO 音频播放中`、`当前无人发言` |
| 后台模式插件配置 | `src/platform/native-capacitor/BackgroundService.native.ts` (L8-19) | `FMO 音频播放中`、`正在播放音频流...`、`FMO 音频播放`、`保持音频流在后台持续播放`、`停止播放` |
| 通联动态通知 | `android/app/src/main/java/com/fmologs/app/FmoSpeakerNotification.java` (L31-33, L76-77) | `FMO 通联动态`、`当前无人发言`、`显示当前通联呼号和位置` |
| 位置上报服务通知 | `android/app/src/main/java/com/fmologs/app/FmoLocationPlugin.java` (L567-568)<br>`android/app/src/main/java/com/fmologs/app/FmoLocationService.java` (L140-141, L364-365) | `FMO 位置上报中`、`正在定时上报GPS位置`、渠道名 `FMO 位置上报` / `显示位置上报服务运行状态` |
| 应用更新下载通知 | `android/app/src/main/java/com/fmologs/app/FmoUpdaterPlugin.java` (L452-510) | `应用更新`、`FmoLogs 应用更新进度`、`正在下载更新`、`下载完成，点击更新`、`正在安装更新`、`点击打开安装器` |

### 2. 原生 Toast 与界面下拉选项（高优先）

| 模块 | 文件与位置 | 当前硬编码中文示例 |
| :--- | :--- | :--- |
| 下载 / 文件选择 / 安装器 Toast | `android/app/src/main/java/com/fmologs/app/MainActivity.java` (L83-88, L139, L180-197, L216-227, L395-449, L470-532) | `文件已保存到下载目录:`、`文件下载失败`、`无法启动下载:`、`设备未找到可用的文件管理器`、`正在下载 FmoLogs 更新包`、`APK 签名与当前应用不一致，已拒绝自动安装`、`无法打开安装器:` |
| SSTV 麦克风设备名称 | `android/app/src/main/java/com/fmologs/app/FmoMicrophonePlugin.java` (L63-69) | `手机内置`、`蓝牙耳机`、`USB 音频设备`、`有线耳机`、`通话输入`、`其他输入设备`（直接渲染在前端设备选择下拉框） |

### 3. 原生推送至前端的业务状态与错误文案（中优先）

| 模块 | 文件与位置 | 当前硬编码中文示例 |
| :--- | :--- | :--- |
| 定位上报实时状态 | `android/app/src/main/java/com/fmologs/app/FmoLocationService.java` (L543, L763-974) | `正在获取首次定位…`、`定位中...`、`设备静止，跳过上报`、`LocationManager 不可用`、`GPS 无信号且网络定位未启用`、`定位权限被拒绝`、`GPS 无信号，网络定位超时`、`定位精度不足`、`速度异常，疑似漂移`、`未配置地址`、`最近上报`、`上报成功/失败` |
| APRS 发送结果与错误 | `android/app/src/main/java/com/fmologs/app/FmoAprsPlugin.java` (L147-300)<br>`src/platform/native-capacitor/AprsService.native.ts` (L30) | `无法解析主机地址`、`禁止连接内网或本地地址`、`连接失败`、`APRS-IS 认证失败: passcode 错误`、`指令已发送（未等待 ACK）`、`收到设备确认 (...)`、`未在 X 秒内收到 ACK`、`FmoAprs 原生插件仅在 Android 端可用` |
| 文件导出路径与分享文案 | `src/platform/native-capacitor/FileService.native.ts` (L60, L75, L84-86) | `文档/${relativePath}`、`应用目录/${relativePath}`、`分享 ${safeFilename}`、`选择分享方式` |
| 网格地址解析报错 | `android/app/src/main/java/com/fmologs/app/GridAddressResolver.java` (L122-176, L279-306) | `缺少 grid 参数`、`grid 长度必须在 4-8 字符之间...`、`请求过于频繁，请稍后再试`、`grid 转换失败` |

### 4. 资源文件

- `android/app/src/main/res/values/strings.xml`：仅定义 `app_name` 等基础字段，缺少多语言字符串目录。

### 5. 建议实施策略

1. **Capacitor TS 桥接层**：`FileService.native.ts`、`BackgroundService.native.ts`、`AprsService.native.ts` 直接接入前端 `t(...)`，自动响应应用内手动切换语言。
2. **Android 原生资源目录**：
   - `res/values/strings.xml` 存放英文默认文案；
   - `res/values-zh/strings.xml` 存放简体中文文案。
3. **响应 App 内手动切换语言**：
   - 仅依赖系统 `values/` 无法响应用户在设置页手动切换语言（例如中文系统下切换为英文界面）；
   - 建议新增轻量 `LocaleHelper`（前端切换语言时同步写入原生 `SharedPreferences`，或通过 `AppCompatDelegate.setApplicationLocales()` 生效），原生通知、Toast 与状态文案统一经 `LocaleHelper.getString(ctx, R.string.xxx)` 读取。
4. **跨端状态解耦**：`FmoLocationService`、`FmoAprsPlugin`、`GridAddressResolver` 推送给前端展示的状态/错误建议优先返回结构化 `code` + 参数（由前端 `t(...)` 渲染），减少双端重复维护翻译。

---

## 二、Android 原生类设计与架构重构待办

### 1. 当前代码分布概况（共 15 个 Java 类 / 6,125 行）

| 文件 | 行数 | 当前职责 |
| :--- | :---: | :--- |
| `FmoLocationService.java` | 1,144 | 前台服务、Alarm 调度、GPS/Network 采样、滤波/漂移判定、**FMO WebSocket 协议上报** |
| `FmoEventsPlugin.java` | 776 | Capacitor 插件、多连接 WS、**业务状态与 `SharedPreferences` 发言历史**、自动静音、网格查询、双通知刷新 |
| `FmoLocationPlugin.java` | 611 | 定位权限与单次/持续定位监听、服务启停转发 |
| `FmoAudioPlugin.java` | 595 | 音频 WS 接收、PCM `AudioTrack` 播放、WakeLock、静音/音量控制、服务与通知联动 |
| `FmoUpdaterPlugin.java` | 541 | HTTPS 下载、SHA-256 与 APK 签名校验、进度通知、安装器唤起 |
| `MainActivity.java` | 535 | WebView 初始化、下载协议拦截、`DownloadManager` 监听、APK 安装、文件选择器、权限代理 |
| `FmoAudioService.java` | 387 | `MEDIA_PLAYBACK` 前台服务、`MediaSessionCompat` 与通知控制 |
| `GridAddressResolver.java` | 383 | 网格格式校验、内存 + SQLite 缓存、限频与远程 API 解析（独立职责较好） |
| `FmoAprsPlugin.java` | 315 | APRS-IS TCP 连接、校验、收发与 ACK 等待 |
| `AdvancedKalmanFilter.java` | 253 | GPS 卡尔曼滤波算法（独立职责较好） |
| `FmoSystemUiPlugin.java` | 167 | 状态栏 / SafeArea 适配 |
| `FmoMicrophonePlugin.java` | 160 | 原生麦克风枚举与 PCM 采集 |
| `WebViewAuthHelper.java` | 104 | Cookie / Basic Auth 凭据提取（独立职责较好） |
| `FmoSpeakerNotification.java` | 80 | 通联动态通知展示 |
| `FmoGridPlugin.java` | 74 | 薄插件转发壳（薄插件范例） |

### 2. 存在的主要架构问题

1. **扁平单包堆砌，缺少分层**：所有 15 个类全部平铺在 `com.fmologs.app` 下，Activity、Plugin、Service、协议、算法、通知混杂。
2. **超大“上帝类”与职责越界**：
   - `FmoLocationService`（1,144 行）将保活、调度、采样算法、FMO 协议通信耦合在一个 Service 中。
   - `FmoEventsPlugin`（776 行）既做桥接壳，又独立维护并持久化发言历史（与前端 `@fmologs/app-data` 的 `speakingHistory` 形成双份持久化），还直接驱动音频静音和通知。
   - `MainActivity`（535 行）混杂了下载管理器、APK 安装和文件选择器逻辑。
3. **基于 `static sInstance` 的网状双向强耦合**：
   - `FmoAudioPlugin` ↔ `FmoAudioService`
   - `FmoEventsPlugin` → `FmoAudioPlugin.getInstance()` + `FmoAudioService` + `FmoSpeakerNotification` + `GridAddressResolver`
   - `FmoLocationPlugin` ↔ `FmoLocationService`
   - `MainActivity` → `FmoUpdaterPlugin.verifyApkSignatureMatchesSelf(...)`
   - 导致难以编写 JVM 单元测试，也容易引发静态引用泄漏与生命周期竞态。
4. **“息屏原生闭环”未与 Capacitor 插件壳解耦**：息屏保活与纯原生联动是合理业务需求，但应下沉到独立的原生引擎层，而非写在 `*Plugin` 中。

### 3. 目标分层分包蓝图（与前端架构对齐）

建议在 `com.fmologs.app` 下拆分为 5 个子包：

```text
com.fmologs.app
├── MainActivity.java                 # 精简入口，仅做初始化与委托
├── plugin/                           # 极薄 Capacitor 桥接壳（参考 FmoGridPlugin）
│   ├── FmoAudioPlugin.java
│   ├── FmoEventsPlugin.java
│   ├── FmoLocationPlugin.java
│   ├── FmoGridPlugin.java
│   ├── FmoAprsPlugin.java
│   ├── FmoMicrophonePlugin.java
│   ├── FmoSystemUiPlugin.java
│   └── FmoUpdaterPlugin.java
├── service/                          # Android 前台 Service 生命周期与系统调度
│   ├── FmoAudioService.java
│   └── FmoLocationService.java
├── engine/                           # 纯原生业务引擎与算法（可单测，通过回调/事件总线联动）
│   ├── AudioStreamEngine.java        # 从 FmoAudioPlugin 抽离
│   ├── EventsConnectionManager.java  # 从 FmoEventsPlugin 抽离
│   ├── LocationReportEngine.java     # 从 FmoLocationService 抽离
│   ├── AdvancedKalmanFilter.java
│   └── GridAddressResolver.java
├── net/                              # 网络、鉴权、协议与下载验签复用组件
│   ├── WebViewAuthHelper.java
│   ├── FmoCoordinateClient.java      # 从 FmoLocationService 抽离 FMO 协议上报
│   └── ApkVerifier.java              # 从 FmoUpdaterPlugin 抽离，供 MainActivity 复用
└── ui/                               # 通知、下载交互与多语言助手
    ├── FmoSpeakerNotification.java
    ├── WebViewDownloadHandler.java   # 从 MainActivity 抽离
    └── LocaleHelper.java             # 统一原生多语言读取
```

### 4. 建议分阶段推进顺序

- [ ] **阶段 1（无侵入抽取工具类）**：先从 `MainActivity` 抽离 `WebViewDownloadHandler`，从 `FmoUpdaterPlugin` 抽离 `ApkVerifier`，新增 `ui/LocaleHelper` 并完成全量 Android i18n。
- [ ] **阶段 2（解耦 `FmoEventsPlugin` 与 `FmoAudioPlugin`）**：引入进程内轻量事件协调器替代 `FmoAudioPlugin.getInstance()` 静态互调，理顺发言历史与 `@fmologs/app-data` 的单向同步边界。
- [ ] **阶段 3（瘦身 `FmoLocationService`）**：拆分 `LocationReportEngine` 与 `FmoCoordinateClient`，将 `FmoLocationService` 聚焦为纯前台服务壳与 Alarm 调度器，并补充 JUnit 单元测试（重点覆盖 `AdvancedKalmanFilter`、坐标过滤、`ApkVerifier` 与协议解析）。

---

## 三、顺带可清理的边缘项

- `src/platform/interfaces/IFileService.ts` 与 `src/platform/native-capacitor/FileService.native.ts` 中的可选 `shareFile()` 及 `package.json` 中的 `@capacitor/share` 目前全项目无业务调用，如确认无需系统分享入口可一并移除。
