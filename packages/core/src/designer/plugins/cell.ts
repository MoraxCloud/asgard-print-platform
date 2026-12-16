// 区块（cell）：统一基础容器。一种元素同时具备——多元素承载、循环（横/纵）、
// 嵌套、流式排布（复用 flowList 口径）与单向动态宽度（复用 auto-width 口径）。
//
// 算法全部为无 DOM 纯函数，浏览器 / render / client 三端同构复用。
// 设计文档：docs/superpowers/specs/2026-12-16-cell-unified-container-design.md

import type { ElementOptions } from '../types.js'
import type { TemplateElement } from '../../render/types.js'
import { defineElementPlugin } from '../element-plugin-registry.js'
import { bindNestedChildren } from '../../render/data-binder.js'
import {
  resolveFlowColumns,
  resolveFlowGapX,
  flowColumnWidthMm,
  flowSpanWidthMm,
  spanForText,
} from '../../render/flow-list.js'
import { estimateTextWidthMm, settleAutoWidthMm } from '../../render/text-width.js'
import { normalizeFontWeight } from '../../print/fonts.js'

/** 嵌套深度上限（owner 确认临时取 2，后续优化）。 */
export const MAX_CELL_DEPTH = 2

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export interface CellSize { width?: number; height?: number; text?: string }
export interface CellPlacement { left: number; top: number; width: number; height: number; span: number }
export interface CellFlowConfig {
  innerWidth: number
  columns: number
  gapX: number
  gapY: number
  autoSpan: boolean
  maxSpan: number
  fontSizePt: number
  itemHeight: number
  direction: 'row' | 'column'
}

/**
 * 占位式排布（复用 flowList 口径）：区块按顺序吃列位，当前行剩余不足放整项时
 * 整项下移，不拆项。`column` 方向一项一行。
 */
export function layoutCellChildren(sizes: CellSize[], cfg: CellFlowConfig): CellPlacement[] {
  const out: CellPlacement[] = []
  if (cfg.direction === 'column') {
    let top = 0
    for (const s of sizes) {
      const width = cfg.innerWidth
      const height = s.height ?? cfg.itemHeight
      out.push({ left: 0, top, width, height, span: 1 })
      top += height + cfg.gapY
    }
    return out
  }
  const columns = resolveFlowColumns(cfg.columns)
  const colUnit = flowColumnWidthMm(cfg.innerWidth, columns, cfg.gapX)
  let used = 0
  let left = 0
  let top = 0
  let rowMaxH = 0
  for (const s of sizes) {
    const need = s.width ?? colUnit
    const span = cfg.autoSpan && s.text
      ? spanForText(s.text, {
          fontSizePt: cfg.fontSizePt, gapX: cfg.gapX, maxSpan: cfg.maxSpan,
          columns, autoSpan: true, colUnitMm: colUnit,
        })
      : Math.max(1, Math.ceil(need / Math.max(colUnit, 1e-6)))
    const safeSpan = Math.min(columns, span)
    if (out.length > 0 && used + safeSpan > columns) {
      left = 0
      used = 0
      top += rowMaxH + cfg.gapY
      rowMaxH = 0
    }
    const width = flowSpanWidthMm(colUnit, cfg.gapX, safeSpan)
    const height = s.height ?? cfg.itemHeight
    out.push({ left, top, width, height, span: safeSpan })
    left += width + cfg.gapX
    used += safeSpan
    rowMaxH = Math.max(rowMaxH, height)
  }
  return out
}

export interface CellCapacityInput {
  innerWidth: number
  innerHeight: number
  itemWidth: number
  itemHeight: number
  gapX: number
  gapY: number
  direction: 'row' | 'column'
  wrap: boolean
}

/** 容量：固定外框内可完整放下的项数；column 方向按行计，row 方向按列×行计。 */
export function computeCellCapacity(cfg: CellCapacityInput): { columns: number; rows: number; capacity: number } {
  const fit = (limit: number, size: number, gap: number): number =>
    size <= 0 ? 0 : Math.max(0, Math.floor((limit + gap) / (size + gap)))
  if (cfg.direction === 'column') {
    const rows = fit(cfg.innerHeight, cfg.itemHeight, cfg.gapY)
    return { columns: 1, rows, capacity: rows }
  }
  const columns = fit(cfg.innerWidth, cfg.itemWidth, cfg.gapX)
  const rows = cfg.wrap ? fit(cfg.innerHeight, cfg.itemHeight, cfg.gapY) : 1
  return { columns, rows, capacity: columns * rows }
}

/** 无数据时的固定占位数量（owner O1：固定列数 × 固定行数）。 */
export function cellPlaceholderCount(fixedColumns: number, fixedRows: number): number {
  return Math.max(0, Math.floor(fixedColumns)) * Math.max(0, Math.floor(fixedRows))
}

/**
 * 单向动态宽度（owner O4：只结算宽）：固定构件 + 内容自然宽，按 maxWidth 封顶。
 * 固定构件只计左右内边距；内容自然宽取子元素右边界最大值。
 */
export function resolveCellAutoWidthMm(
  o: Partial<ElementOptions> & { maxWidth?: number },
  children: ReadonlyArray<{ left?: number; width?: number; text?: string }>,
  fontSizePt = 12,
): number | null {
  const padL = num(o.contentPaddingLeft, 0)
  const padR = num(o.contentPaddingRight, 0)
  const fixed = padL + padR
  let content = 0
  for (const child of children) {
    const width = child.text
      ? estimateTextWidthMm(child.text, o.fontSize ?? fontSizePt, { bold: normalizeFontWeight(o.fontWeight) >= 600 })
      : num(child.width, 0)
    content = Math.max(content, num(child.left, 0) + width)
  }
  if (content <= 0) return null
  return settleAutoWidthMm(fixed, content, o.maxWidth)
}

function loopItemContext(key: string | undefined, data: Record<string, any>, item: any): Record<string, any> {
  const record = item !== null && typeof item === 'object'
  if (record) return key ? { ...data, ...item, [key]: item } : { ...data, ...item }
  return key ? { ...data, [key]: item, $item: item } : { ...data, $item: item }
}

export const CELL_PLUGIN = defineElementPlugin({
  id: 'core.cell',
  version: '1.0.0',
  kinds: [{
    type: 'cell',
    label: '区块',
    capabilities: {
      zoneAllowed: true,
      acceptsElementBorder: true,
      title: '区块',
      defaultOptions: () => ({
        left: 7, top: 17.6, width: 60, height: 30,
        direction: 'row', columns: 4, gapX: 1, gapY: 1,
        itemWidth: 20, itemHeight: 8, wrap: true,
        autoSpan: false, maxSpan: 2, fixedColumns: 0, fixedRows: 0,
        layoutMode: 'fixed', autoWidth: false, padding: 0, children: [],
      } as Partial<ElementOptions>),
    },
    optionMeta: {
      children: { kind: 'object' },
      direction: { kind: 'enum', enum: ['row', 'column'] },
      columns: { kind: 'count' },
      gapX: { kind: 'mm' }, gapY: { kind: 'mm' },
      itemWidth: { kind: 'mm' }, itemHeight: { kind: 'mm' },
      wrap: { kind: 'bool' }, autoSpan: { kind: 'bool' }, maxSpan: { kind: 'count' },
      fixedColumns: { kind: 'count' }, fixedRows: { kind: 'count' },
      layoutMode: { kind: 'enum', enum: ['fixed', 'dynamic'] },
      autoWidth: { kind: 'bool' }, maxWidth: { kind: 'mm' },
      padding: { kind: 'mm' }, dataSource: { kind: 'text' },
    },
    binding: { bind(options, data) {
      const patch: Record<string, unknown> = {}
      const template = Array.isArray(options.children) ? options.children as TemplateElement[] : []
      const key = typeof options.dataSource === 'string' && options.dataSource.trim()
        ? options.dataSource
        : undefined
      const patchChildren = (children: TemplateElement[] | undefined): TemplateElement[] | undefined =>
        children ? bindNestedChildren(children, data) : undefined

      if (key) {
        const raw = data[key]
        const list: unknown[] = Array.isArray(raw) ? raw : []
        const direction = options.direction === 'column' ? 'column' : 'row'
        const padding = num(options.padding, 0)
        const innerWidth = Math.max(0, num(options.width, 60) - padding * 2)
        const innerHeight = Math.max(0, num(options.height, 30) - padding * 2)
        const itemWidth = num(options.itemWidth, 20)
        const itemHeight = num(options.itemHeight, 8)
        const capacity = computeCellCapacity({
          innerWidth, innerHeight, itemWidth, itemHeight,
          gapX: num(options.gapX, 1), gapY: num(options.gapY, 0),
          direction, wrap: options.wrap !== false,
        })
        const source = list.length > 0
          ? list
          : Array.from({ length: cellPlaceholderCount(num(options.fixedColumns, 0), num(options.fixedRows, 0)) }, () => ({}))
        const items = source.slice(0, Math.max(1, capacity.capacity)).map((item, index) => ({
          index,
          elements: bindNestedChildren(template, loopItemContext(key, data, item)) ?? [],
        }))
        patch._cellItems = items
        const diagnostics = [
          ...(list.length === 0 ? ['cell.emptyWithPlaceholders'] : []),
          ...(list.length > capacity.capacity ? ['cell.truncated'] : []),
        ]
        if (diagnostics.length) patch._cellDiagnostics = diagnostics
      } else {
        patch._cellChildren = patchChildren(template) ?? []
      }

      // 单向动态宽度：按绑定后内容结算 width；空内容保留作者宽。
      if (options.autoWidth === true) {
        const bound = (key ? (patch._cellItems as any[] ?? []).flatMap((it) => it.elements) : (patch._cellChildren as TemplateElement[] ?? []))
        const sizes = (bound as TemplateElement[]).map((c: any) => ({
          left: c?.options?.left,
          width: c?.options?.width,
          text: typeof c?.options?.formatter === 'string' ? c.options.formatter : undefined,
        }))
        const width = resolveCellAutoWidthMm(options, sizes, num(options.fontSize, 12))
        if (width !== null) patch.width = width
      }
      return patch
    } },
    render: { html: (spec) => {
      const padding = num(spec.padding, 0)
      const innerWidth = Math.max(0, Number(spec.widthMm) - padding * 2)
      const innerHeight = Math.max(0, Number(spec.heightMm) - padding * 2)
      const direction = spec.direction === 'column' ? 'column' : 'row'
      const items = Array.isArray(spec._cellItems) ? spec._cellItems as any[] : undefined
      const children = Array.isArray(spec._cellChildren) ? spec._cellChildren as TemplateElement[] : []

      const renderChild = (child: any, left: number, top: number, width: number, height: number): string => {
        const nested = spec.renderNested?.({ ...child, options: { ...child.options, left, top, width, height } })
        return nested ?? ''
      }

      if (items) {
        const itemWidth = num(spec.itemWidth, 20)
        const itemHeight = direction === 'column' ? num(spec.itemHeight, 8) : innerHeight
        const cap = computeCellCapacity({
          innerWidth, innerHeight, itemWidth, itemHeight,
          gapX: num(spec.gapX, 1), gapY: num(spec.gapY, 0), direction,
          wrap: spec.wrap !== false,
        })
        const positions = layoutCellChildren(
          items.map(() => ({ width: itemWidth, height: itemHeight })),
          {
            innerWidth, columns: cap.columns, gapX: num(spec.gapX, 1), gapY: num(spec.gapY, 0),
            autoSpan: false, maxSpan: 1, fontSizePt: num(spec.fontSize, 12),
            itemHeight, direction,
          },
        )
        const boxes = positions.map((p, i) => {
          const inner = (items[i]?.elements ?? []).map((c: any, j: number) =>
            renderChild(c, p.left, p.top, p.width, p.height + j)).join('')
          return `<div class="print-cell-item" data-loop-index="${items[i]?.index ?? i}" style="position:absolute;left:${padding + p.left}mm;top:${padding + p.top}mm;width:${p.width}mm;height:${p.height}mm;overflow:hidden;">${inner}</div>`
        }).join('')
        return `<div class="print-cell-layer" style="position:absolute;inset:${padding}mm;overflow:hidden;">${boxes}</div>`
      }

      const sizes = children.map((c: any) => ({
        width: c?.options?.width,
        height: c?.options?.height,
        text: typeof c?.options?.formatter === 'string' ? c.options.formatter : undefined,
      }))
      const positions = layoutCellChildren(sizes, {
        innerWidth, columns: num(spec.columns, 4), gapX: resolveFlowGapX(num(spec.gapX, 1)),
        gapY: num(spec.gapY, 0), autoSpan: spec.autoSpan === true,
        maxSpan: num(spec.maxSpan, 2), fontSizePt: num(spec.fontSize, 12),
        itemHeight: num(spec.itemHeight, 8), direction,
      })
      const layer = positions.map((p, i) => renderChild(children[i], p.left, p.top, p.width, p.height)).join('')
      return `<div class="print-cell-layer" style="position:absolute;inset:${padding}mm;overflow:hidden;">${layer}</div>`
    } },
  }],
})
