// 共享可切页块内核测试：最小适配器验证通用切片/尾随规则，并以真实表格适配器复核顶层零回归
import { describe, expect, it } from 'vitest'
import {
  marginShrinksSlice,
  paginatePagedBlock,
  type PagedBlockAdapter,
  type PagedBlockDecorations,
  type PagedBlockHost,
  type PagedBlockRowGroup,
  type PagedBlockSliceResult,
} from './paged-block.js'
import { paginate } from './pagination-engine.js'
import type { MeasuredElement, TemplateData } from './types.js'

interface FakeSection {
  startRow: number
  endRow: number
  renderTop: number
  height: number
  repeatHeader?: boolean
  subtotal?: boolean
  footer?: boolean
  summary?: boolean
}

interface FakeHostOptions {
  fullHeight: number
  safety?: number
  band?: [number, number]
  tailTop?: number
  repeatBottom?: number
  bottomRepeat?: boolean
  pageBroken?: boolean
  currentPageContent?: boolean
  suffixShift?: boolean
  tailDrop?: boolean
}

function createFakeHost(options: FakeHostOptions) {
  const band: [number, number] = options.band ?? [0, 100]
  const safety = options.safety ?? 0
  const pages: FakeSection[][] = [[]]
  const occupied: Array<{ x0: number; x1: number; height: number }> = []
  const warnings: Array<{ code: string; params: Record<string, string | number> }> = []
  const overflows: number[] = []
  const shifts: number[] = []
  const drops: number[] = []
  let pageBroken = options.pageBroken ?? false
  if (options.currentPageContent) pages[0]!.push({ startRow: -1, endRow: -1, renderTop: 0, height: 0 })

  const depthIn = (x: [number, number]): number =>
    occupied.filter(r => x[0] < r.x1 && r.x0 < x[1]).reduce((sum, r) => sum + r.height, 0)

  const host: PagedBlockHost & {
    pages: FakeSection[][]
    warnings: typeof warnings
    overflows: number[]
    shifts: number[]
    drops: number[]
    pushSection(section: FakeSection): void
  } = {
    pages,
    warnings,
    overflows,
    shifts,
    drops,
    pushSection(section: FakeSection) {
      pages[pages.length - 1]!.push(section)
    },
    pageBroken: () => pageBroken,
    fullPageHeight: () => options.fullHeight,
    remainingIn: (x) => options.fullHeight - depthIn(x),
    repeatBottom: () => (pageBroken ? (options.repeatBottom ?? 0) : 0),
    safetyMargin: () => safety,
    hasBottomRepeat: () => options.bottomRepeat ?? false,
    hasCurrentPageContent: () => pages[pages.length - 1]!.length > 0,
    anchorLanding: (_anchor, x) => ({ top: pageBroken ? (options.repeatBottom ?? 0) + depthIn(x) : 0, extra: 0 }),
    occupy: (x, height) => { occupied.push({ x0: x[0], x1: x[1], height }) },
    finishPage: () => {
      if (pages[pages.length - 1]!.length === 0) return
      pages.push([])
      occupied.length = 0
      pageBroken = true
    },
    sectionTop: (_anchor, x) => (pageBroken ? (options.repeatBottom ?? 0) + depthIn(x) : 0),
    noteOverflow: (bottom) => { overflows.push(bottom) },
    warn: (code, params) => { warnings.push({ code, params }) },
    fatal: (code, params) => { throw new Error(`${code}:${JSON.stringify(params)}`) },
    planSuffixShift: (_anchor, delta) => { shifts.push(delta); return options.suffixShift ?? false },
    dropTailBelow: (_anchor, bottom) => { drops.push(bottom); return options.tailDrop ?? false },
    pageShiftOf: () => 0,
  }
  return host
}

interface FakeAdapterOptions {
  host: ReturnType<typeof createFakeHost>
  rowHeights: number[]
  groups?: PagedBlockRowGroup[]
  decorations?: PagedBlockDecorations
  repeatHeader?: boolean
  headerRowCount?: number
  tailTop?: number
  paginationEnabled?: boolean
  chromeHeight?: number
  designBottom?: number
  band?: [number, number]
  blankRow?: unknown
}

function createFakeAdapter(options: FakeAdapterOptions) {
  const host = options.host
  const band: [number, number] = options.band ?? [0, 100]
  const blankRow = options.blankRow ?? 'BLANK'
  let lastSliceTop = 0
  let lastSliceH = 0
  const blanks: Array<{ start: number; count: number }> = []
  let finishedBottom: number | undefined
  const groups = options.groups ?? options.rowHeights.map((_, i) => ({ start: i, end: i + 1 }))

  const adapter: PagedBlockAdapter = {
    key: 'fake',
    elementId: 'fake',
    anchor: {},
    band,
    chromeHeight: options.chromeHeight ?? 0,
    designBottom: options.designBottom ?? 0,
    headerRowCount: options.headerRowCount ?? 0,
    rowCount: options.rowHeights.length,
    repeatHeader: options.repeatHeader ?? false,
    tailTop: options.tailTop,
    paginationEnabled: options.paginationEnabled ?? true,
    rowHeight: (index) => options.rowHeights[index] ?? 0,
    rowGroups: () => groups,
    decorations: options.decorations,
    emitSlice(slice: PagedBlockSliceResult) {
      if (slice.gridBlank && slice.gridBlank.count > 0) blanks.push(slice.gridBlank)
      if (slice.mergeIntoLast) {
        const current = host.pages[host.pages.length - 1]!.at(-1)
        if (current && current.startRow >= 0 && (slice.footer !== true || current.footer !== true)) {
          if (slice.summary) current.summary = true
          if (slice.footer) current.footer = true
          const extra = slice.height
          current.height += extra
          lastSliceH += extra
          return { renderTop: lastSliceTop, height: lastSliceH, occupied: extra }
        }
        host.pushSection({
          startRow: slice.startRow, endRow: slice.endRow, renderTop: slice.renderTop, height: slice.height,
          ...(slice.summary ? { summary: true } : {}),
          ...(slice.footer ? { footer: true } : {}),
        })
        lastSliceTop = slice.renderTop
        lastSliceH = slice.height
        return { renderTop: lastSliceTop, height: lastSliceH, occupied: lastSliceH }
      }
      host.pushSection({
        startRow: slice.startRow, endRow: slice.endRow, renderTop: slice.renderTop, height: slice.height,
        ...(slice.repeatHeader ? { repeatHeader: true } : {}),
        ...(slice.subtotal ? { subtotal: true } : {}),
        ...(slice.footer ? { footer: true } : {}),
        ...(slice.summary ? { summary: true } : {}),
      })
      lastSliceTop = slice.renderTop
      lastSliceH = slice.height
      return { renderTop: lastSliceTop, height: lastSliceH }
    },
    finishAnchor(bottom) { finishedBottom = bottom },
  }
  return { adapter, blanks, getFinishedBottom: () => finishedBottom, blankRow }
}

function run(options: Omit<FakeAdapterOptions, 'host'> & { host: FakeHostOptions }) {
  const host = createFakeHost(options.host)
  const fake = createFakeAdapter({ ...options, host })
  paginatePagedBlock(host, fake.adapter)
  return { host, ...fake }
}

describe('共享可切页块内核：容量预算与行组切片', () => {
  it('不可拆行组整体滚到下一页，不跨页拆开', () => {
    const { host } = run({
      host: { fullHeight: 250 },
      rowHeights: [100, 100, 100, 100],
      groups: [{ start: 0, end: 1 }, { start: 1, end: 3 }, { start: 3, end: 4 }],
    })
    expect(host.pages.map(p => p.map(s => [s.startRow, s.endRow]))).toEqual([
      [[0, 1]],
      [[1, 3]],
      [[3, 4]],
    ])
  })

  it('续片扣减重复表头高度并标记 repeatHeader', () => {
    const { host } = run({
      host: { fullHeight: 250 },
      rowHeights: Array(5).fill(60),
      headerRowCount: 1,
      repeatHeader: true,
      decorations: { repeatHeadHeight: 10 },
    })
    expect(host.pages).toHaveLength(2)
    expect(host.pages[0]![0]).toMatchObject({ startRow: 0, endRow: 4, renderTop: 0, height: 240 })
    expect(host.pages[0]![0].repeatHeader).toBeUndefined()
    expect(host.pages[1]![0]).toMatchObject({ startRow: 4, endRow: 5, repeatHeader: true, renderTop: 0, height: 70 })
  })

  it('每片预留小计，汇总与非重复表脚仅归属末片', () => {
    const { host } = run({
      host: { fullHeight: 200 },
      rowHeights: Array(4).fill(50),
      decorations: { perSliceTailHeight: 10, finalTailHeight: 8, finalFootHeight: 6 },
    })
    expect(host.pages).toHaveLength(2)
    expect(host.pages[0]![0]).toMatchObject({ startRow: 0, endRow: 3, subtotal: true, height: 160 })
    expect(host.pages[0]![0].summary).toBeUndefined()
    expect(host.pages[1]![0]).toMatchObject({ startRow: 3, endRow: 4, subtotal: true, summary: true, footer: true, height: 74 })
  })

  it('禁用分页时整块输出单片，且当前页已有内容时另起一页', () => {
    const { host } = run({
      host: { fullHeight: 100, currentPageContent: true },
      rowHeights: [50, 50, 50],
      paginationEnabled: false,
      chromeHeight: 5,
      decorations: { perSliceTailHeight: 10, finalTailHeight: 8, finalFootHeight: 6 },
    })
    expect(host.pages).toHaveLength(2)
    expect(host.pages[1]![0]).toMatchObject({ startRow: 0, endRow: 3, subtotal: true, summary: true, footer: true, height: 179 })
  })

  it('网格按容量切片，固定模式补齐空位并给容量受限告警', () => {
    const { host, blanks } = run({
      host: { fullHeight: 45 },
      rowHeights: [10, 10, 10],
      headerRowCount: 1,
      decorations: {
        repeatHeadHeight: 10,
        gridFill: { limit: 4, fixed: true, headerRowCount: 1, gridRowHeight: 10 },
      },
    })
    expect(host.pages).toHaveLength(1)
    expect(host.pages[0]![0]).toMatchObject({ startRow: 0, endRow: 4, height: 40 })
    expect(blanks).toEqual([{ start: 3, count: 1 }])
    expect(host.warnings).toEqual([{ code: 'grid.page-capacity', params: { id: 'fake', count: 3 } }])
  })

  it('安全余量导致行缩片时产生结构化告警', () => {
    const { host } = run({
      host: { fullHeight: 100, safety: 5 },
      rowHeights: [50, 50, 50],
    })
    expect(host.warnings).toEqual([{
      code: 'diagnostic.pagination.safetyMarginShrinksSlice',
      params: { id: 'fake', rows: 2, margin: 5 },
    }])
    expect(host.pages.map(p => p.map(s => [s.startRow, s.endRow]))).toEqual([[[0, 2]], [[2, 3]]])
  })

  it('单行高于整页时强制落位，不死循环且不丢行', () => {
    const { host } = run({
      host: { fullHeight: 60 },
      rowHeights: [100, 20],
    })
    expect(host.pages.map(p => p.map(s => [s.startRow, s.endRow]))).toEqual([[[0, 1]], [[1, 2]]])
    expect(host.pages[0]![0].height).toBe(100)
    expect(host.pages[1]![0].height).toBe(20)
  })

  it('首页锚点生长调用 host.planSuffixShift 并把实底交给 finishAnchor', () => {
    const { host, getFinishedBottom } = run({
      host: { fullHeight: 200, tailTop: 60, suffixShift: true },
      rowHeights: [50, 50, 50],
      tailTop: 60,
      designBottom: 30,
    })
    expect(host.pages).toHaveLength(1)
    expect(host.shifts).toEqual([120])
    expect(getFinishedBottom()).toBe(150)
  })
})

function makeTableTemplate(elements: Array<Record<string, any>>, extra: Partial<TemplateData> = {}): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: elements as any,
    ...extra,
  }
}

describe('表格适配器复跑代表性场景（顶层零回归）', () => {
  it('首片长高但整页放得下：下方尾元素随表格整体下推', () => {
    const renderRows = [
      { type: 'header', height: 8, cells: [] },
      ...Array.from({ length: 5 }, () => ({ type: 'data', height: 8, cells: [] })),
      { type: 'summary', height: 7, cells: [] },
    ]
    const tpl = makeTableTemplate([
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
      },
      { id: 'note', type: 'text', options: { left: 0, top: 183, width: 190, height: 6 } },
    ], { header: { height: 14, elements: [] }, footer: { height: 18, elements: [] } })
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', { id: 'tbl-1', measuredHeight: 55, measuredRowHeights: [8, 8, 8, 8, 8, 8, 7], repeatHeaderHeight: 8 }],
      ['note', { id: 'note', measuredHeight: 6 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(1)
    expect(pages[0]!.sections.find(s => s.elementId === 'tbl-1')).toMatchObject({
      type: 'table-slice', startRow: 0, endRow: 6, summary: true,
    })
    expect(pages[0]!.sections.find(s => s.elementId === 'note')).toMatchObject({ renderTop: 215 })
  })

  it('跨页末片压住签名：签名贴合末片实底并保持设计间隙', () => {
    const renderRows = [
      { type: 'header', height: 10, cells: [] },
      ...Array.from({ length: 29 }, () => ({ type: 'data', height: 10, cells: [] })),
    ]
    const tpl = makeTableTemplate([
      {
        id: 'tbl-1', type: 'table',
        options: {
          left: 0, top: 0, width: 190, height: 34,
          tableRows: [
            { type: 'header', height: 10, cells: [] },
            { type: 'data', height: 10, cells: [] },
          ],
          _renderRows: renderRows,
          _repeatHeaderCount: 1,
        },
        tablePagination: { enabled: true },
      },
      { id: 'sign', type: 'text', options: { left: 10, top: 39, width: 80, height: 8 } },
    ])
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', { id: 'tbl-1', measuredHeight: 300, measuredRowHeights: Array(30).fill(10), repeatHeaderHeight: 10 }],
      ['sign', { id: 'sign', measuredHeight: 8 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    expect(pages[1]!.sections.find(s => s.elementId === 'sign')).toMatchObject({ renderTop: 45 })
  })

  it('小计每片注入、汇总紧随末片小计', () => {
    const renderRows = [
      ...Array.from({ length: 7 }, (_, i) => ({ type: i === 0 ? 'header' : 'data', height: 50, cells: [] })),
      { type: 'subtotal', height: 10, cells: [] },
      { type: 'summary', height: 8, cells: [] },
    ]
    const tpl = makeTableTemplate([{
      id: 'tbl-1', type: 'table',
      options: {
        left: 0, top: 0, width: 100,
        _renderRows: renderRows,
        _repeatHeaderCount: 1,
        _subtotalTemplates: [{}],
        _summaryRows: [{}],
      },
      tablePagination: { enabled: true },
    }])
    const measured = new Map<string, MeasuredElement>([
      ['tbl-1', { id: 'tbl-1', measuredHeight: 368, measuredRowHeights: Array(7).fill(50).concat([10, 8]), repeatHeaderHeight: 50 }],
    ])
    const pages = paginate(tpl, measured)
    expect(pages).toHaveLength(2)
    expect(pages[0]!.sections[0]).toMatchObject({ startRow: 0, endRow: 5, subtotal: true })
    expect(pages[1]!.sections[0]).toMatchObject({ startRow: 5, endRow: 7, subtotal: true, summary: true })
  })
})

describe('marginShrinksSlice', () => {
  it('余量把接近成组的行推到下一页时为真', () => {
    expect(marginShrinksSlice(3, 5)).toBe(true)
    expect(marginShrinksSlice(3, 0)).toBe(false)
    expect(marginShrinksSlice(8, 5)).toBe(false)
  })
})
