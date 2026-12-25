// @vitest-environment happy-dom
// 嵌套表格属性台：分组复用、嵌套路径写回、原子提示、活动预览实例与选区隔离。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale, t } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

const ctxTarget: Record<string, unknown> = { measureText: (s: unknown) => ({ width: String(s).length * 8 }) }
const noopCtx: Record<string, unknown> = new Proxy(ctxTarget, {
  get: (target, prop) => (prop in target ? target[prop as string] : () => noopCtx),
  set: () => true,
})
;(HTMLCanvasElement.prototype as unknown as { getContext: (t: string) => unknown }).getContext = () => noopCtx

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

const TABLE_PATH: ElementPath = { rootId: 'outer-div', steps: [{ relation: 'children', id: 'nested-table' }] }
const CELL_PATH: ElementPath = { rootId: 'outer-div', steps: [...TABLE_PATH.steps, { relation: 'cell', row: 1, column: 0 }] }

function nestedTableOptions(overrides: Record<string, unknown> = {}) {
  return {
    left: 0, top: 0, width: 70, height: 20,
    tableColWidths: [40, 30],
    tableDefaultFontSize: 10,
    tableRows: [
      { id: 'h', type: 'header', height: 6, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '数量' }] },
      { id: 'd', type: 'data', height: 6, cells: [{ id: 'd0', formatter: '{title}' }, { id: 'd1', formatter: '{code}' }] },
    ] as TableRow[],
    ...overrides,
  }
}

function makeStore(divOptions: Record<string, unknown> = {}, tableOptions: Record<string, unknown> = {}) {
  const store = new DesignerStore()
  const div = store.addElement('div' as ElementType, {
    left: 10, top: 10, width: 160, height: 60,
    ...divOptions,
  } as never)
  div.id = 'outer-div'
  const table = {
    id: 'nested-table',
    printElementType: { type: 'table', title: '表格' },
    options: nestedTableOptions(tableOptions),
  } as RuntimeElement
  ;(div.options as unknown as { children: RuntimeElement[] }).children = [table]
  return { store, div, table }
}

function ctxOf(store: DesignerStore, fire: (action: string, arg?: unknown) => void = () => {}): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire, showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

function paintPanel(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  document.body.appendChild(host)
  render(renderPropertyPanel(ctx), host)
  return host
}

const titles = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('.group-title')].map(n => n.textContent ?? '')
const groupOf = (host: HTMLElement, title: string): HTMLElement | undefined =>
  [...host.querySelectorAll<HTMLElement>('.property-group')].find(g => g.querySelector('.group-title')?.textContent === title)

function switchByLabel(host: HTMLElement, label: string): HTMLInputElement {
  const field = [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => f.querySelector('.pd-label-t')?.textContent === label)
  const input = field?.querySelector<HTMLInputElement>('input.pd-switch')
  if (!input) throw new Error(`找不到开关: ${label}`)
  return input
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { root: el.shadowRoot!, store, el }
}

function templateWithLoopTable(divOverrides: Record<string, unknown> = {}) {
  return {
    paperSize: 'A4', orientation: 'portrait', unit: 'mm',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [{
      id: 'outer-div', type: 'div', printElementType: { type: 'div', title: '布局容器' },
      options: {
        left: 10, top: 10, width: 160, height: 60,
        dataSource: '{groups}', paginationMode: 'dynamic',
        children: [{
          id: 'nested-table', type: 'table', printElementType: { type: 'table', title: '表格' },
          options: nestedTableOptions({ dataSource: '{lines}' }),
        }],
        ...divOverrides,
      },
    }],
  } as never
}

function click(node: HTMLElement, x = 20, y = 20, timeStamp = 1000) {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(down, 'timeStamp', { value: timeStamp })
  node.dispatchEvent(down)
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
}

async function loadAndPaint(store: DesignerStore, template: unknown) {
  store.loadTemplate(template as never)
  store.emit()
  await frame()
  await frame()
}

beforeEach(() => {
  setLocale('zh-CN')
  stubStorage()
  Object.defineProperty(window, 'alert', { configurable: true, value: () => {} })
})
afterEach(() => document.body.replaceChildren())

describe('嵌套表格属性台分组与嵌套路径写回', () => {
  it('选中嵌套表格时复用表格分组，分页开关写回嵌套路径并记历史', () => {
    const { store } = makeStore({ paginationMode: 'dynamic' })
    store.setNestedSelection(TABLE_PATH)
    const ctx = ctxOf(store)
    const host = paintPanel(ctx)
    expect(titles(host)).toContain('表格设置')
    expect(titles(host)).toContain('分页配置')
    const before = (store as unknown as { undoStack: unknown[] }).undoStack.length
    const sw = switchByLabel(host, '启用分页')
    expect(sw.checked).toBe(true)
    sw.checked = false
    sw.dispatchEvent(new Event('change', { bubbles: true }))
    const nested = store.resolvePath(TABLE_PATH)!.element
    expect((nested.options.tablePagination as { enabled?: boolean } | undefined)?.enabled).toBe(false)
    expect(store.elements.filter(e => e.printElementType.type === 'table')).toHaveLength(0)
    expect((store as unknown as { undoStack: unknown[] }).undoStack.length).toBeGreaterThan(before)
    store.undo()
    expect((store.resolvePath(TABLE_PATH)!.element.options.tablePagination as { enabled?: boolean } | undefined)?.enabled).toBeUndefined()
  })

  it('表格设置与单元格/行属性写回嵌套路径，撤销可恢复', () => {
    const { store } = makeStore({ paginationMode: 'dynamic' })
    store.setNestedSelection(CELL_PATH)
    const ctx = ctxOf(store)
    const host = paintPanel(ctx)
    expect(titles(host)).toContain('单元格')
    expect(titles(host)).toContain('行属性')
    const bindingField = [...host.querySelectorAll<HTMLElement>('.pd-field')]
      .find(f => f.querySelector('input.pd-input'))?.querySelector<HTMLInputElement>('input.pd-input')
    expect(bindingField).toBeTruthy()
    expect(bindingField!.value).toBe('{title}')
    bindingField!.value = '{newTitle}'
    bindingField!.dispatchEvent(new Event('change', { bubbles: true }))
    const cell = (store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.cells[0] as { formatter: string })
    expect(cell.formatter).toBe('{newTitle}')
    store.undo()
    expect((store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.cells[0] as { formatter: string }).formatter).toBe('{title}')
  })

  it('行高与表格默认字号写回嵌套路径并记历史', () => {
    const { store } = makeStore({ paginationMode: 'dynamic' })
    store.setNestedSelection(CELL_PATH)
    const host = paintPanel(ctxOf(store))
    const rowHeight = groupOf(host, '行属性')!.querySelector<HTMLInputElement>('input.pd-step-input')!
    expect(rowHeight.value).toBe('6')
    rowHeight.value = '9'
    rowHeight.dispatchEvent(new Event('change', { bubbles: true }))
    expect(store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.height).toBe(9)
    const fontSize = groupOf(host, '表格设置')!.querySelector<HTMLInputElement>('input.pd-step-input')!
    expect(fontSize.value).toBe('10')
    fontSize.value = '12'
    fontSize.dispatchEvent(new Event('change', { bubbles: true }))
    expect(store.resolvePath(TABLE_PATH)!.element.options.tableDefaultFontSize).toBe(12)
    store.undo()
    expect(store.resolvePath(TABLE_PATH)!.element.options.tableDefaultFontSize).toBe(10)
    store.undo()
    expect(store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.height).toBe(6)
  })

  it('属性台单元格双击表达式入口携带嵌套路径', () => {
    const { store } = makeStore({ paginationMode: 'dynamic' })
    store.setNestedSelection(CELL_PATH)
    const fire = vi.fn()
    const host = paintPanel(ctxOf(store, fire))
    const cellGroup = groupOf(host, '单元格')!
    const input = [...cellGroup.querySelectorAll<HTMLInputElement>('input.pd-input')]
      .find(i => i.value === '{title}')
    expect(input).toBeTruthy()
    input!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(fire).toHaveBeenCalledWith('table-cell-dblclick', expect.objectContaining({
      elementId: 'nested-table', r: 1, c: 0,
      path: expect.objectContaining({ rootId: 'outer-div' }),
    }))
  })
})

describe('嵌套表格原子场景提示', () => {
  it('固定容器与关闭分页的非网格表格显示 i18n 原子提示', () => {
    const fixed = makeStore({ paginationMode: 'fixed' })
    fixed.store.setNestedSelection(TABLE_PATH)
    const host1 = paintPanel(ctxOf(fixed.store))
    expect(host1.textContent).toContain(t('nested-table.atomic-hint'))
    host1.remove()

    const disabled = makeStore({ paginationMode: 'dynamic' }, { tablePagination: { enabled: false } })
    disabled.store.setNestedSelection(TABLE_PATH)
    const host2 = paintPanel(ctxOf(disabled.store))
    expect(host2.textContent).toContain(t('nested-table.atomic-hint'))
    host2.remove()
  })

  it('页面顶层动态容器且分页开启时不显示原子提示', () => {
    const { store } = makeStore({ paginationMode: 'dynamic' })
    store.setNestedSelection(TABLE_PATH)
    const host = paintPanel(ctxOf(store))
    expect(host.textContent).not.toContain(t('nested-table.atomic-hint'))
  })
})

describe('循环预览活动实例与选区隔离', () => {
  it('点击非活动实例切换活动键并隔离单元格选区与路径键，双击写回模板路径', async () => {
    const { root, store, el } = await mountDesigner()
    await loadAndPaint(store, templateWithLoopTable())
    store.fields = []
    el.designData = [
      { groups: [
        { title: '第一组', code: 'A1', lines: [{ title: 'A1', code: 'A1' }] },
        { title: '第二组', code: 'B1', lines: [{ title: 'B1', code: 'B1' }] },
      ] },
    ]
    store.emit()
    await frame()
    await frame()
    const tables = () => [...root.querySelectorAll<HTMLElement>('[data-el-id="nested-table"]')]
    expect(tables()).toHaveLength(2)
    const firstCell = () => root.querySelector<HTMLElement>('[data-element-path-key="outer-div/children:nested-table/cell:1:0"]')!
    expect(firstCell()).not.toBeNull()
    // 默认活动实例为第 1 项，点击第 2 个实例切换活动键
    const secondTd = tables()[1]!.querySelector<HTMLElement>('tbody tr:nth-child(2) td:first-child')!
    click(secondTd)
    await frame()
    await frame()
    expect(store.activePreviewBlockKey).toContain('#1')
    expect(tables()[0]!.querySelector('[data-element-path-key]')).toBeNull()
    expect(tables()[1]!.querySelector('[data-element-path-key]')).not.toBeNull()
    expect(tables()[0]!.querySelector('.cell-selected')).toBeNull()
    expect(tables()[1]!.querySelector('.cell-selected')).toBeNull()

    // 在第 2 个实例上选单元格：仅活动实例高亮，previewKey 记录活动键
    click(tables()[1]!.querySelector<HTMLElement>('tbody tr:nth-child(2) td:first-child')!)
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe('outer-div/children:nested-table/cell:1:0')
    expect(store.tableSelection?.previewKey).toBe(store.activePreviewBlockKey)
    expect(tables()[0]!.querySelector('.cell-selected')).toBeNull()
    expect(tables()[1]!.querySelector('.cell-selected')).not.toBeNull()

    // 双击活动实例的单元格编辑：写回模板路径
    const activeCell = tables()[1]!.querySelector<HTMLElement>('[data-element-path-key="outer-div/children:nested-table/cell:1:0"]')!
    click(activeCell, 20, 20, 2000)
    click(activeCell, 20, 20, 2050)
    await frame()
    await frame()
    const textarea = root.querySelector<HTMLTextAreaElement>('.ee-textarea')
    expect(textarea).not.toBeNull()
    textarea!.value = '{edited}'
    textarea!.dispatchEvent(new Event('input', { bubbles: true }))
    const apply = [...root.querySelectorAll<HTMLElement>('.pd-dialog-footer .pd-button')]
      .find(b => b.textContent === '确定')!
    apply.click()
    await frame()
    await frame()
    expect((store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.cells[0] as { formatter?: string }).formatter).toBe('{edited}')
    expect(store.getTemplateJson()).toContain('{edited}')
    expect(store.getTemplateJson()).not.toContain('__previewInstance')

    // 撤销后活动键与选区自洽，默认回到第 1 个实例
    store.undo()
    await frame()
    await frame()
    expect(store.activePreviewBlockKey).toBeNull()
    expect(store.tableSelection).toBeNull()
    expect((store.resolvePath(TABLE_PATH)!.element.options.tableRows![1]!.cells[0] as { formatter?: string }).formatter).toBe('{title}')
    expect(tables()[0]!.querySelector('[data-element-path-key]')).not.toBeNull()
    expect(tables()[1]!.querySelector('[data-element-path-key]')).toBeNull()
  })
})
