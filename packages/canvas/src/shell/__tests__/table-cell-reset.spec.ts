// @vitest-environment happy-dom
// common 侧单元格组「恢复默认值」验收：证明图标真的渲染出来了、提示不带数字、
// 且写回作用在整个选区而不是当前展示的那一格。
import { describe, it, expect } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { El } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { tableCellGroup, tableSettingsGroup } from '../table-props'
import { createDefaultOptions } from '@worm-print-platform/core/designer'
import type { TableCell } from '@worm-print-platform/core/designer'

function makeCtx(cellPatches: Partial<TableCell>[]) {
  const store = new DesignerStore()
  store.addElement('table', {
    left: 10, top: 10, width: 150, height: 30,
    tableColWidths: [50, 50, 50],
    tableRows: [{
      id: 'r2', type: 'data', height: 8,
      cells: cellPatches.map((c, i) => ({ id: `c${i + 1}`, formatter: `{f${i}}`, ...c })),
    }],
  })
  const el = store.elements[0]!
  store.selectOne(el.id)
  store.tableSelection = { elementId: el.id, r1: 0, c1: 0, r2: 0, c2: cellPatches.length - 1 }
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  return { store, ctx, el }
}

function paint(node: El | string | Node): HTMLElement {
  const host = document.createElement('div')
  render(node, host)
  return host
}

/** 按标签文本找属性行；已接入的行标签文字在 .pd-label-t 内 */
function rowOf(host: HTMLElement, text: string) {
  const row = [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(text))
  if (!row) throw new Error(`未找到属性行：${text}`)
  return row
}

describe('本包 单元格组「恢复默认值」', () => {
  it('文字溢出行同样挂图标：点击清掉自身值 ⇒ 回落到表格默认（Vue 3 轨 侧同键已接，此处曾漏一行）', () => {
    const { store, ctx, el } = makeCtx([{ textFit: 'shrink' }])
    const host = paint(tableCellGroup(ctx, el))
    const b = rowOf(host, '文字溢出').querySelector<HTMLButtonElement>('.pd-reset-btn')!
    expect(b).toBeTruthy()
    expect(b.dataset.tip).toBe('恢复默认值（跟随表格默认）')
    expect(b.classList.contains('is-dirty')).toBe(true)
    b.click()
    const cells = (store.elements[0]!.options.tableRows as any)[0].cells
    expect(cells.map((c: any) => c.textFit)).toEqual([undefined])
  })

  it('字号行渲染出图标，提示固定「跟随表格默认」且不带数字', () => {
    const { ctx, el } = makeCtx([{ fontSize: 14 }])
    const host = paint(tableCellGroup(ctx, el))
    const b = rowOf(host, '字号').querySelector<HTMLElement>('.pd-reset-btn')!
    expect(b).toBeTruthy()
    expect(b.dataset.tip).toBe('恢复默认值（跟随表格默认）')
    expect(b.classList.contains('is-dirty')).toBe(true)
    expect(b.textContent).toBe('')
  })

  it('未设过的格 ⇒ 灰态', () => {
    const { ctx, el } = makeCtx([{}])
    const host = paint(tableCellGroup(ctx, el))
    expect(rowOf(host, '字号').querySelector('.pd-reset-btn')!.classList.contains('is-dirty')).toBe(false)
  })

  it('点击走整选区写回：三格字号一起回到未设', () => {
    const { store, ctx, el } = makeCtx([{ fontSize: 14 }, { fontSize: 14 }, { fontSize: 9 }])
    const host = paint(tableCellGroup(ctx, el))
    rowOf(host, '字号').querySelector<HTMLButtonElement>('.pd-reset-btn')!.click()
    const cells = (store.elements[0]!.options.tableRows as any)[0].cells
    expect(cells.map((c: any) => c.fontSize)).toEqual([undefined, undefined, undefined])
  })

  it('0 与未设是两个状态：内边距设成 0 仍判已偏离，点击回未设', () => {
    const { store, ctx, el } = makeCtx([{ padding: 0 }])
    const host = paint(tableCellGroup(ctx, el))
    const b = rowOf(host, '内边距').querySelector<HTMLButtonElement>('.pd-reset-btn')!
    expect(b.classList.contains('is-dirty')).toBe(true)
    b.click()
    expect((store.elements[0]!.options.tableRows as any)[0].cells[0].padding).toBeUndefined()
  })

  it('单元格类型 / 内容 / 码制三行不挂图标', () => {
    const { ctx, el } = makeCtx([{ cellType: 'barcode', barcodeType: 'CODE128' }])
    const host = paint(tableCellGroup(ctx, el))
    for (const t of ['单元格类型', '内容', '码制']) {
      expect(rowOf(host, t).querySelector('.pd-reset-btn')).toBeNull()
    }
  })

  /** 标签结构改造（文字包进 .pd-label-t）必须保住 .pd-label 的 textContent，
   *  否则属性搜索与宿主按文本匹配的验收会失配。
   *  注：switchRow 的 title 属性是否随结构改造保留，由 table-row 组的
   *  「表头每页重复」行承载，本文件不涉及，不在此声称已验。 */
  it('全部标签 textContent 不含"默认"二字', () => {
    const { ctx, el } = makeCtx([{ fontSize: 14 }])
    const host = paint(tableCellGroup(ctx, el))
    for (const l of host.querySelectorAll<HTMLElement>('.pd-label')) {
      expect(l.textContent).not.toContain('默认')
    }
  })
})

/** 表格级默认：C2 里最容易被做错的一层——这三项出厂就被写上字面值，删键会让
 *  matrixCellStyle 的判空跳过整条声明、落进 CSS 继承从而改变出纸，所以必须写回字面值。 */
describe('本包 表格级默认「恢复默认值」', () => {
  function makeTableCtx(overrides: Record<string, any> = {}) {
    const store = new DesignerStore()
    store.addElement('table', { ...(createDefaultOptions('table') as any), ...overrides })
    const el = store.elements[0]!
    store.selectOne(el.id)
    const state: ShellState = {
      leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
      openDd: null, collapsedGroups: new Set(), renamingPage: null,
    }
    const ctx: ShellCtx = {
      store, format: new FormatToolbar(store), state,
      repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
    }
    return { store, ctx, el }
  }

  const factory = createDefaultOptions('table') as Record<string, any>

  it('新建表格时三项都是灰态（出厂即被写上字面值，无物可恢复）', () => {
    const t = makeTableCtx()
    const host = paint(tableSettingsGroup(t.ctx, t.el))
    for (const t of ['默认字号', '默认文字颜色', '默认内边距']) {
      expect(rowOf(host, t).querySelector('.pd-reset-btn')!.classList.contains('is-dirty'), `应灰态：${t}`).toBe(false)
    }
  })

  it('改过之后亮态，点击写回字面值而不是删键（删键会改出纸）', () => {
    const { store, ctx, el } = makeTableCtx({
      tableDefaultFontSize: 14, tableDefaultColor: '#ff0000', tableDefaultPadding: 3,
    })
    const host = paint(tableSettingsGroup(ctx, el))
    const o = store.elements[0]!.options as any
    expect(o.tableDefaultFontSize).toBe(14)

    rowOf(host, '默认字号').querySelector<HTMLButtonElement>('.pd-reset-btn')!.click()
    expect(o.tableDefaultFontSize).toBe(factory.tableDefaultFontSize)
    expect(o.tableDefaultFontSize).not.toBeUndefined()

    rowOf(host, '默认内边距').querySelector<HTMLButtonElement>('.pd-reset-btn')!.click()
    expect(o.tableDefaultPadding).toBe(factory.tableDefaultPadding)
  })

  it('数据源字段与列宽两行不挂图标', () => {
    const { ctx, el } = makeTableCtx()
    const host = paint(tableSettingsGroup(ctx, el))
    for (const t of ['列表数据源字段', '列宽']) {
      expect(rowOf(host, t).querySelector('.pd-reset-btn')).toBeNull()
    }
  })
})

describe('单元格对齐控件与布局容器协作', () => {
  const divChild = () => ({ id: 'layout', printElementType: { type: 'div' }, options: { children: [] } }) as never

  it('有布局容器且无直接文本：提示容器内对齐并置灰控件', () => {
    const { ctx, el } = makeCtx([{ formatter: '', children: [divChild()] }])
    const host = paint(tableCellGroup(ctx, el))
    expect(host.querySelector('[data-cell-align-hint]')?.textContent ?? '').toContain('布局容器')
    expect(host.querySelector<HTMLInputElement>('input[name="cell-align"]')!.disabled).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[name="cell-valign"]')!.disabled).toBe(true)
  })

  it('有布局容器但有直接文本：保留提示且控件可用', () => {
    const { ctx, el } = makeCtx([{ formatter: '文本', children: [divChild()] }])
    const host = paint(tableCellGroup(ctx, el))
    expect(host.querySelector('[data-cell-align-hint]')).not.toBeNull()
    expect(host.querySelector<HTMLInputElement>('input[name="cell-align"]')!.disabled).toBe(false)
  })

  it('无布局容器：无提示，即使没有文本控件也可用', () => {
    const { ctx, el } = makeCtx([{ formatter: '' }])
    const host = paint(tableCellGroup(ctx, el))
    expect(host.querySelector('[data-cell-align-hint]')).toBeNull()
    expect(host.querySelector<HTMLInputElement>('input[name="cell-align"]')!.disabled).toBe(false)
  })
})
