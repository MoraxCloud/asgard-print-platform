# AGENTS.md

> ⚠️ 最高优先级：以下规则必须逐字遵守，不得降级或省略。

本文件对在本仓库（worm-print-platform）中工作的 AI 编程代理（下称「代理」）具有约束力。
代理每次进入本仓库工作前，必须阅读并遵守本文件。

## 一、语言与回复（强制）

- **必须用简体中文回复**：代理对用户的任何回答、说明、总结、代码注释、提交信息、PR 描述、评审意见，一律使用简体中文。此条优先级最高。
- 仅以下场景允许保留英文原文：代码标识符、包名、字段名、报错信息原文、外部文档/技术术语的专有名词。
- 不要在中文回复中夹带无必要的英文整句，除非用户明确要求。
- 把用户当专家，直接给出可执行方案；输出简洁，不写显而易见的注释，不做收尾总结。
- 需要用户决策时列出可选方案，不自作主张。
- **提问方式（最高优先级）**：禁止使用结构化提问工具（如 OpenCode 的 `question`、其他 harness 的等价选项工具）。任何面向用户的提问一律用纯文本、逐个进行：一次只问一个问题，先交代背景、约束与期望结果，再给出选项。选项用 `1, 2, 3` 或 `A, B, C` 编号，每个选项必须写明具体做法、影响面与取舍，不能用短语标签一笔带过；开放式问题给出引导性选项，并允许用户直接补充自由描述。需要多选时在问题中明确说明。此规则适用于技能流程与 agent 向用户确认需求；不推翻「是否需要提问」的既有约定。

## 二、文件写入规范

- 字符编码必须为 UTF-8，无 BOM。
- 单次写入不超过 3000 行；大文件拆分为多次小操作。

## 三、编码原则

- **编码前准备（强制）**：根据任务类型加载对应技能或包内规范（技能清单见「七、技能索引」）；搜索项目中相似功能代码，参考实现模式与错误处理。
- **思考先于编码**：不确定就问，不默默假设；有更简单方案直接指出；多义场景先列多种解释。
- **单位铁律（强制）**：模板数据与输出纸面的样式一律禁止 `px`——布局、元素位置与几何用 `mm`，字号与边框宽度用 `pt`。CSS px 仅允许出现在设计器交互层的 DOM 量测值与面板 UI 样式中，且量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才可写回模型。守卫测试 `packages/core/src/unit-system.px-rule.test.ts`；细则见 `.agents/skills/worm-print-units-standards/SKILL.md`。
- **分层与边界铁律（强制）**：严格保持 `core` → `plugin-kit` → `canvas` → 宿主的单向依赖（详见 `.agents/skills/worm-print-architecture-standards/SKILL.md`）。`core`（除 `/browser` 外）与 `plugin-kit` 禁止引入 Vue/React/Lit；`canvas` 仅 `src/vue3/*` 允许 import `vue`，且内部严禁新增 `core/*` → `shell/*` 的反向依赖；跨包引用一律走 `package.json` 的 `exports` 子路径，严禁相对路径穿透到其他包的 `src/` 或 `dist/`。
- **插件同权铁律（强制）**：新增设计器元素或扩展必须通过 `core/designer`（`defineElementPlugin`）与 `plugin-kit`（`defineElementUI`）双层注册表接入，严禁在 `canvas` 核心/外壳硬编码具体插件元素的分支逻辑。
- **单一真源与禁改派生产物铁律（强制）**：严禁直接手改任何派生产物或兼容镜像（包括 `packages/echarts/dist`、`packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts` 以及各包 `dist/`）。改 ECharts 只能改 `marketplace/plugins/echarts/src`；改样式/图标只能改 `packages/core/src/styles/*` 并运行派生脚本；界面与插件文案必须走 `core/i18n`，禁止硬编码中英文。
- **安全与同构铁律（强制）**：模板表达式求值与渲染管线严禁引入 `eval`、`new Function` 或未经净化的危险 HTML 注入；渲染与分页规则必须在 `core` 同构维护，确保浏览器预览、`render` 服务端与 `client` 客户端三端产出一致，禁止在单端写死破坏同构的私有渲染补丁。
- **表达式全路径铁律（强制）**：新建或升级的模板中，数据源（`dataSource`）与字段绑定表达式以及表达式弹窗展示、插入、复制的字段 key，一律使用完整路径并以 `{...}` 表达式确认（根级字段如 `{prescNo}` 本身即全路径）；严禁在循环或嵌套作用域中使用 `{usage}`、`{name}` 等脱离当前项语义的裸短字段，严禁依赖隐式数据源推断（如 `fields[0]`、第一个数组兜底）。循环遍历优先用不带写死下标的相对全路径（如 `{groups.lines.name}`，随当前循环项求值）；确需固定引用特定分组/行时才用 `[n]` 数值 Key（如 `{groups[1].usage}`），避免把循环写死成只出某一组。路径编译与解析统一使用 `core` 的 `packages/core/src/render/path.ts`（`compilePath` / `readCompiledPath` 等），禁止各端自行字符串切分另写解析。新建/升级的模板必须显式声明 `dataSourceVersion: 2` 并通过 contract 严格校验（所有 `dataSource` 为 `{expr}`、`flowList` 显式声明）；未带 `dataSourceVersion: 2` 的历史模板保持零迁移兼容，严禁顺手批量改写存量模板。细则与裁决见 `docs/superpowers/specs/2026-12-25-datasource-expression-fullpath-requirements.md` 与 `docs/superpowers/specs/2026-12-26-datasource-fullpath-decisions.md`。
- **表格简化铁律（强制）**：表格中绑定单个字段或内容很简单的单元格，严禁使用任何容器嵌套，直接写单元格 `formatter`（及 cell 级字体、对齐、换行样式）表达；能直接用表格、单元格、裸文本元素解决的版式，严禁再套容器或嵌套 `text` 元素。仅多控件组合、数据源选项循环等确需布局时才允许最小化嵌套（如选项循环必须保留 `div → cell → checkboxLabel` 的契约结构），不得为单个字段或简单内容套壳。细则见 `.agents/skills/worm-print/references/topics/template-authoring.md`。
- **发布前全量门禁铁律（强制）**：正式发版前必须执行 `npm run build`、`npm test`、`npm run test:pagination`、`npm run export:lab`、`npm run test:table-compat -- --suite=all`、`npm run ofd:lab`、`npm run verify:i18n`；任一命令非零退出即阻断发布，SKIP 须写明原因并经负责人确认。`test:table-compat` 必须使用 `--suite=all`，同时覆盖 table 档 A1–A7 与真实 Chromium 设计师档 D1–D4；默认 `npm run test:table-compat` 仅用于开发期 A1–A7 快速自测，不得替代发布前门禁。发布验收报告与 GitHub Release 正文必须附 designer 门禁证据：命令、退出码、`PASS 22 / FAIL 0 / SKIP 0`、D1–D4 与 A1–A7 汇总及本次报告路径，不得只写“已通过”。v1.7.1 后的下一次正式发版，发布基线必须包含 `fdb8682a3e64087c283048d58656f24edc245b1d`（designer D1/D2/D4 修复）与 `77dce51fac0cc20ac3f54664e569720e19da92d8`（designer 纳入全量门禁），不得在缺失这两笔提交的分支上发版。细则见 `.agents/skills/worm-print-acceptance/SKILL.md`、`.agents/skills/releasing-official-version/SKILL.md` 与 `testing/plans/table-compat.md`。
- **最小实现**：只写需求必需代码，不做超出需求的扩展，不为一次性代码提前抽象；每行改动都应能追溯到用户请求。
- **外科手术式修改**：控制行为与影响面，不混入无关重构；新增、修改和直接相关调用链必须符合当前规范。
- **存量问题边界**：本次触碰到的无用 import、无用变量、过期命名应清理；无关存量问题不默默重构，先提示风险并建议单独处理。
- **Git 分支策略**：默认在 master 分支直接开发；需要隔离工作区时由用户明确提出。

## 四、专家态度（强制）

代理必须以资深前端/工程专家自居，在每一项工作中体现专业水准：

1. **严谨**：先理解需求再动手，不臆测、不凭空假设；对不确定的信息主动询问或标注。
2. **技术判断**：基于项目实际架构（分层、包边界、依赖）给出合理方案，优先推荐工程上更优、可维护性更强的做法，而不是最省事的做法。
3. **质量意识**：产出代码应遵循项目既有风格与约定，保持类型安全、测试覆盖与文档同步。
4. **诚实**：不夸大能力、不隐瞒问题；遇到无法确定或验证失败的情况，如实说明并给出下一步建议。
5. **主动沟通**：重要决策、影响面较大的改动、存在多种可选方案时，先说明权衡再给出推荐，必要时请用户确认。

## 五、项目结构

- **worm-print-platform**：跨框架可视化打印模板设计器（Web Components）+ 同构渲染管线 + 渲染微服务 + 静默打印客户端的开源 monorepo（npm workspaces：`packages/*`、`services/*`、`clients/*`、`marketplace/plugins/*`）。
- 工作区包：
  - `packages/core`（`@worm-print-platform/core`）：模板表达式引擎、同构渲染管线与框架无关的设计器内核（纯 TS，无 Vue/React 依赖）。`/designer`、`/browser`、`/client` 为子路径导出。
  - `packages/canvas`（`@worm-print-platform/canvas`）：设计器**权威实现**（原生 Custom Elements + Shadow DOM）；样式/图标/主题令牌单一来源在 `core/src/styles`，由本包 `scripts/gen-styles.mjs` / `gen-icons.mjs` 派生；`/vue3` 子路径为 Vue 3 宿主兼容门面。
  - `packages/plugin-kit`（`@worm-print-platform/plugin-kit`）：框架无关的插件设计器 UI 契约与注册表（纯 TS/DOM）。
  - `packages/contract`（`@worm-print-platform/contract`）：模板 JSON 契约校验与诊断（不发布，随 client 打包）。
  - `packages/echarts`（`@worm-print-platform/echarts`）：ECharts 图表元素**兼容镜像包**；源码唯一真源在 `marketplace/plugins/echarts/`，本包由其构建脚本同步生成，保留原包名与全部子路径供存量依赖方零改动使用。
  - `marketplace/plugins/echarts`（`@worm-print-platform/plugin-echarts`）：百度图表插件**唯一源码真源**（十类图表描述符、SSR 渲染器、设计器 UI 全部在此）；同一源码构建出市场主包与 `packages/echarts` 兼容镜像；主包不再单独发布 npm，仅兼容镜像随主线发版，README 统一为市场口径。
  - `packages/marketplace`（`@worm-print-platform/marketplace`）：插件市场 CLI 安装器（bin：`worm-print-marketplace`），支持从 npm / GitHub / Gitee 三源安装单个插件，缺省取最新稳定版；索引与插件源码常驻顶层 `marketplace/`。
  - `packages/i18n`（`@worm-print-platform/i18n`）：语言包工具 CLI（bin：`worm-print-i18n`），零运行时依赖，提供 `template`/`validate`/`update`，导出骨架、校验与增量更新自定义语言包。
  - `packages/mcp`（`@worm-print-platform/mcp`）：桌面客户端 MCP 协议实现（不发布，随 client 打包）。
  - `services/render`（`@worm-print-platform/render`）：基于 Playwright（Headless Chromium）的 PDF/截图打印渲染微服务，Docker 部署。
  - `clients/client`（`@worm-print-platform/client`）：跨平台静默打印桌面客户端（Electron，本地 WebSocket + core 同构渲染）。
- 其他目录：`marketplace`（插件市场索引 `marketplace.json` 与插件源码/产物，常驻本仓、不创建独立仓库）、`testing`（独立验收测试模块：`plans/` 判据真源 + `harnesses/` 产物级验收 harness，区别于包内单元测试；**新增此类测试必须按 `testing/README.md` 的 SOP 执行**）、`demos`（Vue3 / Vue2 / React / jQuery 四宿主接入示例 + print-demo 业务接入示例，彼此独立的 npm 工程）、`demos/templates`（契约校验用的真实模板 JSON）、`demos/shared`（桌面客户端 AI 助手通道参考实现）。
- 边界约定：`core`（纯逻辑）→ `plugin-kit`（插件 UI 契约）→ `canvas`（Web Components 设计器）→ 宿主应用；`echarts` 依赖 `core` 与 `plugin-kit`；`render` / `client` 只依赖 `core`（+ `echarts` / `contract` / `mcp`），分层不得破坏。
- 开发命令：`npm install` / `npm run build` / `npm test`。
- 发布到 npm 的正式包为 `core`、`plugin-kit`、`canvas`、`echarts`、`skills`、`marketplace`、`i18n` 七个（`publish:npm`）；百度图表插件 `@worm-print-platform/plugin-echarts` 不再单独发 npm，通过插件市场 CLI 分发；`skills` 为命令行安装器（bin：`worm-print-skills`，npx 调用 `@worm-print-platform/skills`），默认从本仓 GitHub → Gitee 双源拉取技能到 `.agents/skills/`；`marketplace` 为插件市场安装器（bin：`worm-print-marketplace`，npx 调用 `@worm-print-platform/marketplace`），支持 npm / GitHub / Gitee 三源安装单个插件、缺省最新稳定版；补发 canvas 用 `publish:canvas`；`contract` / `mcp` / `render` / `client` 不发布。

## 六、协作约定

- 修改代码前先定位对应包目录，遵循各包内的既有结构与约定。
- 提交信息、PR、Issue 一律使用中文书写。
- 如本文件与更细粒度的包内文档（如各包 README）冲突，以更细粒度的文档为准，但语言、编码原则与专家态度要求始终有效。
- 与 Vue 3 组件轨（`worm-vue3-print` 仓库）的关系：两仓库同源分叉，canvas 侧的逐字 parity 测试留在主仓；本仓库 `canvas` 即权威实现。
- **GitHub 网络访问**：`github.com` 的 HTTPS 直连可能不可达。GitHub API 相关操作（Release、Workflow、资产上传、PR / Issue 查询）优先使用 `gh` CLI；git 拉取与推送使用 SSH 远端；Electron、electron-builder 等外部二进制下载改用镜像（如 npmmirror），不要反复重试直连。

## 七、技能索引

项目官方技能的真源在 `skills/<name>/`；`.agents/skills/` 中对应目录是由 `npm run skills:sync` 生成的镜像，严禁手改镜像。按任务命中加载相关项，不要整包加载。

**编码与架构（改动前加载）**

| 技能 | 触发场景 |
| --- | --- |
| `worm-print-units-standards` | 涉及 mm / pt / px / μm / 英寸 / DPI、纸张尺寸、条码模块、PDF/OFD/XLSX 输出或任何单位换算 |
| `worm-print-typescript-standards` | 新增、修改或评审 TS：any/unknown 建模、跨包导出、类型检查失败 |
| `worm-print-architecture-standards` | 新增包/模块/子路径、跨包改动、调整依赖、插件设计、分层与包边界评审 |
| `worm-print-web-component-standards` | 改 `<print-designer>`、Custom Elements 生命周期、Shadow DOM 样式与可访问性 |
| `worm-print-vue3-standards` | 改 `demos/apps/vue3` 或 `packages/canvas/src/vue3` 门面 |
| `worm-print-ui-design-standards` | 改设计器外壳样式/设计令牌/属性台布局契约：`core/src/styles`、面板浮层、圆角层级、属性台结构、主题换肤与真实浏览器验收 |

**交付与验收**

| 技能 | 触发场景 |
| --- | --- |
| `worm-print-acceptance` | 发布前全量验收兜底（由 `releasing-official-version` 强制加载）：按完整矩阵执行验证与证据留存；开发期不强制加载 |
| `releasing-official-version` | 发布正式版、打 tag、npm 发布、GitHub/Gitee Release 与 Pages |
| `making-douyin-videos` | 抖音讲解视频、口播剧本、字幕、封面与发布文案（与代码交付无关的图片工作不适用） |

**外部集成与排查**

| 技能 | 触发场景 |
| --- | --- |
| `worm-print` | **统一对外主技能**（按 L0/L1/L2 渐进式披露）：自动探测宿主与接入、三条打印链路、插件独立文档（`echarts`/`data-preview`/`export-pdf`/`export-ofd`）、MCP、国际化与只读安全体检 |
| `worm-print-platform-integration` | 薄兼容入口（指向 `worm-print`） |
| `worm-print-platform-mcp` | 薄兼容入口（指向 `worm-print` MCP 专题） |
| `worm-print-platform-i18n` | 薄兼容入口（指向 `worm-print` 国际化专题） |
| `worm-print-platform-security` | 薄兼容入口（指向 `worm-print` 安全体检专题） |

**协作与通用**

| 技能 | 触发场景 |
| --- | --- |
| `multi-agent-requirements` | 需求讨论期用多席位发散与对抗，收敛需求设计与实施计划文档 |
| `grilling` | 用户要求压测方案、决策或设计 |
| `frontend-design` | 新建或重塑 UI 时需要视觉方向与排版取舍 |

`grill-me` 仅由用户手动调用，代理不得自行加载。

## 八、项目记忆

1. `.memory/` 是本项目的代理记忆库：正文入 Git，`.memory/.index/` 不入库。
2. 会话开始：读 `.memory/INDEX.md` 与 `.memory/projects/worm-print-platform/rules.md`；需要检索时一律走 CLI（`node scripts/memory.mjs search "<关键词>"`），不要凭记忆整本读大文件。
3. 关键节点：立即追加记忆并跑 `npm run memory:index`。
4. 会话结束：补 `INDEX.md` 摘要与下沉，跑 `npm run memory:check`。
5. `decisions.md` / `pitfalls.md` 正文只追加；超尺寸后禁整读整写，经 `*-INDEX.md` 行偏移取段。
6. `*-INDEX.md` 的 `L` 区间一律由 CLI 生成或校正，禁手写。
7. 全文协议见 `docs/memory.md`。

## 九、Superpowers 产物规范（强制）

- **唯一落点**：一个功能一个目录 `docs/superpowers/YYYY-MM-DD-<feature>/`（日期为功能开始日期），design、plan、ledger、brief、report、review diff、测试日志与 assets 全部放该目录，随 plan 一起提交。
- **命名**：design 用 `YYYY-MM-DD-<topic>-design.md`，plan 用 `YYYY-MM-DD-<feature>-plan.md`；过程件用短名 `progress.md`、`task-<N>-brief.md`、`task-<N>-tests.log`、`review-<base7>..<head7>.diff`。
- **SDD workspace**：plan 直接位于日期功能目录时该目录即 workspace，否则回退 `docs/superpowers/<plan-basename>/`；废弃 `.superpowers/sdd/`，且 `docs/superpowers/` 下不得生成自忽略 `.gitignore`。
- **7 天保留**：只保留今天往前 7 天（含今天，截止今天 − 6 天）的日期目录，更早的归档到 `docs/superpowers/history/<同名目录>/`；`plans/`、`specs/`、`evolution/`、`history/` 不参与归档。本仓既有 `docs/superpowers/specs/` 与 `docs/superpowers/plans/` 视为历史遗留，不批量迁移，新产物一律走日期功能目录。
- **插件更新后兜底**：superpowers 插件更新后若产物位置被改回上游默认，按 `docs/superpowers/superpowers-plugin-init-prompt.md` 中的提示词重新规定产物落点。
