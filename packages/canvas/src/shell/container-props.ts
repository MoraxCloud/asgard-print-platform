// 容器属性共享组：div / cell / 表格单元格统一的子元素列表与作用域内写入门禁。
// 子元素列表的 UI 与读写入口只有这一套，避免三类容器各写一遍。
import type { RuntimeElement, TableSelection } from '@worm-print-platform/core/designer'
import { elementPathKey, isDirectChildElementPath } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { iconSvg } from '../core/icons'
import { getElementLayerIcon } from '../core/element-definitions'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { group } from './prop-group'
import { layerLabel, layerTypeLabel } from './panels'

function elementTypeOf(el: RuntimeElement | undefined | null): string {
  return String(el?.printElementType?.type ?? '')
}

/** 子元素列表用图标：沿用图层树同一套类型图标，未登记图标回落 Shapes */
function childIcon(name: string | undefined, size = 13): string {
  return iconSvg(name ?? 'Shapes', size) || iconSvg('Shapes', size)
}

/** 作用域激活时，路径必须是当前作用域的直接子节点才允许写入；未进入作用域放行。 */
export function isScopeDirectChild(ctx: ShellCtx, path: ElementPath): boolean {
  const scope = ctx.scopePath
  if (!scope) return true
  return isDirectChildElementPath(scope, path)
}

/** 子元素列表适配器：容器内 children 的存储位置与操作由调用方注入。 */
export interface ContainerChildrenAdapter {
  children: RuntimeElement[]
  childPath: (child: RuntimeElement) => ElementPath
  onSelect: (child: RuntimeElement, path: ElementPath) => void
  onMove: (child: RuntimeElement, direction: 1 | -1, index: number) => void
  onRemove: (child: RuntimeElement, path: ElementPath) => void
  onToggleVisible: (child: RuntimeElement, path: ElementPath) => void
}

/** 作用域内选中直接子容器时的子元素占位：只提示并给出「进入」按钮，不暴露内部增删排序回调。 */
export function lockedContainerChildrenPlaceholder(
  ctx: ShellCtx, input: { element: RuntimeElement; path: ElementPath },
): El {
  const locked = input.element.options.locked === true
  return group(ctx, 'container-children', tr(ctx, 'containerProps.childrenTitle'), 'Layers', [
    h('div', { class: 'container-children-locked' }, [
      h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.scopeChildrenLocked') }),
      h('button', {
        type: 'button',
        class: 'pd-button small scope-enter-btn',
        dataset: { scopeEnter: elementPathKey(input.path) },
        'aria-disabled': locked ? 'true' : 'false',
        title: locked ? tr(ctx, 'canvas.scopeLockedChild') : tr(ctx, 'propertyPanel.scopeEnter', { name: layerLabel(input.element, ctx) }),
        onClick: () => {
          if (locked) { ctx.fire('scope-notice', { key: 'canvas.scopeLockedChild' }); return }
          if (!isScopeDirectChild(ctx, input.path)) return
          ctx.fire('drill-open', { path: input.path, pathKey: elementPathKey(input.path) })
        },
      }, [tr(ctx, 'propertyPanel.scopeEnter', { name: layerLabel(input.element, ctx) })]),
    ]),
  ])
}

/** 子元素组：列表 + 选中/可见性/上下移/移出，三项操作与画布选择共用同一路径。 */
export function containerChildrenGroup(ctx: ShellCtx, adapter: ContainerChildrenAdapter): El {
  const list = adapter.children
  const guarded = (path: ElementPath, run: () => void) => {
    if (!isScopeDirectChild(ctx, path)) return
    run()
  }
  return group(ctx, 'container-children', tr(ctx, 'containerProps.childrenTitle'), 'Layers', [
    list.length === 0
      ? h('p', { class: 'pd-empty container-child-empty', text: tr(ctx, 'containerProps.childrenEmpty') })
      : h('div', { class: 'container-child-list' }, list.map((child, index) => {
          const path = adapter.childPath(child)
          const visible = child.options.visible !== false
          const locked = child.options.locked === true
          const type = elementTypeOf(child)
          const label = layerLabel(child, ctx)
          // 名称就是类型译名（未起自定义标题）时不再重复挂类型微标
          const typeLabel = layerTypeLabel(child, ctx)
          const showType = !!typeLabel && typeLabel !== label
          const iconBtn = (
            action: string, icon: string, title: string, disabled: boolean, onClick: () => void,
          ) => h('button', {
            type: 'button',
            class: `container-child-icon-btn${action === 'remove' ? ' is-danger' : ''}`,
            dataset: { action },
            title,
            'aria-label': title,
            disabled,
            html: childIcon(icon),
            onClick: (ev: Event) => { ev.stopPropagation(); onClick() },
          })
          return h('div', {
            class: `container-child-row${visible ? '' : ' is-hidden'}`,
            dataset: { index: String(index), childId: child.id },
          }, [
            h('button', {
              type: 'button', class: 'container-child-main',
              title: tr(ctx, 'containerProps.childSelect'),
              onClick: () => guarded(path, () => adapter.onSelect(child, path)),
            }, [
              h('span', { class: 'container-child-icon', 'aria-hidden': 'true', html: childIcon(getElementLayerIcon(type)) }),
              h('span', { class: 'container-child-name', text: label, title: label }),
              showType ? h('span', { class: 'container-child-type', text: typeLabel }) : '',
              locked ? h('span', {
                class: 'container-child-lock', text: '🔒',
                'aria-label': tr(ctx, 'canvas.scopeNoticeLocked'),
              }) : '',
            ]),
            h('span', { class: 'container-child-actions' }, [
              iconBtn('visible', visible ? 'Eye' : 'EyeOff',
                tr(ctx, visible ? 'containerProps.childHide' : 'containerProps.childShow'), false,
                () => guarded(path, () => adapter.onToggleVisible(child, path))),
              iconBtn('up', 'ArrowUp', tr(ctx, 'containerProps.childMoveUp'), index === 0,
                () => guarded(path, () => adapter.onMove(child, -1, index))),
              iconBtn('down', 'ArrowDown', tr(ctx, 'containerProps.childMoveDown'), index === list.length - 1,
                () => guarded(path, () => adapter.onMove(child, 1, index))),
              iconBtn('remove', 'X', tr(ctx, 'containerProps.childRemove'), false,
                () => guarded(path, () => adapter.onRemove(child, path))),
            ]),
          ])
        })),
  ])
}

/** 表格单元格：子元素组（表格单元格不新增布局字段，排布由子 div 承担）。 */
export function tableCellContainerGroups(
  ctx: ShellCtx, table: RuntimeElement, selection: TableSelection,
): El | null {
  const rows = table.options.tableRows ?? []
  const row = rows[selection.r1]
  const cell = row?.cells?.[selection.c1]
  if (!row || !cell || cell.merged) return null
  const cellPath: ElementPath = {
    rootId: table.id,
    steps: [{ relation: 'cell', row: selection.r1, column: selection.c1 }],
  }
  const children = Array.isArray(cell.children) ? cell.children as unknown as RuntimeElement[] : []
  return containerChildrenGroup(ctx, {
    children,
    childPath: child => ({ rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: child.id }] }),
    onSelect: (_child, path) => { if (isScopeDirectChild(ctx, path)) ctx.store.setNestedSelection(path) },
    onMove: (_child, direction, index) => {
      const list = ctx.store.containerChildrenAt(cellPath)
      const target = list?.[index]
      if (!target) return
      const targetPath: ElementPath = { rootId: table.id, steps: [...cellPath.steps, { relation: 'children', id: target.id }] }
      if (!isScopeDirectChild(ctx, targetPath)) return
      ctx.store.moveElementAtPath(targetPath, direction)
    },
    onRemove: (_child, path) => { if (isScopeDirectChild(ctx, path)) ctx.store.moveElementToParent(path) },
    onToggleVisible: (child, path) => {
      if (!isScopeDirectChild(ctx, path)) return
      ctx.store.updateElementAtPath(path, { visible: child.options.visible === false ? undefined : false })
    },
  })
}
