// @vitest-environment happy-dom
// 属性台作用域：概览、直接子节点读写、内部布局隐藏、表格结构与跨层锁定。
import { beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '@worm-print-platform/core/i18n'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType, RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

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

function makeElement(id: string, type: string, options: Record<string, unknown>): RuntimeElement {
  return { id, type, options, printElementType: { type } } as unknown as RuntimeElement
}

function scopeStore() {
  const store = new DesignerStore()
  const deepText = makeElement('deep-text', 'text', { left: 2, top: 2, width: 20, height: 8, formatter: '深层文本' })
  const deep = makeElement('deep', 'div', {
    left: 5, top: 5, width: 80, height: 40, padding: 1, direction: 'column', gapX: 2,
    children: [deepText],
  })
  const plain = makeElement('plain', 'text', { left: 110, top: 10, width: 60, height: 20, formatter: '普通文本' })
  const box = makeElement('box', 'div', {
    left: 0, top: 0, width: 200, height: 100, padding: 0,
    children: [deep, plain],
  })
  const root = makeElement('root', 'div', { left: 0, top: 0, width: 200, height: 100, padding: 0, children: [box] })
  store.templateData = { ...store.templateData, elements: [root] }
  return {
    store,
    root,
    box,
    deep,
    deepText,
    plain,
    rootPath: { rootId: 'root', steps: [] } as ElementPath,
    boxPath: { rootId: 'root', steps: [{ relation: 'children', id: 'box' }] } as ElementPath,
    deepPath: { rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'deep' }] } as ElementPath,
    deepTextPath: {
      rootId: 'root',
      steps: [
        { relation: 'children', id: 'box' },
        { relation: 'children', id: 'deep' },
        { relation: 'children', id: 'deep-text' },
      ],
    } as ElementPath,
  }
}

function ctxOf(
  store: DesignerStore,
  scopePath: ElementPath | null,
  scopeRootPath: ElementPath | null,
  fired: Array<{ type: string; detail: unknown }> = [],
  repainted: { count: number } = { count: 0 },
): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => { repainted.count++ },
    fire: (type: string, detail?: unknown) => fired.push({ type, detail }),
    showHelp: true, isEdit: false, host: { fonts: [] },
    scopePath, scopeRootPath, drillPath: scopePath,
  }
}

function paint(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return host
}

function groupByTitle(host: HTMLElement, title: string): HTMLElement | null {
  return [...host.querySelectorAll<HTMLElement>('.property-group')]
    .find(g => g.querySelector('.group-title')?.textContent === title) ?? null
}

beforeEach(() => { stubStorage(); setLocale('zh-CN') })

describe('属性台作用域', () => {
  it('未选中直接子节点时显示作用域概览、尺寸与直接子节点列表，并隐藏页面属性页签', () => {
    const { store, boxPath, deepPath } = scopeStore()
    const repainted = { count: 0 }
    const ctx = ctxOf(store, boxPath, boxPath, [], repainted)
    const host = paint(ctx)
    const overview = host.querySelector<HTMLElement>('[data-scope-overview]')!
    expect(overview).not.toBeNull()
    expect(overview.textContent).toContain('作用域概览')
    expect(overview.textContent).toContain('200.0 × 100.0 mm')
    expect(overview.textContent).toContain('当前层直接子节点 2 项')
    // 根作用域隐藏「返回上级」，保留「退出编辑」
    expect(overview.querySelector('[data-scope-overview-up]')).toBeNull()
    expect(overview.querySelector('[data-scope-overview-exit]')).not.toBeNull()
    // 页面页签隐藏
    const tabs = [...host.querySelectorAll('.pd-tab')].map(n => n.textContent)
    expect(tabs).toContain('元素属性')
    expect(tabs).not.toContain('页面属性')
    // 点击直接子节点将其设为当前选区
    const items = overview.querySelectorAll<HTMLButtonElement>('[data-scope-child-item]')
    expect(items).toHaveLength(2)
    expect(items[0]!.dataset.scopeChildItem).toBe(elementPathKey(deepPath))
    items[0]!.click()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(deepPath))
    expect(repainted.count).toBe(1)
  })

  it('概览直接子节点按标题优先、其次 id 命名，并保留类型与子项数', () => {
    const { store, boxPath, deep, plain } = scopeStore()
    deep.options.title = '深层容器'
    const host = paint(ctxOf(store, boxPath, boxPath))
    const items = [...host.querySelectorAll<HTMLElement>('[data-scope-child-item]')]
    expect(items.map(item => item.querySelector('.scope-child-item-name')?.textContent))
      .toEqual(['深层容器', plain.id])
    const metas = items.map(item => item.querySelector('.scope-child-item-type')?.textContent)
    expect(metas[0]).toContain('布局容器')
    expect(metas[0]).toContain('1 子项')
    expect(metas[1]).toContain('叶节点')
  })

  it('当前作用域是布局容器时，概览直接提供排布方向、列数与间距调整', () => {
    const { store, boxPath } = scopeStore()
    const host = paint(ctxOf(store, boxPath, boxPath))
    const layout = groupByTitle(host, '布局容器设置')!
    expect(layout).not.toBeNull()
    const direction = layout.querySelector<HTMLSelectElement>('[data-scope-layout-control="direction"] select')!
    expect(direction).not.toBeNull()
    const deepPath: ElementPath = { rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'deep' }] }
    const plainPath: ElementPath = { rootId: 'root', steps: [{ relation: 'children', id: 'box' }, { relation: 'children', id: 'plain' }] }
    // 默认横向：第二项排在第一项右侧（80 + 默认 gapX 1）
    expect(store.resolveNestedDisplayBox(plainPath)).toMatchObject({ left: 81, top: 0 })
    direction.value = 'column'
    direction.dispatchEvent(new Event('change'))
    expect(store.resolvePath(boxPath)!.element.options.direction).toBe('column')
    // 改向后同一份槽位算法立即给出纵向堆叠：第二项回到 left=0、top=第一项高度
    expect(store.resolveNestedDisplayBox(plainPath)).toMatchObject({ left: 0, top: 40 })
    const gapY = layout.querySelector<HTMLInputElement>('[data-scope-layout-control="gap-y"] input')!
    expect(gapY).not.toBeNull()
    const current = Number(gapY.value || 0)
    gapY.value = String(current + 2)
    gapY.dispatchEvent(new Event('change'))
    expect(store.resolvePath(boxPath)!.element.options.gapY).toBeCloseTo(current + 2, 5)
    // 间距调整必须进入舞台几何：第二项下移且与第一项不重叠
    const deep = store.resolveNestedDisplayBox(deepPath)
    const plain = store.resolveNestedDisplayBox(plainPath)
    expect(plain.top).toBeCloseTo(deep.top + deep.height + current + 2, 5)
    expect(plain.top).toBeGreaterThanOrEqual(deep.top + deep.height)
  })

  it('非根作用域概览显示返回上级按钮', () => {
    const { store, rootPath, boxPath } = scopeStore()
    const ctx = ctxOf(store, boxPath, rootPath)
    const host = paint(ctx)
    const up = host.querySelector<HTMLButtonElement>('[data-scope-overview-up]')!
    expect(up).not.toBeNull()
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx2 = ctxOf(store, boxPath, rootPath, fired)
    paint(ctx2).querySelector<HTMLButtonElement>('[data-scope-overview-up]')!.click()
    expect(fired.at(-1)?.type).toBe('drill-up')
  })

  it('选中直接子容器：隐藏子元素增删与内部布局项，仅保留 padding，并给出进入按钮', () => {
    const { store, boxPath, deepPath } = scopeStore()
    store.setNestedSelection(deepPath)
    const fired: Array<{ type: string; detail: unknown }> = []
    const ctx = ctxOf(store, boxPath, boxPath, fired)
    const host = paint(ctx)
    const layout = groupByTitle(host, '布局容器设置')!
    expect(layout).not.toBeNull()
    expect(layout.textContent).toContain('内边距 (mm)')
    expect(layout.textContent).not.toContain('排列方向')
    expect(layout.textContent).not.toContain('横向间距 (mm)')
    expect(host.querySelectorAll('.container-child-row')).toHaveLength(0)
    expect(host.textContent).toContain('进入该容器后才能编辑其内部子元素')
    const enter = host.querySelector<HTMLButtonElement>('[data-scope-enter]')!
    expect(enter).not.toBeNull()
    expect(enter.disabled).toBe(false)
    enter.click()
    const last = fired.at(-1)
    expect(last?.type).toBe('drill-open')
    expect((last?.detail as { pathKey?: string })?.pathKey).toBe(elementPathKey(deepPath))
  })

  it('选中锁定的直接子容器时进入按钮禁用', () => {
    const { store, boxPath, deepPath, deep } = scopeStore()
    deep.options.locked = true
    store.setNestedSelection(deepPath)
    const host = paint(ctxOf(store, boxPath, boxPath))
    const enter = host.querySelector<HTMLButtonElement>('[data-scope-enter]')!
    expect(enter.disabled).toBe(false)
    expect(enter.getAttribute('aria-disabled')).toBe('true')
    expect(enter.title).toContain('锁定')
  })

  it('选中直接子节点时不注入聚焦摘要，真实属性分组直接渲染', () => {
    const { store, boxPath, deepPath } = scopeStore()
    store.setNestedSelection(deepPath)
    const host = paint(ctxOf(store, boxPath, boxPath))
    expect(host.querySelector('[data-scope-focus]')).toBeNull()
    expect(host.textContent).not.toContain('当前直接子节点')
    expect(host.textContent).not.toContain('取消选中')
    // 真实通用属性分组仍在（位置与尺寸网格、内容分组），且进入入口全台唯一
    expect(host.querySelector('.position-grid')).not.toBeNull()
    expect(host.querySelectorAll('[data-scope-enter]')).toHaveLength(1)
  })

  it('选中叶节点时没有进入按钮，也不注入摘要', () => {
    const { store, boxPath, deepPath, deepTextPath } = scopeStore()
    store.setNestedSelection(deepTextPath)
    const host = paint(ctxOf(store, deepPath, boxPath))
    expect(host.querySelector('[data-scope-enter]')).toBeNull()
    expect(host.querySelector('[data-scope-focus]')).toBeNull()
    expect(host.querySelector('.position-grid')).not.toBeNull()
  })

  it('nestedSelection 指向更深层节点时不渲染可写控件，回落作用域概览', () => {
    const { store, boxPath, deepTextPath } = scopeStore()
    store.setNestedSelection(deepTextPath)
    const host = paint(ctxOf(store, boxPath, boxPath))
    expect(host.querySelector('[data-scope-overview]')).not.toBeNull()
    expect(host.querySelector('.position-grid')).toBeNull()
  })

  it('选中流式布局直接子节点时展示计算后的位置尺寸，并禁用无效的 X/Y 与宽度输入', () => {
    const { store, box, boxPath, deepPath } = scopeStore()
    box.options.direction = 'column'
    box.options.gapX = 1
    box.options.gapY = 2
    store.setNestedSelection(deepPath)
    const host = paint(ctxOf(store, boxPath, boxPath))
    const grid = host.querySelector<HTMLElement>('.position-grid')!
    const fields = Array.from(grid.querySelectorAll<HTMLElement>('.pd-field'))
    const byLabel = (prefix: string) =>
      fields.find(field => field.querySelector('.pd-label')?.textContent?.trim().startsWith(prefix))!
    expect(byLabel('X').querySelector<HTMLInputElement>('input')!.disabled).toBe(true)
    expect(byLabel('Y').querySelector<HTMLInputElement>('input')!.disabled).toBe(true)
    // 计算槽位保留一位小数：5.5 不能被默认 1mm 步进取整成 6
    expect(byLabel('X').querySelector<HTMLInputElement>('input')!.value).toBe('0.0')
    expect(byLabel('Y').querySelector<HTMLInputElement>('input')!.value).toBe('0.0')
    expect(byLabel('W').querySelector<HTMLInputElement>('input')!.disabled).toBe(true)
    expect(byLabel('W').querySelector<HTMLInputElement>('input')!.value).toBe('200.0')
    expect(byLabel('H').querySelector<HTMLInputElement>('input')!.disabled).toBe(false)
    expect(byLabel('H').querySelector<HTMLInputElement>('input')!.value).toBe('40.0')
    expect(host.textContent).toContain('流式布局')
  })

  it('横向自由流式开放宽度，固定列数时宽度随布局能力同步禁用', () => {
    const { store, box, boxPath, deepPath } = scopeStore()
    box.options.direction = 'row'
    box.options.columns = 0
    store.setNestedSelection(deepPath)
    const ctx = ctxOf(store, boxPath, boxPath)
    const widthInput = (host: HTMLElement) => Array.from(host.querySelectorAll<HTMLElement>('.position-grid .pd-field'))
      .find(f => f.querySelector('.pd-label')?.textContent?.trim().startsWith('W'))!
      .querySelector<HTMLInputElement>('input')!
    expect(widthInput(paint(ctx)).disabled).toBe(false)
    // 固定列数：槽位宽度由父内容宽度分配，属性台同步禁用
    ;(box.options as unknown as Record<string, unknown>).columns = 2
    expect(widthInput(paint(ctx)).disabled).toBe(true)
  })

  it('自由布局下直接子节点回显有效几何，自动轴有提示并可恢复自动', () => {
    const store = new DesignerStore()
    const innerText = makeElement('inner-text', 'text', { left: 1, top: 1, width: 10, height: 4, formatter: '格内文本' })
    const inner = makeElement('inner', 'div', {
      left: 0, top: 0, width: 0, height: 0, padding: 0, direction: 'column', children: [innerText],
    })
    const table = makeElement('table1', 'table', {
      left: 0, top: 0, width: 100, height: 30, tableColWidths: [40, 60],
      tableRows: [{ id: 'r0', type: 'data', height: 12, cells: [{ id: 'c0', formatter: '{no}' }, { id: 'c1', formatter: '', children: [inner] }] }],
    })
    store.templateData = { ...store.templateData, elements: [table] }
    const cellPath: ElementPath = { rootId: 'table1', steps: [{ relation: 'cell', row: 0, column: 1 }] }
    const innerPath: ElementPath = {
      rootId: 'table1',
      steps: [{ relation: 'cell', row: 0, column: 1 }, { relation: 'children', id: 'inner' }],
    }
    store.setNestedSelection(innerPath)
    const host = paint(ctxOf(store, cellPath, cellPath))
    const box = store.resolveNestedDisplayBox(innerPath)
    // 模型宽高为 0，但有效几何已从单元格内容盒继承：H 不得显示 0
    expect(box.width).toBeGreaterThan(0)
    expect(box.height).toBeGreaterThan(0)
    const field = (host: HTMLElement, prefix: string) => Array.from(host.querySelectorAll<HTMLElement>('.position-grid .pd-field'))
      .find(f => f.querySelector('.pd-label')?.textContent?.trim().startsWith(prefix))!
    const input = (prefix: string) => field(host, prefix).querySelector<HTMLInputElement>('input')!
    expect(input('X').value).toBe(box.left.toFixed(1))
    expect(input('Y').value).toBe(box.top.toFixed(1))
    expect(input('W').value).toBe(box.width.toFixed(1))
    expect(input('H').value).toBe(box.height.toFixed(1))
    expect(input('H').disabled).toBe(false)
    // 自动轴单独标注；宽高为 0 时本就是自动，不渲染恢复按钮
    expect(host.textContent).toContain('自动：W/H')
    expect(field(host, 'H').querySelector('.pd-reset-btn')).toBeNull()
    // 输入 0 即恢复自动语义
    const h = input('H')
    h.value = '9'
    h.dispatchEvent(new Event('change'))
    expect(store.resolvePath(innerPath)!.element.options.height).toBe(9)
    h.value = '0'
    h.dispatchEvent(new Event('change'))
    expect(store.resolvePath(innerPath)!.element.options.height).toBe(0)
    // 显式值（>0）时提供「恢复自动」按钮，点击写回 0，且可撤销
    store.updateElementAtPath(innerPath, { height: 9 })
    const host2 = paint(ctxOf(store, cellPath, cellPath))
    expect(field(host2, 'H').querySelector<HTMLInputElement>('input')!.value).toBe('9.0')
    expect(host2.textContent).not.toContain('W/H')
    const restore = host2.querySelector<HTMLButtonElement>('.pd-reset-btn[aria-label*="恢复自动"]')!
    expect(restore).not.toBeNull()
    restore.click()
    expect(store.resolvePath(innerPath)!.element.options.height).toBe(0)
    store.undo()
    expect(store.resolvePath(innerPath)!.element.options.height).toBe(9)
  })

  it('舞台直接子节点为表格时隐藏行/列/单元格/表格设置/分页等结构分组', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10,
      tableColWidths: [40],
      tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [{ id: 'c0', formatter: '{no}', children: [] }] }],
    })
    const root = makeElement('root', 'div', {
      left: 0, top: 0, width: 200, height: 100, padding: 0, children: [table],
    })
    store.templateData = { ...store.templateData, elements: [root] }
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const scope: ElementPath = { rootId: 'root', steps: [] }
    const tablePath: ElementPath = { rootId: 'root', steps: [{ relation: 'children', id: table.id }] }
    store.setNestedSelection(tablePath)
    const host = paint(ctxOf(store, scope, scope))
    expect(groupByTitle(host, '表格设置')).toBeNull()
    expect(groupByTitle(host, '行属性')).toBeNull()
    expect(groupByTitle(host, '分页')).toBeNull()
    // 表格自身仍可编辑位置尺寸
    expect(host.querySelector('.position-grid')).not.toBeNull()
  })
})

describe('属性台：单元格首个布局容器入口', () => {
  function tableCase() {
    const store = new DesignerStore()
    const table = store.addElement('table', { left: 5, top: 5 })
    store.selectOne(table.id)
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    return { store, table, cell: (table.options.tableRows ?? [])[0]!.cells[0]! as unknown as Record<string, unknown> }
  }

  it('空单元格：主/次按钮都可执行并派发同一套动作', () => {
    const { store } = tableCase()
    const fired: Array<{ type: string; detail: unknown }> = []
    const host = paint(ctxOf(store, null, null, fired))
    const add = host.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!
    const enter = host.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')!
    expect(add.getAttribute('aria-disabled')).toBe('false')
    expect(enter.getAttribute('aria-disabled')).toBe('false')
    expect(add.hasAttribute('disabled')).toBe(false)
    const cellPath = store.selectedTableCellPath()!
    add.click()
    enter.click()
    expect(fired).toEqual([
      { type: 'cell-add-layout-container', detail: cellPath },
      { type: 'cell-enter-layout', detail: cellPath },
    ])
  })

  it('已有 div：主按钮 aria-disabled 并带原因，次按钮仍可执行', () => {
    const { store, table } = tableCase()
    store.addLayoutContainerToCell(store.selectedTableCellPath()!)
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const host = paint(ctxOf(store, null, null))
    const add = host.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!
    const enter = host.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')!
    expect(add.getAttribute('aria-disabled')).toBe('true')
    expect(add.title).toBe('单元格内只允许 1 个铺满内容盒的布局容器，请在布局容器内添加子布局容器。')
    expect(enter.getAttribute('aria-disabled')).toBe('false')
  })

  it('多选、锁定表格与合并从属格：按钮禁用并说明原因', () => {
    {
      const { store, table } = tableCase()
      store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 1 })
      const host = paint(ctxOf(store, null, null))
      expect(host.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!.title).toBe('请只选择一个单元格。')
    }
    {
      const { store, table } = tableCase()
      table.options.locked = true
      const host = paint(ctxOf(store, null, null))
      expect(host.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!.title).toBe('单元格已锁定，仅可选中查看。')
      expect(host.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')!.title).toBe('单元格已锁定，仅可选中查看。')
    }
    {
      const { store, cell } = tableCase()
      cell.merged = true
      const host = paint(ctxOf(store, null, null))
      expect(host.querySelector<HTMLButtonElement>('[data-add-cell-layout]')!.title).toBe('合并从属单元格不支持，请编辑主单元格。')
    }
  })
})
