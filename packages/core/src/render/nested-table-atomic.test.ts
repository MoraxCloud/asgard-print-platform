import { describe, it, expect } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import { renderNestedElement } from './html-generator.js'
import { resolveTableWidthMm } from './table-width.js'
import type { TemplateData, TemplateElement } from './types.js'

const nestedTableOptions = {
  width: 120,
  tableColWidths: [60, 60],
  dataSource: 'drugs',
  tableRows: [
    { id: 'h0', type: 'header', height: 8, repeatOnPage: true, cells: [
      { id: 'hc0', formatter: '{title} 名称' },
      { id: 'hc1', formatter: '规格' },
    ] },
    { id: 'd0', type: 'data', height: 8, cells: [
      { id: 'dc0', formatter: '{name}' },
      { id: 'dc1', formatter: '{spec}' },
    ] },
    { id: 'st0', type: 'subtotal', height: 8, cells: [
      { id: 'stc0', formatter: '小计' },
      { id: 'stc1', formatter: '{title}' },
    ] },
    { id: 'f0', type: 'footer', height: 8, cells: [
      { id: 'fc0', formatter: '页脚' },
      { id: 'fc1', formatter: '{title}' },
    ] },
    { id: 'sm0', type: 'summary', height: 8, cells: [
      { id: 'smc0', formatter: '汇总' },
      { id: 'smc1', formatter: '{title}' },
    ] },
  ],
}

function makeTemplate(options: Record<string, any> = {}, children?: TemplateElement[]): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{
      id: 'div-1', type: 'div', options: {
        left: 10, top: 10, width: 180, height: 100,
        dataSource: 'groups', direction: 'column', paginationMode: 'dynamic',
        ...options,
        children: children ?? [{ id: 'tbl-nested', type: 'table', options: nestedTableOptions }],
      },
    }],
  } as unknown as TemplateData
}

const printData = {
  groups: [
    { title: '甲组', drugs: [{ name: '黄芪', spec: '20g' }, { name: '当归', spec: '15g' }] },
    { title: '乙组', drugs: [{ name: '红花', spec: '10g' }] },
  ],
}

function measureHtml(template: TemplateData, data: Record<string, any> = printData): string {
  return generateHtml(bindData(template, data), [], data, { isMeasurementPass: true })
}

function finalHtml(template: TemplateData, data: Record<string, any> = printData): string {
  return generateHtml(bindData(template, data), [{ pageIndex: 0, sections: [{ elementId: 'div-1', type: 'element' }] }], data)
}

describe('嵌套表格原子绑定', () => {
  it('容器项上下文中的表格按各自对象字段与明细数组绑定，产出完整渲染行与独立 blockKey', () => {
    const bound = bindData(makeTemplate(), printData)
    const div = bound.elements[0]!
    const items = div.options._divItems as Array<{ elements: TemplateElement[] }>
    expect(items).toHaveLength(2)

    const [first, second] = items.map(it => it.elements[0]!)
    expect(first.options._blockKey).toBeTruthy()
    expect(second.options._blockKey).toBeTruthy()
    expect(first.options._blockKey).not.toBe(second.options._blockKey)

    // 表头/静态行按外层对象绑定，data 行按各自 drugs 明细绑定
    expect(first.options._renderRows[0].cells[0].content).toBe('甲组 名称')
    expect(second.options._renderRows[0].cells[0].content).toBe('乙组 名称')
    expect(first.options._renderRows.filter((r: any) => r.type === 'data').map((r: any) => r.cells[0].content))
      .toEqual(['黄芪', '当归'])
    expect(second.options._renderRows.filter((r: any) => r.type === 'data').map((r: any) => r.cells[0].content))
      .toEqual(['红花'])

    // 原子表格保留完整 _renderRows（含小计/表脚/汇总），不调用 paginateTable 切行
    expect(first.options._renderRows.map((r: any) => r.type))
      .toEqual(['header', 'data', 'data', 'subtotal', 'footer', 'summary'])
    expect(first.options._subtotalTemplates).toHaveLength(1)
    expect(first.options._footerRows).toHaveLength(1)
    expect(first.options._summaryRows).toHaveLength(1)
    expect(first.options._repeatHeaderCount).toBe(1)
    expect(bound._runtimeBlocks?.byKey.size).toBe(2)
  })

  it('网格嵌套表格保留网格行与 _gridBlank，不因原子模式丢失网格配置', () => {
    const gridTemplate = makeTemplate({}, [{
      id: 'tbl-grid', type: 'table', options: {
        ...nestedTableOptions,
        tableRows: [
          { id: 'g0', type: 'grid', height: 10, cells: [
            { id: 'gc0', formatter: '序号' }, { id: 'gc1', formatter: '药品' },
          ] },
        ],
        tableGridMode: 'fixed',
        tableGridRowsPerPage: 4,
      },
    }])
    const bound = bindData(gridTemplate, printData)
    const first = (bound.elements[0]!.options._divItems as any[])[0]!.elements[0]!
    expect(first.options._renderRows.length).toBeGreaterThan(0)
    expect(first.options._gridBlank).toBeTruthy()
  })

  it('容器项或明细为空时沿用现有表格/容器口径，不抛错', () => {
    const emptyGroups = measureHtml(makeTemplate(), { groups: [] })
    expect(emptyGroups).not.toContain('data-block-key')

    const emptyDrugs = bindData(makeTemplate(), { groups: [{ title: '甲组', drugs: [] }] })
    const first = (emptyDrugs.elements[0]!.options._divItems as any[])[0]!.elements[0]!
    expect(first.options._renderRows.map((r: any) => r.type))
      .toEqual(['header', 'subtotal', 'footer', 'summary'])
    expect(measureHtml(makeTemplate(), { groups: [{ title: '甲组', drugs: [] }] })).toContain('甲组 名称')
  })
})

describe('嵌套表格原子渲染', () => {
  it('renderNestedElement 对 table 输出完整表格，含列宽、data-block-key、data-fit 与行归属', () => {
    const bound = bindData(makeTemplate(), printData)
    const nested = (bound.elements[0]!.options._divItems as any[])[0]!.elements[0] as TemplateElement
    const html = renderNestedElement(nested)

    expect(html).not.toBe('')
    expect(html).toContain('<table class="print-table"')
    expect(html).toContain(`data-block-key="${nested.options._blockKey}"`)
    expect(html).toContain('width:120mm;')
    expect(html).toContain('<col style="width:60mm;">')
    expect(html).toContain('甲组 名称')
    expect(html).toContain('黄芪')
    expect(html).toContain('小计')
    expect(html).toContain('页脚')
    expect(html).toContain('汇总')
    // 不输出顶层测量与元素标识，行使用嵌套专用索引
    expect(html).not.toContain('data-measure-id')
    expect(html).not.toContain('data-element-id')
    expect(html).not.toContain('data-row-index')
    expect(html).toContain('data-nested-row-index="0"')
    expect(html).toContain('data-nested-row-index="5"')
    expect(html).not.toContain('height:100mm')
  })

  it('嵌套单元格保留 data-fit / data-fit-key，并使用 blockKey 前缀', () => {
    const tpl = makeTemplate({}, [{
      id: 'tbl-shrink', type: 'table', options: {
        ...nestedTableOptions,
        tableRows: [
          { id: 'd0', type: 'data', height: 8, cells: [
            { id: 'dc0', formatter: '{name}', textFit: 'shrink' },
            { id: 'dc1', formatter: '{spec}' },
          ] },
        ],
      },
    }])
    const bound = bindData(tpl, printData)
    const nested = (bound.elements[0]!.options._divItems as any[])[0]!.elements[0] as TemplateElement
    const html = renderNestedElement(nested)
    const key = `${nested.options._blockKey}#b#0:0`
    expect(html).toContain('data-fit="shrink"')
    expect(html).toContain(`data-fit-key="${key}"`)
  })

  it('完整测量趟产出两个独立表格实例，且顶层表格 HTML 格式不变', () => {
    const html = measureHtml(makeTemplate())
    const blockKeys = [...html.matchAll(/data-block-key="([^"]+)"/g)].map(m => m[1])
    expect(blockKeys).toHaveLength(2)
    expect(new Set(blockKeys).size).toBe(2)
    expect(html).toContain('甲组 名称')
    expect(html).toContain('乙组 名称')
    expect(html).toContain('黄芪')
    expect(html).toContain('红花')
    expect(html).not.toContain('data-row-index')
    expect(html).toContain('data-measure-id="div-1"')
    // 顶层锚点只输出一次标识，嵌套表格不冒用顶层标识
    expect(html.match(/data-measure-id="div-1"/g)).toHaveLength(1)
    expect(html).not.toContain('data-element-id="tbl-nested"')

    const topLevel = generateHtml(bindData({
      ...makeTemplate(),
      elements: [{ id: 'tbl-top', type: 'table', options: nestedTableOptions }],
    }, printData), [], printData, { isMeasurementPass: true })
    expect(topLevel).toContain('data-measure-id="tbl-top"')
    expect(topLevel).toContain('data-element-id="tbl-top"')
    expect(topLevel).toContain('data-row-index="0"')
    expect(topLevel).not.toContain('data-block-key')
    expect(topLevel).not.toContain('data-nested-row-index')
  })

  it('嵌套表格保持自身列宽不缩放，动态容器 overflow:visible、固定容器沿用 overflow 缺省 hidden', () => {
    const dynamicHtml = measureHtml(makeTemplate())
    expect(dynamicHtml).toContain('overflow:visible;')
    expect(dynamicHtml.match(/<table class="print-table"[^>]*width:120mm;/g)?.length).toBe(2)

    const fixedHtml = measureHtml(makeTemplate({ paginationMode: 'fixed' }))
    const outer = fixedHtml.match(/<div class="print-element"[^>]*data-measure-id="div-1"[^>]*>/)?.[0] ?? ''
    expect(outer).toContain('overflow:hidden;')
    expect(outer).not.toContain('overflow:visible;')
    expect(fixedHtml.match(/<div class="print-div-row"[^>]*style="[^"]*overflow:visible/g)).toBeNull()
    expect(fixedHtml.match(/<table class="print-table"[^>]*width:120mm;/g)?.length).toBe(2)
  })

  it('最终趟与测量趟输出相同的块键与嵌套行索引', () => {
    const measure = measureHtml(makeTemplate())
    const final = finalHtml(makeTemplate())
    const keys = (html: string): string[] => [...html.matchAll(/data-block-key="([^"]+)"/g)].map(m => m[1]!)
    const rowIndexes = (html: string): string[] => [...html.matchAll(/data-nested-row-index="(\d+)"/g)].map(m => m[1]!)
    expect(keys(final)).toEqual(keys(measure))
    expect(rowIndexes(final)).toEqual(rowIndexes(measure))
    expect(final).not.toContain('data-measure-id')
    expect(final).toContain('data-element-id="div-1"')
    expect(resolveTableWidthMm(nestedTableOptions)).toBe(120)
  })
})
