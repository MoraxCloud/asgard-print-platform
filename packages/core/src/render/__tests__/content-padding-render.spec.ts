// 元素内容内边距的出纸验收：text/longText/checkboxLabel 三类型，
// 覆盖「有 padding 输出声明」「无 padding 逐字不变」「纯方框设 padding 强制下沉」三条口径。
import { describe, it, expect } from 'vitest'
import { generateHtml } from '../html-generator.js'
import type { TemplateData, PageLayout } from '../types.js'

function template(el: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [el],
  } as TemplateData
}

function renderOne(el: Record<string, any>): string {
  const layouts: PageLayout[] = [{ pageIndex: 0, sections: [{ elementId: el.id, type: 'element' }] }]
  return generateHtml(template(el), layouts, {})
}

/** 定位元素外层 div 的内联样式 */
function elementStyle(html: string, id: string): string {
  const m = html.match(new RegExp(`<div class="print-element" style="([^"]*)"[^>]*data-element-id="${id}"`))
  if (!m) throw new Error(`未找到元素 ${id} 的外层样式`)
  return m[1]!
}

/** 从元素外层 div 起到文档末尾，统计 div 层数（纯方框未下沉时恒为 1） */
function elementDivCount(html: string, id: string): number {
  const start = html.indexOf(`data-element-id="${id}"`)
  if (start < 0) throw new Error(`未找到元素 ${id}`)
  const tail = html.slice(start)
  return (tail.match(/<div/g) ?? []).length
}

describe('文本/长文本：内边距落纸', () => {
  it('text 四边内边距按 top right bottom left（mm）输出', () => {
    const style = elementStyle(renderOne({
      id: 't1', type: 'text',
      options: { left: 0, top: 0, width: 40, height: 6, formatter: 'A', contentPaddingTop: 1, contentPaddingRight: 2, contentPaddingBottom: 3, contentPaddingLeft: 4 },
    }), 't1')
    expect(style).toContain('padding:1mm 2mm 3mm 4mm;')
  })

  it('longText 同样消费内边距（修复此前画布生效、出纸不生效的割裂）', () => {
    const style = elementStyle(renderOne({
      id: 'l1', type: 'longText',
      options: { left: 0, top: 0, width: 60, height: 20, formatter: 'A', contentPaddingLeft: 2 },
    }), 'l1')
    expect(style).toContain('padding:0mm 0mm 0mm 2mm;')
  })

  it('未设内边距时不输出 padding 声明（存量逐字不变）', () => {
    const style = elementStyle(renderOne({
      id: 't2', type: 'text',
      options: { left: 0, top: 0, width: 40, height: 6, formatter: 'A' },
    }), 't2')
    expect(style).not.toContain('padding:')
  })
})

describe('复选框：内边距落纸', () => {
  it('复合模式（有标签）外层输出内边距', () => {
    const style = elementStyle(renderOne({
      id: 'c1', type: 'checkboxLabel',
      options: { left: 0, top: 0, width: 20, height: 3.5, formatter: '同意', contentPaddingLeft: 1.5 },
    }), 'c1')
    expect(style).toContain('padding:0mm 0mm 0mm 1.5mm;')
  })

  it('纯方框模式设内边距即强制下沉：外层 padding + 内层方框按内容盒夹取（高 3.5 扣上下 1 → 1.5）', () => {
    const html = renderOne({
      id: 'c2', type: 'checkboxLabel',
      options: { left: 0, top: 0, width: 20, height: 3.5, formatter: '', contentPaddingTop: 1, contentPaddingBottom: 1 },
    })
    expect(elementStyle(html, 'c2')).toContain('padding:1mm 0mm 1mm 0mm;')
    expect(elementDivCount(html, 'c2')).toBeGreaterThanOrEqual(2)
    expect(html).toContain('width:1.5mm;height:1.5mm;')
  })

  it('纯方框模式未设内边距时不强制下沉、不输出 padding（存量逐字不变）', () => {
    const html = renderOne({
      id: 'c3', type: 'checkboxLabel',
      options: { left: 0, top: 0, width: 3.5, height: 3.5, formatter: '' },
    })
    expect(elementStyle(html, 'c3')).not.toContain('padding:')
    expect(elementDivCount(html, 'c3')).toBe(1)
  })
})
