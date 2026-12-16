import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'

const template = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [{
    id: 'tbl-1', type: 'table', options: {
      left: 10, top: 10, width: 120, tableColWidths: [60, 60], dataSource: 'list',
      tableRows: [
        { id: 'r0', type: 'header', height: 8, cells: [{ id: 'h0', formatter: '名称' }, { id: 'h1', formatter: '子元素' }] },
        { id: 'r1', type: 'data', height: 20, cells: [
          { id: 'd0', formatter: '{name}' },
          { id: 'd1', formatter: '', children: [{ id: 'n1', type: 'text', options: { left: 1, top: 1, width: 30, height: 6, formatter: '子-{name}' } }] },
        ] },
      ],
    },
  }],
}
const bound = bindData(template as any, { list: [{ name: '甲' }, { name: '乙' }] } as any)
const html = generateHtml(bound, [], undefined, { isMeasurementPass: true })

describe('表格单元格子元素', () => {
  it('每个数据行按各自上下文渲染子树', () => {
    expect(html).toContain('子-甲')
    expect(html).toContain('子-乙')
    expect(html.match(/data-el-id|data-element-id/g)?.length).toBe(1)
  })
  it('嵌套节点不输出 data-measure-id / data-fit', () => {
    const nested = html.slice(html.indexOf('print-nested-element'))
    expect(nested).not.toContain('data-measure-id')
    expect(nested).not.toContain('data-fit')
  })
  it('grid 行单元格不渲染子树', () => {
    const gridBound = bindData({ ...template, elements: [{ ...template.elements[0], options: { ...template.elements[0].options, tableRows: [
      { id: 'g0', type: 'grid', height: 10, cells: [{ id: 'g0c0', formatter: '', children: [{ id: 'gn', type: 'text', options: { formatter: '不应出现' } }] }, { id: 'g0c1', formatter: '' }] },
    ] } }] } as any, {} as any)
    expect(generateHtml(gridBound, [], undefined, { isMeasurementPass: true })).not.toContain('不应出现')
  })
  it('含子元素的单元格顶部对齐，且 position:relative 是有效声明', () => {
    const nestedIdx = html.indexOf('print-nested-element')
    const tdStart = html.lastIndexOf('<td', nestedIdx)
    const tdOpen = html.slice(tdStart, html.indexOf('>', tdStart) + 1)
    expect(tdOpen).toContain('vertical-align:top')
    expect(tdOpen).toContain(';position:relative;')
    expect(tdOpen).not.toMatch(/#000000position/)
  })
})
