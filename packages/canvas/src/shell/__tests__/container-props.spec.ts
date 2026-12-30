// @vitest-environment happy-dom
// 统一容器属性组：数据作用域 / 循环预览 / 字段示例值 / 子元素列表操作。
import { describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'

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

describe('统一容器属性组', () => {
  it('div 宽高提示自适应语义，且 W/H 允许输入 0', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 0, height: 0 })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    expect(host.textContent ?? '').toContain('宽/高为 0 时自适应')
    const inputs = [...host.querySelectorAll<HTMLInputElement>('.position-grid input[type="number"]')]
    expect(inputs).toHaveLength(4)
    expect(inputs[2]!.getAttribute('min')).toBe('0')
    expect(inputs[3]!.getAttribute('min')).toBe('0')
  })

  it('子元素列表：显示、上移、移出都走同一路径', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const root: ElementPath = { rootId: div.id, steps: [] }
    const a = store.addNestedElement(root, { type: 'cell' as never })!
    const b = store.addNestedElement(root, { type: 'cell' as never })!
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const rows = host.querySelectorAll('.container-child-row')
    expect(rows).toHaveLength(2)

    const upOnSecond = rows[1]!.querySelector<HTMLButtonElement>('[data-action="up"]')!
    upOnSecond.click()
    expect((div.options.children as { id: string }[]).map(c => c.id)).toEqual([b.id, a.id])
  })

  it('表格单元格：子元素列表接入同一套组件', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const text = store.addNestedElement(cellPath, { type: 'text' })!
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const host = paint(ctxOf(store))
    const row = host.querySelector(`.container-child-row[data-child-id="${text.id}"]`)
    expect(row).not.toBeNull()
  })

  it('表格单元格：子元素分组紧跟内容分组', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    store.addNestedElement(cellPath, { type: 'div' })!
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const host = paint(ctxOf(store))
    const titles = [...host.querySelectorAll('.property-group')]
      .map(g => g.querySelector('.group-title')?.textContent ?? '')
    const contentIndex = titles.indexOf('内容')
    expect(contentIndex).toBeGreaterThanOrEqual(0)
    expect(titles.indexOf('子元素')).toBe(contentIndex + 1)
  })

  it('表格空单元格隐藏子元素分组', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10 })
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const host = paint(ctxOf(store))
    const titles = [...host.querySelectorAll('.property-group')]
      .map(g => g.querySelector('.group-title')?.textContent ?? '')
    expect(titles).not.toContain('子元素')
  })

  it('div 布局分组：对齐控件读写 verticalAlign / textAlign，并支持清回缺省', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))

    const middle = host.querySelector<HTMLInputElement>('input[name="div-align-y"][value="middle"]')!
    expect(middle).not.toBeNull()
    middle.checked = true
    middle.dispatchEvent(new Event('change'))
    expect(div.options.verticalAlign).toBe('middle')

    const center = host.querySelector<HTMLInputElement>('input[name="div-align-x"][value="center"]')!
    center.checked = true
    center.dispatchEvent(new Event('change'))
    expect(div.options.textAlign).toBe('center')

    const top = host.querySelector<HTMLInputElement>('input[name="div-align-y"][value="top"]')!
    top.checked = true
    top.dispatchEvent(new Event('change'))
    expect(div.options.verticalAlign).toBeUndefined()

    const left = host.querySelector<HTMLInputElement>('input[name="div-align-x"][value="left"]')!
    left.checked = true
    left.dispatchEvent(new Event('change'))
    expect(div.options.textAlign).toBeUndefined()
  })

  it('justify 数据在容器水平对齐控件中显示为「左」', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    div.options.textAlign = 'justify'
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const left = host.querySelector<HTMLInputElement>('input[name="div-align-x"][value="left"]')!
    expect(left.checked).toBe(true)
  })

  it('作用域布局编辑器同样提供对齐控件并可写回当前容器', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const ctx = ctxOf(store)
    ctx.scopePath = { rootId: div.id, steps: [] }
    const host = paint(ctx)
    const middle = host.querySelector<HTMLInputElement>('input[name="scope-align-y"][value="middle"]')!
    expect(middle).not.toBeNull()
    middle.checked = true
    middle.dispatchEvent(new Event('change'))
    expect(div.options.verticalAlign).toBe('middle')
    const right = host.querySelector<HTMLInputElement>('input[name="scope-align-x"][value="right"]')!
    right.checked = true
    right.dispatchEvent(new Event('change'))
    expect(div.options.textAlign).toBe('right')
  })

  it('空容器隐藏子元素分组与空态', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const titles = [...host.querySelectorAll('.property-group')]
      .map(g => g.querySelector('.group-title')?.textContent ?? '')
    expect(titles).not.toContain('子元素')
    expect(host.querySelector('.container-child-list')).toBeNull()
    expect(host.textContent ?? '').not.toContain('暂无子元素')
  })

  it('子元素分组紧跟内容分组', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    const root: ElementPath = { rootId: div.id, steps: [] }
    store.addNestedElement(root, { type: 'cell' as never })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const titles = [...host.querySelectorAll('.property-group')]
      .map(g => g.querySelector('.group-title')?.textContent ?? '')
    const contentIndex = titles.indexOf('内容')
    expect(contentIndex).toBeGreaterThanOrEqual(0)
    expect(titles.indexOf('子元素')).toBe(contentIndex + 1)
  })

  it('作用域内空子容器不渲染子元素进入占位', () => {
    const store = new DesignerStore()
    const box = store.addElement('div' as ElementType, { left: 0, top: 0, width: 200, height: 100 })
    const boxPath: ElementPath = { rootId: box.id, steps: [] }
    const empty = store.addNestedElement(boxPath, { type: 'div' as never })!
    const emptyPath: ElementPath = { rootId: box.id, steps: [{ relation: 'children', id: empty.id }] }
    store.setNestedSelection(emptyPath)
    const ctx = ctxOf(store)
    ctx.scopePath = boxPath
    ctx.scopeRootPath = boxPath
    const host = paint(ctx)
    expect(host.querySelector('[data-scope-enter]')).toBeNull()
    const titles = [...host.querySelectorAll('.property-group')]
      .map(g => g.querySelector('.group-title')?.textContent ?? '')
    expect(titles).not.toContain('子元素')
    expect(host.textContent ?? '').not.toContain('进入该容器后才能编辑其内部子元素')
  })

  it('cell 只有 flow 排布显示对齐控件，absolute 不显示', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, {
      left: 10, top: 10, width: 80, height: 30, childLayout: 'absolute',
    })
    store.selectOne(cell.id)
    expect(paint(ctxOf(store)).querySelector('input[name="cell-align-y"]')).toBeNull()
    cell.options.childLayout = 'flow'
    expect(paint(ctxOf(store)).querySelector('input[name="cell-align-y"]')).not.toBeNull()
  })
})
