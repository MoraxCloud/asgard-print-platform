// 布局容器（layoutContainer）：纯流式排布 + 插件 kind 声明。
// 排布只依赖子元素设计尺寸与内容区尺寸，浏览器、服务端与桌面客户端同构复用。

import type { ElementOptions } from '../types.js'
import type { TemplateElement } from '../../render/types.js'
import { defineElementPlugin } from '../element-plugin-registry.js'
import { bindNestedChildren } from '../../render/data-binder.js'

export interface LayoutChildSize { width?: number; height?: number }
export interface LayoutFlowConfig {
  innerWidth: number
  innerHeight: number
  gap: number
  direction: 'row' | 'column'
  wrap: boolean
}
export interface LayoutPlacement { left: number; top: number; width: number; height: number }

/** 流式排布：主轴上顺序摆放，换行时行高取本行最高项；间距只出现在项之间。 */
export function layoutContainerChildren(children: LayoutChildSize[], cfg: LayoutFlowConfig): LayoutPlacement[] {
  const out: LayoutPlacement[] = []
  const mainLimit = cfg.direction === 'row' ? cfg.innerWidth : cfg.innerHeight
  let main = 0
  let cross = 0
  let lineCross = 0
  for (const child of children) {
    const width = child.width ?? Math.max(0, mainLimit)
    const height = child.height ?? 5
    const mainSize = cfg.direction === 'row' ? width : height
    const crossSize = cfg.direction === 'row' ? height : width
    if (cfg.wrap && main > 0 && main + mainSize > mainLimit) {
      main = 0
      cross += lineCross + cfg.gap
      lineCross = 0
    }
    const left = cfg.direction === 'row' ? main : cross
    const top = cfg.direction === 'row' ? cross : main
    out.push({ left, top, width, height })
    main += mainSize + cfg.gap
    lineCross = Math.max(lineCross, crossSize)
  }
  return out
}

export const LAYOUT_CONTAINER_PLUGIN = defineElementPlugin({
  id: 'core.layout-container',
  version: '1.0.0',
  kinds: [{
    type: 'layoutContainer',
    label: '布局容器',
    capabilities: {
      zoneAllowed: true,
      acceptsElementBorder: true,
      title: '布局容器',
      defaultOptions: () => ({
        left: 7, top: 17.6, width: 60, height: 30,
        direction: 'row', wrap: true, gap: 2, padding: 2,
        overflow: 'hidden', children: [],
      } as Partial<ElementOptions>),
    },
    optionMeta: {
      children: { kind: 'object' },
      direction: { kind: 'enum', enum: ['row', 'column'] },
      wrap: { kind: 'bool' },
      gap: { kind: 'mm' },
      padding: { kind: 'mm' },
      overflow: { kind: 'enum', enum: ['visible', 'hidden'] },
    },
    binding: { bind(options, data) {
      const raw: unknown = options.children
      const children = Array.isArray(raw) ? bindNestedChildren(raw as TemplateElement[], data) : undefined
      return children ? { children } : {}
    } },
    render: { html: (spec) => {
      const padding = typeof spec.padding === 'number' ? spec.padding : 2
      const gap = typeof spec.gap === 'number' ? spec.gap : 2
      const innerWidth = Math.max(0, Number(spec.widthMm) - padding * 2)
      const innerHeight = Math.max(0, Number(spec.heightMm) - padding * 2)
      const children = Array.isArray(spec.children) ? spec.children : []
      // 子项是 TemplateElement：真实尺寸在 options.width/height；兼容已有纯尺寸对象
      const sizes = children.map((c: any) => ({
        width: c?.options?.width ?? c?.width,
        height: c?.options?.height ?? c?.height,
      }))
      const placed = layoutContainerChildren(sizes, { innerWidth, innerHeight, gap, direction: spec.direction === 'column' ? 'column' : 'row', wrap: spec.wrap !== false })
      const layer = placed.map((p, i) => {
        const child = children[i] as any
        return spec.renderNested?.({ ...child, options: { ...child.options, left: p.left, top: p.top } })
      }).join('')
      return `<div class="print-layout-layer" style="position:absolute;left:${padding}mm;top:${padding}mm;width:${innerWidth}mm;height:${innerHeight}mm;overflow:${spec.overflow === 'visible' ? 'visible' : 'hidden'};">${layer}</div>`
    } },
  }],
})
