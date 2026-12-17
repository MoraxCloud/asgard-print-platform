// @vitest-environment happy-dom
// 容器嵌套的属性台作用域与内置 div/cell 属性组：
// ① 嵌套选中时属性台按 resolveSelection 的元素出组，而不是恒显示根元素；
// ② 布局容器（div）与区块（cell）内置属性组齐全，且容器浮层支持面包屑下钻。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { renderCellCanvasOverlay } from '../cell-canvas'

function ctxOf(store: DesignerStore): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

function paint(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return host
}

function addCellWithText(store: DesignerStore) {
  const layout = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
  const rootPath: ElementPath = { rootId: layout.id, steps: [] }
  const text = store.addNestedElement(rootPath, { type: 'text', dropPoint: { x: 10, y: 10 } })!
  text.options.formatter = 'NESTED'
  const childPath: ElementPath = { rootId: layout.id, steps: [{ relation: 'children', id: text.id }] }
  store.setNestedSelection(childPath)
  return { layout, text, childPath }
}

describe('容器嵌套属性台（内置 div / cell）', () => {
  it('嵌套选中：属性台按嵌套元素解析内容绑定', () => {
    const store = new DesignerStore()
    addCellWithText(store)
    const host = paint(ctxOf(store))
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="bind:options.formatter"]')
    expect(input, '嵌套 text 的内容绑定应出现在属性台').not.toBeNull()
    expect(input!.value).toBe('NESTED')
  })

  it('布局容器（div）：内置属性组渲染分页模式、排列方向、数据源、固定占位与溢出', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const text = host.textContent ?? ''
    for (const label of ['布局容器设置', '分页模式', '排列方向', '数据源', '固定占位列数', '固定占位行数', '溢出处理']) {
      expect(text, `缺少 ${label}`).toContain(label)
    }
  })

  it('区块（cell）：内置属性组渲染块内排布、自适应宽度与内边距', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 20 })
    store.selectOne(cell.id)
    const host = paint(ctxOf(store))
    const text = host.textContent ?? ''
    for (const label of ['区块设置', '块内排布', '自适应宽度', '内边距 (mm)']) {
      expect(text, `缺少 ${label}`).toContain(label)
    }
  })

  it('通用容器浮层：支持 div → cell 嵌套面包屑与流式/绝对编辑态隔离', () => {
    const store = new DesignerStore()
    const outer = store.addElement('div' as ElementType, { left: 10, top: 10, width: 90, height: 40 })
    const innerCell = store.addNestedElement({ rootId: outer.id, steps: [] }, { type: 'cell' })!
    const ctx = ctxOf(store)

    // 打开外层 div 浮层：flow 编辑态
    const divHost = document.createElement('div')
    render(renderCellCanvasOverlay(ctx, { rootId: outer.id, steps: [] })!, divHost)
    const divSurface = divHost.querySelector<HTMLElement>('[data-cell-canvas-surface]')
    expect(divSurface?.dataset.containerType).toBe('div')
    expect(divSurface?.dataset.containerLayoutMode).toBe('flow')

    // 下钻到内层 cell 浮层：出现面包屑且默认 absolute 编辑态
    const cellHost = document.createElement('div')
    const cellPath: ElementPath = { rootId: outer.id, steps: [{ relation: 'children', id: innerCell.id }] }
    render(renderCellCanvasOverlay(ctx, cellPath)!, cellHost)
    const cellSurface = cellHost.querySelector<HTMLElement>('[data-cell-canvas-surface]')
    expect(cellSurface?.dataset.containerType).toBe('cell')
    expect(cellSurface?.dataset.containerLayoutMode).toBe('absolute')
    expect(cellHost.querySelector('.cell-canvas-breadcrumbs')?.textContent).toContain('布局容器')
    expect(cellHost.querySelector('.cell-canvas-breadcrumbs')?.textContent).toContain('区块')
  })
})
