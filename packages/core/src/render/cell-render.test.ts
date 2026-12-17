// 端到端：内置 div / cell 经真实绑定 + 出纸 + 分页管线，验证排布、自底向上 autoWidth 与动态分页。

import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import { paginate } from './pagination-engine.js'
import { layoutDivItems, resolveCellAutoWidthMm } from './html-container.js'

const text = (id: string, formatter: string, extra: Record<string, any> = {}) => ({
  id, type: 'text',
  options: { left: 1, top: 1, width: 30, height: 6, formatter, ...extra },
})

function buildTpl(elements: any[]) {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements,
  }
}

function render(elements: any[], data: Record<string, any> = {}): string {
  const bound = bindData(buildTpl(elements) as any, data as any)
  return generateHtml(bound, [], undefined, { isMeasurementPass: true })
}

describe('cell 内置区块端到端渲染', () => {
  it('默认 absolute 模式：子元素按自身 left/top 绝对定位', () => {
    const html = render([{
      id: 'c1', type: 'cell',
      options: {
        left: 10, top: 10, width: 80, height: 20, childLayout: 'absolute',
        children: [
          text('t1', '{name}', { left: 5, top: 2, width: 30, height: 6 }),
          text('t2', '固定', { left: 20, top: 10, width: 30, height: 6 }),
        ],
      },
    }], { name: '甲' })
    expect(html).toContain('print-cell-absolute')
    expect(html).toContain('left:5mm;top:2mm;width:30mm;height:6mm;')
    expect(html).toContain('left:20mm;top:10mm;width:30mm;height:6mm;')
    expect(html).toContain('>甲<')
    expect(html).toContain('>固定<')
  })

  it('flow 模式 + 自底向上 autoWidth：先算 checkboxLabel 真实宽（含方框与间距），再算 cell 宽', () => {
    const tpl = buildTpl([{
      id: 'c-auto', type: 'cell',
      options: {
        left: 10, top: 10, width: 10, height: 6,
        childLayout: 'flow', direction: 'row', gapX: 1, autoWidth: true, padding: 1,
        children: [{
          id: 'cb1', type: 'checkboxLabel',
          options: {
            left: 0, top: 0, width: 10, height: 5,
            formatter: '{label}', checked: '{checked}',
            fontSize: 10, autoWidth: true, labelGap: 1.5,
          },
        }],
      },
    }])
    const bound = bindData(tpl as any, { label: '育肥猪', checked: true })
    const cell = bound.elements[0]!
    const cb = (cell.options as any)._cellChildren[0]!
    // checkboxLabel 宽含方框(~3.53mm)+间距(1.5mm)+3汉字(~10.58mm) > 15mm
    expect(cb.options.width).toBeGreaterThan(15)
    // cell 宽 = cb.width + 左右内边距(2mm)
    expect(cell.options.width).toBeCloseTo(cb.options.width + 2, 1)
    expect(resolveCellAutoWidthMm(cell.options, [cb])).toBeCloseTo(cb.options.width + 2, 1)
  })
})

describe('div 布局容器端到端渲染与分页', () => {
  it('div dataSource 循环（direction=row / column）逐项出图', () => {
    const html = render([{
      id: 'd1', type: 'div',
      options: {
        left: 10, top: 10, width: 80, height: 30,
        dataSource: 'items', direction: 'column', gapY: 1,
        children: [{
          id: 'item-cell', type: 'cell',
          options: { left: 0, top: 0, width: 40, height: 8, children: [text('t1', '{name}')] },
        }],
      },
    }], { items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] })
    expect((html.match(/data-div-index="/g) ?? []).length).toBe(3)
    expect(html).toContain('>A<')
    expect(html).toContain('>B<')
    expect(html).toContain('>C<')
  })

  it('无数据 + fixedColumns×fixedRows：按固定占位补满空槽', () => {
    const html = render([{
      id: 'd2', type: 'div',
      options: {
        left: 10, top: 10, width: 80, height: 30,
        dataSource: 'items', direction: 'row', columns: 3, gapX: 1, gapY: 1,
        fixedColumns: 3, fixedRows: 2,
        children: [{
          id: 'item-cell', type: 'cell',
          options: { left: 0, top: 0, width: 20, height: 8, children: [text('t1', '{name}')] },
        }],
      },
    }], { items: [] })
    expect((html.match(/print-div-placeholder/g) ?? []).length).toBe(6)
  })

  it('双层 div（采样登记动物类别结构）：外层 column → 分组 row → cell → checkboxLabel', () => {
    const html = render([{
      id: 'outer-div', type: 'div',
      options: {
        left: 10, top: 10, width: 90, height: 0, direction: 'column', gapY: 1,
        children: [{
          id: 'group-div', type: 'div',
          options: {
            left: 0, top: 0, width: 0, height: 0,
            direction: 'row', columns: 0, wrap: true, gapX: 2, dataSource: 'animals',
            children: [{
              id: 'tag-cell', type: 'cell',
              options: {
                left: 0, top: 0, width: 10, height: 5,
                childLayout: 'flow', autoWidth: true,
                children: [{
                  id: 'cb', type: 'checkboxLabel',
                  options: { left: 0, top: 0, width: 10, height: 5, formatter: '{label}', checked: '{checked}', autoWidth: true },
                }],
              },
            }],
          },
        }],
      },
    }], {
      animals: [
        { label: '猪', checked: true },
        { label: '种猪', checked: false },
        { label: '育肥猪', checked: true },
      ],
    })
    expect(html).toContain('print-div-nested')
    expect(html).toContain('猪')
    expect(html).toContain('种猪')
    expect(html).toContain('育肥猪')
  })

  it('顶层动态 div 分页：按视觉行切片并计入 gapY，仅顶层直属行输出 data-flow-row-index', () => {
    const tpl = buildTpl([{
      id: 'dyn-div', type: 'div',
      options: {
        left: 10, top: 10, width: 180, height: 20,
        paginationMode: 'dynamic', direction: 'column', gapY: 5,
        dataSource: 'rows',
        children: [{
          id: 'row-cell', type: 'cell',
          options: { left: 0, top: 0, width: 180, height: 60, children: [text('t1', '{title}')] },
        }],
      },
    }])
    const data = { rows: Array.from({ length: 6 }, (_, i) => ({ title: `第${i + 1}项` })) }
    const bound = bindData(tpl as any, data)
    const measureHtml = generateHtml(bound, [], undefined, { isMeasurementPass: true })
    expect((measureHtml.match(/data-flow-row-index="/g) ?? []).length).toBe(6)

    // A4 可用高 277mm，safetyMargin=2 → 275mm，top=10 → 首页预算 265mm
    // 每行 60mm + gapY 5mm：4 行 = 60*4 + 5*3 = 255mm ≤ 265mm；第 5 行 = 320mm > 265mm → 换页
    const measured = new Map([
      ['dyn-div', { id: 'dyn-div', measuredHeight: 385, measuredFlowRowHeights: [60, 60, 60, 60, 60, 60] }],
    ])
    const pages = paginate(bound, measured as any)
    expect(pages.length).toBe(2)
    expect(pages[0]!.sections[0]).toMatchObject({ elementId: 'dyn-div', type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 4 })
    expect(pages[1]!.sections[0]).toMatchObject({ elementId: 'dyn-div', type: 'flow-list-slice', startFlowRow: 4, endFlowRow: 6 })
  })

  it('layoutDivItems：流式换行与固定列位跨列（autoSpan）', () => {
    const flowRows = layoutDivItems(
      [{ width: 30, height: 6 }, { width: 30, height: 8 }, { width: 30, height: 6 }],
      { innerWidth: 70, direction: 'row', columns: 0, gapX: 2, gapY: 1, wrap: true, autoSpan: false, maxSpan: 2 },
    )
    expect(flowRows.length).toBe(2)
    expect(flowRows[0]!.items.length).toBe(2)
    expect(flowRows[0]!.height).toBe(8)
    expect(flowRows[1]!.items.length).toBe(1)

    const colRows = layoutDivItems(
      [{ width: 15, height: 6, contentWidth: 35 }, { width: 15, height: 6, contentWidth: 15 }],
      { innerWidth: 64, direction: 'row', columns: 3, gapX: 2, gapY: 1, wrap: true, autoSpan: true, maxSpan: 2 },
    )
    expect(colRows.length).toBe(1)
    expect(colRows[0]!.items[0]!.span).toBe(2)
    expect(colRows[0]!.items[1]!.span).toBe(1)
  })
})
