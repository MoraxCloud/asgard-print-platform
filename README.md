<h1 align="center">worm-print-platform</h1>

<p align="center">
  <em>MIT 开源 · 零框架 Custom Elements 设计器 · 插件系统扩展</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/npm-v1.7.1-384BFF" alt="npm version">
  <img src="https://img.shields.io/badge/node-%E2%89%A520-4B9B4B" alt="node">
  <img src="https://img.shields.io/badge/TypeScript-5.4%2B-3178C6" alt="typescript">
  <img src="https://img.shields.io/badge/license-MIT-9A9A9A" alt="license">
  <a href="https://gitee.com/liulong_oschina/worm-print-platform">
    <img src="https://img.shields.io/badge/Gitee-worm--print--platform-C71D23?logo=gitee&logoColor=white" alt="Gitee">
  </a>
  <a href="https://github.com/worm-longliu/worm-print-platform">
    <img src="https://img.shields.io/badge/GitHub-worm--print--platform-181717?logo=github&logoColor=white" alt="GitHub">
  </a>
  <a href="https://worm-longliu.github.io/worm-print-platform/">
    <img src="https://img.shields.io/badge/demo-live-FF6B35" alt="demo">
  </a>
  <a href="https://www.npmjs.com/org/worm-print-platform">
    <img src="https://img.shields.io/badge/npm%20scope-@worm--print--platform-CB3837?logo=npm" alt="npm scope">
  </a>
</p>

## 特性

- 🎨 **零框架 Custom Elements** — 原生 Custom Elements + Shadow DOM 实现，零 Vue/React 依赖，Vue 3 / Vue 2 / React / jQuery / 原生 JS 共用同一套设计器
- 🧩 **插件系统** — 内置 11 类元素 + 第三方插件走同一张注册表、同权扩展；import 即注册，配套插件市场 CLI
- 🔗 **同构渲染管线** — 同一份模板与数据，浏览器预览、服务端 PDF、桌面客户端静默打印三条链路产出完全一致
- ⚡ **表达式引擎** — 自研词法/语法/安全求值器，支持 `formatMoney` / `sum` / `concat` 等内置函数
- 🧾 **专业版式能力** — 表格分页、重复表头、小计/汇总、合并单元格、连续纸、拼版（多标签铺满 A4）、水印
- 🧱 **容器与嵌套** — `htmlDiv` HTML 盒子与 `cell` 区块两类容器；区块支持多元素承载、循环、嵌套与流式排布，可放入页面三区、表格单元格或其他区块。见[设计文档](docs/superpowers/history/2026-12-16-cell-unified-container/2026-12-16-cell-unified-container-design.md)。
- 📊 **可选 ECharts** — SVG SSR 图表元素包，十类图表设计态可配置
- 🤖 **MCP / AI 友好** — 桌面客户端提供 MCP 工具，AI Agent 可实时读写画布、生成校验模板

## 在线演示

五个宿主工程的静态演示页（同一套设计器、同一套示例库）：

👉 <https://worm-longliu.github.io/worm-print-platform/>

## 快速开始

把 worm-print-platform 作为打印插件接入你的系统？
[阅读完整使用文档 →](./docs/guide/README.md)
文档覆盖四类框架接入、多语言配置、插件安装配置与插件开发；内置 AI Agent 接入提示词与官方技能（npx 一键安装），[可直接粘给 AI 工具按规范接入](./docs/guide/01-getting-started.md#5-ai-提示词模板唯一模板源)。AI 工具请先读 [docs/guide/AGENTS.md](./docs/guide/AGENTS.md)。

> **从 `worm-vue3-print` 迁移？** 旧仓仍在维护，迁移是可选升级；需要升级时看
> [迁移指南（含可直接复制的 AI 迁移提示词）](./docs/migration-worm-vue3-print.md#8-ai-迁移提示词复制给-ai-编程工具即可)。

### 打印插件更新源优先级（AI Agent 必读）

在宿主项目更新打印插件时，严格按照 **npm → Gitee → GitHub** 的顺序：npm 可用时不得切换到 Git 源；npm 不可用时再试 Gitee，最后才试 GitHub。默认 `npx @worm-print-platform/marketplace install <id> --force` 已按该顺序回退；需要指定单一来源时显式使用 `--source npm|gitee|github`，并在交付中记录实际命中的来源。

拿到官方仓库链接、需要判断某个插件是否有更新或按宿主前端框架安装时，按统一官方技能 `worm-print` 的[插件更新判断与按框架安装](./skills/worm-print/references/topics/plugin-update-flow.md)执行：只读取官方清单与宿主本地状态，逐个询问用户确认后再操作，不擅自安装或升级。

### 快速接入

把下面这整段粘给 AI Agent，它会**先只读探测你的项目技术栈，再逐个澄清业务需求，确认后统一通过单一官方技能 `worm-print` 按需渐进加载对应专题与插件独立文档，自动完成最小化接入与真实验收**（无需 clone 本仓）：

```
请帮我将 worm-print-platform（开源仓库：https://gitee.com/liulong_oschina/worm-print-platform）接入当前项目。
全程遵循以下规则：先只读探测再澄清需求，未确认前不改代码；提问必须一次只问一个问题（优先使用结构化选项工具）；技能与文档按需渐进加载，严禁一次性读取无关框架或未勾选插件的文档。

【第 1 步 · 只读探测当前项目（不改代码、不问已知事实）】
只读检查 package.json（及锁文件）、构建配置（Vite / Webpack / Rsbuild 等）、源码目录与代码风格、现有请求封装与 UI 组件库、是否已安装 @worm-print-platform/* 与 .worm-print/plugins.json。
整理探测结果（宿主框架与版本、构建器、包管理器、已有打印/请求/UI 设施、已装插件），探测不到标「未知」不要猜测；先列出来用 1 个问题让我确认或纠正。

【第 2 步 · 逐个澄清业务需求（一次只问一题，确认前不动手）】
技术栈确认后，按顺序逐个问我以下 4 个问题（已明确的直接跳过）：
1) 打印链路选择（可多选，默认推荐 A）：A 浏览器打印 / B 服务端 PDF / C 桌面静默打印？
2) 需要哪些官方插件（可多选，按需加载对应独立文档）：百度图表（echarts）/ 数据源预览（data-preview）/ 纯前端 PDF 导出（export-pdf）/ OFD 版式导出（export-ofd）/ 暂不需要？
3) 是否需要国际化配置（多语言切换）？
4) 是否需要创建或改造打印模板管理功能（模板 CRUD 及落库方式）？

【第 3 步 · 统一安装单一技能并按需渐进加载（门控）】
1) 在项目根目录安装统一官方技能（默认 GitHub → Gitee 回退）：
   npx @worm-print-platform/skills worm-print --force
   （若远端尚未发布 worm-print，则按仓库 skills/ 目录源码回退，先读对应主技能 SKILL.md。）
2) 严格按三层渐进式披露按需加载，不整包灌入：
   - L0：读取主技能 SKILL.md 路由表与硬性约束；
   - L1：只读取命中框架的专题（vue3 / vue2 / react / vanilla）与我勾选的链路/国际化/模板管理专题；
   - L2：只为我勾选或项目已安装的插件，读取其对应的独立插件文档 references/plugins/<plugin-id>.md（未勾选的插件不要读）。
   如本地技能缺少某份参考文档，再按需回查 https://gitee.com/liulong_oschina/worm-print-platform/raw/master/docs/guide/ 对应单篇文档。
3) 输出简明「接入方案与已读规范确认」（命中文档列表 + 拟装包版本 + 拟改文件清单 + 验收路径）；无破坏性/基础设施变更时直接进入实施，涉及数据库迁移或新增服务先请我确认。

【第 4 步 · 自动实施最小化接入（严守仓库铁律）】
- 必选包 @worm-print-platform/core、canvas、plugin-kit 严格同版本号同批安装并更新锁文件；Vue 3 优先用 @worm-print-platform/canvas/vue3 门面，其他宿主用 <print-designer> 原生 Custom Element。
- 插件安装与更新严格按 npm → Gitee → GitHub 优先级：
  - 百度图表：装 npm 兼容镜像 @worm-print-platform/echarts（import '@worm-print-platform/echarts/ui' 即注册）或走市场 CLI；不要 npm install @worm-print-platform/plugin-echarts。
  - 数据源预览 / PDF 导出 / OFD 导出：用 npx @worm-print-platform/marketplace install <data-preview|export-pdf|export-ofd> --force 安装，并按各自插件独立文档挂载。
- 单位与边界铁律：模板数据与打印纸面一律用 mm / pt 禁 px；复用项目现有请求封装与 UI 组件库，不引额外 UI 依赖；模板 JSON（elements）与宿主业务元信息分离存储；不调用文档之外的组件方法/事件；不引入 eval / new Function。

【第 5 步 · 真实链路验收（不打折扣）】
执行构建与类型检查（命令标注 cwd）；验证设计器保存模板 JSON 后重开可完整回填；用真实业务数据跑通所选打印链路（预览 → 打印/导出）；按每个已勾选插件的独立文档逐项验证（图表可见 / 数据源预览可开 / PDF 或 OFD 导出文件非空可打开）。最后如实区分「已验证项」与「环境受限未验证项」。
```

> 上述路径均来自 Gitee 镜像的 `master` 分支；如需 GitHub 源，把仓库地址换成 `https://github.com/worm-longliu/worm-print-platform`。

**给 AI Agent 的精简技能安装提示词**（一键装统一技能版）：

```
请先在项目根目录安装 worm-print-platform 的统一官方技能，再按技能中的渐进式披露流程（先只读探测 → 逐个澄清需求 → 按需加载命中专题与插件独立文档）完成接入：

npx @worm-print-platform/skills worm-print --force

默认安装到 .agents/skills/worm-print/（默认 GitHub 优先、失败自动回退 Gitee；指定其他技能目录加 --dir，如 .claude/skills）。
按需加载命中专题与 references/plugins/<plugin-id>.md，不要一次性读取无关文档。
```

详细说明见 [docs/guide/01-getting-started.md 的 3.3 技能安装命令](./docs/guide/01-getting-started.md)。

### 仓库开发

```bash
git clone https://github.com/worm-longliu/worm-print-platform.git
npm install
npm run build          # 按依赖序构建全部 workspace
npm test               # 全量测试（Playwright 集成测试需 npx playwright install chromium）

npm run dev:demos:all  # 五个宿主 demo + :9300 总览页
npm run dev:core       # 仅 core 包 watch 构建
npm run dev:render     # 服务端 PDF 渲染微服务（:3001）
npm run dev:client     # Electron 静默打印客户端
```

完整命令索引（开发 / npm 发布 / 客户端打包 / Docker）：[docs/commands.md](./docs/commands.md)。

## 架构与分层

![worm-print-platform 分层架构与三条打印链路](./docs/images/worm-print-platform-architecture.png)

```
core（纯 TS：表达式引擎 + 同构渲染管线 + 设计器内核）
  ├─ designer  ──  框架无关的模型、工具、交互逻辑
  ├─ render    ──  HTML 生成 / 数据绑定 / 分页
  ├─ browser   ──  浏览器端渲染适配器
  └─ client    ──  桌面客户端 SDK

plugin-kit（插件 UI 契约与注册表）

canvas（Web Components 设计器权威实现 ← core + plugin-kit）
  └─ /vue3  ──  Vue 3 兼容门面（可选 peer）

plugin-echarts（marketplace/plugins/echarts：图表插件唯一源码真源）
  └─ 同一源码构建 echarts 兼容镜像 + 市场安装产物（README 统一市场口径）

echarts（兼容镜像包 ← 同一源码；保留原包名与子路径，存量依赖零改动）
  ├─ /kit  ──  框架无关纯 TS 能力
  ├─ /ui   ──  设计器 UI（import 即注册）
  └─ /node ──  服务端执行器

render（Playwright PDF 微服务，私有 Docker 部署）
client（Electron 静默打印桌面客户端，私有分发）
contract / mcp（私有：契约校验 + MCP 工具库，随 client 打包）
skills（npm 发布：命令行技能安装器）
marketplace（npm 发布：插件市场 CLI，三源安装单个插件）

宿主应用 ← Vue 3 / Vue 2 / React / jQuery / 原生 JS
```

**三条打印链路**（同一份 `templateJson + printData + baseUrl`）：

| 链路 | 说明 | 适用场景 |
| --- | --- | --- |
| A · 浏览器打印 | core 同构渲染进 iframe → `contentWindow.print()` | 零基础设施、快速接入 |
| B · 服务端 PDF | `services/render` 微服务（Playwright），后端代理密钥 | 需要可下载 PDF、批量打印 |
| C · 静默打印 | 本机 Electron 客户端 `PrintClient.printHtml()`，无对话框 | 桌面终端、标签机 |

## 包总览（npm workspaces）

| 目录 | 包名 | 发布 | 说明 |
| --- | --- | --- | --- |
| `packages/core` | `@worm-print-platform/core` | ✅ npm | 表达式引擎 + 同构渲染管线 + 框架无关设计器内核 |
| `packages/plugin-kit` | `@worm-print-platform/plugin-kit` | ✅ npm | 插件设计器 UI 契约与注册表（纯 TS/DOM） |
| `packages/canvas` | `@worm-print-platform/canvas` | ✅ npm | 设计器权威实现（Custom Elements + Shadow DOM） |
| `marketplace/plugins/echarts` | `@worm-print-platform/plugin-echarts` | ❌ 市场分发 | 百度图表插件唯一源码真源（不再单独发 npm，走市场 CLI） |
| `packages/echarts` | `@worm-print-platform/echarts` | ✅ npm | 同一源码生成的兼容镜像包（十类 kind，存量依赖零改动） |
| `packages/skills` | `@worm-print-platform/skills` | ✅ npm | 命令行技能安装器（bin：`worm-print-skills`） |
| `packages/marketplace` | `@worm-print-platform/marketplace` | ✅ npm | 插件市场 CLI（bin：`worm-print-marketplace`，三源安装） |
| `packages/contract` | `@worm-print-platform/contract` | ❌ 私有 | 模板 JSON 契约校验（随 client 打包） |
| `packages/mcp` | `@worm-print-platform/mcp` | ❌ 私有 | MCP 协议实现（随 client 打包） |
| `services/render` | `@worm-print-platform/render` | ❌ 私有 | Playwright PDF 渲染微服务（Docker 部署） |
| `clients/client` | `@worm-print-platform/client` | ❌ 私有 | 跨平台静默打印桌面客户端（Electron） |

## 各框架接入导航

每个宿主框架一份接入文档，含最小操作方法 + AI 编程工具提示词。

| 框架 | 文档 | 接入形态 | 可运行示例 | 端口 |
| --- | --- | --- | --- | --- |
| Vue 3 | [用户使用文档 · Vue 3](./docs/guide/02-vue3.md) | `@worm-print-platform/canvas/vue3` 组件门面 | `demos/apps/vue3` | 9331 |
| Vue 2.7 | [用户使用文档 · Vue 2.7](./docs/guide/03-vue2.md) | `<print-designer>` + `registerAll()` | `demos/apps/vue2` | 9332 |
| React 18 | [用户使用文档 · React 18](./docs/guide/04-react.md) | `<print-designer>` + `addEventListener` | `demos/apps/react` | 9335 |
| jQuery / 原生 JS | [用户使用文档 · jQuery/原生 JS](./docs/guide/05-jquery.md) | UMD 直挂 `window.WormPrintCanvas` | `demos/apps/jquery` | 9334 |

- 老用户迁移（含 AI 迁移提示词）：[docs/migration-worm-vue3-print.md](./docs/migration-worm-vue3-print.md)
- 五个 demo 的总览页在 `:9300`，一条命令拉起：`npm run dev:demos:all`

## 插件化自定义元素

设计器只保留通用机制，具体元素由插件包提供。官方参考实现 `@worm-print-platform/plugin-echarts` 用一个插件注册十类图表，源码位于插件市场 `marketplace/plugins/echarts/`。插件分两层契约（按元素 `type` 对齐）：

| 层 | 入口 | 负责 |
| --- | --- | --- |
| 元素语义 | `core/designer` 的 `defineElementPlugin` | kind 类型、默认值、属性元数据、绑定、出图、校验 |
| 设计器 UI | `plugin-kit` 的 `defineElementUI` | 画布与属性台的 DOM 渲染，一份 UI 零框架消费 |

```ts
// 市场口径：一次副作用 import 完成插件描述符 + 设计器 UI 注册
import '@worm-print-platform/plugin-echarts'
// 按子路径按需引入
import '@worm-print-platform/plugin-echarts/kit'
import '@worm-print-platform/plugin-echarts/ui'
```

自定义插件写法见 [packages/plugin-kit/README](./packages/plugin-kit/README.md)。

插件市场（索引与插件源码常驻本仓 `marketplace/`，三源安装、缺省最新稳定版）见
[用户使用文档 · 插件安装与配置](./docs/guide/07-plugin-install.md)，索引格式与命名规范见
[插件市场规范](./docs/plugin-market-spec.md)。百度图表插件源码真源在
`marketplace/plugins/echarts/`，同一源码发布 `@worm-print-platform/plugin-echarts`（市场主口径）与
`@worm-print-platform/echarts`（兼容镜像，存量依赖零改动），两者 README 统一为市场口径。

## 桌面客户端（静默打印）

客户端用于**链路 C**，安装包随 GitHub Releases 分发：

👉 [v1.7.1 安装包 & SHA256SUMS](https://github.com/worm-longliu/worm-print-platform/releases/tag/v1.7.1)（macOS x64 / arm64、Windows x64 与 Linux x64 均已随 v1.7.1 重新打包上传）

<!-- 维护提示：仅当新版确实重新打包并上传客户端安装包（release 资产存在）时，才替换下方直链与版本号；纯设计器发版请保留历史链接。本轮 v1.7.1 已重新打包并上传 mac / win / linux 安装包。规则见 .agents/skills/releasing-official-version/references/version-carriers.md -->

### 下载客户端安装包

安装包**不在 npm 发布，也不入仓库**，而是作为 GitHub 发行版（Releases）的附件提供：

> **[GitHub Releases 页面](https://github.com/worm-longliu/worm-print-platform/releases)** —— 点击下载，无需登录。macOS / Windows / Linux 最新安装包均来自 `v1.7.1`（正式版，Release 标记为 Prerelease=false）。

下表是客户端安装包完整直链，可直接点击或复制。macOS / Windows / Linux 均为 `v1.7.1` 重新打包版本。

| 安装包直链 | 适用系统 |
| --- | --- |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-mac-x64.dmg](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-mac-x64.dmg) | Intel Mac |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-mac-arm64.dmg](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-mac-arm64.dmg) | Apple Silicon Mac |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-win-x64.exe](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-win-x64.exe) | Windows 10 / 11 x64（NSIS 安装程序，可选择安装目录、创建桌面快捷方式） |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-amd64.deb](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-amd64.deb) | Debian / Ubuntu x64（`sudo apt install ./<文件>`） |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-x86_64.rpm](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-x86_64.rpm) | Fedora / RHEL / openSUSE x64（`sudo rpm -i <文件>`） |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-x86_64.AppImage](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/WormPrintClient-1.7.1-linux-x86_64.AppImage) | 任意 x64 发行版，免安装单文件（需 `libfuse2`） |
| [https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/SHA256SUMS-v1.7.1.txt](https://github.com/worm-longliu/worm-print-platform/releases/download/v1.7.1/SHA256SUMS-v1.7.1.txt) | v1.7.1 macOS / Windows / Linux 安装包的 SHA-256 校验和 |

下载不动或速度很慢时（GitHub 附件在国内直连常掉速，大文件容易中途断开）：

- 复制上表任意一条链接，粘贴到**迅雷**、IDM、qBittorrent 等支持断点续传的下载工具新建任务即可，安装包本身没有限制来源；用浏览器另存为时若提示失败，重试同一链接通常就能续上。
- 连 [Releases 页面](https://github.com/worm-longliu/worm-print-platform/releases) 本身都打不开时，说明是 GitHub 访问受阻而非文件过大：换用可访问 GitHub 的网络或代理后重试，或直接按下方[手工打包速查](#手工打包速查)自行打包（Gitee 侧的发行版只有源码包，没有安装包附件）。
- 下载工具有时会在文件名后追加 `(1)` 等重复标记，安装前核对一下文件名即可。
- 无论走哪条途径，装前都用 `SHA256SUMS-v1.7.1.txt` 核对一次：校验和不一致说明文件不完整或被替换，请重新下载。

下载后可与安装包放在同一目录校验完整性（Linux 用 `sha256sum -c`）：

```bash
shasum -a 256 -c SHA256SUMS-v1.7.1.txt
```

- **安装包未做 Developer ID 签名与公证**（本项目没有 Apple Developer ID 与 Windows 签名证书），首次打开会被系统拦截：macOS 执行 `xattr -dr com.apple.quarantine /Applications/WormPrintClient.app`，或在 系统设置 → 隐私与安全性 点「仍要打开」；Windows 在 SmartScreen 提示「未知发布者」页点「更多信息」→「仍要运行」。
- **Linux 三个包在 x64 的 Docker 容器内交叉构建，未经 Linux 真机安装与出纸验证**（出纸依赖 CUPS）。deb/rpm 内的 `chrome-sandbox` 为非 setuid（`0755`），启动若报 `SUID sandbox helper` 错误，需启用非特权用户命名空间或临时加 `--no-sandbox`；只提供 fuse3 的发行版（如 Ubuntu 24.04）跑 AppImage 前先装 `libfuse2`，或用 `--appimage-extract-and-run`。本版不提供 `snap` 与 Linux arm64 包。
- 发行版里同批出现的 `*.zip` 与 `*.blockmap` 是自动更新用的中间产物，客户端未接自动更新，**请下载 `.dmg` / `.exe` / `.deb` / `.rpm` / `.AppImage`**。
- **Gitee 用户请前往上面的 GitHub 地址下载**：Gitee 发行版附件单文件上限 100MB，超过该体积的安装包只能挂在 GitHub。

客户端本地 WebSocket 默认监听 `127.0.0.1:17521`，宿主用 `@worm-print-platform/core/client` 的 `PrintClient.printHtml()` 静默出纸，无对话框。

### 手工打包速查

```bash
npm run pack:client          # 全平台（mac + win）安装包
npm run pack:client:mac      # 仅 macOS（Intel + Apple Silicon）
npm run pack:client:win      # 仅 Windows x64 NSIS（macOS 可交叉构建）
npm run pack:client:linux    # Linux（Docker 容器内，deb / rpm / AppImage）
npm run pack:client:dir      # 绿色目录版（免安装，宿主平台）
npm run pack:client:release  # 安装包 + SHA256SUMS + 发行版上传命令
```

> 首次构建另一架构 / 平台时，electron-builder 需拉取对应工具链；国内网络建议先设镜像。完整打包说明、Linux Docker 前置条件、产物命名与 GitHub 发行版上传步骤见 [clients/client/README.md](./clients/client/README.md#打包)。

## AI Agent 配套技能

仓库随源码维护四个技能包（`skills/` 目录），AI Agent 接入时先装规范再动手：

| 技能 | 覆盖范围 |
| --- | --- |
| `worm-print-platform-integration` | 全形态宿主集成：NPM 门面与 `<print-designer>` 契约、三条打印链路、故障排查 |
| `worm-print-platform-i18n` | 自定义语言包：骨架生成、校验、人工审核对照表、三端接入与排错 |
| `worm-print-platform-mcp` | 桌面 MCP 工具：模板会话、渲染预览、视觉回读与参考图比对 |
| `worm-print-platform-security` | 只读安全体检：桌面客户端鉴权、render 密钥、静态设计器与宿主、dev server；分级报告与最小修复 |

### 快捷安装（可一键复制）

默认源 **GitHub 优先，失败自动回退 Gitee**；默认目录 `.agents/skills/`。在**你的项目根目录**执行：

```bash
npx @worm-print-platform/skills worm-print-platform-integration --force
npx @worm-print-platform/skills worm-print-platform-i18n       --force
npx @worm-print-platform/skills worm-print-platform-mcp         --force
npx @worm-print-platform/skills worm-print-platform-security    --force
```

**指定 Gitee 源**（国内网络快，可选）：

```bash
npx @worm-print-platform/skills worm-print-platform-integration \
  --repo https://gitee.com/liulong_oschina/worm-print-platform.git --force
```

**自定义安装目录**（可选）：

```bash
# 常见目录：Claude Code → .claude/skills · Qoder → .qoder/skills · 用户级 → ~/.agents/skills
npx @worm-print-platform/skills worm-print-platform-integration --dir .claude/skills --force
```

## 发布

```bash
npm run publish:npm       # core → plugin-kit → canvas → echarts → skills 按依赖序同批发布
npm run publish:canvas    # 仅补发 canvas
npm run publish:dry-run  # 干跑（build + test + 逐包 publish --dry-run）
```

CI 发布走 `.github/workflows/publish-npm.yml`，认证优先 Trusted Publishing（OIDC）。`contract` / `mcp` / `render` / `client` 不发布到 npm，随客户端 Electron 打包分发。

## 贡献

欢迎 bug 修复、文档改进、示例补充与功能建议。请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)，改动前确认分层与包边界不被破坏。

- 提交信息、Issue、PR 一律使用中文
- 安全漏洞请私信维护者，见 [SECURITY.md](./SECURITY.md)
- 参与社区讨论即表示同意 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)

## 仓库地址

| 平台 | 地址 |
| --- | --- |
| GitHub（主仓） | https://github.com/worm-longliu/worm-print-platform |
| Gitee（镜像） | https://gitee.com/liulong_oschina/worm-print-platform |
| npm scope | https://www.npmjs.com/org/worm-print-platform |
| 在线演示 | https://worm-longliu.github.io/worm-print-platform/ |

## 支持 & 赞赏

本项目基于 MIT 协议免费开源，赞赏纯属自愿、与授权和服务无关。如果你觉得这套工具帮到了自己，欢迎扫码请作者喝杯咖啡；赞赏后在 Issue 留言昵称可登记进公开名单。也欢迎扫码加入「开源软件&AI软件开发沟通交流」微信群参与讨论。

<p align="center">
  <img src="./docs/images/wechat-group.jpg" width="150" alt="微信群聊二维码" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./docs/images/wpay.png" width="150" alt="微信赞赏码" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./docs/images/alipay.jpg" width="150" alt="支付宝赞赏码" />
</p>

### 贡献者名单

感谢以下朋友的支持（登记方式见上文）：

| 来源 | 昵称 | 贡献方式 |
| :---: | --- | --- |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | 青\*\*\*\* 侠 | 赞赏 |
| <img src="./docs/images/douyin.svg" width="18" alt="抖音" /> | Z\*\*\*\*D | 赞赏 |
| <img src="./docs/images/douyin.svg" width="18" alt="抖音" /> | 程\*\*\*\*已 | 赞赏 |
| <img src="./docs/images/douyin.svg" width="18" alt="抖音" /> | 天\*\*\*\*夜 | 赞赏 |
| <img src="./docs/images/github.svg" width="18" alt="GitHub" /> | C\*\*\*\*g | 代码贡献（特别鸣谢：多次提交 PR） |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | l\*\*\*\*n | 赞赏 |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | 蚂\*\*\*\*象 | 赞赏 |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | \*\*\*\*\*\*里 | 赞赏 |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | B\*\*\*\*i | 赞赏 |
| <img src="./docs/images/wechat.svg" width="18" alt="微信" /> | 程\*\*\*\*已 | 赞赏 |

## License

[MIT](./LICENSE) © 2026 worm
