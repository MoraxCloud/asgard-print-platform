// @vitest-environment happy-dom
// 画布嵌套渲染与命中选择：路径 dataset、嵌套子树递归、mousedown 写入 nestedSelection、表格单元格子树。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { mmToPx } from '@worm-print-platform/core/designer'
import type { ElementType, RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { render, h } from '../../core/h'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'
import { renderTable } from '../table'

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

/** repaint 走 requestAnimationFrame，断言前先等一帧 */
function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { root: el.shadowRoot!, store }
}

/** 读取设计器私有运行态中的当前作用域路径。 */
function drillPathOf(root: ShadowRoot): ElementPath | null {
  return (root.host as unknown as { drillPath: ElementPath | null }).drillPath
}

async function openLayersTab(root: ShadowRoot) {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
  tabs[2]!.click()
  await frame()
}

// l1(区块) > l2(区块) > t1(文本)：两层区块嵌套。
// 经 addElement 构造以保证运行时 printElementType 完整，再把子元素从顶层池挪进容器。
function buildNested(store: DesignerStore) {
  const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
  const l2 = store.addElement('cell' as ElementType, { left: 12, top: 12, width: 90, height: 40 })
  const t1 = store.addElement('text', { left: 0, top: 0, width: 40, height: 8, formatter: 'x' })
  ;(l1.options as unknown as Record<string, unknown>).children = [l2]
  ;(l2.options as unknown as Record<string, unknown>).children = [t1]
  store.templateData = { ...store.templateData, elements: [l1] }
  return { l1, l2, t1 }
}

beforeEach(stubStorage)
afterEach(() => document.body.replaceChildren())

describe('画布嵌套渲染', () => {
  it('嵌套容器递归渲染并带显示路径与元素 id', async () => {
    const { root, store } = await mountDesigner()
    const { l2, t1 } = buildNested(store)
    store.emit()
    await frame()
    const nested = root.querySelector<HTMLElement>(`[data-element-path="elements[0].children[${l2.id}].children[${t1.id}]"]`)
    expect(nested).not.toBeNull()
    expect(nested!.getAttribute('data-el-id')).toBe(t1.id)
  })

  /** 就地层级模型：逐层双击进入容器后才能选中其内部子元素 */
  async function drillInto(root: ShadowRoot, id: string) {
    const node = root.querySelector<HTMLElement>(`[data-el-id="${id}"]`)!
    for (let i = 0; i < 2; i++) {
      node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
    }
    await frame()
    await frame()
  }

  it('逐层下钻后 mousedown 嵌套节点写入 nestedSelection，根祖先仍在 selectedIds', async () => {
    const { root, store } = await mountDesigner()
    const { l1, l2, t1 } = buildNested(store)
    store.selectOne(l1.id)
    store.emit()
    await frame()
    await drillInto(root, l1.id)
    await drillInto(root, l2.id)
    const nested = root.querySelector<HTMLElement>(`[data-el-id="${t1.id}"]`)!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    const last = store.nestedSelection?.steps.at(-1)
    expect(last).toMatchObject({ relation: 'children', id: t1.id })
    expect([...store.selectedIds]).toEqual([l1.id])
  })

  it('表格单元格子元素按 cell 路径渲染进 td', () => {
    const rows: TableRow[] = [{
      id: 'r1', type: 'data', height: 10,
      cells: [{
        id: 'c1', formatter: '{name}',
        children: [{ id: 'n1', type: 'text', options: { left: 1, top: 1, width: 20, height: 5 } }] as never,
      }],
    }]
    // 直接构造最小 store：表格元素走既有 addElement 默认工厂
    const store = new DesignerStore()
    store.addElement('table', {
      left: 10, top: 10, width: 100, height: 10,
      tableColWidths: [100], tableRows: rows,
    } as never)
    const el = store.elements[0]
    const seen: string[] = []
    const host = document.createElement('div')
    render(h('div', {}, [renderTable(
      el, store, () => {}, undefined, undefined,
      { rootId: el.id, steps: [] },
      (child: RuntimeElement, path) => {
        seen.push(elementPathKey(path))
        return h('div', { class: 'nested-marker', dataset: { elId: child.id } })
      },
    )]), host)
    expect(host.querySelectorAll('.nested-marker').length).toBe(1)
    expect(seen).toEqual([`${el.id}/cell:0:0/children:n1`])
  })

  it('表格单元格内的第一级布局容器宽高为 0 时继承单元格内容盒', () => {
    const rows: TableRow[] = [{
      id: 'r1', type: 'data', height: 20,
      cells: [{
        id: 'c1', padding: 1,
        children: [
          { id: 'd1', printElementType: { type: 'div' }, options: { left: 0, top: 0, width: 0, height: 0 } },
          { id: 'd2', printElementType: { type: 'div' }, options: { left: 3, top: 0, width: 40, height: 0 } },
        ],
      }] as never,
    }]
    const store = new DesignerStore()
    store.addElement('table', {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100], tableRows: rows,
    } as never)
    const el = store.elements[0]
    const slots: Array<{ left: number; top: number; width: number; height: number } | undefined> = []
    const host = document.createElement('div')
    render(h('div', {}, [renderTable(
      el, store, () => {}, undefined, undefined,
      { rootId: el.id, steps: [] },
      (_child: RuntimeElement, _path, slot) => {
        slots.push(slot)
        return h('div', { class: 'nested-marker' })
      },
    )]), host)
    // 列宽 100、行高 20、padding 1：内容盒 98×18，继承宽度时原点落在内容区
    expect(slots[0]).toEqual({ left: 1, top: 1, width: 98, height: 18 })
    // 显式宽度保留作者坐标，只继承为 0 的高度
    expect(slots[1]).toEqual({ left: 3, top: 1, width: 40, height: 18 })
  })

  it('表格单元格内 0 尺寸布局容器的缩放起点继承单元格内容盒', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100],
      tableRows: [{ id: 'r0', type: 'data', height: 20, cells: [{ id: 'c0', padding: 1 }] }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 0, top: 0, width: 0, height: 0 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[0] as { children?: RuntimeElement[] }).children = [div]
    const box = store.resolveNestedDisplayBox({
      rootId: table.id,
      steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: div.id }],
    })
    expect(box).toEqual({ left: 1, top: 1, width: 98, height: 18 })
  })

  it('图层面板点击带布局容器的单元格：只高亮单元格，不展示父表格与子容器选中态', async () => {
    const { root, store } = await mountDesigner()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [50, 50],
      tableRows: [{
        id: 'r0', type: 'data', height: 20,
        cells: [
          { id: 'c0', formatter: '甲' },
          { id: 'c1', formatter: '乙', children: [] },
        ],
      }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[1] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()
    await openLayersTab(root)
    root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"] [data-layer-expand]`)!.click()
    await frame()
    const cellNode = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!
    cellNode.click()
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey({
      rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 1 }],
    }))
    expect(store.tableSelection).toEqual({ elementId: table.id, r1: 0, c1: 1, r2: 0, c2: 1 })

    const tableNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!
    expect(tableNode.classList.contains('selected')).toBe(false)
    expect(tableNode.querySelector('.row-badges')).toBeNull()
    expect(tableNode.querySelector('.col-resize-layer')).toBeNull()
    const tds = tableNode.querySelectorAll('td')
    expect(tds[0]!.classList.contains('cell-selected')).toBe(false)
    expect(tds[1]!.classList.contains('cell-selected')).toBe(true)
    const divNode = tableNode.querySelector<HTMLElement>(`[data-el-id="${div.id}"]`)!
    expect(divNode).not.toBeNull()
    expect(divNode.classList.contains('selected')).toBe(false)

    expect(root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"]`)!.classList.contains('active')).toBe(false)
    expect(root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!.classList.contains('active')).toBe(true)
  })

  it('图层面板点击单元格内的子元素：只高亮该元素，不展示父表格选中态', async () => {
    const { root, store } = await mountDesigner()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [50, 50],
      tableRows: [{
        id: 'r0', type: 'data', height: 20,
        cells: [
          { id: 'c0', formatter: '甲' },
          { id: 'c1', formatter: '乙', children: [] },
        ],
      }],
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    const rows = (table.options as { tableRows?: TableRow[] }).tableRows!
    ;(rows[0]!.cells[1] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()
    await openLayersTab(root)
    root.querySelector<HTMLElement>(`[data-layer-id="${table.id}"] [data-layer-expand]`)!.click()
    await frame()
    const cellRow = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!
    cellRow.querySelector<HTMLElement>('[data-layer-expand]')!.click()
    await frame()
    // repaint 会整体替换面板 DOM，必须重新查询
    const divRow = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!.nextElementSibling as HTMLElement
    expect(divRow.classList.contains('layer-item')).toBe(true)
    divRow.click()
    await frame()
    await frame()
    expect(elementPathKey(store.nestedSelection!)).toBe(elementPathKey({
      rootId: table.id,
      steps: [
        { relation: 'cell', row: 0, column: 1 },
        { relation: 'children', id: div.id },
      ],
    }))

    const tableNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"]`)!
    expect(tableNode.classList.contains('selected')).toBe(false)
    expect(tableNode.querySelector('.row-badges')).toBeNull()
    expect(tableNode.querySelector('.col-resize-layer')).toBeNull()
    const divNode = tableNode.querySelector<HTMLElement>(`[data-el-id="${div.id}"]`)!
    expect(divNode).not.toBeNull()
    expect(divNode.classList.contains('selected')).toBe(true)
  })

  it('区块子元素按自身相对坐标渲染', async () => {
    const { root, store } = await mountDesigner()
    const l1 = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 30 })
    const a = store.addElement('text', { left: 0, top: 0, width: 20, height: 5, formatter: 'A' })
    const b = store.addElement('text', { left: 22, top: 0, width: 20, height: 5, formatter: 'B' })
    ;(l1.options as unknown as Record<string, unknown>).children = [a, b]
    store.templateData = { ...store.templateData, elements: [l1] }
    store.emit()
    await frame()
    const ra = root.querySelector<HTMLElement>(`[data-el-id="${a.id}"]`)!
    const rb = root.querySelector<HTMLElement>(`[data-el-id="${b.id}"]`)!
    expect(ra.style.left).toBe('0mm')
    expect(rb.style.left).toBe('22mm')
  })

  it('布局容器子元素按 core 排布算法错行显示，不再重叠在原点', async () => {
    const { root, store } = await mountDesigner()
    const group = store.addElement('div' as ElementType, {
      left: 10, top: 10, width: 0, height: 0,
      direction: 'column', gapY: 0.5, wrap: true,
    })
    const rows: RuntimeElement[] = []
    for (let i = 0; i < 4; i++) {
      const row = store.addElement('div' as ElementType, {
        left: 0, top: 0, width: 0, height: 0,
        direction: 'row', gapX: 0.5, wrap: true,
      })
      const cell = store.addElement('cell' as ElementType, {
        left: 0, top: 0, width: 14.5, height: 5,
        childLayout: 'flow', direction: 'row', gapX: 0.5,
      })
      const item = store.addElement('text', {
        left: 0, top: 0, width: 13, height: 5, formatter: '{name}',
      })
      ;(cell.options as unknown as Record<string, unknown>).children = [item]
      ;(row.options as unknown as Record<string, unknown>).children = [cell]
      rows.push(row)
    }
    ;(group.options as unknown as Record<string, unknown>).children = rows
    store.templateData = { ...store.templateData, elements: [group] }
    store.emit()
    await frame()

    // 4 个子容器各自 top 错开 5.5mm（自然高度 5mm + gapY 0.5mm），不再全为 0
    const tops = rows.map(row => parseFloat(root.querySelector<HTMLElement>(`[data-el-id="${row.id}"]`)!.style.top))
    expect(tops).toEqual([0, 5.5, 11, 16.5])
  })

  /** 流式作用域夹具：表格单元格 → 纵向布局容器 → 四个行容器，并逐层进入容器作用域。 */
  async function mountFlowRows() {
    const { root, store } = await mountDesigner()
    const tableRows: TableRow[] = [{
      id: 'r0', type: 'data', height: 20,
      cells: [{ id: 'c0', formatter: '甲', children: [] }],
    }]
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20, tableColWidths: [100], tableRows,
    } as never)
    const group = store.addElement('div' as ElementType, {
      left: 0, top: 0, width: 100, height: 0, direction: 'column', gapY: 0.5, padding: 0,
    })
    const rows: RuntimeElement[] = []
    for (let i = 0; i < 4; i++) {
      rows.push(store.addElement('div' as ElementType, { left: 0, top: 0, width: 100, height: 5, direction: 'row', wrap: true }))
    }
    ;(group.options as unknown as Record<string, unknown>).children = rows
    ;(tableRows[0]!.cells[0] as { children?: RuntimeElement[] }).children = [group]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()

    const dbl = async (sel: string, base: number) => {
      for (let i = 0; i < 2; i++) {
        await frame()
        const node = root.querySelector<HTMLElement>(sel)
        if (!node) throw new Error(`节点不存在: ${sel}`)
        const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 })
        Object.defineProperty(ev, 'timeStamp', { value: base + i * 50 })
        node.dispatchEvent(ev)
        window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10, clientY: 10 }))
      }
      await frame()
      await frame()
    }
    await dbl(`.canvas-area [data-el-id="${table.id}"] td`, 1000)
    await dbl(`.scope-stage [data-el-id="${group.id}"]`, 2000)
    expect(elementPathKey(drillPathOf(root)!)).toBe(elementPathKey({
      rootId: table.id,
      steps: [{ relation: 'cell', row: 0, column: 0 }, { relation: 'children', id: group.id }],
    }))
    return { root, store, rows }
  }

  it('流式作用域内拖动直接子节点：插入线落在真实槽位', async () => {
    const { root } = await mountFlowRows()

    /** happy-dom 无布局：给舞台与四个子盒子注入确定的矩形，验证落点换算而不是恒为 0。 */
    const layout = () => {
      const paper = root.querySelector<HTMLElement>('.scope-stage-paper')!
      // 注入的矩形按 1:1 屏幕坐标构造，先把纸张倍率归一，保证假数据自洽
      paper.style.transform = 'none'
      Object.defineProperty(paper, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, toJSON: () => ({}) }),
      })
      const boxes = [...root.querySelectorAll<HTMLElement>('.scope-child-box')]
      boxes.forEach((box, i) => Object.defineProperty(box, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: i * 30, top: i * 30, left: 0, right: 100, bottom: i * 30 + 20, width: 100, height: 20, toJSON: () => ({}) }),
      }))
      return boxes
    }
    layout()[0]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
    // 按下会写选中并整树重绘（rAF 合并），等两帧确保重绘完成后再给新节点注入矩形
    await frame()
    await frame()
    layout()
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 5, clientY: 45 }))
    const fd = (root.host as unknown as { flowDrag: { moved: boolean; index: number } | null }).flowDrag!
    expect(fd.moved).toBe(true)
    // 指针越过第 1、2 个盒子中心（10/40），未越过第 3 个（70）
    expect(fd.index).toBe(2)
    const line = root.querySelector<HTMLElement>('.scope-stage-paper > .drop-insert-line')!
    expect(line).not.toBeNull()
    // 插入线在纸面本地坐标里，正好落在第 3 个盒子的上边缘（不被舞台缩放二次放大）
    expect(line.style.top).toBe('60px')
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 45 }))
  })

  it('插入线换算累积祖先缩放：缩放不在目标节点自身时也不按屏幕坐标绘制', async () => {
    const { root } = await mountFlowRows()

    /** 缩放挂在祖先 .scope-stage 上而不是纸张自身，验证 renderedScale 逐级累积。 */
    const layout = () => {
      const stage = root.querySelector<HTMLElement>('.scope-stage')!
      stage.style.transform = 'matrix(2, 0, 0, 2, 0, 0)'
      const paper = root.querySelector<HTMLElement>('.scope-stage-paper')!
      paper.style.transform = 'none'
      Object.defineProperty(paper, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => ({}) }),
      })
      const boxes = [...root.querySelectorAll<HTMLElement>('.scope-child-box')]
      boxes.forEach((box, i) => Object.defineProperty(box, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: i * 60, top: i * 60, left: 0, right: 200, bottom: i * 60 + 40, width: 200, height: 40, toJSON: () => ({}) }),
      }))
      return boxes
    }
    layout()[0]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
    await frame()
    await frame()
    layout()
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 5, clientY: 90 }))
    const fd = (root.host as unknown as { flowDrag: { index: number } | null }).flowDrag!
    // 指针越过前两个盒子中心（屏幕 20/80），未越过第三个（140）
    expect(fd.index).toBe(2)
    const line = root.querySelector<HTMLElement>('.scope-stage-paper > .drop-insert-line')!
    expect(line).not.toBeNull()
    // 屏幕 120px ÷ 累积倍率 2 = 本地 60px；线宽 2px ÷ 2 = 1px
    expect(line.style.top).toBe('60px')
    expect(line.style.height).toBe('1px')
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 90 }))
  })

  it('同列表重排保留选中且可撤销', async () => {
    const { root, store, rows } = await mountFlowRows()
    const scopePath = drillPathOf(root)!
    // 容器 children 与 rows 是同一个数组，重排会原地改写它，先快照原顺序
    const original = rows.map(r => r.id)
    const firstPath: ElementPath = { rootId: scopePath.rootId, steps: [...scopePath.steps, { relation: 'children', id: original[0]! }] }
    store.moveElementTo(firstPath, scopePath, 2)
    expect(store.containerChildrenAt(scopePath)!.map(c => c.id)).toEqual([original[1]!, original[0]!, original[2]!, original[3]!])
    expect(elementPathKey(store.nestedSelection!)).toContain(original[0]!)
    // undo 用历史快照整体替换 pages（克隆），必须经 store 解析而不是持有旧数组
    store.undo()
    expect(store.containerChildrenAt(scopePath)!.map(c => c.id)).toEqual(original)
  })

  it('纵向流式作用域：直接子节点只显示上下手柄，拖高后重排、纸张同步且一条历史可撤销', async () => {
    const { root, store, rows } = await mountFlowRows()
    const scopePath = drillPathOf(root)!
    const rowPath = (id: string): ElementPath => ({ rootId: scopePath.rootId, steps: [...scopePath.steps, { relation: 'children', id }] })
    // 取中间行：它的槽位 top 非 0，能区分「位置由流式管理」与「把 top 写进模型」
    const first = rows[1]!
    const second = rows[2]!
    const secondPath = rowPath(second.id)

    // 单击第一行选中（选中后舞台重绘出手柄）
    root.querySelector<HTMLElement>(`.scope-child-box[data-el-id="${first.id}"]`)!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
    await frame()
    await frame()

    // 列向流式：宽度由父级分配，只暴露上下两个手柄
    const points = [...root.querySelectorAll<HTMLElement>('[data-scope-child-handle]')].map(n => n.dataset.point)
    expect(points.sort()).toEqual(['n', 's'])

    const paperBefore = store.scopeContentBox(scopePath)!.height
    const firstTopBefore = store.resolveNestedDisplayBox(rowPath(first.id)).top
    const secondTopBefore = store.resolveNestedDisplayBox(secondPath).top
    expect(firstTopBefore).toBeGreaterThan(0)
    const handle = root.querySelector<HTMLElement>('[data-scope-child-handle="n"]')!
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    // 舞台按 scopeFitScale 显示，4mm 对应的像素增量须乘该倍率；从 n 侧向上拖放大高度
    const delta = 4 * mmToPx(1) * store.scopeFitScale
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 5, clientY: 5 - delta }))
    const live = store.nestedLiveOptions(elementPathKey(rowPath(first.id)))!
    expect(live.height).toBeCloseTo(9, 3)
    // 流式父级下位置由排布管理：从 n 侧拖动也不把 top 写进 live 几何，保留原槽位
    expect(live.top).toBeCloseTo(firstTopBefore, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 - delta }))
    await frame()
    await frame()

    expect(first.options.height).toBeCloseTo(9, 3)
    expect(first.options.top).toBeCloseTo(firstTopBefore, 3)
    // 后续兄弟节点按新高度 + gapY 立即重排，作用域纸张高度同步增长
    expect(store.resolveNestedDisplayBox(secondPath).top).toBeCloseTo(secondTopBefore + 4, 3)
    expect(store.scopeContentBox(scopePath)!.height).toBeCloseTo(paperBefore + 4, 3)
    // 一次手势只记一条历史：撤销恢复原高度与原槽位
    store.undo()
    expect(store.resolvePath(rowPath(first.id))!.element.options.height).toBeCloseTo(5, 5)
    expect(store.resolveNestedDisplayBox(secondPath).top).toBeCloseTo(secondTopBefore, 5)
  })

  it('表格单元格内的布局容器：双击单元格进入作用域后可在画布选中并拖动', async () => {
    const { root, store } = await mountDesigner()
    const tableRows: TableRow[] = [{
      id: 'r0', type: 'data', height: 20,
      cells: [{ id: 'c0', formatter: '甲', children: [] }],
    }]
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100], tableRows,
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    ;(tableRows[0]!.cells[0] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()

    // 双击单元格进入该格作用域（第一击选中表格，第二击进入）
    for (let i = 0; i < 2; i++) {
      await frame()
      const td = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${table.id}"] td`)!
      td.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 10, clientY: 10 }))
    }
    await frame()
    await frame()
    expect(elementPathKey(drillPathOf(root)!)).toBe(elementPathKey({
      rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }],
    }))
    expect(root.querySelector('.scope-stage')).not.toBeNull()

    // 格内布局容器在舞台中可选中并拖动
    const divNode = root.querySelector<HTMLElement>(`.scope-stage [data-el-id="${div.id}"]`)!
    expect(divNode).not.toBeNull()
    divNode.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
    expect(store.nestedSelection?.steps.at(-1)).toMatchObject({ relation: 'children', id: div.id })
    // 舞台按 scopeFitScale 显示，像素增量须按该倍率换算为 mm
    const delta = 5 * mmToPx(1) * store.scopeFitScale
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + delta, clientY: 100 + delta }))
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 100 + delta, clientY: 100 + delta }))
    await frame()
    expect(div.options.left).toBeCloseTo(6, 5)
    expect(div.options.top).toBeCloseTo(6, 5)
  })

  it('表格单元格内布局容器可继续双击下钻，基础子元素双击打开表达式', async () => {
    const { root, store } = await mountDesigner()
    const tableRows: TableRow[] = [{
      id: 'r0', type: 'data', height: 20,
      cells: [{ id: 'c0', formatter: '甲', children: [] }],
    }]
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, width: 100, height: 20,
      tableColWidths: [100], tableRows,
    } as never)
    const div = store.addElement('div' as ElementType, { left: 1, top: 1, width: 40, height: 12 })
    const text = store.addElement('text', { left: 0, top: 0, width: 20, height: 5, formatter: 'x' })
    ;(div.options as unknown as Record<string, unknown>).children = [text]
    ;(tableRows[0]!.cells[0] as { children?: RuntimeElement[] }).children = [div]
    store.templateData = { ...store.templateData, elements: [table] }
    store.emit()
    await frame()

    const dblClickNode = async (sel: string, base: number) => {
      const mouseEvent = (type: string, timeStamp: number) => {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 })
        Object.defineProperty(event, 'timeStamp', { value: timeStamp })
        return event
      }
      for (let i = 0; i < 2; i++) {
        await frame()
        const node = root.querySelector<HTMLElement>(sel)
        if (!node) throw new Error(`节点不存在: ${sel}`)
        node.dispatchEvent(mouseEvent('mousedown', base + i * 50))
        window.dispatchEvent(mouseEvent('mouseup', base + i * 50))
      }
      await frame()
      await frame()
    }

    await dblClickNode(`.canvas-area [data-el-id="${table.id}"] td`, 1000)
    expect(elementPathKey(drillPathOf(root)!)).toBe(elementPathKey({
      rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }],
    }))

    // 布局容器双击继续下钻到它自己的作用域
    await dblClickNode(`.scope-stage [data-el-id="${div.id}"]`, 2000)
    expect(elementPathKey(drillPathOf(root)!)).toBe(elementPathKey({
      rootId: table.id,
      steps: [
        { relation: 'cell', row: 0, column: 0 },
        { relation: 'children', id: div.id },
      ],
    }))
    expect(root.querySelector('.scope-stage')).not.toBeNull()

    // 基础元素双击仍打开表达式编辑器
    await dblClickNode(`.scope-stage [data-el-id="${text.id}"]`, 3000)
    expect(root.querySelector('.pd-dialog-overlay')).not.toBeNull()
    expect(root.querySelector<HTMLTextAreaElement>('.ee-textarea')?.value).toBe('x')
  })

  it('嵌套子元素可拖动：实时跟手并按路径提交一条历史', async () => {
    const { root, store } = await mountDesigner()
    const { l1, l2, t1 } = buildNested(store)
    store.emit()
    await frame()
    await drillInto(root, l1.id)
    await drillInto(root, l2.id)
    const nested = root.querySelector<HTMLElement>(`[data-el-id="${t1.id}"]`)!
    const key = nested.dataset.elementPathKey!
    nested.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
    expect(store.nestedSelection).not.toBeNull()
    // 舞台按 scopeFitScale 显示，10mm 位移对应的像素增量须乘该倍率
    const delta = 10 * mmToPx(1) * store.scopeFitScale
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 100 + delta, clientY: 100 + delta }))
    const live = store.nestedLiveOptions(key)!
    expect(live.left).toBeCloseTo(10, 5)
    expect(live.top).toBeCloseTo(10, 5)
    expect(parseFloat(nested.style.left)).toBeCloseTo(10, 5)
    expect(parseFloat(nested.style.top)).toBeCloseTo(10, 5)
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 100 + delta, clientY: 100 + delta }))
    await frame()
    const readNestedPos = () => {
      const json = JSON.parse(store.getTemplateJson()) as {
        elements: Array<{ options: { children: Array<{ options: { children: Array<{ options: { left?: number; top?: number } }> } }> } }>
      }
      return json.elements[0]!.options.children[0]!.options.children[0]!.options
    }
    expect(readNestedPos().left).toBeCloseTo(10, 5)
    expect(readNestedPos().top).toBeCloseTo(10, 5)
    store.undo()
    expect(readNestedPos().left).toBe(0)
    expect(readNestedPos().top).toBe(0)
  })
})
