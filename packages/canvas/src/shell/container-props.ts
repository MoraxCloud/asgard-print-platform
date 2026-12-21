// 容器属性共享组：div / cell / 表格单元格统一的数据作用域、循环预览与子元素列表。
// 绑定语义按类型分工（div 数组循环、cell 继承对象作用域、表格单元格为所在行数据），
// 但 UI 与读写入口只有这一套，避免三类容器各写一遍。
import { DEFAULT_DEMO_DATA, resolveContainerScope, resolveTableRowDataRoot } from '@worm-print-platform/core/designer'
import type { ContainerScopeResolution, RuntimeElement, TableSelection } from '@worm-print-platform/core/designer'
import { elementPathKey, isDirectChildElementPath } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { CONTAINER_PREVIEW_TEMPLATE, tr } from './controls'
import type { ShellCtx } from './controls'
import { group } from './prop-group'
import { layerLabel } from './panels'
import { scopePathLabel } from './panels'

/** 容器类型：div / cell 是元素，tableCell 是表格结构里的单元格。 */
export type ContainerKind = 'div' | 'cell' | 'tableCell'

export interface ContainerDataInput {
  kind: ContainerKind
  path: ElementPath
  /** div / cell 的元素本体；tableCell 传表格元素 */
  element: RuntimeElement
  /** 表格单元格选区的实际单元格（仅 tableCell） */
  selection?: TableSelection
  /** 预览数据根：表格单元格传所在行数据，其余缺省取宿主设计数据 */
  dataRoot?: Record<string, unknown>
}

function elementTypeOf(el: RuntimeElement | undefined | null): string {
  return String(el?.printElementType?.type ?? '')
}

/** 演示数据根：宿主注入优先，未注入回落内置 demo。 */
function designDataRoot(ctx: ShellCtx): Record<string, unknown> {
  return ctx.host.designData?.[0] ?? DEFAULT_DEMO_DATA
}

/** 作用域解析用的预览下标：显式「模板（不预览）」按第 1 条解析字段，未设置同样缺省第 1 条。 */
function previewIndexOf(ctx: ShellCtx, elementId: string): number {
  const raw = ctx.state.containerPreviewIndex?.get(elementId)
  if (raw === CONTAINER_PREVIEW_TEMPLATE) return 0
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0
}

export function setContainerPreviewIndex(ctx: ShellCtx, elementId: string, index: number | undefined): void {
  const map = ctx.state.containerPreviewIndex ?? (ctx.state.containerPreviewIndex = new Map())
  if (index === undefined) map.delete(elementId)
  else map.set(elementId, index)
}

/** 作用域解析统一走 core：属性台、画布循环预览与后续端同口径。 */
function resolveScope(ctx: ShellCtx, input: ContainerDataInput): ContainerScopeResolution {
  return resolveContainerScope(
    { elements: ctx.store.templateData.elements as RuntimeElement[] },
    input.path,
    input.dataRoot ?? designDataRoot(ctx),
    id => previewIndexOf(ctx, id),
  )
}

function formatPreviewValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (Array.isArray(value)) return `[${value.length}]`
  if (typeof value === 'object') return '{…}'
  const text = String(value)
  return text.length > 24 ? `${text.slice(0, 24)}…` : text
}

function scopeHint(ctx: ShellCtx, input: ContainerDataInput, resolution: ContainerScopeResolution): string {
  if (input.kind !== 'div') return tr(ctx, 'containerProps.scopeInherited')
  const own = resolution.ownSource
  if (!own) return tr(ctx, 'containerProps.scopeStatic')
  if (own.value === undefined) return tr(ctx, 'containerProps.dataSourceMissing', { key: own.key })
  if (!Array.isArray(own.value)) return tr(ctx, 'containerProps.dataSourceInvalid', { key: own.key })
  return tr(ctx, 'containerProps.dataSourceCount', { count: own.value.length })
}

function previewSelect(ctx: ShellCtx, input: ContainerDataInput, resolution: ContainerScopeResolution): El | string {
  const loop = resolution.loop
  if (!loop || loop.total <= 1) return ''
  // 「模板（不预览）」用显式标记保存：未设置时缺省展示第 1 条，不能与它混为一谈。
  const templateMode = ctx.state.containerPreviewIndex?.get(input.element.id) === CONTAINER_PREVIEW_TEMPLATE
  const selected = String(loop.index)
  const options = [
    h('option', { value: 'all', text: tr(ctx, 'containerProps.previewAllOnly'), selected: templateMode }),
    ...Array.from({ length: loop.total }, (_, i) => h('option', {
      value: String(i),
      text: tr(ctx, 'containerProps.previewIndex', { index: i + 1 }),
      selected: !templateMode && selected === String(i),
    })),
  ]
  return h('div', { class: 'pd-field' }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'containerProps.previewItem') })]),
    h('select', {
      class: 'pd-select',
      onChange: (ev: Event) => {
        const value = (ev.target as HTMLSelectElement).value
        setContainerPreviewIndex(ctx, input.element.id, value === 'all' ? CONTAINER_PREVIEW_TEMPLATE : Number(value))
        ctx.repaint()
      },
    }, options),
  ])
}

/** 数据组：作用域、数据源有效性、循环预览、字段与示例值。 */
export function containerDataGroup(ctx: ShellCtx, input: ContainerDataInput): El {
  const resolution = resolveScope(ctx, input)
  const entries = Object.entries(resolution.scope).slice(0, 12)
  return group(ctx, `container-data-${input.kind}`, tr(ctx, 'containerProps.dataGroup'), 'Document', [
    h('div', { class: 'pd-form' }, [
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'containerProps.dataScope') })]),
        h('span', { class: 'container-scope-path', title: scopePathLabel(ctx, input.path), text: scopePathLabel(ctx, input.path) }),
      ]),
      h('p', {
        class: `pd-hint${input.kind === 'div' && resolution.ownSource && resolution.ownSource.value !== undefined && !Array.isArray(resolution.ownSource.value) ? ' is-error' : ''}`,
        text: scopeHint(ctx, input, resolution),
      }),
      previewSelect(ctx, input, resolution),
      h('h3', { class: 'pd-divider', text: tr(ctx, 'containerProps.fieldsTitle') }),
      entries.length === 0
        ? h('p', { class: 'pd-empty', text: tr(ctx, 'containerProps.fieldsEmpty') })
        : h('div', { class: 'container-field-list' }, entries.map(([key, value]) => h('div', {
            class: 'container-field-row',
            dataset: { fieldKey: key },
          }, [
            h('span', { class: 'container-field-key', text: key }),
            h('span', { class: 'container-field-value', title: formatPreviewValue(value), text: formatPreviewValue(value) }),
          ]))),
    ]),
  ])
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
      ? h('p', { class: 'pd-empty', text: tr(ctx, 'containerProps.childrenEmpty') })
      : h('div', { class: 'container-child-list' }, list.map((child, index) => {
          const path = adapter.childPath(child)
          const visible = child.options.visible !== false
          const locked = child.options.locked === true
          const iconBtn = (action: string, glyph: string, title: string, disabled: boolean, onClick: () => void) => h('button', {
            type: 'button',
            class: 'pd-icon-btn',
            dataset: { action },
            title,
            'aria-label': title,
            disabled,
            text: glyph,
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
              h('span', { class: 'container-child-name', text: layerLabel(child, ctx) }),
              h('span', { class: 'container-child-type', text: elementTypeOf(child) }),
              locked ? h('span', { class: 'container-child-lock', text: '🔒' }) : '',
            ]),
            iconBtn('visible', visible ? '◉' : '○', tr(ctx, visible ? 'containerProps.childHide' : 'containerProps.childShow'), false,
              () => guarded(path, () => adapter.onToggleVisible(child, path))),
            iconBtn('up', '↑', tr(ctx, 'containerProps.childMoveUp'), index === 0,
              () => guarded(path, () => adapter.onMove(child, -1, index))),
            iconBtn('down', '↓', tr(ctx, 'containerProps.childMoveDown'), index === list.length - 1,
              () => guarded(path, () => adapter.onMove(child, 1, index))),
            iconBtn('remove', '×', tr(ctx, 'containerProps.childRemove'), false,
              () => guarded(path, () => adapter.onRemove(child, path))),
          ])
        })),
  ])
}

/** 表格单元格的预览数据根：数据/网格行取列表首条记录（含全路径上下文），其余行取整份设计数据。 */
function tableRowDataRoot(ctx: ShellCtx, table: RuntimeElement, selection: TableSelection): Record<string, unknown> {
  return resolveTableRowDataRoot(table, selection.r1, designDataRoot(ctx))
}

/** 表格单元格：数据组 + 子元素组（表格单元格不新增布局字段，排布由子 div 承担）。 */
export function tableCellContainerGroups(
  ctx: ShellCtx, table: RuntimeElement, selection: TableSelection,
): { data: El; children: El } | null {
  const rows = table.options.tableRows ?? []
  const row = rows[selection.r1]
  const cell = row?.cells?.[selection.c1]
  if (!row || !cell || cell.merged) return null
  const cellPath: ElementPath = {
    rootId: table.id,
    steps: [{ relation: 'cell', row: selection.r1, column: selection.c1 }],
  }
  const children = Array.isArray(cell.children) ? cell.children as unknown as RuntimeElement[] : []
  const data = containerDataGroup(ctx, {
    kind: 'tableCell',
    path: cellPath,
    element: table,
    selection,
    dataRoot: tableRowDataRoot(ctx, table, selection),
  })
  const childGroup =
    containerChildrenGroup(ctx, {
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
  return { data, children: childGroup }
}
