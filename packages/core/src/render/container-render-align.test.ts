// 容器内容整体对齐的出纸 HTML：div 各行 / 自然换行容器与 cell(flow) 子项按整块包围盒平移。
import { describe, expect, it } from 'vitest'
import { generateHtml } from './html-generator.js'
import type { TemplateData, TemplateElement } from './types.js'

const paper = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
}

function renderMeasure(element: TemplateElement): string {
  const template = { ...paper, elements: [element] } as unknown as TemplateData
  return generateHtml(template, [], undefined, { isMeasurementPass: true })
}

const text = (id: string, width: number, height: number): TemplateElement => ({
  id, type: 'text',
  options: { left: 0, top: 0, width, height, formatter: id },
  printElementType: { type: 'text' },
} as TemplateElement)

const divEl = (options: Record<string, unknown>): TemplateElement => ({
  id: 'd1', type: 'div',
  options: { left: 10, top: 10, padding: 0, ...options },
  printElementType: { type: 'div' },
} as TemplateElement)

const cellEl = (options: Record<string, unknown>): TemplateElement => ({
  id: 'c1', type: 'cell',
  options: { left: 10, top: 10, padding: 0, ...options },
  printElementType: { type: 'cell' },
} as TemplateElement)

describe('div 出纸对齐', () => {
  it('流式单行：居中 / 垂直居中按包围盒平移', () => {
    const html = renderMeasure(divEl({
      width: 100, height: 40, direction: 'row', gapX: 2, wrap: true,
      verticalAlign: 'middle', textAlign: 'center',
      children: [text('a', 40, 8), text('b', 40, 8)],
    }))
    // 包围盒 82 × 8，内容盒 100 × 40 → x = 9，y = 16
    expect(html).toContain('position:relative;left:9mm;top:16mm;')
  })

  it('多行换行：垂直居中按所有行的总包围盒', () => {
    const html = renderMeasure(divEl({
      width: 100, height: 40, direction: 'row', gapX: 2, gapY: 2, wrap: true,
      verticalAlign: 'middle',
      children: [text('a', 30, 8), text('b', 30, 8), text('c', 30, 8), text('d', 30, 8)],
    }))
    // 首行 3 项宽 94，第二行 1 项；总高 8 + 2 + 8 = 18 → y = 11
    expect(html).toContain('top:11mm;')
  })

  it('纵向排布 + 固定高度：底部对齐', () => {
    const html = renderMeasure(divEl({
      width: 60, height: 50, direction: 'column', gapY: 2,
      verticalAlign: 'bottom',
      children: [text('a', 20, 8), text('b', 20, 8)],
    }))
    // 包围盒高 18，内容盒高 50 → y = 32
    expect(html).toContain('top:32mm;')
  })

  it('固定列位：不产生水平偏移，垂直偏移仍生效', () => {
    const html = renderMeasure(divEl({
      width: 100, height: 40, direction: 'row', columns: 2, gapX: 2,
      verticalAlign: 'middle', textAlign: 'center',
      children: [text('a', 40, 8), text('b', 40, 8)],
    }))
    expect(html).toContain('position:relative;top:16mm;')
    expect(html).not.toContain('position:relative;left:')
  })

  it('内容包围盒大于内容盒：两轴偏移都为 0', () => {
    const html = renderMeasure(divEl({
      width: 100, height: 40, direction: 'row',
      verticalAlign: 'middle', textAlign: 'center',
      children: [text('a', 120, 50)],
    }))
    expect(html).not.toContain('position:relative;left:')
  })

  it('未配置对齐时与无对齐配置的输出逐字一致', () => {
    const children = [text('a', 40, 8), text('b', 40, 8)]
    const plain = renderMeasure(divEl({ width: 100, height: 40, direction: 'row', gapX: 2, wrap: true, children }))
    const aligned = renderMeasure(divEl({ width: 100, height: 40, direction: 'row', gapX: 2, wrap: true, children }))
    expect(aligned).toBe(plain)
    expect(plain).not.toContain('position:relative;left:')
  })
})

describe('cell flow 出纸对齐', () => {
  it('横向流式：居中 / 底部对齐', () => {
    const html = renderMeasure(cellEl({
      width: 80, height: 30, childLayout: 'flow', direction: 'row', gapX: 2,
      textAlign: 'center', verticalAlign: 'bottom',
      children: [text('a', 20, 8), text('b', 20, 8), text('c', 20, 8)],
    }))
    // 包围盒 64 × 8，内容盒 80 × 30 → x = 8，y = 22
    expect(html).toContain('left:8mm;top:22mm;')
  })

  it('纵向流式：居中 / 垂直居中', () => {
    const html = renderMeasure(cellEl({
      width: 80, height: 30, childLayout: 'flow', direction: 'column', gapY: 2,
      textAlign: 'center', verticalAlign: 'middle',
      children: [text('a', 20, 8), text('b', 20, 8), text('c', 20, 8)],
    }))
    // 包围盒 20 × 28，内容盒 80 × 30 → x = 30，y = 1
    expect(html).toContain('left:30mm;top:1mm;')
  })

  it('absolute 模式忽略对齐配置，保留作者坐标', () => {
    const html = renderMeasure(cellEl({
      width: 80, height: 30, childLayout: 'absolute',
      textAlign: 'center', verticalAlign: 'middle',
      children: [
        { ...text('a', 20, 8), options: { left: 5, top: 7, width: 20, height: 8, formatter: 'a' } },
      ],
    }))
    expect(html).toContain('left:5mm;top:7mm;')
    expect(html).not.toContain('left:30mm;')
  })

  it('未配置对齐时保持游标原点', () => {
    const html = renderMeasure(cellEl({
      width: 80, height: 30, childLayout: 'flow', direction: 'row', gapX: 2,
      children: [text('a', 20, 8), text('b', 20, 8)],
    }))
    expect(html).toContain('left:0mm;top:0mm;')
    expect(html).toContain('left:22mm;top:0mm;')
  })
})
