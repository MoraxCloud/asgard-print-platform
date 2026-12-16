// 区块（cell）小画布浮层：点击区块后悬浮于画布之上，仅画布内落点可加入区块子元素。
// 子元素复用画布统一的 renderDesignElement 渲染，拖拽由 print-designer 的嵌套路径拖拽链路接管。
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

/** 区块小画布浮层；路径失效或非区块返回 null */
export function renderCellCanvasOverlay(ctx: ShellCtx, path: ElementPath | null): El | null {
  if (!path) return null
  const resolved = ctx.store.resolvePath(path)
  const cell = resolved?.element
  if (!cell || String(cell.printElementType?.type ?? '') !== 'cell') return null
  const opts = cell.options as unknown as Record<string, unknown>
  const width = typeof opts.width === 'number' && Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 60
  const height = typeof opts.height === 'number' && Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 30
  const naturalWidth = mmToPx(width)
  const naturalHeight = mmToPx(height)
  const scale = Math.max(
    MIN_STAGE_SCALE,
    Math.min(MAX_STAGE_WIDTH_PX / naturalWidth, MAX_STAGE_HEIGHT_PX / naturalHeight, MAX_STAGE_SCALE),
  )

  const children = Array.isArray(opts.children) ? opts.children as RuntimeElement[] : []
  const childNodes = children.map((child) => {
    const childPath: ElementPath = {
      rootId: path.rootId,
      steps: [...path.steps, { relation: 'children', id: child.id }],
    }
    return renderDesignElement(ctx, child, true, childPath, `cell-canvas.children[${child.id}]`)
  })

  const surface = h('div', {
    class: 'cell-canvas-surface',
    dataset: { cellCanvasSurface: '', cellCanvasScale: String(scale) },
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

  return h('div', {
    class: 'cell-canvas-overlay',
    onMousedown: (ev: Event) => ev.stopPropagation(),
  }, [
    h('section', {
      class: 'pd-dialog cell-canvas-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': tr(ctx, 'cellCanvas.k1'),
    }, [
      h('header', { class: 'pd-dialog-header' }, [
        h('strong', { text: tr(ctx, 'cellCanvas.k1') }),
        h('button', {
          type: 'button', class: 'pd-close',
          'aria-label': tr(ctx, 'cellCanvas.k2'), title: tr(ctx, 'cellCanvas.k2'), text: '×',
          onClick: () => ctx.fire('cell-canvas-close'),
        }),
      ]),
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
