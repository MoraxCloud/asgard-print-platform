// 作用域舞台：容器/单元格就地编辑的独立舞台视图。
// 只渲染当前作用域的直接子节点；坐标来自真实内容盒与子节点几何（mm），按舞台区域等比适配。
import type { ElementPath } from '@worm-print-platform/core'
import { CONTAINER_LEAF_TYPES, elementPathKey, mmToPixels } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { RESIZE_POINTS } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { renderDesignElement } from './elements'
import { layerLabel, layerTypeLabel, elementTypeLabel } from './panels'
import { nextMenuFocusIndex } from './menu-nav'
import { renderScopeActions } from './scope-actions'
import { getElementDblEditableField } from '../core/element-definitions'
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

/** 节点内部后代总数（递归 children，不含自身）：删除菜单文案用。 */
function descendantCount(el: RuntimeElement): number {
  const list = (el.options as unknown as Record<string, unknown>).children
  let count = 0
  if (Array.isArray(list)) {
    for (const child of list) count += 1 + descendantCount(child as RuntimeElement)
  }
  return count
}

/** 本层右键菜单：只含当前层直接子节点的动作，锁定项仅保留「查看」。 */
function renderScopeMenu(ctx: ShellCtx, menu: NonNullable<CanvasUI['scopeMenu']>): El | '' {
  if (!menu.visible || !menu.path) return ''
  const s = ctx.store
  const path = menu.path
  const node = s.resolvePath(path)?.element
  if (!node) return ''
  const type = String(node.printElementType?.type ?? '')
  const isDiv = type === 'div'
  const isCell = type === 'cell'
  const parentPath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
  const siblings = s.containerChildrenAt(parentPath) ?? []
  const ownStep = path.steps[path.steps.length - 1]
  const ownId = ownStep && ownStep.relation !== 'cell' ? ownStep.id : undefined
  const index = siblings.findIndex(item => (item as RuntimeElement).id === ownId)
  const rejection = s.scopeActionRejection(path)
  const locked = rejection !== null
  const reason = locked
    ? tr(ctx, rejection === 'merged' ? 'canvas.scopeMergedCell' : 'canvas.scopeLockedChild')
    : ''
  const kids = isCell ? s.scopeDirectChildren(path) : []
  const singleLeaf = isCell && kids.length === 1
    && (CONTAINER_LEAF_TYPES as readonly string[]).includes(String(kids[0]!.printElementType?.type ?? ''))
    && !!getElementDblEditableField(String(kids[0]!.printElementType?.type ?? ''))
  const count = descendantCount(node)
  const kind = elementTypeLabel(ctx, type)
  const deleteLabel = count > 0
    ? tr(ctx, 'canvas.scopeDeleteWithCount', { type: kind, count })
    : tr(ctx, 'canvas.scopeDelete')
  const item = (label: string, action: string, arg: unknown, disabled = locked): El => h('div', {
    class: `context-menu-item${disabled ? ' disabled' : ''}`,
    role: 'menuitem',
    tabindex: '-1',
    'aria-disabled': disabled ? 'true' : 'false',
    title: disabled ? reason : '',
    onClick: () => {
      menu.visible = false
      if (!disabled) ctx.fire(action, arg)
      ctx.repaint()
    },
  }, [label])

  const items: unknown[] = []
  if (locked) items.push(item(tr(ctx, 'canvas.scopeViewOnly'), 'noop', undefined, false))
  if (isCell) {
    if (singleLeaf) items.push(item(tr(ctx, 'canvas.scopeEditContent'), 'scope-edit-content', path))
    items.push(item(tr(ctx, 'canvas.scopeEnterNode'), 'drill-open', { path, pathKey: elementPathKey(path) }))
  } else if (isDiv) {
    items.push(item(tr(ctx, 'canvas.scopeEnterNode'), 'drill-open', { path, pathKey: elementPathKey(path) }))
    items.push(item(tr(ctx, 'canvas.scopeToolbarAddBlock'), 'scope-add-in-container', { path, type: 'cell' }))
    if (s.resolveScopeAddTarget(path, 'div').target) {
      items.push(item(tr(ctx, 'canvas.scopeToolbarAddLayout'), 'scope-add-in-container', { path, type: 'div' }))
    }
  } else {
    if (getElementDblEditableField(type)) items.push(item(tr(ctx, 'canvas.scopeEditExpression'), 'scope-edit-expression', path))
  }
  items.push(h('div', { class: 'context-menu-sep' }))
  items.push(item(tr(ctx, 'canvas.scopeMoveUp'), 'scope-move-child', { path, direction: -1 }, locked || index <= 0))
  items.push(item(tr(ctx, 'canvas.scopeMoveDown'), 'scope-move-child', { path, direction: 1 }, locked || index < 0 || index >= siblings.length - 1))
  items.push(item(tr(ctx, 'canvas.scopeCopyNode'), 'scope-copy-child', path))
  items.push(item(deleteLabel, 'scope-delete-child', path))

  return h('div', {
    class: 'context-menu scope-context-menu',
    role: 'menu',
    dataset: { scopeMenu: '' },
    style: { left: `${menu.x + menu.flipX}px`, top: `${menu.y + menu.flipY}px` },
    onKeydown: (ev: Event) => {
      const e = ev as KeyboardEvent
      const list = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="menuitem"]')]
      if (!list.length) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        const rootNode = (e.currentTarget as HTMLElement).getRootNode()
        const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
        const current = list.indexOf(active as HTMLElement)
        list[nextMenuFocusIndex(list.length, current, e.key)]?.focus()
        return
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        const rootNode = (e.currentTarget as HTMLElement).getRootNode()
        const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
        ;(active as HTMLElement | null)?.click()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        menu.visible = false
        ctx.repaint()
      }
    },
  }, items as never)
}

function renderScopeResetButton(ctx: ShellCtx): El {
  const canReset = ctx.scopeCanReset === true
  return h('button', {
    type: 'button',
    class: 'pd-button small scope-reset-btn',
    dataset: { scopeReset: '' },
    // 只恢复当前层：禁用态同时给出 aria 与 title，键盘/读屏可理解
    disabled: !canReset,
    'aria-disabled': canReset ? 'false' : 'true',
    title: canReset
      ? tr(ctx, 'propertyPanel.scopeResetLayout')
      : tr(ctx, 'propertyPanel.scopeResetNoop'),
    text: tr(ctx, 'propertyPanel.scopeResetLayout'),
    onClick: () => {
      if (canReset) ctx.fire('scope-reset-layout')
    },
  })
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
    h('span', {
      class: 'scope-region-label',
      dataset: { scopeRegion: '' },
      text: tr(ctx, 'canvas.scopeEditingRegion'),
    }),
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
      role: 'button',
      tabindex: '0',
      'aria-pressed': selected ? 'true' : 'false',
      'aria-label': `${kindLabel} ${childName}`,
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
      onKeydown: (ev: Event) => {
        const e = ev as KeyboardEvent
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (nodeLocked) {
          ctx.fire('scope-child-dblclick', {
            event: e, id: child.id, path, pathKey: key, locked: true, hasChildren: hasPreviewLock,
          })
          return
        }
        if (hasPreviewLock) {
          ctx.fire('drill-open', { path, pathKey: key })
          return
        }
        ctx.fire('scope-child-dblclick', {
          event: e, id: child.id, path, pathKey: key, locked: false, hasChildren: false,
        })
      },
    }, nodes as never)
  })

  const emptyState = children.length === 0
    ? (() => {
        const host = ctx.store.scopeHostType(scope)
        const titleKey = host === 'div'
          ? 'canvas.scopeEmptyDivTitle'
          : host === 'cell'
            ? 'canvas.scopeEmptyBlockTitle'
            : 'canvas.scopeEmptyCellTitle'
        const hintKey = host === 'div'
          ? 'canvas.scopeEmptyDivHint'
          : host === 'cell'
            ? 'canvas.scopeEmptyBlockHint'
            : 'canvas.scopeEmptyCellHint'
        return h('div', { class: 'scope-empty', dataset: { scopeEmpty: '' } }, [
          h('span', { class: 'scope-empty-ico', text: '＋' }),
          h('b', { class: 'scope-empty-title', text: tr(ctx, titleKey) }),
          h('p', { class: 'scope-empty-hint', text: tr(ctx, hintKey) }),
        ])
      })()
    : ''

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
  }, [frame, emptyState].filter(Boolean))
  const note = h('div', {
    class: 'scope-stage-note',
    dataset: { scopeNote: '' },
    text: `${tr(ctx, 'canvas.scopeNote', {
      name: activeCrumb.label,
      width: width.toFixed(1),
      height: height.toFixed(1),
    })}${layoutInfo?.mode === 'flow' ? ` · ${tr(ctx, 'canvas.scopeFlowBadge')}` : ''}`,
  })

  const nodes: unknown[] = [
    editBar,
    h('div', { class: 'scope-toolbar', dataset: { scopeToolbar: '' } }, [
      renderScopeActions(ctx, scope),
      renderScopeResetButton(ctx),
    ]),
    viewport,
    note,
  ]
  if (ui.scopeNotice) {
    const action = ui.scopeNoticeAction ?? null
    nodes.push(h('div', {
      class: 'scope-stage-notice',
      dataset: { scopeNotice: '' },
      role: 'status',
    }, [
      h('span', { class: 'scope-stage-notice-text', text: ui.scopeNotice }),
      action
        ? h('button', {
            type: 'button',
            class: 'pd-button small',
            dataset: { scopeNoticeAction: action.action },
            onClick: () => ctx.fire(action.action, action.path),
          }, [tr(ctx, action.labelKey)])
        : '',
    ]))
  }
  if (ui.scopeMenu?.visible) {
    const menuNode = renderScopeMenu(ctx, ui.scopeMenu)
    if (menuNode) nodes.push(menuNode)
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
