// 嵌套表格跨页切片、行片段计划与嵌套测量（Task 7）
import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { paginate } from './pagination-engine.js'
import { normalizeMeasurements } from '../print/measure.js'
import { mmToPixels } from '../print/units.js'
import type { FlowRowFragment, MeasuredElement, PageLayout, TemplateData, TemplateElement } from './types.js'

function tableOpts(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    width: 120,
    tableColWidths: [60, 60],
    dataSource: 'drugs',
    tableRows: [
      { id: 'h', type: 'header', height: 8, repeatOnPage: true, cells: [
        { id: 'hc0', formatter: '{title}' }, { id: 'hc1', formatter: '规格' },
      ] },
      { id: 'd', type: 'data', height: 20, cells: [
        { id: 'dc0', formatter: '{name}' }, { id: 'dc1', formatter: '{spec}' },
      ] },
      { id: 'st', type: 'subtotal', height: 8, cells: [
        { id: 'stc0', formatter: '小计' }, { id: 'stc1', formatter: '{title}' },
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

function makeTemplate(
  divOpts: Record<string, any> = {},
  children: TemplateElement[] = [{ id: 'tbl-nested', type: 'table', options: tableOpts() }],
  extra: Partial<TemplateData> = {},
): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{
      id: 'div-1', type: 'div', options: {
        left: 0, top: 0, width: 180, height: 0,
        dataSource: 'groups', direction: 'column', paginationMode: 'dynamic', gapY: 2,
        children,
        ...divOpts,
      },
    }],
    ...extra,
  } as unknown as TemplateData
}

function dataWithRows(count: number, groups = 1): Record<string, any> {
  return {
    groups: Array.from({ length: groups }, (_, g) => ({
      title: `组${g}`,
      drugs: Array.from({ length: count }, (_, i) => ({ name: `药${g}-${i}`, spec: `${i}g` })),
    })),
  }
}

function nestedBlocksOf(bound: TemplateData): TemplateElement[] {
  const items = bound.elements[0]!.options._divItems as Array<{ elements: TemplateElement[] }>
  return items.map(item => item.elements[0]!)
}

/** 用真实 normalizeMeasurements 构造测量输入：嵌套行高按 blockKey 归属，容器视觉行高单独给出 */
function measurementsOf(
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

function fragmentsOf(pages: PageLayout[], elementId = 'div-1'): FlowRowFragment[][] {
  return pages.map(page => page.sections
    .filter(section => section.elementId === elementId && section.type === 'flow-list-slice')
    .flatMap(section => section.rowFragments ?? []))
}

function diagnosticsOf(pages: PageLayout[]): Array<{ code: string; message: string; blockKey?: string; params?: Record<string, string | number> }> {
  return pages.flatMap(page => page.diagnostics ?? [])
}

function nestedRowHeightsOf(table: TemplateElement, dataRowCount: number): number[] {
  return [8, ...Array(dataRowCount).fill(20), 8, 8, 8]
}

describe('嵌套表格跨页切片与行片段计划', () => {
  it('行组不可拆、跨页重复表头/表脚、每页小计、末页汇总，首片整行项续片仅表格项', () => {
    const tpl = makeTemplate()
    const data = dataWithRows(20)
    const bound = bindData(tpl, data)
    const table = nestedBlocksOf(bound)[0]!
    const blockKey = table.options._blockKey as string
    const measured = measurementsOf(bound, {
      flowRowHeights: [420],
      nested: { [blockKey]: { rowHeights: nestedRowHeightsOf(table, 20) } },
    })
    const pages = paginate(bound, measured)

    expect(pages.length).toBeGreaterThan(1)
    const frags = fragmentsOf(pages)
    expect(frags.every(list => list.length > 0)).toBe(true)
    const nestedFrags = frags.flat().filter(f => f.nested?.blockKey === blockKey)
    expect(nestedFrags.length).toBe(pages.length)

    // 首片含整行项（表格 + 无），续片只含跨页表格项，沿用原 left/placedWidth/span 与冻结 offsetX
    const first = frags[0]![0]!
    expect(first.rowIndex).toBe(0)
    expect(first.gapBefore).toBe(0)
    expect(first.items).toHaveLength(1)
    expect(first.items[0]).toMatchObject({ itemIndex: 0, blockKey, left: 0, placedWidth: 180, span: 1 })
    expect(first.nested).toMatchObject({ blockKey, startRow: 0, subtotal: true, footer: true })
    expect(first.nested?.repeatHeader).toBeFalsy()

    for (let p = 1; p < frags.length; p++) {
      const f = frags[p]![0]!
      expect(f.rowIndex).toBe(0)
      expect(f.gapBefore).toBe(0)
      expect(f.offsetX).toBe(first.offsetX)
      expect(f.items).toEqual([{ itemIndex: 0, blockKey, left: 0, placedWidth: 180, span: 1 }])
      expect(f.nested?.repeatHeader).toBe(true)
      expect(f.nested?.subtotal).toBe(true)
      expect(f.nested?.footer).toBe(true)
      expect(f.nested?.startRow).toBe(nestedFrags[p - 1]!.nested!.endRow)
    }
    const last = nestedFrags[nestedFrags.length - 1]!.nested!
    expect(last.endRow).toBe(21)
    expect(last.summary).toBe(true)
    expect(diagnosticsOf(pages).some(d => d.code === 'nested-table.row-overflow')).toBe(false)
  })

  it('仅末片表脚只在最后一片，重复表头超页仍抛错', () => {
    const tpl = makeTemplate({}, [{ id: 'tbl-nested', type: 'table', options: tableOpts({
      tableRows: [
        { id: 'h', type: 'header', height: 8, repeatOnPage: true, cells: [{ id: 'hc0', formatter: 'H' }, { id: 'hc1', formatter: 'H' }] },
        { id: 'd', type: 'data', height: 20, cells: [{ id: 'dc0', formatter: '{name}' }, { id: 'dc1', formatter: '{spec}' }] },
        { id: 'f', type: 'footer', height: 8, cells: [{ id: 'fc0', formatter: 'F' }, { id: 'fc1', formatter: 'F' }] },
        { id: 'sm', type: 'summary', height: 8, cells: [{ id: 'smc0', formatter: 'S' }, { id: 'smc1', formatter: 'S' }] },
      ],
    }) }])
    const data = dataWithRows(18)
    const bound = bindData(tpl, data)
    const table = nestedBlocksOf(bound)[0]!
    const blockKey = table.options._blockKey as string
    const measured = measurementsOf(bound, {
      nested: { [blockKey]: { rowHeights: [8, ...Array(18).fill(20), 8, 8] } },
    })
    const pages = paginate(bound, measured)
    const nestedFrags = fragmentsOf(pages).flat().filter(f => f.nested?.blockKey === blockKey)
    expect(nestedFrags.filter(f => f.nested?.footer)).toHaveLength(1)
    expect(nestedFrags[nestedFrags.length - 1]!.nested?.footer).toBe(true)
    expect(nestedFrags[nestedFrags.length - 1]!.nested?.summary).toBe(true)

    // 重复表头超高 → 沿用致命抛错口径
    const hugeHeader = makeTemplate({}, [{ id: 'tbl-nested', type: 'table', options: tableOpts({
      tableRows: [
        { id: 'h', type: 'header', height: 300, repeatOnPage: true, cells: [{ id: 'hc0', formatter: 'H' }, { id: 'hc1', formatter: 'H' }] },
        { id: 'd', type: 'data', height: 20, cells: [{ id: 'dc0', formatter: '{name}' }, { id: 'dc1', formatter: '{spec}' }] },
      ],
    }) }])
    const hugeBound = bindData(hugeHeader, dataWithRows(20))
    const hugeTable = nestedBlocksOf(hugeBound)[0]!
    expect(() => paginate(hugeBound, measurementsOf(hugeBound, {
      nested: { [hugeTable.options._blockKey as string]: { rowHeights: [300, ...Array(20).fill(20)] } },
    }))).toThrow(/repeatHeaderOverflow|重复表头/)
  })

  it('居中对齐偏移按完整内容包围盒一次结算并冻结，不按裁剪后项子集重算', () => {
    const tpl = makeTemplate({
      dataSource: undefined, direction: 'row', columns: 0, textAlign: 'center', gapX: 1,
      children: [
        { id: 'tbl-nested', type: 'table', options: tableOpts() },
        { id: 'side', type: 'text', options: { width: 20, height: 8, formatter: '侧栏' } },
      ],
    })
    const bound = bindData(tpl, { ...dataWithRows(20), drugs: dataWithRows(20).groups[0]!.drugs })
    const row = (bound.elements[0]!.options._divRows as any[])[0]!
    expect(row.items.map((it: any) => it.left)).toEqual([0, 121])
    const key = row.items[0]!.elements[0]!.options._blockKey as string
    const measured = measurementsOf(bound, {
      nested: { [key]: { rowHeights: nestedRowHeightsOf(row.items[0]!.elements[0]!, 20) } },
    })
    const pages = paginate(bound, measured)
    const frags = fragmentsOf(pages).flat()
    const frozenOffset = (180 - (120 + 1 + 20)) / 2
    expect(frozenOffset).toBeCloseTo(19.5, 6)
    expect(frags[0]!.items).toHaveLength(2)
    expect(frags[0]!.offsetX).toBeCloseTo(frozenOffset, 6)
    for (const f of frags.slice(1)) {
      expect(f.offsetX).toBeCloseTo(frozenOffset, 6)
      expect(f.gapBefore).toBe(0)
      expect(f.items).toEqual([{ itemIndex: 0, blockKey: key, left: 0, placedWidth: 120, span: 1 }])
    }
  })

  it('gapBefore 仅首片承担：后续视觉行保留原行前间距，续片为 0', () => {
    const tpl = makeTemplate({ gapY: 3 })
    const data = dataWithRows(20, 2)
    const bound = bindData(tpl, data)
    const keys = nestedBlocksOf(bound).map(t => t.options._blockKey as string)
    const measured = measurementsOf(bound, {
      flowRowHeights: [420, 420],
      nested: {
        [keys[0]!]: { rowHeights: nestedRowHeightsOf(nestedBlocksOf(bound)[0]!, 20) },
        [keys[1]!]: { rowHeights: nestedRowHeightsOf(nestedBlocksOf(bound)[1]!, 20) },
      },
    })
    const pages = paginate(bound, measured)
    const frags = fragmentsOf(pages).flat()
    const row1First = frags.find(f => f.rowIndex === 1)
    expect(row1First?.gapBefore).toBe(3)
    expect(frags.filter(f => f.rowIndex === 1).slice(1).every(f => f.gapBefore === 0)).toBe(true)
    expect(frags.filter(f => f.rowIndex === 0).slice(1).every(f => f.gapBefore === 0)).toBe(true)
  })

  it('同一视觉行多个可切片表格降级仅首个跨页，并产 nested-table.multi-split-row', () => {
    const tpl = makeTemplate({
      dataSource: undefined, direction: 'row', width: 260,
      children: [
        { id: 'tbl-a', type: 'table', options: tableOpts() },
        { id: 'tbl-b', type: 'table', options: tableOpts() },
      ],
    })
    const data = { ...dataWithRows(20), drugs: dataWithRows(20).groups[0]!.drugs }
    const bound = bindData(tpl, data)
    const row = (bound.elements[0]!.options._divRows as any[])[0]!
    expect(row.items).toHaveLength(2)
    const keyA = row.items[0]!.elements[0]!.options._blockKey as string
    const keyB = row.items[1]!.elements[0]!.options._blockKey as string
    const measured = measurementsOf(bound, {
      nested: {
        [keyA]: { rowHeights: nestedRowHeightsOf(row.items[0]!.elements[0]!, 20) },
        [keyB]: { rowHeights: nestedRowHeightsOf(row.items[1]!.elements[0]!, 20) },
      },
    })
    const pages = paginate(bound, measured)
    const frags = fragmentsOf(pages)
    expect(frags.length).toBeGreaterThan(1)
    expect(frags[0]![0]!.items).toHaveLength(2)
    for (const f of frags.flat().slice(1)) {
      expect(f.items).toHaveLength(1)
      expect(f.items[0]!.blockKey).toBe(keyA)
    }
    const diags = diagnosticsOf(pages).filter(d => d.code === 'nested-table.multi-split-row')
    expect(diags).toHaveLength(1)
    expect(diags[0]!.message).toContain('div-1')
    expect(pages.some(page => page.warnings?.some(w => w === diags[0]!.message))).toBe(true)
  })

  it('超高行/行组强制落位、页面 overflow 与结构化 row-overflow warning，不死循环不造空白页', () => {
    const tpl = makeTemplate({}, [{ id: 'tbl-nested', type: 'table', options: tableOpts({
      tableRows: [{ id: 'd', type: 'data', height: 300, cells: [
        { id: 'dc0', formatter: '{name}' }, { id: 'dc1', formatter: '{spec}' },
      ] }],
    }) }])
    const bound = bindData(tpl, dataWithRows(1))
    const table = nestedBlocksOf(bound)[0]!
    const blockKey = table.options._blockKey as string
    const measured = measurementsOf(bound, {
      nested: { [blockKey]: { rowHeights: [300] } },
    })
    const pages = paginate(bound, measured)
    expect(pages).toHaveLength(1)
    expect(pages[0]!.overflow).toBe(true)
    const diags = diagnosticsOf(pages).filter(d => d.code === 'nested-table.row-overflow')
    expect(diags).toHaveLength(1)
    expect(diags[0]!.params).toMatchObject({ id: 'tbl-nested', startRow: 0, endRow: 1, measuredHeight: 300, blockKey })
    expect(diags[0]!.blockKey).toBe(blockKey)
    expect(pages[0]!.warnings).toContain(diags[0]!.message)
    expect(fragmentsOf(pages)[0]![0]!.nested).toMatchObject({ blockKey, startRow: 0, endRow: 1 })
  })

  it('普通表格 enabled=false 原子；嵌套 grid 仍按网格规范分页且容量 0 抛错', () => {
    const atomicTpl = makeTemplate({}, [{ id: 'tbl-atomic', type: 'table', options: tableOpts({
      tablePagination: { enabled: false },
    }) }])
    const atomicBound = bindData(atomicTpl, dataWithRows(20, 3))
    const atomicKeys = nestedBlocksOf(atomicBound).map(t => t.options._blockKey as string)
    const atomicMeasured = measurementsOf(atomicBound, {
      flowRowHeights: [420, 420, 420],
      nested: Object.fromEntries(atomicKeys.map(k => [k, { rowHeights: nestedRowHeightsOf(nestedBlocksOf(atomicBound)[0]!, 20) }])),
    })
    const atomicPages = paginate(atomicBound, atomicMeasured)
    expect(fragmentsOf(atomicPages).flat()).toHaveLength(0)

    const gridRows = Array.from({ length: 4 }, (_, i) => ({
      id: `g${i}`, type: 'grid', height: 10,
      cells: [{ id: `gc${i}0`, formatter: '{name}' }, { id: `gc${i}1`, formatter: '{spec}' }],
    }))
    const gridTpl = makeTemplate({}, [{ id: 'tbl-grid', type: 'table', options: tableOpts({
      tableColWidths: [60, 60],
      tableRows: gridRows,
      tableGridMode: 'fixed',
      tableGridRowsPerPage: 4,
      tablePagination: { enabled: false },
    }) }])
    const gridBound = bindData(gridTpl, dataWithRows(11))
    const gridTable = nestedBlocksOf(gridBound)[0]!
    const gridKey = gridTable.options._blockKey as string
    const gridPages = paginate(gridBound, measurementsOf(gridBound, {
      nested: { [gridKey]: { rowHeights: Array(gridTable.options._renderRows.length).fill(10) } },
    }))
    const gridFrags = fragmentsOf(gridPages).flat().filter(f => f.nested?.blockKey === gridKey)
    expect(gridFrags.length).toBeGreaterThan(1)
    expect(gridFrags[0]!.nested?.gridBlank).toBeUndefined()
    expect(gridFrags[gridFrags.length - 1]!.nested?.gridBlank?.count).toBeGreaterThan(0)
  })

  it('固定容器与非页面顶层动态容器内表格不进入行片段切片', () => {
    const fixedTpl = makeTemplate({ paginationMode: 'fixed' })
    const fixedBound = bindData(fixedTpl, dataWithRows(20, 3))
    const fixedPages = paginate(fixedBound, new Map())
    expect(fragmentsOf(fixedPages).flat()).toHaveLength(0)

    const indirectTpl = makeTemplate({
      children: [{
        id: 'inner-div', type: 'div', options: {
          width: 180, height: 0, paginationMode: 'dynamic',
          children: [{ id: 'tbl-indirect', type: 'table', options: tableOpts() }],
        },
      }],
    })
    const indirectBound = bindData(indirectTpl, dataWithRows(20))
    const indirectPages = paginate(indirectBound, new Map())
    expect(fragmentsOf(indirectPages).flat()).toHaveLength(0)
  })
})
