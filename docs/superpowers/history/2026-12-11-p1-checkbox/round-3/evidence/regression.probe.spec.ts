import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateHtml } from '/Users/worm/worm-print-platform/packages/core/src/render/html-generator.js'
import type { PageLayout, TemplateData } from '/Users/worm/worm-print-platform/packages/core/src/render/types.js'

// 第 3 轮 PDCA：旧模板回归（无 checkboxLabel 字段）与 px/BOM 防御探针。
// 路径 B：只读验证，不改产品实现。

const oldTemplate = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [
    { id: 't', type: 'text', options: { left: 0, top: 0, width: 120, height: 8, formatter: '旧模板文本', fontSize: 12 } },
    { id: 'r', type: 'rect', options: { left: 0, top: 20, width: 20, height: 20, borderWidth: 1, borderColor: '#000' } },
  ],
} as unknown as TemplateData

const layout: PageLayout[] = [{
  pageIndex: 0,
  sections: [
    { elementId: 't', type: 'element', renderTop: 0 },
    { elementId: 'r', type: 'element', renderTop: 20 },
  ],
}]

describe('旧模板回归', () => {
  it('无 checkboxLabel 字段的模板渲染不产生任何勾选 SVG', () => {
    const out = generateHtml(oldTemplate, layout, {})
    expect(out).toContain('旧模板文本')
    expect(out).not.toContain('print-checkbox')
    expect(out).not.toContain('<svg')
  })
})

describe('单位与编码防御', () => {
  it('元素纸面样式（style 属性）中几何无 px 单位', () => {
    const out = generateHtml(oldTemplate, layout, {})
    // .print-page 的 margin/box-shadow 是屏幕预览外壳样式（设计器交互层），按单位铁律允许 px，不属于纸面几何。
    // 只扫描元素内联 style 属性——那才是落纸几何与字号的口径。
    const inlineStyles = [...out.matchAll(/style="([^"]*)"/g)].map(m => m[1])
    for (const style of inlineStyles) {
      expect(style).not.toMatch(/\d+(\.\d+)?px\b/)
    }
  })

  it('checkbox 相关源文件为 UTF-8 无 BOM', () => {
    const base = '/Users/worm/worm-print-platform/packages/core/src/render/'
    for (const f of ['checkbox.ts', 'checkbox.test.ts', 'checkbox-render.test.ts']) {
      const buf = readFileSync(base + f)
      expect(buf.subarray(0, 3).equals(Buffer.from([0xEF, 0xBB, 0xBF]))).toBe(false)
    }
  })
})
