// 动态流式列表按行分页：切片区间、内边距/边框预算、单行超高与连续纸单片、切片 HTML 闭合容器；下方元素设计坐标与末页预检。
import { describe, it, expect } from 'vitest'
import { paginate } from '../pagination-engine.js'
import { generateHtml } from '../html-generator.js'
import { bindData } from '../data-binder.js'
import type { TemplateData, MeasuredElement, PageLayout, PageSection } from '../types.js'
import { pointsToMm } from '../../unit-system.js'

function template(options: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [{
      id: 'fl',
      type: 'flowList' as any,
      options: { left: 0, top: 0, width: 100, fontSize: 12, ...options },
    } as any],
  }
}

function flowRows(texts: string[]): any[] {
  return texts.map(text => ({ cells: [{ text, span: 1 }] }))
}

function measured(id: string, rowHeights: number[]): Map<string, MeasuredElement> {
  return new Map([[
    id,
    {
      id,
      measuredHeight: rowHeights.reduce((s, h) => s + h, 0),
      measuredFlowRowHeights: rowHeights,
    },
  ]])
}

/** 提取动态列表切片：pageIndex + 半开行区间 + 定位 top */
function flowSlices(pages: PageLayout[]): Array<Pick<PageSection, 'startFlowRow' | 'endFlowRow' | 'renderTop'> & { pageIndex: number }> {
  return pages.flatMap(p =>
    p.sections
      .filter(s => s.type === 'flow-list-slice')
      .map(s => ({
        pageIndex: p.pageIndex,
        startFlowRow: s.startFlowRow,
        endFlowRow: s.endFlowRow,
        renderTop: s.renderTop,
      })),
  )
}

describe('动态列表按行切片', () => {
  it('首页从设计 top 起排，装不下的行滚到续页（renderTop 0）', () => {
    // A4 边距 10 → 内容高 277、预算 275；设计 top 260 → 首片剩余 275-260-上下内边距4 = 11mm，只能放一行
    const tpl = template({
      top: 260, height: 24, flowLayoutMode: 'dynamic',
      flowColumns: 1, flowPaddingTop: 2, flowPaddingBottom: 2,
      _flowRows: flowRows(['黄芪', '红花', '桃仁']),
    })
    const pages = paginate(tpl, measured('fl', [8, 8, 8]))
    expect(flowSlices(pages)).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 260 },
      { pageIndex: 1, startFlowRow: 1, endFlowRow: 3, renderTop: 0 },
    ])
  })

  it('单行超高整页：只有一片且标记 overflow，不出现前置空页', () => {
    const tpl = template({
      top: 0, flowLayoutMode: 'dynamic',
      flowColumns: 1, flowPaddingTop: 2, flowPaddingBottom: 2,
      _flowRows: flowRows(['超大行']),
    })
    const pages = paginate(tpl, measured('fl', [300]))
    const slices = flowSlices(pages)
    expect(slices).toEqual([{ pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 0 }])
    expect(pages.some(p => p.overflow)).toBe(true)
  })

  it('超高行之前已有普通行时先收前片，超高行单独进入续页', () => {
    const tpl = template({
      top: 0, flowLayoutMode: 'dynamic', flowColumns: 1,
      _flowRows: flowRows(['普通行', '超大行']),
    })
    const pages = paginate(tpl, measured('fl', [8, 300]))
    expect(flowSlices(pages)).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 0 },
      { pageIndex: 1, startFlowRow: 1, endFlowRow: 2, renderTop: 0 },
    ])
    expect(pages[0]?.overflow).toBeUndefined()
    expect(pages[1]?.overflow).toBe(true)
  })

  it('连续纸只剩单行区间一整片（endFlowRow=3）', () => {
    const tpl = template({
      top: 0, flowLayoutMode: 'dynamic',
      flowColumns: 1, flowPaddingTop: 2, flowPaddingBottom: 2,
      _flowRows: flowRows(['黄芪', '红花', '桃仁']),
    })
    tpl.paperSize = 'CONTINUOUS' as any
    const pages = paginate(tpl, measured('fl', [8, 8, 8]))
    expect(flowSlices(pages)).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 3, renderTop: 0 },
    ])
  })

  it('实测行高不完整时按配置行高兜底，后续行不丢失', () => {
    const tpl = template({
      top: 0, flowLayoutMode: 'dynamic', flowColumns: 1, flowRowHeight: 8,
      _flowRows: flowRows(['黄芪', '红花', '桃仁']),
    })
    const pages = paginate(tpl, measured('fl', [8]))
    expect(flowSlices(pages)).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 3, renderTop: 0 },
    ])
  })

  it('四边内边距与上下边框进入预算：挤掉本来能放下的行', () => {
    // chrome = 上下内边距 2+2 + 上下 1pt(=25.4/72mm) 边框 ≈ 4.705mm
    // 行高 135.2：两行 270.4 ≤ 275（无 chrome 时单片装下），加 chrome 后超出预算 → 换页
    const rows = flowRows(['一', '二'])
    const build = () => template({
      top: 0, flowLayoutMode: 'dynamic',
      flowColumns: 1, flowPaddingTop: 2, flowPaddingBottom: 2,
      borderWidth: 1,
      _flowRows: rows,
    })
    expect(flowSlices(paginate(build(), measured('fl', [135.2, 135.2])))).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 0 },
      { pageIndex: 1, startFlowRow: 1, endFlowRow: 2, renderTop: 0 },
    ])
    // 行高贴满可用预算（275 - chrome）：单行放得下，两行必换页
    const hFull = 275 - 4 - 2 * pointsToMm(1)
    expect(flowSlices(paginate(build(), measured('fl', [hFull, hFull])))).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 0 },
      { pageIndex: 1, startFlowRow: 1, endFlowRow: 2, renderTop: 0 },
    ])
  })

  it('空行区间不输出空切片', () => {
    const tpl = template({
      top: 0, flowLayoutMode: 'dynamic', flowColumns: 1, _flowRows: [],
    })
    const pages = paginate(tpl, measured('fl', []))
    expect(flowSlices(pages)).toEqual([])
    expect(pages).toEqual([{ pageIndex: 0, sections: [] }])
  })
})

// ─── 下方元素（设计坐标 + 末页预检） ───

/** 多元素模板：A4 竖版，边距 10，无页眉页脚 */
function multiTemplate(elements: Array<Record<string, any>>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: elements as any,
  }
}

function flowListEl(id: string, top: number, height: number, rows: any[], options: Record<string, any> = {}): Record<string, any> {
  return {
    id, type: 'flowList',
    options: { left: 0, top, width: 100, height, flowLayoutMode: 'dynamic', flowColumns: 1, ...options, _flowRows: rows },
  }
}

function followTextEl(id: string, top: number, height: number, options: Record<string, any> = {}): Record<string, any> {
  return { id, type: 'text', options: { left: 0, top, width: 100, height, ...options } }
}

function measuredMulti(
  entries: Array<{ id: string; measuredHeight?: number; flowRowHeights?: number[]; rowHeights?: number[] }>,
): Map<string, MeasuredElement> {
  return new Map(entries.map(e => [e.id, {
    id: e.id,
    measuredHeight: e.measuredHeight ?? (e.flowRowHeights ?? e.rowHeights ?? []).reduce((s, h) => s + h, 0),
    ...(e.flowRowHeights ? { measuredFlowRowHeights: e.flowRowHeights } : {}),
    ...(e.rowHeights ? { measuredRowHeights: e.rowHeights } : {}),
  }]))
}

describe('动态列表下方元素：按普通流式元素分页', () => {
  it('列表跨页时，下方元素作为普通 element 落在最后一片所在页', () => {
    const rows20 = flowRows(Array.from({ length: 20 }, (_, i) => `药${i}`))
    const tpl = multiTemplate([
      flowListEl('fl', 0, 400, rows20),
      followTextEl('after', 400, 10, { formatter: '合计' }),
    ])
    const pages = paginate(tpl, measuredMulti([
      { id: 'fl', flowRowHeights: Array(20).fill(20) },
      { id: 'after', measuredHeight: 10 },
    ]))
    expect(pages).toHaveLength(2)
    const after = pages[1].sections.find(s => s.elementId === 'after')
    expect(after).toMatchObject({ type: 'element' })
    expect(pages.flatMap(p => p.sections).some(s => s.type === 'flow-group')).toBe(false)
  })
})

describe('动态列表与普通编组隔离', () => {
  it('动态列表携带 groupId 时其他编组成员不被跳过', () => {
    const tpl = multiTemplate([
      flowListEl('fl', 0, 8, flowRows(['黄芪']), { groupId: 'g1' }),
      followTextEl('other', 20, 8, { groupId: 'g1', formatter: '编组文本' }),
    ])
    const pages = paginate(tpl, measuredMulti([
      { id: 'fl', flowRowHeights: [8] },
      { id: 'other', measuredHeight: 8 },
    ]))
    const ids = pages.flatMap(p => p.sections).map(s => s.elementId)
    expect(ids).toContain('fl')
    expect(ids).toContain('other')
  })
})

describe('切片 HTML 闭合容器', () => {
  it('verticalAlign 不把切片容器改成横向 flex', () => {
    const tpl = template({
      top: 0, height: 8, flowLayoutMode: 'dynamic', flowColumns: 1,
      verticalAlign: 'middle', _flowRows: flowRows(['黄芪', '红花']),
    })
    const html = generateHtml(tpl, paginate(tpl, measured('fl', [8, 8])))
    const style = html.match(/<div class="print-flowlist-slice" style="([^"]*)"/)?.[1] ?? ''
    const displays = [...style.matchAll(/display:([^;]+)/g)].map(m => m[1])
    expect(displays.at(-1)).toBe('block')
  })

  it('每个切片容器输出四边 padding、元素边框与本片文本，下一片不带上一片文本', () => {
    let tpl = template({
      top: 260, height: 24, flowLayoutMode: 'dynamic',
      flowColumns: 1, flowRowHeight: 8, flowPaddingTop: 2, flowPaddingRight: 3,
      flowPaddingBottom: 2, flowPaddingLeft: 4,
      borderWidth: 1,
      formatter: '{name}', dataSource: 'drugs',
    })
    const data = { drugs: [{ name: '黄芪' }, { name: '红花' }, { name: '桃仁' }] }
    tpl = bindData(tpl, data)
    const pages = paginate(tpl, measured('fl', [8, 8, 8]))
    const html = generateHtml(tpl, pages, data)

    // 按切片起点切段：非贪婪正则会误截到第一行的 </div>
    const starts = [...html.matchAll(/<div class="print-flowlist-slice"/g)].map(m => m.index ?? 0)
    expect(starts).toHaveLength(2)
    const slices = starts.map((start, i) =>
      html.slice(start, i + 1 < starts.length ? starts[i + 1]! : html.length),
    )
    for (const slice of slices) {
      expect(slice).toContain('padding:2mm 3mm 2mm 4mm;')
      expect(slice).toContain('border:1pt solid #000;')
      // 容器不写死高度（高度由本片行高、内边距与边框撑开），也不依赖 overflow 裁切
      const style = slice.match(/style="([^"]*)"/)?.[1] ?? ''
      expect(style).not.toMatch(/(?:^|;)height:\d/)
      expect(style).toContain('height:auto')
      expect(style).toContain('box-sizing:border-box')
      expect(style).not.toContain('overflow:hidden')
    }
    const texts = slices.map(s =>
      [...s.matchAll(/<div class="print-flow-cell"[^>]*>([^<]*)<\/div>/g)].map(m => m[1]),
    )
    expect(texts[0]).toEqual(['黄芪'])
    expect(texts[1]).toEqual(['红花', '桃仁'])
  })
})

describe('repeatOnEveryPage 动态列表：每页完整渲染', () => {
  it('普通列表设 repeatOnEveryPage 后：两页均输出完整 element section 与全部行 HTML，无切片与 flow-group', () => {
    const tpl = multiTemplate([
      flowListEl('fl-fixed', 0, 16, flowRows(['甲', '乙']), { repeatOnEveryPage: true }),
      followTextEl('body-1', 0, 150),
      followTextEl('body-2', 150, 150),
    ])
    const pages = paginate(tpl, measuredMulti([
      { id: 'fl-fixed', flowRowHeights: [8, 8] },
      { id: 'body-1', measuredHeight: 150 },
      { id: 'body-2', measuredHeight: 150 },
    ]))
    const html = generateHtml(tpl, pages)

    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(page.sections).toContainEqual({ elementId: 'fl-fixed', type: 'element', renderTop: 0 })
      expect(page.sections.some(s => s.elementId === 'fl-fixed' && s.type !== 'element')).toBe(false)
    }
    expect(html).not.toContain('print-flowlist-slice')
    expect(html).not.toContain('flow-group')
    expect((html.match(/data-flow-row-index="0"/g) ?? [])).toHaveLength(2)
    expect((html.match(/data-flow-row-index="1"/g) ?? [])).toHaveLength(2)
  })
})

describe('repeatOnEveryPage 与动态列表续页', () => {
  it('首页保持设计起点和容量，续片扣除 100mm 重复区域', () => {
    const tpl = multiTemplate([
      followTextEl('fixed', 0, 100, { repeatOnEveryPage: true }),
      flowListEl('fl', 0, 600, flowRows(Array.from({ length: 12 }, (_, i) => `药${i}`))),
    ])
    const pages = paginate(tpl, measuredMulti([
      { id: 'fixed', measuredHeight: 100 },
      { id: 'fl', flowRowHeights: Array(12).fill(50) },
    ]))

    expect(pages).toHaveLength(4)
    expect(flowSlices(pages)).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 5, renderTop: 0 },
      { pageIndex: 1, startFlowRow: 5, endFlowRow: 8, renderTop: 100 },
      { pageIndex: 2, startFlowRow: 8, endFlowRow: 11, renderTop: 100 },
      { pageIndex: 3, startFlowRow: 11, endFlowRow: 12, renderTop: 100 },
    ])
  })

  it('下方元素作为普通元素落在列表最后一片所在页（无跟随区预留）', () => {
    const tpl = multiTemplate([
      followTextEl('fixed', 0, 60, { repeatOnEveryPage: true }),
      flowListEl('fl', 0, 300, flowRows(['黄芪', '红花'])),
      followTextEl('after', 300, 100, { formatter: '合计' }),
    ])
    const pages = paginate(tpl, measuredMulti([
      { id: 'fixed', measuredHeight: 60 },
      { id: 'fl', flowRowHeights: [150, 150] },
      { id: 'after', measuredHeight: 100 },
    ]))

    expect(pages.length).toBeGreaterThanOrEqual(2)
    const last = pages.at(-1)!
    expect(last.sections.some(s => s.elementId === 'after' && s.type === 'element')).toBe(true)
    expect(pages.flatMap(p => p.sections).some(s => s.type === 'flow-group')).toBe(false)
  })
})

describe('动态列表上下外边距预算', () => {
  it('每片只计一次上下外边距，不改写测量行高', () => {
    const rows = flowRows(['一', '二'])
    const build = (margin: Record<string, number>) => template({
      top: 0, flowLayoutMode: 'dynamic', flowColumns: 1,
      flowPaddingTop: 2, flowPaddingBottom: 2, _flowRows: rows, ...margin,
    })
    const rowHeights = measured('fl', [132, 132])
    expect(flowSlices(paginate(build({}), rowHeights))).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 2, renderTop: 0 },
    ])
    expect(flowSlices(paginate(build({ marginTop: 6, marginBottom: 4 }), rowHeights))).toEqual([
      { pageIndex: 0, startFlowRow: 0, endFlowRow: 1, renderTop: 0 },
      { pageIndex: 1, startFlowRow: 1, endFlowRow: 2, renderTop: 0 },
    ])
    expect(rowHeights.get('fl')!.measuredFlowRowHeights).toEqual([132, 132])
  })
})
