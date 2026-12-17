// 通用容器（div / cell）小画布浮层：双击布局容器或区块后悬浮于画布之上，支持多层级路径面包屑下钻、
// 区分绝对坐标与流式编辑态，并在 width/height=0 时动态继承父容器（表格单元格或父 div）基准尺寸。
import { mmToPx } from '@worm-print-platform/core/designer'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls.js'
import type { ShellCtx } from './controls.js'
import { renderDesignElement } from './elements.js'

// 浮层内小画布最大显示尺寸（px，屏幕装饰）与最大放大倍率
const MAX_STAGE_WIDTH_PX = 520
const MAX_STAGE_HEIGHT_PX = 360
const MAX_STAGE_SCALE = 3
const MIN_STAGE_SCALE = 0.05

function isContainerType(type: string): type is 'div' | 'cell' {
  return type === 'div' || type === 'cell'
}

/** 推算容器视口基准尺寸（mm）：width/height 为 0 时沿祖先链继承父容器或表格单元格尺寸，最后兜底默认值 */
function resolveContainerViewportMm(
  ctx: ShellCtx,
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
      const colW = table?.options.tableColWidths?.[step.column]
      const rowH = table?.options.tableRows?.[step.row]?.height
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

interface BreadcrumbItem {
  label: string
  path: ElementPath | null
  active: boolean
}

function buildBreadcrumbs(ctx: ShellCtx, path: ElementPath): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = []
  const root = ctx.store.resolvePath({ rootId: path.rootId, steps: [] })?.element
  const rootType = String(root?.printElementType?.type ?? '')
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
    if (step.relation === 'cell') {
      items.push({ label: tr(ctx, 'cellCanvas.k7', { row: step.row + 1, col: step.column + 1 }), path: null, active: false })
      continue
    }
    const el = ctx.store.resolvePath(prefix)?.element
    const type = String(el?.printElementType?.type ?? '')
    if (isContainerType(type)) {
      items.push({
        label: tr(ctx, type === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570'),
        path: prefix,
        active: i === path.steps.length - 1,
      })
    }
  }
  return items
}

/** 通用容器（div / cell）小画布浮层；路径失效或非容器返回 null */
export function renderCellCanvasOverlay(ctx: ShellCtx, path: ElementPath | null): El | null {
  if (!path) return null
  const resolved = ctx.store.resolvePath(path)
  const container = resolved?.element
  const type = String(container?.printElementType?.type ?? '')
  if (!container || !isContainerType(type)) return null

  const opts = container.options as unknown as Record<string, unknown>
  const { width, height } = resolveContainerViewportMm(
    ctx,
    path,
    opts,
    type === 'div' ? 80 : 60,
    type === 'div' ? 30 : 30,
  )
  const naturalWidth = mmToPx(width)
  const naturalHeight = mmToPx(height)
  const scale = Math.max(
    MIN_STAGE_SCALE,
    Math.min(MAX_STAGE_WIDTH_PX / naturalWidth, MAX_STAGE_HEIGHT_PX / naturalHeight, MAX_STAGE_SCALE),
  )

  // 编辑态区分：仅 cell(childLayout='absolute') 允许自由坐标拖拽；div 与 cell(flow) 禁用坐标拖拽
  const isFlowLayout = type === 'div' || opts.childLayout === 'flow'
  const children = Array.isArray(opts.children) ? opts.children as RuntimeElement[] : []
  const childNodes = children.map((child) => {
    const childPath: ElementPath = {
      rootId: path.rootId,
      steps: [...path.steps, { relation: 'children', id: child.id }],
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
      const target = ev.currentTarget as HTMLElement
      const next = (ev as DragEvent).relatedTarget as Node | null
      if (!next || !target.contains(next)) target.classList.remove('is-drag-over')
    },
    onDrop: (ev: Event) => {
      const e = ev as DragEvent
      e.preventDefault()
      e.stopPropagation()
      ;(ev.currentTarget as HTMLElement).classList.remove('is-drag-over')
      ctx.fire('cell-canvas-drop', { event: e, path })
    },
  }, [
    ...childNodes,
    ...(children.length === 0 ? [h('div', { class: 'cell-canvas-hint', text: tr(ctx, 'cellCanvas.k3') })] : []),
  ])

  const breadcrumbs = buildBreadcrumbs(ctx, path)
  const titleText = tr(ctx, type === 'div' ? 'cellCanvas.k5' : 'cellCanvas.k1')
  const crumbBar = breadcrumbs.length > 1
    ? h('nav', { class: 'cell-canvas-breadcrumbs', 'aria-label': tr(ctx, 'cellCanvas.k6') }, breadcrumbs.flatMap((crumb, idx) => {
      const sep = idx > 0 ? [h('span', { class: 'cell-canvas-crumb-sep', text: ' > ' })] : []
      if (crumb.path && !crumb.active) {
        return [...sep, h('button', {
          type: 'button',
          class: 'cell-canvas-crumb-btn',
          text: crumb.label,
          onClick: () => ctx.fire('cell-canvas-open', crumb.path),
        })]
      }
      return [...sep, h('span', {
        class: crumb.active ? 'cell-canvas-crumb-current' : 'cell-canvas-crumb-text',
        text: crumb.label,
      })]
    }))
    : null

  return h('div', {
    class: 'cell-canvas-overlay',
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
        h('div', { class: 'cell-canvas-footnote', text: tr(ctx, 'cellCanvas.k4') }),
      ]),
    ]),
  ])
}
