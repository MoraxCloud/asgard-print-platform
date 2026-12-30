# 项目规则

> 只追加。每条规则带证据；与 `AGENTS.md` 冲突时以 `AGENTS.md` 为准。

### 2026-12-15 08:33 (opencode) 单位铁律：模板与纸面禁 px
- 模板数据与输出纸面一律用 `mm`（布局/位置/几何）与 `pt`（字号/边框）；CSS px 只允许设计器交互层 DOM 量测与面板 UI，写回模型前必须经 `packages/core/src/unit-system.ts` 换算。
- 证据：`AGENTS.md:28`；守卫测试 `packages/core/src/unit-system.px-rule.test.ts`。

### 2026-12-15 08:33 (opencode) 分层单向依赖
- `core` → `plugin-kit` → `canvas` → 宿主；`core`（除 `/browser`）与 `plugin-kit` 禁 Vue/React/Lit；`canvas` 仅 `src/vue3/*` 可 import `vue`；跨包引用只走 `exports` 子路径，禁相对路径穿透 `src/` 或 `dist/`。
- 证据：`AGENTS.md:29`。

### 2026-12-15 08:33 (opencode) 插件同权：双层注册表
- 新元素或扩展必须经 `core/designer` 的 `defineElementPlugin` 与 `plugin-kit` 的 `defineElementUI` 注册；`canvas` 核心/外壳不得硬编码具体插件元素分支。
- 证据：`AGENTS.md:30`。

### 2026-12-15 08:33 (opencode) 单一真源，禁改派生产物
- 禁手改 `packages/echarts/dist`、`packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts` 与各包 `dist/`；ECharts 改 `marketplace/plugins/echarts/src`，样式/图标改 `packages/core/src/styles/*` 后跑派生脚本；界面与插件文案走 `core/i18n`。
- 证据：`AGENTS.md:31`。

### 2026-12-15 08:33 (opencode) 安全与同构
- 禁 `eval`、`new Function` 与未净化的危险 HTML 注入；渲染与分页规则在 `core` 同构维护，浏览器预览、`render` 服务端与 `client` 三端产出一致，禁单端私有渲染补丁。
- 证据：`AGENTS.md:32`。

### 2026-12-15 08:33 (opencode) 分支与 GitHub 访问
- 默认在 `master` 直接开发；需要隔离工作区时由用户明确提出。
- `github.com` HTTPS 直连可能不可达：GitHub API 用 `gh` CLI，git 拉取/推送用 SSH 远端，外部二进制走镜像。
- 证据：`AGENTS.md:36`、`AGENTS.md:74`；2026-12-15 fetch 实测 HTTPS 报 HTTP2 framing 错误、SSH 成功。

### 2026-12-19 21:38 (opencode) 提交即双端推送
- 用户明确要求：只要代码提交并推送，就必须同时推送到 Gitee 与 GitHub 两个仓库，不得只推一端。
- 远端对应：Gitee = `gitee`（`git@gitee.com:liulong_oschina/worm-print-platform.git`）；GitHub = `origin`（`git@github.com:worm-longliu/worm-print-platform.git`）；两端均为 SSH。
- 证据：用户 2026-12-19 会话指示；`git remote -v`。

### 2026-12-26 08:25 (workbuddy) 表达式全路径铁律
- 新建/升级模板的数据源（`dataSource`）与字段绑定表达式、表达式弹窗展示/插入/复制的 key 一律为全路径 `{...}`；严禁循环/嵌套作用域裸短字段与隐式数据源推断；循环优先相对全路径（`{groups.lines.name}`），固定取某组/项才用 `[n]`（`{groups[1].usage}`）；路径解析统一走 `core` 的 `packages/core/src/render/path.ts`；新建/升级模板显式声明 `dataSourceVersion: 2`；历史无标记模板零迁移、不批量改写。
- 证据：`AGENTS.md` 第三节「表达式全路径铁律（强制）」；`docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-25-datasource-expression-fullpath-requirements.md`（R1–R4）与 `docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-26-datasource-fullpath-decisions.md`（D1–D5、D7）；用户 2026-12-26 会话明确指示升级为项目铁律。

### 2026-12-28 16:35 (workbuddy) 禁用动态属性，统一用规则引擎替代
- 设计器隐藏 `dynamic` JSON 与全部属性旁 `fx` 快捷绑定入口（元素页高级设置收敛为「① 定位与打印」「② 危险操作」），属性搜索移除 `ad-bindings`；core 求值、契约校验与存量模板渲染兼容保留，不批量改写历史模板。
- 新建/升级模板禁用 `dynamic` 属性表达式，改用 `rules`（始终生效用 `when: "true"`，表达式动作值以 `=` 开头）与内容表达式 `formatter` / `dataSource`；已在 `skills/worm-print` 核心铁律、模板编写/schema 参考及 `validate_template.py`（strict 报 ERROR、存量报 WARN）固化并同步镜像。
- 证据：用户 2026-12-28 指示「动态属性先隐藏……使用规则引擎和表达式进行替代……在对应的技能中也增加相应的规则」；`packages/canvas/src/shell/property-panel.ts`、`skills/worm-print/SKILL.md`、`docs/guide/12-logic-engine.md`。

### 2026-12-29 (workbuddy) 页面关键元素隐藏用页面 rules，全隐藏报 NO_PRINTABLE_PAGE
- 新建/升级模板的页面级显隐与背景/水印动态一律写页面 `rules`（单页顶层 / 多页 `pages[i]`），目标仅允许 `visible`、`pageBackground`、`watermark.color`、`watermark.text`、`watermark.visible`、`watermark.opacity`；关键元素全部缺失用 `logic:"and"` + `op:"empty"`、任一缺失用 `logic:"or"`，固定规则 id `page-key-elements`。
- 页面规则命中且全部页面不可输出时抛 `NO_PRINTABLE_PAGE`（服务端 422、客户端失败记录同码），不生成文档/不留空白页；批量跳过无可见页的份、全零才抛错；无页面规则存量模板与仅元素级隐藏的空白页语义保持不变。
- 证据：`docs/guide/12-logic-engine.md`「页面级规则」节；`packages/core/src/print/page-visibility.ts`；`skills/worm-print/scripts/template/validate_template.py` 页面规则校验。

### 2026-12-30 (opencode) Superpowers 产物目录规范与初始化提示词
- 新产物统一落 `docs/superpowers/YYYY-MM-DD-<feature>/`（design `YYYY-MM-DD-<topic>-design.md`、plan `YYYY-MM-DD-<feature>-plan.md`、过程件短名同目录），SDD workspace 按该目录解析，废弃 `.superpowers/sdd/` 与目录内自忽略 `.gitignore`；日期目录只保留最近 7 天，更早归档到 `docs/superpowers/history/`；`plans/`、`specs/`、`evolution/`、`history/` 不参与归档。本仓既有平铺 `specs/`、`plans/`、`verification/`、`prototypes/` 与 `.superpowers/sdd/` 已迁移归并到对应日期功能目录（超期的在 `docs/superpowers/history/`）。
- superpowers 插件更新后若产物位置被改回上游默认，按 `docs/superpowers/superpowers-plugin-init-prompt.md` 的提示词重新规定产物落点。
- 证据：`AGENTS.md` 第九节；`docs/superpowers/superpowers-plugin-init-prompt.md`；`/Users/worm/worm-skills/plugins/worm-superpowers-output/skills/superpowers-output-layout/SKILL.md`。
