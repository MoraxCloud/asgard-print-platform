---
name: worm-print
description: worm-print-platform 统一官方主技能：基于开源仓库地址自动探测宿主项目、逐个澄清业务需求，并按三层渐进式披露（L0 路由 → L1 场景专题 → L2 插件独立文档）完成宿主接入、打印链路、插件扩展、模板 JSON 生成与校验、MCP 模板操作、国际化与安全体检。
---

# worm-print（统一主技能 · L0 路由与编排）

> **渐进式披露铁律**：本文件为 L0 常驻路由层。**严禁一次性读取所有 `references/` 文档**；必须先完成探测与逐个澄清，仅按命中条件加载对应的 L1 专题（`references/topics/*.md`）与 L2 插件独立文档（`references/plugins/<plugin-id>.md`）。

## 一、核心铁律（强制）

1. **简体中文与逐个提问**：全程使用简体中文；向用户澄清需求时**一次只问一个问题**（优先使用结构化选项工具），禁止批量抛出纯文本问卷。
2. **单位铁律（禁 `px`）**：模板数据与输出纸面样式一律使用 `mm`（布局/几何）与 `pt`（字号/边框），禁止写入 `px`。
3. **单向分层与同号包**：严守 `core → plugin-kit → canvas → 宿主` 单向依赖；`@worm-print-platform/core`、`canvas`、`plugin-kit` 必须同版本号同批安装并更新锁文件；Vue 3 优先 `@worm-print-platform/canvas/vue3`，其余宿主使用 `<print-designer>` 原生 Custom Element。
4. **插件同权与更新源优先级**：插件统一通过注册表（`import` 即注册）或市场 CLI 接入，禁止在核心/宿主硬编码插件分支；安装与更新严格遵循 **`npm → Gitee → GitHub`** 顺序。
5. **安全与同构**：严禁生成 `eval` / `new Function` / 未净化危险 HTML；打印预览与输出必须复用 `core` 同构管线。
6. **禁止虚假验收**：严禁以静态类型检查冒充真实打印验收；验收结果必须如实区分「已验证项」与「环境受限未验证项」。
7. **字段全路径铁律**：新建/升级模板顶层必须声明 `dataSourceVersion: 2`；布局容器、表格、流式列表的 `dataSource` 一律写 `{expr}`（如 `"{goods}"`、`"{groups.lines}"`，流式列表显式声明）；所有字段绑定表达式一律写完整路径（根级字段 `{order.no}` 本身即全路径；循环/嵌套优先用不带写死下标的相对全路径如 `{groups.lines.name}`，确需固定某组/行才用 `[n]` 如 `{groups[1].usage}`），严禁 `{name}`、`{usage}` 等裸短字段、写死下标循环与 `fields[0]`/首个数组隐式推断；历史无标记模板保持兼容，不批量改写。
8. **表格简化铁律**：表格中绑定单个字段或内容很简单的单元格，严禁使用任何容器嵌套，直接写单元格 `formatter`（及 cell 级字体、对齐、换行样式）表达；能直接用表格、单元格、裸文本元素解决的版式，严禁再套容器或嵌套 `text` 元素。仅多控件组合、数据源选项循环等确需布局时才允许最小化嵌套（如选项循环必须保留 `div → cell → checkboxLabel` 的契约结构），不得为单个字段或简单内容套壳。
9. **禁用动态属性铁律**：新建或升级模板严禁写入 `dynamic` 属性表达式（含元素 `options.dynamic`、表格行/单元格 `dynamic`、模板/页面级 `dynamic`）；设计器已隐藏 `dynamic` JSON 与 `fx` 入口，该字段仅作存量模板渲染兼容。所有条件动作必须用声明式 `rules`（`when` + `set`，以 `=` 开头的值按表达式求值；始终生效用 `when: "true"`），内容类动态用 `formatter` / `src` / `checked` / `dataSource` 表达式。页面缺关键元素时整页隐藏用页面 `rules`（目标限 `visible` / `pageBackground` / `watermark.*`；全部缺失 `logic:"and"`、任一缺失 `logic:"or"`，条件 `op:"empty"`），全页面隐藏时抛 `NO_PRINTABLE_PAGE` 且不残留空白页。历史模板中的 `dynamic` 保持零迁移兼容，不主动批量改写。

## 二、五阶段自动接入状态机

### 阶段 1 · 只读探测宿主项目（不改码、不问已知事实）
只读检查宿主仓库的 `package.json`（及锁文件）、构建配置（Vite / Webpack / Rsbuild 等）、源码目录与风格、请求封装、UI 组件库、已装 `@worm-print-platform/*` 版本与 `.worm-print/plugins.json`。
输出简明「只读探测结果」（未知项标「未知」，禁止猜测），用 **1 个问题**请用户确认或纠正。

### 阶段 2 · 逐个澄清业务需求（一次一题，确认前不动手）
探测确认后，按顺序逐个确认（用户原始指令已明确的项直接跳过）：
1. **打印链路（可多选，默认推荐 A）**：A 浏览器打印 / B 服务端 PDF / C 桌面静默打印。
2. **可选官方插件（可多选，命中才加载对应 L2 独立文档）**：`echarts`（百度图表）/ `data-preview`（数据源预览）/ `export-pdf`（纯前端 PDF 导出）/ `export-ofd`（OFD 版式导出）/ 暂不需要。
3. **国际化配置**：是否需要多语言切换。
4. **模板管理（CRUD）**：是否需要新建或改造打印模板管理功能，以及模板 JSON（`elements`）与业务元信息的存储方式。

### 阶段 3 · 按需加载 L1 专题与 L2 插件独立文档（门控）
- 仅读取下表中**已命中**的 L1 专题与 L2 插件独立文档。
- 输出简明「接入方案与已读规范确认」（命中文档 + 拟装包与版本 + 拟改文件清单 + 验收路径）；无破坏性/基础设施变更时自动推进，涉及数据库迁移或新增服务时先获确认。

### 阶段 4 · 最小化自动实施
- 复用宿主现有路由、请求封装、权限与 UI 组件库，不引入额外 UI 依赖；不调用文档之外的组件方法或事件。
- 在已获确认的接入范围内自主完成依赖安装、代码改动与构建检查；仅遇缺凭据、真实设备/服务不可达、跨安全边界或业务歧义时暂停并一次询问一个决策。

### 阶段 5 · 真实链路验收（不打折扣）
- 构建与类型检查通过（命令标注 `cwd`）；
- 设计器保存模板 JSON 后重开可完整回填；
- 真实业务数据跑通所选打印链路（预览 → 打印/导出）；
- 每个已勾选插件按其 L2 独立文档的「验收步骤」逐项验证。

## 三、L1 场景专题路由表（按需单篇加载）

| 命中场景 | 按需加载文件 |
| --- | --- |
| 包安装与同号版本检查 | `references/topics/installation.md` |
| 宿主框架接入（Vue 3 / Vue 2 / React / jQuery / 原生） | `references/topics/framework-recipes.md` |
| 设计器 `<print-designer>` 属性、事件与方法 API | `references/topics/integration-api.md` |
| 全栈宿主最小清单与模板管理 CRUD | `references/topics/host-integration-guide.md` |
| 链路 A · 浏览器同构打印 | `references/topics/printing.md` |
| 链路 B · 服务端 PDF（`services/render`） | `references/topics/server-render.md` |
| 链路 C · 桌面客户端静默打印 | `references/topics/silent-print.md` |
| 插件更新判断与按框架安装（`npm → Gitee → GitHub`） | `references/topics/plugin-update-flow.md` |
| 宿主挂载 MCP 实时画布 | `references/topics/mcp-host-integration.md` |
| MCP 模板生成、校验、视觉回读与条码/针打专题 | `references/topics/mcp.md`（再按需读 `mcp-*.md`） |
| 打印模板 JSON 生成、校验与叠压检测（含字段全路径规范、表格网格行、图片定位、体检报告） | `references/topics/template-authoring.md`（再按需读 `template-schema.md` / `template-layout-recipes.md`） |
| 国际化语言包生成、校验与三端注入 | `references/topics/i18n.md` |
| 只读安全体检与报告输出 | `references/topics/security.md`（再按需读 `security-*.md`） |
| 新增插件编写独立文档规范 | `references/topics/plugin-authoring-guide.md` |
| 故障排查与已知边界 | `references/topics/troubleshooting.md` |

## 四、L2 插件独立文档索引（1:1 对应 `marketplace/marketplace.json`，按需加载）

> 仅在用户勾选、宿主依赖/`.worm-print/plugins.json` 检出，或 MCP `print_element_kinds` 返回对应 `kind` 时加载；未命中插件严禁预读。

| 插件 ID | 类别 | 独立文档 | 适用场景 |
| --- | --- | --- | --- |
| `echarts` | `element` | `references/plugins/echarts.md` | 10 类百度图表元素（柱/条/折/面/饼/环/散点/雷达/漏斗/仪表盘） |
| `data-preview` | `functional` | `references/plugins/data-preview.md` | 模板关联业务 JSON 数据的多标签弹窗预览 |
| `export-pdf` | `export` | `references/plugins/export-pdf.md` | 纯前端矢量 PDF 导出（字体子集、矢量条码、裁切/A4 拼版） |
| `export-ofd` | `export` | `references/plugins/export-ofd.md` | 纯前端 GB/T 33190 OFD 版式文档导出（矢量/位图回退、真 cmap 缺字校验） |
| `export-xlsx` | `export` | `references/plugins/export-xlsx.md` | 纯数据同源 Excel（.xlsx）导出（跳过分页、保留数值与条码文本、零冗余合并） |
