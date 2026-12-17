// 通用容器（div / cell）小画布浮层与表格单元格选择面板：支持多层级路径下钻、
// 区分绝对坐标与流式编辑态，并在 width/height=0 时动态继承父容器（表格单元格或父 div）基准尺寸。
import { mmToPx } from '@worm-print-platform/core/designer'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { renderDesignElement } from './elements'
import { layerLabel } from './panels'

// 浮层内小画布最大显示尺寸（无画布区域矩形时的兜底，px）与最大放大倍率
const FALLBACK_STAGE_WIDTH_PX = 520
const FALLBACK_STAGE_HEIGHT_PX = 360
const MAX_STAGE_SCALE = 3
const MIN_STAGE_SCALE = 0.05
const OVERLAY_HORIZONTAL_CHROME_PX = 34
const OVERLAY_VERTICAL_CHROME_PX = 148

function elementTypeOf(el: RuntimeElement | undefined | null): string {
  return String(el?.printElementType?.type ?? '')
}

function isContainerType(type: string): type is 'div' | 'cell' {
  return type === 'div' || type === 'cell'
}

interface CellLike {
  merged?: boolean
  colspan?: number
  rowspan?: number
  children?: RuntimeElement[]
}

interface RowLike {
  height?: number
  cells?: CellLike[]
}

/** 推算容器视口基准尺寸（mm）：width/height 为 0 时沿祖先链继承父容器或表格单元格尺寸，最后兜底默认值 */
export function resolveContainerViewportMm(
  ctx: Pick<ShellCtx, 'store'>,
  path: ElementPath,
  opts: Record<string, unknown>,
  fallbackW: number,
  fallbackH: number,
): { width: number; height: number } {
  let width = typeof opts.width === 'number' && Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 0
  let height = typeof opts.height === 'number' && Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 0
  if (width > 0 && height > 0) return { width, height }

  for (let len = path.steps.length - 1; len >= 0 && (width === 0 || height === 0); len--) {
    const step = path.steps[len]
    const prefixPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, len) }
    if (step?.relation === 'cell') {
      const table = ctx.store.resolvePath(prefixPath)?.element
      const tableOpts = table?.options as unknown as Record<string, unknown> | undefined
      const colW = Array.isArray(tableOpts?.tableColWidths) ? tableOpts.tableColWidths[step.column] : undefined
      const rows = Array.isArray(tableOpts?.tableRows) ? (tableOpts.tableRows as RowLike[]) : []
      const rowH = rows[step.row]?.height
      if (width === 0 && typeof colW === 'number' && colW > 0) width = colW
      if (height === 0 && typeof rowH === 'number' && rowH > 0) height = rowH
    } else {
      const parent = ctx.store.resolvePath(prefixPath)?.element
      const pw = parent?.options.width
      const ph = parent?.options.height
      if (width === 0 && typeof pw === 'number' && pw > 0) width = pw
      if (height === 0 && typeof ph === 'number' && ph > 0) height = ph
    }
  }
  return { width: width > 0 ? width : fallbackW, height: height > 0 ? height : fallbackH }
}

interface ContainerTarget {
  kind: 'container' | 'cell'
  path: ElementPath
  type: 'div' | 'cell'
  opts: Record<string, unknown>
  children: RuntimeElement[]
  width: number
  height: number
}

function resolveContainerTarget(ctx: ShellCtx, path: ElementPath | null): ContainerTarget | null {
  if (!path) return null
  const last = path.steps[path.steps.length - 1]
  if (last?.relation === 'cell') {
    const tablePath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    const table = ctx.store.resolvePath(tablePath)?.element
    if (!table || elementTypeOf(table) !== 'table') return null
    const tableOpts = table.options as unknown as Record<string, unknown>
    const rows = Array.isArray(tableOpts.tableRows) ? (tableOpts.tableRows as RowLike[]) : []
    const cell = rows[last.row]?.cells?.[last.column]
    if (!cell) return null
    const opts = cell as unknown as Record<string, unknown>
    const children = Array.isArray(cell.children) ? cell.children : []
    const { width, height } = resolveContainerViewportMm(ctx, path, opts, 60, 30)
    return { kind: 'cell', path, type: 'cell', opts, children, width, height }
  }
  const container = ctx.store.resolvePath(path)?.element
  const type = elementTypeOf(container)
  if (!container || !isContainerType(type)) return null
  const opts = container.options as unknown as Record<string, unknown>
  const { width, height } = resolveContainerViewportMm(ctx, path, opts, type === 'div' ? 80 : 60, 30)
  const children = Array.isArray(opts.children) ? opts.children as RuntimeElement[] : []
  return { kind: 'container', path, type, opts, children, width, height }
}

interface TablePickerTarget {
  table: RuntimeElement
  rows: RowLike[]
  colCount: number
}

function resolveTablePickerTarget(ctx: ShellCtx, path: ElementPath | null): TablePickerTarget | null {
  if (!path) return null
  const table = ctx.store.resolvePath(path)?.element
  if (!table || elementTypeOf(table) !== 'table') return null
  const opts = table.options as unknown as Record<string, unknown>
  const rows = Array.isArray(opts.tableRows) ? (opts.tableRows as RowLike[]) : []
  const colWidths = Array.isArray(opts.tableColWidths) ? opts.tableColWidths : []
  let colCount = colWidths.length
  for (const row of rows) {
    if (Array.isArray(row.cells)) colCount = Math.max(colCount, row.cells.length)
  }
  return { table, rows, colCount }
}

interface BreadcrumbItem {
  label: string
  path: ElementPath | null
  active: boolean
  action?: 'canvas' | 'picker'
}

function tableLabel(ctx: ShellCtx, table: RuntimeElement | undefined): string {
  const title = (table?.options as unknown as Record<string, unknown> | undefined)?.title
  return typeof title === 'string' && title.trim() ? title : tr(ctx, 'cellCanvas.k11')
}

function buildBreadcrumbs(ctx: ShellCtx, path: ElementPath, forPicker: boolean): BreadcrumbItem[] {
  if (forPicker) {
    const target = resolveTablePickerTarget(ctx, path)
    if (!target) return []
    return [{ label: tableLabel(ctx, target.table), path, active: true }]
  }
  const items: BreadcrumbItem[] = []
  const root = ctx.store.resolvePath({ rootId: path.rootId, steps: [] })?.element
  const rootType = elementTypeOf(root)
  if (isContainerType(rootType)) {
    items.push({
      label: tr(ctx, rootType === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570'),
      path: { rootId: path.rootId, steps: [] },
      active: path.steps.length === 0,
    })
  }
  for (let i = 0; i < path.steps.length; i++) {
    const step = path.steps[i]!
    const prefix: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i + 1) }
    const isLast = i === path.steps.length - 1
    if (step.relation === 'cell') {
      const tablePath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i) }
      const table = ctx.store.resolvePath(tablePath)?.element
      items.push({ label: tableLabel(ctx, table), path: tablePath, active: false, action: 'picker' })
      items.push({
        label: tr(ctx, 'cellCanvas.k7', { row: step.row + 1, col: step.column + 1 }),
        path: prefix,
        active: isLast,
      })
      continue
    }
    const el = ctx.store.resolvePath(prefix)?.element
    const type = elementTypeOf(el)
    if (isContainerType(type)) {
      items.push({
        label: tr(ctx, type === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570'),
        path: prefix,
        active: isLast,
      })
    }
  }
  return items
}

/** 作用域路径的可读标签：面包屑覆盖容器/表格/单元格，末级叶子再补元素名 */
export function scopePathLabel(ctx: ShellCtx, path: ElementPath): string {
  const target = ctx.store.resolvePath(path)?.element
  const last = path.steps[path.steps.length - 1]
  if (path.steps.length === 0) {
    const type = elementTypeOf(target)
    return isContainerType(type)
      ? tr(ctx, type === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570')
      : tableLabel(ctx, target)
  }
  const labels = buildBreadcrumbs(ctx, path, false).map((item) => item.label)
  if (target && last?.relation === 'children' && !isContainerType(elementTypeOf(target))) {
    labels.push(layerLabel(target, ctx))
  }
  return labels.join(' › ')
}

function renderBreadcrumbBar(ctx: ShellCtx, items: BreadcrumbItem[], alwaysShow: boolean): El | null {
  if (items.length === 0 || (!alwaysShow && items.length <= 1)) return null
  return h('nav', { class: 'cell-canvas-breadcrumbs', 'aria-label': tr(ctx, 'cellCanvas.k6') }, items.flatMap((crumb, idx) => {
    const sep = idx > 0 ? [h('span', { class: 'cell-canvas-crumb-sep', text: ' > ' })] : []
    if (crumb.path && !crumb.active) {
      return [...sep, h('button', {
        type: 'button',
        class: 'cell-canvas-crumb-btn',
        text: crumb.label,
        onClick: () => ctx.fire(crumb.action === 'picker' ? 'cell-picker-open' : 'cell-canvas-open', crumb.path),
      })]
    }
    return [...sep, h('span', {
      class: crumb.active ? 'cell-canvas-crumb-current' : 'cell-canvas-crumb-text',
      text: crumb.label,
    })]
  }))
}

function areaOverlayStyle(ctx: ShellCtx): { style: Record<string, string>; hasArea: boolean } {
  const rect = ctx.canvasAreaRect?.() ?? null
  if (rect && rect.width > 0 && rect.height > 0) {
    return {
      hasArea: true,
      style: {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      },
    }
  }
  return { hasArea: false, style: {} }
}

function stageScaleFor(ctx: ShellCtx, naturalWidth: number, naturalHeight: number): number {
  const rect = ctx.canvasAreaRect?.() ?? null
  const availWidth = rect && rect.width > 0
    ? Math.max(1, rect.width - OVERLAY_HORIZONTAL_CHROME_PX)
    : FALLBACK_STAGE_WIDTH_PX
  const availHeight = rect && rect.height > 0
    ? Math.max(1, rect.height - OVERLAY_VERTICAL_CHROME_PX)
    : FALLBACK_STAGE_HEIGHT_PX
  return Math.max(
    MIN_STAGE_SCALE,
    Math.min(availWidth / naturalWidth, availHeight / naturalHeight, MAX_STAGE_SCALE),
  )
}

function positiveSpan(value: unknown): number {
  return typeof value === 'number' && value > 1 ? Math.floor(value) : 1
}

/** 通用容器（div / cell）小画布浮层；路径失效或非容器返回 null */
export function renderCellCanvasOverlay(ctx: ShellCtx, path: ElementPath | null): El | null {
  const target = resolveContainerTarget(ctx, path)
  if (!target) return null
  const { kind, type, opts, children, width, height } = target
  const naturalWidth = mmToPx(width)
  const naturalHeight = mmToPx(height)
  const scale = stageScaleFor(ctx, naturalWidth, naturalHeight)

  // 编辑态区分：仅 container 的 div / cell(childLayout='flow') 为流式；
  // 表格单元格子布局（kind='cell'）忽略 childLayout 标记，始终绝对坐标
  const isFlowLayout = kind === 'container' && (type === 'div' || opts.childLayout === 'flow')
  const childNodes = children.map((child) => {
    const childPath: ElementPath = {
      rootId: path!.rootId,
      steps: [...path!.steps, { relation: 'children', id: child.id }],
    }
    return renderDesignElement(ctx, child, true, childPath, `cell-canvas.children[${child.id}]`)
  })

  const surface = h('div', {
    class: `cell-canvas-surface${isFlowLayout ? ' is-flow-layout' : ''}`,
    dataset: {
      cellCanvasSurface: '',
      cellCanvasScale: String(scale),
      containerType: type,
      containerLayoutMode: isFlowLayout ? 'flow' : 'absolute',
    },
    style: {
      width: `${width}mm`,
      height: `${height}mm`,
      transform: `scale(${scale})`,
      transformOrigin: '0 0',
    },
    onDragover: (ev: Event) => {
      const e = ev as DragEvent
      const types = e.dataTransfer?.types ?? []
      if (!types.includes('elementtype') && !types.includes('fieldkey')) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      ;(ev.currentTarget as HTMLElement).classList.add('is-drag-over')
    },
    onDragleave: (ev: Event) => {
      const targetEl = ev.currentTarget as HTMLElement
      const next = (ev as DragEvent).relatedTarget as Node | null
      if (!next || !targetEl.contains(next)) targetEl.classList.remove('is-drag-over')
    },
    onDrop: (ev: Event) => {
      const e = ev as DragEvent
      e.preventDefault()
      e.stopPropagation()
      ;(ev.currentTarget as HTMLElement).classList.remove('is-drag-over')
      ctx.fire('cell-canvas-drop', { event: e, path: path! })
    },
  }, [
    ...childNodes,
    ...(children.length === 0 ? [h('div', { class: 'cell-canvas-hint', text: tr(ctx, 'cellCanvas.k3') })] : []),
  ])

  const breadcrumbs = buildBreadcrumbs(ctx, path!, false)
  const titleText = tr(ctx, kind === 'cell' ? 'cellCanvas.k12' : type === 'div' ? 'cellCanvas.k5' : 'cellCanvas.k1')
  const footnote = tr(ctx, kind === 'cell' ? 'cellCanvas.k13' : 'cellCanvas.k4')
  const crumbBar = renderBreadcrumbBar(ctx, breadcrumbs, false)
  const area = areaOverlayStyle(ctx)

  return h('div', {
    class: `cell-canvas-overlay${area.hasArea ? ' is-area-fit' : ''}`,
    dataset: { cellCanvasKind: kind },
    style: area.style,
    onMousedown: (ev: Event) => ev.stopPropagation(),
  }, [
    h('section', {
      class: 'pd-dialog cell-canvas-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': titleText,
    }, [
      h('header', { class: 'pd-dialog-header' }, [
        h('strong', { text: titleText }),
        h('button', {
          type: 'button', class: 'pd-close',
          'aria-label': tr(ctx, 'cellCanvas.k2'), title: tr(ctx, 'cellCanvas.k2'), text: '×',
          onClick: () => ctx.fire('cell-canvas-close'),
        }),
      ]),
      ...(crumbBar ? [crumbBar] : []),
      h('div', { class: 'cell-canvas-body' }, [
        h('div', {
          class: 'cell-canvas-viewport',
          style: { width: `${naturalWidth * scale}px`, height: `${naturalHeight * scale}px` },
        }, [surface]),
        h('div', { class: 'cell-canvas-footnote', text: footnote }),
      ]),
    ]),
  ])
}

/** 表格单元格选择面板：行列网格只渲染可进入的主格（合并从属格占位不显示按钮） */
export function renderCellPickerOverlay(ctx: ShellCtx, path: ElementPath | null): El | null {
  const target = resolveTablePickerTarget(ctx, path)
  if (!target) return null
  const { rows, colCount } = target
  const buttons: El[] = []
  let hasSelectable = false
  rows.forEach((row, r) => {
    const cells = Array.isArray(row.cells) ? row.cells : []
    cells.forEach((cell, c) => {
      if (!cell || cell.merged) return
      hasSelectable = true
      const colspan = positiveSpan(cell.colspan)
      const rowspan = positiveSpan(cell.rowspan)
      const children = Array.isArray(cell.children) ? cell.children : []
      const cellPath: ElementPath = {
        rootId: path!.rootId,
        steps: [...path!.steps, { relation: 'cell', row: r, column: c }],
      }
      buttons.push(h('button', {
        type: 'button',
        class: 'cell-picker-cell',
        dataset: { cellPickerCell: `${r}-${c}` },
        title: tr(ctx, 'cellCanvas.k9'),
        style: {
          gridColumn: `${c + 1} / span ${colspan}`,
          gridRow: `${r + 1} / span ${rowspan}`,
        },
        onClick: () => ctx.fire('cell-canvas-open', cellPath),
      }, [
        h('span', {
          class: 'cell-picker-cell-label',
          text: tr(ctx, 'cellCanvas.k7', { row: r + 1, col: c + 1 }),
        }),
        h('span', { class: 'cell-picker-cell-count', text: String(children.length) }),
      ]))
    })
  })
  const bodyChildren: El[] = rows.length === 0 || colCount === 0 || !hasSelectable
    ? [h('div', { class: 'cell-picker-empty cell-canvas-hint', text: tr(ctx, 'cellCanvas.k10') })]
    : [
        h('div', {
          class: 'cell-picker-grid',
          style: { gridTemplateColumns: `repeat(${colCount}, minmax(72px, 1fr))` },
        }, buttons),
      ]
  const titleText = tr(ctx, 'cellCanvas.k8')
  const crumbBar = renderBreadcrumbBar(ctx, buildBreadcrumbs(ctx, path!, true), true)
  const area = areaOverlayStyle(ctx)

  return h('div', {
    class: `cell-canvas-overlay cell-picker-overlay${area.hasArea ? ' is-area-fit' : ''}`,
    dataset: { cellCanvasKind: 'picker' },
    style: area.style,
    onMousedown: (ev: Event) => ev.stopPropagation(),
  }, [
    h('section', {
      class: 'pd-dialog cell-canvas-dialog cell-picker-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': titleText,
    }, [
      h('header', { class: 'pd-dialog-header' }, [
        h('strong', { text: titleText }),
        h('button', {
          type: 'button', class: 'pd-close',
          'aria-label': tr(ctx, 'cellCanvas.k2'), title: tr(ctx, 'cellCanvas.k2'), text: '×',
          onClick: () => ctx.fire('cell-canvas-close'),
        }),
      ]),
      ...(crumbBar ? [crumbBar] : []),
      h('div', { class: 'cell-canvas-body cell-picker-body' }, bodyChildren),
      h('div', { class: 'cell-canvas-footnote', text: tr(ctx, 'cellCanvas.k9') }),
    ]),
  ])
}
