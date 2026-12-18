// @vitest-environment happy-dom
// 画布就地下钻：层级选择、双击进入、Esc 上行、面包屑与缩放跟随配置。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementPathKey } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { PrintDesignerElement, definePrintDesigner } from '../../print-designer'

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

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  await frame()
  return { root: el.shadowRoot!, store, host, el }
}

function mouseDown(root: ShadowRoot, id: string, x = 100, y = 100) {
  const node = root.querySelector<HTMLElement>(`[data-el-id="${id}"]`)
  if (!node) throw new Error(`元素节点不存在: ${id}`)
  node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: x, clientY: y }))
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: x, clientY: y }))
}

async function doubleClick(root: ShadowRoot, id: string, x = 100, y = 100) {
  mouseDown(root, id, x, y)
  mouseDown(root, id, x, y)
  await frame()
  await frame()
}

function pressKey(key: string) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

async function openLayersTab(root: ShadowRoot) {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('.left-panel .pd-tab'))
  tabs[2]!.click()
  await frame()
}

async function doubleTapLayer(root: ShadowRoot, id: string) {
  for (let i = 0; i < 2; i++) {
    const node = root.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)!
    expect(node).not.toBeNull()
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 200 }))
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 300, clientY: 200 }))
  }
  await frame()
  await frame()
}

beforeEach(stubStorage)
afterEach(() => document.body.replaceChildren())

describe('画布就地下钻', () => {
  async function setupNested() {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 50 })
    const divPath: ElementPath = { rootId: div.id, steps: [] }
    const cell = store.addNestedElement(divPath, { type: 'cell' as never })!
    const text = store.addNestedElement({ rootId: div.id, steps: [{ relation: 'children', id: cell.id }] }, { type: 'text' })!
    store.selectOne(div.id)
    await frame()
    return { root, store, div, cell, text, divPath, cellPath: { rootId: div.id, steps: [{ relation: 'children', id: cell.id }] } as ElementPath, textPath: { rootId: div.id, steps: [{ relation: 'children', id: cell.id }, { relation: 'children', id: text.id }] } as ElementPath }
  }

  it('页面层级单击深层元素只选顶层容器', async () => {
    const { root, store, div, text } = await setupNested()
    mouseDown(root, text.id)
    expect(store.nestedSelection).toBeNull()
    expect([...store.selectedIds]).toEqual([div.id])
  })

  it('图层单击只选中并高亮，不进入作用域', async () => {
    const { root, store, div } = await setupNested()
    await openLayersTab(root)
    const row = root.querySelector<HTMLElement>(`[data-layer-id="${div.id}"]`)!
    expect(row).not.toBeNull()
    row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 200 }))
    await frame()
    expect([...store.selectedIds]).toEqual([div.id])
    expect(store.nestedSelection).toBeNull()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(row.hasAttribute('data-layer-current')).toBe(true)
  })

  it('图层双击与画布双击两个入口进入同一作用域', async () => {
    const { root, store, div, divPath } = await setupNested()
    await doubleClick(root, div.id)
    const viaCanvas = store.nestedSelection && elementPathKey(store.nestedSelection)
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
    pressKey('Escape')
    await frame(); await frame()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
    await openLayersTab(root)
    await doubleTapLayer(root, div.id)
    const viaLayer = store.nestedSelection && elementPathKey(store.nestedSelection)
    expect(viaLayer).toBe(viaCanvas)
    expect(viaLayer).toBe(elementPathKey(divPath))
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
  })

  it('双击容器就地进入，不打开浮层，并出现面包屑', async () => {
    const { root, store, div, divPath } = await setupNested()
    await doubleClick(root, div.id)
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(divPath))
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
    expect(root.querySelector('.cell-canvas-overlay')).toBeNull()
    expect(root.querySelector('.canvas-drill-crumbs')?.textContent).toContain('布局容器')
  })

  it('进入后单击直接子级可选中，再双击子容器继续下钻', async () => {
    const { root, store, div, cell, cellPath } = await setupNested()
    await doubleClick(root, div.id)
    mouseDown(root, cell.id)
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
    await doubleClick(root, cell.id)
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
    const crumbs = root.querySelector('.canvas-drill-crumbs')?.textContent ?? ''
    expect(crumbs).toContain('布局容器')
    expect(crumbs).toContain('区块')
  })

  it('Esc 逐级上行，最后退出容器编辑', async () => {
    const { root, store, div, divPath } = await setupNested()
    await doubleClick(root, div.id)
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(divPath))
    pressKey('Escape')
    await frame()
    await frame()
    expect(root.querySelector('.canvas-drill-bar')).toBeNull()
    expect([...store.selectedIds]).toEqual([div.id])
  })

  it('流式容器内拖拽子元素改为顺序调整，不写坐标', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, {
      left: 10, top: 10, width: 60, height: 20, childLayout: 'flow',
    })
    const rootPath: ElementPath = { rootId: cell.id, steps: [] }
    const a = store.addNestedElement(rootPath, { type: 'text' })!
    const b = store.addNestedElement(rootPath, { type: 'text' })!
    a.options.left = 0; a.options.width = 10
    b.options.left = 10; b.options.width = 10
    store.selectOne(cell.id)
    await frame()
    await doubleClick(root, cell.id)
    const nodeA = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${a.id}"]`)!
    const nodeB = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${b.id}"]`)!
    Object.defineProperty(nodeA, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 0, top: 0, width: 10, height: 5, right: 10, bottom: 5, x: 0, y: 0, toJSON: () => ({}) }) })
    Object.defineProperty(nodeB, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 10, top: 0, width: 10, height: 5, right: 20, bottom: 5, x: 10, y: 0, toJSON: () => ({}) }) })
    nodeA.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 25, clientY: 1 }))
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 25, clientY: 1 }))
    await frame()
    expect((cell.options.children as { id: string }[]).map(c => c.id)).toEqual([b.id, a.id])
    // 坐标不被拖拽改写
    expect(a.options.left).toBe(0)
  })

  it('拖拽子元素到另一个容器上松手后跨容器移动', async () => {
    const { root, store } = await mountDesigner()
    const outer = store.addElement('div' as ElementType, { left: 10, top: 10, width: 200, height: 60 })
    const outerPath: ElementPath = { rootId: outer.id, steps: [] }
    const a = store.addNestedElement(outerPath, { type: 'cell' as never })!
    const b = store.addNestedElement(outerPath, { type: 'cell' as never })!
    const aPath: ElementPath = { rootId: outer.id, steps: [{ relation: 'children', id: a.id }] }
    const bPath: ElementPath = { rootId: outer.id, steps: [{ relation: 'children', id: b.id }] }
    const text = store.addNestedElement(aPath, { type: 'text' })!
    store.selectOne(outer.id)
    await frame()
    await doubleClick(root, outer.id)
    await doubleClick(root, a.id)
    const nodeB = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${b.id}"]`)!
    Object.defineProperty(nodeB, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 200, top: 0, width: 100, height: 50, right: 300, bottom: 50, x: 200, y: 0, toJSON: () => ({}) }),
    })
    const nodeText = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${text.id}"]`)!
    nodeText.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 250, clientY: 20 }))
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 250, clientY: 20 }))
    await frame()
    expect(store.containerChildrenAt(bPath)!.map(el => el.id)).toContain(text.id)
  })

  it('拖出容器到画布空白处移出到页面顶层', async () => {
    const { root, store } = await mountDesigner()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 50, height: 50 })
    const rootPath: ElementPath = { rootId: cell.id, steps: [] }
    const text = store.addNestedElement(rootPath, { type: 'text' })!
    store.selectOne(cell.id)
    await frame()
    await doubleClick(root, cell.id)
    const nodeCell = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)!
    Object.defineProperty(nodeCell, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, top: 0, width: 50, height: 50, right: 50, bottom: 50, x: 0, y: 0, toJSON: () => ({}) }),
    })
    const nodeText = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${text.id}"]`)!
    nodeText.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 300, clientY: 300 }))
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 300, clientY: 300 }))
    await frame()
    expect(store.containerChildrenAt(rootPath)).toHaveLength(0)
    expect(store.elements.some(el => el.id === text.id)).toBe(true)
  })

  it('循环预览选择后画布按所选记录绑定子元素', async () => {
    const { root, store } = await mountDesigner()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 50, dataSource: 'goods' })
    const divPath: ElementPath = { rootId: div.id, steps: [] }
    const cell = store.addNestedElement(divPath, { type: 'cell' as never })!
    const text = store.addNestedElement({ rootId: div.id, steps: [{ relation: 'children', id: cell.id }] }, { type: 'text' })!
    text.options.formatter = '{name}'
    store.selectOne(div.id)
    await frame()
    const select = [...root.querySelectorAll<HTMLSelectElement>('.property-panel select')]
      .find(item => item.querySelector('option[value="1"]'))!
    expect(select).toBeDefined()
    select.value = '1'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await frame()
    await frame()
    const painted = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${text.id}"]`)
    expect(painted?.textContent).toContain('不锈钢螺母 M10')
  })

  it('Enter 逐层下钻一层，Esc 逐级返回且几何保持 mm 数值', async () => {
    const { root, store, div, cell, cellPath } = await setupNested()
    await doubleClick(root, div.id)
    // 当前层 cell 被单击选中，Enter 下钻到 cell
    const cellNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)!
    cellNode.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    await frame()
    pressKey('Enter')
    await frame(); await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
    // 几何真源仍为 mm 数值，不因放大写成 px 字符串
    const left = store.resolvePath(cellPath)!.element.options.left
    expect(typeof left).toBe('number')
    // Esc 返回上一层（div）
    pressKey('Escape')
    await frame(); await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).not.toBe(elementPathKey(cellPath))
  })

  it('面包屑点击祖先层直接跳到该层，不残留孙节点编辑', async () => {
    const { root, store, div, cell, cellPath } = await setupNested()
    await doubleClick(root, div.id)
    const cellNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)!
    cellNode.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    await frame()
    pressKey('Enter')
    await frame(); await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
    // 面包屑中「布局容器」按钮跳回 div 根层
    const crumb = [...root.querySelectorAll<HTMLElement>('.canvas-drill-crumb')]
      .find(b => b.textContent?.includes('布局容器'))!
    expect(crumb).not.toBeNull()
    crumb.click()
    await frame(); await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey({ rootId: div.id, steps: [] }))
    expect(root.querySelector('.canvas-drill-bar')).not.toBeNull()
  })

  it('缩放跟随关闭时 Enter 仍切换作用域，仅不放大', async () => {
    const { root, store, div, cell, cellPath } = await setupNested()
    await doubleClick(root, div.id)
    const select = root.querySelector<HTMLSelectElement>('.canvas-drill-zoom select')!
    select.value = 'off'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await frame()
    const scaleBefore = store.scale
    const cellNode = root.querySelector<HTMLElement>(`.canvas-area [data-el-id="${cell.id}"]`)!
    cellNode.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    await frame()
    pressKey('Enter')
    await frame(); await frame()
    expect(store.nestedSelection && elementPathKey(store.nestedSelection)).toBe(elementPathKey(cellPath))
    expect(store.scale).toBe(scaleBefore)
  })

  it('缩放跟随配置写入 localStorage 并回显', async () => {
    const { root, div } = await setupNested()
    await doubleClick(root, div.id)
    const select = root.querySelector<HTMLSelectElement>('.canvas-drill-zoom select')!
    select.value = 'off'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await frame()
    expect(window.localStorage.getItem('container-drill-zoom')).toBe('off')
    expect(root.querySelector<HTMLSelectElement>('.canvas-drill-zoom select')!.value).toBe('off')
  })
})
