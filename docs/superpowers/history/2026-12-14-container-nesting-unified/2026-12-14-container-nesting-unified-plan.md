# 容器与嵌套统一能力 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按 `docs/superpowers/history/2026-12-14-container-nesting-unified/2026-12-14-container-nesting-unified-design.md` 落地表格单元格容器、布局容器与循环容器，覆盖 core 模型/绑定/渲染、contract 校验、canvas 编辑与 MCP 边界，并用新采样登记表与历史模板全量回归验收。

**Architecture:** 先在 core 建立唯一的嵌套模型：显式父子放置规则、`ElementPath` 路径原语、共享递归遍历、元素本体渲染入口；再让 contract/MCP 消费同一遍历；canvas 只做通用 `[data-element-path]` 交互与编辑作用域；最后注册 `layoutContainer` / `loopContainer` 并完成三端出纸验收。存量模板零迁移、无 `children` 时输出逐字不变。

**Tech Stack:** TypeScript（strict）、Web Components + Shadow DOM、Zod（contract）、Node 22、Playwright（render / 验收 harness）、Vitest（各包单测）。

**Spec:** `docs/superpowers/history/2026-12-14-container-nesting-unified/2026-12-14-container-nesting-unified-design.md`

## Global Constraints

- 单位铁律：模板与纸面几何用 `mm`，字号/线宽用 `pt`；CSS px 只允许出现在设计器交互层量测与面板 UI，且必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才能写回模型。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主单向依赖；`render` / `client` 只依赖 `core`；`core`（除 `/browser`）与 `plugin-kit` 禁止引入 Vue/React/Lit。
- 插件同权：新元素经 `defineElementPlugin`（core/designer）+ `defineElementUI`（plugin-kit）双层注册；canvas 壳层不得出现 `type === 'layoutContainer'` / `type === 'loopContainer'` 业务分支。
- 单一真源：叶子白名单与三个组合常量只在 core 定义一份；contract、canvas、MCP 与测试必须引用或对拍，不得各抄枚举。
- 固定深度：最长结构为 `layoutContainer > loopContainer > 叶子`、`loopContainer > 叶子`、`表格 > 单元格 children > loopContainer > 叶子`；禁止任意递归。
- 存量零迁移：没有 `children` / `itemTemplate` 的模板不补字段、不重排、不改渲染 HTML。
- 展开型行 v1 禁止 `children`：`TableRow.type === 'grid'` 的单元格与记录网格数据格。
- 结构字段（至少 `tableRows`、`children`、`itemTemplate`）由共享元数据登记；MCP 通用 `updateElement` 不得写入。
- 运行时字段 `_loopItems` 只由绑定阶段生成，读取时忽略，序列化前删除。
- 强制回归：`npm run test:pagination`、`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`、`npm test -w @worm-print-platform/contract`、`npm run test -w @worm-print-platform/render`、client 测试与构建；涉及 PDF/OFD 时 `npm run export:lab`。

## Review Focus

1. 存量模板（无 `children` / `itemTemplate`）经改造后的 HTML 与旧实现逐字一致——任何包装层或标识变化都算回归。
2. `grid` 行与记录网格展开时深拷贝整格，若携带子树会产生重复嵌套 id；所有写入口（拖入、转换、粘贴、插行、网格同步）都必须拦截。
3. 嵌套节点不得进入顶层测量、元素矩形与字号回写：不得输出 `data-element-id` / `data-measure-id` / `data-fit`，`autoHeight` / `shrink` 按 `clip` 处理并给 warning。
4. 循环容器容量边界：半项不输出、`itemGapX=0`、末项后无间距、`wrap=true` 高度边界、容量为 0 时输出空容器并提示；开不开换行都不能改变外框宽高。
5. 路径失效：增删行列、合并拆分、切页、撤销重做、装载模板后，旧 `ElementPath` 不得命中新节点，选择与编辑作用域必须被统一重置。

## File Structure

```text
packages/core/src/designer/plugins/           # 本能力的唯一逻辑真源
  container-rules.ts                         # 叶子白名单、组合上限、放置/深度/结构字段规则
  element-path.ts                            # ElementPath 解析/格式化/路径寻址
  element-walk.ts                            # 唯一的嵌套遍历入口
  builtin-containers.ts                      # 两个容器的注册与卸载
  layout-container.ts                        # layoutContainer 排布与插件定义
  loop-container.ts                          # loopContainer 容量、绑定与插件定义
  runtime-fields.ts                          # _loopItems 等运行时字段清理
packages/core/src/render/
  html-renderer.ts                           # 元素本体渲染（renderNestedElement 注入点）
  html-generator.ts                          # 页面/区域包装、表格与插件派发
  data-binder.ts                             # 单元格子元素绑定、resolveListSource
packages/core/src/designer/utils/
  table-grid.ts                              # 网格行同步时剥离 children
  table-matrix.ts                            # 合并/拆分子元素守卫
  migrate.ts / element-factory.ts            # 导入、单位迁移与屏蔽元素递归
packages/plugin-kit/src/types.ts              # ElementUICanvasContext.renderChild 契约
packages/contract/src/
  schema/element.ts                          # 递归元素 schema
  kinds.ts / option-meta.ts / validate.ts     # 类型元数据、结构字段、语义校验与共享遍历
packages/mcp/src/template-operations.ts       # 嵌套元素寻址与结构字段只读
packages/canvas/src/
  core/store.ts                              # 嵌套选择、编辑作用域、复制粘贴、转循环
  shell/elements.ts / table.ts                # data-element-path 与递归子元素渲染
  shell/property-panel.ts                     # 按作用域解析选中元素
  shell/table.ts / table-props.ts             # 结构操作后重置选择
  print-designer.ts                          # 路径命中、双击、拖放
  plugins/containers/ui.ts                    # 两个容器的属性台/画布 UI
testing/
  plans/table-compat.md                      # 判据真源
  harnesses/table-compat/                    # 新采样登记表 + 历史语料基线 harness
docs/superpowers/history/2026-12-14-container-nesting-unified # 本计划、设计规范与验收证据
```

**边界**：`core` 拥有全部嵌套语义（白名单、深度、容量、路径、遍历）；`contract` / `mcp` / `canvas` 只消费或对拍，不复制规则；`render` / `client` 只通过 `core` 出纸。

## 执行顺序

1. Phase 1：Task 1–3 是基础（规则、路径、遍历），必须先完成；Task 4–8 依赖它们。
2. Phase 2：Task 9–11 依赖 Task 1–3 的 core 导出。
3. Phase 3：Task 12–17 依赖 Task 1–3 与 Task 6/7 的容器注册。
4. Phase 4：Task 18 的基线必须在任何实现改动前固化（`baseline-ref`）；Task 19–21 在实现完成后执行。

## Phase 1：core 模型、路径、遍历、渲染与绑定

### Task 1：容器放置规则与叶子白名单

**Files:**
- Create: `packages/core/src/designer/container-rules.ts`
- Test: `packages/core/src/designer/container-rules.test.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import {
  CONTAINER_LEAF_TYPES,
  TABLE_CELL_CHILD_TYPES,
  LAYOUT_CONTAINER_CHILD_TYPES,
  LOOP_ITEM_CHILD_TYPES,
  canPlaceContainerChild,
  containerDepthExceeded,
} from './container-rules.js'

describe('container rules', () => {
  it('叶子白名单恰好是十类', () => {
    expect([...CONTAINER_LEAF_TYPES].sort()).toEqual(
      ['barcode', 'checkboxLabel', 'hline', 'image', 'longText', 'oval', 'qrcode', 'rect', 'text', 'vline'],
    )
  })
  it('表格单元格只允许 loopContainer 作为容器子树', () => {
    expect(TABLE_CELL_CHILD_TYPES).toContain('loopContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('layoutContainer')
    expect(TABLE_CELL_CHILD_TYPES).not.toContain('table')
  })
  it('布局容器允许循环容器，循环项模板不允许任何容器', () => {
    expect(LAYOUT_CONTAINER_CHILD_TYPES).toContain('loopContainer')
    expect(LOOP_ITEM_CHILD_TYPES).not.toContain('loopContainer')
    expect(LOOP_ITEM_CHILD_TYPES).not.toContain('layoutContainer')
  })
  it('固定深度：布局>循环允许，循环>循环与布局>布局拒绝', () => {
    expect(containerDepthExceeded('loopContainer', ['layoutContainer'])).toBe(false)
    expect(containerDepthExceeded('loopContainer', ['loopContainer'])).toBe(true)
    expect(containerDepthExceeded('layoutContainer', ['layoutContainer'])).toBe(true)
  })
  it('html/table 不能进入任何容器宿主', () => {
    expect(canPlaceContainerChild('cell', 'html', [])).toBe(false)
    expect(canPlaceContainerChild('layout', 'table', [])).toBe(false)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- container-rules`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

```ts
export const CONTAINER_LEAF_TYPES = [
  'text', 'longText', 'image', 'barcode', 'qrcode',
  'checkboxLabel', 'hline', 'vline', 'rect', 'oval',
] as const
export type ContainerLeafType = (typeof CONTAINER_LEAF_TYPES)[number]
export const TABLE_CELL_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer'] as const
export const LAYOUT_CONTAINER_CHILD_TYPES = [...CONTAINER_LEAF_TYPES, 'loopContainer'] as const
export const LOOP_ITEM_CHILD_TYPES = [...CONTAINER_LEAF_TYPES] as const
export type ContainerHost = 'cell' | 'layout' | 'loopItem'

export function getAllowedChildTypes(host: ContainerHost): readonly string[] {
  switch (host) {
    case 'cell': return TABLE_CELL_CHILD_TYPES
    case 'layout': return LAYOUT_CONTAINER_CHILD_TYPES
    case 'loopItem': return LOOP_ITEM_CHILD_TYPES
  }
}
export function canPlaceContainerChild(host: ContainerHost, childType: string, ancestorContainerTypes: readonly string[]): boolean {
  if (!getAllowedChildTypes(host).includes(childType)) return false
  if (childType !== 'layoutContainer' && childType !== 'loopContainer') return true
  return !containerDepthExceeded(childType, ancestorContainerTypes)
}
export function containerDepthExceeded(childType: string, ancestorContainerTypes: readonly string[]): boolean {
  const containerAncestors = ancestorContainerTypes.filter((t) => t === 'layoutContainer' || t === 'loopContainer')
  if (childType === 'loopContainer') {
    return containerAncestors.length >= 2 || containerAncestors.includes('loopContainer')
  }
  if (childType === 'layoutContainer') {
    return containerAncestors.length >= 1
  }
  return false
}
```

- [ ] **Step 4: 导出并全量跑 core**

在 `packages/core/src/index.js` 相邻的 `index.ts` 增加 `export * from './designer/container-rules.js'`。
Run: `npm test -w @worm-print-platform/core`
Expected: 全部通过。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/designer/container-rules.ts packages/core/src/designer/container-rules.test.ts packages/core/src/index.ts
git commit -m "feat(core): 容器放置规则与叶子白名单单一真源"
```

### Task 2：ElementPath 类型、路径键与解析

**Files:**
- Create: `packages/core/src/designer/element-path.ts`
- Test: `packages/core/src/designer/element-path.test.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import {
  elementPathKey, parseElementPathKey, isElementPathPrefix, resolveElementPath, resolveElementPathAddress,
} from './element-path.js'

const item = { id: 'i1', type: 'text', options: {} }
const loop = { id: 'n1', type: 'loopContainer', options: { itemTemplate: [item] } }
const fixture = {
  elements: [
    { id: 't1', type: 'table', options: { tableRows: [
      { id: 'r0', type: 'data', height: 10, cells: [
        { id: 'c00', formatter: 'x' },
        { id: 'c01', formatter: 'y', children: [loop] },
      ] },
    ] } },
    { id: 'l1', type: 'layoutContainer', options: { children: [{ id: 'n2', type: 'text', options: {} }] } },
  ],
}

describe('element path', () => {
  it('路径键可往返（id 取自同一父数组）', () => {
    const path = { rootId: 't1', steps: [
      { relation: 'cell', row: 0, column: 1 },
      { relation: 'children', id: 'n1' },
      { relation: 'itemTemplate', id: 'i1' },
    ] } as const
    expect(parseElementPathKey(elementPathKey(path))).toEqual(path)
  })
  it('解析表格单元格子树与循环项模板', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }] })?.id).toBe('n1')
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'n1' }, { relation: 'itemTemplate', id: 'i1' }] })?.id).toBe('i1')
  })
  it('不存在的行列或 id 返回 undefined', () => {
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 9, column: 9 }] })).toBeUndefined()
    expect(resolveElementPath(fixture, { rootId: 't1', steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'missing' }] })).toBeUndefined()
  })
  it('地址返回父数组与索引', () => {
    const children = resolveElementPathAddress(fixture, { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] })
    expect(children?.index).toBe(0)
    expect(children?.siblings[0]?.id).toBe('n2')
  })
  it('前缀判定按段边界', () => {
    const a = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }] } as const
    const b = { rootId: 'l1', steps: [{ relation: 'children', id: 'n2' }, { relation: 'itemTemplate', id: 'x' }] } as const
    expect(isElementPathPrefix(a, b)).toBe(true)
    expect(isElementPathPrefix(b, a)).toBe(false)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- element-path`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

```ts
export type ElementPathStep =
  | { relation: 'cell'; row: number; column: number }
  | { relation: 'children'; id: string }
  | { relation: 'itemTemplate'; id: string }
export interface ElementPath { rootId: string; steps: ElementPathStep[] }

export interface NestedElementLike {
  id: string
  type?: string
  printElementType?: { type?: string }
  options: object
}
export interface TemplateLike<E extends NestedElementLike = NestedElementLike> {
  elements: E[]
  header?: { elements: E[] }
  footer?: { elements: E[] }
}
export interface MultiPageTemplateLike<E extends NestedElementLike = NestedElementLike> { pages: TemplateLike<E>[] }
export type TemplateInput<E extends NestedElementLike = NestedElementLike> = TemplateLike<E> | MultiPageTemplateLike<E>

type PathNode<E extends NestedElementLike> = { kind: 'element'; element: E } | { kind: 'cell'; cell: { children?: E[] } }
export interface ElementPathAddress<E extends NestedElementLike = NestedElementLike> { siblings: E[]; index: number }

function stepKey(step: ElementPathStep): string {
  if (step.relation === 'cell') return `cell:${step.row}:${step.column}`
  return `${step.relation}:${encodeURIComponent(step.id)}`
}
export function elementPathKey(path: ElementPath): string {
  return [encodeURIComponent(path.rootId), ...path.steps.map(stepKey)].join('/')
}
export function parseElementPathKey(key: string): ElementPath | undefined {
  const [root, ...parts] = key.split('/')
  if (!root) return undefined
  const steps: ElementPathStep[] = []
  for (const part of parts) {
    const [name, a, b] = part.split(':')
    if (name === 'cell') {
      if (!a || !b) return undefined
      steps.push({ relation: 'cell', row: Number(a), column: Number(b) })
    } else if (name === 'children' || name === 'itemTemplate') {
      if (!a) return undefined
      steps.push({ relation: name, id: decodeURIComponent(a) })
    } else return undefined
  }
  return { rootId: decodeURIComponent(root), steps }
}
export function sameElementPath(a: ElementPath, b: ElementPath): boolean {
  return elementPathKey(a) === elementPathKey(b)
}
export function isElementPathPrefix(prefix: ElementPath, path: ElementPath): boolean {
  const p = elementPathKey(prefix)
  const k = elementPathKey(path)
  return k === p || k.startsWith(`${p}/`)
}
export function getTemplatePages<E extends NestedElementLike>(input: TemplateInput<E>): TemplateLike<E>[] {
  return 'pages' in input ? input.pages : [input]
}
function findRoot<E extends NestedElementLike>(template: TemplateInput<E>, id: string): E | undefined {
  for (const page of getTemplatePages(template)) {
    for (const list of [page.elements, page.header?.elements ?? [], page.footer?.elements ?? []]) {
      const hit = list.find((el) => el.id === id)
      if (hit) return hit
    }
  }
  return undefined
}
function elementType(el: NestedElementLike): string | undefined {
  return el.type ?? el.printElementType?.type
}
function descend<E extends NestedElementLike>(node: PathNode<E>, step: ElementPathStep): PathNode<E> | undefined {
  if (step.relation === 'cell') {
    if (node.kind !== 'element' || elementType(node.element) !== 'table') return undefined
    const rows = (node.element.options as any).tableRows
    const cell = Array.isArray(rows) ? rows[step.row]?.cells?.[step.column] : undefined
    return cell ? { kind: 'cell', cell } : undefined
  }
  if (step.relation === 'children') {
    const list = node.kind === 'cell' ? node.cell.children : (node.element.options as any).children
    const child = Array.isArray(list) ? list.find((el: E) => el.id === step.id) : undefined
    return child ? { kind: 'element', element: child } : undefined
  }
  if (node.kind !== 'element') return undefined
  const list = (node.element.options as any).itemTemplate
  const child = Array.isArray(list) ? list.find((el: E) => el.id === step.id) : undefined
  return child ? { kind: 'element', element: child } : undefined
}
export function resolveElementPath<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): E | undefined {
  const root = findRoot(template, path.rootId)
  if (!root) return undefined
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps) {
    const next = descend(node, step)
    if (!next) return undefined
    node = next
  }
  return node.kind === 'element' ? node.element : undefined
}
export function resolveElementPathAddress<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): ElementPathAddress<E> | undefined {
  const last = path.steps[path.steps.length - 1]
  if (!last || last.relation === 'cell') return undefined
  const root = findRoot(template, path.rootId)
  if (!root) return undefined
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps.slice(0, -1)) {
    const next = descend(node, step)
    if (!next) return undefined
    node = next
  }
  const siblings = last.relation === 'children'
    ? node.kind === 'cell' ? node.cell.children : (node.element.options as any).children
    : node.kind === 'element' ? (node.element.options as any).itemTemplate : undefined
  if (!Array.isArray(siblings)) return undefined
  const index = siblings.findIndex((el: E) => el.id === last.id)
  return index < 0 ? undefined : { siblings, index }
}
```

- [ ] **Step 4: 导出并全量跑 core**

Run: `npm test -w @worm-print-platform/core`
Expected: 全部通过。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/designer/element-path.ts packages/core/src/designer/element-path.test.ts packages/core/src/index.ts
git commit -m "feat(core): ElementPath 路径原语与解析地址"
```

### Task 3：共享递归遍历与结构字段

**Files:**
- Modify: `packages/core/src/designer/element-path.ts`
- Test: `packages/core/src/designer/element-path.test.ts`

- [ ] **Step 1: 追加失败测试**

```ts
it('递归遍历覆盖三区、单元格子树与项模板', () => {
  const visited = collectNestedElements(fixture).map((entry) => entry.element.id)
  expect(visited).toEqual(['t1', 'n1', 'i1', 'l1', 'n2'])
})
it('结构字段登记与判断', () => {
  expect([...STRUCTURE_OPTION_FIELDS]).toEqual(['tableRows', 'children', 'itemTemplate'])
  expect(isStructureOptionField('children')).toBe(true)
  expect(isStructureOptionField('left')).toBe(false)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- element-path`
Expected: FAIL，`collectNestedElements` 未导出。

- [ ] **Step 3: 实现**

```ts
export const STRUCTURE_OPTION_FIELDS = ['tableRows', 'children', 'itemTemplate'] as const
export type StructureOptionField = (typeof STRUCTURE_OPTION_FIELDS)[number]
export function isStructureOptionField(key: string): key is StructureOptionField {
  return (STRUCTURE_OPTION_FIELDS as readonly string[]).includes(key)
}

export function forEachNestedElement<E extends NestedElementLike>(
  template: TemplateInput<E>,
  visit: (element: E, path: ElementPath) => void,
): void {
  const walk = (el: E, path: ElementPath): void => {
    visit(el, path)
    if (elementType(el) === 'table') {
      const rows = (el.options as any).tableRows
      if (Array.isArray(rows)) {
        rows.forEach((row: any, rowIndex: number) => {
          if (!Array.isArray(row?.cells)) return
          row.cells.forEach((cell: any, columnIndex: number) => {
            if (!Array.isArray(cell?.children)) return
            for (const child of cell.children as E[]) {
              walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'cell', row: rowIndex, column: columnIndex }, { relation: 'children', id: child.id }] })
            }
          })
        })
      }
    }
    const children = (el.options as any).children
    if (Array.isArray(children)) {
      for (const child of children as E[]) {
        walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'children', id: child.id }] })
      }
    }
    const itemTemplate = (el.options as any).itemTemplate
    if (Array.isArray(itemTemplate)) {
      for (const child of itemTemplate as E[]) {
        walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'itemTemplate', id: child.id }] })
      }
    }
  }
  for (const page of getTemplatePages(template)) {
    for (const el of page.elements) walk(el, { rootId: el.id, steps: [] })
    for (const el of page.header?.elements ?? []) walk(el, { rootId: el.id, steps: [] })
    for (const el of page.footer?.elements ?? []) walk(el, { rootId: el.id, steps: [] })
  }
}

export function collectNestedElements<E extends NestedElementLike>(template: TemplateInput<E>): Array<{ element: E; path: ElementPath }> {
  const out: Array<{ element: E; path: ElementPath }> = []
  forEachNestedElement(template, (element, path) => out.push({ element, path }))
  return out
}

export function getAncestorContainerTypes<E extends NestedElementLike>(template: TemplateInput<E>, path: ElementPath): string[] {
  const root = findRoot(template, path.rootId)
  if (!root) return []
  const types: string[] = [elementType(root) ?? ''].filter(Boolean)
  let node: PathNode<E> = { kind: 'element', element: root }
  for (const step of path.steps) {
    const next = descend(node, step)
    if (!next) return types
    node = next
    if (next.kind === 'element') types.push(elementType(next.element) ?? '')
  }
  return types.filter(Boolean)
}
```

- [ ] **Step 4: 全量验证**

Run: `npm test -w @worm-print-platform/core`
Expected: 全部通过。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/designer/element-path.ts packages/core/src/designer/element-path.test.ts
git commit -m "feat(core): 共享递归遍历与结构字段登记"
```

### Task 4：元素本体渲染入口抽取（输出逐字不变）

**Files:**
- Create: `packages/core/src/render/html-generator.golden.test.ts`
- Create: `packages/core/src/render/__snapshots__/html-generator.golden.html`
- Modify: `packages/core/src/render/html-generator.ts:562-814`

- [ ] **Step 1: 先写特征化金样测试（重构前生成基线）**

```ts
import { describe, expect, it } from 'vitest'
import { generateHtml } from './html-generator.js'

const fixture = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] },
  footer: { height: 0, elements: [] },
  elements: [
    { id: 'txt-1', type: 'text', options: { left: 10, top: 10, width: 60, height: 8, formatter: '普通文本', fontSize: 12, textFit: 'shrink' } },
    { id: 'long-1', type: 'longText', options: { left: 10, top: 20, width: 60, height: 12, formatter: '长文本', autoHeight: true } },
    { id: 'chk-1', type: 'checkboxLabel', options: { left: 10, top: 40, width: 40, height: 6, formatter: '勾选项', checked: true } },
    { id: 'line-1', type: 'hline', options: { left: 10, top: 50, width: 60, borderWidth: 0.75 } },
    { id: 'flow-1', type: 'flowList', options: { left: 10, top: 55, width: 60, height: 20, flowColumns: 2, testData: 'a\nb' } },
    { id: 'tbl-1', type: 'table', options: {
      left: 10, top: 80, width: 100, tableColWidths: [40, 60],
      tableRows: [
        { id: 'r0', type: 'header', height: 8, cells: [{ id: 'h0', formatter: '表头 A' }, { id: 'h1', formatter: '表头 B' }] },
        { id: 'r1', type: 'data', height: 10, cells: [{ id: 'd0', formatter: '值' }, { id: 'd1', formatter: '合并', rowspan: 1, colspan: 1, merged: false }] },
      ],
    } },
  ],
}

describe('元素本体渲染金样', () => {
  it('测量趟输出与旧实现逐字一致', async () => {
    const html = generateHtml(fixture as any, [], undefined, { isMeasurementPass: true })
      .replace(/<style>[\s\S]*?<\/style>/g, '')
    await expect(html).toMatchFileSnapshot('./__snapshots__/html-generator.golden.html')
  })
})
```

**重构前**先运行 `npm test -w @worm-print-platform/core -- html-generator.golden -u` 生成快照并提交；之后任何差异都必须由本次改动显式解释。

- [ ] **Step 2: 抽取 `renderElementBody`**

```ts
interface ElementBodyInput {
  isMeasure: boolean
  containerStyle?: string
  overrideTop?: number
  ctx?: RenderCtx
  /** 嵌套模式：不输出 data-fit，shrink/autoHeight 降级为 clip */
  suppressIdentifiers?: boolean
}
interface ElementBodyResult { style: string; body: string }

function renderElementBody(el: TemplateElement, input: ElementBodyInput): ElementBodyResult
```

规则：
- `style` 的前缀与现有 `renderElement` 完全同序：`elementPositionStyle` → 元素边框整圈 → 逐边 → 内容内边距 → 旋转（仅 `!isMeasure && containerStyle === undefined`）。
- 每个 `switch` 分支把原本拼在 `style` 上的类型专属后缀按原顺序追加，`body` 是原本外层 `<div class="print-element">` 内的全部内容（保留原有换行与缩进）。
- `suppressIdentifiers` 为真时：`fit` 若为 `'shrink'` 或 `'autoHeight'` 按 `'clip'` 结算，`fitAttr` 置 `''`。
- `table` 分支不进入 body：`renderElement` 在调用 body 前特判并 `return renderTableElement(...)`；body 对 table 返回 `{ style, body: '' }`。
- `renderElement` 重构后：

```ts
const type = el.type || el.printElementType?.type || 'text'
const measureAttr = isMeasure ? ` data-measure-id="${el.id}"` : ` data-element-id="${el.id}"`
if (type === 'table') return renderTableElement(el, isMeasure, isMeasure ? measureAttr : '', ctx, overrideTop)
const { style, body } = renderElementBody(el, { isMeasure, containerStyle, overrideTop, ctx })
return `<div class="print-element" style="${style}"${measureAttr}>${body}</div>`
```

- [ ] **Step 3: 运行验证**

Run: `npm test -w @worm-print-platform/core -- html-generator`
Run: `npm test -w @worm-print-platform/core`
Run: `npm run test:pagination`
Expected: 金样与既有测试全部通过，无快照更新。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/render/html-generator.ts packages/core/src/render/html-generator.golden.test.ts packages/core/src/render/__snapshots__/html-generator.golden.html
git commit -m "refactor(core): 抽取元素本体渲染入口，输出逐字不变"
```

### Task 5：嵌套渲染包装与表格单元格子元素

**Files:**
- Create: `packages/core/src/render/nested-render.ts`（薄再导出）
- Test: `packages/core/src/render/nested-cell.test.ts`
- Modify: `packages/core/src/render/html-generator.ts`、`packages/core/src/render/data-binder.ts`、`packages/core/src/render/types.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'

const template = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [{
    id: 'tbl-1', type: 'table', options: {
      left: 10, top: 10, width: 120, tableColWidths: [60, 60], dataSource: 'list',
      tableRows: [
        { id: 'r0', type: 'header', height: 8, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '子元素' }] },
        { id: 'r1', type: 'data', height: 20, cells: [
          { id: 'd0', formatter: '{name}' },
          { id: 'd1', formatter: '', children: [{ id: 'n1', type: 'text', options: { left: 1, top: 1, width: 30, height: 6, formatter: '子-{name}' } }] },
        ] },
      ],
    },
  }],
}
const bound = bindData(template as any, { list: [{ name: '甲' }, { name: '乙' }] } as any)
const html = generateHtml(bound, [], undefined, { isMeasurementPass: true })

describe('表格单元格子元素', () => {
  it('每个数据行按各自上下文渲染子树', () => {
    expect(html).toContain('子-甲')
    expect(html).toContain('子-乙')
    expect(html.match(/data-el-id|data-element-id/g)?.length).toBe(1)
  })
  it('嵌套节点不输出 data-measure-id / data-fit', () => {
    const nested = html.slice(html.indexOf('print-nested-element'))
    expect(nested).not.toContain('data-measure-id')
    expect(nested).not.toContain('data-fit')
  })
  it('grid 行单元格不渲染子树', () => {
    const gridBound = bindData({ ...template, elements: [{ ...template.elements[0], options: { ...template.elements[0].options, tableRows: [
      { id: 'g0', type: 'grid', height: 10, cells: [{ id: 'g0c0', formatter: '', children: [{ id: 'gn', type: 'text', options: { formatter: '不应出现' } }] }] },
    ] } }] } as any, {} as any)
    expect(generateHtml(gridBound, [], undefined, { isMeasurementPass: true })).not.toContain('不应出现')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- nested-cell`
Expected: FAIL，`print-nested-element` 不存在且子元素未渲染。

- [ ] **Step 3: 实现嵌套包装器（html-generator.ts）**

```ts
export function renderNestedElement(el: TemplateElement, options: { isMeasure?: boolean; ctx?: RenderCtx } = {}): string {
  const type = el.type || el.printElementType?.type || 'text'
  if (type === 'table') return ''
  const { style, body } = renderElementBody(el, {
    isMeasure: options.isMeasure ?? false,
    ctx: options.ctx,
    suppressIdentifiers: true,
  })
  return `<div class="print-element print-nested-element" style="${style}">${body}</div>`
}
export function renderNestedChildren(children: TemplateElement[] | undefined, options: { isMeasure?: boolean; ctx?: RenderCtx } = {}): string {
  return (children ?? []).map((child) => renderNestedElement(child, options)).join('')
}
```

`nested-render.ts` 只做 `export { renderNestedElement, renderNestedChildren } from './html-generator.js'`，避免渲染层循环依赖。

- [ ] **Step 4: 绑定与渲染单元格子树**

`packages/core/src/render/types.ts` 的 `RenderCell` 增加 `children?: TemplateElement[]`。

`data-binder.ts`：

```ts
export function bindNestedChildren(children: TemplateElement[] | undefined, data: Record<string, any>, baseUrl?: string): TemplateElement[] | undefined {
  if (!Array.isArray(children)) return undefined
  return structuredClone(children).map((child) => bindElement(child, data, baseUrl))
}
```

- `bindElement` 调用表格分支改为 `bindTableData(el, data, baseUrl)`。
- `bindTableData` 的每个 data 行：先 `const cells = row.cells.map((cell) => ({ ...cell, children: cell.children ? structuredClone(cell.children) : undefined }))`，再对每格 `cell.children = bindNestedChildren(cell.children, itemCtx, baseUrl)`，最后交给 `makeRenderRow`。
- 静态行（header/footer/summary 等）同样用 `data` 绑定子树。
- `grid` 行与记录网格数据格：绑定前 `delete cell.children`（v1 禁止）。
- `makeRenderRow` 的白名单复制增加 `children: Array.isArray(cell.children) ? cell.children : undefined`。

`html-generator.ts` 的 `renderMatrixRows` 中 `<td>` 出口：

```ts
const nested = cell.children?.length ? renderNestedChildren(cell.children, { ctx }) : ''
if (!nested) return `<td${span} style="${matrixCellStyle(cell, opts, ctx?.fonts)}">${inner}</td>`
return `<td${span} style="${matrixCellStyle(cell, opts, ctx?.fonts)}position:relative;"><div style="position:relative;width:100%;height:100%;">${inner}${nested}</div></td>`
```

无 `children` 的单元格保持原字符串逐字不变；有 `children` 时内层相对定位盒的左上角即扣除 td 边框与内边距后的内容区原点。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/core -- nested-cell`
Run: `npm test -w @worm-print-platform/core -- html-generator`
Run: `npm run test:pagination`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/render/nested-render.ts packages/core/src/render/nested-cell.test.ts packages/core/src/render/html-generator.ts packages/core/src/render/data-binder.ts packages/core/src/render/types.ts
git commit -m "feat(core): 表格单元格子元素绑定与嵌套渲染"
```

### Task 6：`layoutContainer` 插件 kind 与流式排布

**Files:**
- Create: `packages/core/src/designer/plugins/layout-container.ts`
- Test: `packages/core/src/designer/plugins/layout-container.test.ts`
- Modify: `packages/core/src/render/html-generator.ts`（插件派发注入 `renderNested`）、`packages/core/src/index.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it, afterEach } from 'vitest'
import { ensureBuiltinContainerPlugins, resetBuiltinContainerPlugins } from './builtin-containers.js'
import { layoutContainerChildren } from './layout-container.js'
import { getElementCapabilities } from '../element-capabilities.js'

afterEach(() => resetBuiltinContainerPlugins())

describe('layoutContainer', () => {
  it('注册能力位与默认选项', () => {
    ensureBuiltinContainerPlugins()
    expect(getElementCapabilities('layoutContainer').title).toBeTruthy()
  })
  it('行方向换行：间距只出现在项之间', () => {
    const placed = layoutContainerChildren(
      [{ width: 20, height: 5 }, { width: 20, height: 5 }, { width: 30, height: 5 }],
      { innerWidth: 56, innerHeight: 26, gap: 2, direction: 'row', wrap: true },
    )
    expect(placed.map((p) => [p.left, p.top])).toEqual([[0, 0], [22, 0], [0, 7]])
  })
  it('列方向与不换行', () => {
    const placed = layoutContainerChildren(
      [{ width: 10, height: 3 }, { width: 10, height: 3 }],
      { innerWidth: 50, innerHeight: 50, gap: 1, direction: 'column', wrap: false },
    )
    expect(placed.map((p) => [p.left, p.top])).toEqual([[0, 0], [0, 4]])
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- layout-container`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现纯排布函数**

```ts
export interface LayoutChildSize { width?: number; height?: number }
export interface LayoutFlowConfig {
  innerWidth: number
  innerHeight: number
  gap: number
  direction: 'row' | 'column'
  wrap: boolean
}
export interface LayoutPlacement { left: number; top: number; width: number; height: number }

export function layoutContainerChildren(children: LayoutChildSize[], cfg: LayoutFlowConfig): LayoutPlacement[] {
  const out: LayoutPlacement[] = []
  const mainLimit = cfg.direction === 'row' ? cfg.innerWidth : cfg.innerHeight
  let main = 0
  let cross = 0
  let lineCross = 0
  for (const child of children) {
    const width = child.width ?? Math.max(0, mainLimit)
    const height = child.height ?? 5
    const mainSize = cfg.direction === 'row' ? width : height
    const crossSize = cfg.direction === 'row' ? height : width
    if (cfg.wrap && main > 0 && main + mainSize > mainLimit) {
      main = 0
      cross += lineCross + cfg.gap
      lineCross = 0
    }
    const left = cfg.direction === 'row' ? main : cross
    const top = cfg.direction === 'row' ? cross : main
    out.push({ left, top, width, height })
    main += mainSize + cfg.gap
    lineCross = Math.max(lineCross, crossSize)
  }
  return out
}
```

- [ ] **Step 4: 注册 kind 与渲染**

```ts
export const LAYOUT_CONTAINER_PLUGIN = defineElementPlugin({
  id: 'core.layout-container',
  version: '1.0.0',
  kinds: [{
    type: 'layoutContainer',
    label: '布局容器',
    capabilities: {
      zoneAllowed: true,
      acceptsElementBorder: true,
      defaultOptions: () => ({
        left: 7, top: 17.6, width: 60, height: 30,
        direction: 'row', wrap: true, gap: 2, padding: 2,
        overflow: 'hidden', children: [],
      }),
    },
    optionMeta: {
      children: { kind: 'object' },
      direction: { kind: 'enum', enum: ['row', 'column'] },
      wrap: { kind: 'bool' },
      gap: { kind: 'mm' },
      padding: { kind: 'mm' },
      overflow: { kind: 'enum', enum: ['visible', 'hidden'] },
    },
    render: { html: (spec) => {
      const padding = typeof spec.padding === 'number' ? spec.padding : 2
      const gap = typeof spec.gap === 'number' ? spec.gap : 2
      const innerWidth = Math.max(0, Number(spec.widthMm) - padding * 2)
      const innerHeight = Math.max(0, Number(spec.heightMm) - padding * 2)
      const children = Array.isArray(spec.children) ? spec.children : []
      const placed = layoutContainerChildren(children, { innerWidth, innerHeight, gap, direction: spec.direction === 'column' ? 'column' : 'row', wrap: spec.wrap !== false })
      const layer = placed.map((p, i) => {
        const child = children[i] as any
        return spec.renderNested?.({ ...child, options: { ...child.options, left: p.left, top: p.top } })
      }).join('')
      return `<div class="print-layout-layer" style="position:absolute;left:${padding}mm;top:${padding}mm;width:${innerWidth}mm;height:${innerHeight}mm;overflow:${spec.overflow === 'visible' ? 'visible' : 'hidden'};">${layer}</div>`
    } },
  }],
})
```

`builtin-containers.ts`：

```ts
let disposers: Array<() => void> = []
export function ensureBuiltinContainerPlugins(): void {
  if (disposers.length) return
  disposers = [registerElementPlugin(LAYOUT_CONTAINER_PLUGIN)]
}
export function resetBuiltinContainerPlugins(): void {
  for (const dispose of disposers) dispose()
  disposers = []
}
```

宿主接线：`generateHtml` 开头调用 `ensureBuiltinContainerPlugins()`；canvas `packages/canvas/src/core/plugin.ts` 的初始化路径同样调用（保证素材台在首次渲染前可见）。

- [ ] **Step 5: 插件派发注入嵌套渲染能力**

`html-generator.ts` 的 default 分支构造 spec 时，在 `...opts` 之后追加：

```ts
renderNested: (child: TemplateElement) => renderNestedElement(child, { ctx }),
```

不得写入模板 options，也不得进入 `assetSpecKey`。

- [ ] **Step 6: 验证**

Run: `npm test -w @worm-print-platform/core -- layout-container`
Run: `npm test -w @worm-print-platform/core`
Run: `npm run test:pagination`
Expected: 全部通过。

- [ ] **Step 7: 提交**

```bash
git add packages/core/src/designer/plugins packages/core/src/render/html-generator.ts packages/core/src/index.ts
git commit -m "feat(core): layoutContainer 插件与流式排布"
```

### Task 7：`loopContainer` 绑定、容量与出纸

**Files:**
- Create: `packages/core/src/designer/plugins/loop-container.ts`
- Test: `packages/core/src/designer/plugins/loop-container.test.ts`
- Modify: `packages/core/src/render/data-binder.ts`（导出 `resolveListSource`）、`packages/core/src/designer/plugins/builtin-containers.ts`、`packages/core/src/index.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { computeLoopCapacity, layoutLoopItems } from './loop-container.js'

describe('loopContainer 容量', () => {
  it('换行：列数取整，半项不占位', () => {
    expect(computeLoopCapacity({ innerWidth: 55, innerHeight: 25, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: true }))
      .toEqual({ columns: 2, rows: 2, capacity: 4 })
  })
  it('不换行只有一列', () => {
    expect(computeLoopCapacity({ innerWidth: 100, innerHeight: 35, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2, wrap: false }))
      .toEqual({ columns: 1, rows: 3, capacity: 3 })
  })
  it('间隙为 0 与高度边界', () => {
    expect(computeLoopCapacity({ innerWidth: 60, innerHeight: 20, itemWidth: 20, itemHeight: 10, gapX: 0, gapY: 0, wrap: true }))
      .toEqual({ columns: 3, rows: 2, capacity: 6 })
  })
  it('位置无末项间距', () => {
    expect(layoutLoopItems(3, { columns: 2, itemWidth: 20, itemHeight: 10, gapX: 2, gapY: 2 }))
      .toEqual([{ left: 0, top: 0 }, { left: 22, top: 0 }, { left: 0, top: 12 }])
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- loop-container`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现容量与位置**

```ts
export interface LoopCapacityInput {
  innerWidth: number; innerHeight: number
  itemWidth: number; itemHeight: number
  gapX: number; gapY: number; wrap: boolean
}
export function computeLoopCapacity(cfg: LoopCapacityInput): { columns: number; rows: number; capacity: number } {
  const fit = (limit: number, size: number, gap: number) => size <= 0 ? 0 : Math.max(0, Math.floor((limit + gap) / (size + gap)))
  const columns = cfg.wrap ? Math.max(1, fit(cfg.innerWidth, cfg.itemWidth, cfg.gapX)) : 1
  const rows = fit(cfg.innerHeight, cfg.itemHeight, cfg.gapY)
  return { columns, rows, capacity: columns * rows }
}
export function layoutLoopItems(count: number, cfg: { columns: number; itemWidth: number; itemHeight: number; gapX: number; gapY: number }): Array<{ left: number; top: number }> {
  return Array.from({ length: count }, (_, i) => ({
    left: (i % cfg.columns) * (cfg.itemWidth + cfg.gapX),
    top: Math.floor(i / cfg.columns) * (cfg.itemHeight + cfg.gapY),
  }))
}
```

注意：`fit` 用 `(limit + gap) / (size + gap)` 保证末项后不需要间距；`itemHeight` 为 0 时容量为 0。

- [ ] **Step 4: 绑定项数据**

`data-binder.ts` 把私有 `resolveListSource` 改为 `export function resolveListSource(...)`（签名不变）。

`loop-container.ts`：

```ts
import { bindNestedChildren, resolveListSource } from '../../render/data-binder.js'

binding: { bind(options, data) {
  const source = { ...options, dataSource: options.dataSource }
  const { list, key } = resolveListSource(source, data)
  const wrap = options.wrap === true
  const itemWidth = num(options.itemWidth, 20)
  const itemHeight = num(options.itemHeight, 10)
  const gapX = num(options.itemGapX, 2)
  const gapY = num(options.itemGapY, 2)
  const padding = num(options.padding, 0)
  const capacityInfo = computeLoopCapacity({
    innerWidth: Math.max(0, num(options.width, 60) - padding * 2),
    innerHeight: Math.max(0, num(options.height, 30) - padding * 2),
    itemWidth, itemHeight, gapX, gapY, wrap,
  })
  const limit = options.autoHeight === true ? list.length : capacityInfo.capacity
  const items = list.slice(0, limit).map((item, index) => {
    const itemCtx = key ? { ...data, ...item, [key]: item } : { ...data, ...item }
    return { index, elements: bindNestedChildren(options.itemTemplate, itemCtx) ?? [] }
  })
  const rows = wrap ? Math.ceil(items.length / Math.max(1, capacityInfo.columns)) : items.length
  const contentHeight = rows === 0 ? 0 : rows * itemHeight + (rows - 1) * gapY + padding * 2
  const diagnostics = list.length > 0 && capacityInfo.capacity === 0 ? ['loop.capacityZero'] : []
  return {
    _loopItems: items,
    _loopDiagnostics: diagnostics,
    ...(options.autoHeight === true ? { height: contentHeight } : {}),
  }
} }
```

读到 `options.itemTemplate` 不是数组时按空项模板处理并在 `_loopDiagnostics` 追加 `'loop.missingItemTemplate'`。

- [ ] **Step 5: 渲染项盒**

```ts
render: { html: (spec) => {
  const items = Array.isArray(spec._loopItems) ? spec._loopItems : []
  const wrap = spec.wrap === true
  const itemWidth = num(spec.itemWidth, 20)
  const itemHeight = num(spec.itemHeight, 10)
  const gapX = num(spec.itemGapX, 2)
  const gapY = num(spec.itemGapY, 2)
  const padding = num(spec.padding, 0)
  const columns = wrap ? Math.max(1, computeLoopCapacity({ innerWidth: Math.max(0, Number(spec.widthMm) - padding * 2), innerHeight: Math.max(0, Number(spec.heightMm) - padding * 2), itemWidth, itemHeight, gapX, gapY, wrap }).columns) : 1
  const positions = layoutLoopItems(items.length, { columns, itemWidth, itemHeight, gapX, gapY })
  const boxes = items.map((item: any, i: number) => {
    const pos = positions[i]
    const inner = (item.elements ?? []).map((el: any) => spec.renderNested?.(el)).join('')
    return `<div class="print-loop-item" data-loop-index="${item.index ?? i}" style="position:absolute;left:${padding + pos.left}mm;top:${padding + pos.top}mm;width:${itemWidth}mm;height:${itemHeight}mm;overflow:hidden;">${inner}</div>`
  }).join('')
  return `<div class="print-loop-layer" style="position:absolute;inset:0;overflow:hidden;">${boxes}</div>`
} }
```

- [ ] **Step 6: 验证**

Run: `npm test -w @worm-print-platform/core -- loop-container`
Run: `npm test -w @worm-print-platform/core`
Run: `npm run test:pagination`
Expected: 全部通过；空数据时输出空容器，容量为 0 时 `_loopDiagnostics` 有提示。

- [ ] **Step 7: 提交**

```bash
git add packages/core/src/designer/plugins packages/core/src/render/data-binder.ts packages/core/src/index.ts
git commit -m "feat(core): loopContainer 绑定、容量与出纸"
```

### Task 8：运行时字段清理

**Files:**
- Create: `packages/core/src/designer/plugins/runtime-fields.ts`
- Test: `packages/core/src/designer/plugins/runtime-fields.test.ts`
- Modify: `packages/canvas/src/core/store.ts`（序列化出口）

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { stripRuntimeOptionFields } from './runtime-fields.js'

it('递归删除 _loopItems 与诊断字段，不动模板字段', () => {
  const input = {
    elements: [{ id: 'l1', type: 'loopContainer', options: {
      _loopItems: [{ index: 0 }], _loopDiagnostics: ['x'], itemTemplate: [
        { id: 'c1', type: 'text', options: { _loopItems: [{ index: 0 }], formatter: '保留' } },
      ],
      dataSource: 'list',
    } }],
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  }
  const out = stripRuntimeOptionFields(input as any) as any
  expect(out.elements[0].options._loopItems).toBeUndefined()
  expect(out.elements[0].options._loopDiagnostics).toBeUndefined()
  expect(out.elements[0].options.dataSource).toBe('list')
  expect(out.elements[0].options.itemTemplate[0].options.formatter).toBe('保留')
  expect(out.elements[0].options.itemTemplate[0].options._loopItems).toBeUndefined()
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- runtime-fields`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

```ts
export const RUNTIME_OPTION_FIELDS = ['_loopItems', '_loopDiagnostics'] as const
export function stripRuntimeOptionFields<T>(template: T): T {
  const out = structuredClone(template) as any
  forEachNestedElement(out, (el) => {
    for (const key of RUNTIME_OPTION_FIELDS) delete (el.options as any)[key]
  })
  return out
}
```

- [ ] **Step 4: 接到序列化出口**

`packages/canvas/src/core/store.ts` 的 `toJSON`（约 `store.ts:690`）在 `JSON.stringify` 前对返回对象执行 `stripRuntimeOptionFields`；`loadTemplate` 读取时同样忽略这些字段（导入即剥离）。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/core -- runtime-fields`
Run: `npm test -w @worm-print-platform/core`
Run: `npm test -w @worm-print-platform/canvas`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/designer/plugins/runtime-fields.ts packages/core/src/designer/plugins/runtime-fields.test.ts packages/canvas/src/core/store.ts
git commit -m "feat(core): 运行时循环字段清理"
```

## Phase 2：契约、导入与 MCP

### Task 9：contract 递归元素 schema 与容器类型元数据

**Files:**
- Modify: `packages/contract/src/schema/element.ts`
- Modify: `packages/contract/src/kinds.ts`
- Test: `packages/contract/src/__tests__/nested-elements.test.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { templateDataSchema } from '../schema/template.js'
import { elementTypeSchema } from '../schema/element.js'

const el = (id: string, type: string, options: Record<string, unknown>) => ({
  id, type, printElementType: { type }, options: { left: 0, top: 0, width: 10, height: 10, ...options },
})
const page = (elements: unknown[]) => ({
  paperSize: { width: 100, height: 100 }, orientation: 'portrait', unit: 'mm',
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
})

describe('嵌套元素 schema', () => {
  it('声明了两种容器类型', () => {
    expect(elementTypeSchema.options).toEqual(expect.arrayContaining(['layoutContainer', 'loopContainer']))
  })
  it('layout > loop > text 合法', () => {
    const t = page([el('l1', 'layoutContainer', { children: [
      el('l2', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
  it('超过固定深度被拒绝', () => {
    const t = page([el('a', 'layoutContainer', { children: [
      el('b', 'layoutContainer', { children: [
        el('c', 'layoutContainer', { children: [el('d', 'text', { formatter: 'x' })] }),
      ] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(false)
  })
  it('表格单元格 children 合法', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r1', type: 'data', height: 5, cells: [
      { id: 'c1', formatter: '', children: [el('l1', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] })] },
    ] }] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/contract -- nested-elements`
Expected: FAIL，`layoutContainer` 不在 enum，`children` 不被递归校验。

- [ ] **Step 3: 递归 schema 工厂**

`element.ts` 改造（保留现有导出名不变）：

```ts
export const MAX_NESTED_DEPTH = 2

export function createTableCellSchema(depth: number): z.ZodTypeAny {
  const children = depth < MAX_NESTED_DEPTH
    ? z.array(z.lazy(() => createPrintElementDataSchema(elementTypeSchema, depth + 1))).optional()
    : z.never().optional()
  return z.object({
    id: z.string(), formatter: z.string().optional(),
    cellType: z.enum(['text', 'barcode', 'qrcode', 'image']).optional(),
    rowspan: z.number().int().positive().optional(), colspan: z.number().int().positive().optional(),
    merged: z.boolean().optional(), gridMaxSpan: z.number().optional(), mergeSameValue: z.boolean().optional(),
    children,
  }).catchall(z.unknown())
}

export function createTableRowSchema(depth: number): z.ZodTypeAny {
  return z.object({
    id: z.string(), height: z.number().nonnegative(),
    type: z.enum(['header', 'data', 'grid', 'subtotal', 'footer', 'summary']),
    repeatOnPage: z.boolean().optional(),
    cells: z.array(createTableCellSchema(depth)),
  }).catchall(z.unknown())
}

export function createElementOptionsSchema(depth: number): z.ZodTypeAny {
  const childSchema = depth < MAX_NESTED_DEPTH
    ? z.array(z.lazy(() => createPrintElementDataSchema(elementTypeSchema, depth + 1))).optional()
    : z.never().optional()
  return z.object({
    ...optionalShape,
    left: z.number().finite(), top: z.number().finite(),
    width: z.number().nonnegative(), height: z.number().nonnegative(),
    tableRows: z.array(createTableRowSchema(depth)).optional(),
    children: childSchema,
    itemTemplate: childSchema,
  }).catchall(z.unknown()).superRefine((value, ctx) => {
    const error = gridError(value as GridOptions)
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: ['tableRows'] })
  })
}

export function createPrintElementDataSchema(typeSchema: z.ZodType<string>, depth = 0): z.ZodTypeAny {
  return z.object({
    id: z.string().optional(),
    type: typeSchema.optional(),
    options: createElementOptionsSchema(depth),
    printElementType: z.object({ type: z.string() }).catchall(z.unknown()),
  }).catchall(z.unknown())
}

export const printElementDataSchema = createPrintElementDataSchema(elementTypeSchema)
```

`STRUCTURED_OVERRIDES.tableRows` 从静态 record 移除，由工厂统一提供；`KNOWN_OPTION_KEYS` 的推导保持原样。`elementTypeSchema` 的 enum 增加 `'layoutContainer'`、`'loopContainer'`。

- [ ] **Step 4: 类型元数据**

`kinds.ts` 的 `RAW` 增加两项（字段结构与现有条目一致）：

```ts
layoutContainer: { title: '布局容器', nested: 'container', children: '容器内子元素' },
loopContainer: { title: '循环容器', nested: 'container', children: '逐项模板' },
```

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/contract`
Expected: 全部通过，包含既有 `real-templates.test.ts` 与 `table-grid.test.ts`。

- [ ] **Step 6: 提交**

```bash
git add packages/contract/src/schema/element.ts packages/contract/src/kinds.ts packages/contract/src/__tests__/nested-elements.test.ts
git commit -m "feat(contract): 递归元素 schema 与容器类型"
```

### Task 10：contract 语义校验与导入遍历统一

**Files:**
- Modify: `packages/contract/src/validate.ts`
- Modify: `packages/core/src/designer/utils/migrate.ts`
- Modify: `packages/core/src/designer/utils/element-factory.ts`
- Test: `packages/contract/src/__tests__/nested-elements.test.ts`（追加）、core 对应 migrate / element-factory 测试

- [ ] **Step 1: 写失败测试**

在 `nested-elements.test.ts` 追加（用 `validateTemplateJson`）：

```ts
import { validateTemplateJson } from '../validate.js'

const codes = (input: unknown) => validateTemplateJson(input).issues.map((i) => i.path)

it('loop 不能直接套 loop（via children）', () => {
  const t = page([el('l1', 'loopContainer', { itemTemplate: [
    el('l2', 'loopContainer', { itemTemplate: [el('t', 'text', { formatter: 'x' })] }),
  ] })])
  expect(codes(t).some((p) => p.includes('itemTemplate'))).toBe(true)
})
it('layout 不能放进单元格', () => {
  const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
    { id: 'c', formatter: '', children: [el('l', 'layoutContainer', { children: [] })] },
  ] }] })])
  expect(codes(t).length).toBeGreaterThan(0)
})
it('网格行单元格禁止 children', () => {
  const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'grid', height: 5, cells: [
    { id: 'c', formatter: '', children: [el('t', 'text', { formatter: 'x' })] },
  ] }] })])
  expect(codes(t).length).toBeGreaterThan(0)
})
it('单元格同时有内容与 children 被拒绝', () => {
  const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
    { id: 'c', formatter: '订单号', children: [el('t', 'text', { formatter: 'x' })] },
  ] }] })])
  expect(codes(t).length).toBeGreaterThan(0)
})
it('嵌套元素禁止固定尺寸/分组/每页重复', () => {
  const t = page([el('l', 'layoutContainer', { children: [
    el('t', 'text', { formatter: 'x', fixed: true, groupId: 'g', repeatOnEveryPage: true }),
  ] })])
  expect(codes(t).length).toBeGreaterThan(0)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/contract -- nested-elements`
Expected: FAIL，语义错误未被检出。

- [ ] **Step 3: 用 core 遍历器做语义校验**

`validate.ts` 中：

```ts
import { forEachNestedElement, canPlaceContainerChild, getAncestorContainerTypes, LEAF_FORMATTER_TYPES } from '@worm-print-platform/core'

function validateContainerSemantics(template: TemplateLike, issues: OptionIssue[]): void {
  forEachNestedElement(template, (el, path) => {
    const type = el.type ?? el.printElementType?.type
    const nested = path.steps.length > 0
    const parent = path.steps.length ? path.steps[path.steps.length - 1] : undefined
    if (!nested) return
    const host = parent?.relation === 'cell' ? 'cell' : parent?.relation === 'itemTemplate' ? 'item' : 'layout'
    const allowed = host === 'cell' ? ['loopContainer', ...LEAF_FORMATTER_TYPES]
      : host === 'item' ? LEAF_FORMATTER_TYPES
      : ['layoutContainer', 'loopContainer', ...LEAF_FORMATTER_TYPES]
    if (!type || !allowed.includes(type)) {
      issues.push({ path: formatPath(path), message: `嵌套层级不允许元素类型 ${type}`, level: 'error' })
    }
    const ancestors = getAncestorContainerTypes(path)
    if (!canPlaceContainerChild(ancestors, type ?? '')) {
      issues.push({ path: formatPath(path), message: '容器放置规则不满足', level: 'error' })
    }
    const opts = el.options ?? {}
    if (opts.fixed !== undefined || opts.groupId !== undefined || opts.repeatOnEveryPage !== undefined) {
      issues.push({ path: formatPath(path), message: '嵌套元素不支持固定尺寸、分组或每页重复', level: 'error' })
    }
    if (type === 'loopContainer' && !Array.isArray(opts.itemTemplate)) {
      issues.push({ path: formatPath(path), message: '循环容器缺少 itemTemplate', level: 'error' })
    }
    if (type !== 'layoutContainer' && Array.isArray(opts.children) && opts.children.length) {
      issues.push({ path: formatPath(path), message: '只有布局容器可以拥有 children', level: 'error' })
    }
    if (type !== 'loopContainer' && Array.isArray(opts.itemTemplate)) {
      issues.push({ path: formatPath(path), message: '只有循环容器可以拥有 itemTemplate', level: 'error' })
    }
  })
}
```

`formatPath` 复用 `joinPath` 的 `[i]` / `.key` 规则；`ElementPath` 段渲染为 `.tableRows[r].cells[c].children[id]` / `.itemTemplate[id]`。

表格专项在遍历时另查：

```ts
if (parent?.relation === 'cell') {
  const row = rowsForCellPath(template, path)
  if (row?.type === 'grid') issues.push({ path: formatPath(path), message: '网格行单元格不能包含子元素', level: 'error' })
  const cell = cellForPath(template, path)
  const hasContent = Boolean(cell?.formatter?.trim()) || (cell?.cellType && cell.cellType !== 'text')
  if (hasContent && Array.isArray(cell?.children) && cell.children.length) issues.push({ path: formatPath(path), message: '已有内容或非文本类型的单元格不能包含子元素', level: 'error' })
}
```

在 `validateTemplateJson` 的 `safeParse` 成功后调用 `validateContainerSemantics(parsed.data, issues)`（多页时逐页）。

- [ ] **Step 4: 导入与屏蔽元素遍历统一**

`packages/core/src/designer/utils/element-factory.ts` 的 `findBlockedElementPaths` 改为用 `forEachNestedElement` 遍历，路径格式保持既有 `pages[0].elements[3].type` 兼容（顶层元素路径不变，嵌套追加 `.children[id]` / `.itemTemplate[id]` / `.tableRows[r].cells[c]`）。

`packages/core/src/designer/utils/migrate.ts`：
- `stripBlockedElements` 递归进入 `children` / `itemTemplate` / 单元格 `children`，删除被屏蔽元素；
- `normalizeTemplateUnits` 递归处理多页 wrapper 与嵌套元素（对嵌套元素同样只换算 `PT_KEYS` 的 8 个几何键）。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/core`
Run: `npm test -w @worm-print-platform/contract`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/contract/src/validate.ts packages/core/src/designer/utils/migrate.ts packages/core/src/designer/utils/element-factory.ts
git commit -m "feat(contract): 嵌套容器语义校验与导入遍历统一"
```

### Task 11：MCP 递归元素寻址与结构字段保护

**Files:**
- Modify: `packages/mcp/src/template-operations.ts`
- Test: `packages/mcp/src/__tests__/template-operations.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('可以按 id 更新单元格嵌套子元素', () => {
  const template = pageWithTableCellChild({ childId: 'n1' })
  const result = applyTemplateOperations(template, [
    { type: 'updateElement', elementId: 'n1', changes: { formatter: '新值' } },
  ])
  expect(findById(result.template, 'n1').options.formatter).toBe('新值')
})
it('结构字段只读', () => {
  expect(() => applyTemplateOperations(template, [
    { type: 'updateElement', elementId: 'n1', changes: { children: [] } },
  ])).toThrow(/只读|STRUCTURE/)
})
it('跨单元格重复 id 拒绝并给出路径', () => {
  expect(() => applyTemplateOperations(templateWithDuplicateNestedIds, [
    { type: 'updateElement', elementId: 'dup', changes: { formatter: 'x' } },
  ])).toThrow(/dup/)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/mcp -- template-operations`
Expected: FAIL，嵌套元素找不到。

- [ ] **Step 3: 递归收集元素**

```ts
import { forEachNestedElement, isStructureOptionField, type ElementPath } from '@worm-print-platform/core'

interface ElementEntry { element: TemplateElement; path: ElementPath; pageIndex: number; region: 'elements' | 'header' | 'footer' }

function collectElements(template: TemplateData | MultiPageTemplateData): ElementEntry[] {
  const entries: ElementEntry[] = []
  const pages = 'pages' in template ? template.pages : [template]
  pages.forEach((page, pageIndex) => {
    for (const region of ['elements', 'header', 'footer'] as const) {
      const roots = region === 'elements' ? page.elements : page[region]?.elements ?? []
      for (const root of roots) {
        forEachNestedElement(root, (element, path) => entries.push({ element, path, pageIndex, region }))
      }
    }
  })
  return entries
}
```

`findUnique` 按 id 过滤；命中多于一条时抛出包含全部 `formatPath(path)` 的错误。

- [ ] **Step 4: 结构字段保护**

`assertSafeChanges`（`template-operations.ts:67-76`）在现有 `FORBIDDEN_KEYS` 第一层检查后追加：

```ts
for (const key of Object.keys(changes)) {
  if (isStructureOptionField(key)) throw new Error(`字段 ${key} 为结构字段，只能通过设计器编辑`)
}
```

`updateElement` 的浅合并逻辑保持不变（`:89-91`），`changedPaths` 使用嵌套路径 `formatPath(path) + '.options.' + key`。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/mcp`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/mcp/src/template-operations.ts packages/mcp/src/__tests__/template-operations.test.ts
git commit -m "feat(mcp): 嵌套元素寻址与结构字段只读"
```

## Phase 3：canvas 编辑能力

### Task 12：store 嵌套选择与编辑作用域

**Files:**
- Modify: `packages/canvas/src/core/store.ts`
- Test: `packages/canvas/src/core/__tests__/nested-selection.spec.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { createStore } from '../store.js'
import { parseElementPath } from '@worm-print-platform/core'

function storeWithNested() {
  const store = createStore()
  store.loadTemplate(pageWithLayoutLoopAndText()) // l1 > l2 > t1
  return store
}

describe('嵌套选择', () => {
  it('选中嵌套元素时根祖先仍在 selectedIds', () => {
    const store = storeWithNested()
    store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
    expect(store.nestedSelection?.steps.map((s) => s.id)).toEqual(['l2', 't1'])
    expect([...store.selectedIds]).toEqual(['l1'])
  })
  it('表格选择与嵌套选择互斥', () => {
    const store = storeWithNested()
    store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
    store.setTableSelection({ elementId: 'tb', r1: 0, c1: 0, r2: 0, c2: 0 })
    expect(store.nestedSelection).toBeNull()
  })
  it('撤销与切页清空嵌套选择', () => {
    const store = storeWithNested()
    store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
    store.undo()
    expect(store.nestedSelection).toBeNull()
  })
  it('路径失效时 resolveSelection 返回 null', () => {
    const store = storeWithNested()
    store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
    store.updateElementAtPath(parseElementPath('elements[0].children[l2]'), { itemTemplate: [] })
    expect(store.resolveSelection()).toBeNull()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- nested-selection`
Expected: FAIL，`setNestedSelection` 不存在。

- [ ] **Step 3: 实现选择状态**

```ts
// store.ts 状态区（selectedIds / tableSelection 旁）
nestedSelection: ElementPath | null = null

setNestedSelection(path: ElementPath | null): void {
  if (!path) { this.nestedSelection = null; this.emit(); return }
  const resolved = this.resolvePath(path)
  if (!resolved) { this.nestedSelection = null; this.emit(); return }
  this.nestedSelection = path
  this.tableSelection = null
  this.selectedIds = new Set([resolved.root.id])
  this.onSelectionChanged?.()
  this.emit()
}

setTableSelection(selection: TableSelection | null): void {
  this.nestedSelection = null
  this.tableSelection = selection
}
```

`resetSelection()`（`store.ts:275`）增加 `this.nestedSelection = null`；因此 `switchPage`、`deletePage`、`undo`、`redo`、`loadTemplate` 的既有调用自动清空。

- [ ] **Step 4: 路径解析与更新**

```ts
resolvePath(path: ElementPath): { root: RuntimeElement; element: RuntimeElement } | null {
  const rootId = path.steps[0]?.id
  const root = this.pageElements().find((el) => el.id === rootId)
  if (!root) return null
  const element = getElementByPath(root, path)
  return element ? { root, element } : null
}
resolveSelection(): { root: RuntimeElement; element: RuntimeElement } | null {
  return this.nestedSelection ? this.resolvePath(this.nestedSelection) : null
}
updateElementAtPath(path: ElementPath, patch: Partial<ElementOptions>, record = true): boolean {
  const resolved = this.resolvePath(path)
  if (!resolved) return false
  const index = this.pageElements().indexOf(resolved.root)
  const next = updateElementByPath(resolved.root, path, patch)
  return this.replaceRootAt(index, next, record)
}
```

`replaceRootAt(index, next, record)`：`record` 时先 `recordHistory()`，替换 `pages[activePageIndex].elements[index]`（或区域数组），再 `emit()`。`updateElement` 的表格分支（`syncGridRows` / `syncTableElementSize`）在嵌套更新时若目标是表格根仍走原逻辑；对单元格内子元素只做普通 patch。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/canvas -- nested-selection`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/canvas/src/core/store.ts packages/canvas/src/core/__tests__/nested-selection.spec.ts
git commit -m "feat(canvas): store 嵌套选择与编辑作用域"
```

### Task 13：画布嵌套渲染与命中选择

**Files:**
- Modify: `packages/canvas/src/shell/elements.ts`
- Modify: `packages/canvas/src/shell/table.ts`
- Modify: `packages/canvas/src/print-designer.ts`
- Modify: `packages/canvas/src/core/focus-restore.ts`
- Test: `packages/canvas/src/shell/__tests__/nested-elements.spec.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
it('嵌套子元素带 data-element-path 且保留顶层 data-el-id', () => {
  const shell = renderDesigner(pageWithLayoutLoopAndText())
  const child = shell.shadowRoot!.querySelector('[data-element-path="elements[0].children[l2].itemTemplate[t1]"]')
  expect(child).not.toBeNull()
  expect(child!.getAttribute('data-el-id')).toBe('t1')
})
it('点击子元素选中嵌套路径而不是父容器', () => {
  const { shell, store } = mountDesigner(pageWithLayoutLoopAndText())
  const child = shell.shadowRoot!.querySelector('[data-element-path] [data-element-path="elements[0].children[l2].itemTemplate[t1]"]') as HTMLElement
  child.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  expect(store.nestedSelection?.steps.at(-1)?.id).toBe('t1')
  expect([...store.selectedIds]).toEqual(['l1'])
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- nested-elements`
Expected: FAIL，嵌套节点不存在或没有路径属性。

- [ ] **Step 3: 统一路径标识**

`shell/elements.ts` 的元素节点 dataset 在 `elId` 之外增加：

```ts
path: formatElementPath(path),
```

顶层的 `path` 为 `elements[i]` / `header.elements[i]` / `footer.elements[i]`，保留 `data-el-id` 不变。所有渲染入口（页面元素、页眉页脚、表格单元格、容器子元素）都必须传入 path，签名从 `renderElement(el, ctx)` 扩展为 `renderElement(el, ctx, path)`。

- [ ] **Step 4: 递归渲染子元素**

新增 `renderNestedChildren(parent, ctx, path)`：读取 `parent.options.children ?? parent.options.itemTemplate ?? cell.children`，逐个调用同一个 `renderElement`，路径追加 `.children[<child.id>]` / `.itemTemplate[<child.id>]`。布局容器与循环容器通过 `plugin-kit` 的 `renderCanvas` 返回的 DOM 节点挂载；容器节点本身也带 `data-element-path`。

表格单元格：`shell/table.ts` 的 `<td>` 内容渲染完成后追加 `renderNestedChildren(cell, ctx, cellPath(row, col))`。

- [ ] **Step 5: 命中与双击改为路径**

`print-designer.ts` 的 mousedown / dblclick 处理：

```ts
const pathEl = (ev.target as Element | null)?.closest?.('[data-element-path]') as HTMLElement | null
const path = pathEl?.dataset.elementPath ? parseElementPath(pathEl.dataset.elementPath) : null
if (path && path.steps.length > 0) {
  ev.stopPropagation()
  store.setNestedSelection(path)
  if (isDoubleTap(`path:${pathEl!.dataset.elementPath}`, ev)) this.dblEditElementAtPath(path)
  return
}
```

顶层行为不变（仍走 `data-el-id` 分支）。`dblEditElementAtPath(path)` 解析元素后执行与 `dblEditElement`（`print-designer.ts:851-865`）相同的属性台切页与表达式编辑器逻辑；`dblEditCell` 保持单元格路径。

- [ ] **Step 6: 焦点恢复**

`data-focus-key` 的生成改为 `${path}|${controlKey}`（`focus-restore.ts` 只按字符串匹配，无需改实现）；嵌套节点的焦点在整树重绘后按路径恢复。

- [ ] **Step 7: 验证**

Run: `npm test -w @worm-print-platform/canvas -- nested-elements`
Run: `npm test -w @worm-print-platform/canvas`
Expected: 全部通过。

- [ ] **Step 8: 提交**

```bash
git add packages/canvas/src/shell/elements.ts packages/canvas/src/shell/table.ts packages/canvas/src/print-designer.ts packages/canvas/src/core/focus-restore.ts packages/canvas/src/shell/__tests__/nested-elements.spec.ts
git commit -m "feat(canvas): 嵌套元素渲染与路径命中"
```

### Task 14：嵌套编辑（更新、删除、复制粘贴）

**Files:**
- Modify: `packages/canvas/src/core/store.ts`
- Test: `packages/canvas/src/core/__tests__/nested-edit.spec.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
it('删除嵌套选择只删除子树且可撤销', () => {
  const store = storeWithNested()
  store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
  store.deleteSelected()
  expect(findById(store.toJSON(), 't1')).toBeUndefined()
  expect(findById(store.toJSON(), 'l2')).toBeDefined()
  store.undo()
  expect(findById(store.toJSON(), 't1')).toBeDefined()
})
it('复制子树粘贴到当前容器作用域并重映射分组', () => {
  const store = storeWithNested()
  store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
  store.copy()
  store.paste()
  const items = getElementById(store.toJSON(), 'l2')!.options.itemTemplate!
  expect(items.length).toBe(2)
  expect(items[1].id).not.toBe('t1')
  expect(new Set(items.map((i) => i.id)).size).toBe(2)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- nested-edit`
Expected: FAIL，`deleteSelected` 清空整个根元素或粘贴落到页面顶层。

- [ ] **Step 3: 删除分支**

`deleteSelected()`（`store.ts:346-353`）：

```ts
if (this.nestedSelection) {
  const resolved = this.resolvePath(this.nestedSelection)
  if (!resolved) { this.resetSelection(); this.emit(); return }
  this.recordHistory()
  const next = removeElementByPath(resolved.root, this.nestedSelection)
  const index = this.pageElements().indexOf(resolved.root)
  this.pages[this.activePageIndex]!.elements[index] = next
  this.resetSelection()
  this.emit()
  return
}
// 原有扁平删除逻辑
```

- [ ] **Step 4: 复制 / 粘贴 / 原位复制**

剪贴板从 `RuntimeElement[]` 改为：

```ts
interface ClipboardPayload { elements: RuntimeElement[]; sourcePath: ElementPath | null }
```

- `copy()`：有 `nestedSelection` 时只放子树根（`[resolved.element]`）并记录 `sourcePath`；否则维持现有多选逻辑。
- `paste(offset = 10)`：有 `nestedSelection` 或 `editingScope` 时，目标为最近的容器/单元格路径；克隆时 `regenerateElementIds` 递归重生成 id，`remapGroupIds` 递归重映射 `groupId`（同组 ≥2 个才分配新组 id，单个成员剥离组身份，沿用 `store.ts:553-561,568` 的规则），然后插入目标 `children` / `itemTemplate` / 单元格 `children` 末尾；无嵌套作用域时维持原页面粘贴。
- `duplicate()`（Ctrl+D）：`copy()` → `paste(15)` → `setNestedSelection(新子树路径)`。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/canvas -- nested-edit`
Run: `npm test -w @worm-print-platform/canvas`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/canvas/src/core/store.ts packages/canvas/src/core/__tests__/nested-edit.spec.ts
git commit -m "feat(canvas): 嵌套元素删除与复制粘贴"
```

### Task 15：表格结构操作守卫与选择重置

**Files:**
- Modify: `packages/core/src/designer/utils/table-grid.ts`
- Modify: `packages/core/src/designer/utils/table-matrix.ts`
- Modify: `packages/canvas/src/shell/table.ts`
- Modify: `packages/canvas/src/shell/table-props.ts`
- Test: `packages/core/src/designer/utils/table-grid.test.ts`、`packages/canvas/src/shell/__tests__/table.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('grid 行同步时剥离单元格 children', () => {
  const rows = [{ id: 'g', type: 'grid', height: 5, cells: [{ id: 'c', children: [{ id: 't', type: 'text', options: {} }] }] }]
  const synced = syncGridRows({ tableRows: rows } as GridOptions, { r1: 0, c1: 0, r2: 0, c2: 0 })
  expect((synced.tableRows![0]!.cells[0] as any).children).toBeUndefined()
})
it('含子元素的单元格禁止合并/拆分', () => {
  const rows = [{ id: 'r', type: 'data', height: 5, cells: [
    { id: 'a', children: [{ id: 't', type: 'text', options: {} }] },
    { id: 'b' },
  ] }]
  expect(() => mergeCells(rows as any, { r1: 0, c1: 0, r2: 0, c2: 1 })).toThrow(/子元素/)
  expect(() => splitCells(rows as any, { r1: 0, c1: 0, r2: 0, c2: 0 })).toThrow(/子元素/)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- table-grid`
Run: `npm test -w @worm-print-platform/canvas -- table`
Expected: FAIL，children 被保留、合并成功。

- [ ] **Step 3: core 守卫**

`syncGridRows`（`table-grid.ts:88`）在生成网格行后：

```ts
if (row.type === 'grid') {
  for (const cell of row.cells) delete (cell as { children?: unknown }).children
}
```

`mergeCells`（`table-matrix.ts:143`）与 `splitCells`（`table-matrix.ts:163`）入口：

```ts
function assertNoChildren(rows: TableRow[], rect: CellRect): void {
  for (const row of rows.slice(rect.r1, rect.r2 + 1)) {
    for (const cell of row.cells.slice(rect.c1, rect.c2 + 1)) {
      if (Array.isArray(cell.children) && cell.children.length) throw new Error('含子元素的单元格不能合并或拆分')
    }
  }
}
```

- [ ] **Step 4: 结构变化后重置选择**

`packages/canvas/src/shell/table.ts` 的 `executeMatrix`（`:543-564`）把 `ctx.store.setTableSelection(null)`（`:560`）改为 `ctx.store.resetSelection()`，确保旧 `ElementPath` 不会命中新节点。`table-props.ts` 的合并/拆分按钮同样在 `updateElement` 前调用 `s.resetSelection()`（或操作后重置）。

- [ ] **Step 5: 验证**

Run: `npm test -w @worm-print-platform/core -- table-grid`
Run: `npm test -w @worm-print-platform/canvas -- table`
Run: `npm test -w @worm-print-platform/core`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/designer/utils/table-grid.ts packages/core/src/designer/utils/table-matrix.ts packages/canvas/src/shell/table.ts packages/canvas/src/shell/table-props.ts
git commit -m "feat(table): 结构操作守卫与选择重置"
```

### Task 16：拖入嵌套目标与表格转循环容器

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`
- Modify: `packages/canvas/src/core/store.ts`
- Modify: `packages/canvas/src/shell/table.ts`
- Test: `packages/canvas/src/shell/__tests__/nested-drop.spec.ts`（新建）、`packages/canvas/src/core/__tests__/convert-loop.spec.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
it('素材拖入布局容器成为 children[0]', () => {
  const { shell, store } = mountDesigner(pageWithLayout('l1'))
  dropMaterial(shell, '[data-element-path="elements[0]"]', 'text')
  const layout = getElementById(store.toJSON(), 'l1')!
  expect(layout.options.children).toHaveLength(1)
  expect(layout.options.children![0]!.type).toBe('text')
})
it('表格单元格接受循环容器', () => {
  const { shell, store } = mountDesigner(pageWithTable('tb'))
  dropMaterial(shell, cellSelector('tb', 0, 0), 'loopContainer')
  expect(getCellById(store.toJSON(), 'tb', 0, 0).children?.[0]?.type).toBe('loopContainer')
})
it('表格转换为循环容器', () => {
  const store = storeWithTable('tb')
  convertTableToLoop(store, 'tb')
  const loop = findFirstByType(store.toJSON(), 'loopContainer')!
  expect(loop.options.itemTemplate).toHaveLength(1)
  expect(loop.options.dataSource).toBe('orders')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- nested-drop`
Run: `npm test -w @worm-print-platform/canvas -- convert-loop`
Expected: FAIL，拖放仍落到页面顶层。

- [ ] **Step 3: 记录拖放目标路径**

`print-designer.ts` 增加实例字段 `private dropPath: ElementPath | null = null`。`dragover` 处理（`shell/canvas.ts` 的 dragover 监听）在 `syncDropHint` 时：

```ts
this.dropPath = closestElementPath(ev.target)
```

`closestElementPath(target)` 用 `closest('[data-element-path]')` 解析路径。`dragleave` 与 `drop` 结束后清空。

- [ ] **Step 4: 嵌套落点**

`onDrop`（`print-designer.ts:1241-1258`）在现有字段/素材分支前：

```ts
const target = this.dropPath ? this.store.resolvePath(this.dropPath) : null
if (target && isContainerScope(target.element)) {
  this.store.addNestedElement(this.dropPath!, { type, fieldKey, dropPoint: this.pointToPaperMm(ev) })
  return
}
```

`store.addNestedElement(path, input)`：
- `layoutContainer` / `loopContainer`：目标为 `children` / `itemTemplate` 数组；
- 单元格：目标为 `cell.children`；
- 用 `canPlaceContainerChild(getAncestorContainerTypes(path), type)` 拒绝不允许的类型；
- 本地坐标：容器内为 `dropPoint - (容器绝对 left/top) - padding`；单元格内为 `(0,0)` 起步；循环项模板内为 `(0,0)`；
- clamp 到容器内框，`recordHistory` 一次。

- [ ] **Step 5: 表格转循环容器**

`store.convertTableToLoop(tableId: string): void`：

```ts
const table = findRoot(tableId)
const rows = table.options.tableRows ?? []
const dataRow = rows.find((r) => r.type === 'data')
if (!dataRow) return
const widths = table.options.tableColWidths ?? dataRow.cells.map(() => table.options.width! / dataRow.cells.length)
const children = dataRow.cells.map((cell, i) => createRuntimeElement('text', {
  left: widths.slice(0, i).reduce((a, b) => a + b, 0),
  top: 0, width: widths[i], height: dataRow.height,
  formatter: cell.formatter ?? '',
  ...(cell.align ? { align: cell.align } : {}),
}))
const loop = createRuntimeElement('loopContainer', {
  left: table.options.left, top: table.options.top,
  width: table.options.width, height: table.options.height,
  dataSource: table.options.dataSource ?? table.options.fields?.[0]?.dataSource ?? '',
  itemWidth: widths.reduce((a, b) => a + b, 0), itemHeight: dataRow.height,
  itemGapX: 0, itemGapY: 0, wrap: false, autoHeight: false,
  itemTemplate: [{ id: generateId(), type: 'rect', printElementType: { type: 'rect' }, options: { left: 0, top: 0, width: widths.reduce((a, b) => a + b, 0), height: dataRow.height, borderWidth: 0, backgroundColor: 'transparent' } }, ...children],
})
this.recordHistory()
this.replaceElement(tableId, loop)
this.selectOne(loop.id)
```

右键菜单入口：`shell/table.ts` 的 `renderTableContextMenu`（`:663-713`）增加「转换为循环容器」，`onMenuAction` 调用 `store.convertTableToLoop(el.id)`。

- [ ] **Step 6: 验证**

Run: `npm test -w @worm-print-platform/canvas -- nested-drop`
Run: `npm test -w @worm-print-platform/canvas -- convert-loop`
Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add packages/canvas/src/print-designer.ts packages/canvas/src/core/store.ts packages/canvas/src/shell/table.ts packages/canvas/src/shell/__tests__/nested-drop.spec.ts packages/canvas/src/core/__tests__/convert-loop.spec.ts
git commit -m "feat(canvas): 嵌套拖放与表格转循环容器"
```

### Task 17：属性台作用域与容器插件 UI

**Files:**
- Modify: `packages/plugin-kit/src/types.ts`（`ElementUICanvasContext` 增加宿主递归回调）
- Modify: `packages/canvas/src/shell/property-panel.ts`
- Create: `packages/canvas/src/plugins/containers/ui.ts`
- Create: `packages/canvas/src/plugins/containers/ui.spec.ts`（或放入 `shell/__tests__`）
- Modify: `packages/canvas/src/core/element-definitions.ts`（注册容器 UI）
- Modify: `packages/core/src/i18n/locales/zh-CN.ts`、`en-US.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('选中嵌套文本时属性台显示该元素而不是根容器', () => {
  const { shell, store } = mountDesigner(pageWithLayoutLoopAndText())
  store.setNestedSelection(parseElementPath('elements[0].children[l2].itemTemplate[t1]'))
  renderPropertyPanel(ctxOf(shell, store))
  expect(shell.shadowRoot!.querySelector('[data-prop-key="formatter"]')).not.toBeNull()
})
it('循环容器属性来自插件 UI：数据源与容量提示', () => {
  const { shell, store } = mountDesigner(pageWithLoop('l1'))
  store.selectOne('l1')
  renderPropertyPanel(ctxOf(shell, store))
  expect(shell.shadowRoot!.querySelector('[data-plugin-prop="dataSource"]')).not.toBeNull()
  expect(shell.shadowRoot!.textContent).toContain('容量')
})
it('布局容器画布渲染通过宿主回调递归子元素', () => {
  const { shell } = mountDesigner(pageWithLayout('l1'))
  expect(shell.shadowRoot!.querySelector('[data-element-path="elements[0].children[c1]"]')).not.toBeNull()
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- container-ui`
Expected: FAIL，属性台仍显示根元素，容器 UI 不存在。

- [ ] **Step 3: plugin-kit 契约扩展**

`packages/plugin-kit/src/types.ts` 的 `ElementUICanvasContext` 增加：

```ts
/** 宿主提供的递归渲染回调：把子元素渲染为设计器节点。 */
renderChild?: (element: unknown) => ElementUINode
```

不引入 core 类型，保持 plugin-kit 只依赖 core 的约定（这里用 `unknown`）。

canvas 的 `shell/plugin-ui.ts` 在调用 `renderCanvas` 时注入：

```ts
renderChild: (child) => renderElement(child as RuntimeElement, ctx, childPathFrom(child)),
```

- [ ] **Step 4: 容器插件 UI**

`packages/canvas/src/plugins/containers/ui.ts`：

```ts
export const LAYOUT_CONTAINER_UI: ElementUI = {
  types: ['layoutContainer'],
  renderCanvas: (ctx) => {
    const el = ctx.element as RuntimeElement
    const box = document.createElement('div')
    box.className = 'pd-layout-container'
    box.dataset.containerType = 'layout'
    for (const child of (el.options.children ?? []) as RuntimeElement[]) {
      const node = ctx.renderChild?.(child)
      if (node) box.append(typeof node === 'string' ? textNode(node) : node)
    }
    return box
  },
  renderProperty: (ctx) => [
    numberRow('gap', ctx), numberRow('padding', ctx),
    selectRow('direction', ['row', 'column'], ctx), boolRow('wrap', ctx), selectRow('overflow', ['visible', 'hidden'], ctx),
  ],
}
export const LOOP_CONTAINER_UI: ElementUI = {
  types: ['loopContainer'],
  renderCanvas: (ctx) => {
    const el = ctx.element as RuntimeElement
    const box = document.createElement('div')
    box.className = 'pd-loop-container'
    box.dataset.containerType = 'loop'
    for (const child of (el.options.itemTemplate ?? []) as RuntimeElement[]) {
      const node = ctx.renderChild?.(child)
      if (node) box.append(typeof node === 'string' ? textNode(node) : node)
    }
    return box
  },
  renderProperty: (ctx) => [
    numberRow('capacity', ctx),
    expressionRow('listSource', ctx),
    textRow('itemAlias', ctx),
    boolRow('autoHeight', ctx),
  ],
}
```

`numberRow` / `selectRow` / `boolRow` / `textRow` / `expressionRow` 是该文件内的本地辅助函数（`expressionRow` 通过 `ctx.openExpression` 打开表达式编辑）。

`renderProperty` 行必须带 `data-plugin-prop="<key>"`，标签全部走 `ctx.t`（新增 i18n key，如 `element.layoutContainer.gap`、`element.loopContainer.capacity`）。循环容器容量提示用 `computeLoopCapacity` 的 core 导出（canvas 已依赖 core）。

注册：`packages/canvas/src/core/element-definitions.ts` 初始化时 `registerElementUI(LAYOUT_CONTAINER_UI)` / `registerElementUI(LOOP_CONTAINER_UI)`，并返回撤销句柄。

- [ ] **Step 5: 属性台按作用域解析**

`property-panel.ts` 的 `elementPane(ctx, el)` 调用方改为：

```ts
const resolved = ctx.store.resolveSelection()
const el = resolved?.element ?? ctx.store.selectedElement
```

- 嵌套元素：内容绑定、外观、边框、高级组正常显示；位置与尺寸组的标签使用「容器内位置」；表格行/单元格组只在目标是表格根且 `tableSelection` 存在时显示。
- 页面组：无选择或 `nestedSelection` 失效时回退。
- `multiElementPane` 只在没有 `nestedSelection` 时启用。

- [ ] **Step 6: 验证**

Run: `npm test -w @worm-print-platform/canvas -- container-ui`
Run: `npm test -w @worm-print-platform/canvas`
Run: `npm test -w @worm-print-platform/plugin-kit`
Expected: 全部通过。

- [ ] **Step 7: 提交**

```bash
git add packages/plugin-kit/src/types.ts packages/canvas/src/shell/property-panel.ts packages/canvas/src/plugins/containers packages/canvas/src/core/element-definitions.ts packages/core/src/i18n/locales
git commit -m "feat(canvas): 嵌套属性台与容器插件 UI"
```

## Phase 4：验收、基线与文档

### Task 18：表格兼容验收能力（SOP 落位）与新采样登记表

**Files:**
- Create: `testing/plans/table-compat.md`
- Create: `testing/harnesses/table-compat/{README.md,src/cli.mjs,src/corpus.mjs,src/harness.mjs,src/assert.mjs,src/report.mjs,fixtures/tables.json,fixtures/baseline-ref.txt}`
- Modify: `package.json`（新增脚本）、`.gitignore`、`testing/README.md`
- Modify: `AGENTS.md`、`.agents/skills/worm-print-acceptance/SKILL.md`、`.agents/skills/worm-print-acceptance/references/table.md`、`tasks.md`

- [ ] **Step 1: 先写规范 `testing/plans/table-compat.md`**

按 `testing/README.md` 第 2 步的八个小节写全：

1. **范围与触发面**：`packages/core/src/designer/plugins/`、`packages/core/src/render/`、`packages/core/src/designer/utils/table-*`、`packages/contract/src/schema/element.ts`、`packages/canvas/src/shell/table*`、`packages/canvas/src/core/store.ts`；不测 PDF 字节外观（由 export-lab 负责）。
2. **测试分级**：L0 单包单测；L1 happy-dom 设计器交互；L2 Playwright 真实 Chromium 出纸；L3 基线对照（改造前 commit）；L4 历史模板全量语料。
3. **固定样例**：`demos/templates/` 全量 + `fixtures/tables.json` 登记表，逐条写入选理由。
4. **用例矩阵与判据**：`TBL-{样例}-{档}`，判据编号：
   - A1 无 `children` 的模板 HTML 与基线逐字一致；
   - A2 新容器模板通过 contract 校验，且渲染项数 = `min(list.length, capacity)`；
   - A3 `grid` 行单元格不出现 `children`；
   - A4 分页后各行切片行数之和等于数据行数，无重复无丢失；
   - A5 单元格子元素文本出现在该单元格的 HTML 内；
   - A6 行列增删/合并拆分后不存在失效的选中路径。
5. **执行规程**：harness 构建 core 后在 Node 侧生成 HTML；L2 用 Playwright headless Chromium 打开最小宿主页，挂载 `<print-designer>` 并校验 `[data-element-path]` 命中。
6. **准入/准出**：提交档 `npm run test:table-compat` 退出码 0；发版档全矩阵 + `npm run export:lab`。
7. **证据规范**：报告落 `harnesses/table-compat/reports/`，结论表拷到 `docs/superpowers/history/2026-12-14-container-nesting-unified/`。
8. **追溯表**：对应 AGENTS.md 验收清单、`worm-print-acceptance` 技能、本计划 Task 编号。

- [ ] **Step 2: 新采样登记表**

`fixtures/tables.json`（`testing/samples/` 不属于三层结构，按 SOP 的 fixtures 约定放在 harness 内）：

```json
{
  "version": 1,
  "samples": [
    {
      "id": "merged-rowspan",
      "title": "合并与跨行",
      "columns": [30, 40, 30],
      "rows": [
        { "type": "header", "height": 8, "cells": [{ "formatter": "项目" }, { "formatter": "金额" }, { "formatter": "备注" }] },
        { "type": "data", "height": 6, "cells": [{ "formatter": "A", "rowspan": 2 }, { "formatter": "1" }, { "formatter": "x" }] },
        { "type": "data", "height": 6, "cells": [{ "formatter": "2" }, { "formatter": "y" }] }
      ],
      "features": ["merged", "rowspan"],
      "data": { "rows": [{ "a": "A", "b": 1 }, { "a": "A", "b": 2 }] }
    },
    { "id": "grid-repeat", "title": "网格行与每页重复", "columns": [20, 20, 20, 20], "tableGridPrefixColumns": 1, "tableGridCellsPerRecord": 3, "rows": [{ "type": "grid", "height": 5, "cells": [{ "formatter": "序号" }, { "formatter": "名称" }, { "formatter": "数量" }, { "formatter": "单位" }] }], "features": ["grid", "repeatHeader"] },
    { "id": "subtotal-summary-footer", "title": "小计/汇总/表脚", "columns": [40, 30, 30], "rows": [{ "type": "header", "height": 8, "cells": [{ "formatter": "项目" }, { "formatter": "数量" }, { "formatter": "金额" }] }, { "type": "data", "height": 5, "cells": [{ "formatter": "{{item.name}}" }, { "formatter": "{{item.qty}}" }, { "formatter": "{{item.amount}}" }] }, { "type": "subtotal", "height": 5, "cells": [{ "formatter": "小计" }, { "formatter": "" }, { "formatter": "{{sum}}" }] }, { "type": "summary", "height": 5, "cells": [{ "formatter": "合计" }, { "formatter": "" }, { "formatter": "{{total}}" }] }, { "type": "footer", "height": 5, "cells": [{ "formatter": "制单" }, { "formatter": "" }, { "formatter": "{{user}}" }] }], "features": ["subtotal", "summary", "footer"] },
    { "id": "cell-children", "title": "单元格子元素", "columns": [50, 50], "rows": [{ "type": "data", "height": 12, "cells": [{ "formatter": "", "children": [{ "type": "loopContainer", "itemTemplate": [{ "type": "text", "formatter": "{{item.name}}" }] }] }, { "formatter": "普通" }] }], "features": ["children", "loop"] }
  ]
}
```

- [ ] **Step 3: harness 骨架**

`src/cli.mjs` 头注释写用途、判据规范路径、用法、退出码（0 全过 / 1 断言失败 / 2 环境错误）。参数：

```text
node testing/harnesses/table-compat/src/cli.mjs [--suite=table|designer|all] [--update-baseline --ref=<git-ref>] [--keep-artifacts]
```

`src/corpus.mjs`：读取 `fixtures/tables.json`，用 `buildTableTemplate(sample)` 生成完整模板（paperSize A4、margins、header/footer 空、`unit: 'mm'`），并读取 `demos/templates/*.json` 作为历史语料。

`src/harness.mjs`：

```js
import { generateHtml } from '../../../../packages/core/dist/render/html-generator.js'
import { paginate } from '../../../../packages/core/dist/render/pagination-engine.js'

export function renderCorpus(template, data = {}) {
  const bound = bindData(template, data)
  const pages = paginate(bound)
  return generateHtml(bound, pages, data)
}
```

基线模式：`git worktree add <tmp> <ref>`，在临时 worktree 内 `npm install --ignore-scripts` 复用根 `node_modules`（或 `npm run build -w core`），跑旧代码生成 `fixtures/baseline/<name>.html`；`fixtures/baseline-ref.txt` 记录基线的 commit hash。

`src/assert.mjs` 实现 A1–A6；`src/report.mjs` 输出 Markdown 结论表。

- [ ] **Step 4: 接入脚本与登记**

根 `package.json`：

```json
"test:table-compat": "node testing/harnesses/table-compat/src/cli.mjs"
```

`.gitignore` 增 `testing/harnesses/table-compat/out/`。

四处登记：
- `AGENTS.md` 验收清单新增第 6 条：改动容器/嵌套/表格结构时必跑 `npm run test:table-compat`，判据真源 `testing/plans/table-compat.md`。
- `.agents/skills/worm-print-acceptance/SKILL.md` 第 1 节矩阵增加「容器与嵌套 → `npm run test:table-compat`」。
- `.agents/skills/worm-print-acceptance/references/table.md` 写触发面、命令与已知缺口。
- `tasks.md` 登记尚未覆盖的项（如真机三端需人工）。
- `testing/README.md` 的「当前能力」表增加一行。

- [ ] **Step 5: 有效性自检**

先跑健康语料全绿；再临时注入已知缺陷（在 `renderNestedElement` 中返回空串），确认 A1/A5 判红；恢复后复跑全绿。报告写入 `reports/`。

- [ ] **Step 6: 验证**

Run: `npm run test:table-compat`
Expected: 退出码 0。

- [ ] **Step 7: 提交**

```bash
git add testing package.json .gitignore AGENTS.md .agents/skills/worm-print-acceptance tasks.md
git commit -m "test: 表格与容器嵌套兼容验收能力"
```

### Task 19：历史模板全量基线回归

**Files:**
- Modify: `testing/harnesses/table-compat/fixtures/baseline-ref.txt`（写入改造前 commit）
- Create: `docs/superpowers/history/2026-12-14-container-nesting-unified/table-compat.md`
- Test: `demos/templates/*.json`（只读）

- [ ] **Step 1: 固定基线**

在开始任何实现改动前已记录 `git rev-parse HEAD`；把该 hash 写入 `fixtures/baseline-ref.txt`，并执行：

```bash
npm run test:table-compat -- --update-baseline --ref=$(cat testing/harnesses/table-compat/fixtures/baseline-ref.txt)
```

Expected: 为 `demos/templates/` 的 10 个模板与 5 个新采样生成基线 HTML 与指标 JSON。

- [ ] **Step 2: 全量对照**

```bash
npm run test:table-compat -- --suite=all
```

Expected: A1 对无 `children` 的 10 个历史模板全部逐字一致；A2–A6 对新采样全部通过。

- [ ] **Step 3: 分页与渲染服务回归**

```bash
npm run test:pagination
npm test -w @worm-print-platform/core
npm run test -w @worm-print-platform/render
```

Expected: 全部通过。任何分页差异必须先定位为「预期新增」还是「回归」，不得直接更新基线。

- [ ] **Step 4: 证据留档**

把命令、退出码、逐样例结论、未覆盖项拷入 `docs/superpowers/history/2026-12-14-container-nesting-unified/table-compat.md`。

- [ ] **Step 5: 提交**

```bash
git add testing/harnesses/table-compat/fixtures docs/superpowers/history/2026-12-14-container-nesting-unified
git commit -m "test: 历史模板基线全量回归"
```

### Task 20：三端出纸与真实浏览器验收

**Files:**
- Create: `docs/superpowers/history/2026-12-14-container-nesting-unified/three-ends.md`
- Test: `testing/harnesses/table-compat/src/cli.mjs`（`--suite=designer`）

- [ ] **Step 1: 浏览器预览**

用 `--suite=designer` 起 Playwright Chromium，加载最小宿主页（`demos/apps/vue3` 的静态构建或 harness 内联页面），挂载 `<print-designer>`：

- 拖入 `layoutContainer`，再拖入 `text` 子元素；
- 断言子节点有 `[data-element-path]`，点击后属性台显示子元素；
- 拖动子元素后 `store.toJSON()` 中的 `children[0].options.left/top` 变化且单位是 mm；
- 撤销一次后位置恢复。

- [ ] **Step 2: render 服务端**

```bash
npm run test -w @worm-print-platform/render
```

Expected: 通过；新增一个含 `layoutContainer > loopContainer > text` 的模板用例，断言 PDF 每页尺寸不变、子元素文本出现。

- [ ] **Step 3: client 客户端**

```bash
npm test -w @worm-print-platform/client
npm run build -w @worm-print-platform/client
```

Expected: 通过；同一模板在客户端出纸 HTML 与 render 服务的结构指纹一致（页数、每页行数、文本序列）。

- [ ] **Step 4: PDF/OFD 双路径**

```bash
npm run export:lab
```

Expected: 退出码 0；缺一不可的两组样例「健康体检报告 + 纵横混排」逐页比对通过。

- [ ] **Step 5: 留证与提交**

`three-ends.md` 记录每端命令、退出码、页数/文本序列对照与未覆盖项（真机需人工目视的项明确标注）。

```bash
git add docs/superpowers/history/2026-12-14-container-nesting-unified/three-ends.md
git commit -m "test: 容器嵌套三端出纸验收"
```

### Task 21：文档收尾与最终全量验收

**Files:**
- Modify: `README.md`（仅当公开能力描述需要更新）
- Modify: `packages/core/README.md`、`packages/canvas/README.md`（容器能力与扩展方式）
- Create: `docs/superpowers/history/2026-12-14-container-nesting-unified/final.md`

- [ ] **Step 1: 文档同步**

README 补充：`layoutContainer` / `loopContainer` 的用途、单元格子元素能力、固定嵌套层级与禁止项（一行上限的字段表即可），并链接设计文档与计划。

- [ ] **Step 2: 最终验收矩阵**

```bash
npm run build
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/contract
npm test -w @worm-print-platform/plugin-kit
npm test -w @worm-print-platform/canvas
npm test -w @worm-print-platform/mcp
npm run test -w @worm-print-platform/render
npm test -w @worm-print-platform/client
npm run test:pagination
npm run test:table-compat
npm run export:lab
```

Expected: 全部退出码 0。`final.md` 记录每条命令、退出码与总体结论。

- [ ] **Step 3: 对照规范逐条自检**

- [ ] 存量模板零迁移、HTML 逐字不变（A1）
- [ ] 叶子白名单与组合常量只有 core 一份
- [ ] 三层注册（defineElementPlugin + defineElementUI + 元素定义）
- [ ] 结构容量 3/3/4、路径两级上限、4 MiB 上限
- [ ] 深度固定、行列网格禁止 children
- [ ] `_loopItems` 序列化前删除
- [ ] 单元克重、字号分组、密度倍率、网格选中样式保持原样

- [ ] **Step 4: 提交**

```bash
git add README.md packages/core/README.md packages/canvas/README.md docs/superpowers/history/2026-12-14-container-nesting-unified
git commit -m "docs: 容器与嵌套能力文档与最终验收"
```


---

## 执行记录（临时 SDD 目录被清理后回填：docs/sdd 已不存在，此处为唯一记录）

| 任务 | 状态 | 提交 | 裁决/偏离 |
| --- | --- | --- | --- |
| Task 1 core 模型与容器类型 | 完成 | 见 feat/container-nesting-impl 分支历史 | |
| Task 2 core 能力注册表 | 完成 | 同上 | |
| Task 3 core 路径与放置规则 | 完成 | 同上 | 计划的 `as const` 路径与递归 `descend` 在 strict 下推断失败（TS2345/TS7022）；改注解 `ElementPath` 与 `const next: PathNode<E> | undefined`，行为不变 |
| Task 4 html 插件 | 完成 | 同上 | 插件源码真源在 marketplace/plugins，packages/echarts 不动 |
| Task 5 canvas 宿主与属性台 | 完成 | 同上 | |
| Task 6 canvas 渲染 | 完成 | 同上 | |
| Task 7 canvas 嵌套操作与插件 | 完成 | 同上 | |
| Task 8 canvas 结构属性与序列化 | 完成 | 同上 | 单元格 children 的 PT_KEYS 换算在 serialize 处做，避免 core 模型对 tableRows 深拷贝 |
| Task 9 contract 递归 schema | 完成 | fc97b33 | 计划 fixture 的 `paperSize: {width,height}` 与 schema 不符（枚举字符串），改 `'A4'`；ElementKindInfo 无 nested/title 字段，说明写进 notes |
| Task 10 语义校验与导入遍历 | 完成 | 193704a | 宿主判定看过 children 前一步是否为 cell；语义测试只取 level=error 防未知键 warning 假绿；网格用例需合法网格设置；findBlockedElementPaths 用「逐顶层元素调用 forEachNestedElement」既保索引路径又复用遍历器；forEachNestedElement 补 options 空值防护 |
| Task 11 MCP 递归寻址与结构字段保护 | 完成 | 0279eca | 计划的 ElementPath 不含顶层索引：沿用 Task 10 口径（顶层 `elements[i]` 前缀 + 嵌套段 id）。结构字段由 core `isStructureOptionField` 判为只读 |
| Task 12 store 嵌套选择与编辑作用域 | 完成 | 已提交 eff7771 | 计划的 `createStore`/`toJSON`/`pageElements` 不存在：用 `new DesignerStore()`、`getTemplateJson()`、内容区 `templateData.elements`；`parseElementPath` 不存在，测试用 `parseElementPathKey('l1/children:l2/itemTemplate:t1')` 构造 ElementPath；选择变更用 `emit(false)` 不置 dirty |
| Task 13 画布嵌套渲染与命中选择 | 完成 | 已提交 ea8a419 | `data-element-path` 为可读显示路径，另加 `data-element-path-key`（elementPathKey 机器格式）供命中解析；focus-restore 的 `${path}|${controlKey}` 生成点不存在（现有 data-focus-key 仅用于属性台搜索/字体等控件），故未改 focus-restore.ts；表格单元格子树通过 `renderNested` 回调注入，避免 table.ts 反向依赖 elements.ts |
| Task 14 嵌套编辑（更新、删除、复制粘贴） | 完成 | 已提交 14aad0a | 剪贴板保留 `RuntimeElement[]`，另加 `clipboardPath` 记录来源（未改成 payload 对象）；`paste()` 返回新插入子树的 `ElementPath | null`；测试用 `resolvePath` 代替不存在的 `store.toJSON/getElementById`，并补一条递归重生成子元素 id/组身份用例 |
| Task 15 表格结构操作守卫与选择重置 | 完成 | 已提交 eabb926 | 测试按仓库既有约定放 `__tests__\/table-grid.spec.ts` 与 `table-matrix.spec.ts`；新增 i18n 键 `table.nestedCellStructure`（三语 + locale-keys）；`unit-system.px-rule.test.ts` 中 table-matrix 幽灵边框豁免行号 593→605（代码位移）；另在 `table-props.ts` 合并/拆分按钮上，选区含子元素时禁用 |
| Task 16 嵌套拖放与表格转循环容器 | 完成 | 已提交 279048b | 落点路径直接在 `onDrop` 里从 `ev.target.closest('[data-element-path-key]')` 解析（未引入 dragover 的 `dropPath` 字段）；测试放在 `packages/canvas/src/core/__tests__/nested-drop.spec.ts` 与 `convert-loop.spec.ts`，走 store 层而非 DOM 拖拽模拟；循环项模板不含计划草图里的透明 rect（每列一个 text，itemTemplate 长度 = data 行列数）；新增 i18n 键 `table.convertLoop`（shell-* 三语 + locale-keys）；`table.spec.ts` 右键菜单顺序断言同步新增条目 |
| Task 17 容器插件 UI 与属性台作用域 | 完成 | 已提交 9194152 | 未扩展 `ElementUICanvasContext.renderChild`：嵌套子树已由 `elements.ts` 统一递归渲染，容器 UI 只出空壳；属性台作用域用 `resolveSelection()`/`nestedSelection`，自定义页签写回走 `updateElementAtPath`；内置容器不登记 core 插件 kind（避免素材台新增卡片），画布与页签按 `getElementUI(type)` 回落；循环行按真实 options 出，容量为只读提示；`renderProperty` 返回 DocumentFragment（契约只收单个节点） |
| Task 18 表格兼容验收能力 | 完成 | 已提交 4abab67 | 判据真源 `testing/plans/table-compat.md`；A1 基线由 63251d0 旧 core 构建产物生成（worktree 内构建后写入）；`references/table.md` 在本仓不存在故未登记，验收技能镜像无对应源码故未改镜像，`tasks.md` 按维护规则不记录已完成能力；harness 自带 `.gitignore` 忽略 `out/` 与 `reports/` |
| Task 19 历史模板基线全量回归 | 完成 | 已提交 0707a50 | A1 扩到 `demos/templates` 全部 10 个真实模板的 `pages[0]`，列表在 `corpus.mjs` 显式维护；证据 `docs/superpowers/history/2026-12-14-container-nesting-unified/table-compat.md` |
| Task 20 三端一致验收 | 完成 | 已提交 69f7eb9 | 发现并修复 `layoutContainer` 缺 `binding.bind`、生产管线绑定前未注册容器插件的真实缺陷；harness 文本表达式由 `{{name}}` 改为单大括号；designer 套件需 `WormPrintCanvas.registerAll()` 并复用本机 Chromium 1228；证据 `docs/superpowers/history/2026-12-14-container-nesting-unified/three-ends.md` |
| Task 21 文档收尾与最终全量验收 | 完成 | 已提交 b89e203 | 三份 README 补容器用途/禁止项/扩展方式；最终矩阵全部退出码 0，证据 `docs/superpowers/history/2026-12-14-container-nesting-unified/final.md` |
