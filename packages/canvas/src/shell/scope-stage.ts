// 作用域舞台：容器/单元格就地编辑的独立舞台视图。
// 只渲染当前作用域的直接子节点；坐标来自真实内容盒与子节点几何（mm），按舞台区域等比适配。
import type { ElementPath } from '@worm-print-platform/core'
import { elementPathKey, mmToPixels } from '@worm-print-platform/core'
import { RESIZE_POINTS } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { renderDesignElement } from './elements'
import { layerLabel, layerTypeLabel } from './panels'
import type { CanvasUI } from './canvas'

const MAX_STAGE_WIDTH = 1040
const MAX_STAGE_HEIGHT = 800
const MAX_STAGE_SCALE = 8
const MIN_STAGE_SCALE = 0.25

interface Crumb {
  label: string
  path: ElementPath | null
  isPage?: boolean
}

function crumbsOf(ctx: ShellCtx, path: ElementPath): Crumb[] {
  const items: Crumb[] = [{ label: tr(ctx, 'canvas.drillPage'), path: null, isPage: true }]
  const root = ctx.store.resolvePath({ rootId: path.rootId, steps: [] })?.element
  if (!root) return items
  items.push({ label: layerLabel(root, ctx), path: { rootId: path.rootId, steps: [] } })
  for (let i = 0; i < path.steps.length; i++) {
    const step = path.steps[i]!
    const prefix: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i + 1) }
    if (step.relation === 'cell') {
      items.push({
        label: tr(ctx, 'cellCanvas.k7', { row: step.row + 1, col: step.column + 1 }),
        path: prefix,
      })
      continue
    }
    const el = ctx.store.resolvePath(prefix)?.element
    if (el) items.push({ label: layerLabel(el, ctx), path: prefix })
  }
  return items
}

function stageScale(ctx: ShellCtx, width: number, height: number): number {
  const rect = ctx.canvasAreaRect?.()
  const availW = rect && rect.width > 0 ? Math.max(320, rect.width - 64) : MAX_STAGE_WIDTH
  const availH = rect && rect.height > 0 ? Math.max(240, rect.height - 180) : MAX_STAGE_HEIGHT
  if (width <= 0 || height <= 0) return 1
  const baseW = Math.max(1, width * mmToPixels(1))
  const baseH = Math.max(1, height * mmToPixels(1))
  const fit = Math.min(availW / baseW, availH / baseH)
  return Number(Math.max(MIN_STAGE_SCALE, Math.min(MAX_STAGE_SCALE, fit)).toFixed(3))
}

function firePath(ctx: ShellCtx, action: string, path: ElementPath | null): void {
  ctx.fire(action, { path, pathKey: path ? elementPathKey(path) : null })
}

// 小盒子降级标记按屏幕像素判断：@container 只能看到未缩放的布局尺寸（mm×px/mm），
// 舞台按适配倍率放大后会误判成“小盒子”。这里与纸张使用同一 scale。
export function compactFlagsFor(widthMm: number, heightMm: number, scale: number): Record<string, string> {
  const screenW = mmToPixels(widthMm) * scale
  const screenH = mmToPixels(heightMm) * scale
  return {
    ...(screenW < 160 ? { compactName: 'true' } : {}),
    ...(screenW < 90 || screenH < 14 ? { compactLabel: 'true' } : {}),
    ...(screenH < 22 ? { compactHandles: 'true' } : {}),
  }
}

/** 舞台适配倍率变化后，按新的屏幕像素局部刷新小盒子降级标记，不整树重绘。 */
export function syncScopeCompactFlags(stage: ParentNode, scale: number): void {
  for (const box of stage.querySelectorAll<HTMLElement>('.scope-child-box')) {
    const width = Number(box.dataset.boxW)
    const height = Number(box.dataset.boxH)
    if (!Number.isFinite(width) || !Number.isFinite(height)) continue
    const next = compactFlagsFor(width, height, scale)
    for (const key of ['compactName', 'compactLabel', 'compactHandles'] as const) {
      if (next[key]) box.dataset[key] = next[key]
      else delete (box.dataset as unknown as Record<string, string | undefined>)[key]
    }
  }
}

/** 就地作用域舞台；未进入作用域或作用域无效时返回 null。 */
export function renderScopeStage(ctx: ShellCtx, ui: CanvasUI): unknown {
  const scope = ui.scopePath ?? ui.drillPath ?? null
  if (!scope) return null
  const box = ctx.store.scopeContentBox(scope)
  if (!box) return null

  const crumbs = crumbsOf(ctx, scope)
  const activeCrumb = crumbs[crumbs.length - 1]!
  const parentPath: ElementPath | null = scope.steps.length > 0
    ? { rootId: scope.rootId, steps: scope.steps.slice(0, -1) }
    : null
  const width = Math.max(0, box.width)
  const height = Math.max(0, box.height)
  const scale = ctx.store.scopeFitScale > 0 ? ctx.store.scopeFitScale : stageScale(ctx, width, height)
  const selectedKey = ctx.store.nestedSelection ? elementPathKey(ctx.store.nestedSelection) : null
  const layoutInfo = ctx.store.scopeLayoutInfo(scope)
  const resizePoints = !layoutInfo || (layoutInfo.canResizeWidth && layoutInfo.canResizeHeight)
    ? RESIZE_POINTS
    : layoutInfo.canResizeHeight
      ? ['n', 's']
      : layoutInfo.canResizeWidth
        ? ['e', 'w']
        : []

  // 根作用域是从整页进入的第一层：返回按钮表达「回到表格 / 退出到整页」，只有非根作用域才是「返回上级」
  const atScopeRoot = !ctx.scopeRootPath || elementPathKey(ctx.scopeRootPath) === elementPathKey(scope)
  const rootStep = scope.steps[scope.steps.length - 1]
  const backLabel = !atScopeRoot
    ? tr(ctx, 'canvas.drillUp')
    : rootStep?.relation === 'cell'
      ? tr(ctx, 'canvas.drillBackTable')
      : tr(ctx, 'canvas.drillExitPage')
  const editBar = h('div', { class: 'scope-edit-bar', dataset: { scopeEditBar: '' } }, [
    h('button', {
      type: 'button',
      class: 'pd-button small scope-back',
      dataset: { drillUp: '' },
      title: backLabel,
      onClick: () => firePath(ctx, 'drill-up', parentPath),
    }, [backLabel]),
    h('nav', { class: 'scope-breadcrumbs', 'aria-label': tr(ctx, 'canvas.scopeLabel') }, crumbs.flatMap((crumb, index) => {
      const sep = index > 0 ? [h('span', { class: 'scope-crumb-sep', text: '›' })] : []
      const active = index === crumbs.length - 1
      const node = active
        ? h('span', {
            class: 'scope-crumb is-active',
            dataset: { drillCrumb: 'current' },
            text: crumb.label,
          })
        : h('button', {
            type: 'button',
            class: 'scope-crumb',
            dataset: { drillCrumb: crumb.isPage ? 'page' : `crumb-${index}` },
            text: crumb.label,
            onClick: () => firePath(ctx, 'drill-open', crumb.path),
          })
      return [...sep, node]
    })),
    h('span', { class: 'scope-edit-current', text: activeCrumb.label }),
    h('button', {
      type: 'button',
      class: 'pd-button small scope-exit',
      dataset: { drillExit: '' },
      title: tr(ctx, 'canvas.scopeExit'),
      onClick: () => firePath(ctx, 'drill-close', null),
    }, [tr(ctx, 'canvas.scopeExit')]),
  ])

  const children = ctx.store.scopeDirectChildren(scope)
  const childBoxes = children.map(child => {
    const path: ElementPath = {
      rootId: scope.rootId,
      steps: [...scope.steps, { relation: 'children', id: child.id }],
    }
    const key = elementPathKey(path)
    const childBox = ctx.store.resolveNestedDisplayBox(path)
    const opts = child.options as unknown as Record<string, unknown>
    const descendantCount = ctx.store.scopeDirectChildren(path).length
    const hasPreviewLock = descendantCount > 0
    const nodeLocked = opts.locked === true
    const selected = selectedKey === key
    const childType = String(child.printElementType?.type ?? '')
    const kindLabel = layerTypeLabel(child, ctx)
    const authoredTitle = typeof opts.title === 'string' ? opts.title.trim() : ''
    const childName = authoredTitle || child.id || layerLabel(child, ctx)
    const preview = renderDesignElement(
      ctx,
      child,
      true,
      path,
      key,
      true,
      { left: 0, top: 0, width: childBox.width, height: childBox.height },
      true,
    ) as unknown
    const nodes: unknown[] = [
      h('div', {
        class: 'scope-child-label',
        title: `${kindLabel} · ${childName}`,
      }, [
        h('span', { class: 'scope-child-kind', text: kindLabel }),
        h('span', { class: 'scope-child-name', text: childName }),
      ]),
      preview,
    ]
    if (hasPreviewLock) {
      nodes.push(h('button', {
        type: 'button',
        class: 'scope-child-lock-chip',
        dataset: { scopeLockChip: '' },
        title: tr(ctx, 'canvas.scopeLockChip', { count: descendantCount }),
        onClick: (ev: Event) => {
          ev.stopPropagation()
          ctx.fire('drill-open', { path, pathKey: key })
        },
      }, [tr(ctx, 'canvas.scopeLockChip', { count: descendantCount })]))
    }
    if (selected && !nodeLocked) {
      nodes.push(h('div', { class: 'scope-child-handles' }, resizePoints.map((point: string) => h('div', {
        class: `scope-child-handle handle-${point}`,
        dataset: { scopeChildHandle: point, point },
        onMousedown: (ev: Event) => {
          ev.stopPropagation()
          ev.preventDefault()
          ctx.fire('nested-resize-start', {
            event: ev as MouseEvent,
            id: child.id,
            point,
            path,
            pathKey: key,
          })
        },
      }))))
    }
    return h('div', {
      class: `scope-child-box${selected ? ' is-selected' : ''}`,
      dataset: {
        scopeChild: 'true',
        elementPathKey: key,
        elementPath: key,
        elId: child.id,
        type: childType,
        locked: String(nodeLocked),
        hasDescendants: String(hasPreviewLock),
        boxW: String(childBox.width),
        boxH: String(childBox.height),
        ...compactFlagsFor(childBox.width, childBox.height, scale),
      },
      style: {
        left: `${childBox.left}mm`,
        top: `${childBox.top}mm`,
        width: `${childBox.width}mm`,
        height: `${childBox.height}mm`,
      },
      onMousedown: (ev: Event) => {
        ctx.fire('scope-child-mousedown', {
          event: ev as MouseEvent,
          id: child.id,
          path,
          pathKey: key,
          locked: nodeLocked,
          hasChildren: hasPreviewLock,
        })
      },
      onDblclick: (ev: Event) => {
        if (nodeLocked) {
          ev.stopPropagation()
          ctx.fire('scope-child-dblclick', {
            event: ev as MouseEvent,
            id: child.id,
            path,
            pathKey: key,
            locked: true,
            hasChildren: hasPreviewLock,
          })
          return
        }
        if (hasPreviewLock) {
          ev.stopPropagation()
          ctx.fire('drill-open', { path, pathKey: key })
          return
        }
        ctx.fire('scope-child-dblclick', {
          event: ev as MouseEvent,
          id: child.id,
          path,
          pathKey: key,
          locked: false,
          hasChildren: hasPreviewLock,
        })
      },
      onContextmenu: (ev: Event) => {
        ev.preventDefault()
        ev.stopPropagation()
        ctx.fire('scope-child-contextmenu', {
          event: ev as MouseEvent,
          id: child.id,
          path,
          pathKey: key,
          locked: nodeLocked,
          hasChildren: hasPreviewLock,
        })
      },
    }, nodes as never)
  })

  const paper = h('div', {
    class: 'scope-stage-paper',
    dataset: { scopePaper: '' },
    onMousedown: (ev: Event) => {
      if ((ev as MouseEvent).button !== 0) return
      ctx.fire('scope-blank-mousedown', ev)
    },
    style: {
      width: `${width}mm`,
      height: `${height}mm`,
      transform: `scale(var(--scope-fit-scale, ${scale}))`,
      transformOrigin: '0 0',
      '--scope-paper-w': `${width}mm`,
      '--scope-paper-h': `${height}mm`,
    },
  }, childBoxes as never)

  const frame = h('div', {
    class: 'scope-stage-frame',
    style: {
      width: `${(width * mmToPixels(1) * scale).toFixed(1)}px`,
      height: `${(height * mmToPixels(1) * scale).toFixed(1)}px`,
    },
  }, [paper])

  const viewport = h('div', {
    class: 'scope-stage-viewport',
    dataset: { scopeViewport: '' },
    onMousedown: (ev: Event) => {
      if ((ev as MouseEvent).button !== 0) return
      ctx.fire('scope-blank-mousedown', ev)
    },
  }, [frame])
  const note = h('div', {
    class: 'scope-stage-note',
    dataset: { scopeNote: '' },
    text: `${tr(ctx, 'canvas.scopeNote', {
      name: activeCrumb.label,
      width: width.toFixed(1),
      height: height.toFixed(1),
    })}${layoutInfo?.mode === 'flow' ? ` · ${tr(ctx, 'canvas.scopeFlowBadge')}` : ''}`,
  })

  const nodes: unknown[] = [editBar, viewport, note]
  if (ui.scopeNotice) {
    nodes.push(h('div', {
      class: 'scope-stage-notice',
      dataset: { scopeNotice: '' },
      role: 'status',
      text: ui.scopeNotice,
    }))
  }
  const invScale = scale > 0 ? Number((1 / scale).toFixed(4)) : 1
  return h('div', {
    class: 'scope-stage',
    dataset: {
      scopeStage: '',
      layoutMode: layoutInfo?.mode ?? 'free',
      layoutDirection: layoutInfo?.direction ?? 'row',
    },
    style: `--scope-inv-scale: ${invScale}`,
  }, nodes as never)
}
