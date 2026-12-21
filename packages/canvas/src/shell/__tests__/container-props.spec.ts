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
  it('div 数据组：作用域、数据源命中数、字段示例值与循环预览', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, {
      left: 10, top: 10, width: 100, height: 40, dataSource: 'goods',
    })
    store.selectOne(div.id)
    const host = paint(ctxOf(store))
    const text = host.textContent ?? ''
    expect(text).toContain('当前作用域')
    expect(text).toContain('数据源命中 50 条记录')
    expect(text).toContain('可用字段（示例值）')
    // goods[0] 的字段出现在示例值列表
    expect(host.querySelector('[data-field-key="name"]')).not.toBeNull()
    expect(host.querySelector('[data-field-key="spec"]')).not.toBeNull()
    // 多条记录时出现预览项下拉
    expect(text).toContain('预览项')
  })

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

  it('div 数据源未命中时给出提示，而不是静默为空', () => {
    const store = new DesignerStore()
    const div = store.addElement('div' as ElementType, {
      left: 10, top: 10, width: 100, height: 40, dataSource: 'notExists',
    })
    store.selectOne(div.id)
    const text = paint(ctxOf(store)).textContent ?? ''
    expect(text).toContain('数据源「notExists」在示例数据中未命中')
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

  it('cell 数据组：显示继承父级对象作用域', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 60, height: 20 })
    store.selectOne(cell.id)
    const text = paint(ctxOf(store)).textContent ?? ''
    expect(text).toContain('继承父级对象作用域')
  })

  it('表格单元格：数据组与子元素列表接入同一套组件', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, { left: 10, top: 10 })
    const cellPath: ElementPath = { rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 0 }] }
    const text = store.addNestedElement(cellPath, { type: 'text' })!
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const host = paint(ctxOf(store))
    expect(host.textContent ?? '').toContain('当前作用域')
    const row = host.querySelector(`.container-child-row[data-child-id="${text.id}"]`)
    expect(row).not.toBeNull()
  })

  it('表格单元格作用域：表达式 + 嵌套路径数据源取首条记录全路径上下文', () => {
    const store = new DesignerStore()
    const table = store.addElement('table' as ElementType, {
      left: 10, top: 10, dataSource: '{departments.orders}',
      tableRows: [{ id: 'r0', type: 'data', height: 10, cells: [{ id: 'c0', formatter: '{no}', children: [] }] }],
    })
    store.setTableSelection({ elementId: table.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const ctx = ctxOf(store)
    ctx.host.designData = [{
      departments: { orders: [{ no: 'O1', extra: 'X' }] },
    }]
    const host = paint(ctx)
    const noField = host.querySelector('[data-field-key="no"]')
    const departmentsField = host.querySelector('[data-field-key="departments"]')
    expect(noField).not.toBeNull()
    expect(departmentsField).not.toBeNull()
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
