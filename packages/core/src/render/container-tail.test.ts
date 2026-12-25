// 容器适配器接入共享内核后的尾随一致性：首页整段下推、续页贴实底、放不下回退、多列隔离与安全余量告警。
import { describe, expect, it } from 'vitest'
import { paginate } from './pagination-engine.js'
import { t as tr } from '../i18n/index.js'
import type { MeasuredElement, PageLayout, PageSection, TemplateData } from './types.js'

function makeTemplate(elements: Array<Record<string, any>>, extra: Partial<TemplateData> = {}): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: elements as any,
    ...extra,
  }
}

function divEl(
  id: string,
  top: number,
  height: number,
  rowHeights: number[],
  opts: Record<string, any> = {},
): Record<string, any> {
  return {
    id, type: 'div',
    options: {
      left: 0, top, width: 100, height,
      paginationMode: 'dynamic', direction: 'column', gapY: 0,
      _divRows: rowHeights.map((h, i) => ({ rowIndex: i, top: 0, height: h, items: [] })),
      ...opts,
    },
  }
}

function flowListEl(
  id: string,
  top: number,
  height: number,
  rowHeights: number[],
  opts: Record<string, any> = {},
): Record<string, any> {
  return {
    id, type: 'flowList',
    options: {
      left: 0, top, width: 100, height,
      flowLayoutMode: 'dynamic', flowColumns: 1,
      _flowRows: rowHeights.map((h, i) => ({ cells: [{ text: `行${i}`, span: 1 }] })),
      ...opts,
    },
  }
}

function textEl(id: string, top: number, height: number, opts: Record<string, any> = {}): Record<string, any> {
  return { id, type: 'text', options: { left: 0, top, width: 100, height, ...opts } }
}

function measuredOf(
  entries: Array<{ id: string; flowRowHeights?: number[]; measuredHeight?: number }>,
): Map<string, MeasuredElement> {
  return new Map(entries.map(e => [e.id, {
    id: e.id,
    measuredHeight: e.measuredHeight ?? (e.flowRowHeights ?? []).reduce((s, h) => s + h, 0),
    ...(e.flowRowHeights ? { measuredFlowRowHeights: e.flowRowHeights } : {}),
  }]))
}

function sectionOf(pages: PageLayout[], elementId: string, pageIndex: number): PageSection | undefined {
  return pages[pageIndex]?.sections.find(s => s.elementId === elementId)
}

describe('容器尾随一致性：首页长高整段下推', () => {
  it('动态 div 首页长高时同列尾随与后续同列锚点整体下推且不拆页', () => {
    // A4 内容高 277，安全余量 2 → 首页预算 275。
    // div 设计 top=20 / height=100 → 设计底 120；实测 3 行 × 60 = 180 → 实底 200，增量 80。
    // 同列 note(top 130, h 10) 与后续同列 dyn2(top 150, h 20, 行高 10) 均按 80mm 下推。
    const tpl = makeTemplate([
      divEl('dyn', 20, 100, [60, 60, 60]),
      textEl('note', 130, 10),
      divEl('dyn2', 150, 20, [10]),
    ])
    const pages = paginate(tpl, measuredOf([
      { id: 'dyn', flowRowHeights: [60, 60, 60] },
      { id: 'note', measuredHeight: 10 },
      { id: 'dyn2', flowRowHeights: [10] },
    ]))

    expect(pages).toHaveLength(1)
    expect(sectionOf(pages, 'dyn', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 3, renderTop: 20,
    })
    expect(sectionOf(pages, 'note', 0)).toMatchObject({ type: 'element', renderTop: 210 })
    expect(sectionOf(pages, 'dyn2', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 1, renderTop: 230,
    })
  })

  it('横向不相交的另一列尾元素保持设计坐标', () => {
    const tpl = makeTemplate([
      divEl('dyn', 20, 100, [60, 60, 60]),
      textEl('note', 130, 10),
      textEl('side', 130, 10, { left: 120, width: 50 }),
    ])
    const pages = paginate(tpl, measuredOf([
      { id: 'dyn', flowRowHeights: [60, 60, 60] },
      { id: 'note', measuredHeight: 10 },
      { id: 'side', measuredHeight: 10 },
    ]))

    expect(pages).toHaveLength(1)
    expect(sectionOf(pages, 'note', 0)).toMatchObject({ renderTop: 210 })
    expect(sectionOf(pages, 'side', 0)).toMatchObject({ renderTop: 130 })
  })
})

describe('容器尾随一致性：续页末片贴实底与放不下回退', () => {
  it('续页末片短于设计高度时尾随贴合末片实底并保持设计间隙', () => {
    // div 设计 top=0 / height=200 → 设计底 200；35 行 × 10 = 350 → 页 0 收 27 行(270)，页 1 收 8 行(80)。
    // note 设计 top=210（设计间隙 10）→ 页 1 贴实底落位 80 + 10 = 90。
    const rows = Array(35).fill(10)
    const tpl = makeTemplate([
      divEl('dyn', 0, 200, rows),
      textEl('note', 210, 10),
    ])
    const pages = paginate(tpl, measuredOf([
      { id: 'dyn', flowRowHeights: rows },
      { id: 'note', measuredHeight: 10 },
    ]))

    expect(pages).toHaveLength(2)
    expect(sectionOf(pages, 'dyn', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 27, renderTop: 0,
    })
    expect(sectionOf(pages, 'dyn', 1)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 27, endFlowRow: 35, renderTop: 0,
    })
    expect(sectionOf(pages, 'note', 1)).toMatchObject({ type: 'element', renderTop: 90 })
  })

  it('末片压住尾元素且尾元素放不下时回退移动最后一行，不产生空续页', () => {
    // div 设计 top=0 / height=200；54 行 × 10 = 540 → 页 0 收 27 行(270)，页 1 原收 27 行(270)压住 note(260,10)。
    // 尾元素顺排需要 270 + (270-200) = 340 > 277，回退把最后一行移到页 2（实高 10），
    // note 按设计间隙 60 贴合实底 → 10 + 60 = 70；页 2 同时含切片与 note，无空页。
    const rows = Array(54).fill(10)
    const tpl = makeTemplate([
      divEl('dyn', 0, 200, rows),
      textEl('note', 260, 10),
    ])
    const pages = paginate(tpl, measuredOf([
      { id: 'dyn', flowRowHeights: rows },
      { id: 'note', measuredHeight: 10 },
    ]))

    expect(pages).toHaveLength(3)
    expect(sectionOf(pages, 'dyn', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 27, renderTop: 0,
    })
    expect(sectionOf(pages, 'dyn', 1)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 27, endFlowRow: 53, renderTop: 0,
    })
    expect(sectionOf(pages, 'dyn', 2)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 53, endFlowRow: 54, renderTop: 0,
    })
    expect(sectionOf(pages, 'note', 2)).toMatchObject({ type: 'element', renderTop: 70 })
    expect(pages.every(p => p.sections.length > 0)).toBe(true)
  })

  it('动态 flowList 首页长高时同样下推同列尾随', () => {
    const tpl = makeTemplate([
      flowListEl('fl', 20, 100, [60, 60, 60]),
      textEl('note', 130, 10),
    ])
    const pages = paginate(tpl, measuredOf([
      { id: 'fl', flowRowHeights: [60, 60, 60] },
      { id: 'note', measuredHeight: 10 },
    ]))

    expect(pages).toHaveLength(1)
    expect(sectionOf(pages, 'fl', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 3, renderTop: 20,
    })
    expect(sectionOf(pages, 'note', 0)).toMatchObject({ renderTop: 210 })
  })
})

describe('容器切片既有约束不回归', () => {
  it('安全余量导致行缩片时产出现有 warning', () => {
    // 首页预算 275：第一行 273 放得下，余 2mm；第二行触发 marginShrinksSlice(2, 2)。
    const tpl = makeTemplate([divEl('dyn', 0, 300, [273, 8, 8])])
    const pages = paginate(tpl, measuredOf([{ id: 'dyn', flowRowHeights: [273, 8, 8] }]))

    expect(pages).toHaveLength(2)
    expect(sectionOf(pages, 'dyn', 0)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 0, endFlowRow: 1, renderTop: 0,
    })
    expect(sectionOf(pages, 'dyn', 1)).toMatchObject({
      type: 'flow-list-slice', startFlowRow: 1, endFlowRow: 3, renderTop: 0,
    })
    expect(pages[0]!.warnings).toContain(
      tr('diagnostic.pagination.safetyMarginShrinksSlice', { id: 'dyn', rows: '1', margin: '2' }),
    )
  })

  it('固定模式容器保持整块单次落位，不产生切片', () => {
    const tpl = makeTemplate([divEl('dyn', 0, 100, [60, 60], { paginationMode: 'fixed' })])
    const pages = paginate(tpl, measuredOf([{ id: 'dyn', flowRowHeights: [60, 60] }]))
    expect(pages).toHaveLength(1)
    expect(sectionOf(pages, 'dyn', 0)).toMatchObject({ type: 'element', renderTop: 0 })
  })
})
