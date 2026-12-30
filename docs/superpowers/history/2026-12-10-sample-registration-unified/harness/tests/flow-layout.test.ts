import { describe, expect, it } from 'vitest'

import { computeFlowLayout } from '../src/flow-layout.js'

const codes = (result: ReturnType<typeof computeFlowLayout>) => result.diagnostics.map(d => d.code)

describe('流式复合项排布（§8.4）', () => {
  it('等宽 4 列、无间距时逐列占位', () => {
    const result = computeFlowLayout({ elementWidth: 40, options: { flowGapX: 0 }, itemCount: 4 })
    expect(result.colW).toBe(10)
    expect(result.items.map(item => item.left)).toEqual([0, 10, 20, 30])
    expect(result.items.every(item => item.row === 0 && item.span === 1)).toBe(true)
    expect(result.rows).toBe(1)
  })

  it('列间距参与列宽与 left 计算，行间距参与 top', () => {
    const result = computeFlowLayout({
      elementWidth: 46,
      options: { flowGapX: 2, flowGapY: 1, flowItemHeight: 5 },
      itemCount: 5,
    })
    expect(result.colW).toBe(10)
    expect(result.items[3].left).toBe(36)
    expect(result.items[4].row).toBe(1)
    expect(result.items[4].top).toBe(6)
  })

  it('跨列放不下时结束当前行', () => {
    const result = computeFlowLayout({
      elementWidth: 40,
      options: { flowGapX: 0, flowAutoSpan: true, flowMaxSpan: 4, flowItemWidth: 30 },
      itemCount: 2,
    })
    expect(result.items[0]).toMatchObject({ row: 0, column: 0, span: 3 })
    expect(result.items[1]).toMatchObject({ row: 1, column: 0, span: 3 })
  })

  it('跨列项框宽 = span*colW + (span-1)*gapX', () => {
    const result = computeFlowLayout({
      elementWidth: 46,
      options: { flowGapX: 2, flowAutoSpan: true, flowMaxSpan: 4, flowItemWidth: 25 },
      itemCount: 1,
    })
    expect(result.items[0].span).toBe(3)
    expect(result.items[0].width).toBe(34)
    expect(result.items[0].width).toBeGreaterThanOrEqual(25)
  })

  it('不自动跨列时项宽超列宽只记裁切诊断，不改 span', () => {
    const result = computeFlowLayout({ elementWidth: 40, options: { flowItemWidth: 25 }, itemCount: 2 })
    expect(result.items.every(item => item.span === 1)).toBe(true)
    expect(codes(result)).toEqual(['flow.item-clipped', 'flow.item-clipped'])
  })

  it('maxSpan 钳制且不误报超出列诊断', () => {
    const result = computeFlowLayout({
      elementWidth: 40,
      options: { flowAutoSpan: true, flowItemWidth: 25, flowMaxSpan: 2 },
      itemCount: 1,
    })
    expect(result.items[0].span).toBe(2)
    expect(codes(result)).not.toContain('flow.item-width-exceeds')
  })

  it('原始 span 超过列数时钳到列数并记诊断', () => {
    const result = computeFlowLayout({
      elementWidth: 20,
      options: { flowColumns: 2, flowAutoSpan: true, flowItemWidth: 100, flowMaxSpan: 2 },
      itemCount: 1,
    })
    expect(result.items[0].span).toBe(2)
    expect(codes(result)).toContain('flow.item-width-exceeds')
  })

  it('colW 非正时回落 1 列、gapX 0 且不出现负宽', () => {
    const result = computeFlowLayout({ elementWidth: 10, options: { flowColumns: 4, flowGapX: 4 }, itemCount: 2 })
    expect(result.columns).toBe(1)
    expect(result.gapX).toBe(0)
    expect(result.colW).toBe(10)
    expect(result.items.every(item => item.width === 10)).toBe(true)
    expect(codes(result)).toContain('flow.columns-fallback')
  })

  it('column 方向每项一行、占满内容宽、忽略列数与跨列设置', () => {
    const result = computeFlowLayout({
      elementWidth: 30,
      options: { flowDirection: 'column', flowColumns: 9, flowAutoSpan: true, flowMaxSpan: 9, flowItemHeight: 5, flowGapY: 1 },
      itemCount: 3,
    })
    expect(result.columns).toBe(1)
    expect(result.gapX).toBe(0)
    expect(result.items.map(item => item.top)).toEqual([0, 6, 12])
    expect(result.items.every(item => item.width === 30 && item.span === 1 && item.column === 0)).toBe(true)
  })

  it('左右内边距从内容宽扣除', () => {
    const result = computeFlowLayout({
      elementWidth: 100,
      options: { flowPaddingLeft: 4, flowPaddingRight: 3 },
      itemCount: 1,
    })
    expect(result.colW).toBe(20.25)
  })

  it('末行不补足、不拉伸已有项宽', () => {
    const result = computeFlowLayout({ elementWidth: 40, options: { flowGapX: 0 }, itemCount: 5 })
    expect(result.items[4]).toMatchObject({ row: 1, column: 0, width: 10 })
    expect(result.rows).toBe(2)
  })

  it('空列表不产生行与项', () => {
    const result = computeFlowLayout({ elementWidth: 40, options: {}, itemCount: 0 })
    expect(result.items).toEqual([])
    expect(result.rows).toBe(0)
  })
})
