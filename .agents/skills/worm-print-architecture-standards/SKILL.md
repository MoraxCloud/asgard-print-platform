---
name: worm-print-architecture-standards
description: Use when 在 worm-print-platform 新增包/模块/子路径、跨包改动、调整依赖、设计插件，或评审分层与包边界。覆盖 core → plugin-kit → canvas → 宿主、echarts 兼容镜像、render/client 私有包、canvas 内部结构、公共导出、样式/i18n 单一真源、模板字段表达式全路径与变更影响矩阵。关键词：架构、分层、包边界、依赖方向、monorepo、插件架构、变更影响、公共导出、全路径表达式、dataSourceVersion。
metadata:
  version: "0.1.0"
  updated: "2026-12-08"
  status: draft-for-review
---

# worm-print-platform 架构规范

> **状态**：草案，等待人工评审。评审通过前不改动代码结构。
> **权威来源**：根 [README.md](../../../README.md) 的「架构与分层」、[CONTRIBUTING.md](../../../CONTRIBUTING.md) 的「分层与包边界」、各包 `package.json` 的 `exports`。文档与代码冲突时以 `exports` 和实际导出为准，并在评审中说明冲突。
> **先读**：根 `package.json`（workspaces/build 顺序）、`packages/*/package.json`、`packages/canvas/src/index.ts`、`packages/core/src/index.ts`。

## 0. 规则级别与存量口径

- **MUST**：必须遵守，违反即评审不通过。
- **SHOULD**：默认遵守；偏离需在提交说明或 PR 写清理由。
- **存量口径**：只约束新增和本次触碰的结构；不为了“架构纯洁”做无关重构。发现既有例外时，先记录在本文「已知例外」，单独排期处理。

## 1. 分层总图

```text
core（纯 TS：表达式引擎 + 同构渲染管线 + 设计器内核）
  ├─ designer  ── 框架无关的模型、工具、交互逻辑
  ├─ render    ── HTML 生成 / 数据绑定 / 分页
  ├─ browser   ── 浏览器端渲染适配器（依赖 DOM）
  ├─ node      ── Node 端执行器加载（依赖 node:fs）
  ├─ client    ── 桌面客户端 SDK（WebSocket/协议）
  └─ i18n      ── 无框架国际化引擎

plugin-kit（插件 UI 契约与注册表 ← core）
canvas（Web Components 设计器权威实现 ← core + plugin-kit）
  └─ /vue3   ── Vue 3 兼容门面（可选 peer）

marketplace/plugins/echarts（插件唯一源码真源 ← core + plugin-kit + echarts）
  └─ 同一源码构建 packages/echarts 兼容镜像

packages/echarts（兼容镜像 ← core + plugin-kit + echarts）
render（Playwright PDF 微服务 ← core + echarts）
client（Electron 静默打印 ← core + echarts + mcp）
contract（模板 JSON 契约 ← core）
mcp（MCP 工具库 ← core + contract）

宿主应用 ← Vue 3 / Vue 2 / React / jQuery / 原生 JS
```

## 2. 依赖方向

### ARC-01 MUST core 保持纯 TS

- `packages/core/src` 除 `browser/` 适配层外，不依赖 DOM、Vue、React、Lit。
- `core` 不得 import `@worm-print-platform/plugin-kit`、`canvas`、`echarts`、`render`、`client`。
- `core/node` 只能被 Node 侧使用；浏览器侧不得 import。
- `core/browser` 只能被浏览器侧使用；Node 侧不得 import（测试例外见「已知例外」）。

### ARC-02 MUST plugin-kit 只依赖 core

- `plugin-kit` 提供框架无关的插件 UI 契约与注册表。
- 不 import `canvas`、`echarts`、`render`、`client`。
- 不引入 Vue/React；插件 UI 用原生 DOM 契约（`ElementUI`）。

### ARC-03 MUST canvas 依赖 core + plugin-kit

- `packages/canvas` 的 dependencies 只有 `core`、`plugin-kit`、`dompurify`、`jsbarcode`、`qrcode`。
- `vue` 只是 optional peer，且只允许 `src/vue3/*` import。
- 主入口、`core/*`、`shell/*` 不得 import Vue/React/Lit。

### ARC-04 MUST echarts 依赖 core + plugin-kit

- `packages/echarts` 与 `marketplace/plugins/echarts` 依赖 `core`、`plugin-kit`、`echarts`。
- 不依赖 `canvas`、`render`、`client`。
- 兼容镜像不单独维护源码，见 ARC-24。

### ARC-05 MUST 私有包只依赖允许的下层

| 包 | 允许依赖 | 禁止依赖 |
| --- | --- | --- |
| `packages/contract` | `core`、`zod` | canvas、plugin-kit、echarts、render、client |
| `packages/mcp` | `core`、`contract`、MCP SDK、zod | canvas、plugin-kit、echarts、render、client |
| `services/render` | `core`、`echarts`、express、playwright | canvas、plugin-kit、client |
| `clients/client` | `core`、`echarts`、`mcp`、ws；`electron` 为 devDependency/运行时宿主 | canvas、plugin-kit、render |

### ARC-06 MUST 禁止反向依赖与循环依赖

```text
core → plugin-kit → canvas → 宿主
core + plugin-kit → echarts
core + echarts → render
core + echarts + mcp → client
core + contract → mcp
```

箭头只能向下。出现循环时先找共同下层模块，不要用动态 `import()` 或全局注册表掩盖设计问题。

### ARC-07 MUST 跨包只走 `exports`

- 宿主、demo、插件只 import 包名与子路径，例如 `@worm-print-platform/core/designer`。
- 禁止相对路径穿透：`../../packages/core/src/...`、`@worm-print-platform/core/dist/...`。
- 新增子路径同步 `package.json` 的 `exports`、构建配置、README/AGENTS。

## 3. 包与子路径职责

### ARC-08 core 子路径

| 子路径 | 职责 | 允许环境 |
| --- | --- | --- |
| `.` | 表达式引擎、函数库、渲染管线、安全/分页/文本适配等共用能力 | 同构 |
| `/designer` | 设计器模型、类型、插件注册表、能力位、交互纯逻辑 | 同构 |
| `/browser` | 浏览器渲染适配器、iframe 分页、条码/二维码、字体探测 | 仅浏览器 |
| `/node` | Node 端加载 DOM 执行器/字体探测 IIFE | 仅 Node |
| `/client` | 桌面客户端协议、传输、`PrintClient` | Node/Electron |
| `/i18n` | 无框架国际化引擎与内置语言包 | 同构 |
| `/styles/*` | 设计器共享样式、主题、图标清单 | 构建期/浏览器 |

- `designer` 与主入口的同名类型（如 `TemplateData`、`PaperSize`）是有意分离的：设计器完整模型 vs 渲染简化模型。不要为了“去重”强行合并。
- `core/node` 与 `core/browser` 不得互相 import；共享逻辑下沉到主入口或 `render`。

### ARC-09 canvas 子路径与内部结构

| 路径 | 职责 | 约束 |
| --- | --- | --- |
| `src/index.ts` | 包入口：元素类、`definePrintDesigner`、注册表、宿主契约导出 | 不自动注册；不 import Vue |
| `src/print-designer.ts` | `<print-designer>` 外壳装配、交互编排、宿主能力注入 | 不塞业务算法；不直接画 shell DOM |
| `src/host-contract.ts` | attribute/property/method/event/part/theme token 单一真源 | 变更升版本；契约测试对拍 |
| `src/core/store.ts` | 设计器状态 | 不依赖 shell DOM |
| `src/core/format.ts` | 格式栏语义 | 不依赖 shell DOM |
| `src/core/element-definitions.ts` | 元素定义注册表（内置 + 插件同权） | 不硬编码具体插件元素 |
| `src/core/plugin.ts` | 插件 UI 桥接 | 不硬编码具体插件元素 |
| `src/core/h.ts` | 兼容 shim：re-export `plugin-kit/dom` | 新代码优先直接 import `plugin-kit/dom` |
| `src/shell/*` | DOM 结构、控件、面板、画布、属性台 | 可 import core；不 import `print-designer`/`vue3` |
| `src/vue3/*` | Vue 3 门面 | 唯一允许 import `vue` 的位置 |

### ARC-10 MUST canvas 内部依赖方向

```text
host-contract ← print-designer → shell/* → core/*
                     ↑              ↓
                   vue3/*        plugin-kit/dom
```

- `shell/*` 可以 import `core/*`、`plugin-kit/*`、`host-contract`。
- `core/*` 不应 import `shell/*`；`print-designer` 负责把 shell 需要的上下文注入。
- `vue3/*` 只 import `print-designer`、`host-contract`、`core/designer` 类型，不直接操作 shell。
- `shell/*` 不 import `print-designer` 或 `vue3`，避免环。

### ARC-11 MUST 新增设计器元素走插件注册表

- 元素语义：`core/designer` 的 `defineElementPlugin` + `registerElementPlugin`。
- 设计器 UI：`plugin-kit` 的 `defineElementUI` + `registerElementUI`。
- 不在 `canvas` 里写死新元素类型、属性面板分支或渲染分支。
- 内置元素与插件元素走同一查询路径；插件可覆盖内置同 type，但要有明确理由。

### ARC-12 MUST i18n 与样式单一真源

- 界面文案走 `core/i18n`；不要在外壳/插件里硬编码中英文。
- 样式与图标唯一源：`packages/core/src/styles/designer.css`、`packages/core/src/styles/icon-manifest.json`。
- canvas 的 `src/styles/designer.css`、`src/core/icons.ts` 是派生产物，不手改；改源后运行 `npm run styles -w @worm-print-platform/canvas`。

## 4. 插件架构

### ARC-20 MUST 两层契约

| 层 | 入口 | 负责 |
| --- | --- | --- |
| 元素语义 | `core/designer` 的 `defineElementPlugin` | kind 类型、默认值、属性元数据、绑定、出图、校验、能力位 |
| 设计器 UI | `plugin-kit` 的 `defineElementUI` | 画布与属性台的 DOM 渲染，一份 UI 零框架消费 |

### ARC-21 MUST 插件注册幂等

- 插件在包入口 import 时注册，重复 import 不重复累积。
- 注册表挂在 `globalThis` 固定 `Symbol` 上，避免 monorepo/多打包副本双实例漂移。
- 注销句柄只注销自己这一版，不误删后来覆盖的新 UI。

### ARC-22 MUST 插件声明完整

`PrintElementPlugin` 至少包含：

- `id`、`version`
- `kinds[]`（`type`、`label`、`icon`、`optionMeta`、`capabilities` 等）
- `binding` / `render` / `designer`（插件级默认，kind 级可覆盖）

新增 kind 时同步 `plugin.json`、README、i18n 前缀与 MCP 能力提示（如适用）。

### ARC-23 MUST 插件 UI 框架无关

`plugin-kit` 的 `ElementUI` 用原生 DOM 契约；插件包不得 import Vue/React。宿主（canvas Vue 门面或零框架外壳）负责适配。

### ARC-24 MUST echarts 源码唯一真源

- 源码：`marketplace/plugins/echarts/src`。
- 市场主包：`@worm-print-platform/plugin-echarts`，入口 `dist/marketplace.js`。
- 兼容镜像：`packages/echarts`，由 `scripts/sync-compat.mjs` 复制 `dist` 并改写自引用，不单独维护源码。
- 不手改 `packages/echarts/dist`；构建 `plugin-echarts` 时同步镜像。

## 5. 公共导出与版本

### ARC-25 MUST 公共 API 最小化

- 只导出外部真正需要的符号；内部工具、测试夹具、私有类型不导出。
- 公共入口用命名导出；类型用 `export type`。
- 新增导出前先问：宿主/插件是否真的需要？能否通过已有 API 组合？

### ARC-26 MUST 版本策略

- `core`、`canvas`、`plugin-kit` 同号同批发布；`echarts` 兼容镜像跟随主线。
- `contract`、`mcp`、`render`、`client` 私有，不发布 npm。
- 插件主包不单独发 npm，通过市场 CLI 分发；兼容镜像随主线发版。
- 宿主契约按 semver：新增可选项 MINOR，移除/改名/改 detail MAJOR，文档 PATCH。

### ARC-27 MUST 生成物与源码分离

- `dist/`、`demos/apps/*/dist`、`demos/evidence/`、`packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts` 等生成物按 `.gitignore`/构建脚本处理。
- 不为通过构建而手改 `dist`；改源码后重新构建。
- 市场插件的 `dist/marketplace.js` 与 i18n 产物按市场规范入库（见 `.gitignore` 白名单）。

## 6. 变更影响矩阵

### ARC-28 改表达式/渲染/分页

| 影响面 | 动作 |
| --- | --- |
| `core/src/render/*` | 同步 `core` 主入口导出、类型、测试 |
| `canvas` 设计态 | 画布与出纸共用规则，检查 `core/designer` 是否引用同一份 |
| `render` 服务 | 跑 `npm run test -w @worm-print-platform/render` |
| `client` | 跑客户端相关测试/构建 |
| 分页 | **强制** `npm run test:pagination`，不得只跑单个用例 |

### ARC-29 改模板模型/字段

**强制伴随规范 · 模板数据源与字段表达式全路径**（改模板、数据绑定、表达式或弹窗时逐条执行，细则见 `docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-25-datasource-expression-fullpath-requirements.md` 与 `2026-12-26-datasource-fullpath-decisions.md`）：

- **代际标记**：新建/升级模板顶层显式声明 `dataSourceVersion: 2`；未带标记的历史模板保持零迁移兼容，不批量改写存量模板。
- **数据源表达式**：布局容器、表格、流式列表的 `dataSource` 一律写 `{expr}`（如 `"{goods}"`、`"{groups.lines}"`），不写裸 key；`flowList` 必须显式声明数据源，不依赖 `fields[0]` 或「数据中第一个数组」兜底；`dataSourceVersion: 2` 下 `contract` 强校验，非 `{expr}` 报错。
- **字段绑定全路径**：所有绑定表达式（`formatter` / `src` / `checked` / 表格单元格等）一律使用完整路径；根级字段 `{prescNo}` 本身即全路径。循环/嵌套作用域优先用不带写死下标的相对全路径（如 `{groups.usage}`、`{groups.lines.name}`），随当前循环项求值；只有确需固定引用某一分组/行时才用 `[n]` 数值 Key（如 `{groups[1].usage}`）；严禁 `{usage}`、`{name}` 等脱离当前项语义的裸短字段。聚合按列表全路径写（如 `{SUM(goods.amount)}`）。
- **弹窗候选**：表达式弹窗字段索引只展示、插入、复制不带下标的相对全路径（`buildPathIndex` 从示例数据采样推导，不依赖宿主 `fields` 声明，宿主旧声明中的 `[n]` 归一化）；求值仍保留 `[n]` 语法供手写固定引用。
- **统一解析与同构**：路径编译/读取统一用 `packages/core/src/render/path.ts`（`compilePath` / `readCompiledPath` 等），禁止各端自行字符串切分；求值与循环上下文在 `core` 同构维护，浏览器预览、`render` 服务端与 `client` 三端一致。
- **对外同步**：该规范同时写入对外主技能 `skills/worm-print`（`SKILL.md` 核心铁律与 `references/topics/template-authoring.md` / `template-schema.md`），改规范时两边同步。

| 影响面 | 动作 |
| --- | --- |
| `core/designer/types.ts` | 同步 `core` 类型导出 |
| `contract` | 更新 Zod schema 与校验用例 |
| `canvas` store/默认模板 | 同步默认值、迁移逻辑 |
| `render` / `client` | 同步渲染与协议 |
| `demos/templates` / 文档 | 更新真实模板与示例 |
| MCP | 更新工具描述/能力提示（如涉及） |

### ARC-30 改宿主契约

| 影响面 | 动作 |
| --- | --- |
| `host-contract.ts` | 升 `PRINT_DESIGNER_CONTRACT_VERSION`；更新 attributes/properties/methods/events/parts/theme tokens |
| `print-designer.ts` | 同步运行时实现 |
| `vue3/PrintDesigner.ts` | 同步 props/emits/expose |
| 契约测试 | 跑 `host-contract.spec.ts`、`vue3-compat.spec.ts` |
| 文档/demo | 更新 `docs/guide/02-vue3.md` 与 Vue 3 demo |

### ARC-31 改插件契约

| 影响面 | 动作 |
| --- | --- |
| `core/designer/element-plugin-registry.ts` | 同步类型、注册表、校验 |
| `plugin-kit` | 同步 UI 契约/注册表 |
| `marketplace/plugins/echarts` | 同步实现、`plugin.json`、测试 |
| `packages/echarts` | 构建时同步兼容镜像 |
| MCP/文档 | 更新元素能力提示与插件开发文档 |

### ARC-32 改样式/图标

| 影响面 | 动作 |
| --- | --- |
| `core/src/styles/designer.css` | 唯一源；改这里 |
| canvas 派生样式 | `npm run styles -w @worm-print-platform/canvas` |
| Vue 3 轨 parity | 跑 canvas 样式相关测试；检查 `gen-styles --check` 漂移报告 |
| 主题 token | 同步 `host-contract.ts` 的 `PRINT_DESIGNER_THEME_TOKENS` |

### ARC-33 改 i18n

| 影响面 | 动作 |
| --- | --- |
| `core/src/i18n/messages/*` | 同步语言键；跑 `npm run i18n:check -w @worm-print-platform/core` |
| canvas shell | 确认无硬编码文案；语言切换重绘 |
| 插件 | 语言键带插件前缀；注册/注销成对 |
| render/client | 跑 `npm run verify:i18n`（如涉及产物） |

### ARC-34 新增包/子路径

| 步骤 | 动作 |
| --- | --- |
| 1 | 在 `packages/` 或 `services/`/`clients/` 下建包，更新根 `workspaces` |
| 2 | 写 `package.json`：`name`、`version`、`type`、`exports`、`files`、依赖 |
| 3 | 补 `tsconfig`/构建配置（`tsup`/`vite`） |
| 4 | 在根 `build`/`test`/`predev` 链里加顺序 |
| 5 | 若是发布包，更新 `publish:npm`/`publish:canvas` 与 README/AGENTS |
| 6 | 跑 `npm run build`、`npm test`，确认没有破坏分层 |

## 7. 已知例外（不扩散）

以下结构已存在，**不要作为新代码的模仿对象**；如本次改动正好触及，可顺手收敛，否则单独排期：

| 位置 | 现象 | 建议 |
| --- | --- | --- |
| `packages/canvas/src/core/plugin.ts` | `core` 目录 import `shell/controls.js` 的 `trG` | 把翻译 helper 下沉到中性模块（如 `core/i18n-utils.ts`），消除 core→shell |
| `packages/canvas/src/core/element-definitions.ts` | import `shell/controls.js` 的 `trG` 与 `shell/table` 的类型 | 同上；类型可移到 `core` 或 `host-contract` |
| `packages/canvas/src/core/h.ts` | re-export `plugin-kit/dom`，保留旧路径 | 新代码直接 `import ... from '@worm-print-platform/plugin-kit/dom'`；旧路径逐步迁移 |
| `packages/core/src/print/__tests__/element-script-removal.spec.ts` | 测试 import `browser/dom-executor` | 仅测试；生产代码仍遵守 browser/node 分离 |
| `packages/echarts` | 无 `src`，`dist` 由市场插件同步 | 只改 `marketplace/plugins/echarts`，不手改镜像 |

## 8. 构建与验证

### ARC-35 构建顺序

根 `npm run build` 的顺序是依赖顺序：

```text
core → i18n → plugin-kit → contract → mcp → canvas → echarts
→ render → client → skills → marketplace → plugin-echarts → plugin-data-preview
```

新增包必须插入正确位置；不要在依赖尚未构建时并行跑。

### ARC-36 验证命令

```bash
npm run build
npm test
npm run test:pagination                         # 改分页/表格切片/尾元素落位时强制
npm run test -w @worm-print-platform/render     # 改渲染管线时
npm run test -w @worm-print-platform/canvas     # 改设计器/契约时
npm run test -w @worm-print-platform/client     # 改客户端/SDK 时
npm run styles -w @worm-print-platform/canvas   # 改样式/图标后
npm run verify:i18n                             # 改语言包/产物时
```

## 9. 评审清单

- [ ] 依赖方向没有反向或循环；新包只依赖允许的下层
- [ ] 跨包只走 `exports`，没有 `src`/`dist` 穿透
- [ ] 新元素走插件注册表，没有在 canvas 写死类型
- [ ] 公共导出最小；类型用 `export type`
- [ ] 宿主契约变更已升版本、同步门面、跑契约测试
- [ ] 样式/图标改的是 `core/src/styles` 源，不是派生产物
- [ ] 文案走 i18n，没有硬编码
- [ ] 模板模型/插件契约变更已同步 contract/render/client/MCP/文档
- [ ] 新建/升级模板已声明 `dataSourceVersion: 2`，`dataSource` 与字段绑定均为全路径表达式（循环用相对全路径，无裸短字段与隐式推断）
- [ ] 构建顺序、根 scripts、publish 列表已同步
- [ ] 相关 build/test/强制回归全部通过
