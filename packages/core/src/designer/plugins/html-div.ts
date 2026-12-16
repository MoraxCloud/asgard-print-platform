// HTML 单元（htmlDiv）：一个行为特性与 HTML <div> 一致的元素。
//
// 块级、标准盒模型、正常文档流、内容自然撑开、可嵌任意标签；options.formatter
// 承载 HTML 片段（通用绑定对 {字段} 表达式求值后原样注入，不转义）。三端同源。
// 安全边界沿用现有 html 元素：owner 显式放置，非 AI 生成面，不执行脚本。

import type { ElementOptions } from '../types.js'
import { defineElementPlugin } from '../element-plugin-registry.js'

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const mm = (v: number): string => `${Math.round(v * 1000) / 1000}mm`

/** htmlDiv 专用选项：在 ElementOptions 基础上允许 HTML 盒模型字段。 */
export interface HtmlDivOptions extends Partial<ElementOptions> {
  paddingTop?: number
  overflow?: string
}

/** 生成真实 div 的盒模型内联样式；height 为 0/undefined 时按 HTML 行为由内容撑开（height:auto）。 */
export function htmlDivBoxStyle(o: HtmlDivOptions): string {
  const parts: string[] = ['display:block', 'box-sizing:border-box', 'position:relative']
  const width = num(o.width, 0)
  if (width > 0) parts.push(`width:${mm(width)}`)
  const height = num(o.height, 0)
  parts.push(height > 0 ? `height:${mm(height)}` : 'height:auto')
  const pad = num(o.contentPaddingTop ?? o.paddingTop, 0)
  if (pad > 0) parts.push(`padding:${mm(pad)}`)
  const borderWidth = num(o.borderWidth, 0)
  if (borderWidth > 0) {
    const color = typeof o.borderColor === 'string' ? o.borderColor : '#333'
    parts.push(`border:${mm(borderWidth)} solid ${color}`)
  }
  if (typeof o.backgroundColor === 'string' && o.backgroundColor) parts.push(`background:${o.backgroundColor}`)
  const overflow = o.overflow === 'visible' ? 'visible' : 'hidden'
  parts.push(`overflow:${overflow}`)
  return parts.join(';')
}

export const HTML_DIV_PLUGIN = defineElementPlugin({
  id: 'core.html-div',
  version: '1.0.0',
  kinds: [{
    type: 'htmlDiv',
    label: 'HTML 单元',
    capabilities: {
      zoneAllowed: true,
      acceptsElementBorder: false,
      fixedHeight: false,
      title: 'HTML 单元',
      defaultOptions: () => ({
        left: 7, top: 17.6, width: 60, height: 0,
        formatter: '<div>HTML 单元</div>',
        overflow: 'hidden', padding: 0,
      } as Partial<ElementOptions>),
    },
    optionMeta: {
      formatter: { kind: 'text' },
      overflow: { kind: 'enum', enum: ['visible', 'hidden'] },
      padding: { kind: 'mm' },
    },
    render: { html: (spec) => {
      const raw = typeof spec.formatter === 'string' ? spec.formatter : ''
      return `<div class="print-html-div" style="${htmlDivBoxStyle(spec as HtmlDivOptions)}">${raw}</div>`
    } },
  }],
})
