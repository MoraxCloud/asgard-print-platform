// 循环容器（loopContainer）：每项按列表数据绑定子树，按容量切分并绝对定位出纸。
// 容量与位置只依赖尺寸，浏览器、服务端与桌面客户端同构复用。

import type { ElementOptions } from '../types.js'
import type { TemplateElement } from '../../render/types.js'
import { defineElementPlugin } from '../element-plugin-registry.js'
import { bindNestedChildren, resolveListSource } from '../../render/data-binder.js'

export interface LoopCapacityInput {
  innerWidth: number; innerHeight: number
  itemWidth: number; itemHeight: number
  gapX: number; gapY: number; wrap: boolean
}

/** 容量：末项之后不需要间距，故 fit = floor((limit + gap) / (size + gap))；尺寸为 0 时该轴容量为 0。 */
export function computeLoopCapacity(cfg: LoopCapacityInput): { columns: number; rows: number; capacity: number } {
  const fit = (limit: number, size: number, gap: number) => size <= 0 ? 0 : Math.max(0, Math.floor((limit + gap) / (size + gap)))
  const columns = cfg.wrap ? Math.max(1, fit(cfg.innerWidth, cfg.itemWidth, cfg.gapX)) : 1
  const rows = fit(cfg.innerHeight, cfg.itemHeight, cfg.gapY)
  return { columns, rows, capacity: columns * rows }
}

export function layoutLoopItems(count: number, cfg: { columns: number; itemWidth: number; itemHeight: number; gapX: number; gapY: number }): Array<{ left: number; top: number }> {
  return Array.from({ length: count }, (_, i) => ({
    left: (i % cfg.columns) * (cfg.itemWidth + cfg.gapX),
    top: Math.floor(i / cfg.columns) * (cfg.itemHeight + cfg.gapY),
  }))
}

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export const LOOP_CONTAINER_PLUGIN = defineElementPlugin({
  id: 'core.loop-container',
  version: '1.0.0',
  kinds: [{
    type: 'loopContainer',
    label: '循环容器',
    capabilities: {
      zoneAllowed: true,
      acceptsElementBorder: true,
      title: '循环容器',
      defaultOptions: () => ({
        left: 7, top: 17.6, width: 60, height: 30,
        dataSource: '', wrap: true, itemWidth: 20, itemHeight: 10,
        itemGapX: 2, itemGapY: 2, padding: 0, autoHeight: false, itemTemplate: [],
      } as Partial<ElementOptions>),
    },
    optionMeta: {
      itemTemplate: { kind: 'object' },
      dataSource: { kind: 'text' },
      wrap: { kind: 'bool' },
      itemWidth: { kind: 'mm' },
      itemHeight: { kind: 'mm' },
      itemGapX: { kind: 'mm' },
      itemGapY: { kind: 'mm' },
      padding: { kind: 'mm' },
      autoHeight: { kind: 'bool' },
    },
    binding: { bind(options, data) {
      const source = { ...options, dataSource: options.dataSource }
      const { list, key } = resolveListSource(source, data)
      const wrap = options.wrap === true
      const itemWidth = num(options.itemWidth, 20)
      const itemHeight = num(options.itemHeight, 10)
      const gapX = num(options.itemGapX, 2)
      const gapY = num(options.itemGapY, 2)
      const padding = num(options.padding, 0)
      const capacityInfo = computeLoopCapacity({
        innerWidth: Math.max(0, num(options.width, 60) - padding * 2),
        innerHeight: Math.max(0, num(options.height, 30) - padding * 2),
        itemWidth, itemHeight, gapX, gapY, wrap,
      })
      const template = Array.isArray(options.itemTemplate) ? options.itemTemplate as TemplateElement[] : undefined
      const limit = options.autoHeight === true ? list.length : capacityInfo.capacity
      const items = list.slice(0, limit).map((item, index) => {
        const itemCtx = key ? { ...data, ...item, [key]: item } : { ...data, ...item }
        return { index, elements: bindNestedChildren(template, itemCtx) ?? [] }
      })
      const rows = wrap ? Math.ceil(items.length / Math.max(1, capacityInfo.columns)) : items.length
      const contentHeight = rows === 0 ? 0 : rows * itemHeight + (rows - 1) * gapY + padding * 2
      const diagnostics = [
        ...(template ? [] : ['loop.missingItemTemplate']),
        ...(list.length > 0 && capacityInfo.capacity === 0 ? ['loop.capacityZero'] : []),
      ]
      return {
        _loopItems: items,
        _loopDiagnostics: diagnostics,
        ...(options.autoHeight === true ? { height: contentHeight } : {}),
      }
    } },
    render: { html: (spec) => {
      const items = Array.isArray(spec._loopItems) ? spec._loopItems : []
      const wrap = spec.wrap === true
      const itemWidth = num(spec.itemWidth, 20)
      const itemHeight = num(spec.itemHeight, 10)
      const gapX = num(spec.itemGapX, 2)
      const gapY = num(spec.itemGapY, 2)
      const padding = num(spec.padding, 0)
      const columns = wrap ? Math.max(1, computeLoopCapacity({ innerWidth: Math.max(0, Number(spec.widthMm) - padding * 2), innerHeight: Math.max(0, Number(spec.heightMm) - padding * 2), itemWidth, itemHeight, gapX, gapY, wrap }).columns) : 1
      const positions = layoutLoopItems(items.length, { columns, itemWidth, itemHeight, gapX, gapY })
      const boxes = items.map((item: any, i: number) => {
        const pos = positions[i]!
        const inner = (item.elements ?? []).map((el: any) => spec.renderNested?.(el)).join('')
        return `<div class="print-loop-item" data-loop-index="${item.index ?? i}" style="position:absolute;left:${padding + pos.left}mm;top:${padding + pos.top}mm;width:${itemWidth}mm;height:${itemHeight}mm;overflow:hidden;">${inner}</div>`
      }).join('')
      return `<div class="print-loop-layer" style="position:absolute;inset:0;overflow:hidden;">${boxes}</div>`
    } },
  }],
})
