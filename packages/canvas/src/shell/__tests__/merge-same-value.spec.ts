// @vitest-environment happy-dom
// 单元格「按值合并」（mergeSameValue）：壳层单元格台开关与表格右键菜单 toggle 的落盘行为
import { describe, it, expect, beforeAll } from 'vitest'
import type { RuntimeElement, TableCell, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render, h } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { tableCellGroup } from '../table-props'
import { renderTable, renderTableContextMenu } from '../table'
import type { TableMenuState } from '../table'

beforeAll(() => {
  // happy-dom 不实现 canvas 2d 上下文；jsbarcode 文本测量需要 getContext('2d')
  const proto = HTMLCanvasElement.prototype as any
  proto.getContext = function () {
    return { font: '', measureText: (t: string) => ({ width: String(t).length * 8 }) }
  }
})

const rowOf = (host: HTMLElement, text: string) =>
  Array.from(host.querySelectorAll<HTMLElement>('.pd-field'))
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(text))

function makeStore(rowTypes: TableRow['type'][]): DesignerStore {
  const rows: TableRow[] = rowTypes.map((type, ri) => ({
    id: `r${ri}`, type, height: 8,
    cells: [
      { id: `c${ri}-0`, formatter: 'A' },
      { id: `c${ri}-1`, formatter: 'B' },
    ] as TableCell[],
  }))
  const store = new DesignerStore()
  store.addElement('table', {
    left: 10, top: 10, width: 100, height: 8 * rowTypes.length,
    tableColWidths: [50, 50], tableRows: rows,
  } as never)
  return store
}

function paintPanel(store: DesignerStore, el: RuntimeElement) {
  const host = document.createElement('div')
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => { host.replaceChildren(); render(tableCellGroup(ctx, el), host) },
    fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  ctx.repaint()
  store.subscribe(() => ctx.repaint())
  document.body.replaceChildren(host)
  return { host, ctx }
}

describe('壳层单元格台「按值合并」开关', () => {
  it('数据行勾选写入 mergeSameValue，展开显示方式并支持切换、关闭与重置清理两字段', () => {
    const store = makeStore(['data'])
    const el = store.elements[0] as RuntimeElement
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const { host } = paintPanel(store, el)
    const box = rowOf(host, '按值合并')!.querySelector('input[type="checkbox"]') as HTMLInputElement
    expect(box.disabled).toBe(false)
    expect(rowOf(host, '显示方式')).toBeUndefined()
    // 开启 → 默认纵向合并，出现条件单选行
    box.checked = true
    box.dispatchEvent(new Event('change'))
    const cell = () => el.options.tableRows![0].cells[0] as TableCell
    expect(cell().mergeSameValue).toBe(true)
    expect(cell().mergeSameValueMode).toBeUndefined()
    expect(rowOf(host, '显示方式')).toBeDefined()
    // 切换为「仅首行显示」
    const hideRadio = rowOf(host, '显示方式')!.querySelector('input[value="hideDuplicate"]') as HTMLInputElement
    hideRadio.checked = true
    hideRadio.dispatchEvent(new Event('change'))
    expect(cell().mergeSameValueMode).toBe('hideDuplicate')
    expect(host.textContent).toContain('保留网格线')
    // 切回「纵向合并」清空 mode 字段
    const mergeRadio = rowOf(host, '显示方式')!.querySelector('input[value="merge"]') as HTMLInputElement
    mergeRadio.checked = true
    mergeRadio.dispatchEvent(new Event('change'))
    expect(cell().mergeSameValueMode).toBeUndefined()
    // 再切回「仅首行显示」后关闭开关 → 同时清 mode 并收起条件行
    const hideRadio2 = rowOf(host, '显示方式')!.querySelector('input[value="hideDuplicate"]') as HTMLInputElement
    hideRadio2.checked = true
    hideRadio2.dispatchEvent(new Event('change'))
    const box2 = rowOf(host, '按值合并')!.querySelector('input[type="checkbox"]') as HTMLInputElement
    box2.checked = false
    box2.dispatchEvent(new Event('change'))
    expect(cell().mergeSameValue).toBe(false)
    expect(cell().mergeSameValueMode).toBeUndefined()
    expect(rowOf(host, '显示方式')).toBeUndefined()
    // 重置按钮一键清空两个字段
    const box3 = rowOf(host, '按值合并')!.querySelector('input[type="checkbox"]') as HTMLInputElement
    box3.checked = true
    box3.dispatchEvent(new Event('change'))
    const hideRadio3 = rowOf(host, '显示方式')!.querySelector('input[value="hideDuplicate"]') as HTMLInputElement
    hideRadio3.checked = true
    hideRadio3.dispatchEvent(new Event('change'))
    const resetBtn = rowOf(host, '按值合并')!.querySelector('.pd-reset-btn') as HTMLButtonElement
    resetBtn.click()
    expect(cell().mergeSameValue).toBeUndefined()
    expect(cell().mergeSameValueMode).toBeUndefined()
  })

  it('多选单元格批写：支持同时写入 hideDuplicate 与关闭时清空', () => {
    const store = makeStore(['data', 'data'])
    const el = store.elements[0] as RuntimeElement
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 1, c2: 0 })
    const { host } = paintPanel(store, el)
    const box = rowOf(host, '按值合并')!.querySelector('input[type="checkbox"]') as HTMLInputElement
    box.checked = true
    box.dispatchEvent(new Event('change'))
    const hideRadio = rowOf(host, '显示方式')!.querySelector('input[value="hideDuplicate"]') as HTMLInputElement
    hideRadio.checked = true
    hideRadio.dispatchEvent(new Event('change'))
    for (const r of [0, 1]) {
      const c = el.options.tableRows![r].cells[0] as TableCell
      expect(c.mergeSameValue).toBe(true)
      expect(c.mergeSameValueMode).toBe('hideDuplicate')
    }
    const resetBtn = rowOf(host, '按值合并')!.querySelector('.pd-reset-btn') as HTMLButtonElement
    resetBtn.click()
    for (const r of [0, 1]) {
      const c = el.options.tableRows![r].cells[0] as TableCell
      expect(c.mergeSameValue).toBeUndefined()
      expect(c.mergeSameValueMode).toBeUndefined()
    }
  })

  it('header 行禁用：checkbox 置灰，label 带理由，不展开模式行', () => {
    const store = makeStore(['header'])
    const el = store.elements[0] as RuntimeElement
    store.setTableSelection({ elementId: el.id, r1: 0, c1: 0, r2: 0, c2: 0 })
    const { host } = paintPanel(store, el)
    const field = rowOf(host, '按值合并')!
    const box = field.querySelector('input[type="checkbox"]') as HTMLInputElement
    // 禁用拦截的是用户交互（浏览器不派发 change），程序化 dispatch 不受控
    expect(box.disabled).toBe(true)
    expect(field.querySelector('.pd-label')!.getAttribute('title')).toBe('仅数据行（明细行）支持按值合并')
    expect(rowOf(host, '显示方式')).toBeUndefined()
  })
})

describe('壳层表格右键菜单「按值合并」', () => {
  function paint(store: DesignerStore, fire: (a: string, arg?: unknown) => void, menu: TableMenuState) {
    const host = document.createElement('div')
    document.body.replaceChildren(host)
    const el = store.elements.find(e => e.printElementType.type === 'table')!
    render(h('div', { class: 'print-element', dataset: { elId: el.id } }, [renderTable(el, store, fire)]), host)
    const m = renderTableContextMenu(store, fire, menu)
    if (m !== '') render(m, host)
    return host
  }

  /** 走真实交互路径打开表格菜单：contextmenu 会登记菜单归属元素并置 visible */
  function openMenu(store: DesignerStore, menu: TableMenuState, r: number, c: number) {
    paint(store, () => {}, menu)
    const host = paint(store, () => {}, menu)
    const cells = Array.from(host.querySelectorAll('tr')[r]!.querySelectorAll('td'))
    cells[c]!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }))
    expect(menu.visible, '菜单应已打开').toBe(true)
    return paint(store, () => {}, menu)
  }

  const menuItem = (host: HTMLElement, text: string): HTMLElement =>
    Array.from(host.querySelectorAll<HTMLElement>('.table-ctx-menu .menu-item'))
      .find(i => i.textContent?.trim() === text)!

  it('数据行右键两项互斥切换并支持二次点击关闭；header 行双项置灰且不落盘', () => {
    const store = makeStore(['header', 'data'])
    const menu: TableMenuState = { visible: false, x: 0, y: 0 }
    const cell = (r: number) => store.elements[0].options.tableRows![r].cells[0] as TableCell
    // header 行：两项均置灰 + 理由，点击不改模型
    let host = openMenu(store, menu, 0, 0)
    let mergeItem = menuItem(host, '按值合并')
    let hideItem = menuItem(host, '同值仅首行显示')
    expect(mergeItem.className).toContain('disabled')
    expect(mergeItem.getAttribute('title')).toBe('仅数据行（明细行）支持按值合并')
    expect(hideItem.className).toContain('disabled')
    expect(hideItem.getAttribute('title')).toBe('仅数据行（明细行）支持按值合并')
    mergeItem.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    hideItem.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cell(0).mergeSameValue).toBeUndefined()
    expect(cell(0).mergeSameValueMode).toBeUndefined()
    // data 行：点「按值合并」→ merge 高亮，hide 不高亮
    host = openMenu(store, menu, 1, 0)
    mergeItem = menuItem(host, '按值合并')
    expect(mergeItem.className).not.toContain('disabled')
    mergeItem.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cell(1).mergeSameValue).toBe(true)
    expect(cell(1).mergeSameValueMode).toBeUndefined()
    host = openMenu(store, menu, 1, 0)
    mergeItem = menuItem(host, '按值合并')
    hideItem = menuItem(host, '同值仅首行显示')
    expect(mergeItem.className).toContain('active')
    expect(hideItem.className).not.toContain('active')
    // 互斥切换：点「同值仅首行显示」→ 切至 hideDuplicate，merge 取消高亮
    hideItem.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cell(1).mergeSameValue).toBe(true)
    expect(cell(1).mergeSameValueMode).toBe('hideDuplicate')
    host = openMenu(store, menu, 1, 0)
    mergeItem = menuItem(host, '按值合并')
    hideItem = menuItem(host, '同值仅首行显示')
    expect(mergeItem.className).not.toContain('active')
    expect(hideItem.className).toContain('active')
    // 二次点击当前项 → 关闭并清两字段
    hideItem.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cell(1).mergeSameValue).toBe(false)
    expect(cell(1).mergeSameValueMode).toBeUndefined()
  })
})
