// print-render/src/pagination-engine.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { paginate, tableDesignBottom, DEFAULT_SAFETY_MARGIN } from './pagination-engine.js'
import type { TemplateData, MeasuredElement } from './types.js'
import { getLocale, setLocale } from '../i18n/index.js'

let previousLocale: string
beforeAll(() => {
  previousLocale = getLocale()
  setLocale('zh-CN')
})
afterAll(() => {
  setLocale(previousLocale)
})

describe('tableDesignBottom：表格设计底部 = top + max(options.height, Σ 行高)', () => {
  it('实测回写高度 > 行高之和：以视觉底部为准（紧贴元素偏移归 0）', () => {
    // 复现 bug：goodsTable top=31，行高和 42，实测回写 45.77 → 旧口径误报底部 73，多算 3.77mm 间距
    const el: any = {
      type: 'table',
      options: {
        top: 31,
        height: 45.77,
        tableRows: [
          { height: 8 }, { height: 8 }, { height: 8 }, { height: 9 }, { height: 9 },
        ],
      },
    }
    expect(tableDesignBottom(el)).toBeCloseTo(31 + 45.77, 6)
  })

  it('options.height 缺失/小于行高之和：以行高之和为物理下界，避免跟随元素负偏移叠压', () => {
    const rows = [{ height: 8 }, { height: 8 }, { height: 8 }]
    const missing: any = { type: 'table', options: { top: 10, tableRows: rows } }
    const underestimated: any = { type: 'table', options: { top: 10, height: 5, tableRows: rows } }
    expect(tableDesignBottom(missing)).toBeCloseTo(10 + 24, 6)
    expect(tableDesignBottom(underestimated)).toBeCloseTo(10 + 24, 6)
  })

  it('无 tableRows：回退 options.height', () => {
    const el: any = { type: 'table', options: { top: 4, height: 16 } }
    expect(tableDesignBottom(el)).toBeCloseTo(20, 6)
  })
})

/** A4 竖版，边距 10，无页眉页脚 → contentHeight 277，可用 275（扣 2mm 安全余量） */
function makeTemplate(tableEl: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [tableEl as any],
  }
}

/** rowspanAt: 行索引 → 该行首格 rowspan 值 */
function makeTable(rowCount: number, repeatCount: number, rowspanAt: Record<number, number> = {}) {
  const renderRows = Array.from({ length: rowCount }, (_, r) => ({
    type: r < repeatCount ? 'header' : 'data',
    height: 8,
    cells: [
      { content: '', rowspan: rowspanAt[r] ?? 1, colspan: 1, merged: false },
      { content: '', rowspan: 1, colspan: 1, merged: false },
    ],
  }))
  return {
    id: 'tbl-1', type: 'table',
    options: { left: 0, top: 0, width: 100, _renderRows: renderRows, _repeatHeaderCount: repeatCount },
    tablePagination: { enabled: true },
  }
}

function measure(rowHeights: number[], repeatCount: number): Map<string, MeasuredElement> {
  return new Map([['tbl-1', {
    id: 'tbl-1',
    measuredHeight: rowHeights.reduce((s, h) => s + h, 0),
    measuredRowHeights: rowHeights,
    repeatHeaderHeight: rowHeights.slice(0, repeatCount).reduce((s, h) => s + h, 0),
  }]])
}

describe('paginateTable 行组切片', () => {
  it('8 行×50mm、1 重复表头行：首片 0-5，次片 5-8 带 repeatHeader', () => {
    const el = makeTable(8, 1)
    const pages = paginate(makeTemplate(el), measure(Array(8).fill(50), 1))
    expect(pages).toHaveLength(2)
    expect(pages[0].sections[0]).toMatchObject({ type: 'table-slice', startRow: 0, endRow: 5 })
    expect(pages[0].sections[0].repeatHeader).toBeUndefined()
    expect(pages[1].sections[0]).toMatchObject({ startRow: 5, endRow: 8, repeatHeader: true })
  })

  it('rowspan 覆盖行 keep-together：组不被拆开', () => {
    // 行高 100，行 1 的首格 rowspan=2 → 行 1-2 同组
    const el = makeTable(4, 0, { 1: 2 })
    const pages = paginate(makeTemplate(el), measure(Array(4).fill(100), 0))
    // 首页放行 0（100）后组（200）放不下 → 切片 [0,1)，组整体进次页
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 1 })
    expect(pages[1].sections[0].startRow).toBe(1)
    expect(pages[1].sections[0].endRow).toBeGreaterThanOrEqual(3)
  })

  it('静态 rowspan 段仍 keep-together：整段移页不拆开（存量合并语义）', () => {
    // 模板静态合并的 rowspan 主格 + merged 占位格：分页按主格 span 视为同组
    const el = makeTable(4, 0, { 1: 2 })
    const mergedCell = (el.options._renderRows as any[])[2]!.cells[0]!
    mergedCell.merged = true
    mergedCell.content = ''
    const pages = paginate(makeTemplate(el), measure(Array(4).fill(100), 0))
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 1 })
    expect(pages[1].sections[0].startRow).toBe(1)
    expect(pages[1].sections[0].endRow).toBeGreaterThanOrEqual(3)
  })

  it('按值合并声明不参与行组：mergeSameValue 只是渲染期归并，分页照常逐行切片', () => {
    // 绑定阶段不再写 rowspan → 分页看不到任何跨行主格，长明细不会被锚成一整段
    const el = makeTable(8, 1)
    for (const row of el.options._renderRows as any[]) {
      if (row.type === 'data') row.cells[0].mergeSameValue = true
    }
    const pages = paginate(makeTemplate(el), measure(Array(8).fill(50), 1))
    expect(pages).toHaveLength(2)
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 5 })
    expect(pages[1].sections[0]).toMatchObject({ startRow: 5, endRow: 8 })
  })

  it('repeatCount=0 的后续切片不带 repeatHeader', () => {
    const el = makeTable(8, 0)
    const pages = paginate(makeTemplate(el), measure(Array(8).fill(50), 0))
    expect(pages.length).toBeGreaterThan(1)
    expect(pages[1].sections[0].repeatHeader).toBeUndefined()
  })

  it('enabled=false 整表不拆', () => {
    const el = makeTable(10, 1)
    ;(el as any).tablePagination = { enabled: false }
    const pages = paginate(makeTemplate(el), measure(Array(10).fill(50), 1))
    expect(pages).toHaveLength(1)
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 10 })
  })

  it('重复表头高度超页 → 抛错', () => {
    const el = makeTable(3, 1)
    expect(() => paginate(makeTemplate(el), measure([300, 50, 50], 1)))
      .toThrow(/重复表头/)
  })

  it('单组高于整页 → 允许溢出不死循环', () => {
    const el = makeTable(3, 0, { 0: 2 }) // 行 0-1 同组，共 400mm > 275
    const pages = paginate(makeTemplate(el), measure([200, 200, 50], 0))
    const sections = pages.flatMap(p => p.sections)
    expect(sections.some(s => s.startRow === 0 && (s.endRow ?? 0) >= 2)).toBe(true)
  })
})

describe('表格表头按起始行部分续页重复', () => {
  const cell = (content = '') => ({ content, rowspan: 1, colspan: 1, merged: false })

  function partialTable(opts: {
    headerHeights: number[]
    dataCount: number
    dataHeight: number
    repeatStart: number
    repeatCount: number
    footer?: { height: number; repeat: boolean }
  }) {
    const headerRows = opts.headerHeights.map((height, i) => ({
      type: 'header', height, cells: [cell(`H${i + 1}`)],
    }))
    const dataRows = Array.from({ length: opts.dataCount }, (_, i) => ({
      type: 'data', height: opts.dataHeight, cells: [cell(`D${i + 1}`)],
    }))
    const footerRows = opts.footer
      ? [{ type: 'footer', height: opts.footer.height, cells: [cell('F')] }]
      : []
    const renderRows = [...headerRows, ...dataRows, ...footerRows]
    const heights = renderRows.map(r => r.height)
    const repeatHeaderHeight = heights
      .slice(opts.repeatStart, opts.repeatStart + opts.repeatCount)
      .reduce((s, h) => s + h, 0)
    const table = {
      id: 'tbl-1', type: 'table',
      options: {
        left: 0, top: 0, width: 100, height: heights.reduce((s, h) => s + h, 0),
        tableRows: [...headerRows, ...dataRows],
        _renderRows: renderRows,
        _repeatHeaderStart: opts.repeatStart,
        _repeatHeaderCount: opts.repeatCount,
        ...(opts.footer ? { _footerRows: footerRows, _repeatFooter: opts.footer.repeat } : {}),
      },
      tablePagination: { enabled: true },
    }
    const measured = new Map<string, MeasuredElement>([['tbl-1', {
      id: 'tbl-1',
      measuredHeight: heights.reduce((s, h) => s + h, 0),
      measuredRowHeights: heights,
      repeatHeaderHeight,
    }]])
    return { tpl: makeTemplate(table), measured }
  }

  it('4 行表头仅第 4 行重复：首页完整表头 + 明细，续页只扣第 4 行高度，表脚仅末片', () => {
    const { tpl, measured } = partialTable({
      headerHeights: [50, 50, 50, 50],
      dataCount: 8,
      dataHeight: 50,
      repeatStart: 3,
      repeatCount: 1,
      footer: { height: 6, repeat: false },
    })
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(3)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices).toHaveLength(3)
    expect(slices[0]).toMatchObject({ startRow: 0, endRow: 5 })
    expect(slices[0]!.repeatHeader).toBeUndefined()
    expect(slices[0]!.footer).toBeUndefined()
    expect(slices[1]).toMatchObject({ startRow: 5, endRow: 9, repeatHeader: true })
    expect(slices[1]!.footer).toBeUndefined()
    expect(slices[2]).toMatchObject({ startRow: 9, endRow: 12, repeatHeader: true, footer: true })
    expect(measured.get('tbl-1')!.repeatHeaderHeight).toBe(50)
  })

  it('末尾两行表头作为一段重复，续页按两行高度扣减', () => {
    const { tpl, measured } = partialTable({
      headerHeights: [10, 10, 20, 30],
      dataCount: 8,
      dataHeight: 40,
      repeatStart: 2,
      repeatCount: 2,
    })
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices).toHaveLength(2)
    expect(slices[0]).toMatchObject({ startRow: 0, endRow: 9 })
    expect(slices[0]!.repeatHeader).toBeUndefined()
    expect(slices[1]).toMatchObject({ startRow: 9, endRow: 12, repeatHeader: true })
    expect(measured.get('tbl-1')!.repeatHeaderHeight).toBe(50)
  })

  it('页尾剩余空间放不下完整表头时整块表头移页，不在表头中间断开', () => {
    const base = partialTable({
      headerHeights: [40, 40, 40, 40],
      dataCount: 5,
      dataHeight: 40,
      repeatStart: 3,
      repeatCount: 1,
    })
    const tableEl = base.tpl.elements[0]!
    const tpl = makeTemplate({
      ...tableEl,
      options: { ...tableEl.options, top: 140 },
    })
    tpl.elements.unshift({
      id: 'pre', type: 'text',
      options: { left: 0, top: 0, width: 100, height: 130 },
    } as any)
    base.measured.set('pre', { id: 'pre', measuredHeight: 130 })

    // 首页剩余 145mm：4 行表头共 160mm 放不下 → 整表移到下一页（首页不留半截表头）
    const pages = paginate(tpl, base.measured)
    expect(pages).toHaveLength(3)
    expect(pages[0]!.sections.map(s => s.elementId)).toEqual(['pre'])
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices).toHaveLength(2)
    expect(slices[0]).toMatchObject({ startRow: 0, endRow: 6 })
    expect(slices[0]!.repeatHeader).toBeUndefined()
    expect(slices[1]).toMatchObject({ startRow: 6, endRow: 9, repeatHeader: true })
  })

  it('重复表头溢出判定按实际后缀高度，不按完整表头区', () => {
    const { tpl, measured } = partialTable({
      headerHeights: [300, 10, 10, 10],
      dataCount: 1,
      dataHeight: 10,
      repeatStart: 3,
      repeatCount: 1,
    })
    expect(() => paginate(tpl, measured)).not.toThrow()
  })
})

describe('分页配置读取位置（options 内）', () => {
  it('pagination 在 options 内时 pageable=false 生效（超高也不换页）', () => {
    const tpl: any = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 'e1', type: 'text',
        options: { left: 10, top: 10, width: 50, height: 300, pagination: { pageable: false, keepWithNext: false } },
      }],
    }
    const measured = new Map([['e1', { id: 'e1', measuredHeight: 300 }]])
    const pages = paginate(tpl, measured)
    // pageable=false 的元素恒在第一页，即使超高 300mm > 275mm 也不换页
    expect(pages).toHaveLength(1)
    expect(pages[0].sections[0].elementId).toBe('e1')
  })

  it('动态表格分页后，pageable=false 元素仍只落在第一页设计坐标', () => {
    const table = makeTable(6, 0)
    table.options.height = 54
    const tpl = makeTemplate(table)
    tpl.elements.push({
      id: 'attachments', type: 'text',
      options: {
        left: 110, top: 10, width: 80, height: 5, rotate: 90,
        pagination: { pageable: false, keepWithNext: false },
      },
    } as any)
    const measured = measure(Array(6).fill(100), 0)
    measured.set('attachments', { id: 'attachments', measuredHeight: 5 })

    const pages = paginate(tpl, measured)

    expect(pages).toHaveLength(3)
    expect(pages.map(page => page.sections.filter(section => section.elementId === 'attachments')))
      .toEqual([
        [{ elementId: 'attachments', type: 'element', renderTop: 10 }],
        [],
        [],
      ])
  })

  it('tablePagination 在 options 内时 enabled=false 生效（超高也整表不拆）', () => {
    const tpl: any = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{
        id: 't1', type: 'table',
        options: {
          left: 10, top: 10, width: 100, tablePagination: { enabled: false },
          _renderRows: [
            { type: 'header', height: 100, cells: [] },
            { type: 'data', height: 100, cells: [] },
            { type: 'data', height: 100, cells: [] },
          ],
        },
      }],
    }
    const measured = new Map([['t1', { id: 't1', measuredHeight: 300, measuredRowHeights: [100, 100, 100], repeatHeaderHeight: 100 }]])
    const pages = paginate(tpl, measured)
    // 未启用分页：整表单片，不因超高切页
    expect(pages).toHaveLength(1)
    expect(pages[0].sections[0]).toMatchObject({ type: 'table-slice', startRow: 0, endRow: 3 })
  })
})

// ─── 表格下方元素：设计坐标 + 末页预检 ───

/** 表格设计 3 行×8mm（header/data/summary）→ 设计底部 = top(10) + 24 = 34 */
function makeBelowTable(): Record<string, any> {
  const renderRows = Array.from({ length: 30 }, (_, r) => ({
    type: r < 1 ? 'header' : 'data', height: 8,
    cells: [{ content: `row${r}`, rowspan: 1, colspan: 1, merged: false }],
  }))
  return {
    id: 'tbl-1', type: 'table',
    options: {
      left: 10, top: 10, width: 100, height: 24,
      tableRows: [
        { type: 'header', height: 8, cells: [] },
        { type: 'data', height: 8, cells: [] },
        { type: 'summary', height: 8, cells: [] },
      ],
      _renderRows: renderRows,
      _repeatHeaderCount: 1,
    },
    tablePagination: { enabled: true },
  }
}

describe('表格下方元素：设计坐标 + 末页预检', () => {
  it('表格跨页且末片压住下方签名时，尾元素贴合末片实际底部并保持设计间隙', () => {
    const tpl: TemplateData = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        makeBelowTable() as any,
        { id: 'sign', type: 'text', options: { left: 10, top: 39, width: 80, height: 8, formatter: '签字' } } as any,
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', {
        id: 'tbl-1',
        measuredHeight: 300,
        measuredRowHeights: Array(30).fill(10),
        repeatHeaderHeight: 10,
      }],
      ['sign', { id: 'sign', measuredHeight: 8 }],
    ])
    const pages = paginate(tpl, measured)
    // 续页末片：重复表头 10 + 10 行 100 = 110，越过签名设计 top 39，但整页仍放得下
    expect(pages).toHaveLength(2)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices[slices.length - 1]).toMatchObject({ elementId: 'tbl-1', endRow: 30 })
    // 末片实际底部 40（重复表头 10 + 3 行 30），叠加设计间隙 5（签名 39 − 表格设计底部 34）
    const sign = pages[1].sections.find(s => s.elementId === 'sign')!
    expect(sign).toMatchObject({ type: 'element', renderTop: 45 })
  })

  it('表格续页末片能压住尾元素时，尾元素贴合实际底部而不是拆出近空续页', () => {
    const tpl: TemplateData = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        makeBelowTable() as any,
        { id: 'sign', type: 'text', options: { left: 10, top: 39, width: 80, height: 8, formatter: '签字' } } as any,
      ],
    }
    // 末片：续页重复表头 10 + 2 行 20 = 30，落在 top 30，越过签名设计 top 39
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', {
        id: 'tbl-1',
        measuredHeight: 260,
        measuredRowHeights: Array(30).fill(10),
        repeatHeaderHeight: 10,
      }],
      ['sign', { id: 'sign', measuredHeight: 8 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices[slices.length - 1]).toMatchObject({ elementId: 'tbl-1', endRow: 30 })
    // 贴合：末片实际底部 40（重复表头 10 + 3 行 30）+ 设计间隙 5 = 45
    expect(pages[1]!.sections.find(s => s.elementId === 'sign')).toMatchObject({
      type: 'element', renderTop: 45,
    })
  })

  it('表格首片长高但整页放得下时，尾元素随表格下推而不是拆页', () => {
    const bodyRows = Array.from({ length: 5 }, () => ({ type: 'data', height: 8, cells: [] }))
    const renderRows = [
      { type: 'header', height: 8, cells: [] },
      ...bodyRows,
      { type: 'summary', height: 7, cells: [] },
    ]
    const tpl: TemplateData = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 14, elements: [] },
      footer: { height: 18, elements: [] },
      elements: [
        {
          id: 'tbl-1', type: 'table',
          options: {
            left: 0, top: 156, width: 190, height: 23,
            tableRows: [
              { type: 'header', height: 8, cells: [] },
              { type: 'data', height: 8, cells: [] },
              { type: 'summary', height: 7, cells: [] },
            ],
            _renderRows: renderRows,
            _repeatHeaderCount: 1,
            _summaryRows: [{ type: 'summary', height: 7, cells: [] }],
          },
          tablePagination: { enabled: true },
        } as any,
        { id: 'note', type: 'text', options: { left: 0, top: 183, width: 190, height: 6 } } as any,
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', {
        id: 'tbl-1',
        measuredHeight: 55,
        measuredRowHeights: [8, 8, 8, 8, 8, 8, 7],
        repeatHeaderHeight: 8,
      }],
      ['note', { id: 'note', measuredHeight: 6 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-1')).toMatchObject({
      type: 'table-slice', startRow: 0, endRow: 6, summary: true,
    })
    expect(pages[0]!.sections.find(s => s.elementId === 'note')).toMatchObject({
      type: 'element', renderTop: 215,
    })
  })

  it('A5 横向：末片低于设计底部时，签名随实底上移并保持设计间隙', () => {
    const renderRows = [
      { type: 'header', height: 8, cells: [] },
      ...Array.from({ length: 10 }, () => ({ type: 'data', height: 10, cells: [] })),
    ]
    const tpl: TemplateData = {
      paperSize: 'A5', orientation: 'landscape',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 10, elements: [] },
      footer: { height: 10, elements: [] },
      elements: [
        {
          id: 'goods', type: 'table',
          options: {
            left: 0, top: 16, width: 190, height: 40,
            tableRows: [{ type: 'header', height: 8, cells: [] }, { type: 'data', height: 10, cells: [] }],
            _renderRows: renderRows,
            _repeatHeaderCount: 1,
          },
          tablePagination: { enabled: true },
        } as any,
        {
          id: 'sign', type: 'text',
          options: { left: 145, top: 100.21, width: 42, height: 5.3, formatter: '客户签字：' },
        } as any,
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['goods', {
        id: 'goods',
        measuredHeight: 108,
        measuredRowHeights: [8, ...Array(10).fill(10)],
        repeatHeaderHeight: 8,
      }],
      ['sign', { id: 'sign', measuredHeight: 5.3 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    // 末片实际底部 18（重复表头 8 + 1 行 10），设计间隙 44.21（100.21 − 设计底部 56）→ 62.21
    const sign = pages[1]!.sections.find(s => s.elementId === 'sign')!
    expect(sign).toMatchObject({ type: 'element' })
    expect(sign.renderTop).toBeCloseTo(62.21, 6)
  })

  it('与表格横向不相交、但设计上位于表格下方的签名，续页同样保持设计 top', () => {
    const renderRows = [
      { type: 'header', height: 8, cells: [] },
      ...Array.from({ length: 10 }, () => ({ type: 'data', height: 10, cells: [] })),
    ]
    const tpl: TemplateData = {
      paperSize: 'A5', orientation: 'landscape',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 10, elements: [] },
      footer: { height: 10, elements: [] },
      elements: [
        {
          id: 'goods', type: 'table',
          options: {
            left: 0, top: 16, width: 100, height: 40,
            tableRows: [{ type: 'header', height: 8, cells: [] }, { type: 'data', height: 10, cells: [] }],
            _renderRows: renderRows,
            _repeatHeaderCount: 1,
          },
          tablePagination: { enabled: true },
        } as any,
        {
          id: 'sign', type: 'text',
          options: { left: 145.7, top: 100.21, width: 42.3, height: 5.3, formatter: '客户签字：' },
        } as any,
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['goods', {
        id: 'goods',
        measuredHeight: 108,
        measuredRowHeights: [8, ...Array(10).fill(10)],
        repeatHeaderHeight: 8,
      }],
      ['sign', { id: 'sign', measuredHeight: 5.3 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    expect(pages[1]!.sections.find(s => s.elementId === 'sign')).toMatchObject({
      type: 'element',
      renderTop: 100.21,
    })
  })

  it('固定在表格下方的元素不参与末页预检，不因重叠而回退行', () => {
    const tpl: TemplateData = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        makeBelowTable() as any,
        {
          id: 'stamp', type: 'text',
          options: { left: 10, top: 39, width: 80, height: 8, formatter: '固定角标', fixed: true },
        } as any,
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', {
        id: 'tbl-1',
        measuredHeight: 300,
        measuredRowHeights: Array(30).fill(10),
        repeatHeaderHeight: 10,
      }],
      ['stamp', { id: 'stamp', measuredHeight: 8 }],
    ])
    const pages = paginate(tpl, measured)
    // fixed 元素按设计坐标叠加，不触发表格末尾行回退
    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections.find(s => s.elementId === 'stamp')).toMatchObject({
        type: 'element',
        renderTop: 39,
      })
    }
  })
})

describe('换页后内容从页顶开始（renderTop）', () => {
  it('双表：静态小表 + 动态大表跨页，第 2/3 页切片 renderTop=0，首片为设计 top', () => {
    // 静态表 top=10，3 行×8mm；动态表 top=40，12 行×50mm → 跨 3 页
    const mkRows = (n: number, h: number) => Array.from({ length: n }, () => ({
      type: 'data', height: h,
      cells: [{ content: '', rowspan: 1, colspan: 1, merged: false }],
    }))
    const tpl: any = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [
        { id: 'tbl-static', type: 'table', options: { left: 0, top: 10, width: 100, _renderRows: mkRows(3, 8), _repeatHeaderCount: 0 }, tablePagination: { enabled: true } },
        { id: 'tbl-dyn', type: 'table', options: { left: 0, top: 40, width: 100, _renderRows: mkRows(12, 50), _repeatHeaderCount: 0 }, tablePagination: { enabled: true } },
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['tbl-static', { id: 'tbl-static', measuredHeight: 24, measuredRowHeights: [8, 8, 8] }],
      ['tbl-dyn', { id: 'tbl-dyn', measuredHeight: 600, measuredRowHeights: Array(12).fill(50) }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(3)
    // 页1：静态表设计 top=10；动态表首片设计 top=40
    expect(pages[0].sections[0]).toMatchObject({ elementId: 'tbl-static', startRow: 0, endRow: 3, renderTop: 10 })
    expect(pages[0].sections[1]).toMatchObject({ elementId: 'tbl-dyn', startRow: 0, endRow: 5, renderTop: 40 })
    // 页2/页3 续片从内容区顶部(0)开始，不再偏移动态表设计 top
    expect(pages[1].sections[0]).toMatchObject({ elementId: 'tbl-dyn', startRow: 5, endRow: 10, renderTop: 0 })
    expect(pages[2].sections[0]).toMatchObject({ elementId: 'tbl-dyn', startRow: 10, endRow: 12, renderTop: 0 })
  })

  it('非表格元素放不下移到下一页：renderTop=0', () => {
    // e0: top=10 h=200 放得下；e1: top=220 h=100 超过剩余 75 → 移页
    const tpl: any = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [
        { id: 'e0', type: 'text', options: { left: 0, top: 10, width: 50, height: 200 } },
        { id: 'e1', type: 'text', options: { left: 0, top: 220, width: 50, height: 100 } },
      ],
    }
    const measured = new Map<string, MeasuredElement>([
      ['e0', { id: 'e0', measuredHeight: 200 }],
      ['e1', { id: 'e1', measuredHeight: 100 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    expect(pages[0].sections[0]).toMatchObject({ elementId: 'e0', renderTop: 10 })
    expect(pages[1].sections[0]).toMatchObject({ elementId: 'e1', renderTop: 0 })
  })
})

describe('paginateTable 小计行 subtotal', () => {
  function makeSubtotalTable(rowCount: number, subtotalHeight = 10, summaryHeight = 0, repeatCount = 1) {
    const renderRows = Array.from({ length: rowCount }, (_, r) => ({
      type: r < repeatCount ? 'header' : 'data',
      height: 8,
      cells: [{ content: '', rowspan: 1, colspan: 1, merged: false }],
    }))
    renderRows.push({ type: 'subtotal', height: subtotalHeight, cells: [{ content: '', rowspan: 1, colspan: 1, merged: false }] })
    if (summaryHeight > 0) {
      renderRows.push({ type: 'summary', height: summaryHeight, cells: [{ content: '', rowspan: 1, colspan: 1, merged: false }] })
    }
    return {
      id: 'tbl-1', type: 'table',
      options: {
        left: 0, top: 0, width: 100,
        _renderRows: renderRows,
        _repeatHeaderCount: repeatCount,
        // 模拟 dynamic 模式产物：非空模板/汇总标记触发分页抽离
        _subtotalTemplates: subtotalHeight > 0
          ? [{ type: 'subtotal', height: subtotalHeight, cells: [] }]
          : [],
        _summaryRows: summaryHeight > 0
          ? [{ type: 'summary', height: summaryHeight, cells: [] }]
          : [],
      },
      tablePagination: { enabled: true },
    }
  }

  it('小计行放不下一页时本页最后一行滚到下一页，本页附小计', () => {
    // A4 可用 275；行高 90、小计 10：首页 header+1 数据=180，第3行(90)+10=100 > 剩余 95 → 第3行滚下页
    const el = makeSubtotalTable(6, 10)
    const pages = paginate(makeTemplate(el), measure(Array(6).fill(90).concat([10]), 1))
    expect(pages[0].sections[0]).toMatchObject({ type: 'table-slice', startRow: 0, endRow: 2, subtotal: true })
    expect(pages[0].sections[0].summary).toBeUndefined()
    // 第3行（当前页最后一行）与后续行进入下一页，小计跟随
    expect(pages[1].sections[0]).toMatchObject({ startRow: 2, subtotal: true })
  })

  it('每片末尾均带小计行标记（8 行×50 + 小计 10）', () => {
    const el = makeSubtotalTable(8, 10)
    const pages = paginate(makeTemplate(el), measure(Array(8).fill(50).concat([10]), 1))
    expect(pages).toHaveLength(2)
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 5, subtotal: true })
    expect(pages[1].sections[0]).toMatchObject({ startRow: 5, endRow: 8, subtotal: true, repeatHeader: true })
  })

  it('汇总行紧随最后一片小计之后', () => {
    const el = makeSubtotalTable(7, 10, 8)
    const pages = paginate(makeTemplate(el), measure(Array(7).fill(50).concat([10, 8]), 1))
    // 首页：header+4 数据行 + 小计；次页：末数据行 + 小计 + 汇总
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 5, subtotal: true })
    expect(pages[1].sections[0]).toMatchObject({ startRow: 5, endRow: 7, subtotal: true, summary: true })
  })

  it('未启用分页：整表单片含小计与汇总', () => {
    const el = makeSubtotalTable(3, 10, 8)
    ;(el as any).tablePagination = { enabled: false }
    const pages = paginate(makeTemplate(el), measure(Array(3).fill(50).concat([10, 8]), 1))
    expect(pages).toHaveLength(1)
    expect(pages[0].sections[0]).toMatchObject({ startRow: 0, endRow: 3, subtotal: true, summary: true })
  })

  it('repeatOnEveryPage 存在时汇总行单独移页也从固定区域下方开始', () => {
    const el = makeSubtotalTable(7, 10, 100)
    const tpl = makeFreeTemplate([freeEl('fixed', 0, 60, { repeatOnEveryPage: true }), el])
    const measured = new Map<string, MeasuredElement>([
      ...measure(Array(7).fill(50).concat([10, 100]), 1),
      ...measureFree([['fixed', 60]]),
    ])
    const pages = paginate(tpl, measured)

    expect(pages).toHaveLength(3)
    expect(pages[2]!.sections).toContainEqual({
      elementId: 'tbl-1', type: 'table-slice', startRow: 7, endRow: 7,
      summary: true, renderTop: 60,
    })
  })
})

// ─── 堆叠（纵向重叠）与显式编组：并集计高、整组同页、换页平移 ───

/** 非表格元素模板：A4 竖版、边距 10、无页眉页脚 → 首页可用 275mm */
function makeFreeTemplate(elements: Array<Record<string, any>>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: elements as any,
  }
}
function freeEl(id: string, top: number, height: number, extra: Record<string, any> = {}): Record<string, any> {
  return { id, type: 'text', options: { left: 0, top, width: 60, height, ...extra } }
}
function measureFree(entries: Array<[string, number]>): Map<string, MeasuredElement> {
  return new Map(entries.map(([id, h]) => [id, { id, measuredHeight: h }]))
}

/** 自定义纸张（CUSTOM）模板：小纸场景必须能复现真实纸高 */
function makeCustomPaperTemplate(
  width: number,
  height: number,
  elements: Array<Record<string, any>>,
): TemplateData {
  return {
    paperSize: 'CUSTOM', orientation: 'portrait',
    customWidth: width, customHeight: height,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: elements as any,
  }
}

describe('首页预算与后续页一致（1.3.5 起无首页叠加扣减）', () => {
  it('自定义纸 100×100、边距 10 → 内容高 80、可用 78，三段共 65mm 全落首页', () => {
    // 显式携带废弃字段 firstPageOverlay.height=30，是为了让本用例「可证伪」：
    // 若有人把首页叠加扣减加回引擎（首页预算再被扣掉任何高度），首页可用将从 78
    // 骤减（30mm 场景只剩 48），65mm 内容必然提前换页 → 用例立刻变红。
    // 该键不属于当前 TemplateData 类型，是按运行时形状强行注入的废弃键（故需 `as unknown as
    // TemplateData`）；引擎忽略它即为现状。保留注入是为了让本锁可被证伪，删掉注入即失去意义。
    const tpl = {
      ...makeCustomPaperTemplate(100, 100, [
        freeEl('e0', 0, 22), freeEl('e1', 22, 22), freeEl('e2', 44, 21),
      ]),
      firstPageOverlay: { height: 30, elements: [] },
    } as unknown as TemplateData
    const pages = paginate(tpl, measureFree([['e0', 22], ['e1', 22], ['e2', 21]]))
    expect(pages).toHaveLength(1)
    expect(pages[0].sections.map(s => s.elementId)).toEqual(['e0', 'e1', 'e2'])
  })
})

describe('堆叠元素：纵向重叠按并集计高，不重复扣高', () => {
  it('两个重叠元素并集 240mm 放得下 → 同页，不被错误拆分（旧逻辑会拆成 2 页）', () => {
    // e0: top10 h150（底160）；e1: top100 h150（底250）；纵向重叠 [100,160)
    // 旧逻辑：e0 扣 150 后剩 125，e1(150) 放不下 → 移页（2 页）
    // 新逻辑：并集 = 250−10 = 240 ≤ 275 → 同页（1 页）
    const tpl = makeFreeTemplate([freeEl('e0', 10, 150), freeEl('e1', 100, 150)])
    const pages = paginate(tpl, measureFree([['e0', 150], ['e1', 150]]))
    expect(pages).toHaveLength(1)
    const ids = pages[0].sections.map(s => s.elementId)
    expect(ids).toEqual(['e0', 'e1'])
    // 首页未换页：保持各自设计 top
    expect(pages[0].sections[0]).toMatchObject({ elementId: 'e0', renderTop: 10 })
    expect(pages[0].sections[1]).toMatchObject({ elementId: 'e1', renderTop: 100 })
  })

  it('上下相切（top 恰等于上一元素底边）不聚类，保持顺序流式分页', () => {
    // e0: top10 h100（底110）；e1: top110 h200（底310），恰相切
    // 不重叠 → 各自独立：e0 扣 100 剩 175，e1(200) 放不下 → 单独移页
    const tpl = makeFreeTemplate([freeEl('e0', 10, 100), freeEl('e1', 110, 200)])
    const pages = paginate(tpl, measureFree([['e0', 100], ['e1', 200]]))
    expect(pages).toHaveLength(2)
    expect(pages[0].sections).toHaveLength(1)
    expect(pages[0].sections[0]).toMatchObject({ elementId: 'e0', renderTop: 10 })
    expect(pages[1].sections[0]).toMatchObject({ elementId: 'e1', renderTop: 0 })
  })
})

// ─── 元素 fixed：每页保持首页设计位置，不参与正文分页结算 ───

describe('元素 fixed：每页保持首页设计位置', () => {
  it('固定元素在首页和续页使用相同的设计 top', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 100, 40, { fixed: true }),
      freeEl('body-1', 0, 200),
      freeEl('body-2', 200, 100),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 40], ['body-1', 200], ['body-2', 100],
    ]))

    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections).toContainEqual({ elementId: 'fixed', type: 'element', renderTop: 100 })
    }
  })

  it('固定元素不占续页正文分页预算', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 100, 40, { fixed: true }),
      freeEl('body-1', 0, 200),
      freeEl('body', 200, 200),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 40], ['body-1', 200], ['body', 200],
    ]))

    expect(pages).toHaveLength(2)
    expect(pages[1]!.sections).toContainEqual({ elementId: 'body', type: 'element', renderTop: 0 })
  })

  it('固定元素刻意越界不置 overflow、不产生越界告警', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 270, 40, { fixed: true }),
      freeEl('body', 0, 100),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 40], ['body', 100],
    ]))

    expect(pages).toHaveLength(1)
    expect(pages[0]!.overflow).toBeUndefined()
    expect(pages[0]!.warnings ?? []).toEqual([])
  })

  it('固定与每页重复同时开启时只按固定输出一次', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 100, 40, { fixed: true, repeatOnEveryPage: true }),
      freeEl('body-1', 0, 200),
      freeEl('body-2', 200, 100),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 40], ['body-1', 200], ['body-2', 100],
    ]))

    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections.filter(section => section.elementId === 'fixed')).toEqual([
        { elementId: 'fixed', type: 'element', renderTop: 100 },
      ])
    }
  })
})

// ─── 元素 repeatOnEveryPage：每页重复，首页与续页正文统一从重复区下方起排 ───

describe('元素 repeatOnEveryPage：首页按设计布局，续页正文从重复区域下方起排', () => {
  it('首页正文保持设计坐标和原预算，续页从重复底边开始', () => {
    const bodies = [
      freeEl('body-1', 50, 150), freeEl('body-2', 200, 100), freeEl('body-3', 300, 50),
    ]
    const measured = measureFree([
      ['body-1', 150], ['body-2', 100], ['body-3', 50], ['fixed', 40],
    ])
    const pages = paginate(makeFreeTemplate([
      freeEl('fixed', 0, 40, { repeatOnEveryPage: true }),
      ...bodies,
    ]), measured)

    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections).toContainEqual({ elementId: 'fixed', type: 'element', renderTop: 0 })
    }
    expect(pages[0]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'body-1', type: 'element', renderTop: 50 },
      { elementId: 'body-2', type: 'element', renderTop: 200 },
    ]))
    expect(pages[1]!.sections).toContainEqual(
      { elementId: 'body-3', type: 'element', renderTop: 40 },
    )
  })

  it('续页重复区从页眉下方 0 起排并保持元素相对间距', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed-a', 100, 20, { repeatOnEveryPage: true }),
      freeEl('fixed-b', 130, 10, { repeatOnEveryPage: true }),
      freeEl('body-1', 0, 200),
      freeEl('body-2', 200, 100),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed-a', 20], ['fixed-b', 10], ['body-1', 200], ['body-2', 100],
    ]))

    expect(pages).toHaveLength(2)
    expect(pages[0]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'fixed-a', type: 'element', renderTop: 100 },
      { elementId: 'fixed-b', type: 'element', renderTop: 130 },
      { elementId: 'body-1', type: 'element', renderTop: 0 },
    ]))
    expect(pages[1]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'fixed-a', type: 'element', renderTop: 0 },
      { elementId: 'fixed-b', type: 'element', renderTop: 30 },
      { elementId: 'body-2', type: 'element', renderTop: 40 },
    ]))
  })

  it('首页重复区设计底边为 28mm 时，续页归一为 26mm 且表格不覆盖重复区', () => {
    const infoTable = makeTable(2, 0)
    infoTable.id = 'infoTable'
    Object.assign(infoTable.options, { top: 12, height: 16, repeatOnEveryPage: true })
    const goodsTable = makeTable(20, 1)
    goodsTable.id = 'goodsTable'
    goodsTable.options.top = 31
    const tpl = makeFreeTemplate([
      freeEl('font1', 2, 8, { repeatOnEveryPage: true }),
      infoTable,
      goodsTable,
    ])
    const pages = paginate(tpl, new Map<string, MeasuredElement>([
      ['font1', { id: 'font1', measuredHeight: 8 }],
      ['infoTable', { id: 'infoTable', measuredHeight: 16, measuredRowHeights: [8, 8] }],
      ['goodsTable', {
        id: 'goodsTable', measuredHeight: 400,
        measuredRowHeights: Array(20).fill(20), repeatHeaderHeight: 20,
      }],
    ]))

    expect(pages.length).toBeGreaterThan(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'goodsTable')).toMatchObject({ renderTop: 31 })
    expect(pages[1]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'font1', type: 'element', renderTop: 0 },
      { elementId: 'infoTable', type: 'element', renderTop: 10 },
    ]))
    const continuationFlow = pages.slice(1).flatMap(page => page.sections)
      .filter(section => section.elementId === 'goodsTable')
    expect(continuationFlow.length).toBeGreaterThan(0)
    for (const section of continuationFlow) {
      expect(section.renderTop).toBeGreaterThanOrEqual(26)
    }
  })

  it('重复底边 100mm 时首页预算保持 275mm，续页降为 175mm', () => {
    const el = makeTable(12, 0)
    const tpl = makeFreeTemplate([freeEl('fixed', 0, 100, { repeatOnEveryPage: true }), el])
    const measured = new Map<string, MeasuredElement>([
      ...measure(Array(12).fill(50), 0),
      ...measureFree([['fixed', 100]]),
    ])
    const pages = paginate(tpl, measured)
    const slices = pages.flatMap(page => page.sections)
      .filter(section => section.type === 'table-slice')

    expect(pages).toHaveLength(4)
    expect(slices.map(section => ({
      startRow: section.startRow,
      endRow: section.endRow,
      renderTop: section.renderTop,
    }))).toEqual([
      { startRow: 0, endRow: 5, renderTop: 0 },
      { startRow: 5, endRow: 8, renderTop: 100 },
      { startRow: 8, endRow: 11, renderTop: 100 },
      { startRow: 11, endRow: 12, renderTop: 100 },
    ])
  })

  it.each([
    { label: '普通元素', extra: {} },
    { label: '固定首页元素', extra: { pagination: { pageable: false } } },
    { label: '编组元素', extra: { groupId: 'rotated-body' } },
  ])('首页$label按设计坐标布局并保留顶部越界警告', ({ extra }) => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 0, 40, { repeatOnEveryPage: true }),
      freeEl('body', 10, 10, { rotate: 90, ...extra }),
    ])
    const pages = paginate(tpl, measureFree([['fixed', 40], ['body', 10]]))

    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections).toContainEqual({ elementId: 'body', type: 'element', renderTop: 10 })
    expect(pages[0]!.warnings).toHaveLength(1)
    expect(pages[0]!.warnings![0]).toContain('body')
    expect(pages[0]!.warnings![0]).toContain('15')
  })

  it('续页旋转重复元素按外接盒归一并保留区域', () => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 20, 10, { repeatOnEveryPage: true, rotate: 90 }),
      freeEl('body-1', 0, 200),
      freeEl('body-2', 200, 100),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 10], ['body-1', 200], ['body-2', 100],
    ]))

    expect(pages).toHaveLength(2)
    expect(pages[0]!.sections).toContainEqual({
      elementId: 'body-1', type: 'element', renderTop: 0,
    })
    expect(pages[0]!.warnings).toHaveLength(1)
    expect(pages[1]!.warnings).toBeUndefined()
    expect(pages[1]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'fixed', type: 'element', renderTop: 25 },
      { elementId: 'body-2', type: 'element', renderTop: 60 },
    ]))
  })

  it.each([
    { label: '显式编组', explicit: true },
    { label: '隐式编组', explicit: false },
  ])('$label 整体移到续页时保留 60mm 固定区域', ({ explicit }) => {
    const tpl = makeFreeTemplate([
      freeEl('fixed', 0, 60, { repeatOnEveryPage: true }),
      freeEl('pre', 0, 250),
      freeEl('a', 300, 30, explicit ? { groupId: 'g' } : {}),
      freeEl('b', 320, 30, explicit ? { groupId: 'g' } : {}),
    ])
    const pages = paginate(tpl, measureFree([
      ['fixed', 60], ['pre', 250], ['a', 30], ['b', 30],
    ]))

    expect(pages).toHaveLength(2)
    expect(pages[0]!.sections).toContainEqual({ elementId: 'pre', type: 'element', renderTop: 0 })
    expect(pages[1]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'a', type: 'element', renderTop: 60 },
      { elementId: 'b', type: 'element', renderTop: 80 },
    ]))
  })


  it('repeatOnEveryPage 与正文重叠且同 groupId 时仍不参与显式或隐式编组', () => {
    const pages = paginate(makeFreeTemplate([
      freeEl('fixed', 0, 40, { repeatOnEveryPage: true, groupId: 'g' }),
      freeEl('body-1', 0, 100, { groupId: 'g' }),
      freeEl('body-2', 100, 100),
    ]), measureFree([['fixed', 40], ['body-1', 100], ['body-2', 100]]))
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'body-1', type: 'element', renderTop: 0 },
      { elementId: 'body-2', type: 'element', renderTop: 100 },
    ]))
  })


  it('repeatOnEveryPage 首页保留物理越界标记，续页归一后按实际位置重算', () => {
    const tpl = makeFreeTemplate([
      freeEl('body-1', 0, 150), freeEl('body-2', 150, 150),
      freeEl('fixed', 270, 20, { repeatOnEveryPage: true }),
    ])
    const pages = paginate(tpl, measureFree([
      ['body-1', 150], ['body-2', 150], ['fixed', 20],
    ]))
    expect(pages).toHaveLength(2)
    expect(pages[0]!.overflow).toBe(true)
    expect(pages[1]!.overflow).toBeUndefined()
  })
})

// ─── 底部重复组：位于分页表格下方时作为底部保留区，表格停在它上方 ───

describe('底部 repeatOnEveryPage：位于分页表格下方时预留底部区域', () => {
  it('表格停在底部重复组上方，底部组保留设计位置且不把表格推到下方', () => {
    const topRepeat = freeEl('top-repeat', 0, 10, { repeatOnEveryPage: true })
    // 设计盒 20..36；实际 40 行 × 8mm = 320mm，必然跨页
    const table = dynTable('main', 20, 40)
    const bottomRepeat = freeEl('bottom-repeat', 100, 20, { repeatOnEveryPage: true })
    const tpl = makeFreeTemplate([topRepeat, table, bottomRepeat])
    const measured = new Map<string, MeasuredElement>([
      ...measureFree([['top-repeat', 10], ['bottom-repeat', 20]]),
      ['main', {
        id: 'main',
        measuredHeight: 320,
        measuredRowHeights: Array(40).fill(8),
        repeatHeaderHeight: 8,
      }],
    ])

    const pages = paginate(tpl, measured)

    // 首页表格仍从设计 top 20 起排，而不是被推到 100 下方
    const firstSlice = pages[0]!.sections.find(
      section => section.type === 'table-slice' && section.elementId === 'main',
    )!
    expect(firstSlice.renderTop).toBe(20)

    // 底部重复组每页都在，且保持设计坐标 100
    for (const page of pages) {
      expect(page.sections).toContainEqual({
        elementId: 'bottom-repeat', type: 'element', renderTop: 100,
      })
    }

    // 所有表格切片都停在底部重复组顶边 100 之上（含续页重复表头）
    const slices = pages
      .flatMap(page => page.sections)
      .filter(section => section.type === 'table-slice' && section.elementId === 'main')
    expect(slices.length).toBeGreaterThan(1)
    for (const slice of slices) {
      const rows = (slice.endRow ?? 0) - (slice.startRow ?? 0)
      const height = rows * 8 + (slice.repeatHeader ? 8 : 0)
      expect((slice.renderTop ?? 0) + height).toBeLessThanOrEqual(100)
    }
  })

  it('重复元素在表格上方时仍走顶部重复组（不误判为底部保留区）', () => {
    const info = freeEl('info', 0, 20, { repeatOnEveryPage: true })
    const table = dynTable('main', 30, 40)
    const tpl = makeFreeTemplate([info, table])
    const measured = new Map<string, MeasuredElement>([
      ...measureFree([['info', 20]]),
      ['main', {
        id: 'main',
        measuredHeight: 320,
        measuredRowHeights: Array(40).fill(8),
        repeatHeaderHeight: 8,
      }],
    ])

    const pages = paginate(tpl, measured)

    // 顶部重复组：续页正文从重复底边（20mm）之后起排
    const continuation = pages
      .slice(1)
      .flatMap(page => page.sections)
      .find(section => section.type === 'table-slice' && section.elementId === 'main')!
    expect(continuation.renderTop).toBeGreaterThanOrEqual(20)
  })
})

// ─── 表格表脚 footer：整块原子，不参与行切片，重复或仅末片 ───

function footerTable(
  id: string,
  top: number,
  bodyRowCount: number,
  footerHeights: number[],
  repeatFooter: boolean,
): Record<string, any> {
  const bodyRows = [
    { type: 'header', height: 8, cells: [{ content: 'H', rowspan: 1, colspan: 1, merged: false }] },
    ...Array.from({ length: bodyRowCount }, () => ({
      type: 'data', height: 8, cells: [{ content: 'D', rowspan: 1, colspan: 1, merged: false }],
    })),
  ]
  const footerRows = footerHeights.map((h, i) => ({
    type: 'footer', height: h, cells: [{ content: `F${i}`, rowspan: 1, colspan: 1, merged: false }],
  }))
  return {
    id,
    type: 'table',
    options: {
      left: 0, top, width: 100, height: 16,
      tableRows: bodyRows.slice(0, 2),
      _renderRows: [...bodyRows, ...footerRows],
      _repeatHeaderCount: 1,
      _footerRows: footerRows,
      _repeatFooter: repeatFooter,
    },
    tablePagination: { enabled: true },
  }
}

function measureFooterTable(
  id: string,
  bodyRowCount: number,
  footerHeights: number[],
): Map<string, MeasuredElement> {
  const hs = [8, ...Array(bodyRowCount).fill(8), ...footerHeights]
  return new Map([[id, {
    id,
    measuredHeight: hs.reduce((s: number, h: number) => s + h, 0),
    measuredRowHeights: hs,
    repeatHeaderHeight: 8,
  }]])
}

describe('表格表脚 footer：整块原子，不参与行切片', () => {
  it('repeatOnPage=true：每片都带表脚，并按表脚高度扣减本页行数', () => {
    const tpl = makeFreeTemplate([footerTable('tbl', 0, 40, [6, 6], true)])
    const pages = paginate(tpl, measureFooterTable('tbl', 40, [6, 6]))

    expect(pages.length).toBeGreaterThan(1)
    const slices = pages.flatMap(page => page.sections).filter(section => section.type === 'table-slice')
    expect(slices.length).toBeGreaterThan(1)
    for (const slice of slices) expect(slice.footer).toBe(true)
    // 首页可用 = 275 − 12（两行表脚），32 行 × 8 = 256 ≤ 263，33 行 = 264 > 263
    expect(slices[0]).toMatchObject({ startRow: 0, endRow: 32 })
  })

  it('repeatOnPage=false：表脚只挂在最后一片', () => {
    const tpl = makeFreeTemplate([footerTable('tbl', 0, 40, [6, 6], false)])
    const pages = paginate(tpl, measureFooterTable('tbl', 40, [6, 6]))

    const slices = pages.flatMap(page => page.sections).filter(section => section.type === 'table-slice')
    expect(slices.length).toBeGreaterThan(1)
    expect(slices.slice(0, -1).every(slice => slice.footer !== true)).toBe(true)
    expect(slices[slices.length - 1]!.footer).toBe(true)
    // 正文行 = 1 行表头 + 40 行数据
    expect(slices[slices.length - 1]!.endRow).toBe(41)
  })

  it('多行表脚按实测高度求和扣减（动态高度）', () => {
    const tpl = makeFreeTemplate([footerTable('tbl', 0, 40, [6, 20], true)])
    const pages = paginate(tpl, measureFooterTable('tbl', 40, [6, 20]))
    const first = pages.flatMap(page => page.sections).find(section => section.type === 'table-slice')!
    // 首页可用 = 275 − 26（6 + 20），31 行 × 8 = 248 ≤ 249，32 行 = 256 > 249
    expect(first).toMatchObject({ startRow: 0, endRow: 31 })
  })

  it('表脚整块高于页面可用高度时报错（不允许拆分）', () => {
    const heights = Array.from({ length: 28 }, () => 10) // 280mm > 275mm
    const tpl = makeFreeTemplate([footerTable('tbl', 0, 1, heights, true)])
    expect(() => paginate(tpl, measureFooterTable('tbl', 1, heights)))
      .toThrow(/表脚/)
  })

  it('summary 与仅末片 footer 同时存在时同一片收尾', () => {
    const bodyRows = [
      { type: 'header', height: 8, cells: [{ content: 'H', rowspan: 1, colspan: 1, merged: false }] },
      ...Array.from({ length: 10 }, () => ({
        type: 'data', height: 8, cells: [{ content: 'D', rowspan: 1, colspan: 1, merged: false }],
      })),
    ]
    const summaryRows = [{ type: 'summary', height: 10, cells: [{ content: 'S', rowspan: 1, colspan: 1, merged: false }] }]
    const footerRows = [{ type: 'footer', height: 12, cells: [{ content: 'F', rowspan: 1, colspan: 1, merged: false }] }]
    const table = {
      id: 'tbl', type: 'table',
      options: {
        left: 0, top: 0, width: 100, height: 16,
        tableRows: bodyRows.slice(0, 2),
        _renderRows: [...bodyRows, ...summaryRows, ...footerRows],
        _repeatHeaderCount: 1,
        _summaryRows: summaryRows,
        _footerRows: footerRows,
        _repeatFooter: false,
      },
      tablePagination: { enabled: true },
    }
    const hs = [8, ...Array(10).fill(8), 10, 12]
    const measured = new Map<string, MeasuredElement>([['tbl', {
      id: 'tbl', measuredHeight: hs.reduce((s: number, h: number) => s + h, 0),
      measuredRowHeights: hs, repeatHeaderHeight: 8,
    }]])
    const pages = paginate(makeFreeTemplate([table]), measured)
    const slices = pages.flatMap(page => page.sections).filter(section => section.type === 'table-slice')
    expect(slices).toHaveLength(1)
    expect(slices[0]).toMatchObject({ summary: true, footer: true })
  })
})

describe('显式编组 groupId：整组同页，换页保持组内相对布局', () => {
  it('组并集超出本页剩余 → 整组（含本可放下的成员）一起移到下一页并整体平移', () => {
    // pre: top0 h230（底230），首页剩余 275−230 = 45
    // 组 g1（成员彼此不重叠、与 pre 不重叠，仅靠 groupId 绑定）：
    //   a: top240 h20（底260）；b: top266 h20（底286）；组并集 = 286−240 = 46 > 45
    // 旧逻辑：a(20)、b(20) 分散扣减都能塞进首页 → 1 页（错误：编组被拆散语义虽未变，
    //   但这里验证的是"并集口径"下整组换页）
    // 新逻辑：整组移次页，pageBroken，offset=−240 → a renderTop=0、b renderTop=26
    const tpl = makeFreeTemplate([
      freeEl('pre', 0, 230),
      freeEl('a', 240, 20, { groupId: 'g1' }),
      freeEl('b', 266, 20, { groupId: 'g1' }),
    ])
    const pages = paginate(tpl, measureFree([['pre', 230], ['a', 20], ['b', 20]]))
    expect(pages).toHaveLength(2)
    expect(pages[0].sections.map(s => s.elementId)).toEqual(['pre'])
    const second = pages[1].sections
    expect(second.map(s => s.elementId).sort()).toEqual(['a', 'b'])
    const topOf = (id: string) => second.find(s => s.elementId === id)!.renderTop
    expect(topOf('a')).toBe(0)
    expect(topOf('b')).toBe(26) // 组内相对偏移 266−240 保持不变
  })

  it('组内含 pageable:false 成员 → 整组锁定首页，不换页', () => {
    const tpl = makeFreeTemplate([
      freeEl('a', 250, 20, { groupId: 'g2', pagination: { pageable: false, keepWithNext: false } }),
      freeEl('b', 255, 20, { groupId: 'g2' }),
    ])
    const pages = paginate(tpl, measureFree([['a', 20], ['b', 20]]))
    expect(pages).toHaveLength(1)
    expect(pages[0].sections.map(s => s.elementId).sort()).toEqual(['a', 'b'])
  })
})

describe('空白页防御：当前页尚无内容时换页不产出空页', () => {
  it('首个元素就超预算：按设计坐标留在本页，不产出空白第一页', () => {
    // A4：contentHeight 277，预算 275；e0 高 300 放不下
    // 旧逻辑：finishPage 无条件 push 空页 → 2 页且第 1 页空白
    const tpl = makeFreeTemplate([freeEl('e0', 0, 300)])
    const pages = paginate(tpl, measureFree([['e0', 300]]))
    expect(pages).toHaveLength(1)
    expect(pages[0].sections).toMatchObject([{ elementId: 'e0', renderTop: 0 }])
    // 不产空白页，但溢出事实必须上报（拼版据此阻断）
    expect(pages[0].overflow).toBe(true)
  })

  it('80×60mm 自定义纸：单元实测 38.1mm 略超 38mm 预算仍为单页（曾出现空白首页）', () => {
    // 内容区 40mm（60 − 上下边距各 10），预算 = 40 − 2 = 38
    // rect top1 h38.1 与 text top6.82 h5.3 纵向重叠 → 单元并集 38.1 > 38
    // 物理上未越界（底 39.1 < 40），必须保持单页且沿用设计坐标
    const tpl = makeCustomPaperTemplate(80, 60, [
      freeEl('rect', 1, 38.1),
      freeEl('text', 6.8262333333333345, 5.3),
    ])
    const pages = paginate(tpl, measureFree([['rect', 38.1], ['text', 5.3]]))
    expect(pages).toHaveLength(1)
    const topOf = (id: string) => pages[0].sections.find(s => s.elementId === id)!.renderTop
    expect(topOf('rect')).toBe(1)
    expect(topOf('text')).toBe(6.8262333333333345)
    // 只越过 2mm 安全余量的预算，物理未越界（底 39.1 < 40）→ 不算裁切风险，拼版不得阻断
    expect(pages[0].overflow).toBeUndefined()
  })

  it('内容真的超出内容区（会被纸面裁掉）才标记 overflow', () => {
    // 同上纸张（内容区 40mm），矩形 top10 h38 → 底 48 > 40，物理越界
    const tpl = makeCustomPaperTemplate(80, 60, [freeEl('rect', 10, 38)])
    const pages = paginate(tpl, measureFree([['rect', 38]]))
    expect(pages).toHaveLength(1)
    expect(pages[0].overflow).toBe(true)
  })
})

describe('换页流式光标：表格后续页的编组不叠压表格（回归）', () => {
  it('次片从页顶起排，显式编组锚点贴切片实占底部，组内相对偏移保持', () => {
    // 8 行×50 + 重复表头 50：页1 片 rows0-5（250）；页2 片 rows5-8（150 + 表头 50 = 200），剩余 75
    // 编组 g1：a top500 h10、b top520 h20 → 并集 40 ≤ 75 → 落页2，起点 = 200（修复前为 0，叠压表格）
    const table = makeTable(8, 1)
    const tpl = makeFreeTemplate([
      table,
      freeEl('a', 500, 10, { groupId: 'g1' }),
      freeEl('b', 520, 20, { groupId: 'g1' }),
    ])
    const measured = new Map([...measure(Array(8).fill(50), 1), ...measureFree([['a', 10], ['b', 20]])])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    const second = pages[1].sections
    expect(second.find(s => s.elementId === 'tbl-1')!.renderTop).toBe(0)
    const topOf = (id: string) => second.find(s => s.elementId === id)!.renderTop
    expect(topOf('a')).toBe(200)
    expect(topOf('b')).toBe(220)
  })

  it('两个编组单元先后放置按流式光标顺排，互不叠压', () => {
    const table = makeTable(8, 1)
    const tpl = makeFreeTemplate([
      table,
      freeEl('a', 500, 10, { groupId: 'g1' }),
      freeEl('b', 520, 20, { groupId: 'g1' }),
      freeEl('c', 600, 10, { groupId: 'g2' }),
      freeEl('d', 610, 15, { groupId: 'g2' }),
    ])
    const measured = new Map([
      ...measure(Array(8).fill(50), 1),
      ...measureFree([['a', 10], ['b', 20], ['c', 10], ['d', 15]]),
    ])
    const pages = paginate(tpl, measured)
    const second = pages[1].sections
    const topOf = (id: string) => second.find(s => s.elementId === id)!.renderTop
    // g1 起点 200（高 40）→ g2 起点 240（并集 25 也 ≤ 剩余 35）
    expect(topOf('a')).toBe(200)
    expect(topOf('c')).toBe(240)
    expect(topOf('d')).toBe(250)
  })
})

// ─── fixed 可切片元素：整表每页完整重复 ───

describe('repeatOnEveryPage 表格：整表每页重复，不切片、不作跟随锚点', () => {
  it('普通表格设 repeatOnEveryPage 后：两页均含 type=element 的完整表格 section，不出现 table-slice', () => {
    const baseTable = makeTable(2, 0)
    const fixedTable = { ...baseTable, options: { ...baseTable.options, repeatOnEveryPage: true } }
    const tpl = makeFreeTemplate([
      fixedTable,
      freeEl('body-1', 0, 150),
      freeEl('body-2', 150, 150),
    ])
    const pages = paginate(tpl, new Map([
      ...measure([8, 8], 0),
      ...measureFree([['body-1', 150], ['body-2', 150]]),
    ]))
    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections).toContainEqual({ elementId: 'tbl-1', type: 'element', renderTop: 0 })
      expect(page.sections.some(s => s.elementId === 'tbl-1' && s.type !== 'element')).toBe(false)
    }
  })

  it('模板只有 repeatOnEveryPage 元素时仍只有一页且元素不重复', () => {
    const tpl = makeFreeTemplate([freeEl('fixed', 20, 10, { repeatOnEveryPage: true })])
    const pages = paginate(tpl, measureFree([['fixed', 10]]))
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections).toEqual([{ elementId: 'fixed', type: 'element', renderTop: 20 }])
  })

  it('repeatOnEveryPage 表格不切片，下方文本作为普通元素出现', () => {
    const baseTable = makeTable(1, 0)
    const anchored = { ...baseTable, options: { ...baseTable.options, repeatOnEveryPage: true } }
    const after = freeEl('after', 30, 10)
    const pages = paginate(makeFreeTemplate([anchored, after]), measureFree([['after', 10]]))
    expect(pages.flatMap(p => p.sections).some(s => s.elementId === 'after')).toBe(true)
  })
})

describe('每页重复区的元素外边距', () => {
  it('首页不受影响，续页重复区底边包含实际边框底边和 marginBottom', () => {
    const fixed = freeEl('fixed', 10, 20, { repeatOnEveryPage: true, marginTop: 2, marginBottom: 3 })
    const first = freeEl('first', 0, 200)
    const continuation = freeEl('continuation', 200, 100)
    const pages = paginate(
      makeFreeTemplate([fixed, first, continuation]),
      measureFree([['fixed', 20], ['first', 200], ['continuation', 100]]),
    )
    expect(pages[0]!.sections.find(s => s.elementId === 'first')!.renderTop).toBe(0)
    expect(pages[1]!.sections).toEqual(expect.arrayContaining([
      { elementId: 'fixed', type: 'element', renderTop: 0 },
      { elementId: 'continuation', type: 'element', renderTop: 25 },
    ]))
  })
})

describe('切片元素的上下外边距预算', () => {
  it('12 行表格每片扣除上下外边距和重复表头', () => {
    const table = makeTable(12, 1)
    table.options = { ...table.options, marginTop: 30, marginBottom: 20 }
    const pages = paginate(makeTemplate(table), measure(Array(12).fill(50), 1))
    expect(pages.map(page => page.sections.filter(section => section.elementId === 'tbl-1')
      .map(section => [section.startRow, section.endRow]))).toEqual([
        [[0, 4]], [[4, 7]], [[7, 10]], [[10, 12]],
      ])
  })
})

// ─── 同页多锚点让位：第二/第三张表格被长高内容按设计间隙下推 ───

/** 动态表：模板盒 = 表头 8 + 数据 8 = 16mm；renderRowCount 为按数据展开的实际渲染行数 */
function dynTable(
  id: string,
  top: number,
  renderRowCount: number,
  opts: { paginationDisabled?: boolean } = {},
): Record<string, any> {
  const renderRows = Array.from({ length: renderRowCount }, (_, r) => ({
    type: r === 0 ? 'header' : 'data',
    height: 8,
    cells: [{ content: '', rowspan: 1, colspan: 1, merged: false }],
  }))
  return {
    id,
    type: 'table',
    options: {
      left: 0, top, width: 100, height: 16,
      tableRows: [renderRows[0]!, renderRows[1]!],
      _renderRows: renderRows,
      _repeatHeaderCount: 1,
    },
    tablePagination: { enabled: !opts.paginationDisabled },
  }
}

/** 表格测量：行高全 8mm，重复表头 1 行 */
function measureTables(entries: Array<[string, number]>): Map<string, MeasuredElement> {
  return new Map(entries.map(([id, rowCount]) => {
    const hs = Array(rowCount).fill(8)
    return [id, {
      id,
      measuredHeight: hs.reduce((s: number, h: number) => s + h, 0),
      measuredRowHeights: hs,
      repeatHeaderHeight: 8,
    }]
  }))
}

describe('同页多锚点让位', () => {
  it('上表按数据长高越过下方元素：下方整段内容跟随下推，仍保持一页', () => {
    const a = dynTable('tbl-a', 8, 7)          // 实际 8..64；设计盒 8..24
    const labelA = freeEl('lbl-a', 28, 66)     // A 下方的普通元素，设计底 28+66=94（与 B 设计 top 相切）
    const b = dynTable('tbl-b', 94, 6)         // 实际 48mm；设计 top 94
    const pages = paginate(
      makeFreeTemplate([a, labelA, b]),
      measureTables([['tbl-a', 7], ['tbl-b', 6]]),
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-a')).toMatchObject({
      startRow: 0, endRow: 7, renderTop: 8,
    })
    // 长高量 = 实际底 64 − 设计底 24 = 40；下方元素保持设计间隙整体下推
    expect(pages[0]!.sections.find(s => s.elementId === 'lbl-a')).toMatchObject({
      type: 'element', renderTop: 68,
    })
    const sliceB = pages[0]!.sections.find(s => s.elementId === 'tbl-b')!
    expect(sliceB).toMatchObject({ type: 'table-slice', startRow: 0, endRow: 6 })
    expect(sliceB.renderTop).toBe(134)
  })

  it('上表未长高：下表保持设计 top，WYSIWYG 语义不变', () => {
    const a = dynTable('tbl-a', 8, 2)  // 实际 = 模板 16mm，渲染底 24 = 设计底
    const b = dynTable('tbl-b', 60, 2)
    const pages = paginate(
      makeFreeTemplate([a, b]),
      measureTables([['tbl-a', 2], ['tbl-b', 2]]),
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-b')!.renderTop).toBe(60)
  })

  it('三表链式下推：每张表按各自设计间隙接在上一张的实际渲染底之下', () => {
    const a = dynTable('tbl-a', 8, 7)   // 实际 8..64
    const b = dynTable('tbl-b', 30, 6)  // 设计底 46；64 > 30 → 间隙 30-24=6 → 落位 70
    const c = dynTable('tbl-c', 60, 6)  // 设计底 76；B 实际底 70+48=118 > 60 → 间隙 60-46=14 → 落位 132
    const pages = paginate(
      makeFreeTemplate([a, b, c]),
      measureTables([['tbl-a', 7], ['tbl-b', 6], ['tbl-c', 6]]),
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-b')!.renderTop).toBe(70)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-c')!.renderTop).toBe(132)
  })

  it('下表被推后，其下方元素按普通流式规则落位', () => {
    const a = dynTable('tbl-a', 8, 7)        // 实际 8..64
    const b = dynTable('tbl-b', 40, 6)       // 设计底 56；64 > 40 → 间隙 16 → 落位 80
    const labelB = freeEl('lbl-b', 60, 7)    // B 下方的普通元素，设计底 67
    const pages = paginate(
      makeFreeTemplate([a, b, labelB]),
      measureTables([['tbl-a', 7], ['tbl-b', 6]]),
    )
    expect(pages).toHaveLength(1)
    const sliceB = pages[0]!.sections.find(s => s.elementId === 'tbl-b')!
    expect(sliceB).toMatchObject({ type: 'table-slice', renderTop: 80 })
    const label = pages[0]!.sections.find(s => s.elementId === 'lbl-b')!
    expect(label).toMatchObject({ type: 'element' })
  })

  it('表格分页未启用的下表同样被下推（整表单片让位）', () => {
    const a = dynTable('tbl-a', 8, 7)
    const b = dynTable('tbl-b', 40, 6, { paginationDisabled: true })  // 落位 80
    const pages = paginate(
      makeFreeTemplate([a, b]),
      measureTables([['tbl-a', 7], ['tbl-b', 6]]),
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-b')!)
      .toMatchObject({ type: 'table-slice', startRow: 0, endRow: 6, renderTop: 80 })
  })
})

// ─── 分页安全设计余量：模板级 safetyMargin（缺省 2mm） ───

describe('分页安全设计余量 safetyMargin', () => {
  /** A4 竖版边距 10：内容区 277，缺省预算 275；放一个 274 高的元素 */
  function makeHeightTemplate(safetyMargin?: number, top = 0): TemplateData {
    const tpl: TemplateData = {
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        { id: 'box', type: 'text', options: { left: 10, top, width: 100, height: 274 } } as any,
        { id: 'next', type: 'text', options: { left: 10, top: top + 274, width: 100, height: 6 } } as any,
      ],
    }
    if (safetyMargin !== undefined) tpl.safetyMargin = safetyMargin
    return tpl
  }
  const measured = new Map<string, MeasuredElement>([
    ['box', { id: 'box', measuredHeight: 274 }],
    ['next', { id: 'next', measuredHeight: 6 }],
  ])

  it('缺省按 2mm 扣减：274 > 275 仍单页，超高元素把后续内容挤到第 2 页', () => {
    const pages = paginate(makeHeightTemplate(), measured)
    expect(pages).toHaveLength(2)
    expect(pages[0].sections.map(s => s.elementId)).toEqual(['box'])
  })

  it('模板声明 0 时不扣减：274 + 6 > 277 仍两页（预算真到 277，但 280 越界）', () => {
    // 274 单独可放，274 + 6 = 280 > 277 → 仍换页，证明 0 时预算按满 277 计而非无限
    const pages = paginate(makeHeightTemplate(0), measured)
    expect(pages).toHaveLength(2)
  })

  it('模板声明 6 时扣 6：268 可放、274 不可放（边界随配置移动）', () => {
    const tpl = makeHeightTemplate(6)
    tpl.elements = [
      { id: 'box', type: 'text', options: { left: 10, top: 0, width: 100, height: 270 } } as any,
      { id: 'next', type: 'text', options: { left: 10, top: 270, width: 100, height: 6 } } as any,
    ]
    const m = new Map<string, MeasuredElement>([
      ['box', { id: 'box', measuredHeight: 270 }],
      ['next', { id: 'next', measuredHeight: 6 }],
    ])
    // 预算 277 - 6 = 271：270 + 6 = 276 > 271 → 换页；低于 271 的组合可同页
    expect(paginate(tpl, m)).toHaveLength(2)
    m.set('box', { id: 'box', measuredHeight: 264 })
    m.set('next', { id: 'next', measuredHeight: 6 })
    expect(paginate(tpl, m)).toHaveLength(1)
  })

  it('余量直接作用于表格切片：余量加大到 8mm 时首片少收一行', () => {
    const renderRows = Array.from({ length: 30 }, (_, r) => ({
      type: r < 1 ? 'header' : 'data', height: 10,
      cells: [{ content: `row${r}`, rowspan: 1, colspan: 1, merged: false }],
    }))
    const table = {
      id: 'tbl-1', type: 'table',
      options: { left: 10, top: 10, width: 100, _renderRows: renderRows, _repeatHeaderCount: 1 },
      tablePagination: { enabled: true },
    }
    const m = new Map<string, MeasuredElement>([['tbl-1', {
      id: 'tbl-1', measuredHeight: 300, measuredRowHeights: Array(30).fill(10), repeatHeaderHeight: 10,
    }]])
    const build = (safetyMargin: number): TemplateData => ({
      ...makeTemplate(table as any), safetyMargin,
    })
    const firstEnd = (tpl: TemplateData) => {
      const s = paginate(tpl, m)[0].sections.find(x => x.type === 'table-slice')!
      return (s as { endRow: number }).endRow
    }
    const loose = firstEnd(build(2))
    const strict = firstEnd(build(8))
    expect(strict).toBeLessThan(loose)
  })

  it('非法值（负数 / 非有限）按缺省 2mm 处理', () => {
    const neg = makeHeightTemplate(-5)
    expect(paginate(neg, measured)).toHaveLength(2)
    const nan = makeHeightTemplate(Number.NaN)
    expect(paginate(nan, measured)).toHaveLength(2)
  })

  it('DEFAULT_SAFETY_MARGIN 为 2mm', () => {
    expect(DEFAULT_SAFETY_MARGIN).toBe(2)
  })
})

describe('P0-1（R3-BUG-01）：表格缺少 measuredRowHeights 时按设计行高兜底，不静默消失', () => {
  it('measured 仅提供 measuredHeight、缺省 measuredRowHeights 时仍按行设计高度正常切片输出', () => {
    const renderRows = [
      { type: 'header', height: 10, cells: [{ content: '名称', rowspan: 1, colspan: 1, merged: false }] },
      { type: 'data', height: 12, cells: [{ content: 'A', rowspan: 1, colspan: 1, merged: false }] },
      { type: 'data', height: 12, cells: [{ content: 'B', rowspan: 1, colspan: 1, merged: false }] },
    ]
    const table = {
      id: 'tbl-missing-heights', type: 'table',
      options: { left: 10, top: 10, width: 100, _renderRows: renderRows, _repeatHeaderCount: 1 },
      tablePagination: { enabled: true },
    }
    const m = new Map<string, MeasuredElement>([
      ['tbl-missing-heights', { id: 'tbl-missing-heights', measuredHeight: 34 }],
    ])
    const pages = paginate(makeTemplate(table as any), m)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(slices).toHaveLength(1)
    expect(slices[0]).toMatchObject({ elementId: 'tbl-missing-heights', startRow: 0, endRow: 3 })
  })

  it('measuredRowHeights 长度短于 _renderRows 时剩余行按设计高度兜底且可正常跨页', () => {
    const renderRows = Array.from({ length: 30 }, (_, r) => ({
      type: r === 0 ? 'header' : 'data', height: 12,
      cells: [{ content: `R${r}`, rowspan: 1, colspan: 1, merged: false }],
    }))
    const table = {
      id: 'tbl-short-heights', type: 'table',
      options: { left: 10, top: 10, width: 100, _renderRows: renderRows, _repeatHeaderCount: 1 },
      tablePagination: { enabled: true },
    }
    const m = new Map<string, MeasuredElement>([
      ['tbl-short-heights', { id: 'tbl-short-heights', measuredHeight: 360, measuredRowHeights: [12, 12] }],
    ])
    const pages = paginate(makeTemplate(table as any), m)
    const slices = pages.flatMap(p => p.sections).filter(s => s.type === 'table-slice')
    expect(pages.length).toBeGreaterThanOrEqual(2)
    expect((slices[slices.length - 1] as { endRow: number }).endRow).toBe(30)
  })
})
