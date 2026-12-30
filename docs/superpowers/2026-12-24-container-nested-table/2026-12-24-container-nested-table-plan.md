# 布局容器嵌套表格与共享分页能力实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让布局容器（`div`）直接嵌套表格并形成两层数据循环，使页面顶层动态容器内的嵌套表格保留完整表格分页特性、容器获得与表格一致的动态高度与尾随行为，并在 `core/render` 抽出共享可切页块内核与类型适配器，同时补齐测量、`textFit`、契约、诊断、设计器完整编辑与验收。

**Architecture:** `core/render` 新增 `paged-block.ts` 作为元素类型无关的可切页块契约与共享切片/尾随内核；`pagination-engine.ts` 保留页面级编排，`paginateTable` 与 `paginateFlowList` 改为表格适配器与容器适配器；绑定阶段产出运行期块注册表与 `blockKey` 贯穿测量、`textFit`、分页、渲染；容器切片以 `rowFragments` 为一等描述，嵌套表格以 `blockKey` 关联片段；契约、设计器与 i18n 共用同一判定与诊断模型。顶层表格既有 HTML 与分页结果保持逐字不变。

**Tech Stack:** TypeScript strict、纯 TS 同构 core、Zod 契约、原生 Custom Elements + Shadow DOM（canvas）、Vitest + happy-dom、Playwright（真实 Chromium）、npm workspaces。

**Spec:** `docs/superpowers/2026-12-24-container-nested-table/2026-12-24-container-nested-table-design.md`

## Global Constraints

- 全程简体中文回复、注释与提交信息（如需）；技术标识符、路径、报错原文可保留英文。
- 只改各任务 **Files** 列出的文件；不手改派生产物（`packages/canvas/src/styles/*`、`packages/canvas/src/core/icons.ts`、各包 `dist/`）。
- 单位铁律：模板与输出纸面几何只用 `mm`、字号/边框用 `pt`；画布 DOM 量测 `px` 写回前必须经 `packages/core/src/unit-system.ts` 换算。守卫：`packages/core/src/unit-system.px-rule.test.ts`。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主；`core`（除 `/browser` 外）与 `plugin-kit` 禁 Vue/React/Lit；跨包只走 `exports` 子路径；插件同权、单一真源。
- 安全与同构：禁 `eval` / `new Function` / 未净化 HTML；分页、测量、渲染规则必须在 `core` 同构维护，三端（浏览器 / render / client）共用同一口径，禁止单端私有补丁。
- 顶层普通表格、动态 `div`、`flowList` 的既有 HTML 与分页结果逐字不变；新增行为只来自嵌套表格与容器补齐尾随的边界。
- 不新增 `ElementOptions` 业务字段；运行期字段以 `_` 前缀存放、不写回模板 JSON；`$item` 等表达式上下文不扩展。
- 实施阶段保留未提交改动，**不执行** `git add` / `git commit` / `git push` / `git reset`，除非用户明确要求。
- 验收前加载 `.agents/skills/worm-print-acceptance/SKILL.md`；触及分页必跑 `npm run test:pagination`，触及容器/嵌套渲染/元素路径必跑 `npm run test:table-compat`，触及 `services/render` 出纸与导出链路必跑 `npm run export:lab`；文案改动必跑 `npm run verify:i18n`。

## Review Focus

1. **祖先与区域边界**：`table` 只能作为 `div` 直接子级；祖先链含 `table` 或页眉/页脚区域内一律拒绝；`cell`、表格单元格仍拒绝。
2. **分页范围**：只有页面顶层 `paginationMode='dynamic'` 的 `div` 直接子级表格参与跨页切片；非页面顶层动态 `div` 与 `div → div → table` 原子。
3. **网格口径**：`tablePagination.enabled` 对网格块不生效；网格始终按网格规范分页；普通非网格表格 `enabled=false` 才原子。
4. **顶层零回归**：`planSuffixShift` 跨锚点扫描、动态容器 `overflow:visible`、表格现有渲染与分页输出逐字不变；行片段路径只服务含可切片子块的容器。
5. **块键贯通**：`blockKey` 使用原始循环项索引、不写回模板、与 `cellFitKey` 的 `#` 分隔无歧义；多实例 `textFit` 不串值。
6. **行片段几何**：首片保留整行项，续片仅含继续跨页的表格项并沿用原行号/列位/冻结对齐偏移，不得按裁剪后子集重算对齐。
7. **诊断分级**：重复表头/表脚超页、网格容量 0 沿用抛错；超高行、固定容器超高裁剪、宽度溢出、安全余量、原子降级为结构化 warning；契约 `OptionIssue.code` 与消息 `[code]` 一致。
8. **设计器**：编辑写回模板路径；活动预览实例键只在画布运行态，只对活动实例展示选区；拒绝原因可读且走 i18n。

## 文件结构

- 修改 `packages/core/src/designer/container-rules.ts`、`packages/contract/src/validate.ts`：嵌套位置/祖先/区域单一谓词（Task 1）。
- 修改 `packages/contract/src/units.ts`、`packages/contract/src/validate.ts`、`packages/core/src/render/types.ts`、`packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`packages/core/src/i18n/locales/propertyTips-*.json`：诊断模型、契约 warning 与三语文案（Task 2）。
- 新增 `packages/core/src/render/table-width.ts`：`resolveTableWidthMm` 唯一宽度函数（Task 2）。
- 新增 `packages/core/src/render/block-registry.ts`：运行期块注册表与 `blockKey`（Task 3）。
- 修改 `packages/core/src/render/data-binder.ts`、`text-fit.ts`、`packages/core/src/print/apply-text-fit.ts`：绑定产物注册表、键贯通与回写（Task 3、4）。
- 新增 `packages/core/src/render/paged-block.ts`：可切页块契约与共享切片/尾随内核（Task 5）。
- 修改 `packages/core/src/render/pagination-engine.ts`：表格适配器与容器适配器接入共享内核（Task 5、6、7）。
- 修改 `packages/core/src/render/html-container.ts`、`html-generator.ts`：嵌套表格原子/切片渲染、行片段入口、宽度与溢出（Task 4、8）。
- 修改 `packages/core/src/print/measure.ts`、`packages/core/src/browser/dom-executor.ts`：按锚点归属与块键测量（Task 4、7）。
- 修改 `packages/core/src/print/pipeline.ts`、`packages/core/src/print/types.ts`、`packages/core/src/browser/browser-pagination.ts`：结构化诊断聚合（Task 2、8）。
- 修改 `packages/canvas/src/core/store.ts`、`shell/elements.ts`、`shell/table.ts`、`shell/property-panel.ts`、`shell/table-props.ts`、`print-designer.ts`：嵌套表格完整编辑与活动预览实例（Task 9、10）。
- 修改 `marketplace/plugins/export-xlsx/src/extract.ts`：递归提取嵌套表格与循环项文本（Task 11）。
- 新增/扩展测试：`packages/core/src/designer/container-rules.test.ts`、`packages/contract/src/__tests__/nested-table.test.ts`、`packages/core/src/render/nested-table-*.test.ts`、`packages/core/src/print/__tests__/measure.spec.ts`、`packages/core/src/print/__tests__/apply-text-fit.spec.ts`、`packages/core/src/browser/__tests__/`、`packages/canvas/src/core/__tests__/nested-table*.spec.ts`、`packages/canvas/src/shell/__tests__/nested-table-*.spec.ts`、`services/render/src/nested-table-container.integration.test.ts`。

---

### Task 1: 嵌套位置、祖先与区域边界单一谓词

**Files:**
- Modify: `packages/core/src/designer/container-rules.ts`
- Modify: `packages/contract/src/validate.ts`
- Test: `packages/core/src/designer/container-rules.test.ts`
- Test: `packages/contract/src/__tests__/nested-elements.test.ts`

**Interfaces:**
- Consumes: 现有 `getAncestorContainerTypes(template, path)`（已返回包含 `table` 在内的祖先类型数组）。
- Produces:
  ```ts
  export const DIV_CHILD_TYPES = ['cell', 'div', 'table'] as const
  export type ContainerChildRejection =
    | 'type-not-allowed'
    | 'table-in-table-ancestor'
    | 'table-in-zone'
    | 'table-cell-div-limit'
    | 'div-depth-limit'
    | 'cell-depth-limit'
  export interface ContainerChildOptions { inZone?: boolean }
  export function containerChildRejection(
    host: ContainerHost,
    childType: string,
    ancestorContainerTypes: readonly string[],
    opts?: ContainerChildOptions,
  ): ContainerChildRejection | null
  ```

**实现口径：**
- `containerChildRejection` 顺序：宿主白名单（`table` 仅 `div` 宿主允许，`cell`/表格单元格拒绝）→ `table` 祖先检查（`ancestorContainerTypes.includes('table')` 返回 `'table-in-table-ancestor'`）→ 区域检查（`childType === 'table' && opts?.inZone === true` 返回 `'table-in-zone'`）→ 现有 div/cell 深度检查。
- `canPlaceContainerChild` 透传 `opts`；契约 `validateContainerSemantics` 传入 `{ inZone: isInHeaderOrFooterZone(template, path.rootId) }`，按拒绝码输出 `[nested-table.in-table-ancestor]` / `[nested-table.in-zone]` / 既有 `[div.invalid-child]` 等 error。
- 嵌套合法性只在 `containerChildRejection`/`canPlaceContainerChild` 判定；画布拖入与作用域素材过滤后续任务直接复用，不复制规则。
- 契约补完整路径矩阵，证明 `MAX_NESTED_DEPTH = 4`：
  - 合法最深层：`table → 单元格 children → div → div → cell → text`、`div → table → 单元格 children → div → cell → text`、`div → div → table → 单元格 children → cell → text`；
  - 非法：`table → 单元格 children → div → table`、`table → 单元格 children → div → div → table`、`div(页眉) → table`、`div(页脚) → table`、`cell → table`、`table → 单元格 children → table`。

- [ ] **Step 1: 写失败测试** `container-rules.test.ts` 与 `nested-elements.test.ts`：覆盖上述合法/非法路径、拒绝码、页眉/页脚区域（含静态 div 包装）、祖先 `table`、`cell`/表格单元格拒绝，以及合法路径矩阵通过校验。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-rules`、`npm test -w @worm-print-platform/contract -- nested-elements`，确认失败。
- [ ] **Step 3: 实现** `container-rules.ts` 新签名与判定，更新 `validate.ts` 传参与拒绝码映射（本次先只做位置/祖先/区域，warning 诊断在 Task 2）。
- [ ] **Step 4: 运行验证**：两项测试全绿；再跑 `npm test -w @worm-print-platform/core -- container-rules` 与 `npm test -w @worm-print-platform/contract`，确认原有嵌套规则不回归。

---

### Task 2: 诊断模型、契约 warning 与 `resolveTableWidthMm`

**Files:**
- Create: `packages/core/src/render/table-width.ts`
- Create: `packages/core/src/render/table-width.test.ts`
- Modify: `packages/contract/src/units.ts`、`packages/contract/src/validate.ts`
- Modify: `packages/core/src/render/types.ts`、`packages/core/src/index.ts`
- Modify: `packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`packages/core/src/i18n/locales/propertyTips-{zh-CN,en-US,th-TH}.json`
- Test: `packages/contract/src/__tests__/nested-table.test.ts`
- Test: `packages/core/src/print/__tests__/codes.spec.ts`（如已有诊断码断言则扩展）

**Interfaces:**
- Produces:
  ```ts
  // packages/core/src/render/table-width.ts
  export function resolveTableWidthMm(options: { tableColWidths?: unknown; width?: unknown } | undefined): number
  // packages/core/src/render/types.ts
  export type PaginationDiagnosticCode =
    | 'nested-table.pagination-ignored' | 'nested-table.indirect-split'
    | 'nested-table.width-overflow' | 'nested-table.row-overflow'
    | 'nested-table.container-overflow' | 'nested-table.multi-split-row'
  export interface PaginationDiagnostic {
    code: PaginationDiagnosticCode
    level: 'warning'
    elementId?: string
    blockKey?: string
    message: string
    params?: Record<string, string | number>
  }
  // PageLayout 增加 diagnostics?: PaginationDiagnostic[]
  // packages/contract/src/units.ts
  export interface OptionIssue { path: string; message: string; level: 'error' | 'warning'; code?: string }
  ```

**实现口径：**
- `resolveTableWidthMm`：`tableColWidths` 为数组且含有效非负有限数值时返回求和；否则回退 `options.width` 中有效有限非负数值；否则 `0`。金额/宽度保留现有浮点，不做额外舍入。导出到 `packages/core/src/index.ts`。
- 契约新增 warning（`OptionIssue.code` 与 message 前缀一致）：
  - `nested-table.pagination-ignored`：原子场景（固定容器、非页面顶层动态容器内表格、普通非网格表格 `tablePagination.enabled === false`）显式配置了表头/表脚 `repeatOnPage` 或 `tableGridRowsPerPage`；网格块不触发。
  - `nested-table.indirect-split`：表格位于非页面顶层 `div`（含 `div → div → table`、或非顶层 dynamic 配置的 `div`）内，按原子渲染。
  - `nested-table.width-overflow`：用 `resolveTableWidthMm` 与容器内容宽（宽度扣除内边距/边框等）比较；文案按容器固定/动态区分「将被容器裁剪」与「溢出边框显示，可能被纸面裁剪」。
  - `nested-table.multi-split-row`：同一动态容器视觉行含多个可切片嵌套表格（按容器布局/绑定上下文可判定时在契约给 warning；运行时适配器仍按「仅首个跨页、其余原子」降级）。
- `PageLayout.diagnostics` 与 `warnings` 兼容：分页引擎在 Task 5–8 产出结构化诊断，并同步 `warnings.push(d.message)`。
- i18n 新增上述 6 个运行时 `nested-table.*` 诊断键、Task 1 新增拒绝原因（`nested-table.in-table-ancestor`、`nested-table.in-zone`）及原子提示键，同步三语与属性提示 locale；更新既有「布局容器只接受区块或子布局容器」为包含表格的准确文案。

- [ ] **Step 1: 写失败测试**：`table-width.test.ts` 覆盖列宽和、缺列宽回退 `options.width`、非法值回退/0；`nested-table.test.ts` 覆盖四类契约 warning 的触发与不触发（尤其 grid 不触发）、`OptionIssue.code` 与 message `[...]` 一致、宽度溢出固定/动态文案差异；i18n 文案测试确认三语键存在。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- table-width`、`npm test -w @worm-print-platform/contract -- nested-table`。
- [ ] **Step 3: 实现** `table-width.ts`、诊断类型、契约诊断判定与 i18n 文案；所有诊断消息由 `t()` 生成，不硬编码。
- [ ] **Step 4: 运行验证**：上述测试与 `npm test -w @worm-print-platform/contract` 全绿；`npm run verify:i18n` 确认三语键完整。

---

### Task 3: 运行期块注册表、`blockKey` 与 `textFit` 键贯通

**Files:**
- Create: `packages/core/src/render/block-registry.ts`
- Create: `packages/core/src/render/block-registry.test.ts`
- Modify: `packages/core/src/render/types.ts`、`packages/core/src/render/data-binder.ts`、`packages/core/src/render/html-container.ts`、`packages/core/src/render/text-fit.ts`、`packages/core/src/print/apply-text-fit.ts`
- Test: `packages/core/src/print/__tests__/apply-text-fit.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // block-registry.ts
  export interface RuntimeBlockInfo {
    blockKey: string
    elementId: string
    path: string          // ElementPath 可读/稳定编码
    templateIndex: number
    loopItemIndexes: readonly number[] // 各层循环的原始数组 index，非过滤后序号
    kind: 'table'
  }
  export interface RuntimeBlockRegistry {
    byKey: Map<string, RuntimeBlockInfo>
    byElement: Map<string, RuntimeBlockInfo[]>
  }
  export function createRuntimeBlockRegistry(): RuntimeBlockRegistry
  export function createNestedTableBlockKey(pathKey: string, loopItemIndexes: readonly number[], templateIndex: number): string
  // data-binder.ts 内部：bound._runtimeBlocks = registry（TemplateData 运行期字段）
  // text-fit.ts
  export function cellFitKey(elementId: string, kind: CellFitRowKind, rowIndex: number, colIndex: number, blockKey?: string): string
  export function parseCellFitKey(key: string): { elementId: string; blockKey?: string; kind: CellFitRowKind; rowIndex: number; colIndex: number } | undefined
  ```

**实现口径：**
- `blockKey` 编码必须不含原始 `#`（用 `encodeURIComponent` 处理路径段，使用 `::` 或 `|` 分隔并拼接完整 `loopItemIndexes` 与 `templateIndex`），保证 `blockKey#kind#row:col` 与现有 `parseCellFitKey` 的 first/last `#` 规则无歧义；顶层表格仍用 `elementId#kind#row:col`，不产生 `blockKey` 前缀。
- 在 `bindData` 创建 `registry` 并挂到绑定产物的 `_runtimeBlocks`；扩展 `bindElement`/`bindDivElement`/`bindChildLogic` 传递 `BlockBindContext`（路径段 + 原始循环项索引栈 + 模板子项下标）：
  - `bindDivElement` 处理 `dataSource` 时使用 `resolved.value.forEach((entry, index) => ...)` 的**原始 `index`**（被跳过/过滤的项不重排）；
  - 静态无循环的 children 使用模板子项下标；
  - 表格绑定时写入 `blockKey` 到该实例的 `options._blockKey`（运行期字段）并注册到 registry。
- `bindElement` 的签名新增可选 `bindCtx`，现有调用无需传；不得改变顶层表格的 `id` 或输出属性。
- `cellFitKey` 第 5 参可选：有 `blockKey` 时返回 `${blockKey}#${kind}#${rowIndex}:${colIndex}`；`parseCellFitKey` 从末两个 `#` 解析 `kind`/行列，第一段 `elementId`（若命中 registry 则是 `blockKey`）。
- `applyTextFitSizes` 接收可选 registry（或从 template `_runtimeBlocks` 读取）：先按顶层元素 ID 查，再按块键查注册表并定位绑定实例的 `_renderRows`/`_subtotalTemplates`/`_footerRows`/`_summaryRows` 行单元格写入 `fittedFontSize`；不得只遍历 `template.elements` 顶层。
- 渲染单元格 `data-fit-key` 在嵌套表格场景使用 `blockKey` 前缀；顶层保持旧格式。

- [ ] **Step 1: 写失败测试**：同一模板 `div` 循环两项、每项同一 `table` 模板、`shrink` 文本两实例需要不同字号；断言 registry 中有两个不同 `blockKey`、含原始数据项索引（中间项隐藏/跳过仍保留原索引）、`cellFitKey`/`parseCellFitKey` 新旧键往返一致、`applyTextFitSizes` 分别写回两个实例且互不污染、顶层键格式未变。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- block-registry apply-text-fit`。
- [ ] **Step 3: 实现** 注册表、绑定上下文传递、键与回写；`TemplateData` 运行期字段加类型声明但不写入序列化。
- [ ] **Step 4: 运行验证**：上述测试全绿；跑 `npm test -w @worm-print-platform/core -- text-fit` 与 `npm test -w @worm-print-platform/core -- apply-text-fit` 确认顶层无回归。

---

### Task 4: 嵌套表格原子绑定、渲染与测量协议

**Files:**
- Modify: `packages/core/src/render/html-container.ts`、`packages/core/src/render/html-generator.ts`、`packages/core/src/render/data-binder.ts`
- Modify: `packages/core/src/print/measure.ts`、`packages/core/src/browser/dom-executor.ts`
- Create: `packages/core/src/render/nested-table-atomic.test.ts`
- Modify: `packages/core/src/print/__tests__/measure.spec.ts`
- Modify: `packages/core/src/browser/__tests__/dom-executor.spec.ts`

**Interfaces:**
- Consumes: Task 1 合法性、Task 2 `resolveTableWidthMm`、Task 3 registry/`blockKey`。
- Produces:
  ```ts
  // types.ts
  export interface NestedBlockMeasurement {
    blockKey: string
    measuredHeight: number
    measuredRowHeights?: number[]
    repeatHeaderHeight?: number
  }
  export interface MeasuredElement {
    id: string
    measuredHeight: number
    measuredRowHeights?: number[]
    measuredFlowRowHeights?: number[]
    repeatHeaderHeight?: number
    nestedBlocks?: Record<string, NestedBlockMeasurement>
  }
  ```
  渲染侧：`renderNestedElement` 支持 `table` 分支（原子完整渲染）；`renderDivItemElement` 支持表格项；HTML 上嵌套表格根带 `data-block-key="${blockKey}"`，表格行带 `data-nested-row-index`（不输出顶层 `data-measure-id`/`data-element-id`）。

**实现口径：**
- 绑定：`bindDivElement` 项上下文中的 `table` 正常走 `bindElement`/`bindTableData`；原子表格保留完整 `_renderRows`（含小计/表脚/汇总/网格行），不调用 `paginateTable`；`blockKey` 通过 `options._blockKey` 传入渲染。
- 渲染：
  - `renderNestedElement(el, options)` 遇到 `type === 'table'` 时用与 `renderTableElement` 相同的矩阵渲染助手输出完整表格（含 `colgroup`、`tbody`、小计/表脚/汇总/网格行）；宽度 = `resolveTableWidthMm(opts)`，高度 auto，不输出顶层测量/元素标识；保留 `data-fit`/`data-fit-key`（用 `blockKey` 前缀）。
  - `renderDivItemElement` 对表格项使用 `slotWidthMm` 仅作布局占位参考，最终宽度仍取表格自身 `resolveTableWidthMm`；不缩放列宽。
  - 动态容器完整渲染与切片继续 `overflow:visible`；固定容器沿用自身 `overflow`（缺省 hidden）。
- 测量：
  - DOM 执行器不再以 `el.querySelector('table.print-table')` 判定锚点类型；改为根据锚点元素自身 `data-anchor-kind="table|flow"`（或等价明确标识）选择采集通道：
    - 顶层表格锚点：采集自身 `tbody > tr[data-row-index]` 行高与重复表头高；
    - 容器锚点：只采集归属当前 `[data-measure-id]` 的直属 `.print-flow-row[data-flow-row-index]`，排除嵌套表格内部行；容器行高自然包含其内原子表格高度；
    - 嵌套表格块：若有 `data-block-key` 且为可切片/需测量实例，按块键采集其行高/重复表头高，写入 `nestedBlocks[blockKey]`（原子表格仅需总高，可由所属视觉行高度覆盖）。
  - `normalizeMeasurements` 保留现有顶层字段与通道，新增聚合 `nestedBlocks`；测量趟与最终趟块键稳定。
- 固定容器超高表 warning 暂由渲染/诊断接线在 Task 8 完成，本任务先保证高度可测、可定位。

- [ ] **Step 1: 写失败测试**：`nested-table-atomic.test.ts` 覆盖：
  - `div(dataSource='items')` 子级 `table(dataSource='drugs')`，每项按对象字段绑定表头/静态行、按各自 `drugs` 绑定 data 行；两组数据产出两个表格实例且字段/明细正确；
  - `renderNestedElement` 不再对 table 返回空，输出完整表格与列宽、无顶层标识、含 `data-block-key` 与 `data-fit`；
  - 列表/明细为空时行为与现有表格/容器口径一致；
  - `measure.spec.ts` 覆盖容器内原子表格不把 `table.print-table` 误判为容器行通道、容器视觉行高包含表格实际高度、嵌套块测量归属正确；
  - 固定容器 `overflow:hidden` 与动态容器 `overflow:visible` 输出保持现状。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- nested-table-atomic measure`。
- [ ] **Step 3: 实现** 嵌套表格原子渲染、项绑定接线与测量归属改造；确保已有表格/flowList 测量测试不变。
- [ ] **Step 4: 运行验证**：上述测试全绿；跑 `npm test -w @worm-print-platform/core -- cell-render table-grid flow-list` 确认存量渲染不回归。

---

### Task 5: 共享可切页块内核与表格适配器（顶层零回归）

**Files:**
- Create: `packages/core/src/render/paged-block.ts`
- Create: `packages/core/src/render/paged-block.test.ts`
- Modify: `packages/core/src/render/pagination-engine.ts`

**Interfaces:**
- Produces（概念签名，字段命名可在实现中微调但不得跨任务漂移）：
  ```ts
  export interface PagedBlockRowGroup { start: number; end: number }
  export interface PagedBlockDecorations {
    repeatHeadHeight?: number
    repeatFootHeight?: number
    perSliceTailHeight?: number   // 表格每页小计
    finalTailHeight?: number      // 表格末页汇总
    finalFootHeight?: number      // 非重复表脚（仅末片）
    gridFill?: { limit: number; fixed: boolean; blankRow?: unknown }
  }
  export interface PagedBlockSliceResult {
    startRow: number
    endRow: number
    repeatHeader?: boolean
    subtotal?: boolean
    footer?: boolean
    summary?: boolean
    renderTop: number
    height: number
  }
  export interface PagedBlockAdapter {
    key: string
    elementId: string
    band: [number, number]
    designBottom: number
    marginBottom: number
    chromeHeight: number
    rowCount: number
    rowHeight(index: number): number
    rowGroups(): PagedBlockRowGroup[]
    decorations?: PagedBlockDecorations
    paginationEnabled: boolean
    emitSlice(slice: PagedBlockSliceResult): void
    finishAnchor(bottom: number): void
  }
  export interface PagedBlockHost {
    fullPageHeight(): number
    remainingIn(band: [number, number]): number
    anchorLanding(el: unknown, band: [number, number]): { top: number; extra: number }
    occupy(band: [number, number], height: number): void
    finishPage(): void
    sectionTop(el: unknown, band: [number, number]): number
    noteOverflow(bottom: number): void
    warn(code: string, params: Record<string, unknown>): void
    planSuffixShift(anchor: unknown, delta: number): boolean
    dropTailBelow(anchor: unknown, bottom: number): boolean
  }
  export function paginatePagedBlock(host: PagedBlockHost, adapter: PagedBlockAdapter): void
  ```

**实现口径：**
- 从 `paginateTable` 抽出通用循环：容量预算、不可拆行组切片、每片外框/修饰预留、网格容量与空位、anchorLanding、末片尾元素下推/回退（调用 host 的 `planSuffixShift`/`dropTailBelow`，保留现有跨锚点扫描语义）、`finishAnchor`。
- 保留全部现有表格分支：`rowCount===0`、`tablePagination.enabled===false`（仅普通非网格表格；grid 分支先行并继续按网格规范）、grid 限额与空位、重复表头/表脚超页抛错、汇总/表脚归属末片、安全余量 warning。
- `paginateTable` 改为构造表格适配器（读取 `_renderRows`、`measuredRowHeights`、`repeatHeaderHeight`、`_subtotalTemplates`、`_footerRows`、`_repeatFooter`、`_summaryRows`、`_gridBlank`、`gridSettings`）并调用 `paginatePagedBlock`；`pagination-engine.ts` 中现有辅助函数保持给适配器回调使用，避免重复实现。
- 顶层表格输出与既有测试逐字不变。

- [ ] **Step 1: 写失败测试** `paged-block.test.ts`：用最小适配器验证核心规则——行组不拆、重复头高度每片扣减、每页小计/末页汇总/表脚预留、禁用分页整块单片、网格容量与补齐、安全余量告警、超高行落位；再以 `table` 适配器复跑 3 个代表性表格场景（首片长高尾随、跨页末片贴实底、小计/汇总）与现有期望一致。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- paged-block`。
- [ ] **Step 3: 实现** `paged-block.ts` 并改造 `paginateTable` 为适配器；不得改变 `isTableEl` 等外层判定行为。
- [ ] **Step 4: 运行验证**：`npm test -w @worm-print-platform/core -- paged-block` 全绿；跑 `npm run test:pagination`（core 分页全组）确认顶层表格与现有分页零回归。

---

### Task 6: 容器适配器接入共享内核并补齐尾随一致性

**Files:**
- Modify: `packages/core/src/render/paged-block.ts`、`packages/core/src/render/pagination-engine.ts`
- Create: `packages/core/src/render/container-tail.test.ts`
- Modify: `packages/core/src/render/__tests__/flow-list-pagination.spec.ts`（仅在确需补断言时）

**Interfaces:**
- Consumes: Task 5 `PagedBlockHost` / `PagedBlockAdapter` / `paginatePagedBlock`、既有 `tailTopFor` / `planSuffixShift` / `dropTailBelow` / `recordFlowUnit` / `anchorRenderedBottom`。
- Produces: 内部 `createFlowBlockAdapter(el, measured, host)`（覆盖页面顶层动态 `div` 与动态 `flowList`），输出仍为 `flow-list-slice`；无新公共业务字段。

**实现口径：**
- `paginateFlowList` 改为容器适配器 + 共享内核，保持现有行为：视觉行/列项行数、`measuredFlowRowHeights`（不足回退布局行高或 8mm）、每片 `chromeVertical`（内边距/边框/外边距）、`gapY`、首片设计 top / 续页列光标、超高视觉行空页兜底与 `overflow`、安全余量 warning、连续纸单片。
- 容器末片收尾接入与表格一致的尾随：登记 `anchorRenderedBottom`，应用 `planSuffixShift`（首页，保留跨锚点扫描）、续片 `anchorRenderedBottom` 贴实底、放不下时回退「末尾行组 / 最后一行移动」（`dropTailBelow` 保持最近锚点截断）。
- 横向不相交的容器列互不影响；同页多锚点 `anchorLanding` 不变；不改变 `flowList`/`div` 既有切片区间语义。
- 保留每月/安全余量等 warning 文本键与现有 i18n 文案，不新增未登记诊断。

- [ ] **Step 1: 写失败测试** `container-tail.test.ts`：
  - 动态 `div` 首页长高时同列尾随整体下推（含后续同列锚点也随 push）且不拆页；
  - 续页末片短于设计高度时尾随元素贴合实底并保持设计间隙；
  - 末片放不下尾元素时回退移动最后一行/末尾行组，且不产生空续页；
  - 横向不相交的另一列尾元素保持设计坐标；
  - 安全余量导致行缩片时产出现有 warning；
  - 固定模式容器、动态 `flowList` 既有用例全部保持。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-tail flow-list-pagination`。
- [ ] **Step 3: 实现** 容器适配器与尾连接线；移除 `paginateFlowList` 内重复的预算/切片计算，仅保留容器行几何与切片发射。
- [ ] **Step 4: 运行验证**：上述测试全绿；跑 `npm run test:pagination` 确认 core 分页强制回归与 `flowList` 既有断言不变。

---

### Task 7: 嵌套表格跨页切片、行片段计划与嵌套测量

**Files:**
- Modify: `packages/core/src/render/types.ts`、`packages/core/src/render/paged-block.ts`、`packages/core/src/render/pagination-engine.ts`、`packages/core/src/render/data-binder.ts`、`packages/core/src/render/html-container.ts`
- Modify: `packages/core/src/print/measure.ts`、`packages/core/src/browser/dom-executor.ts`
- Create: `packages/core/src/render/nested-table-pagination.test.ts`
- Modify: `packages/core/src/print/__tests__/measure.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // render/types.ts
  export interface FlowRowFragmentItem {
    itemIndex: number
    blockKey?: string
    left: number
    placedWidth: number
    span: number
  }
  export interface FlowRowFragment {
    rowIndex: number          // 原视觉行索引
    gapBefore: number         // 原行前间距（首片承担；续片 0）
    offsetX: number           // 冻结的水平对齐偏移
    items: FlowRowFragmentItem[]
    nested?: {
      blockKey: string
      startRow: number
      endRow: number
      repeatHeader?: boolean
      subtotal?: boolean
      footer?: boolean
      summary?: boolean
    }
  }
  // PageSection 增加可选 rowFragments?: FlowRowFragment[]（仅含可切片子块的容器切片使用）
  // paged-block.ts：可切页块适配器支持嵌套子块委托，返回子块本片剩余与完成状态
  ```

**实现口径：**
- 生效条件：仅当 `table` 直接位于页面顶层 `paginationMode='dynamic'` 的 `div` 下，且普通表格 `tablePagination.enabled !== false` 或网格表格按网格规范分页时，才进入嵌套切片；固定容器、非顶层 `div`（含 `div → div → table`）、普通表格关闭分页走原子。
- 容器适配器遍历视觉行/项时遇到可切片嵌套表格：
  - 将当前页剩余预算交给表格适配器（复用 Task 5 内核），生成该片段 `startRow/endRow/repeatHeader/subtotal/footer/summary`（网格每页行数与空位按片重算；末片汇总/仅末片表脚归最后一片）；
  - 首片行片段包含该视觉行全部项，续片仅含继续跨页的表格项（以 `blockKey` 关联），沿用原 `rowIndex`、item `left/placedWidth/span` 与冻结 `offsetX`；`offsetX` 在容器绑定排版时按完整内容包围盒一次结算并记录；
  - 续片行片段 `gapBefore = 0`；首片承担原 `gapBefore`；
  - 表格末片结束后继续当前容器后续行/项；同一视觉行含多个可切片表格时仅首个跨页、其余原子并产 `nested-table.multi-split-row` warning；
  - 不含可切片子块的容器仍走旧 `startFlowRow/endFlowRow`，不产 `rowFragments`。
- 测量：
  - DOM 执行器为嵌套表格行输出 `data-block-key` + `data-nested-row-index`（顶层视觉行仍只有直属 `data-flow-row-index`，排除嵌套表格内部行）；
  - 归一化将嵌套表格行高/重复表头高/总高写入 `MeasuredElement.nestedBlocks[blockKey]`；容器视觉行高用于无嵌套可切块的行，含可切块行的预算由适配器改用嵌套行高与容器外框，不重复扣整行高；
  - 缺行回退：嵌套表格行高回退设计行高/8mm；容器行回退布局行高。
- 超高：嵌套表格不可拆行组扣容器外框后 > 可用页高时按 §4.4 强制落位、页面 `overflow`、产 `nested-table.row-overflow` warning（含表格 ID、块键、行区间、实测高、可用页高）；重复表头/表脚自身超页、网格容量 0 沿用抛错。
- 诊断同步：`PageLayout.diagnostics` 写入被触发的 warning，`warnings` 同步字符串；固定容器超高表/宽度溢出等留待 Task 8 渲染接线。

- [ ] **Step 1: 写失败测试** `nested-table-pagination.test.ts`：
  - `div(dataSource='groups', direction='column', paginationMode='dynamic')` 子级 `table(dataSource='drugs')`，多组多明细：表格行组不可拆、跨页重复表头、重复/仅末片表脚、每页小计按本片数据、末页汇总、网格每页行数与补齐、普通表格 `enabled=false` 原子、`enabled=false` 的嵌套 grid 仍按网格分页；
  - 首片整行项/续片仅表格项、原行号和列位保持、`offsetX` 居中对齐跨页不漂移、`gapBefore` 仅首片有；
  - 同一视觉行两个可切片表格降级与 warning；
  - 超高行强制落位与结构化 warning、`overflow`；重复表头超页抛错沿用；
  - `measure.spec.ts`：容器内嵌套行不污染直属视觉行、`nestedBlocks` 归属与 blockKey 稳定、两循环实例各自行高独立。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- nested-table-pagination measure`。
- [ ] **Step 3: 实现** 嵌套适配器委托、`rowFragments` 发射、冻结对齐、嵌套测量与诊断接线；保持无嵌套容器路径原样。
- [ ] **Step 4: 运行验证**：上述测试全绿；跑 `npm run test:pagination` 确认既有分页行为不回归。

---

### Task 8: 嵌套表格切片渲染、行片段 HTML 与诊断聚合

**Files:**
- Modify: `packages/core/src/render/html-generator.ts`、`packages/core/src/render/html-container.ts`、`packages/core/src/print/pipeline.ts`、`packages/core/src/print/types.ts`、`packages/core/src/browser/browser-pagination.ts`
- Create: `packages/core/src/render/nested-table-render.test.ts`
- Create: `services/render/src/nested-table-container.integration.test.ts`

**Interfaces:**
- Consumes: Task 7 `FlowRowFragment` / `nestedBlocks`、Task 2 `resolveTableWidthMm`、Task 3 `blockKey`。
- Produces:
  ```ts
  // html-container.ts
  export interface RenderDivBodyOptions {
    topLevelDynamic?: boolean
    startRow?: number
    endRow?: number
    fragments?: FlowRowFragment[]   // 有值时走行片段入口
  }
  // 表格切片渲染助手（html-generator.ts 内部复用）
  // PreparedDocument.paginationDiagnostics?: PaginationDiagnostic[]
  // BrowserRenderResult.paginationDiagnostics?: PaginationDiagnostic[]
  ```

**实现口径：**
- 从 `renderTableSlice` 抽出表格片段渲染助手：接受表格元素、行区间、`repeatHeader`/`subtotal`/`footer`/`summary` 标志、`blockKey` 与 `ctx`（含 `pageVars`）；顶层 `table-slice` 与容器内嵌套片段共用；顶层 HTML 与现有快照逐字不变。
- `renderFlowListSlice` 对含 `rowFragments` 的 `flow-list-slice` 走新渲染：每片闭合容器外框（边框/背景/内边距、冻结的 `offsetX`），按片段渲染对应原行项；续片仅渲染嵌套表格项，嵌套表格片段以对应 `blockKey` 渲染行区间与重复头/小计/表脚/汇总；表格内页码表达式按当前页 `pageVars` 重算。
- `renderTableSlice`/嵌套片段内单元格 `data-fit-key` 使用 `blockKey`（顶层保持旧格式）；读取 `fittedFontSize` 按实例定位。
- 宽度与溢出：表格宽度统一 `resolveTableWidthMm`；固定容器按自身 `overflow` 裁剪；动态容器完整渲染与切片保持 `overflow:visible`。
- 运行时诊断：固定容器原子表格实测高 > 容器内容高时输出 `nested-table.container-overflow` warning（含表格 ID/块键/实测高/容器内容高）；宽度溢出输出 `nested-table.width-overflow`；原子降级输出 `nested-table.pagination-ignored` / `nested-table.indirect-split`；动态容器内原子表格超高作为视觉行走 Task 6 超高视觉行兜底并输出 `nested-table.row-overflow`；所有非致命诊断写入 `PageLayout.diagnostics` 与兼容 `warnings`，并汇总到 `PreparedDocument.paginationDiagnostics` / `BrowserRenderResult.paginationDiagnostics`（`pageLayouts` 诊断去重聚合）。重复表头/表脚超页、网格容量 0 继续抛错。
- 连续纸、末片尾随与 `recordFlowUnit` 保持 Task 6/7 行为；导出路径继续经同一 `prepareDocument`。

- [ ] **Step 1: 写失败测试** `nested-table-render.test.ts`：
  - 嵌套切片 HTML：每页容器外框闭合且重绘、续页含重复表头、末页含汇总/表脚、小计只在对应片、行片段居中位置跨页一致、续片不含同行兄弟项、页码表达式按页重算；
  - 原子表格 HTML：完整表格、列宽保持、无顶层标识、含 `data-block-key`/`data-fit`；
  - 固定容器超高表 warning、动态容器宽度溢出文案、`PageLayout.diagnostics`/`warnings` 同步、`PreparedDocument.paginationDiagnostics` 聚合；
  - 顶层表格/动态 `div`/`flowList` 既有 HTML 快照不变。
- [ ] **Step 2: 写真实集成测试** `nested-table-container.integration.test.ts`：用真实 Chromium `prepareDocument` 生成多页 HTML，断言页数、每页容器外框重复、重复表头、尾随元素位置（首页下推/续页贴实底）、行片段对齐与三端同构可选口径；断言无未预期 `overflow`。
- [ ] **Step 3: 运行失败测试**：`npm test -w @worm-print-platform/core -- nested-table-render`、`npm test -w @worm-print-platform/render -- nested-table-container`。
- [ ] **Step 4: 实现** 渲染助手抽取、行片段渲染、诊断聚合；保持顶层切片字段与输出不变。
- [ ] **Step 5: 运行验证**：core 渲染测试、`npm test -w @worm-print-platform/render` 与 `npm run test:pagination` 全绿。

---

### Task 9: 设计器嵌套表格拖入、真实渲染、选择与单元格交互

**Files:**
- Modify: `packages/canvas/src/core/store.ts`、`packages/canvas/src/shell/elements.ts`、`packages/canvas/src/shell/table.ts`、`packages/canvas/src/print-designer.ts`
- Create/Modify: `packages/canvas/src/core/__tests__/nested-table.spec.ts`、`packages/canvas/src/shell/__tests__/nested-table-canvas.spec.ts`
- Modify: `packages/core/src/render/container-rules.ts`（仅当需暴露 canvas 可复用的拒绝原因 helper）

**Interfaces:**
- Consumes: Task 1 `containerChildRejection(..., { inZone })`、Task 4 嵌套表格绑定/渲染、Task 3 `blockKey`。
- Produces: `store.addNestedElement` 允许 `table` 进入 `div`（拒绝 `cell`/表格单元格/祖先 `table`/页眉页脚并返回原因）；画布渲染树支持嵌套 `table`；表格选区/单元格交互按嵌套 `ElementPath` 工作。

**实现口径：**
- 拖入/创建：素材台 `table` 对 `div` 作用域可用；`cell`/表格单元格/页眉页脚或表格祖先内禁用并给 i18n 原因；使用 `recordHistory` 一次，撤销整体回滚。
- 画布渲染：`renderNested`/画布元素渲染遇到 `table` 走表格设计态渲染（矩阵、表头/数据/小计/表脚/汇总、合并、单元格边框、动态规则预览），支持 `dataSource` 循环项按样例/测试数据渲染多个表格实例；表格内点击不得触发外层容器拖拽/缩放。
- 选择与路径：嵌套表格可按 `ElementPath` 选中；图层树展示表格与其非空单元格（沿用 `collectLayerTree`）；嵌套单元格选区/双击表达式编辑走嵌套路径，写回正确目标并记录历史；顶层表格交互不变。
- 缩放/行列操作：列宽/行高调整、行列增删、合并/拆分按嵌套路径提交；布局容器循环项的表格尺寸按自身宽度显示（不缩放列宽）。

- [ ] **Step 1: 写失败测试**：`nested-table.spec.ts` 覆盖拖入允许/拒绝（含区域/祖先/`cell`）、历史撤销、嵌套路径解析；`nested-table-canvas.spec.ts`（happy-dom）覆盖嵌套表格真实渲染、选择/单元格选区、双击编辑写回嵌套路径、父容器不高亮整表、循环项多实例渲染不报错。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- nested-table`。
- [ ] **Step 3: 实现** store 拖入/路径/选区支持与画布嵌套渲染；复用现有表格矩阵渲染逻辑，不复制一套样式。
- [ ] **Step 4: 运行验证**：`npm test -w @worm-print-platform/canvas -- nested-table` 与 `npm test -w @worm-print-platform/canvas` 全绿，确认顶层表格/容器用例不回归。

---

### Task 10: 设计器属性台、循环预览活动实例与分页预览

**Files:**
- Modify: `packages/canvas/src/core/store.ts`、`packages/canvas/src/shell/property-panel.ts`、`packages/canvas/src/shell/table-props.ts`、`packages/canvas/src/shell/elements.ts`、`packages/canvas/src/shell/controls.ts`、`packages/canvas/src/print-designer.ts`
- Modify: `packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`packages/core/src/i18n/locales/propertyTips-{zh-CN,en-US,th-TH}.json`
- Modify/Test: `packages/canvas/src/shell/__tests__/nested-table-props.spec.ts`、`packages/canvas/src/shell/__tests__/container-preview.spec.ts`

**Interfaces:**
- Produces（canvas 运行态，不写回模板）：
  - `store.activePreviewBlockKey?: string`（或等价状态字段）与 `TableSelection.previewKey?: string`；
  - 属性台按嵌套 `ElementPath` 读取/写入嵌套表格 options；选中/命中/单元格选区只对活动预览实例展示。

**实现口径：**
- 属性台复用现有表格分组（表格设置、行列、单元格、绑定/数据源、动态规则、分页开关/网格设置）并针对嵌套表格显示单页/跨页提示（固定容器或 `enabled=false` 时提示跨页配置不生效）；单元格编辑、行高列宽、合并等写回嵌套路径并记历史。
- 循环预览：多实例共享同一模板 ID，引入活动预览实例键；选择/单元格选区高亮只落在活动实例；点击其他实例切换活动实例；编辑仍写回模板路径。活动键不序列化、不进入撤销快照。
- 分页预览：沿用/扩展现有预览链路，展示动态容器内嵌套表格跨页重复表头、小计/汇总、容器外框每片重绘与尾随位置。
- i18n 补齐嵌套表格禁用/提示/循环预览文案，三语同步；不硬编码中英文。

- [ ] **Step 1: 写失败测试**：`nested-table-props.spec.ts` 覆盖属性台渲染表格分组并写回嵌套路径、固定容器/禁用分页提示、活动预览实例切换与选中态隔离、单元格选区 `previewKey`；`container-preview.spec.ts` 补循环预览多实例展示。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- nested-table-props container-preview`。
- [ ] **Step 3: 实现** 属性台路径化、活动预览实例键、循环与分页预览接线及 i18n 文案。
- [ ] **Step 4: 运行验证**：上述 canvas 测试全绿；真实 Chromium（1280×800 与 700×600）验证嵌套表格画布渲染、属性编辑、循环预览双实例选中、分页预览，无横向溢出。

---

### Task 11: 导出递归提取与全量回归验收

**Files:**
- Modify: `marketplace/plugins/export-xlsx/src/extract.ts`（及对应测试文件）
- Modify: 如回归中确需的契约/渲染/i18n 测试固件（不新增业务字段）
- Test: `services/render/src/nested-table-container.integration.test.ts`（Task 8 已建，可补断言）

**实现口径：**
- `export-xlsx` 递归遍历 `div.children` / `table` 的 `tableRows[].cells[].children` 时，识别嵌套表格的网格行、数据行、小计/表脚/汇总与循环项上下文，确保 Excel 导出不丢嵌套表格文本；保持单元格坐标与现有导出结构兼容。
- 全量验收按 `.agents/skills/worm-print-acceptance/SKILL.md` 发布前全量门禁与 `testing/plans/table-compat.md` 真源执行：`table-compat` 判据真源全部判据一条不漏（含 A7）；`export:lab` 核验固定样例「健康体检报告 + 纵横混排」双路径逐页比对；嵌套表格三端（浏览器预览 / `services/render` / `client`）同构结果一致。
- 若发现任务间接口命名漂移或遗漏，先修正实施代码与对应任务测试，不修改本计划或设计文档中的已确认行为口径（除非另开评审）。

- [ ] **Step 1: 写失败测试**：为 `export-xlsx` 新增嵌套表格 + 循环项提取用例（包含表头/数据/小计/汇总文本与多组实例），断言导出坐标与文本齐全；运行 `npm test -w @worm-print-platform/plugin-export-xlsx` 确认失败。
- [ ] **Step 2: 实现** 递归提取并跑通 `plugin-export-xlsx` 测试。
- [ ] **Step 3: 执行完整验收命令**：
  ```bash
  npm run build
  npm test -w @worm-print-platform/core
  npm test -w @worm-print-platform/contract
  npm test -w @worm-print-platform/canvas
  npm test -w @worm-print-platform/render
  npm test -w @worm-print-platform/client
  npm test -w @worm-print-platform/plugin-export-xlsx
  npm run test:pagination
  npm run test:table-compat
  npm run export:lab
  npm run verify:i18n
  ```
  要求全部通过；`table-compat` 判据以 `testing/plans/table-compat.md` 真源全部判据为准（含 A7；如 harness 因本改动误报按判据定位修复）。
- [ ] **Step 4: 真实浏览器与三端复核**：运行 `services/render` 集成测试与 `demos/apps/vue3` 真实预览，核验嵌套表格多页、重复表头/小计/汇总、容器外框、尾随元素、画布属性编辑与循环/分页预览；记录命令与关键断言结果。最后检查 `git diff` 仅含本任务相关文件（不提交 Git）。
