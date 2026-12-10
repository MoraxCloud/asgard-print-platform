import { describe, it, expect } from 'vitest'
import type { RuntimeElement, TemplateData } from '../../types.js'
import { clampToZone, finalizeElementZone, getPaperSizeMM, getZoneRects } from '../zone-layout.js'
import { createDefaultTable } from '../table-matrix.js'

function makeTemplate(partial: Partial<TemplateData>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 10, elements: [] },
    footer: { height: 10, elements: [] },
    elements: [],
    ...partial,
  }
}

describe('getPaperSizeMM（CUSTOM 自定义纸张）', () => {
  it('CUSTOM 纵向返回自定义宽高', () => {
    const t = makeTemplate({ paperSize: 'CUSTOM', customWidth: 100, customHeight: 150 })
    expect(getPaperSizeMM(t)).toEqual({ width: 100, height: 150 })
  })

  it('CUSTOM 横向交换宽高', () => {
    const t = makeTemplate({ paperSize: 'CUSTOM', orientation: 'landscape', customWidth: 100, customHeight: 150 })
    expect(getPaperSizeMM(t)).toEqual({ width: 150, height: 100 })
  })

  it('CUSTOM 缺省自定义尺寸回退 A4', () => {
    const t = makeTemplate({ paperSize: 'CUSTOM' })
    expect(getPaperSizeMM(t)).toEqual({ width: 210, height: 297 })
  })

  it('A4 纵向尺寸不变', () => {
    const t = makeTemplate({ paperSize: 'A4' })
    expect(getPaperSizeMM(t)).toEqual({ width: 210, height: 297 })
  })

  it('A4 横向交换宽高', () => {
    const t = makeTemplate({ paperSize: 'A4', orientation: 'landscape' })
    expect(getPaperSizeMM(t)).toEqual({ width: 297, height: 210 })
  })
})

describe('getZoneRects（CUSTOM 纸张的三区几何）', () => {
  it('内容区宽度 = 自定义宽 − 左右边距', () => {
    const t = makeTemplate({
      paperSize: 'CUSTOM',
      customWidth: 100,
      customHeight: 150,
      margins: { top: 5, right: 10, bottom: 5, left: 10 },
      header: { height: 10, elements: [] },
      footer: { height: 10, elements: [] },
    })
    const rects = getZoneRects(t)
    expect(rects.content.width).toBe(80) // 100 - 10 - 10
    expect(rects.content.height).toBe(120) // 150 - 5 - 5 - 10 - 10
  })
})

describe('clampToZone 表格矩阵同步（消除钳制/自愈振荡）', () => {
  it('超宽表格归区钳制时同步等比收缩 tableColWidths 且 width === 列宽和', () => {
    const { rows, colWidths } = createDefaultTable() // 150×32
    const el = {
      id: 'tbl-1',
      zone: 'content' as const,
      printElementType: { type: 'table', title: '表格' },
      options: { left: 10, top: 5, width: 150, height: 32, tableColWidths: colWidths, tableRows: rows },
    } as unknown as RuntimeElement
    clampToZone(el, { left: 10, top: 20, width: 90, height: 100 })
    const colSum = Math.round(el.options.tableColWidths!.reduce((s, w) => s + w, 0) * 10) / 10
    expect(el.options.width).toBe(90)
    expect(colSum).toBe(90)
    expect(el.options.tableColWidths).toEqual([30, 30, 30])
    expect(el.options.left).toBe(0)
  })

  it('区域小于表格下限和时保留矩阵下限和不强制破坏下限', () => {
    const { rows, colWidths } = createDefaultTable() // 3 列下限 15mm，4 行下限 12mm
    const el = {
      id: 'tbl-2',
      zone: 'content' as const,
      printElementType: { type: 'table', title: '表格' },
      options: { left: 2, top: 2, width: 150, height: 32, tableColWidths: colWidths, tableRows: rows },
    } as unknown as RuntimeElement
    clampToZone(el, { left: 10, top: 20, width: 10, height: 8 })
    expect(el.options.width).toBe(15)
    expect(el.options.height).toBe(12)
    expect(el.options.left).toBe(0)
    expect(el.options.top).toBe(0)
  })

  it('表格中心点跨入页眉被拒绝并回钳内容区时，矩阵与 width/height 保持一致', () => {
    const t = makeTemplate({ paperSize: 'CUSTOM', customWidth: 120, customHeight: 100, margins: { top: 5, right: 10, bottom: 5, left: 10 }, header: { height: 20, elements: [] } })
    const { rows, colWidths } = createDefaultTable() // 150×32 > 内容区宽 100
    const el = {
      id: 'tbl-3',
      zone: 'content' as const,
      printElementType: { type: 'table', title: '表格' },
      options: { left: 0, top: -30, width: 150, height: 32, tableColWidths: colWidths, tableRows: rows },
    } as unknown as RuntimeElement
    const res = finalizeElementZone(el, t)
    expect(res.rejected).toBe(true)
    expect(el.zone).toBe('content')
    expect(el.options.width).toBe(100)
    expect(Math.round(el.options.tableColWidths!.reduce((s, w) => s + w, 0) * 10) / 10).toBe(100)
  })
})
