// @vitest-environment happy-dom
// 单元格作用域真实入口：画布命中嵌套子元素、属性台按钮、图层树双击三条路径都能进入所属单元格。
// 命中一律打在 [data-el-id] 的真实嵌套节点上，不向 td 人工派发事件。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import type { DesignerStore } from '../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

/** happy-dom 该版本未实现 Storage：面板折叠态读写需要 localStorage */
function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, String(v)) },
      removeItem: (k: string) => { map.delete(k) },
      clear: () => map.clear(),
    },
  })
}

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function settle() {
  await frame(); await frame()
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { el, root: el.shadowRoot!, store }
}

/** 真实表格单元格夹具：单元格 children = [行容器 div → 区块 cell → 嵌套文本]。 */
async function mountCellFixture() {
  const { el, root, store } = await mountDesigner()
  const table = store.addElement('table' as ElementType, { left: 10, top: 10, width: 100, height: 30 })
  const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
  const row = store.addNestedElement(cellPath, { type: 'div' as never })!
  const rowPath: ElementPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: row.id }] }
  const block = store.addNestedElement(rowPath, { type: 'cell' as never })!
  const blockPath: ElementPath = { rootId: table.id, steps: [...rowPath.steps, { relation: 'children', id: block.id }] }
  const nested = store.addNestedElement(blockPath, { type: 'text' })!
  const nestedPath: ElementPath = { rootId: table.id, steps: [...blockPath.steps, { relation: 'children', id: nested.id }] }
  await settle()
  return { el, root, store, table, cellPath, rowPath, blockPath, nestedPath, row, block, nested }
}

function mouseDownOn(node: HTMLElement, timeStamp: number, x = 20, y = 20) {
  const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
  node.dispatchEvent(ev)
  const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(up, 'timeStamp', { value: timeStamp })
  window.dispatchEvent(up)
}

/** 真实双击节奏：两击之间等一帧并重新取节点（第一击会触发整树重绘）。 */
async function doubleTap(root: ShadowRoot, selector: string, timeStamp: number) {
  for (let i = 0; i < 2; i++) {
    await frame()
    const node = root.querySelector<HTMLElement>(selector)
    if (!node) throw new Error(`节点不存在: ${selector}`)
    mouseDownOn(node, timeStamp + i * 50)
  }
  await settle()
}

async function openLayersTab(root: ShadowRoot) {
  const tabs = root.querySelectorAll<HTMLButtonElement>('.left-tabs .pd-tab')
  tabs[tabs.length - 1]!.click()
  await settle()
}

async function expandLayer(root: ShadowRoot, id: string) {
  const button = root.querySelector<HTMLButtonElement>(`[data-layer-id="${id}"] [data-layer-expand]`)
  if (!button) throw new Error(`图层不可展开: ${id}`)
  button.click()
  await settle()
}

function internals(el: PrintDesignerElement) {
  return el as unknown as { drillPath: ElementPath | null }
}

function scopeKey(el: PrintDesignerElement): string | null {
  const path = internals(el).drillPath
  return path ? elementPathKey(path) : null
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })
afterEach(() => document.body.replaceChildren())

describe('表格单元格作用域真实入口', () => {
  it('双击单元格内的嵌套子元素时进入所属单元格作用域', async () => {
    const { root, el, store, cellPath, nestedPath, nested } = await mountCellFixture()
    await doubleTap(root, `.canvas-area [data-el-id="${nested.id}"]`, 1000)

    expect(scopeKey(el)).toBe(elementPathKey(cellPath))
    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(root.querySelector('.canvas-area .hiprint-printPaper')).toBeNull()
    expect(store.nestedSelection).toBeNull()

    // 舞台只承载该单元格的直接子节点
    const childKeys = Array.from(root.querySelectorAll<HTMLElement>('.scope-child-box'))
      .map(node => node.dataset.elementPathKey)
    expect(childKeys).toEqual(store.scopeDirectChildPaths(cellPath).map(path => elementPathKey(path)))
    // 更深层嵌套文本不获得独立交互路径键（静态预览）
    expect(root.querySelector(`.scope-stage [data-element-path-key="${elementPathKey(nestedPath)}"]`)).toBeNull()
  })

  it('整页单击单元格内嵌套子元素：直接选中所属单元格而非整表根', async () => {
    const { root, el, store, cellPath, table, nested } = await mountCellFixture()
    const node = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${nested.id}"]`)!
    mouseDownOn(node, 600)
    await settle()

    expect(internals(el).drillPath).toBeNull()
    expect(root.querySelector('.scope-stage')).toBeNull()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(cellPath))
    expect(store.selectedTableCell).toEqual({ tableId: table.id, row: 0, column: 0 })
    expect(store.tableSelection).toEqual({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    expect([...store.selectedIds]).toEqual([table.id])
    const tds = root.querySelectorAll<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)
    expect(tds[0]!.classList.contains('cell-selected')).toBe(true)
    expect(root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!.classList.contains('selected')).toBe(false)
  })

  it('整页选中带布局容器的单元格后，单击同表普通单元格可直接切换选区', async () => {
    const { root, el, store, cellPath, table, nested } = await mountCellFixture()
    mouseDownOn(root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${nested.id}"]`)!, 600)
    await settle()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(cellPath))

    // 同一格空白处：保持只选中当前格，不冲掉 cell-only 选区
    mouseDownOn(root.querySelectorAll<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)[0]!, 700)
    await settle()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey(cellPath))
    expect(root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!.classList.contains('selected')).toBe(false)

    // 同表普通单元格：首击即切换选区，不触发表达式弹窗
    mouseDownOn(root.querySelectorAll<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)[1]!, 800)
    await settle()
    expect(internals(el).drillPath).toBeNull()
    expect(store.nestedSelection).toBeNull()
    expect(store.tableSelection).toEqual({ elementId: table.id, r1: 0, c1: 1, r2: 0, c2: 1 })
    expect(root.querySelector('.pd-dialog-overlay')).toBeNull()
    const tds = root.querySelectorAll<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)
    expect(tds[0]!.classList.contains('cell-selected')).toBe(false)
    expect(tds[1]!.classList.contains('cell-selected')).toBe(true)
  })

  it('选中含嵌套子元素的单元格后，属性台按钮可进入作用域', async () => {
    const { root, el, store, cellPath } = await mountCellFixture()
    store.setNestedSelection(cellPath)
    await settle()

    const button = root.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')
    expect(button).not.toBeNull()
    button!.click()
    await settle()

    expect(scopeKey(el)).toBe(elementPathKey(cellPath))
    expect(root.querySelector('.scope-stage')).not.toBeNull()
  })

  it('未进入作用域时双击图层树中的表格单元格行可进入其作用域', async () => {
    const { root, el, table } = await mountCellFixture()
    await openLayersTab(root)
    await expandLayer(root, table.id)

    expect(root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')).not.toBeNull()
    await doubleTap(root, '[data-layer-type="table-cell"]', 2000)

    expect(root.querySelector('.scope-stage')).not.toBeNull()
    expect(internals(el).drillPath).not.toBeNull()
  })
})
