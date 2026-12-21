// 表格单元格首层布局容器：0 宽高在出纸端按单元格内容区解析，固定行高才解析高度。
import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'

const text = (id: string, height = 5) => ({
  id, type: 'text',
  printElementType: { type: 'text' },
  options: { left: 0, top: 0, width: 20, height, formatter: id },
})

function renderTable(options: {
  rowHeight?: number
  divOptions?: Record<string, unknown>
  divChildren?: unknown[]
  tableMode?: string
}): string {
  const template = {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{
      id: 'tbl', type: 'table', printElementType: { type: 'table' },
      options: {
        left: 10, top: 10, width: 100,
        tableColWidths: [100],
        tableDefaultPadding: 0.6,
        ...(options.tableMode ? { tableMode: options.tableMode } : {}),
        tableRows: [{
          id: 'r0', type: 'header',
          ...(options.rowHeight !== undefined ? { height: options.rowHeight } : {}),
          cells: [{
            id: 'c0', formatter: '',
            children: [{
              id: 'nested-div', type: 'div', printElementType: { type: 'div' },
              options: {
                left: 0, top: 0, width: 0, height: 0, padding: 0,
                direction: 'row', columns: 0, gapX: 0, gapY: 0,
                ...options.divOptions,
                children: options.divChildren ?? [text('inner', 5)],
              },
            }],
          }],
        }],
      },
    }],
  }
  const bound = bindData(template as never, {} as never)
  return generateHtml(bound, [], undefined, { isMeasurementPass: true })
}

describe('表格单元格首层布局容器 0 继承（出纸）', () => {
  it('固定行高：宽高继承内容区（包含块原点即内容区原点）', () => {
    const html = renderTable({ rowHeight: 26.7 })
    // cellFitWidth = 100 - 0.6 × 2 = 98.8；cellFitCap = 26.7 - 0.6 × 2 = 25.5
    expect(html).toContain('left:0mm;top:0mm;width:98.8mm;height:25.5mm;')
  })

  it('固定行高 + 垂直居中：内部内容按内容盒剩余高度偏移', () => {
    const html = renderTable({
      rowHeight: 26.7,
      divOptions: { verticalAlign: 'middle' },
    })
    // 内容盒高 25.5，内容高 5 → y = (25.5 - 5) / 2 = 10.25
    expect(html).toContain('top:10.25mm;')
  })

  it('作者显式高度保留，且 top 不加内边距', () => {
    const html = renderTable({
      rowHeight: 26.7,
      divOptions: { height: 10 },
    })
    expect(html).toContain('height:10mm;')
    expect(html).toContain('top:0mm;')
    expect(html).not.toContain('height:25.5mm;')
  })

  it('自适应行高（行高缺失）：height = 0 保持 auto，宽度仍继承', () => {
    const html = renderTable({})
    expect(html).toContain('left:0mm;')
    expect(html).toContain('width:98.8mm;')
    expect(html).toContain('height:auto;')
    expect(html).not.toContain('height:25.5mm;')
  })

  it('内容高于继承高度：不继承高度，保持 auto 不被裁剪', () => {
    const html = renderTable({ rowHeight: 26.7, divChildren: [text('tall', 100)] })
    expect(html).toContain('height:auto;')
    expect(html).not.toContain('height:25.5mm;')
  })

  it('嵌套在首层容器内的子容器不继承单元格高度', () => {
    const html = renderTable({
      rowHeight: 26.7,
      divChildren: [{
        id: 'inner-div', type: 'div', printElementType: { type: 'div' },
        options: { left: 0, top: 0, width: 30, height: 0, padding: 0, children: [text('deep', 4)] },
      }],
    })
    expect(html.match(/height:25\.5mm/g)?.length).toBe(1)
    expect(html).toContain('height:auto;')
  })

  it('普通单元格（无布局容器）不受影响', () => {
    const template = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 'tbl', type: 'table', printElementType: { type: 'table' },
        options: {
          left: 10, top: 10, width: 100, tableColWidths: [100], tableDefaultPadding: 0.6,
          tableRows: [{ id: 'r0', type: 'header', height: 26.7, cells: [{ id: 'c0', formatter: '普通文本' }] }],
        },
      }],
    }
    const html = generateHtml(bindData(template as never, {} as never), [], undefined, { isMeasurementPass: true })
    expect(html).toContain('普通文本')
    expect(html).not.toContain('left:0.6mm;')
  })
})
