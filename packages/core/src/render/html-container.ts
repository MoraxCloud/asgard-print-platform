// @worm-print-platform/core — 布局容器（div）与区块（cell）纯布局、绑定与 HTML 渲染。
// 无 DOM 依赖，浏览器 / render / client 三端同构共用。
// 几何一律 mm，边框一律 pt（经 resolveElementBorder），内边距一律 mm（经 resolveContainerPadding）。

import type { ElementOptions } from '../designer/types.js'
import type {
  FlowRowFragment,
  FlowRowFragmentItem,
  MeasuredElement,
  PaginationDiagnostic,
  PaginationDiagnosticCode,
  PageLayout,
  TemplateData,
  TemplateElement,
} from './types.js'
import { t as tr, formatNumber, getLocale } from '../i18n/index.js'
import { buildLoopItemContext, resolveDataSource } from './data-source.js'
import { resolveElementBorder, elementBorderSideMm, ELEMENT_BORDER_SIDES, type ElementBordersCss } from './element-border.js'

function borderCssString(borders: ElementBordersCss | null | undefined): string {
  if (!borders) return ''
  let out = ''
  if (borders.all) out += `border:${borders.all.borderWidth} ${borders.all.borderStyle} ${borders.all.borderColor};`
  for (const side of ELEMENT_BORDER_SIDES) {
    const e = borders.edges[side]
    if (e) out += `border-${side}:${e.borderWidth} ${e.borderStyle} ${e.borderColor};`
  }
  return out
}
import { contentPaddingCss, type ContentPadding } from './element-padding.js'
import { flowColumnWidthMm, flowSpanWidthMm } from './flow-list.js'
import { settleAutoWidthMm } from './text-width.js'
import { resolveContainerAlignOffset } from './container-align.js'
import { resolveTableWidthMm } from './table-width.js'

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const nonNeg = (value: unknown, fallback: number): number => {
  const n = num(value, fallback)
  return n >= 0 ? n : fallback
}

const mmStr = (v: number): string => `${Math.round(v * 1000) / 1000}mm`

export type DivPaginationMode = 'fixed' | 'dynamic'
export type CellChildLayout = 'absolute' | 'flow'

export function resolveDivPaginationMode(value: unknown): DivPaginationMode {
  return value === 'dynamic' ? 'dynamic' : 'fixed'
}

export function resolveCellChildLayout(value: unknown): CellChildLayout {
  return value === 'flow' ? 'flow' : 'absolute'
}

/**
 * 容器内边距解析（mm）：四边 contentPadding* 优先，未设时回落单值 padding 简写，负值按 0。
 */
export function resolveContainerPadding(o: Partial<ElementOptions> | Record<string, unknown> | undefined): ContentPadding {
  const base = nonNeg((o as any)?.padding, 0)
  const read = (key: string): number => {
    const v = (o as any)?.[key]
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : base
  }
  return {
    top: read('contentPaddingTop'),
    right: read('contentPaddingRight'),
    bottom: read('contentPaddingBottom'),
    left: read('contentPaddingLeft'),
  }
}

/** 固定占位总槽数：fixedColumns × fixedRows */
export function divPlaceholderCount(fixedColumns: number, fixedRows: number): number {
  return Math.max(0, Math.floor(num(fixedColumns, 0))) * Math.max(0, Math.floor(num(fixedRows, 0)))
}

/**
 * 区块（cell）自底向上单向自动宽度结算（mm）：
 * 前提：子叶子元素已完成绑定与自身 autoWidth 结算（经 render/auto-width.ts）。
 * - flow + row：Σ 子元素宽 + gapX × (n - 1)
 * - flow + column：max 子元素宽
 * - absolute：max(child.left + child.width)
 * 统一加左右内边距与左右边框，受 maxWidth 封顶；空内容返回 null 保留作者宽。
 */
export function resolveCellAutoWidthMm(
  o: Partial<ElementOptions> | Record<string, unknown>,
  children: ReadonlyArray<TemplateElement>,
): number | null {
  if (!children.length) return null
  const layout = resolveCellChildLayout((o as any).childLayout)
  const direction = (o as any).direction === 'column' ? 'column' : 'row'
  const gapX = nonNeg((o as any).gapX, 1)

  let content = 0
  if (layout === 'flow') {
    const widths = children.map(c => nonNeg(c.options?.width, 0))
    if (direction === 'column') {
      content = widths.reduce((m, w) => Math.max(m, w), 0)
    } else {
      const sum = widths.reduce((s, w) => s + w, 0)
      content = sum + gapX * Math.max(0, widths.length - 1)
    }
  } else {
    for (const c of children) {
      const right = num(c.options?.left, 0) + nonNeg(c.options?.width, 0)
      if (right > content) content = right
    }
  }
  if (content <= 0) return null

  const pad = resolveContainerPadding(o)
  const fixed = pad.left + pad.right
    + elementBorderSideMm(o as Partial<ElementOptions>, 'left')
    + elementBorderSideMm(o as Partial<ElementOptions>, 'right')
  const maxWidth = typeof (o as any).maxWidth === 'number' && Number.isFinite((o as any).maxWidth)
    ? (o as any).maxWidth as number
    : undefined
  return settleAutoWidthMm(fixed, content, maxWidth)
}

/** 推算区块内容自然高度（mm），供 div 排布在未显式指定高度时估算行高 */
export function resolveCellNaturalHeightMm(
  o: Partial<ElementOptions> | Record<string, unknown>,
  children: ReadonlyArray<TemplateElement>,
): number {
  const authorH = nonNeg((o as any).height, 0)
  if (authorH > 0) return authorH
  if (!children.length) return 0
  const layout = resolveCellChildLayout((o as any).childLayout)
  const direction = (o as any).direction === 'column' ? 'column' : 'row'
  const gapY = nonNeg((o as any).gapY, 0)
  let content = 0
  if (layout === 'flow') {
    const heights = children.map(c => nonNeg(c.options?.height, 0))
    if (direction === 'column') {
      content = heights.reduce((s, h) => s + h, 0) + gapY * Math.max(0, heights.length - 1)
    } else {
      content = heights.reduce((m, h) => Math.max(m, h), 0)
    }
  } else {
    for (const c of children) {
      const bottom = num(c.options?.top, 0) + nonNeg(c.options?.height, 0)
      if (bottom > content) content = bottom
    }
  }
  const pad = resolveContainerPadding(o)
  return content + pad.top + pad.bottom
    + elementBorderSideMm(o as Partial<ElementOptions>, 'top')
    + elementBorderSideMm(o as Partial<ElementOptions>, 'bottom')
}

export interface DivLayoutItemInput {
  width: number
  height: number
  /** 用于列位模式 autoSpan 判定的自然内容宽（缺省取 width） */
  contentWidth?: number
}

export interface DivLayoutConfig {
  innerWidth: number
  direction: 'row' | 'column'
  /** 0 = 流式自动换行；> 0 = 固定列位 */
  columns: number
  gapX: number
  gapY: number
  wrap: boolean
  autoSpan: boolean
  maxSpan: number
  defaultItemHeight?: number
}

export interface DivPlacedItem {
  itemIndex: number
  left: number
  width: number
  height: number
  span: number
}

export interface DivVisualRow {
  rowIndex: number
  top: number
  height: number
  items: DivPlacedItem[]
}

/**
 * div 纯排布算法：将逻辑项分组为视觉行（流式自动换行 / 固定列位 / 纵向一项一行）。
 * 无 DOM 依赖，渲染与分页切片共用同一份行分组结果。
 */
export function layoutDivItems(
  items: ReadonlyArray<DivLayoutItemInput>,
  cfg: DivLayoutConfig,
): DivVisualRow[] {
  if (!items.length) return []
  const gapX = nonNeg(cfg.gapX, 1)
  const gapY = nonNeg(cfg.gapY, 0)
  const fallbackH = nonNeg(cfg.defaultItemHeight, 8)
  const rows: DivVisualRow[] = []

  if (cfg.direction === 'column') {
    let top = 0
    items.forEach((item, idx) => {
      const width = cfg.innerWidth > 0 ? cfg.innerWidth : nonNeg(item.width, 0)
      const height = nonNeg(item.height, fallbackH)
      rows.push({
        rowIndex: idx,
        top,
        height,
        items: [{ itemIndex: idx, left: 0, width, height, span: 1 }],
      })
      top += height + gapY
    })
    return rows
  }

  const cols = Math.max(0, Math.floor(num(cfg.columns, 0)))

  if (cols > 0) {
    const colUnit = cfg.innerWidth > 0 ? flowColumnWidthMm(cfg.innerWidth, cols, gapX) : 0
    const maxSpan = Math.min(cols, Math.max(1, Math.floor(num(cfg.maxSpan, 2))))
    let current: DivPlacedItem[] = []
    let used = 0
    let left = 0
    let top = 0
    let rowMaxH = 0

    const flush = (): void => {
      if (!current.length) return
      rows.push({ rowIndex: rows.length, top, height: rowMaxH, items: current })
      top += rowMaxH + gapY
      current = []
      used = 0
      left = 0
      rowMaxH = 0
    }

    items.forEach((item, idx) => {
      let span = 1
      if (cfg.autoSpan && colUnit > 0 && maxSpan > 1) {
        const need = nonNeg(item.contentWidth ?? item.width, 0)
        for (let k = 1; k <= maxSpan; k++) {
          if (need <= flowSpanWidthMm(colUnit, gapX, k) + 1e-6) {
            span = k
            break
          }
          span = maxSpan
        }
      }
      if (current.length > 0 && used + span > cols) flush()
      const width = colUnit > 0 ? flowSpanWidthMm(colUnit, gapX, span) : nonNeg(item.width, 0)
      const height = nonNeg(item.height, fallbackH)
      current.push({ itemIndex: idx, left, width, height, span })
      left += width + gapX
      used += span
      if (height > rowMaxH) rowMaxH = height
    })
    flush()
    return rows
  }

  // 流式模式（columns === 0）：按子项自身宽顺排，超宽整项换行
  let current: DivPlacedItem[] = []
  let usedW = 0
  let top = 0
  let rowMaxH = 0

  const flush = (): void => {
    if (!current.length) return
    rows.push({ rowIndex: rows.length, top, height: rowMaxH, items: current })
    top += rowMaxH + gapY
    current = []
    usedW = 0
    rowMaxH = 0
  }

  items.forEach((item, idx) => {
    const w = nonNeg(item.width, 0)
    const h = nonNeg(item.height, fallbackH)
    const nextW = current.length === 0 ? w : usedW + gapX + w
    if (cfg.wrap && current.length > 0 && cfg.innerWidth > 0 && nextW > cfg.innerWidth + 1e-6) {
      flush()
    }
    const left = current.length === 0 ? 0 : usedW + gapX
    current.push({ itemIndex: idx, left, width: w, height: h, span: 1 })
    usedW = left + w
    if (h > rowMaxH) rowMaxH = h
  })
  flush()
  return rows
}

export interface BoundDivItem {
  index: number
  elements: TemplateElement[]
  isPlaceholder: boolean
  width: number
  height: number
}

export interface BoundDivRow {
  rowIndex: number
  top: number
  height: number
  items: Array<BoundDivItem & { span: number; placedWidth: number; left: number }>
}

function divItemContext(key: string | undefined, data: Record<string, any>, item: any): Record<string, any> {
  return buildLoopItemContext(data, key, item)
}

function measureLogicalItemSize(elements: TemplateElement[]): { width: number; height: number } {
  if (!elements.length) return { width: 0, height: 0 }
  if (elements.length === 1) {
    const el = elements[0]!
    const type = el.type || el.printElementType?.type
    const w = type === 'table' ? resolveTableWidthMm(el.options) : nonNeg(el.options?.width, 0)
    const h = type === 'cell'
      ? resolveCellNaturalHeightMm(el.options ?? {}, (el.options as any)?._cellChildren ?? el.options?.children ?? [])
      : nonNeg(el.options?.height, 0)
    return { width: w, height: h }
  }
  let width = 0
  let height = 0
  for (const el of elements) {
    const w = nonNeg(el.options?.width, 0)
    const h = nonNeg(el.options?.height, 0)
    width += w
    if (h > height) height = h
  }
  return { width, height }
}

/**
 * 对齐包围盒用的自然尺寸（mm）：与 measureLogicalItemSize 同口径，但对 height = 0 的嵌套
 * div 继续下钻其视觉行，与画布 measureDesignItemSize 一致。只服务对齐偏移计算，
 * 不改变既有排布行结果（动物类别行这类「行高由内容撑开」的容器才不会被算成 0 高）。
 */
export function measureLogicalItemNaturalSize(elements: TemplateElement[]): { width: number; height: number } {
  if (!elements.length) return { width: 0, height: 0 }
  let width = 0
  let height = 0
  for (const el of elements) {
    const type = el.type || el.printElementType?.type
    const opts = el.options ?? {}
    let w = type === 'table' ? resolveTableWidthMm(opts) : nonNeg(opts.width, 0)
    let h = nonNeg(opts.height, 0)
    if (type === 'div') {
      const pad = resolveContainerPadding(opts)
      const authorW = nonNeg(opts.width, 0)
      const authorH = nonNeg(opts.height, 0)
      const rows: BoundDivRow[] = Array.isArray((opts as any)._divRows) ? (opts as any)._divRows : []
      const gapY = nonNeg(opts.gapY, 0)
      let innerW = 0
      let innerH = 0
      if (rows.length) {
        rows.forEach((row, index) => {
          const sizes = row.items.map(item => measureLogicalItemNaturalSize(item.elements))
          const rowH = Math.max(row.height, ...sizes.map(size => size.height), 0)
          innerH += rowH + (index > 0 ? gapY : 0)
          row.items.forEach((item, i) => {
            innerW = Math.max(innerW, item.left + Math.max(item.width, sizes[i]!.width))
          })
        })
      } else {
        const children = Array.isArray(opts.children) ? opts.children as TemplateElement[] : []
        const size = measureLogicalItemNaturalSize(children)
        innerW = size.width
        innerH = size.height
      }
      w = authorW > 0 ? authorW : innerW + pad.left + pad.right
      h = authorH > 0 ? authorH : innerH + pad.top + pad.bottom
    } else if (type === 'cell') {
      h = resolveCellNaturalHeightMm(opts, (opts as any)._cellChildren ?? opts.children ?? [])
    }
    width += w
    if (h > height) height = h
  }
  return { width, height }
}

/**
 * 绑定阶段沿容器子树传递的运行期块上下文。
 * pathSegments 为 ElementPath 编码段（含自身 id，与 elementPathKey 同口径），
 * loopItemIndexes 为各层循环的原始数组 index（非过滤后序号），
 * templateIndex 为当前元素在模板子项数组中的下标。
 */
export interface BlockBindContext {
  pathSegments: readonly string[]
  loopItemIndexes: readonly number[]
  templateIndex: number
  /** 运行期块注册表（由 bindData 创建，仅挂在绑定产物，不写回模板） */
  registry?: import('./block-registry.js').RuntimeBlockRegistry
}

export type ChildBinder = (
  el: TemplateElement,
  data: Record<string, any>,
  baseUrl?: string,
  bindCtx?: BlockBindContext,
) => TemplateElement | undefined

/**
 * 按已知外盒宽重新排布已绑定的视觉行（mm）：仅用于把 0 宽继承为单元格内容宽时，
 * 让流式换行按真实可用宽重新分行。未绑定行时不做任何事。
 */
export function relayoutDivRows(opts: Record<string, any>, outerWidth: number): void {
  const rows: BoundDivRow[] = Array.isArray(opts._divRows) ? opts._divRows : []
  if (!rows.length || !(outerWidth > 0)) return
  const items = rows.flatMap(row => row.items)
  if (!items.length) return
  const pad = resolveContainerPadding(opts)
  const borderW = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
  const innerWidth = Math.max(0, outerWidth - pad.left - pad.right - borderW)
  const direction = opts.direction === 'column' ? 'column' : 'row'
  const columns = Math.max(0, Math.floor(num(opts.columns, 0)))
  const gapX = nonNeg(opts.gapX, 1)
  const gapY = nonNeg(opts.gapY, 0)
  const visual = layoutDivItems(
    items.map(it => ({ width: it.width, height: it.height, contentWidth: it.width })),
    {
      innerWidth, direction, columns, gapX, gapY,
      wrap: opts.wrap !== false,
      autoSpan: opts.autoSpan === true,
      maxSpan: Math.max(1, Math.floor(num(opts.maxSpan, 2))),
    },
  )
  opts._divRows = visual.map(vr => ({
    rowIndex: vr.rowIndex,
    top: vr.top,
    height: vr.height,
    items: vr.items.map(p => ({ ...items[p.itemIndex]!, span: p.span, placedWidth: p.width, left: p.left })),
  }))
}

/** 绑定区块（cell）：当前对象上下文绑定 children，再执行自底向上 autoWidth 结算 */
export function bindCellElement(
  el: TemplateElement,
  data: Record<string, any>,
  bindChild: ChildBinder,
  baseUrl?: string,
  bindCtx?: BlockBindContext,
): void {
  const rawChildren = Array.isArray(el.options?.children) ? el.options.children as TemplateElement[] : []
  const baseSegments = bindCtx?.pathSegments ?? [encodeURIComponent(el.id)]
  const bound = rawChildren.flatMap((child, templateIndex) => bindChild(child, data, baseUrl, {
    pathSegments: [...baseSegments, `children:${encodeURIComponent(child.id)}`],
    loopItemIndexes: bindCtx?.loopItemIndexes ?? [],
    templateIndex,
    registry: bindCtx?.registry,
  }) ?? [])
  ;(el.options as any)._cellChildren = bound

  if (el.options?.autoWidth === true) {
    const width = resolveCellAutoWidthMm(el.options, bound)
    if (width !== null) el.options.width = width
  }
}

export interface BindDivContext {
  inTableCell?: boolean
  inZone?: boolean
  /** 父内容可用宽度（mm），用于 width=0 的子 div 推算列宽/换行 */
  parentInnerWidth?: number
}

/** 绑定布局容器（div）：数据循环/静态绑定 → 固定占位 → 视觉行排布 */
export function bindDivElement(
  el: TemplateElement,
  data: Record<string, any>,
  bindChild: ChildBinder,
  baseUrl?: string,
  ctx?: BindDivContext,
  bindCtx?: BlockBindContext,
): void {
  const opts = el.options ?? {}
  const template = Array.isArray(opts.children) ? opts.children as TemplateElement[] : []
  const key = typeof opts.dataSource === 'string' && opts.dataSource.trim()
    ? opts.dataSource.trim()
    : undefined
  const diagnostics: string[] = []
  const items: BoundDivItem[] = []
  const baseSegments = bindCtx?.pathSegments ?? [encodeURIComponent(el.id)]
  const baseLoopIndexes = bindCtx?.loopItemIndexes ?? []
  const childBindCtx = (child: TemplateElement, templateIndex: number, loopItemIndexes: readonly number[]): BlockBindContext => ({
    pathSegments: [...baseSegments, `children:${encodeURIComponent(child.id)}`],
    loopItemIndexes,
    templateIndex,
    registry: bindCtx?.registry,
  })

  if (key) {
    const resolved = resolveDataSource(key, data)
    if (!resolved.found) {
      diagnostics.push('div.data-source-missing')
    } else if (!Array.isArray(resolved.value)) {
      diagnostics.push('div.data-source-invalid')
    } else {
      // 使用原始数组 index：中间项被动态规则隐藏/跳过时不重排后续项索引
      resolved.value.forEach((entry, index) => {
        const itemCtx = divItemContext(key, data, entry)
        const loopItemIndexes = [...baseLoopIndexes, index]
        const elements = template.flatMap((child, templateIndex) =>
          bindChild(child, itemCtx, baseUrl, childBindCtx(child, templateIndex, loopItemIndexes)) ?? [])
        if (template.length && !elements.length) return
        const size = measureLogicalItemSize(elements)
        items.push({ index, elements, isPlaceholder: false, width: size.width, height: size.height })
      })
    }
  } else {
    template.forEach((child, index) => {
      const bound = bindChild(child, data, baseUrl, childBindCtx(child, index, baseLoopIndexes))
      if (!bound) return
      const size = measureLogicalItemSize([bound])
      items.push({ index, elements: [bound], isPlaceholder: false, width: size.width, height: size.height })
    })
  }

  const isDynamic = resolveDivPaginationMode(opts.paginationMode) === 'dynamic'
  const fixedCols = Math.max(0, Math.floor(num(opts.fixedColumns, 0)))
  const fixedRows = Math.max(0, Math.floor(num(opts.fixedRows, 0)))
  if (isDynamic && ctx?.inTableCell) {
    diagnostics.push('div.dynamic-in-table-cell')
  }
  if (isDynamic && (fixedCols > 0 || fixedRows > 0)) {
    diagnostics.push('div.placeholders-in-dynamic')
  }
  const placeholderTarget = !isDynamic ? divPlaceholderCount(fixedCols, fixedRows) : 0
  if (placeholderTarget > items.length) {
    const templateSize = measureLogicalItemSize(template)
    const fallbackW = templateSize.width > 0 ? templateSize.width : 20
    const fallbackH = templateSize.height > 0 ? templateSize.height : 8
    for (let i = items.length; i < placeholderTarget; i++) {
      items.push({
        index: i,
        elements: [],
        isPlaceholder: true,
        width: fallbackW,
        height: fallbackH,
      })
    }
  }

  const pad = resolveContainerPadding(opts)
  const borderH = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
  const rawW = nonNeg(opts.width, 0)
  const outerW = rawW > 0 ? rawW : nonNeg(ctx?.parentInnerWidth, 0)
  const innerWidth = Math.max(0, outerW - pad.left - pad.right - borderH)
  const direction = opts.direction === 'column' ? 'column' : 'row'
  const columns = Math.max(0, Math.floor(num(opts.columns, 0)))
  const gapX = nonNeg(opts.gapX, 1)
  const gapY = nonNeg(opts.gapY, 0)
  const wrap = opts.wrap !== false
  const autoSpan = opts.autoSpan === true
  const maxSpan = Math.max(1, Math.floor(num(opts.maxSpan, 2)))

  const visualRows = layoutDivItems(
    items.map(it => ({ width: it.width, height: it.height, contentWidth: it.width })),
    { innerWidth, direction, columns, gapX, gapY, wrap, autoSpan, maxSpan },
  )
  const boundRows: BoundDivRow[] = visualRows.map(vr => ({
    rowIndex: vr.rowIndex,
    top: vr.top,
    height: vr.height,
    items: vr.items.map(p => ({
      ...items[p.itemIndex]!,
      span: p.span,
      placedWidth: p.width,
      left: p.left,
    })),
  }))

  ;(opts as any)._divItems = items
  ;(opts as any)._divRows = boundRows
  ;(opts as any)._divAlignOffsetX = resolveDivAlignOffsetX(opts, boundRows)
  if (diagnostics.length) (opts as any)._divDiagnostics = diagnostics
}

/**
 * 冻结容器水平对齐偏移（mm）：按完整绑定布局的内容包围盒一次结算，
 * 供嵌套表格跨页行片段沿用，续片不按裁剪后的项子集重算（避免居中/右对齐漂移）。
 * 与 renderDivBodyHtml 的既有对齐口径完全一致；固定列位网格无水平余量恒为 0。
 */
export function resolveDivAlignOffsetX(
  opts: Record<string, any>,
  rows: ReadonlyArray<BoundDivRow>,
): number {
  const columns = Math.max(0, Math.floor(num(opts.columns, 0)))
  if (columns > 0) return 0
  const pad = resolveContainerPadding(opts)
  const borderW = elementBorderSideMm(opts as Partial<ElementOptions>, 'left')
    + elementBorderSideMm(opts as Partial<ElementOptions>, 'right')
  const contentBoxWidth = Math.max(0, nonNeg(opts.width, 0) - pad.left - pad.right - borderW)
  let contentWidth = 0
  for (const row of rows) {
    const sizes = row.items.map(item => measureLogicalItemNaturalSize(item.elements))
    row.items.forEach((item, i) => {
      contentWidth = Math.max(contentWidth, item.left + Math.max(item.width, sizes[i]!.width))
    })
  }
  return resolveContainerAlignOffset({
    contentBoxWidth,
    contentBoxHeight: 0,
    contentWidth,
    contentHeight: 0,
    alignX: opts.textAlign,
    alignY: opts.verticalAlign,
  }).x
}

export type NestedElementRenderer = (
  child: TemplateElement,
  nestedFragment?: FlowRowFragment['nested'],
) => string

/** 渲染区块（cell）内部 HTML */
export function renderCellInnerHtml(
  el: TemplateElement,
  renderNested: NestedElementRenderer,
): string {
  const opts = el.options ?? {}
  const children: TemplateElement[] = Array.isArray((opts as any)._cellChildren)
    ? (opts as any)._cellChildren
    : (Array.isArray(opts.children) ? opts.children : [])
  const pad = resolveContainerPadding(opts)
  const layout = resolveCellChildLayout(opts.childLayout)

  if (layout === 'flow') {
    const direction = opts.direction === 'column' ? 'column' : 'row'
    const gapX = nonNeg(opts.gapX, 1)
    const gapY = nonNeg(opts.gapY, 0)
    let cursorX = 0
    let cursorY = 0
    // 先按游标累加出每个子项的位置（与出纸同口径），再对整块外接矩形做统一平移。
    const slots = children.map(child => {
      const w = nonNeg(child.options?.width, 0)
      const h = nonNeg(child.options?.height, 0)
      const slot = { child, left: cursorX, top: cursorY, width: w, height: h }
      if (direction === 'column') cursorY += h + gapY
      else cursorX += w + gapX
      return slot
    })
    // 内容盒 = 外盒扣内边距与四边边框；宽高为 0 时该轴没有剩余空间，偏移自然为 0。
    const borderW = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
    const borderH = elementBorderSideMm(opts, 'top') + elementBorderSideMm(opts, 'bottom')
    const contentBoxWidth = Math.max(0, nonNeg(opts.width, 0) - pad.left - pad.right - borderW)
    const contentBoxHeight = Math.max(0, nonNeg(opts.height, 0) - pad.top - pad.bottom - borderH)
    let contentWidth = 0
    let contentHeight = 0
    for (const slot of slots) {
      contentWidth = Math.max(contentWidth, slot.left + slot.width)
      contentHeight = Math.max(contentHeight, slot.top + slot.height)
    }
    const offset = resolveContainerAlignOffset({
      contentBoxWidth,
      contentBoxHeight,
      contentWidth,
      contentHeight,
      alignX: opts.textAlign,
      alignY: opts.verticalAlign,
    })
    const placed = slots.map(slot => renderNested({
      ...slot.child,
      options: {
        ...slot.child.options,
        left: slot.left + offset.x,
        top: slot.top + offset.y,
      },
    })).join('')
    return `<div class="print-cell-layer print-cell-flow" style="position:relative;width:100%;height:100%;box-sizing:border-box;padding:${contentPaddingCss(pad)};overflow:hidden;"><div style="position:relative;width:100%;height:100%;">${placed}</div></div>`
  }

  const inner = children.map(c => renderNested(c)).join('')
  return `<div class="print-cell-layer print-cell-absolute" style="position:relative;width:100%;height:100%;box-sizing:border-box;padding:${contentPaddingCss(pad)};overflow:hidden;"><div style="position:relative;width:100%;height:100%;">${inner}</div></div>`
}

function renderDivItemElement(
  child: TemplateElement,
  renderNested: NestedElementRenderer,
  slotWidthMm?: number,
): string {
  const type = child.type || child.printElementType?.type
  const opts = child.options ?? {}
  if (type === 'div') {
    const inner = renderDivBodyHtml(child, renderNested, { topLevelDynamic: false })
    const pad = resolveContainerPadding(opts)
    const borderCss = borderCssString(resolveElementBorder('div', opts))
    const bg = opts.backgroundColor ? `background-color:${opts.backgroundColor};` : ''
    const w = slotWidthMm !== undefined && slotWidthMm > 0
      ? `width:${mmStr(slotWidthMm)};`
      : (nonNeg(opts.width, 0) > 0 ? `width:${mmStr(opts.width!)};` : 'width:100%;')
    const h = nonNeg(opts.height, 0) > 0 ? `height:${mmStr(opts.height!)};` : 'height:auto;'
    const overflow = opts.overflow === 'visible' ? 'visible' : 'hidden'
    return `<div class="print-div print-div-nested" style="position:relative;box-sizing:border-box;${w}${h}padding:${contentPaddingCss(pad)};${borderCss}${bg}overflow:${overflow};">${inner}</div>`
  }
  if (type === 'cell') {
    const w = slotWidthMm !== undefined && slotWidthMm > 0
      ? slotWidthMm
      : nonNeg(opts.width, 0)
    const h = resolveCellNaturalHeightMm(opts, (opts as any)._cellChildren ?? opts.children ?? [])
    const borderCss = borderCssString(resolveElementBorder('cell', opts))
    const bg = opts.backgroundColor ? `background-color:${opts.backgroundColor};` : ''
    const cellClone: TemplateElement = w > 0 && w !== opts.width
      ? { ...child, options: { ...opts, width: w } }
      : child
    const inner = renderCellInnerHtml(cellClone, renderNested)
    return `<div class="print-cell" style="position:relative;box-sizing:border-box;${w > 0 ? `width:${mmStr(w)};` : ''}${h > 0 ? `height:${mmStr(h)};` : ''}flex-shrink:0;${borderCss}${bg}overflow:hidden;">${inner}</div>`
  }
  // 表格项：slotWidthMm 仅作容器列位占位参考，宽度仍由 renderNestedElement 取 resolveTableWidthMm，不缩放列宽
  return renderNested({ ...child, options: { ...opts, left: 0, top: 0 } })
}

export interface RenderDivBodyOptions {
  /** 是否为页面顶层动态 div（仅此时给直接视觉行打 data-flow-row-index 供分页测量） */
  topLevelDynamic?: boolean
  /** 动态切片起始行索引（含） */
  startRow?: number
  /** 动态切片结束行索引（不含） */
  endRow?: number
  /** 含可切片嵌套表格的容器行片段计划：有值时走行片段渲染入口 */
  fragments?: FlowRowFragment[]
}

/** 渲染布局容器（div）内容行 HTML（供完整渲染、嵌套渲染与动态分页切片共用） */
export function renderDivBodyHtml(
  el: TemplateElement,
  renderNested: NestedElementRenderer,
  renderOpts: RenderDivBodyOptions = {},
): string {
  const opts = el.options ?? {}
  const direction = opts.direction === 'column' ? 'column' : 'row'
  const columns = Math.max(0, Math.floor(num(opts.columns, 0)))
  const gapX = nonNeg(opts.gapX, 1)
  const gapY = nonNeg(opts.gapY, 0)
  const wrap = opts.wrap !== false
  const topLevelDynamic = renderOpts.topLevelDynamic === true

  let rows: BoundDivRow[] = Array.isArray((opts as any)._divRows) ? (opts as any)._divRows : []
  const divDiagnostics: string[] = Array.isArray((opts as any)._divDiagnostics) ? (opts as any)._divDiagnostics : []
  const boundWithEmptyArray = Array.isArray((opts as any)._divItems)
    && !divDiagnostics.includes('div.data-source-missing')
    && !divDiagnostics.includes('div.data-source-invalid')
  if (!rows.length && !boundWithEmptyArray && Array.isArray(opts.children) && opts.children.length > 0) {
    // 兜底：未经 bindData 直接渲染（如设计器预览）或数据源未命中时按静态 children 排布；
    // 已绑定且数据源为空数组时不产生容器项（§3.2）
    const fallbackItems: BoundDivItem[] = opts.children.map((c, idx) => {
      const size = measureLogicalItemSize([c])
      return { index: idx, elements: [c], isPlaceholder: false, width: size.width, height: size.height }
    })
    const pad = resolveContainerPadding(opts)
    const innerWidth = Math.max(0, nonNeg(opts.width, 0) - pad.left - pad.right)
    const visual = layoutDivItems(
      fallbackItems.map(it => ({ width: it.width, height: it.height })),
      { innerWidth, direction, columns, gapX, gapY, wrap, autoSpan: opts.autoSpan === true, maxSpan: Math.max(1, Math.floor(num(opts.maxSpan, 2))) },
    )
    rows = visual.map(vr => ({
      rowIndex: vr.rowIndex,
      top: vr.top,
      height: vr.height,
      items: vr.items.map(p => ({ ...fallbackItems[p.itemIndex]!, span: p.span, placedWidth: p.width, left: p.left })),
    }))
  }

  const fragments = renderOpts.fragments
  if (fragments?.length) {
    const pad = resolveContainerPadding(opts)
    const borderW = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
    const innerWidth = Math.max(0, nonNeg(opts.width, 0) - pad.left - pad.right - borderW)
    const colUnit = columns > 0 && innerWidth > 0 ? flowColumnWidthMm(innerWidth, columns, gapX) : 0

    const renderFragmentItem = (
      frag: FlowRowFragment,
      item: FlowRowFragmentItem,
      boundRow: BoundDivRow | undefined,
      mode: 'column' | 'grid' | 'flow',
      continuationOnly: boolean,
    ): string => {
      const bound = boundRow?.items.find(it => it.index === item.itemIndex)
      const nestedChild = frag.nested && item.blockKey
        ? bound?.elements.find(c => c.options?._blockKey === item.blockKey)
        : undefined
      const content = nestedChild
        ? renderNested(nestedChild, frag.nested)
        : (bound?.elements ?? []).map(c => renderDivItemElement(c, renderNested)).join('')
      if (bound?.isPlaceholder) {
        const box = mode === 'flow'
          ? `width:${mmStr(item.placedWidth || item.left + item.placedWidth)};height:8mm;flex-shrink:0;`
          : mode === 'column'
            ? 'width:100%;height:8mm;'
            : `${item.span > 1 ? `grid-column:span ${item.span};` : ''}min-height:8mm;`
        return `<div class="print-div-item print-div-placeholder" style="box-sizing:border-box;${box}"></div>`
      }
      if (mode === 'column') {
        return `<div class="print-div-item" data-div-index="${item.itemIndex}" style="position:relative;width:100%;box-sizing:border-box;">${content}</div>`
      }
      if (mode === 'grid') {
        const startCol = continuationOnly && colUnit > 0
          ? Math.max(1, Math.min(columns - item.span + 1, 1 + Math.round(item.left / (colUnit + gapX))))
          : 0
        const colStyle = startCol > 0
          ? `grid-column:${startCol} / span ${item.span};`
          : item.span > 1 ? `grid-column:span ${item.span};` : ''
        return `<div class="print-div-item" data-div-index="${item.itemIndex}" style="position:relative;box-sizing:border-box;${colStyle}">${content}</div>`
      }
      const widthStyle = continuationOnly && item.placedWidth > 0 ? `width:${mmStr(item.placedWidth)};` : ''
      return `<div class="print-div-item" data-div-index="${item.itemIndex}" style="position:relative;flex-shrink:0;${widthStyle}">${content}</div>`
    }

    return fragments.map(frag => {
      const boundRow = rows[frag.rowIndex]
      const rowAttr = topLevelDynamic ? ` data-flow-row-index="${frag.rowIndex}"` : ''
      const rowClass = topLevelDynamic ? 'print-flow-row print-div-row' : 'print-div-row'
      // 续片不重复原行 gapBefore；水平对齐沿用冻结 offsetX，不按裁剪后的项子集重算
      const marginTop = frag.gapBefore > 0 ? `margin-top:${mmStr(frag.gapBefore)};` : ''
      const shiftStyle = frag.offsetX !== 0 ? `position:relative;left:${mmStr(frag.offsetX)};` : ''
      const continuationOnly = frag.items.length === 1 && Boolean(frag.nested)
      const mode: 'column' | 'grid' | 'flow' = direction === 'column' ? 'column' : columns > 0 ? 'grid' : 'flow'
      const padLeft = mode === 'flow' && continuationOnly && (frag.items[0]?.left ?? 0) > 0
        ? `padding-left:${mmStr(frag.items[0]!.left)};`
        : ''
      const rowStyle = mode === 'column'
        ? `display:block;width:100%;box-sizing:border-box;${marginTop}${shiftStyle}`
        : mode === 'grid'
          ? `display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));column-gap:${mmStr(gapX)};align-items:start;width:100%;box-sizing:border-box;${marginTop}${shiftStyle}`
          : `display:flex;flex-wrap:nowrap;align-items:flex-start;column-gap:${mmStr(gapX)};width:100%;box-sizing:border-box;${marginTop}${shiftStyle}${padLeft}`
      const cells = frag.items.map(item => renderFragmentItem(frag, item, boundRow, mode, continuationOnly)).join('')
      return `<div class="${rowClass}"${rowAttr} style="${rowStyle}">${cells}</div>`
    }).join('')
  }

  const start = renderOpts.startRow ?? 0
  const end = renderOpts.endRow ?? rows.length
  const sliced = rows.slice(start, end)
  if (!sliced.length) return ''

  // 容器内容整体对齐：包围盒来自本片视觉行（不含内边距与边框），内容盒由外盒扣除内边距与边框。
  // 宽高未确定时该轴内容盒为 0，偏移自然为 0；内容超出内容盒时偏移为 0（保持既有溢出规则）。
  const pad = resolveContainerPadding(opts)
  const borderW = elementBorderSideMm(opts, 'left') + elementBorderSideMm(opts, 'right')
  const borderH = elementBorderSideMm(opts, 'top') + elementBorderSideMm(opts, 'bottom')
  const contentBoxWidth = Math.max(0, nonNeg(opts.width, 0) - pad.left - pad.right - borderW)
  const contentBoxHeight = Math.max(0, nonNeg(opts.height, 0) - pad.top - pad.bottom - borderH)
  let contentWidth = 0
  let contentHeight = 0
  // 行在文档流中依次堆叠：高按各行自然高累加（含 gapY），嵌套 div 的 0 高下钻测量，
  // 否则「行高由内容撑开」的容器会被算成 0 高，垂直居中反而把内容推出容器。
  sliced.forEach((row, index) => {
    const sizes = row.items.map(item => measureLogicalItemNaturalSize(item.elements))
    const rowHeight = Math.max(row.height, ...sizes.map(size => size.height), 0)
    contentHeight += rowHeight + (index > 0 ? gapY : 0)
    row.items.forEach((item, i) => {
      contentWidth = Math.max(contentWidth, item.left + Math.max(item.width, sizes[i]!.width))
    })
  })
  const alignOffset = resolveContainerAlignOffset({
    contentBoxWidth,
    contentBoxHeight,
    contentWidth,
    contentHeight,
    alignX: opts.textAlign,
    alignY: opts.verticalAlign,
  })
  // 固定列位网格的列宽均分占满内容宽，没有水平余量；动态分页每片高度由内容撑开，没有垂直余量。
  const offsetX = columns > 0 ? 0 : alignOffset.x
  const offsetY = topLevelDynamic ? 0 : alignOffset.y
  const shiftParts: string[] = []
  if (offsetX !== 0) shiftParts.push(`left:${mmStr(offsetX)}`)
  if (offsetY !== 0) shiftParts.push(`top:${mmStr(offsetY)}`)
  const shiftStyle = shiftParts.length ? `position:relative;${shiftParts.join(';')};` : ''

  // 非顶层动态且 columns=0 + row + width=0（例如表格单元格内自适应换行的分组 div）：
  // 使用 CSS flex wrap 保证自适应宽度的子 cell 按实际容器宽自然换行不截断。
  const useNaturalFlexWrap = !topLevelDynamic && direction === 'row' && columns === 0 && nonNeg(opts.width, 0) === 0
  if (useNaturalFlexWrap) {
    const allItems = sliced.flatMap(r => r.items)
    const body = allItems.map(item => {
      if (item.isPlaceholder) {
        return `<div class="print-div-item print-div-placeholder" style="box-sizing:border-box;width:${mmStr(item.placedWidth || item.width)};height:${mmStr(item.height)};flex-shrink:0;"></div>`
      }
      const content = item.elements.map(c => renderDivItemElement(c, renderNested)).join('')
      return `<div class="print-div-item" data-div-index="${item.index}" style="position:relative;flex-shrink:0;">${content}</div>`
    }).join('')
    return `<div class="print-div-flow" style="display:flex;flex-wrap:${wrap ? 'wrap' : 'nowrap'};align-items:flex-start;column-gap:${mmStr(gapX)};row-gap:${mmStr(gapY)};width:100%;${shiftStyle}">${body}</div>`
  }

  const rowHtmlList = sliced.map((row, localIdx) => {
    const globalIdx = start + localIdx
    const rowAttr = topLevelDynamic ? ` data-flow-row-index="${globalIdx}"` : ''
    const rowClass = topLevelDynamic ? 'print-flow-row print-div-row' : 'print-div-row'
    const marginTop = localIdx > 0 && gapY > 0 ? `margin-top:${mmStr(gapY)};` : ''

    if (direction === 'column') {
      const item = row.items[0]
      if (!item) return ''
      const inner = item.isPlaceholder
        ? `<div class="print-div-item print-div-placeholder" style="box-sizing:border-box;width:100%;height:${mmStr(item.height)};"></div>`
        : `<div class="print-div-item" data-div-index="${item.index}" style="position:relative;width:100%;box-sizing:border-box;">${item.elements.map(c => renderDivItemElement(c, renderNested)).join('')}</div>`
      return `<div class="${rowClass}"${rowAttr} style="display:block;width:100%;box-sizing:border-box;${marginTop}${shiftStyle}">${inner}</div>`
    }

    if (columns > 0) {
      const cells = row.items.map(item => {
        const spanStyle = item.span > 1 ? `grid-column:span ${item.span};` : ''
        if (item.isPlaceholder) {
          return `<div class="print-div-item print-div-placeholder" style="box-sizing:border-box;${spanStyle}min-height:${mmStr(item.height)};"></div>`
        }
        const content = item.elements.map(c => renderDivItemElement(c, renderNested, item.placedWidth > 0 ? item.placedWidth : undefined)).join('')
        return `<div class="print-div-item" data-div-index="${item.index}" style="position:relative;box-sizing:border-box;${spanStyle}">${content}</div>`
      }).join('')
      return `<div class="${rowClass}"${rowAttr} style="display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));column-gap:${mmStr(gapX)};align-items:start;width:100%;box-sizing:border-box;${marginTop}${shiftStyle}">${cells}</div>`
    }

    // 流式模式（columns === 0，且宽度已知或顶层动态按行切片）
    const cells = row.items.map(item => {
      if (item.isPlaceholder) {
        return `<div class="print-div-item print-div-placeholder" style="box-sizing:border-box;width:${mmStr(item.placedWidth || item.width)};height:${mmStr(item.height)};flex-shrink:0;"></div>`
      }
      const content = item.elements.map(c => renderDivItemElement(c, renderNested)).join('')
      return `<div class="print-div-item" data-div-index="${item.index}" style="position:relative;flex-shrink:0;">${content}</div>`
    }).join('')
    return `<div class="${rowClass}"${rowAttr} style="display:flex;flex-wrap:nowrap;align-items:flex-start;column-gap:${mmStr(gapX)};width:100%;box-sizing:border-box;${marginTop}${shiftStyle}">${cells}</div>`
  })

  return rowHtmlList.join('')
}

// ─── 运行时嵌套表格诊断聚合（写入 PageLayout.diagnostics 并同步 warnings） ───

interface BoundNestedTableInstance {
  table: TemplateElement
  container: TemplateElement
  /** 所在容器是否为页面顶层元素 */
  topLevelContainer: boolean
}

function walkBoundNestedTables(
  el: TemplateElement,
  container: TemplateElement | undefined,
  containerIsTopLevel: boolean,
  out: BoundNestedTableInstance[],
): void {
  const type = el.type || el.printElementType?.type
  const opts = el.options ?? {}
  if (type === 'table') {
    if (container) out.push({ table: el, container, topLevelContainer: containerIsTopLevel })
    return
  }
  if (type === 'div') {
    const items: any[] = Array.isArray(opts._divItems) ? opts._divItems : []
    const children: TemplateElement[] = items.length
      ? items.flatMap(item => item.elements ?? [])
      : (Array.isArray(opts.children) ? opts.children : [])
    const nextIsTopLevel = container === undefined
    for (const child of children) walkBoundNestedTables(child, el, nextIsTopLevel, out)
    return
  }
  if (type === 'cell') {
    const children: TemplateElement[] = Array.isArray((opts as any)._cellChildren)
      ? (opts as any)._cellChildren
      : (Array.isArray(opts.children) ? opts.children : [])
    for (const child of children) walkBoundNestedTables(child, container, containerIsTopLevel, out)
  }
}

function localizeDiagnosticParams(params: Record<string, string | number>): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      typeof value === 'number' ? formatNumber(value, getLocale()) : value,
    ]),
  )
}

function buildRuntimeDiagnostic(
  code: PaginationDiagnosticCode,
  i18nKey: string,
  params: Record<string, string | number>,
  extra?: { elementId?: string; blockKey?: string },
): PaginationDiagnostic {
  return {
    code,
    level: 'warning',
    ...(extra?.elementId ? { elementId: extra.elementId } : {}),
    ...(extra?.blockKey ? { blockKey: extra.blockKey } : {}),
    message: tr(i18nKey, localizeDiagnosticParams(params)),
    params,
  }
}

function nestedMeasuredHeight(
  measured: Map<string, MeasuredElement>,
  containerId: string,
  blockKey: string,
): number | undefined {
  const own = measured.get(containerId)?.nestedBlocks?.[blockKey]?.measuredHeight
  if (typeof own === 'number' && Number.isFinite(own)) return own
  for (const entry of measured.values()) {
    const h = entry.nestedBlocks?.[blockKey]?.measuredHeight
    if (typeof h === 'number' && Number.isFinite(h)) return h
  }
  return undefined
}

function hasExplicitCrossPageConfig(opts: Record<string, any>): boolean {
  const rows: any[] = Array.isArray(opts.tableRows) ? opts.tableRows : []
  const repeat = rows.some(row => Boolean(row && (row.type === 'header' || row.type === 'footer') && row.repeatOnPage === true))
  const perPage = opts.tableGridRowsPerPage
  return repeat || (typeof perPage === 'number' && Number.isFinite(perPage) && perPage > 0)
}

/**
 * 收集绑定与测量产物的非致命嵌套表格诊断，写入对应页的 PageLayout.diagnostics，
 * 并同步兼容 warnings 字符串数组。致命错误（重复表头/表脚超页、网格容量 0）仍由分页引擎抛错。
 */
export function collectNestedTableRuntimeDiagnostics(
  bound: TemplateData,
  measured: Map<string, MeasuredElement>,
  pageLayouts: PageLayout[],
): void {
  const instances: BoundNestedTableInstance[] = []
  for (const el of bound.elements ?? []) {
    walkBoundNestedTables(el, undefined, false, instances)
  }
  if (!instances.length || !pageLayouts.length) return

  const attach = (container: TemplateElement, diag: PaginationDiagnostic): void => {
    const page = pageLayouts.find(p => p.sections.some(s => s.elementId === container.id)) ?? pageLayouts[0]!
    if ((page.diagnostics ?? []).some(d => d.code === diag.code && d.message === diag.message)) return
    page.diagnostics = [...(page.diagnostics ?? []), diag]
    page.warnings = [...(page.warnings ?? []), diag.message]
  }

  for (const { table, container, topLevelContainer } of instances) {
    const opts = table.options ?? {}
    const parentOpts = container.options ?? {}
    const blockKey = typeof opts._blockKey === 'string' && opts._blockKey ? opts._blockKey : undefined
    const extra = { elementId: table.id, blockKey }
    const isDynamic = resolveDivPaginationMode(parentOpts.paginationMode) === 'dynamic'
    const isGrid = Array.isArray(opts.tableRows) && opts.tableRows.some(r => (r as any)?.type === 'grid')
    const atomicByHost = !(topLevelContainer && isDynamic)
    const atomicByTable = !isGrid && (opts.tablePagination ?? table.tablePagination)?.enabled === false
    const atomic = atomicByHost || atomicByTable

    if (atomicByHost) {
      attach(container, buildRuntimeDiagnostic(
        'nested-table.indirect-split', 'nested-table.indirect-split', { id: table.id }, extra,
      ))
    }
    if (atomic && !isGrid && hasExplicitCrossPageConfig(opts)) {
      attach(container, buildRuntimeDiagnostic(
        'nested-table.pagination-ignored', 'nested-table.pagination-ignored', { id: table.id }, extra,
      ))
    }

    const pad = resolveContainerPadding(parentOpts)
    const borderW = elementBorderSideMm(parentOpts, 'left') + elementBorderSideMm(parentOpts, 'right')
    const inner = Math.max(0, nonNeg(parentOpts.width, 0) - pad.left - pad.right - borderW)
    const cols = Math.max(0, Math.floor(num(parentOpts.columns, 0)))
    const gapX = nonNeg(parentOpts.gapX, 1)
    const contentWidth = parentOpts.direction === 'column' || cols === 0
      ? inner
      : Math.max(0, (inner - gapX * (cols - 1)) / cols)
    const tableWidth = resolveTableWidthMm(opts)
    if (contentWidth > 0 && tableWidth > contentWidth + 1e-6) {
      attach(container, buildRuntimeDiagnostic(
        'nested-table.width-overflow',
        isDynamic ? 'nested-table.width-overflow.dynamic' : 'nested-table.width-overflow',
        { id: table.id, containerId: container.id, tableWidth, contentWidth },
        extra,
      ))
    }

    if (!isDynamic) {
      const borderH = elementBorderSideMm(parentOpts, 'top') + elementBorderSideMm(parentOpts, 'bottom')
      const contentHeight = Math.max(0, nonNeg(parentOpts.height, 0) - pad.top - pad.bottom - borderH)
      const measuredHeight = blockKey ? nestedMeasuredHeight(measured, container.id, blockKey) : undefined
      if (contentHeight > 0 && measuredHeight !== undefined && measuredHeight > contentHeight + 1e-6) {
        attach(container, buildRuntimeDiagnostic(
          'nested-table.container-overflow', 'nested-table.container-overflow',
          { id: table.id, containerId: container.id, measuredHeight, contentHeight },
          extra,
        ))
      }
    }
  }
}
