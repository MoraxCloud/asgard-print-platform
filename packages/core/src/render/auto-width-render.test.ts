// HTML 渲染自动宽度单测：§6.1 可见文本截断、单行样式、非自动逐字不变。
import { describe, it, expect } from 'vitest'
import { generateHtml } from './html-generator.js'
import type { TemplateData } from './types.js'

function t(el: Record<string, any>): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [el],
  } as unknown as TemplateData
}
const onePage = [{ pageIndex: 0, sections: [{ type: 'text', elementId: 'e' }] }] as any
const render = (el: Record<string, any>) => generateHtml(t(el), onePage)

const cb = (opts: Record<string, any>) => ({
  id: 'e', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel' },
  options: { left: 0, top: 0, width: 30, height: 6, fontSize: 10, checkboxSizeMode: 'fontSize', labelGap: 1.5, ...opts },
})
const text = (opts: Record<string, any>) => ({
  id: 'e', type: 'text', printElementType: { type: 'text' },
  options: { left: 0, top: 0, width: 30, height: 6, fontSize: 10, ...opts },
})

describe('checkboxLabel 自动宽度 HTML', () => {
  it('超限时可见文本被 Core 截断为 育…', () => {
    const html = render(cb({ autoWidth: true, formatter: '育肥猪', maxWidth: 12, width: 12 }))
    expect(html).toContain('育…')
    expect(html).not.toContain('育肥猪</div>')
  })

  it('标签样式强制 nowrap/ellipsis 且无 data-fit', () => {
    const html = render(cb({ autoWidth: true, formatter: '种', width: 8.56 }))
    expect(html).toContain('white-space:nowrap')
    expect(html).toContain('text-overflow:ellipsis')
    expect(html).not.toContain('data-fit')
  })

  it('空标签走纯方框，不渲染标签节点', () => {
    const html = render(cb({ autoWidth: true, formatter: '', width: 3.53 }))
    expect(html).not.toContain('print-checkbox-label-text')
  })

  it('空标签自动宽度：元素宽收敛到方框宽（只显示方框）', () => {
    // 直接渲染传 width=30 不会触发投影（投影在 store/bindData），渲染分支只消费 width；
    // 本断言确认渲染端对已经投影好的窄宽仍走纯方框，不补标签节点。
    const html = render(cb({ autoWidth: true, formatter: '', width: 3.53 }))
    expect(html).toContain('width:3.53mm')
    expect(html).not.toContain('print-checkbox-label-text')
  })

  it('非自动模式逐字保留原文与 data-fit(shrink)', () => {
    const html = render(cb({ autoWidth: false, formatter: '育  肥\n猪', textFit: 'shrink' }))
    expect(html).toContain('育  肥\n猪')
    expect(html).toContain('data-fit="shrink"')
  })
})

describe('text 自动宽度 HTML', () => {
  it('超限时可见文本截断为 育…（maxWidth=9 + 内边距）', () => {
    const html = render(text({
      autoWidth: true, formatter: '育肥猪', maxWidth: 9, width: 9,
      contentPaddingLeft: 1, contentPaddingRight: 1,
    }))
    expect(html).toContain('育…')
    expect(html).not.toContain('育肥猪</div>')
  })

  it('样式 nowrap/ellipsis 且无 data-fit', () => {
    const html = render(text({ autoWidth: true, formatter: '种', width: 3.53 }))
    expect(html).toContain('white-space:nowrap')
    expect(html).toContain('text-overflow:ellipsis')
    expect(html).not.toContain('data-fit')
  })

  it('空文本不截断', () => {
    const html = render(text({ autoWidth: true, formatter: '', width: 30 }))
    expect(html).not.toContain('white-space:nowrap')
  })

  it('非自动模式逐字保留', () => {
    const html = render(text({ autoWidth: false, formatter: '育  肥\n猪' }))
    expect(html).toContain('育  肥\n猪')
  })
})

describe('withPageNumbers 逐页重算宽度', () => {
  it('checkboxLabel 页码位数不同 → 每页 width 不同（§5.2）', () => {
    const tpl = t(cb({
      autoWidth: true, rawFormatter: '{pageIndex}', formatter: '', maxWidth: 30, width: 30,
    }))
    // generateHtml 用 0 基页码：第 10 页（index 9）1 位、第 11 页（index 10）2 位
    const pages = Array.from({ length: 11 }, (_, i) => ({
      pageIndex: i, sections: [{ type: 'checkboxLabel', elementId: 'e' }],
    }))
    const html = generateHtml(tpl, pages as any)
    const widths = [...html.matchAll(/width:([\d.]+)mm;height:6mm/g)].map(m => m[1])
    // 1 位页码与 2 位页码的宽度不同 → 逐页重算生效
    expect(new Set(widths).size).toBeGreaterThan(1)
  })
})
