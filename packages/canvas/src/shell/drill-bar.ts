// 画布就地下钻导航条：层级面包屑 + 缩放跟随配置 + 上行/退出。
// 只读 store 路径信息，动作统一经 ctx.fire 交给 print-designer，不直接改状态。
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { plainSelect, tr } from './controls'
import type { ShellCtx } from './controls'
import { layerLabel } from './panels'

export type DrillZoomMode = 'always' | 'visible' | 'off'

export const DRILL_ZOOM_MODES: { value: DrillZoomMode; labelKey: string }[] = [
  { value: 'always', labelKey: 'canvas.drillZoomAlways' },
  { value: 'visible', labelKey: 'canvas.drillZoomVisible' },
  { value: 'off', labelKey: 'canvas.drillZoomOff' },
]

/** 把模式字符串归一为合法枚举（localStorage / attribute 都可能带脏值）。 */
export function normalizeDrillZoomMode(value: unknown): DrillZoomMode {
  return value === 'visible' || value === 'off' ? value : 'always'
}

interface Crumb {
  label: string
  path: ElementPath | null
}

/** 面包屑：页面 → 顶层元素 → 逐层容器；表格单元格以行列标签承接。 */
function crumbsOf(ctx: ShellCtx, path: ElementPath): Crumb[] {
  const items: Crumb[] = [{ label: tr(ctx, 'canvas.drillPage'), path: null }]
  const root = ctx.store.resolvePath({ rootId: path.rootId, steps: [] })?.element
  if (!root) return items
  items.push({ label: layerLabel(root, ctx), path: { rootId: path.rootId, steps: [] } })
  for (let i = 0; i < path.steps.length; i++) {
    const step = path.steps[i]!
    const prefix: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i + 1) }
    if (step.relation === 'cell') {
      items.push({ label: tr(ctx, 'cellCanvas.k7', { row: step.row + 1, col: step.column + 1 }), path: prefix })
      continue
    }
    const el = ctx.store.resolvePath(prefix)?.element
    if (el) items.push({ label: layerLabel(el, ctx), path: prefix })
  }
  return items
}

/** 下钻导航条；未进入容器时返回 null。 */
export function renderDrillBar(ctx: ShellCtx, path: ElementPath | null, zoomMode: DrillZoomMode): El | null {
  if (!path) return null
  const crumbs = crumbsOf(ctx, path)
  return h('div', { class: 'canvas-drill-bar', dataset: { drillBar: '' } }, [
    h('nav', { class: 'canvas-drill-crumbs', 'aria-label': tr(ctx, 'canvas.drillScope') }, crumbs.flatMap((crumb, index) => {
      const separator = index > 0 ? [h('span', { class: 'canvas-drill-sep', text: '›' })] : []
      const active = index === crumbs.length - 1
      return [...separator, active
        ? h('span', { class: 'canvas-drill-current', text: crumb.label })
        : h('button', {
            type: 'button',
            class: 'canvas-drill-crumb',
            text: crumb.label,
            onClick: () => ctx.fire('drill-open', crumb.path),
          })]
    })),
    h('div', { class: 'canvas-drill-actions' }, [
      h('label', { class: 'canvas-drill-zoom' }, [
        h('span', { class: 'canvas-drill-zoom-label', text: tr(ctx, 'canvas.drillZoom') }),
        // plainSelect 显式赋 value：happy-dom / 部分内核只靠 <option selected> 会回落到中间项
        plainSelect(zoomMode, DRILL_ZOOM_MODES.map(mode => ({ value: mode.value, label: tr(ctx, mode.labelKey) })),
          value => ctx.fire('drill-zoom-mode', value)),
      ]),
      h('button', {
        type: 'button', class: 'pd-icon-btn', text: '↑',
        title: tr(ctx, 'canvas.drillUp'), 'aria-label': tr(ctx, 'canvas.drillUp'),
        onClick: () => ctx.fire('cell-canvas-up'),
      }),
      h('button', {
        type: 'button', class: 'pd-icon-btn', text: '×',
        title: tr(ctx, 'canvas.drillExit'), 'aria-label': tr(ctx, 'canvas.drillExit'),
        onClick: () => ctx.fire('drill-close'),
      }),
    ]),
  ])
}
