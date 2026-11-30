# FMO 日志查看器

FMO 日志查看器是一款专业的 **FMO 日志管理与分析工具**，提供日志导入、实时同步、数据查询、统计分析以及 APRS 远程控制等功能。本项目由 **BH5HSJ 后视镜** 开发并开源，采用 MIT 许可证。

📦 [GitHub 仓库](https://github.com/dingle1122/FmoLogs) · 🐛 [问题反馈](https://github.com/dingle1122/FmoLogs/issues)

## ✨ 主要功能

### 📁 数据导入与导出

- **导入 FMO 日志**：支持导入一个或多个 `.db`、`.zip` 格式的 FMO 日志或备份文件
- **导入 ADIF**：支持导入 `.adi`、`.adif` 格式的通联记录
- **FMO 同步**：
  - **自动同步**：配置 FMO 地址后，自动检测并提示同步今日通联记录
  - **手动同步**：一键同步今日通联记录
- **数据持久化**：使用 IndexedDB 存储，刷新页面数据不丢失
- **数据导出**：将当前查看的日志数据导出为 `.db` 或 `.adif` 文件
- **日志备份**：一键从 FMO 设备下载完整的日志备份文件

### 📡 服务器与设备管理

- **服务器列表**：查看所有可用服务器（Station）状态
- **服务器切换**：支持切换当前连接的服务器（上一台/下一台/列表选择）
- **实时监控**：
  - **发言状态**：实时显示当前正在发言的呼号及发言历史
  - **状态监控**：标题栏显示服务器连接状态
- **APRS 远程控制**：集成专业的 APRS 远程控制面板，支持 FMO 设备远程管理
  - **智能填充**：自动从 FMO 配置中填充登录呼号，简化操作流程
  - **安全校验**：严格的呼号、Passcode 和密钥格式校验，防止误操作
  - **服务器管理**：支持添加、编辑、删除自定义远程控制服务器
  - **多模式控制**：支持普通模式、待机模式、软重启三种控制指令
  - **操作记录**：完整的操作历史记录，支持中文状态显示（普通模式、待机模式、软重启）
  - **自动断开**：发送指令后 60 秒自动断开连接，节省资源
  - **状态反馈**：实时显示连接状态和指令执行结果，直观可靠

### 📊 数据查询模式

#### 1. 通联日志

- **全量记录**：按时间倒序展示所有通联日志
- **智能搜索**：支持按接收方呼号实时模糊搜索
- **当日序号**：高亮显示当日通联序号（前三名金银铜色高亮）
- **详细信息**：展示呼号、网格、频率、模式、中继及留言信息

#### 2. 排行榜

- **多维统计**：接收方呼号、网格、中继使用频率的 TOP20 排名
- **数据筛选**：支持按发送方呼号筛选统计结果

#### 3. 老朋友

- **卡片展示**：以卡片形式展示历史通联过的友台
- **状态标识**：今日通联过的友台显示绿色高亮
- **历史回溯**：点击卡片即可查看与该友台的所有历史通联记录

### 🛠️ 实用工具

- **FMO 地址配置**：支持 IP、`fmo.local` 域名（自动处理 mDNS）、自定义端口及反向代理子路径，支持多设备管理
- **自定义导航栏**：固定 3 个主菜单空位（第 1 项自动作为默认主页）+ 右侧 2 个图标空位 + 更多，支持随时互换与替换
- **中英文界面**：内置简体中文与 English，支持跟随系统或手动切换
- **友情链接**：内置 FMO 地图、实践分享等常用资源链接
- **暗色模式**：自动跟随系统主题，支持自定义 CSS 主题导入与切换
- **回到顶部**：移动端长列表滚动时，右下角自动浮现回到顶部按钮

### 📻 SSTV 图像解析

- **多种音频来源**：支持 FMO 实时音频、设备麦克风和本地 WAV 文件
- **常见模式**：支持 PD 50/90/120/160/180/240/290、Robot 36/72
- **实时接收**：显示解析进度、实时预览和模式识别结果
- **解析诊断**：展示图像尺寸、恢复行数、图像起点、频率偏移和采样率
- **历史相册**：保存解析结果，支持重命名、删除、清空和批量管理
- **导出结果**：支持导出 PNG，历史图片可批量导出为 ZIP
- **麦克风访问**：浏览器使用麦克风时需要 HTTPS，并需要用户授权麦克风权限

## 🚀 使用指南

### 快速开始

1. **配置设备**：点击右上角设置图标，输入 FMO 设备地址（如 `fmo.local` 或 IP）
2. **同步数据**：点击“同步今日通联”获取最新数据，或手动导入 `.db`、`.zip`、`.adi`、`.adif` 文件
3. **开始使用**：在首页查看日志、统计或管理服务器

### mDNS 支持

- **桌面端**：推荐使用 `fmo.local` 直接连接
- **移动端**：部分设备可能需要输入具体 IP 地址

### 常见操作

- **切换服务器**：在"发言状态条"点击服务器名称，或在"发言历史"弹框中切换
- **解析 SSTV**：进入「更多 → SSTV」，选择 FMO、麦克风或 WAV 文件后开始接收
- **导出/备份**：
  - **导出数据文件**：将当前网页中查看到的日志保存到本地
  - **备份 FMO 日志**：从 FMO 设备下载原始日志文件

## 💻 本地开发

### 环境要求

- Node.js 20+（建议使用 LTS 版本）
- npm 或 yarn
- Android 构建还需要 JDK 21
- Tauri 桌面构建还需要安装 Rust 工具链

### 快速开始

```bash
# 克隆仓库
git clone https://github.com/dingle1122/FmoLogs.git
cd FmoLogs

# 安装依赖（postinstall 会同步 Capacitor Android WebView 最低版本补丁）
npm install

# 启动开发服务器（支持局域网访问）
npm run dev -- --host

# 代码格式化
npm run format

# 代码检查
npm run lint

# 类型检查（全部 workspaces + vue-tsc）
npm run typecheck

# 执行全部测试（Vitest + 存量 Node 测试）
npm test

# 构建生产版本并校验 Chrome 51 兼容产物
npm run build
npm run check:chrome51
```

## 📝 技术栈

- **核心框架**：Vue 3 (Composition API) + TypeScript + Vite 7（npm workspaces 模块化架构）
- **状态管理**：Pinia
- **数据存储**：Dexie（IndexedDB）+ sql.js（SQLite 兼容导入导出）+ Zod 数据校验
- **通信协议**：WebSocket（持久化 RPC 与实时事件连接池）+ HTTP/HTTPS
- **跨平台能力**：Capacitor Android、Tauri 桌面端和 Web 运行时（兼容 Chrome 51+）
- **路由与国际化**：Vue Router + 自研轻量双语 i18n（zh-CN / en-US）
- **加密算法**：crypto-js (HMAC-SHA1)
- **测试与规范**：Vitest + ESLint + Prettier

## 📦 构建部署

```bash
# 构建生产版本
npm run build

# 校验 Chrome 51 产物兼容性
npm run check:chrome51

# 本地预览构建产物
npm run preview
```

构建产物位于 `dist/` 目录，可部署至任何静态文件服务器（如 Nginx、Apache、GitHub Pages、Vercel 等）。

## 📂 项目结构

```
packages/
├── core/                  # @fmologs/qso-core：平台无关 QSO 内核（引擎、Dexie 存储、去重迁移、ADIF、插件注册）
├── adapter-fmo/           # @fmologs/adapter-fmo：FMO 协议适配器（RPC/Events 连接池、能力类、备份编解码）
└── app-data/              # @fmologs/app-data：私有应用数据层（导航布局、主题、仪表盘、APRS、定位、偏好缓存）

spec/                      # 跨端共享规范测试向量
tests/                     # 存量 Node 自动化测试

src/
├── bridge/                # Vue/Pinia 与 @fmologs/* 内核桥接层（连接池、QSO 数据、同步助手、导航/语言组合式）
├── components/            # 可复用 Vue 组件（common、home、settings、sstv）
├── composables/           # 页面级组合式逻辑（查询、数据库管理、弹窗返回栈、Toast/Confirm）
├── features/              # 领域功能模块（aprs、sstv、misc）
├── i18n/                  # 中英文双语词典与运行时文案
├── platform/              # Web / Capacitor / Tauri 平台能力抽象与实现
├── router/                # Vue Router 路由配置与导航注册表
├── stores/                # Pinia 全局状态（设置、同步、发言、消息、音频、APRS、定位）
├── styles/                # 全局样式和主题变量
├── utils/                 # URL、Blob 读取、导出、视口和主题工具
└── views/                 # 页面视图和主布局
```

平台相关原生代码位于 `android/`，桌面端 Tauri 配置和 Rust 入口位于 `src-tauri/`。构建脚本、Chrome 51 兼容插件和发布辅助脚本位于 `scripts/`，项目说明和协议文档位于 `doc/`。

## 📚 相关文档

- [FMO 接口文档](doc/fmo-interface.md)
- [SSTV 实时音频设计](doc/sstv-realtime-design.md)
- [主题开发指南](doc/theme-development.md)

## 🎨 自定义主题开发

在「主题设置」点击「示例」，展开后可查看、复制或下载 CSS 示例，以及下载完整开发文档。示例以当前默认主题为基础，直接导入保持默认外观，并说明品牌色、组件映射、仪表盘局部变量与深色模式的修改方法。

二次开发请阅读 [主题开发指南](doc/theme-development.md)，了解变量分层、顶部卡片渐变状态、导入更新机制与兼容性验证。示例源码位于 [theme-sample.css](src/styles/theme-sample.css)。

## 🙏 特别感谢与赞助

关于页的赞助名单、特别感谢和赞赏二维码，通过构建时环境变量 `VITE_ABOUT_CONFIG_URL` 拉取线上 JSON 打包进产物；未配置时该区域为空。

JSON 结构：

```json
{
  "sponsors": ["呼号1"],
  "thanks": [{ "name": "呼号", "contribution": "贡献说明" }],
  "coffee": [{ "label": "微信支付", "url": "收款码图片URL" }]
}
```

## 📄 开源许可

本项目采用 [MIT License](./LICENSE) 开源许可证。

## 👨‍💻 贡献者

- **BH5HSJ 后视镜**：项目创建、主要开发与维护
- **BG9JYT**：APRS 远程控制功能开发与被控支持

欢迎提交 Issue 和 Pull Request！
