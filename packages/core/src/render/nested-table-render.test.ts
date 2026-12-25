// 嵌套表格切片渲染、行片段 HTML 与运行时诊断聚合（Task 8）
import { describe, it, expect } from 'vitest'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import { paginate } from './pagination-engine.js'
import { collectNestedTableRuntimeDiagnostics } from './html-container.js'
import { normalizeMeasurements } from '../print/measure.js'
import { mmToPixels } from '../print/units.js'
import { prepareDocument } from '../print/pipeline.js'
import { createDomHostRuntime } from '../print/dom-host-runtime.js'
import { EXECUTOR, createFakeDriverFactory } from '../print/__tests__/fake-driver.js'
import type { MeasuredElement, PageLayout, TemplateData, TemplateElement } from './types.js'

function tableOpts(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    width: 120,
    tableColWidths: [60, 60],
    dataSource: 'drugs',
    tableRows: [
      { id: 'h', type: 'header', height: 8, repeatOnPage: true, cells: [
        { id: 'hc0', formatter: '名称' }, { id: 'hc1', formatter: '规格' },
      ] },
      { id: 'd', type: 'data', height: 20, cells: [
        { id: 'dc0', formatter: '{name} P{pageIndex}' }, { id: 'dc1', formatter: '{spec}' },
      ] },
      { id: 'st', type: 'subtotal', height: 8, cells: [
        { id: 'stc0', formatter: '小计' }, { id: 'stc1', formatter: '{SUM(qty)}' },
      ] },
      { id: 'f', type: 'footer', height: 8, repeatOnPage: true, cells: [
        { id: 'fc0', formatter: '页脚' }, { id: 'fc1', formatter: '{title}' },
      ] },
      { id: 'sm', type: 'summary', height: 8, cells: [
        { id: 'smc0', formatter: '汇总' }, { id: 'smc1', formatter: '{title}' },
      ] },
    ],
    ...overrides,
  }
}

function makeTemplate(divOpts: Record<string, any> = {}, children?: TemplateElement[]): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{
      id: 'div-1', type: 'div', options: {
        left: 0, top: 0, width: 180, height: 0,
        dataSource: 'groups', direction: 'column', paginationMode: 'dynamic', gapY: 2,
        ...divOpts,
        children: children ?? [{ id: 'tbl-nested', type: 'table', options: tableOpts() }],
      },
    }],
  } as unknown as TemplateData
}

function drugsData(count: number, groups = 1): Record<string, any> {
  return {
    groups: Array.from({ length: groups }, (_, g) => ({
      title: `组${g}`,
      drugs: Array.from({ length: count }, (_, i) => ({ name: `药${g}-${i}`, spec: `${i}g`, qty: i + 1 })),
    })),
  }
}

function firstNestedTable(bound: TemplateData): TemplateElement {
  return (bound.elements[0]!.options._divItems as any[])[0]!.elements[0]!
}

function nestedBlocksMeasurements(
  bound: TemplateData,
  spec: { flowRowHeights?: number[]; nested: Record<string, { rowHeights: number[]; height?: number }> },
): Map<string, MeasuredElement> {
  const nestedBlocks = Object.fromEntries(
    Object.entries(spec.nested).map(([key, block]) => [key, {
      blockKey: key,
      heightPx: mmToPixels(block.height ?? block.rowHeights.reduce((s, h) => s + h, 0)),
      rowHeightsPx: block.rowHeights.map(mmToPixels),
    }]),
  )
  const containerHeight = (spec.flowRowHeights ?? []).reduce((s, h) => s + h, 0)
  return normalizeMeasurements([{
    id: 'div-1',
    heightPx: mmToPixels(Math.max(containerHeight, ...Object.values(spec.nested).map(b => b.height ?? b.rowHeights.reduce((s, h) => s + h, 0)), 0)),
    ...(spec.flowRowHeights ? { rowHeightsPx: spec.flowRowHeights.map(mmToPixels) } : {}),
    nestedBlocks,
  }], bound)
}

function pageHtml(html: string, pageIndex: number): string {
  const pages = html.split(/<section class="print-page[^"]*" data-page="\d+">/)
  return pages[pageIndex + 1] ?? ''
}

describe('嵌套表格切片与行片段 HTML', () => {
  it('每页闭合容器外框，续片仅含嵌套表格项，重复表头/小计/表脚、末页汇总与冻结对齐偏移', () => {
    const tpl = makeTemplate({
      dataSource: undefined, direction: 'row', columns: 0, textAlign: 'center', gapX: 1,
      padding: 2, borderWidth: 1, borderStyle: 'solid', borderColor: '#333', backgroundColor: '#f7f7f7',
    }, [
      { id: 'tbl-nested', type: 'table', options: tableOpts() },
      { id: 'side', type: 'text', options: { width: 20, height: 8, formatter: '侧栏' } },
    ])
    const data = { ...drugsData(20), drugs: drugsData(20).groups[0]!.drugs }
    const bound = bindData(tpl, data)
    const key = firstNestedTable(bound).options._blockKey as string
    const measured = nestedBlocksMeasurements(bound, {
      nested: { [key]: { rowHeights: [8, ...Array(20).fill(20), 8, 8, 8] } },
    })
    const pages = paginate(bound, measured)
    expect(pages.length).toBeGreaterThan(1)
    const html = generateHtml(bound, pages, data)
    const frozenOffset = pages[0]!.sections[0]!.rowFragments![0]!.offsetX
    expect(frozenOffset).toBeCloseTo((180 - 4 - 2 * (25.4 / 72) - (120 + 1 + 20)) / 2, 3)
    expect(pages.every(page => (page.sections[0]!.rowFragments ?? []).every(f => f.offsetX === frozenOffset))).toBe(true)

    for (let p = 0; p < pages.length; p++) {
      const chunk = pageHtml(html, p)
      const slices = chunk.match(/<div class="print-div-slice"/g) ?? []
      expect(slices).toHaveLength(1)
      expect(chunk).toContain('border:1pt solid #333;')
      expect(chunk).toContain('background-color:#f7f7f7;')
      expect(chunk).toContain('padding:2mm 2mm 2mm 2mm;')
      expect(chunk).toContain('overflow:visible;')
      expect(chunk).toContain(`left:${Math.round(frozenOffset * 1000) / 1000}mm`)
      expect(chunk).toContain(`data-block-key="${key}"`)
      expect(chunk).toContain('data-nested-row-index')
      expect(chunk).not.toContain('data-measure-id')
      expect(chunk).not.toContain('data-element-id="tbl-nested"')
      // 每片都有重复表头（首片为原表头）、本片小计与重复表脚
      expect(chunk).toContain('名称')
      expect(chunk).toContain('小计')
      expect(chunk).toContain('页脚')
      // 页码表达式按当前页 pageVars 重算
      expect(chunk).toContain(`P${p + 1}`)
      if (p === 0) expect(chunk).toContain('侧栏')
      else expect(chunk).not.toContain('侧栏')
    }
    const lastChunk = pageHtml(html, pages.length - 1)
    expect(lastChunk).toContain('汇总')
    expect(pageHtml(html, 0)).not.toContain('汇总')
  })

  it('原子嵌套表格保留列宽与 data-fit/data-fit-key，固定容器超高与宽度溢出产结构化诊断并同步 warnings', () => {
    const tpl = makeTemplate({ paginationMode: 'fixed', width: 100, height: 40, padding: 2, borderWidth: 1 })
    const data = drugsData(5)
    const bound = bindData(tpl, data)
    const table = firstNestedTable(bound)
    const key = table.options._blockKey as string
    const measured = nestedBlocksMeasurements(bound, {
      nested: { [key]: { rowHeights: [8, ...Array(5).fill(20), 8, 8, 8] } },
    })
    const pages = paginate(bound, measured)
    collectNestedTableRuntimeDiagnostics(bound, measured, pages)

    const diags = pages.flatMap(p => p.diagnostics ?? [])
    const containerOverflow = diags.find(d => d.code === 'nested-table.container-overflow')
    expect(containerOverflow).toBeDefined()
    expect(containerOverflow!.blockKey).toBe(key)
    expect(containerOverflow!.params).toMatchObject({ id: table.id, containerId: 'div-1', measuredHeight: 132 })
    expect(containerOverflow!.params!.contentHeight).toBeCloseTo(40 - 4 - 2 * (1 * 25.4 / 72), 2)
    const widthOverflow = diags.find(d => d.code === 'nested-table.width-overflow')
    expect(widthOverflow).toBeDefined()
    expect(widthOverflow!.message).toContain('将被容器裁剪')

    for (const page of pages) {
      for (const diag of page.diagnostics ?? []) {
        expect(page.warnings).toContain(diag.message)
      }
    }
    const html = generateHtml(bound, pages, data)
    expect(html).toContain(`data-block-key="${key}"`)
    expect(html).toContain('width:120mm;')
    expect(html).not.toContain('data-measure-id')
  })

  it('动态容器宽度溢出使用动态文案键，PreparedDocument.paginationDiagnostics 聚合非空诊断', async () => {
    const tpl = makeTemplate({ width: 100, height: 0 })
    const data = drugsData(1)
    const bound = bindData(tpl, data)
    const key = firstNestedTable(bound).options._blockKey as string
    const fake = createFakeDriverFactory({
      measurements: [{
        id: 'div-1', heightPx: mmToPixels(50),
        nestedBlocks: {
          [key]: { blockKey: key, heightPx: mmToPixels(52), rowHeightsPx: [mmToPixels(8), mmToPixels(20), mmToPixels(8), mmToPixels(8), mmToPixels(8)] },
        },
      }],
    })
    const runtime = createDomHostRuntime(fake.factory, EXECUTOR)
    const prepared = await prepareDocument({ templateJson: tpl, printData: data }, runtime)
    expect(prepared.paginationDiagnostics?.some(d => d.code === 'nested-table.width-overflow')).toBe(true)
    expect(prepared.paginationDiagnostics!.some(d => d.message.includes('溢出边框显示'))).toBe(true)
    expect(prepared.pageLayouts.some(p => p.warnings?.some(w => prepared.paginationDiagnostics!.some(d => d.message === w)))).toBe(true)
    expect(prepared.diagnostics ?? []).not.toContainEqual(expect.objectContaining({ code: 'nested-table.width-overflow' }))
  })

  it('顶层表格、动态 div 与 flowList 既有 HTML 输出不变', () => {
    const data = drugsData(20)
    const tableTpl: TemplateData = {
      ...makeTemplate(),
      elements: [{ id: 'tbl-top', type: 'table', options: tableOpts() }],
    }
    const boundTable = bindData(tableTpl, data)
    const tableHtml = generateHtml(boundTable, paginate(boundTable, new Map()), data)
    expect(tableHtml).toContain('<table class="print-table" data-element-id="tbl-top" style="border-collapse:collapse;table-layout:fixed;width:120mm;">')
    expect(tableHtml).not.toContain('data-block-key')
    expect(tableHtml).not.toContain('data-nested-row-index')
    const measureHtml = generateHtml(boundTable, [], data, { isMeasurementPass: true })
    expect(measureHtml).toContain('data-row-index="0"')

    const divTpl = makeTemplate({ dataSource: undefined, direction: 'column' }, [
      { id: 'a', type: 'text', options: { width: 40, height: 8, formatter: 'A' } },
      { id: 'b', type: 'text', options: { width: 40, height: 8, formatter: 'B' } },
    ])
    const boundDiv = bindData(divTpl, data)
    const divHtml = generateHtml(boundDiv, paginate(boundDiv, new Map()), data)
    expect(divHtml).toContain('class="print-flow-row print-div-row"')
    expect(divHtml).not.toContain('rowFragments')
    expect(divHtml).not.toContain('data-block-key')

    const flowTpl: TemplateData = {
      ...makeTemplate(),
      elements: [{ id: 'fl-1', type: 'flowList', options: {
        left: 0, top: 0, width: 180, height: 0, flowLayoutMode: 'dynamic',
        flowColumns: 2, flowRowHeight: 10, testData: 'A\nB\nC\nD',
      } }],
    }
    const boundFlow = bindData(flowTpl, data)
    const flowHtml = generateHtml(boundFlow, paginate(boundFlow, new Map()), data)
    expect(flowHtml).toContain('class="print-flowlist-slice"')
    expect(flowHtml).toContain('data-flow-row-index="0"')
  })
})
