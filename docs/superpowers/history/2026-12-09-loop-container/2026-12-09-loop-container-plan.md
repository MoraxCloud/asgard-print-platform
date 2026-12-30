# 循环元素容器（flowList 复合项模板）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 `flowList` 上增加可选 `flowItemTemplate`，让一个数组驱动「复合项」循环：项内可放文本、图片、条码、二维码与形状；固定高度截断，动态高度按完整行分页；同时补齐设计器编辑、契约、i18n、MCP 文档与全量验收。

**Architecture:** `core` 保持纯 TypeScript，负责类型、排布、绑定、渲染与分页；`contract` 只依赖 `core` 做模板校验；`canvas` 只依赖 `core`/`plugin-kit`，新增独立的项模板编辑态，不复用 `tableSelection`。无 `flowItemTemplate` 时完整保留旧文本 `flowList` 路径，存量模板零迁移。

**Tech Stack:** TypeScript、Vitest、happy-dom、npm workspaces、Playwright（`services/render` 集成测试）。

**Spec:** `docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md`

## Global Constraints

- 模板数据与纸面样式禁止 `px`：几何用 `mm`，字号与边框宽度用 `pt`；DOM 量测的 `px` 必须经 `packages/core/src/unit-system.ts` 换算回 `mm`。守卫测试：`packages/core/src/unit-system.px-rule.test.ts`。
- 不新增元素类型、不新增运行时依赖；只扩展现有 `flowList`。`FlowItemElement.type` 白名单固定为 `text / image / barcode / qrcode / hline / vline / rect / oval`。
- 无 `flowItemTemplate` 时，旧 `formatter`、`_flowItems`、`_flowRows`、固定/动态分页行为逐字不变；不得顺手重构存量路径。
- `core` 纯 TS，相对导入带 `.js`；`canvas` 主入口与 `shell/*` 不引入 Vue；`contract` 不反向依赖 `canvas`。
- 禁止新增 `any` / `as any`；内部动态字段用 `unknown` + 类型守卫或明确的内部接口收敛。
- 公开导出最小化：`FlowItemElement`、`FlowDirection`、`FlowItemRow` 等只从 `packages/core/src/designer/index.ts` 或对应子路径导出，不扩大主入口；`flow-list.ts` 新增的内部助手不通过 `designer/index.ts` 的 `export *` 对外承诺。
- 中间态构建约束：Task 1 新增 `ElementOptions` 字段后，`contract` 的 `OPTION_META`（`Record<keyof ElementOptions, Meta>`）在 Task 6 登记前无法通过类型检查；Task 1~5 禁止运行 contract 或全仓构建，Task 6 完成后再构建。
- UTF-8、无 BOM；单次写入不超过 500 行；提交信息、注释、测试名用简体中文。
- 每个实现任务先写失败测试，确认失败原因符合预期，再做最小实现；不得先写实现补测试。
- 不触碰无关的 `?? .tmp-snap.txt`；不提交与本需求无关的文件。
- 所有 UI 文案走 `packages/core/src/i18n/messages/`，同步 zh-CN / en-US / th，并更新 `locale-keys.json`。

## 评审修订记录（2026-12-10）

本计划经 CodeBuddy 与 QoderCN 联合评审后修订，以下决策已定：

- **数据模型命名以本计划为准**：`FlowItemInstance.children`、`FlowItemRow.items`、`FlowItemPlacement.index`；设计文档同步回改。
- **进入项模板编辑态不落盘 `flowItemTemplate: []`**：首次添加项内子元素时才创建该字段，仅进出编辑态不改变模板 JSON 与出纸结果。
- **项内页码只在渲染趟求值**：由 `renderFlowItemInstance` 用 `ctx.pageVars + instance.itemCtx` 重算；`withPageNumbers` 不递归项实例，避免双重求值。
- **契约结构校验登记在 `STRUCTURED_OVERRIDES['flowItemTemplate']`**：该表按 option 键扁平索引，对所有元素类型生效。

## Review Focus

1. 旧 `flowList` 文本模式是否零变化：`formatter`、固定网格、动态 `_flowRows`、页码、空列表行为都要有回归断言。
2. 项模板是否只允许一个列表源；显式 `dataSource` 缺失时是否返回空列表而不是误扫其他数组；多候选是否按设计回退并记诊断。
3. `flowItemWidth` 是否只作为跨列需求宽度，实际项框宽是否由列宽/跨列决定，子元素是否始终不缩放。
4. `fixed` 是否允许半行截断；`dynamic` 是否严格整行分页、不拆行、不拆项；`flowGapY` 是否只在同一片内、行与行之间生效。
5. 项模板子元素的 `shrink` 键是否全局唯一，`applyTextFitSizes` 是否能回写到正确实例的正确子元素。
6. 设计器项模板编辑态是否与顶层 `elements`、`tableSelection`、撤销重做、素材拖放、属性台完全隔离。

## Verification Matrix

| 改动面 | 最低命令 | 通过标准 |
| --- | --- | --- |
| core 纯逻辑 | `npm test -w @worm-print-platform/core` | Vitest 全绿，`i18n:check` 通过 |
| 分页/动态行 | `npm run test:pagination` | core 9 个分页文件 + render 7 个集成文件（含新增项模板）全绿 |
| contract | `npm test -w @worm-print-platform/contract` | schema、inspect、option-meta 全绿 |
| canvas | `npm test -w @worm-print-platform/canvas` | `pretest` 的 typecheck 与 happy-dom 测试全绿 |
| render 服务 | `npm test -w @worm-print-platform/render` | Playwright 集成测试全绿 |
| render 类型 | `cd services/render && npx tsc --noEmit` | 无类型错误 |
| i18n | `npm run verify:i18n` | 语言包键一致、无裸 key |
| 全仓构建 | `npm run build` | 所有 workspace 构建成功 |

## 测试辅助约定

计划中的测试片段用以下局部 helper 表达意图；实现时在对应测试文件顶部定义，不新增生产导出：

```ts
function flowList(options: Record<string, unknown> = {}): PrintTemplateData // 固定 id='flow-a'、paperSize='A4'、内容区 180mm 宽
function textChild(id: string, formatter: string, options: Record<string, unknown> = {}): FlowItemElement // id 原样使用，不加 child- 前缀；复合键即 fi|flowId|itemIndex|id
function renderTemplate(template: PrintTemplateData, vars?: { pageIndex: number; totalPages: number }): string
function pageText(doc: PDFDocumentProxy): Promise<string> // 拼接所有页文本层，测试局部 helper
function makeStore(): DesignerStore // 复用现有 canvas 测试的 store 构造方式
function makeCtx(): { ctx: ShellCtx; ui: CanvasUI; store: DesignerStore }
function codes(template: PrintTemplateData): string[] // inspectTemplate(template).findings.map(f => f.code)
function templateWithItemTemplate(overrides?: Record<string, unknown>): PrintTemplateData
function paginate(template: PrintTemplateData, data: unknown, contentHeightMm?: number): PageSection[] // 绑定+测量+paginateFlowList
function sliceRows(sections: PageSection[]): Array<[number, number]> // 从 startFlowRow/endFlowRow 提取半开区间
function overflowIds(sectionsOrResult: unknown): string[] // 复用分页测试的 overflow 收集 helper
```

若现有测试文件已有同义 helper，优先复用；不得为了测试片段改变生产 API。

---

### Task 1: Core 类型与项排布纯函数

**Files:**
- Modify: `packages/core/src/designer/types.ts`
- Modify: `packages/core/src/render/flow-list.ts`
- Test: `packages/core/src/render/__tests__/flow-list.spec.ts`

**Interfaces:**
- Produces: `FlowDirection = 'row' | 'column'`
- Produces: `FlowItemChildType = 'text' | 'image' | 'barcode' | 'qrcode' | 'hline' | 'vline' | 'rect' | 'oval'`
- Produces: `FlowItemElement { id: string; type: FlowItemChildType; options: Record<string, unknown> }`
- Produces: `FlowItemPlacement { index: number; span: number }`
- Produces: `FlowItemRow { items: FlowItemPlacement[] }`
- Produces: `resolveFlowDirection(value: unknown): FlowDirection`
- Produces: `resolveFlowGapY(value: number | undefined): number`
- Produces: `resolveFlowItemHeight(options: Record<string, unknown>): number`（项模板固定高语义，3~100mm 钳制；不得复用 `resolveFlowRowHeight` 的最小高逻辑）
- Produces: `flowItemBoxWidthMm(colUnitMm: number, gapX: number, span: number): number`
- Produces: `layoutFlowItems(count: number, cfg: FlowItemLayoutConfig): FlowItemRow[]`
- Produces: `FlowItemLayoutConfig { width: number; columns: number; gapX: number; itemWidth?: number; autoSpan: boolean; maxSpan: number; direction: FlowDirection }`；`itemWidth` 缺省等于当前列宽。
- Consumes: 现有 `resolveFlowColumns`、`resolveFlowGapX`、`resolveFlowRowHeight`、`resolveFlowMaxSpan`、`flowColumnWidthMm`、`flowSpanWidthMm`。

- [ ] **Step 1: 写类型与排布失败测试**

在 `packages/core/src/render/__tests__/flow-list.spec.ts` 增加测试：

```ts
describe('flow item direction and layout', () => {
  it('缺省 row，非法值回落 row，column 合法', () => {
    expect(resolveFlowDirection(undefined)).toBe('row')
    expect(resolveFlowDirection('column')).toBe('column')
    expect(resolveFlowDirection('diagonal')).toBe('row')
  })
  it('flowGapY 缺省 0，钳到 0~50mm', () => {
    expect(resolveFlowGapY(undefined)).toBe(0)
    expect(resolveFlowGapY(-1)).toBe(0)
    expect(resolveFlowGapY(80)).toBe(50)
  })
  it('flowItemHeight 优先，缺省回落 flowRowHeight，再缺省 8，钳到 3~100', () => {
    expect(resolveFlowItemHeight({ flowItemHeight: 12 })).toBe(12)
    expect(resolveFlowItemHeight({ flowRowHeight: 9 })).toBe(9)
    expect(resolveFlowItemHeight({})).toBe(8)
    expect(resolveFlowItemHeight({ flowItemHeight: 1 })).toBe(3)
  })
  it('row 按列占位，剩余列不够时整项换行', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, itemWidth: 25, autoSpan: false, maxSpan: 2, direction: 'row' as const }
    expect(layoutFlowItems(0, cfg)).toEqual([])
    expect(layoutFlowItems(4, cfg)).toEqual([{ items: [
      { index: 0, span: 1 }, { index: 1, span: 1 }, { index: 2, span: 1 }, { index: 3, span: 1 },
    ] }])
    expect(layoutFlowItems(5, cfg)).toEqual([
      { items: [{ index: 0, span: 1 }, { index: 1, span: 1 }, { index: 2, span: 1 }, { index: 3, span: 1 }] },
      { items: [{ index: 4, span: 1 }] },
    ])
  })
  it('column 每项一行且忽略列数与自动跨列', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, itemWidth: 80, autoSpan: true, maxSpan: 4, direction: 'column' as const }
    expect(layoutFlowItems(2, cfg)).toEqual([
      { items: [{ index: 0, span: 1 }] },
      { items: [{ index: 1, span: 1 }] },
    ])
  })
  it('按 flowItemWidth 计算 span，并受 maxSpan/columns 上限', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, itemWidth: 55, autoSpan: true, maxSpan: 2, direction: 'row' as const }
    expect(layoutFlowItems(1, cfg)).toEqual([{ items: [{ index: 0, span: 2 }] }])
    expect(flowItemBoxWidthMm(25, 0, 2)).toBe(50)
  })
  it('flowItemWidth 缺省按当前列宽，不触发跨列', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, autoSpan: true, maxSpan: 4, direction: 'row' as const }
    expect(layoutFlowItems(1, cfg)).toEqual([{ items: [{ index: 0, span: 1 }] }])
  })
  it('autoSpan 关闭时固定 1 列，即使项宽超过列宽', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, itemWidth: 90, autoSpan: false, maxSpan: 4, direction: 'row' as const }
    expect(layoutFlowItems(1, cfg)).toEqual([{ items: [{ index: 0, span: 1 }] }])
  })
  it('剩余列不足跨列宽度时整项换行', () => {
    const cfg = { width: 100, columns: 4, gapX: 0, itemWidth: 45, autoSpan: true, maxSpan: 4, direction: 'row' as const }
    expect(layoutFlowItems(3, cfg)).toEqual([
      { items: [{ index: 0, span: 2 }, { index: 1, span: 2 }] },
      { items: [{ index: 2, span: 2 }] },
    ])
  })
  it('列宽非正时按 1 列、gapX=0 兜底', () => {
    const cfg = { width: 0, columns: 4, gapX: 3, autoSpan: true, maxSpan: 4, direction: 'row' as const }
    expect(layoutFlowItems(2, cfg)).toEqual([
      { items: [{ index: 0, span: 1 }] },
      { items: [{ index: 1, span: 1 }] },
    ])
  })
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-list.spec.ts`
Expected: FAIL，报 `resolveFlowDirection` / `resolveFlowGapY` / `layoutFlowItems` 未导出。

- [ ] **Step 3: 实现类型与纯函数**

在 `packages/core/src/designer/types.ts` 增加 `FlowDirection`、`FlowItemChildType`、`FlowItemElement`，并在 `ElementOptions` 增加：

```ts
flowDirection?: FlowDirection
flowItemWidth?: number
flowItemHeight?: number
flowGapY?: number
flowItemTemplate?: FlowItemElement[]
flowItemBackgroundColor?: string
flowItemBorderWidth?: number
flowItemBorderColor?: string
flowItemBorderRadius?: number
```

在 `packages/core/src/render/flow-list.ts` 增加常量、配置接口与函数。`layoutFlowItems` 的算法：

```ts
const columns = direction === 'column' ? 1 : resolveFlowColumns(cfg.columns)
const gapX = direction === 'column' ? 0 : resolveFlowGapX(cfg.gapX)
const colUnit = flowColumnWidthMm(cfg.width, columns, gapX)
const itemWidth = cfg.itemWidth ?? colUnit
const span = resolveItemSpan(itemWidth, colUnit, gapX, cfg.maxSpan, columns, cfg.autoSpan)
// row：used + span > columns 时把当前行推入 rows，再放新项
// column：每项单独一行，span 固定 1
```

`resolveItemSpan` 的规则与设计文档一致：`autoSpan !== true` 返回 1；`itemWidth <= colUnit` 返回 1；否则 `ceil((itemWidth + gapX) / (colUnit + gapX))`，再 `min(span, maxSpan, columns)`。`colUnit <= 0` 时按 1 列、`gapX = 0` 处理。

- [ ] **Step 4: 运行测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-list.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/designer/types.ts packages/core/src/render/flow-list.ts packages/core/src/render/__tests__/flow-list.spec.ts
git commit -m "feat(core): 增加循环项模板类型与排布纯函数"
```

---

### Task 2: Core 数据绑定与项实例

**Files:**
- Modify: `packages/core/src/render/data-binder.ts`
- Modify: `packages/core/src/render/types.ts`
- Test: `packages/core/src/render/__tests__/flow-item-binding.spec.ts`（新建）

**Interfaces:**
- Produces: `FlowItemInstance { index: number; key?: string; itemCtx: Record<string, unknown>; children: TemplateElement[] }`；`itemCtx` 保存 `{ ...data, ...item, [key]: item }` 完整上下文，供页码最终趟还原列表前缀
- Produces: `resolveFlowItemListSource(options, data): { list: Record<string, unknown>[]; key?: string; diagnostic?: string }`
- Produces: `collectFlowItemExpressionRoots(template: FlowItemElement[]): string[]`
- Changes: `bindFlowListData(el, data, baseUrl?)` 与 `bindFlowListItemTemplate(el, data, baseUrl?)` 贯通图片基址；`bindElement` 调用点同步传入
- Consumes: 私有 `bindElement`、`evaluateTemplate`、`detectFlowListKey`、`resolveListSource` 的既有语义。
- Writes: `el.options._flowItemInstances`、动态模式 `el.options._flowItemRows`；不写 `_flowItems` / `_flowRows`。

- [ ] **Step 1: 写绑定失败测试**

新建 `packages/core/src/render/__tests__/flow-item-binding.spec.ts`，至少覆盖：

```ts
it('显式 dataSource 优先，逐项绑定子元素上下文', () => {
  const template = flowList({ dataSource: 'drugs', flowItemTemplate: [
    textChild('name', '{name}'),
    textChild('spec', '{drugs.name} / {spec}'),
  ] })
  const bound = bindData(template, { drugs: [{ name: '阿莫西林', spec: '0.25g' }] })
  expect(bound.elements[0]!.options._flowItemInstances).toHaveLength(1)
  expect(bound.elements[0]!.options._flowItemInstances[0].children[0].options.formatter).toBe('阿莫西林')
})
it('项内相对图片地址拼接 baseUrl', () => {
  const template = flowList({ flowItemTemplate: [{ id: 'logo', type: 'image', options: { left: 0, top: 0, width: 10, height: 10, src: 'logo.svg' } }] })
  const bound = bindData(template, { drugs: [{ name: 'A' }] }, '/base/')
  expect(bound.elements[0]!.options._flowItemInstances[0].children[0].options.src).toBe('/base/logo.svg')
})
it('无显式 dataSource 时从子元素表达式检出唯一数组', () => {
  const template = flowList({ flowItemTemplate: [textChild('name', '{drugs.name}')] })
  const bound = bindData(template, { drugs: [{ name: 'A' }], logs: [] })
  expect(bound.elements[0]!.options._flowItemInstances).toHaveLength(1)
})
it('多个数组候选回退顶层第一个数组并记诊断', () => {
  const template = flowList({ flowItemTemplate: [
    textChild('a', '{drugs.name}'),
    textChild('b', '{logs.msg}'),
  ] })
  const bound = bindData(template, { drugs: [{ name: 'A' }], logs: [{ msg: 'B' }] })
  expect(bound.elements[0]!.options._flowItemInstances).toHaveLength(1)
  expect(bound.elements[0]!.options._flowItemDiagnostics).toContain('FLOW_ITEM_DATA_SOURCE_AMBIGUOUS')
})
it('显式 dataSource 不存在时返回空列表，不扫其他数组', () => {
  const template = flowList({ dataSource: 'missing', flowItemTemplate: [textChild('a', '{name}')] })
  const bound = bindData(template, { drugs: [{ name: 'A' }] })
  expect(bound.elements[0]!.options._flowItemInstances).toEqual([])
})
it('动态模式写 _flowItemRows，固定模式不写', () => {
  const dynamic = flowList({ flowLayoutMode: 'dynamic', flowItemTemplate: [textChild('a', '{name}')] })
  const fixed = flowList({ flowLayoutMode: 'fixed', flowItemTemplate: [textChild('a', '{name}')] })
  expect(bindData(dynamic, { drugs: [{ name: 'A' }] }).elements[0]!.options._flowItemRows).toHaveLength(1)
  expect(bindData(fixed, { drugs: [{ name: 'A' }] }).elements[0]!.options._flowItemRows).toBeUndefined()
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-item-binding.spec.ts`
Expected: FAIL，`_flowItemInstances` 未生成。

- [ ] **Step 3: 实现绑定分流与列表源解析**

在 `bindFlowListData` 开头分流：

```ts
if (Array.isArray(el.options.flowItemTemplate)) {
  bindFlowListItemTemplate(el, data)
  return
}
```

`bindFlowListItemTemplate` 顺序：

1. `const template = el.options.flowItemTemplate as FlowItemElement[]`，用 `structuredClone` 不可用时的深拷贝函数复制（避免 `JSON.parse` 丢 `undefined`）。
2. `const source = resolveFlowItemListSource(el.options, data)`。
3. 每项 `itemCtx = key ? { ...data, ...item, [key]: item } : { ...data, ...item }`；每项克隆模板，逐子元素调用现有私有 `bindElement(child, itemCtx, baseUrl)`（`baseUrl` 由 `bindFlowListData(el, data, baseUrl?)` 传入，缺省保持现状）；子元素几何不求值。
4. 写 `_flowItemInstances`（含 `itemCtx` 与可选 `key`）；动态模式调用 `layoutFlowItems` 写 `_flowItemRows`；`_flowItemDiagnostics` 只写非空数组。无 `flowItemTemplate` 时不写任何 `_flowItem*` 字段。

`resolveFlowItemListSource` 的判据：

- `options.dataSource` 是非空字符串：只看该键；不是数组则返回空列表。
- 未显式声明：用 `collectFlowItemExpressionRoots` 收集 `text.formatter`、`image.src`、`barcode.formatter`、`qrcode.formatter` 中的 `{...}` 根字段；只保留 `Array.isArray(data[root])` 的候选。
- 唯一候选：采用；多候选：回退 `data` 顶层第一个数组并记录 `FLOW_ITEM_DATA_SOURCE_AMBIGUOUS`；无候选：回退顶层第一个数组。

- [ ] **Step 4: 运行测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-item-binding.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/render/data-binder.ts packages/core/src/render/types.ts packages/core/src/render/__tests__/flow-item-binding.spec.ts
git commit -m "feat(core): 绑定循环项模板与实例上下文"
```

---

### Task 3: Core 固定/动态项渲染

**Files:**
- Modify: `packages/core/src/render/html-generator.ts`
- Modify: `packages/core/src/render/flow-list.ts`
- Test: `packages/core/src/render/__tests__/flow-item-render.spec.ts`（新建）

**Interfaces:**
- Produces: `flowItemGridStyle(cfg: FlowItemRenderConfig): string`
- Produces: `flowItemRowGridStyle(columns: number, gapX: number, itemHeight: number): string`
- Produces: `flowItemBoxStyle(span: number, direction: FlowDirection, itemHeight: number, options: Record<string, unknown>): string`
- Produces: `renderFlowItemRowsHtml(rows: FlowItemRow[], instances: FlowItemInstance[], cfg: FlowItemRenderConfig, startIndex?: number): string`
- Extends: `RenderCtx` 增加可选 `elementKeyPrefix?: string`，仅用于项模板子元素的 `data-fit-key`（不用于 `data-measure-id` / `data-element-id`）。
- Extends: `renderElement` 内部使用 `ctx?.elementKeyPrefix` 生成 `elementKey`；不改变无前缀时的旧输出。
- Consumes: Task 1 的 `layoutFlowItems`、Task 2 的 `_flowItemInstances` / `_flowItemRows`。

- [ ] **Step 1: 写渲染失败测试**

在 `packages/core/src/render/__tests__/flow-item-render.spec.ts` 中覆盖：

```ts
it('固定模式渲染项框、子元素与项级边框圆角', () => {
  const template = flowList({
    left: 10, top: 10, width: 100, height: 30,
    flowItemTemplate: [textChild('name', '{name}')],
    flowItemBackgroundColor: '#fff8e1',
    flowItemBorderWidth: 1,
    flowItemBorderColor: '#333',
    flowItemBorderRadius: 2,
  })
  const html = renderTemplate(bindData(template, { drugs: [{ name: 'A' }, { name: 'B' }] }))
  expect(html).toContain('print-flow-item')
  expect(html).toContain('background-color:#fff8e1')
  expect(html).toContain('border-radius:2mm')
  expect(html).toContain('data-fit-key="fi|flow-a|0|name"')
})
it('row 跨列项使用 grid-column span，column 每项占满内容宽', () => {
  const row = flowList({ flowItemWidth: 60, flowAutoSpan: true, flowMaxSpan: 3, flowItemTemplate: [textChild('name', '{name}')] })
  const column = flowList({ flowDirection: 'column', flowItemTemplate: [textChild('name', '{name}')] })
  expect(renderTemplate(bindData(row, { drugs: [{ name: 'A' }] }))).toContain('grid-column:span 3')
  expect(renderTemplate(bindData(column, { drugs: [{ name: 'A' }] }))).toContain('grid-column:1/-1')
})
it('动态模式输出可测量的 .print-flow-row，gapY 只在同片行间', () => {
  const template = flowList({ flowLayoutMode: 'dynamic', flowGapY: 3, flowColumns: 1, flowItemTemplate: [textChild('name', '{name}')] })
  const html = renderTemplate(bindData(template, { drugs: [{ name: 'A' }, { name: 'B' }] }))
  expect(html).toContain('class="print-flow-row" data-flow-row-index="0"')
  expect(html).toContain('margin-top:3mm')
})
it('无 flowItemTemplate 时仍输出旧 print-flow-cell', () => {
  const template = flowList({ formatter: '{name}' })
  const html = renderTemplate(bindData(template, { drugs: [{ name: 'A' }] }))
  expect(html).toContain('print-flow-cell')
  expect(html).not.toContain('print-flow-item')
})
it('空列表 fixed 输出空容器框，dynamic 不输出切片', () => {
  const fixed = flowList({ flowItemTemplate: [textChild('name', '{name}')] })
  const dynamic = flowList({ flowLayoutMode: 'dynamic', flowItemTemplate: [textChild('name', '{name}')] })
  expect(renderTemplate(bindData(fixed, { drugs: [] }))).toContain('print-element')
  expect(renderTemplate(bindData(dynamic, { drugs: [] }))).not.toContain('print-flowlist-slice')
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-item-render.spec.ts`
Expected: FAIL，输出缺少 `print-flow-item` / `print-flow-row`。

- [ ] **Step 3: 实现项框与行渲染**

在 `flow-list.ts` 增加 `FlowItemRenderConfig`（继承 `FlowItemLayoutConfig`，增加 `itemHeight`、`gapY`）与三个 CSS 助手：

```ts
flowItemGridStyle: 'display:grid;grid-template-columns:repeat(N,minmax(0,1fr));column-gap:Xmm;row-gap:Ymm;grid-auto-rows:Hmm;overflow:hidden;'
flowItemRowGridStyle: 'display:grid;grid-template-columns:repeat(N,minmax(0,1fr));column-gap:Xmm;grid-auto-rows:Hmm;height:Hmm;'
flowItemBoxStyle: 'grid-column:span K;position:relative;box-sizing:border-box;height:Hmm;overflow:hidden;'
```

`column` 方向用 `grid-template-columns:1fr`、`column-gap:0`，项框固定 `grid-column:1/-1`。项级背景/边框/圆角追加到 `flowItemBoxStyle`：边框宽度按 `pt` 原样输出，圆角按 `mm` 输出。

在 `html-generator.ts`：

1. 新增 `renderFlowItemInstance(instance, flowEl, span, cfg, ctx, isMeasure)`：项框内逐子元素调用 `renderElement(child, isMeasure, undefined, undefined, { ...ctx, elementKeyPrefix: `fi|${flowEl.id}|${instance.index}` })`；子元素 `left/top` 为相对项框内容区的 mm 坐标。
2. 固定模式：`layoutFlowItems(instances.length, cfg)` 展平后按 placement 顺序输出项框，容器用 `flowItemGridStyle` 且 `overflow:hidden`；空列表仍输出容器框。
3. 动态模式：用 `_flowItemRows ?? layoutFlowItems(...)` 输出 `renderFlowItemRowsHtml`；每行 `.print-flow-row` 带 `data-flow-row-index`，行内项框固定高，行间 `margin-top:flowGapY`（本片第一行不加）。
4. `renderFlowListSlice` 判断 `Array.isArray(opts._flowItemInstances)`：项模式用 `renderFlowItemRowsHtml`，否则继续 `flowRowsHtml`。
5. `renderElement` 顶部计算 `const elementKey = ctx?.elementKeyPrefix ? ctx.elementKeyPrefix + '|' + el.id : el.id`；仅 `fitAttrs` 使用 `elementKey`，项内子元素不输出 `data-measure-id`（测量趟按顶层元素 id 归一，子元素记录只会成为垃圾条目；前缀 `data-element-id` 还会让最终趟跳过容器自身的落位回读）。无前缀时输出必须与旧版本逐字一致。

- [ ] **Step 4: 运行测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-item-render.spec.ts`
Expected: PASS。

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-list-render.spec.ts`
Expected: PASS，旧文本模式无回归。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/render/html-generator.ts packages/core/src/render/flow-list.ts packages/core/src/render/__tests__/flow-item-render.spec.ts
git commit -m "feat(core): 渲染循环项框与动态行"
```

---

### Task 4: Core 测量与分页计入 flowGapY

**Files:**
- Modify: `packages/core/src/render/pagination-engine.ts`
- Modify: `packages/core/src/print/measure.ts`
- Test: `packages/core/src/render/__tests__/flow-list-pagination.spec.ts`
- Test: `packages/core/src/print/__tests__/measure.spec.ts`
- Test: `packages/core/src/browser/__tests__/dom-executor.spec.ts`

**Interfaces:**
- Changes: `paginateFlowList` 行源改为 `Array.isArray(opts._flowItemRows) ? opts._flowItemRows : opts._flowRows`。
- Changes: 行需求 `need(r) = rowHeight(r) + (r > sliceStart ? gapY : 0)`；`gapY = resolveFlowGapY(opts.flowGapY)`。
- Produces: 分页切片仍复用 `flow-list-slice`、`startFlowRow`、`endFlowRow`、`renderTop`，不新增切片类型。
- Consumes: `measuredFlowRowHeights` 继续由 `measure.ts` 写入；项模式行高固定，但仍必须输出全部行高供分页读取。

- [ ] **Step 1: 写分页失败测试**

在 `packages/core/src/render/__tests__/flow-list-pagination.spec.ts` 增加：

```ts
it('动态项模板按完整行分页，flowGapY 计入行间需求', () => {
  // itemHeight=10mm, gapY=4mm, 内容区 24mm: 第一行 10、第二行 14、第三行 28 放不下
  expect(sliceRows(...)).toEqual([[0, 2], [2, 3]])
})
it('切片首行不额外加 flowGapY', () => {
  const slices = paginate(...)
  expect(slices[1]!.startFlowRow).toBe(2)
  expect(slices[1]!.renderTop).toBeLessThanOrEqual(slices[0]!.renderTop! + 20)
})
it('单行高于整页仍留在空页并记 overflow', () => {
  expect(overflowIds).toContain('flow-a')
})
it('项模板空列表不产出切片', () => {
  expect(paginate(...)).toHaveLength(0)
})
it('固定模式不进入 paginateFlowList，仍按一框一页裁切', () => {
  expect(paginate(...)).toEqual([])
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-list-pagination.spec.ts`
Expected: FAIL，gapY 未计入或行源仍读 `_flowRows`。

- [ ] **Step 3: 实现分页与测量**

`paginateFlowList` 中：

```ts
const itemRows = Array.isArray(opts._flowItemRows)
const rows = itemRows ? opts._flowItemRows : Array.isArray(opts._flowRows) ? opts._flowRows : []
const gapY = resolveFlowGapY(opts.flowGapY)
const fallbackRowHeight = itemRows
  ? resolveFlowItemHeight(opts as Record<string, unknown>)
  : resolveFlowRowHeight(opts.flowRowHeight)
const need = (r: number): number => (rowHeights[r] ?? fallbackRowHeight) + (r > sliceStart ? gapY : 0)
```

把循环里的 `rowHeight <= avail()` 改为 `need(r) <= avail()`，累加 `sliceRows += need(r)`；尾行让位的 `reduce`、尾行移页分支里的 `sliceRows -= rh` 与 `sliceRows = rh` 全部换算为 `need(r)`（否则本片高度虚增，`lastFlowH` / `occupy` 连锁出错）；超高判定仍用单行 `rowHeight + chromeVertical > fullPageHeight()`。`pushFlowSlice` 后 `sliceRows` 归零，下一片首行天然不加 gapY。

`measure.ts` 不需要改变判据：`isDynamicFlowList` 仍只认 `flowList + dynamic`；`normalizeMeasurements` 继续把 `rowHeightsPx` 转 mm 写入 `measuredFlowRowHeights`。项模板模式行高固定，测量值与设计 `flowItemHeight` 一致。

- [ ] **Step 4: 运行测试**

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-list-pagination.spec.ts`
Expected: PASS。

Run: `cd packages/core && npx vitest run src/print/__tests__/measure.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/render/pagination-engine.ts packages/core/src/print/measure.ts packages/core/src/render/__tests__/flow-list-pagination.spec.ts packages/core/src/print/__tests__/measure.spec.ts
git commit -m "feat(core): 项模板按行分页并计入纵向间距"
```

---

### Task 5: Core 文本缩小与页码重算

**Files:**
- Modify: `packages/core/src/render/text-fit.ts`
- Modify: `packages/core/src/print/apply-text-fit.ts`
- Modify: `packages/core/src/render/html-generator.ts`
- Test: `packages/core/src/print/__tests__/apply-text-fit.spec.ts`
- Test: `packages/core/src/render/__tests__/flow-item-render.spec.ts`

**Interfaces:**
- Produces: `flowItemFitKey(flowId: string, itemIndex: number, childId: string): string`，格式 `fi|flowId|itemIndex|childId`；`flowId` / `childId` 不得含 `|`（契约层校验）。
- Produces: `parseFlowItemFitKey(key: string): { flowId: string; itemIndex: number; childId: string } | undefined`；先判 `fi|` 前缀，再按 `|` 拆四段。
- Changes: `applyTextFitSizes` **先**尝试 `parseFlowItemFitKey`，命中则按复合 key 回写；未命中再走现有元素级 / 单元格级（这样 `fi|...` 不会被 `parseCellFitKey` 的 `undefined` 分支误吞）。
- Changes: `renderFlowItemInstance` 对子元素 `rawFormatter` 用 `{ ...ctx.pageVars, data: instance.itemCtx }` 重新求值，再渲染；无 `pageVars` 时保留原值。这是项内页码的**唯一**求值点。
- No change: `withPageNumbers` / `templateReferencesPageNumbers` 不递归项实例（`withPageNumbers` 只有顶层上下文，递归会用错数据求值；`pageCtx.pageVars` 在渲染趟始终存在，不依赖该函数）。
- Consumes: `renderElement` 已有的 `ctx.elementKeyPrefix` 与 `fitAttrs`。

- [ ] **Step 1: 写失败测试**

在 `packages/core/src/print/__tests__/apply-text-fit.spec.ts` 增加：

```ts
it('项模板 shrink 回写到正确实例的子元素', () => {
  const template = flowList({ flowItemTemplate: [textChild('name', '{name}', { textFit: 'shrink' })] })
  const bound = bindData(template, { drugs: [{ name: 'A' }, { name: 'B' }] })
  applyTextFitSizes(bound, [
    { key: 'fi|flow-a|1|name', fontSizePt: 8 },
  ])
  expect(bound.elements[0]!.options._flowItemInstances[1].children[0].options._fitFontSize).toBe(8)
  expect(bound.elements[0]!.options._flowItemInstances[0].children[0].options._fitFontSize).toBeUndefined()
})
```

在 `flow-item-render.spec.ts` 增加：

```ts
it('项模板子元素页码按当前页与当前项上下文重算', () => {
  const template = flowList({ flowItemTemplate: [textChild('page', '{name}:{ADD(pageIndex,1)}')] })
  const bound = bindData(template, { drugs: [{ name: 'A' }] })
  const html = renderTemplate(bound, { pageIndex: 2, totalPages: 3 })
  expect(html).toContain('A:3')
})
it('多个项实例的页码各自求值且不共享子元素对象', () => {
  const template = flowList({ flowItemTemplate: [textChild('page', '{name}:{pageIndex}/{totalPages}')] })
  const bound = bindData(template, { drugs: [{ name: 'A' }, { name: 'B' }] })
  const html = renderTemplate(bound, { pageIndex: 2, totalPages: 3 })
  expect(html).toContain('A:2/3')
  expect(html).toContain('B:2/3')
  const instances = bound.elements[0]!.options._flowItemInstances
  expect(instances[0].children[0]).not.toBe(instances[1].children[0])
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/core && npx vitest run src/print/__tests__/apply-text-fit.spec.ts src/render/__tests__/flow-item-render.spec.ts`
Expected: FAIL，复合 key 未被识别或页码未按项上下文求值。

- [ ] **Step 3: 实现 key 解析与回写**

在 `text-fit.ts` 增加 `flowItemFitKey` 与 `parseFlowItemFitKey`；先判前缀 `fi|`，再按 `|` 拆四段，`itemIndex` 必须是非负整数。`applyTextFitSizes` 的查找顺序：先 `parseFlowItemFitKey`，用 `flowId` 找元素、`itemIndex` 找 `_flowItemInstances`、`childId` 找 `children`；未命中再走现有元素级/单元格级。未命中的 key 仍静默跳过。

`renderFlowItemInstance` 在调用 `renderElement` 前构造 `childCtx`：若 `child.options.rawFormatter` 是字符串且 `ctx?.pageVars` 存在，则复制 child，令 `options.formatter = evaluateTemplate(raw, pageVarsContext({ ...ctx.pageVars, data: instance.itemCtx }))`。不要修改 `_flowItemInstances` 里的原始对象，避免同一实例在测量趟与最终趟串值。

`withPageNumbers` / `templateReferencesPageNumbers` 保持只处理顶层元素与三区：项内页码由渲染趟用 `itemCtx` 求值，若两处都改写会因上下文不同产生串值。项内 `textFit: 'autoHeight'` 在渲染时按 `clip` 处理，诊断由 contract 负责，运行时不得撑高项框。

- [ ] **Step 4: 运行测试**

Run: `cd packages/core && npx vitest run src/print/__tests__/apply-text-fit.spec.ts`
Expected: PASS。

Run: `cd packages/core && npx vitest run src/render/__tests__/flow-item-render.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/render/text-fit.ts packages/core/src/print/apply-text-fit.ts packages/core/src/render/html-generator.ts packages/core/src/print/__tests__/apply-text-fit.spec.ts packages/core/src/render/__tests__/flow-item-render.spec.ts
git commit -m "feat(core): 支持项模板复合字号键与逐项页码"
```

---

### Task 6: Contract 校验、诊断与 option meta

**Files:**
- Modify: `packages/contract/src/schema/element.ts`
- Modify: `packages/contract/src/kinds.ts`
- Modify: `packages/contract/src/inspect.ts`
- Modify: `packages/contract/src/option-meta.ts`
- Test: `packages/contract/src/__tests__/inspect.test.ts`
- Test: `packages/contract/src/__tests__/option-meta.test.ts`
- Test: `packages/contract/src/__tests__/draft.test.ts`

**Interfaces:**
- Produces: `flowItemTypeSchema = z.enum(FLOW_ITEM_CHILD_TYPES)`（白名单常量由 core 导出，避免 core/contract/canvas/MCP 四处重复）。
- Produces: `flowItemElementSchema`：`{ id: string; type: FlowItemChildType; options: ... }`；options 复用 `elementOptionsSchema` 的字段定义，几何必填按子类型走 `ELEMENT_KINDS` 口径（hline 不要求 `height`、vline 不要求 `width`），不做「四键一律必填」。
- Produces: `flowItemTemplateSchema = z.array(flowItemElementSchema)`。
- Changes: `STRUCTURED_OVERRIDES['flowItemTemplate']`（该表按 option 键扁平索引，不存在 `.flowList` 嵌套）+ `flowDirection`、`flowItemWidth`、`flowItemHeight`、`flowGapY`、`flowItemBackgroundColor`、`flowItemBorderWidth`、`flowItemBorderColor`、`flowItemBorderRadius`。
- Changes: `flowList.requiredOptionKeys` 移除 `dataSource`，保留 `flowColumns`；`flowItemTemplate` 可选。
- Changes: `InspectCode` 联合类型同步新增诊断码。
- Produces diagnostics：`FLOW_ITEM_UNSUPPORTED_TYPE`、`FLOW_ITEM_TEXT_FIT_AUTOHEIGHT`、`FLOW_ITEM_WIDTH_CLIPPED`、`FLOW_ITEM_CHILD_OUT_OF_BOUNDS`、`FLOW_ITEM_DUPLICATE_ID`、`FLOW_ITEM_TEMPLATE_BOTH`、`FLOW_ITEM_ON_NON_FLOW_ELEMENT`（非 flowList 元素携带 `flowItemTemplate`）。
- Changes: `OPTION_META` 登记新字段（名称、分组、单位、类型），供属性台与 MCP 共用；`flowItemBorderWidth` 为 `pt`，其余几何为 `mm`。

- [ ] **Step 1: 写 contract 失败测试**

在 `inspect.test.ts` 增加：

```ts
it('接受完整项模板，拒绝未支持类型与嵌套 flowList', () => {
  expect(codes(templateWithItemTemplate())).toEqual([])
  expect(codes(templateWithItemTemplate({ type: 'longText' }))).toContain('FLOW_ITEM_UNSUPPORTED_TYPE')
  expect(codes(templateWithItemTemplate({ type: 'flowList' }))).toContain('FLOW_ITEM_UNSUPPORTED_TYPE')
})
it('dataSource 可选，flowColumns 仍必填', () => {
  expect(codes(flowList({ flowItemTemplate: [] }))).not.toContain('FLOW_MISSING_COLUMNS')
  expect(codes(flowList({ flowColumns: undefined }))).toContain('FLOW_MISSING_COLUMNS')
})
it('项模板与旧 formatter 并存、autoHeight、越界、重复 id 均有诊断', () => {
  const findings = inspectTemplate(flowList({
    formatter: '{name}',
    flowItemTemplate: [textChild('a', '{name}', { textFit: 'autoHeight', left: 100 })],
  })).findings
  expect(findings.map(i => i.code)).toEqual(expect.arrayContaining([
    'FLOW_ITEM_TEMPLATE_BOTH', 'FLOW_ITEM_TEXT_FIT_AUTOHEIGHT', 'FLOW_ITEM_CHILD_OUT_OF_BOUNDS',
  ]))
})
it('hline 不要求 height，vline 不要求 width', () => {
  const t = flowList({ flowItemTemplate: [
    { id: 'h', type: 'hline', options: { left: 0, top: 0, width: 10 } },
    { id: 'v', type: 'vline', options: { left: 0, top: 0, height: 10 } },
  ] })
  expect(inspectTemplate(t).ok).toBe(true)
})
it('非 flowList 元素携带 flowItemTemplate 报诊断', () => {
  const base = flowList()
  const t = { ...base, elements: [...base.elements, {
    id: 't1', type: 'text' as const, options: { left: 0, top: 0, width: 10, height: 5, formatter: 'x', flowItemTemplate: [] },
  }] }
  expect(codes(t)).toContain('FLOW_ITEM_ON_NON_FLOW_ELEMENT')
})
```

在 `option-meta.test.ts` 断言 `flowDirection`、`flowItemWidth`、`flowItemHeight`、`flowGapY`、`flowItemBackgroundColor`、`flowItemBorderWidth`、`flowItemBorderColor`、`flowItemBorderRadius` 均有元数据且单位为 `mm`/`pt`。

- [ ] **Step 2: 运行失败测试**

Run: `npm test -w @worm-print-platform/contract`
Expected: FAIL，新字段未登记或诊断缺失。

- [ ] **Step 3: 实现 schema、诊断与元数据**

在 `element.ts` 新增 schema，并登记到 `STRUCTURED_OVERRIDES['flowItemTemplate']`（该表按 option 键扁平索引，对所有元素类型生效，故 `inspect.ts` 必须对非 `flowList` 元素携带该字段报 `FLOW_ITEM_ON_NON_FLOW_ELEMENT`）。`flowItemTemplate` 子元素 id 在数组内必须唯一；`flowItemTemplate` 为空数组合法。`InspectCode` 联合类型同步新增下列诊断码。`inspect.ts` 遍历项模板：

- 非白名单 `type` → `FLOW_ITEM_UNSUPPORTED_TYPE`。
- `text.options.textFit === 'autoHeight'` → `FLOW_ITEM_TEXT_FIT_AUTOHEIGHT`。
- 子元素越界按实际项框计算：`contentWidth = flowContentWidthMm(options.width, padding)`；`columns = flowDirection === 'column' ? 1 : resolveFlowColumns(...)`；`colW` 与 `span` 按 Task 1 规则计算；`itemBoxWidth = column ? contentWidth : flowSpanWidthMm(colW, gapX, span)`；`left + width > itemBoxWidth` 或 `top + height > flowItemHeight` → `FLOW_ITEM_CHILD_OUT_OF_BOUNDS`。
- `flowAutoSpan !== true` 且 `flowItemWidth > colW` → `FLOW_ITEM_WIDTH_CLIPPED`。
- 模板内重复 child id → `FLOW_ITEM_DUPLICATE_ID`。
- `flowItemTemplate` 与 `formatter` 同时存在 → `FLOW_ITEM_TEMPLATE_BOTH`。

`kinds.ts` 只移除 `dataSource` 必填；`option-meta.ts` 按现有 `OPTION_META` 结构补充字段，`flowItemBorderWidth` 单位写 `pt`，其余几何写 `mm`。

- [ ] **Step 4: 运行测试**

Run: `npm test -w @worm-print-platform/contract`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/contract/src/schema/element.ts packages/contract/src/kinds.ts packages/contract/src/inspect.ts packages/contract/src/option-meta.ts packages/contract/src/__tests__/inspect.test.ts packages/contract/src/__tests__/option-meta.test.ts packages/contract/src/__tests__/draft.test.ts
git commit -m "feat(contract): 校验循环项模板并补齐诊断"
```

---

### Task 7: i18n 与 MCP schema 文档

**Files:**
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`
- Modify: `packages/core/src/i18n/messages/shell-en.ts`
- Modify: `packages/core/src/i18n/messages/shell-th.ts`
- Generate: `packages/core/src/i18n/locale-keys.json`（由 `npm run i18n:keys` 生成）
- Modify: `skills/worm-print/references/topics/mcp-template-schema.md`

**Interfaces:**
- Produces i18n keys：`flow.direction`、`flow.direction.row`、`flow.direction.column`、`flow.itemWidth`、`flow.itemHeight`、`flow.gapY`、`flow.itemBackground`、`flow.itemBorderWidth`、`flow.itemBorderColor`、`flow.itemBorderRadius`、`flow.editItemTemplate`、`flow.createItemTemplate`、`flow.exitItemTemplate`、`flow.itemTemplateHint`、`flow.itemTemplateEmpty`、`flow.spanClipped`、`flow.itemLeft`、`flow.contentExpression`、`flow.diag.ambiguousDataSource`；项内其余字段沿用对应元素的既有 key。
- Changes: MCP 文档增加 `flowItemTemplate` 子元素白名单、几何相对项框、`flowItemWidth` 只作跨列需求、fixed/dynamic 语义、`flowGapY` 与项级样式字段。

- [ ] **Step 1: 写 i18n 失败检查**

Run: `npm run i18n:check -w @worm-print-platform/core`
Expected: PASS（当前基线）；随后新增 key 后再次运行必须 PASS。此任务不写单元测试，以键生成/校验脚本作为失败闸门。

- [ ] **Step 2: 添加三语 key 与 MCP 文档**

三个语言包使用同一组 key；英文与泰文不得留空、不得回退中文。MCP 文档示例必须给出一个 `flowList` + `flowItemTemplate` 的完整 JSON 片段，并明确 `flowItemTemplate` 子元素不进入顶层 `elements`。

- [ ] **Step 3: 生成键清单并校验**

Run: `npm run i18n:keys -w @worm-print-platform/core`
Expected: `locale-keys.json` 更新且无重复键。

Run: `npm run i18n:check -w @worm-print-platform/core`
Expected: PASS。

Run: `npm run verify:i18n`
Expected: PASS，无裸 key、三语键一致。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/i18n/messages/shell-zh.ts packages/core/src/i18n/messages/shell-en.ts packages/core/src/i18n/messages/shell-th.ts packages/core/src/i18n/locale-keys.json skills/worm-print/references/topics/mcp-template-schema.md
git commit -m "feat(i18n): 补充循环项模板文案与 MCP schema"
```

---

### Task 8: Canvas 项模板编辑态与 store 命令

**Files:**
- Modify: `packages/canvas/src/core/store.ts`
- Test: `packages/canvas/src/__tests__/flow-item-edit.spec.ts`（新建）

**Interfaces:**
- Produces: `FlowItemEditState { flowId: string; selectedChildId?: string }`
- Produces: `DesignerStore.flowItemEdit: FlowItemEditState | null`
- Produces: `enterFlowItemEdit(flowId: string): void`
- Produces: `exitFlowItemEdit(): void`
- Produces: `addFlowItemChild(type: FlowItemChildType, options?: Partial<Record<string, unknown>>, dropPoint?: PaperPoint): TemplateElement | undefined`
- Produces: `updateFlowItemChild(childId: string, patch: Partial<Record<string, unknown>>, record?: boolean): void`
- Produces: `removeFlowItemChild(childId: string): void`
- Produces: `selectFlowItemChild(childId?: string): void`
- Changes: `addElement` 仍在顶层工作；项模板子元素只能经 `addFlowItemChild` 写入，避免误改顶层 `elements`。
- Behavior: `enterFlowItemEdit` 只切换编辑态，**不写入** `flowItemTemplate`；`addFlowItemChild` 在模板缺省时创建数组并一次性记录历史（可撤销）。仅进入/退出编辑态不改变模板 JSON 与出纸结果。
- Behavior: `addFlowItemChild` 用现有零参 `generateId()` 生成唯一 `id`（如需 `fi` 前缀在 id 字符串上拼接，不扩展 `generateId` 签名），按子元素类型的现有默认能力补齐 `left/top/width/height`（无默认时 `0/0/10/10` mm），有 `dropPoint` 时以落点作为 `left/top` 并钳制在项框内容区内；非白名单类型返回 `undefined`。
- Consumes: `generateId`、`recordHistory`、`emit`、`selectOne`、`flowItemTemplate` 白名单。

- [ ] **Step 1: 写 store 失败测试**

新建 `packages/canvas/src/__tests__/flow-item-edit.spec.ts`，覆盖：

```ts
it('进入/退出项模板编辑态，不污染 tableSelection 与顶层 elements', () => {
  const store = makeStore()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  store.enterFlowItemEdit(flow.id)
  expect(store.flowItemEdit?.flowId).toBe(flow.id)
  expect(store.tableSelection).toBeNull()
  expect(store.templateData.elements).toHaveLength(1)
  store.exitFlowItemEdit()
  expect(store.flowItemEdit).toBeNull()
})
it('添加子元素只写入 flowItemTemplate，并选中子元素', () => {
  const store = makeStore()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  store.enterFlowItemEdit(flow.id)
  const child = store.addFlowItemChild('text', { left: 2, top: 2, width: 40, height: 8 })
  expect(store.templateData.elements).toHaveLength(1)
  expect(flow.options.flowItemTemplate).toHaveLength(1)
  expect(store.flowItemEdit?.selectedChildId).toBe(child!.id)
})
it('更新/删除子元素可撤销，非法类型被拒绝', () => {
  const store = makeStore()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  store.enterFlowItemEdit(flow.id)
  const child = store.addFlowItemChild('text', { left: 2, top: 2, width: 40, height: 8 })!
  store.updateFlowItemChild(child.id, { width: 50 })
  store.undo()
  // undo 以克隆快照整体替换，必须按 id 重查，不能持有旧对象引用
  const template = store.templateData.elements.find(e => e.id === flow.id)!.options.flowItemTemplate!
  expect(template[0].options.width).toBe(40)
  expect(store.addFlowItemChild('longText')).toBeUndefined()
})
it('仅进入/退出编辑态不改变模板 JSON', () => {
  const store = makeStore()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  const before = JSON.stringify(store.templateData)
  store.enterFlowItemEdit(flow.id)
  store.exitFlowItemEdit()
  expect(JSON.stringify(store.templateData)).toBe(before)
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/canvas && npx vitest run src/__tests__/flow-item-edit.spec.ts`
Expected: FAIL，`flowItemEdit` / `addFlowItemChild` 不存在。

- [ ] **Step 3: 实现编辑态与命令**

在 `DesignerStore` 增加状态与方法。`enterFlowItemEdit` 校验元素是 `flowList`，只切换编辑态，**不写** `flowItemTemplate`。`addFlowItemChild` 校验白名单，使用零参 `generateId()`（如需 `fi` 前缀直接拼接字符串），模板缺省时先创建数组，把 drop 点相对项框内容区换算为 `left/top`（mm），缺省尺寸按元素类型取最小可用值；创建数组与添加子元素合并为一次 `recordHistory`，随后 `emit(true)`。`updateFlowItemChild` 只 patch 白名单字段并记录历史；`removeFlowItemChild` 删除后清空选中。所有命令在 `flowItemEdit` 为空时直接返回，不抛异常。

- [ ] **Step 4: 运行测试**

Run: `cd packages/canvas && npx vitest run src/__tests__/flow-item-edit.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/canvas/src/core/store.ts packages/canvas/src/__tests__/flow-item-edit.spec.ts
git commit -m "feat(canvas): 增加循环项模板编辑态与子元素命令"
```

---

### Task 9: Canvas 画布预览、编辑态与事件分流

**Files:**
- Modify: `packages/canvas/src/shell/flow-list.ts`
- Modify: `packages/canvas/src/shell/elements.ts`
- Modify: `packages/canvas/src/shell/canvas.ts`
- Modify: `packages/canvas/src/print-designer.ts`
- Test: `packages/canvas/src/shell/__tests__/flow-item-editor.spec.ts`（新建）
- Test: `packages/canvas/src/__tests__/expression-dblclick.spec.ts`

**Interfaces:**
- Produces: `flowItemPreviewCells(flow: RuntimeElement): FlowItemPreviewCell[]`，只读预览，不写 store。
- Changes: 现有 `renderFlowListElement(el, data?, store?, fonts?)` 在 `flowItemTemplate` 存在时输出项框 + 子元素；否则保持 `flowListCells` 文本路径。签名不变，返回虚拟节点。
- Produces: `renderFlowItemEditor(flow: RuntimeElement)`，只渲染一个项框；子元素带 `data-flow-item-child-id`，供选中/拖拽。
- Produces: `resolveFlowListDblClick(store: DesignerStore, id: string): 'enter-item-template' | 'formatter' | undefined`，供双击路径与测试共用。
- Changes: `renderCanvasArea(ctx, ui)` 在 `store.flowItemEdit` 存在时只渲染项模板编辑层，不渲染其他顶层元素或选择框。
- Changes: `print-designer.ts` 的 `element-mousedown`、drop、Escape 与双击路径分流到项模板编辑态。
- Changes: `packages/canvas/src/shell/panels.ts` 素材面板在编辑态只列出白名单类型。
- Consumes: Task 8 的 store 命令；Task 1 的 `layoutFlowItems` / `flowSpanWidthMm`（预览跨列必须与出纸同源）。

- [ ] **Step 1: 写画布失败测试**

新建 `flow-item-editor.spec.ts`，用 happy-dom 覆盖：

```ts
it('普通预览渲染项框与子元素，不显示顶层子元素', () => {
  const { store } = makeCtx()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  flow.options.flowItemTemplate = [{ id: 'c1', type: 'text', options: { left: 2, top: 2, width: 40, height: 8, formatter: 'A' } }]
  const host = document.createElement('div')
  render(renderFlowListElement(flow, undefined, store), host)
  expect(host.innerHTML).toContain('print-flow-item')
  expect(host.innerHTML).toContain('data-flow-item-child-id="c1"')
})
it('编辑态只渲染一个项框，其他顶层元素不出现', () => {
  const { ctx, ui, store } = makeCtx()
  store.addElement('text', { left: 0, top: 0, width: 20, height: 8, formatter: 'outside' })
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  store.enterFlowItemEdit(flow.id)
  const host = document.createElement('div')
  render(renderCanvasArea(ctx, ui), host)
  expect(host.innerHTML).toContain('flow-item-editor')
  expect(host.innerHTML).not.toContain('outside')
})
it('双击有模板进入编辑态；无模板保留 formatter 弹窗', () => {
  const { store } = makeCtx()
  const withTemplate = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30, flowItemTemplate: [] })
  expect(resolveFlowListDblClick(store, withTemplate.id)).toBe('enter-item-template')
  const legacy = store.addElement('flowList', { left: 10, top: 50, width: 100, height: 20 })
  expect(resolveFlowListDblClick(store, legacy.id)).toBe('formatter')
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/canvas && npx vitest run src/shell/__tests__/flow-item-editor.spec.ts`
Expected: FAIL，编辑层与分流函数不存在。

- [ ] **Step 3: 实现画布渲染与事件**

`shell/flow-list.ts` 增加 `flowItemPreviewCells` 与 `renderFlowListElement` 分支：预览用绑定后的 `_flowItemInstances`，画布数据不足时用模板第一条占位；跨列/项框宽度必须调用 core 的 `layoutFlowItems` / `flowSpanWidthMm`，不另写算法；项框沿用 `background/border/radius/overflow` 的内联样式，子元素按 mm 绝对定位并带 `data-flow-item-child-id`。`renderFlowItemEditor` 只画第一个实例（无实例时画空模板框），并在项框外显示列边界与跨列宽度参考线（设计态辅助，不参与序列化）。编辑态渲染路径不挂载动态高度探针（`measureFlowList`），避免只画一个项框时把错误高度回写 `options.height` 污染分页锚点。

`print-designer.ts`：

- `element-mousedown` 若 `store.flowItemEdit` 存在：命中 `data-flow-item-child-id` 调 `selectFlowItemChild`；未命中子元素则保持项框选中，不清空编辑态。
- drop 若处于编辑态：把落点换算为项框内容区坐标后调 `addFlowItemChild`，不调用顶层 `addElement`。
- 双击：`flowList` 且 `Array.isArray(options.flowItemTemplate)` → `enterFlowItemEdit`；否则继续 `getElementDblEditableField`。
- Escape：先退出项模板编辑态；未处于编辑态时保持既有行为。

- [ ] **Step 4: 运行测试**

Run: `cd packages/canvas && npx vitest run src/shell/__tests__/flow-item-editor.spec.ts`
Expected: PASS，并断言进入/退出编辑态前后 `flowList.options.height` 不变（编辑态不挂测量探针）。

Run: `cd packages/canvas && npx vitest run src/__tests__/expression-dblclick.spec.ts`
Expected: PASS，旧 flowList 双击 formatter 用例不回归。

- [ ] **Step 5: 提交**

```bash
git add packages/canvas/src/shell/flow-list.ts packages/canvas/src/shell/elements.ts packages/canvas/src/shell/canvas.ts packages/canvas/src/print-designer.ts packages/canvas/src/shell/__tests__/flow-item-editor.spec.ts packages/canvas/src/__tests__/expression-dblclick.spec.ts
git commit -m "feat(canvas): 渲染项模板编辑态并分流拖放与双击"
```

---

### Task 10: Canvas 属性台与项模板入口

**Files:**
- Modify: `packages/canvas/src/shell/property-panel.ts`
- Modify: `packages/canvas/src/shell/expression-editor.ts`
- Modify: `packages/plugin-kit/src/expression-editor.ts`（`ExpressionEditorTarget` 定义处）
- Modify: `packages/canvas/src/print-designer.ts`（表达式保存分支）
- Modify: `packages/canvas/src/core/store.ts`
- Modify: `packages/core/src/designer/utils/property-search.ts`（登记新属性关键词）
- Modify: `packages/core/src/designer/utils/element-factory.ts`（`createDefaultOptions('flowList')` 缺省值决策）
- Test: `packages/canvas/src/shell/__tests__/flow-list.spec.ts`
- Test: `packages/canvas/src/shell/__tests__/flow-item-editor.spec.ts`
- Test: `packages/plugin-kit/src/__tests__/expression-i18n.test.ts`

**Interfaces:**
- Produces: `renderFlowItemTemplateGroup(ctx: ShellCtx, el: RuntimeElement): unknown`，渲染在现有 flowList 分组之后。
- Produces: `renderFlowItemChildGroup(ctx: ShellCtx, flow: RuntimeElement, child: FlowItemElement): unknown`，仅在 `flowItemEdit.selectedChildId` 命中时显示。
- Produces: `flowPropertyVisibility(direction: FlowDirection): { columns: boolean; gapX: boolean; autoSpan: boolean; maxSpan: boolean; itemWidth: boolean }`。
- Extends: `ExpressionEditorTarget` 增加 `{ kind: 'flowItemChild'; flowId: string; childId: string; field: string }`，复用现有表达式弹窗；该类型定义在 `@worm-print-platform/plugin-kit/expression-editor`，canvas 只是 re-export，保存分支在 `print-designer.ts` 的 `applyExpression`。
- Changes: `updateFlowItemChild` 接收属性台 patch；`flowItemWidth` 只写需求宽度，不写实际项框宽度。

- [ ] **Step 1: 写属性台失败测试**

在 `flow-list.spec.ts` 增加：

```ts
const panelHtml = (ctx: ShellCtx): string => {
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return host.innerHTML
}
it('row 显示列数/横向间距/自动跨列，column 隐藏这些字段', () => {
  const { ctx, store } = makeCtx()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30, flowDirection: 'row' })
  expect(panelHtml(ctx)).toContain('每行列数')
  flow.options.flowDirection = 'column'
  expect(panelHtml(ctx)).not.toContain('每行列数')
  expect(panelHtml(ctx)).toContain('纵向间距')
})
it('项宽只更新 flowItemWidth，编辑按钮进入项模板态', () => {
  const { ctx, store } = makeCtx()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  flow.options.flowItemWidth = 40
  const html = panelHtml(ctx)
  expect(html).toContain('项设计宽度')
  expect(html).toContain('编辑项模板')
})
it('选中项模板子元素时显示几何与内容字段', () => {
  const { ctx, store } = makeCtx()
  const flow = store.addElement('flowList', { left: 10, top: 10, width: 100, height: 30 })
  store.enterFlowItemEdit(flow.id)
  const child = store.addFlowItemChild('text', { left: 2, top: 2, width: 40, height: 8 })!
  store.selectFlowItemChild(child.id)
  const html = panelHtml(ctx)
  expect(html).toContain('项内左边距')
  expect(html).toContain('内容表达式')
})
```

- [ ] **Step 2: 运行失败测试**

Run: `cd packages/canvas && npx vitest run src/shell/__tests__/flow-list.spec.ts`
Expected: FAIL，新分组与条件字段不存在。

- [ ] **Step 3: 实现属性台分组**

在现有 `flowList` 分组之后追加：

- 布局：`flowDirection` 选择器；`row` 显示 `flowColumns`、`flowGapX`、`flowAutoSpan`、`flowMaxSpan`；`column` 只显示 `flowGapY`。
- 尺寸：`flowItemWidth`（mm，标签「项设计宽度」）、`flowItemHeight`（mm，缺省回落 `flowRowHeight`）、`flowGapY`。
- 项样式：`flowItemBackgroundColor`、`flowItemBorderWidth`（pt）、`flowItemBorderColor`、`flowItemBorderRadius`（mm）。
- 入口：无 `flowItemTemplate` 显示「创建项模板」，有则显示「编辑项模板」；点击后统一进入 `enterFlowItemEdit`（模板在首次添加子元素时创建）。
- 提示：`flowAutoSpan !== true` 且 `flowItemWidth > colW` 时显示「超出单列宽，将按单列裁切」；`flowItemWidth` 超过 `flowMaxSpan*colW+(flowMaxSpan-1)*gapX` 时显示最大跨列提示。只提示，不改用户值。

`renderFlowItemChildGroup` 在 `flowItemEdit.selectedChildId` 命中时替换普通元素属性区：几何四键用 mm stepper；text 显示 `formatter` 与 `textFit`（仅 `clip/shrink`）；image 显示 `src` 与 `fit`；barcode/qrcode 显示 `formatter` 与码制字段；hline/vline/rect/oval 显示边框/颜色。所有 patch 调用 `updateFlowItemChild`，坐标不写回顶层。

`ExpressionEditorTarget` 的 `flowItemChild` 分支打开现有表达式弹窗，保存时调用 `updateFlowItemChild(childId, { [field]: value })`；不要在弹窗内直接改 `_flowItemInstances` 绑定产物。`_flowItemDiagnostics` 非空时在项模板分组顶部展示（列表源歧义、模板与 `formatter` 并存等），文案走 i18n。

- [ ] **Step 4: 运行测试**

Run: `cd packages/canvas && npx vitest run src/shell/__tests__/flow-list.spec.ts`
Expected: PASS。

Run: `cd packages/canvas && npx vitest run src/shell/__tests__/flow-item-editor.spec.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/canvas/src/shell/property-panel.ts packages/canvas/src/shell/expression-editor.ts packages/canvas/src/core/store.ts packages/canvas/src/shell/__tests__/flow-list.spec.ts packages/canvas/src/shell/__tests__/flow-item-editor.spec.ts
git commit -m "feat(canvas): 补齐循环项模板属性台与子元素编辑"
```

---

### Task 11: 跨端集成测试与分页样例

**Files:**
- Create: `services/render/src/flow-list-item.integration.test.ts`
- Modify: `services/render/package.json`

**Interfaces:**
- Test template：`flowList + flowItemTemplate`，数组 40 条，项内 `text + barcode`；`flowLayoutMode: 'dynamic'`，`flowColumns: 3`，`flowItemHeight: 18`，`flowGapY: 4`。
- Test assertions：真实 Chromium 出 PDF；页数 > 1；每条文本在 PDF 文本层出现一次；每个切片 `endFlowRow > startFlowRow`；切片行高总和不超过页内容区；固定模式样例可被 `overflow:hidden` 裁切。
- Changes: `services/render/package.json` 的 `test:pagination` 增加该文件，确保 root `npm run test:pagination` 覆盖。

- [ ] **Step 1: 写集成测试失败用例**

按 `services/render/src/flow-list-dynamic.integration.test.ts` 的既有模式创建测试：使用 `createDomHostRuntime`、`loadExecutorBundle`、`createPlaywrightDriverFactory`、`BrowserPool`；先用 `bindData` 或 `renderPdf` 跑完整管线。初始模板使用 `flowItemTemplate`，当前实现会失败（无项模板分支）。

- [ ] **Step 2: 运行失败测试**

Run: `cd services/render && npx vitest run src/flow-list-item.integration.test.ts`
Expected: FAIL，PDF 中没有项模板内容或页数不符。

- [ ] **Step 3: 补齐测试与脚本**

测试至少包含：

```ts
it('动态项模板按完整行分页，条码与文本逐项出现', async () => {
  const { pdf } = await coreRenderPdf({ templateJson: template, printData: { items } }, runtime)
  const doc = await getDocument({ data: pdf.slice() }).promise
  expect(doc.numPages).toBeGreaterThan(1)
  const text = await pageText(doc)
  for (const item of items) expect(text).toContain(item.name)
})
it('固定项模板保留容器高度并裁切半行', async () => {
  const html = renderTemplate(bindData(fixedTemplate, data))
  expect(html).toContain('overflow:hidden')
})
```

在 `services/render/package.json` 的 `test:pagination` 文件列表追加 `src/flow-list-item.integration.test.ts`；不要改 root 脚本，因为 root 已委托 workspace。

- [ ] **Step 4: 运行集成测试**

Run: `npm run test:pagination -w @worm-print-platform/render`
Expected: PASS，原 6 个文件 + 新文件全绿。

- [ ] **Step 5: 提交**

```bash
git add services/render/src/flow-list-item.integration.test.ts services/render/package.json
git commit -m "test(render): 覆盖循环项模板跨页与裁切"
```

---

### Task 12: 全量验收与交付证据

**Files:**
- Verify: 全部改动文件
- Evidence: 终端输出、截图、PDF（保存在工作区临时目录，不提交）

**Interfaces:**
- Consumes: Task 1–11 的全部实现与测试。
- Produces: 可复核的验收记录；任何失败必须定位到「core 逻辑 / 分页 / contract / canvas / render / i18n」中的一层。

- [ ] **Step 1: 代码与工作区检查**

Run: `git diff --check`
Expected: 无输出。

Run: `git status --short`
Expected: 只有本计划、设计文档与本需求相关源码/测试；不包含 `.tmp-snap.txt`。

Run: `git diff --stat`
Expected: 改动范围与设计文档「实现落点」一致，没有无关重构。

- [ ] **Step 2: 构建**

Run: `npm run build`
Expected: 所有 workspace 构建成功；若有失败，先修本需求引起的错误，不修无关存量。

- [ ] **Step 3: core 与分页**

Run: `npm test -w @worm-print-platform/core`
Expected: `i18n:check` + 全部 core Vitest 通过。

Run: `npm run test:pagination`
Expected: core 9 个分页文件 + render 7 个集成文件（含新项模板）全绿。

Run: `cd packages/core && npx vitest run src/unit-system.px-rule.test.ts`
Expected: PASS，纸面样式无 px 回归。

- [ ] **Step 4: contract 与 canvas**

Run: `npm test -w @worm-print-platform/contract`
Expected: schema、inspect、option-meta 全绿。

Run: `npm run typecheck -w @worm-print-platform/canvas`
Expected: 无 TypeScript 错误。

Run: `npm test -w @worm-print-platform/canvas`
Expected: `pretest` typecheck + happy-dom 测试全绿。

- [ ] **Step 5: render、client 与 i18n**

Run: `npm test -w @worm-print-platform/render`
Expected: Playwright 集成测试全绿。

Run: `cd services/render && npx tsc --noEmit`
Expected: 无类型错误。

Run: `npm test -w @worm-print-platform/client`
Expected: 通过；若本次未覆盖客户端静默打印链路，在验收记录中明确写「未验证」并说明依据。

Run: `npm run verify:i18n`
Expected: 三语 key 一致、无裸 key。

- [ ] **Step 6: 浏览器手工验收**

先构建 canvas 依赖，并在首次运行时安装 demo 依赖，再启动 Vue3 demo（或仓内等价 `<print-designer>` smoke 页）：

```bash
npm install --prefix demos/apps/vue3
npm run build -w @worm-print-platform/core
npm run build -w @worm-print-platform/plugin-kit
npm run build -w @worm-print-platform/canvas
npm run dev:demos:vue3
```

逐项确认并保存截图：

1. 新建 `flowList`，默认仍是旧文本模式；输入 `formatter` 与测试数据，固定/动态行为与改动前一致。
2. 创建项模板，进入编辑态：只显示一个项框；从素材面板拖入 text / image / barcode / qrcode / hline / vline / rect / oval，均可选中、拖动、撤销重做。
3. 设置项背景、边框、圆角；子元素超出项框时被圆角与 overflow 裁切。
4. `row` 设置 4 列与项宽 > 单列宽，确认自动跨列与整项换行；`column` 确认一项一行、列数字段隐藏。
5. `dynamic` 设置 `flowGapY`，确认分页后每页首行无额外间距、行不拆分、项不拆分；`fixed` 确认固定高裁切允许半行。
6. 预览/打印：文本、条码、二维码、图片、形状均出图；页码表达式在项内逐页正确；空列表 fixed 有空框、dynamic 无空切片。

- [ ] **Step 7: 汇总验收记录**

在最终回复中列出：执行的命令、通过状态、手工验收覆盖项、仍未解决的风险（如某项未验证必须明确写「未验证」）。不要把临时截图/PDF 提交进仓库。

---

## 自检清单

- [ ] **Spec 覆盖**：数据模型 → Task 1；绑定 → Task 2；渲染 → Task 3；分页/测量 → Task 4；文本适配/页码 → Task 5；契约 → Task 6；i18n/MCP → Task 7；设计器 store → Task 8；画布事件 → Task 9；属性台 → Task 10；跨端 → Task 11；全量验收 → Task 12。
- [ ] **旧路径零迁移**：每个 core 任务都包含旧 `flowList` 回归断言；无 `flowItemTemplate` 时不得读 `_flowItemInstances`。
- [ ] **类型一致性**：`FlowItemElement`、`FlowItemInstance`、`FlowItemRow`、`FlowItemRenderConfig` 的字段名在 core/contract/canvas 三处一致；`flowItemBorderWidth` 始终为 pt，其余几何为 mm。
- [ ] **无占位符**：搜索本计划不应出现 `TBD`、`TODO`、`待补`、`类似上面`。
- [ ] **命令可执行**：所有 Run 命令均使用仓内真实 workspace 名称与脚本；新增测试文件路径与现有测试目录一致。
- [ ] **验证完整**：分页、core、contract、canvas、render、i18n、build 与浏览器手工验收均已列入 Task 12。
- [ ] **命名一致**：`FlowItemInstance.children`、`FlowItemRow.items`、`FlowItemPlacement.index` 在 core/contract/canvas 与设计文档中一致。
- [ ] **空数组语义**：进入/退出编辑态不改变模板 JSON；外部 `flowItemTemplate: []` 仍按项模式渲染。
- [ ] **中间态构建**：Task 1~5 不运行 contract / 全仓构建，Task 6 登记 `OPTION_META` 后再构建。
- [ ] **路径真实**：`packages/core/src/i18n/locale-keys.json` 与 `skills/worm-print/references/topics/mcp-template-schema.md` 存在且可 `git add`。
