// 属性台：DOM 对齐 Vue 3 轨的 PropertyPanel.vue + property/*Group.vue
// （.property-panel / .prop-head / .pd-tabs.prop-tabs / .property-content /
//  .property-group>.group-header>.group-icon|.group-title|.expand-icon / .group-content /
//  .property-search>input.pd-input / .font-select>.font-select-input+.font-select-list /
//  .pd-form / .position-grid / .margin-grid / .pd-field>.pd-label / .pd-divider / .pd-empty）。
// 搜索门控（filteredGroups / matchedKeys / searching）见 shell/property-search.ts，口径同 canvas。
import { tr, trG } from './controls.js'
import { layerTypeLabel, scopePathLabel } from './panels.js'
import { isDirectChildElementPath, elementPathKey } from '@worm-print-platform/core'
import {
  PAPER_PRESETS, isContinuousPaperSize, resolveElementTextFit, imageFitOptions,
  resolveDesignImageSrc, barcodeBarWidthRecommendText, normalizeRotationAngle,
  acceptsElementBorder, applyElementBorderPreset, elementBorderEdgeVisible, effectiveElementBorderSpec,
  resolveElementBorderDisplay, setElementBorderEdgeVisible, setElementBorderField, BORDER_LINE_STYLES,
  ELEMENT_BORDER_APPLY_HINT_KEY,
  resolveFlowColumns, resolveFlowGapX, resolveFlowLayoutMode, resolveFlowMaxSpan, resolveFlowPadding, resolveFlowRowHeight, suggestFlowColumns,
  resolveCellGroupMode, matchKeywords,
  isCheckedValue, resolveCheckboxGeometry, resolveLabelCheckboxEdgeMm,
  getElementCapabilities,
  acceptsContentPadding,
} from '@worm-print-platform/core/designer'
import {
  computeMaxColumns,
  normalizeAutoWidthLabel,
  resolveTextAutoWidthFixedMm,
  resolveCheckboxAutoWidthFixedMm,
  CONTAINER_LEAF_TYPES,
} from '@worm-print-platform/core'
import type { BorderPreset, ElementBorderFieldKey, ElementBorderSide, ElementOptions, PrintOnMode, RuntimeElement, TableSelection } from '@worm-print-platform/core/designer'
import type { ElementPath } from '@worm-print-platform/core'
import { h } from '../core/h'
import type { El } from '../core/h'
import { iconSvg } from '../core/icons'
import { getPluginPropertyTab } from '../core/plugin'
import type { PluginPropertyTab } from '../core/plugin'
import { getElementPropertyGroup, getElementDblEditableField } from '../core/element-definitions'
import { mountElementUIResult } from './plugin-ui'
import { colorTrigger, divider, field, fieldHelp, plainSelect, radioGroup, resetButton, stepper } from './controls'
import { createDefaultOptions, propertyDefault, DEFAULT_DEMO_DATA } from '@worm-print-platform/core/designer'
import { isRotationExcludedType, isFreeAngleEditable, codeObliqueNote } from '@worm-print-platform/core/designer'
import { designBackgroundSection, safetyMarginSection, tilingSection } from './page-extras'
import { bindingGroup } from './binding'
import { renderFontSelect } from './font-select'
import {
  gateItem, isContentPaddingFoldExpanded, renderOverrideToggle, renderPropertySearch,
  setContentPaddingFold,
} from './property-search'
import { cropAnchorField } from './crop-anchor'
import { group } from './prop-group'
import { nestedTablePath, paginationGroup, tableCellGroup, tableDataSourceGroup, tableRowGroup, tableSettingsGroup } from './table-props'
import { containerChildrenGroup, isScopeDirectChild, lockedContainerChildrenPlaceholder, tableCellContainerGroups } from './container-props'
import { watermarkSection } from './watermark'
import {
  parseDynamicRules,
  renderFxBindingButton,
  renderVisualRulesEditor,
  stringifyDynamicRules,
} from './dynamic-editor'
import type { ShellCtx } from './controls'

/** 数字属性行：label + 步进框（undefined 透传给 stepper → 留空显示占位，与 Vue 3 轨的 v-model 未设置态一致） */
function numField(_ctx: ShellCtx, label: string, value: number | undefined, onCommit: (v: number) => void,
  opts: { min?: number; max?: number; step?: number; decimals?: number; placeholder?: string; disabled?: boolean; warnOnOverflow?: string } = {}, reset?: El) {
  return field(label, stepper({ value, ...opts, onCommit }), undefined, reset)
}

/** 自动宽度：归一化内容是否为空（空内容时自动宽度不生效） */
function autoWidthLabelEmpty(o: ElementOptions): boolean {
  return normalizeAutoWidthLabel(o.formatter ?? o.testData ?? '').length === 0
}

/** 自动模式 W 最小值（§4.5/§7.1）：max(4, ceil(fixed*2)/2) */
function autoWidthMin(o: ElementOptions, type: string): number {
  const label = normalizeAutoWidthLabel(o.formatter ?? o.testData ?? '')
  const fixed = type === 'checkboxLabel'
    ? resolveCheckboxAutoWidthFixedMm(o as never, label)
    : resolveTextAutoWidthFixedMm(o as never)
  return Math.max(4, Math.ceil(fixed * 2) / 2)
}

/** 自动模式 W 字段（读写 maxWidth，带帮助/恢复按钮；空内容禁用） */
function autoWidthWField(ctx: ShellCtx, o: ElementOptions, type: string, patch: (p: Record<string, unknown>) => void, FACTORY: Record<string, any>): El {
  const empty = autoWidthLabelEmpty(o)
  // 空标签的 checkboxLabel 仍按方框宽投影（只显示方框），W 可用；仅 text 空文本禁用。
  const disabled = empty && type === 'text'
  const wMin = autoWidthMin(o, type)
  const value = typeof o.maxWidth === 'number' && o.maxWidth > 0 ? o.maxWidth : o.width
  const reset = resetButton({
    target: o as Record<string, any>, base: FACTORY, propKey: 'maxWidth',
    tipOverride: tr(ctx, 'propertyTips.ps-width-auto'),
    write: () => patch({ maxWidth: undefined }),
  })
  return fieldHelp(
    `W${tr(ctx, 'propertyPanel.k329')}`,
    stepper({
      value: disabled ? o.width : value,
      min: disabled ? undefined : wMin,
      step: 0.5,
      disabled,
      onCommit: (v: number) => patch({ maxWidth: v }),
    }),
    disabled
      ? tr(ctx, 'propertyTips.ps-width-auto') + '（内容为空，自动宽度不生效）'
      : tr(ctx, 'propertyTips.ps-width-auto'),
    reset,
  )
}

/** 自动宽度开关行（§7.1/§7.4） */
function autoWidthSwitch(ctx: ShellCtx, o: ElementOptions, type: string, patch: (p: Record<string, unknown>) => void, reset?: El): El {
  return gateItem(ctx, 'cb-auto-width', switchField(
    ctx,
    tr(ctx, 'propertyPanel.k361'),
    o.autoWidth === true,
    (v: boolean) => {
      if (v) {
        const wMin = autoWidthMin(o, type)
        const cap = typeof o.maxWidth === 'number' && o.maxWidth > 0 ? o.maxWidth : (o.width ?? 0)
        patch({ autoWidth: true, maxWidth: Math.max(cap, wMin) })
      } else {
        patch({ autoWidth: false })
      }
    },
    reset,
    tr(ctx, type === 'checkboxLabel' ? 'propertyTips.cb-auto-width' : 'propertyTips.tx-auto-width'),
  ))
}

/** 下拉属性行 */
/** 下拉属性行（导出仅供单测断言未设置态，包公开入口不导出） */
export function selectField(_ctx: ShellCtx, label: string, value: string, options: { value: string; label: string }[], onCommit: (v: string) => void, tip?: string, reset?: El) {
  // Vue 3 轨的字体粗细用 v-model：值匹配不到选项时 selectedIndex 变 -1，下拉框显示空白。
  // 这里必须建真节点才能复现该语义（h() 只是描述，选中态要按赋值顺序生效）。
  const select = document.createElement('select')
  select.className = 'pd-select'
  select.addEventListener('change', () => onCommit(select.value))
  for (const o of options) {
    const opt = document.createElement('option')
    opt.value = o.value
    opt.textContent = o.label
    select.appendChild(opt)
  }
  select.value = value
  // 与 Vue 的 v-model 同动作：匹配不到选项时显式置 -1，不依赖各引擎对 `value=` 赋空的处理
  if (!options.some(o => o.value === value)) select.selectedIndex = -1
  return tip ? fieldHelp(label, select, tip, reset) : field(label, select, undefined, reset)
}

function switchField(_ctx: ShellCtx, label: string, checked: boolean, onCommit: (v: boolean) => void, reset?: El, tip?: string, disabled = false, dataset?: Record<string, string>) {
  // 派生样式把 .pd-switch 定义在 input 本体上（appearance:none + ::after 滑块），
  // 用 label 包一层会让开关样式失效，故与 Vue 3 轨一致直接给 input 挂类
  const control = h('input', {
    type: 'checkbox', class: 'pd-switch', checked,
    dataset,
    'aria-disabled': disabled ? 'true' : 'false',
    title: disabled ? tr(_ctx, 'canvas.scopeLockedChild') : '',
    onChange: (ev: Event) => {
      if (disabled) {
        ;(ev.target as HTMLInputElement).checked = checked
        return
      }
      onCommit((ev.target as HTMLInputElement).checked)
    },
  })
  return tip ? fieldHelp(label, control, tip, reset) : field(label, control, undefined, reset)
}

/**
 * 锁定目标的属性台：除「锁定」开关外，输入原生禁用、按钮 aria-disabled 可聚焦并给出原因。
 * 在 El 描述树上改 props（渲染前），store 层仍会拒绝写入。
 */
function applyLockedControls(node: El, ctx: ShellCtx): void {
  const reason = tr(ctx, 'canvas.scopeLockedChild')
  const lockControl = (control: Element): void => {
    if (control.matches('[data-locked-toggle]')) return
    if (control instanceof HTMLButtonElement) {
      control.setAttribute('aria-disabled', 'true')
      control.title = reason
      control.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopImmediatePropagation() }, true)
    } else if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
      control.disabled = true
      control.title = reason
    }
  }
  // selectField 等控件直接返回原生 DOM 节点（不是 El 描述），必须单独遍历
  const walkDom = (root: Node): void => {
    if (!(root instanceof Element)) return
    lockControl(root)
    for (const control of root.querySelectorAll('input,select,textarea,button')) lockControl(control)
  }
  const isEl = (value: unknown): value is El =>
    !!value && typeof value === 'object' && 'tag' in value && 'props' in value && 'children' in value
  const walk = (current: El): void => {
    if (current.tag === 'input' || current.tag === 'select' || current.tag === 'textarea') {
      const dataset = current.props.dataset as Record<string, string> | undefined
      if (!(current.tag === 'input' && dataset?.lockedToggle !== undefined)) {
        current.props.disabled = true
        current.props.title = reason
      }
    } else if (current.tag === 'button') {
      current.props['aria-disabled'] = 'true'
      current.props.title = reason
      current.props.onClick = () => ctx.fire('scope-notice', { key: 'canvas.scopeLockedChild' })
    }
    for (const child of current.children) {
      if (Array.isArray(child)) child.forEach(item => { if (isEl(item)) walk(item); else if (item instanceof Node) walkDom(item) })
      else if (isEl(child)) walk(child)
      else if (child instanceof Node) walkDom(child)
    }
  }
  walk(node)
}

/** 元素边框入口：档位、边位与文案与 Vue 3 轨的 BorderBgGroup.vue 逐项一致 */
const ELEMENT_BORDER_PRESETS: { value: BorderPreset; labelKey: string }[] = [
  { value: 'all', labelKey: 'propertyPanel.k177' }, { value: 'outer', labelKey: 'propertyPanel.k178' },
  { value: 'inner', labelKey: 'propertyPanel.k179' }, { value: 'none', labelKey: 'propertyPanel.k180' },
]

const ELEMENT_BORDER_EDGES: { value: ElementBorderSide; labelKey: string }[] = [
  { value: 'top', labelKey: 'propertyPanel.k181' }, { value: 'right', labelKey: 'propertyPanel.k182' },
  { value: 'bottom', labelKey: 'propertyPanel.k183' }, { value: 'left', labelKey: 'propertyPanel.k184' },
]

/** div / cell 共用的数据组与子元素组（div 的数据源绑定已在「内容」组里）。 */
function subtreeElementCount(el: RuntimeElement): number {
  const list = (el.options as unknown as Record<string, unknown>).children
  let count = 0
  if (Array.isArray(list)) for (const child of list) count += 1 + subtreeElementCount(child as RuntimeElement)
  return count
}

function containerGroups(ctx: ShellCtx, el: RuntimeElement, kind: 'div' | 'cell'): El {
  const s = ctx.store
  const scope = ctx.scopePath ?? null
  const nested = s.nestedSelection && (!scope || isDirectChildElementPath(scope, s.nestedSelection))
    ? s.nestedSelection
    : null
  const path = nested && s.resolvePath(nested)?.element === el ? nested : { rootId: el.id, steps: [] }
  const children = Array.isArray(el.options.children) ? el.options.children as RuntimeElement[] : []
  const guard = (childPath: ElementPath, run: () => void) => {
    if (scope && !isDirectChildElementPath(scope, childPath)) return
    run()
  }
  // 单叶子「编辑内容」捷径：区块恰好 1 个叶子且未锁定时才出现
  const singleLeafTarget = (() => {
    if (kind !== 'cell' || el.options.locked === true) return null
    if (children.length !== 1) return null
    const only = children[0]!
    const onlyType = String(only.printElementType?.type ?? '')
    if (!(CONTAINER_LEAF_TYPES as readonly string[]).includes(onlyType)) return null
    // 无表达式字段的叶子不提供「编辑内容」捷径（hline/vline/rect/oval）
    if (!getElementDblEditableField(onlyType)) return null
    return { rootId: path.rootId, steps: [...path.steps, { relation: 'children' as const, id: only.id }] }
  })()
  return scope
    ? h('div', { class: 'scope-container-actions' }, [
        singleLeafTarget
          ? h('button', {
              type: 'button',
              class: 'pd-button small',
              dataset: { scopeEditContent: elementPathKey(path) },
              onClick: () => ctx.fire('scope-edit-content', path),
            }, [tr(ctx, 'canvas.scopeEditContent')])
          : '',
        lockedContainerChildrenPlaceholder(ctx, { element: el, path }),
      ])
    : containerChildrenGroup(ctx, {
        children,
        childPath: child => ({ rootId: path.rootId, steps: [...path.steps, { relation: 'children', id: child.id }] }),
        onSelect: (_child, childPath) => guard(childPath, () => s.setNestedSelection(childPath)),
        onMove: (child, direction) => {
          const childPath: ElementPath = { rootId: path.rootId, steps: [...path.steps, { relation: 'children', id: child.id }] }
          guard(childPath, () => s.moveElementAtPath(childPath, direction))
        },
        onRemove: (_child, childPath) => guard(childPath, () => s.moveElementToParent(childPath)),
        onToggleVisible: (child, childPath) => guard(childPath, () => s.updateElementAtPath(
          childPath, { visible: child.options.visible === false ? undefined : false })),
      })
}

/** 作用域未选中直接子节点时的属性台：只渲染当前层布局设置；无布局设置或选区失效时显示空态，不渲染可写子元素控件。 */
export function renderScopePane(ctx: ShellCtx): El {
  const scope = ctx.scopePath
  if (!scope) return h('div', { class: 'property-content' })
  const layout = scopeLayoutEditor(ctx, scope)
  return h('div', { class: 'property-content', dataset: { scopePane: '' } }, [
    layout || h('p', { class: 'pd-empty', text: tr(ctx, 'propertyPanel.k327') }),
  ])
}

function scopeLayoutEditor(ctx: ShellCtx, scope: ElementPath): El | string {
  const el = ctx.store.resolvePath(scope)?.element
  if (!el) return ''
  const type = el.printElementType.type
  if (type !== 'div' && type !== 'cell') return ''
  const o = el.options as unknown as Record<string, unknown>
  const patch = (p: Record<string, unknown>) => ctx.store.updateElementAtPath(scope, p as never)
  const row = (name: string, label: string, control: unknown): El => h('div', {
    class: 'pd-field',
    dataset: { scopeLayoutControl: name },
  }, [
    h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: label })]),
    control,
  ])
  const direction = o.direction === 'column' ? 'column' : 'row'
  const directionRow = row('direction', tr(ctx, 'containerProps.direction'), plainSelect(direction, [
    { value: 'row', label: tr(ctx, 'containerProps.dirRow') },
    { value: 'column', label: tr(ctx, 'containerProps.dirColumn') },
  ], v => patch({ direction: v === 'column' ? 'column' : 'row' }), { className: 'pd-select' }))
  const gapX = row('gap-x', tr(ctx, 'containerProps.gapX'), stepper({
    value: typeof o.gapX === 'number' ? o.gapX : 1,
    min: 0, max: 50, step: 0.5,
    onCommit: v => patch({ gapX: Math.max(0, v) }),
  }))
  const gapY = row('gap-y', tr(ctx, 'containerProps.gapY'), stepper({
    value: typeof o.gapY === 'number' ? o.gapY : 0,
    min: 0, max: 50, step: 0.5,
    onCommit: v => patch({ gapY: Math.max(0, v) }),
  }))
  const padding = row('padding', tr(ctx, 'containerProps.padding'), stepper({
    value: typeof o.padding === 'number' ? o.padding : 0,
    min: 0, max: 50, step: 0.5,
    onCommit: v => patch({ padding: Math.max(0, v) }),
  }))
  const alignY = row('align-y', tr(ctx, 'containerProps.alignY'), radioGroup('scope-align-y', [
    { value: 'top', label: tr(ctx, 'containerProps.alignTop') },
    { value: 'middle', label: tr(ctx, 'containerProps.alignMiddle') },
    { value: 'bottom', label: tr(ctx, 'containerProps.alignBottom') },
  ], o.verticalAlign === 'middle' ? 'middle' : o.verticalAlign === 'bottom' ? 'bottom' : 'top',
  v => patch({ verticalAlign: v === 'top' ? undefined : v })))
  const alignX = row('align-x', tr(ctx, 'containerProps.alignX'), radioGroup('scope-align-x', [
    { value: 'left', label: tr(ctx, 'containerProps.alignLeft') },
    { value: 'center', label: tr(ctx, 'containerProps.alignCenter') },
    { value: 'right', label: tr(ctx, 'containerProps.alignRight') },
  ], o.textAlign === 'center' || o.textAlign === 'right' ? o.textAlign : 'left',
  v => patch({ textAlign: v === 'left' ? undefined : v })))

  if (type === 'div') {
    const columns = typeof o.columns === 'number' && Number.isFinite(o.columns) ? Math.max(0, Math.floor(o.columns)) : 0
    const rows: El[] = [
      directionRow,
      ...(direction === 'row' ? [
        row('columns', tr(ctx, 'containerProps.columns'), stepper({
          value: columns,
          min: 0, max: 12, step: 1,
          onCommit: v => patch({ columns: Math.max(0, Math.floor(v)) }),
        })),
      ] : []),
      gapX,
      gapY,
      alignY,
      alignX,
      ...(direction === 'row' && columns === 0 ? [
        row('wrap', tr(ctx, 'containerProps.wrap'), h('input', {
          class: 'pd-switch', type: 'checkbox', checked: o.wrap !== false,
          onChange: (ev: Event) => patch({ wrap: (ev.target as HTMLInputElement).checked }),
        })),
      ] : []),
      padding,
    ]
    return group(ctx, 'div-layout', tr(ctx, 'containerProps.divGroup'), 'Layers', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, rows),
    ])
  }

  const childLayout = o.childLayout === 'flow' ? 'flow' : 'absolute'
  const rows: El[] = [
    row('child-layout', tr(ctx, 'containerProps.childLayout'), plainSelect(childLayout, [
      { value: 'absolute', label: tr(ctx, 'containerProps.layoutAbsolute') },
      { value: 'flow', label: tr(ctx, 'containerProps.layoutFlow') },
    ], v => patch({ childLayout: v === 'flow' ? 'flow' : 'absolute' }), { className: 'pd-select' })),
    ...(childLayout === 'flow' ? [directionRow, gapX, gapY, alignY, alignX] : []),
    padding,
  ]
  return group(ctx, 'cell-layout', tr(ctx, 'containerProps.cellGroup'), 'Square', [
    h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, rows),
  ])
}

/** 嵌套表格单元格子元素组：与顶层共享适配器，但落点一律使用嵌套 ElementPath */
function nestedTableCellChildrenGroup(ctx: ShellCtx, el: RuntimeElement, selection: TableSelection): El | null {
  const tablePath = nestedTablePath(ctx.store, el)
  if (!tablePath) return null
  const row = el.options.tableRows?.[selection.r1]
  const cell = row?.cells?.[selection.c1]
  if (!row || !cell || cell.merged) return null
  const cellPath: ElementPath = {
    rootId: tablePath.rootId,
    steps: [...tablePath.steps, { relation: 'cell', row: selection.r1, column: selection.c1 }],
  }
  const children = (Array.isArray(cell.children) ? cell.children : []) as RuntimeElement[]
  return containerChildrenGroup(ctx, {
    children,
    childPath: child => ({ rootId: cellPath.rootId, steps: [...cellPath.steps, { relation: 'children', id: child.id }] }),
    onSelect: (_child, path) => { if (isScopeDirectChild(ctx, path)) ctx.store.setNestedSelection(path) },
    onMove: (_child, direction, index) => {
      const list = ctx.store.containerChildrenAt(cellPath)
      const target = list?.[index]
      if (!target) return
      const targetPath: ElementPath = {
        rootId: cellPath.rootId,
        steps: [...cellPath.steps, { relation: 'children', id: target.id }],
      }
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

function elementPane(ctx: ShellCtx, el: RuntimeElement) {
  const s = ctx.store
  const o = el.options
  const type = el.printElementType.type
  const scopePath = ctx.scopePath ?? null
  const directPath = scopePath && s.nestedSelection && isDirectChildElementPath(scopePath, s.nestedSelection)
    ? s.nestedSelection
    : null
  const patch = (p: Record<string, unknown>) => {
    if (scopePath) {
      if (!directPath) return
      s.updateElementAtPath(directPath, p as never)
      return
    }
    // 嵌套选中（区块/表格单元格子元素）按路径原位写回，否则顶层 updateElement 找不到目标
    const path = s.resolveSelection() ? s.nestedSelection : null
    if (path) s.updateElementAtPath(path, p as never)
    else s.updateElement(el.id, p as never)
  }
  // 统一注册表派生：插件可通过 propertyGroup 复用内置属性分组，也可覆盖内置分组
  const propertyGroup = getElementPropertyGroup(type)
  const isText = propertyGroup === 'text'
  const autoMode = o.autoWidth === true && (type === 'checkboxLabel' || type === 'text')
  const isCode = propertyGroup === 'code'
  const isTable = propertyGroup === 'table'
  /** 单元格选中态：单元格位置与宽高由行高/列宽控制，「位置与尺寸」分组让位（Vue 3 轨 isTableCellSelected） */
  const cellSelected = isTable && s.tableSelection?.elementId === el.id
  /** 多选单元格：只做批量设置，不回显单格配置——「内容」绑定组按 r1,c1 单格读写，整组让位给单元格台 */
  const multiCellSelected = cellSelected
    && resolveCellGroupMode(el.options.tableRows ?? [], s.tableSelection!).mode === 'multi'
  const scopeLayout = scopePath ? s.scopeLayoutInfo(scopePath) : null
  /** 作用域内当前选中的直接子节点：位置尺寸一律回显 resolveNestedDisplayBox 的有效几何 */
  const scopeChild = !!(scopePath && directPath && s.resolvePath(directPath)?.element === el)
  const scopeChildLocked = !!(scopeChild && directPath && s.scopeActionRejection(directPath))
  const displayBox = scopeChild && directPath ? s.resolveNestedDisplayBox(directPath) : null
  const flowChild = !!(scopeChild && scopeLayout?.mode === 'flow')
  const flowCanWidth = flowChild && scopeLayout?.canResizeWidth === true
  const flowCanHeight = flowChild && scopeLayout?.canResizeHeight === true
  /** 模型里该轴是否为作者显式值（0/未设置为自动或继承） */
  const authoredNum = (key: 'left' | 'top' | 'width' | 'height'): number => {
    const v = (o as unknown as Record<string, unknown>)[key]
    return typeof v === 'number' && Number.isFinite(v) ? v : 0
  }
  /** 该轴当前显示的是自动/继承值：流式 X/Y 恒自动；宽高在模型为 0 时自动 */
  const autoAxis = (key: 'left' | 'top' | 'width' | 'height'): boolean => {
    if (!scopeChild) return false
    if (flowChild && (key === 'left' || key === 'top')) return true
    return (key === 'width' || key === 'height') && authoredNum(key) <= 0
  }
  /** 作用域内取有效几何，作用域外取模型值 */
  const boxValue = (key: 'left' | 'top' | 'width' | 'height'): number | undefined =>
    scopeChild ? displayBox?.[key] : (o as unknown as Record<string, unknown>)[key] as number | undefined
  /** 显式宽高可一键恢复自动（写 0，走 patch 记历史，可撤销） */
  const autoReset = (key: 'width' | 'height'): El | undefined =>
    scopeChild && authoredNum(key) > 0
      ? resetButton({
          target: o as Record<string, any>, base: {}, propKey: key,
          tipOverride: tr(ctx, 'propertyPanel.scopeAutoRestore'),
          write: () => patch({ [key]: 0 }),
        })
      : undefined
  const autoAxes = (['left', 'top', 'width', 'height'] as const)
    .filter(autoAxis)
    .map(key => ({ left: 'X', top: 'Y', width: 'W', height: 'H' })[key])

  const rows: unknown[] = []
  if (nestedTablePath(s, el)) {
    rows.push(h('p', {
      class: 'pd-hint nested-table-active-preview',
      title: tr(ctx, 'nested-table.active-preview'),
      'aria-label': tr(ctx, 'nested-table.active-preview'),
      text: tr(ctx, 'propertyTips.nested-table-active-preview'),
    }))
  }
  /** 统一容器组的子元素区：按「数据 → 排布 → 盒模型/边框 → 子元素」顺序延后到边框组之后 */
  let pendingContainerChildren: El | null = null
  // 内容绑定组置顶：作者最常改的一栏，先于位置/外观（与 Vue 3 轨 PropertyPanel 同序）
  if (!multiCellSelected) rows.push(bindingGroup(ctx, el))
  /** 落点派生自该元素类型的出厂值：未预置的键 ⇒ undefined ⇒ 写回即删键；预置了字面值的键
   *  （text 的 fontSize、longText 的 lineHeight、image 的 fit）⇒ 写回字面值。一条规则覆盖两种
   *  相反的正确行为。reset 一律挂在外层 field/fieldHelp 上，不挂进 radioGroup 等控件构造参数。 */
  const FACTORY = createDefaultOptions(type) as Record<string, any>
  const reset = (key: string, rk: string): El => {
    const d = propertyDefault(rk)
    return resetButton({
      target: o as Record<string, any>, base: FACTORY, propKey: key,
      tipValue: d?.value, tipUnit: d?.unit,
      write: () => patch({ [key]: FACTORY[key] } as never),
    })
  }
  if (!cellSelected) {
    // 内容内边距：作用于边框内的内容盒（文字换行/自动缩小与复选框方框都按扣减后的区域结算）。
    // 与「外边距」同一分组、同一网格样式；复选框仅复合模式（有标签）可调。
    const showsContentPadding = acceptsContentPadding(type)
      && (type !== 'checkboxLabel' || String(o.formatter ?? o.testData ?? '').trim() !== '')
    rows.push(group(ctx, 'position-size', tr(ctx, 'propertyPanel.k185'), 'Location', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        h('div', { class: 'position-grid' }, [
          gateItem(ctx, 'ps-left', numField(
            ctx,
            `X${tr(ctx, 'propertyPanel.k329')}`,
            boxValue('left'),
            v => patch({ left: v }),
            {
              // 作用域内的有效几何是计算值：至少保留一位小数，不得被默认 1mm 步进取整成整数
              min: 0, disabled: flowChild,
              ...(scopeChild ? { step: 0.1, decimals: 1 } : {}),
              warnOnOverflow: tr(ctx, 'propertyPanel.k368'),
            },
          )),
          gateItem(ctx, 'ps-top', numField(
            ctx,
            `Y${tr(ctx, 'propertyPanel.k329')}`,
            boxValue('top'),
            v => patch({ top: v }),
            {
              min: 0, disabled: flowChild,
              ...(scopeChild ? { step: 0.1, decimals: 1 } : {}),
              warnOnOverflow: tr(ctx, 'propertyPanel.k368'),
            },
          )),
          gateItem(ctx, 'ps-width',
            (type === 'text' || type === 'checkboxLabel') && o.autoWidth === true
              ? autoWidthWField(ctx, o, type, patch, FACTORY)
              : numField(
                ctx,
                `W${tr(ctx, 'propertyPanel.k329')}`,
                boxValue('width'),
                v => patch({ width: v }),
                {
                  min: type === 'div' ? 0 : 4,
                  disabled: flowChild && !flowCanWidth,
                  ...(scopeChild ? { step: 0.5, decimals: 1 } : {}),
                  warnOnOverflow: tr(ctx, 'propertyPanel.k368'),
                },
                autoReset('width'),
              )),
          gateItem(ctx, 'ps-height', numField(
            ctx,
            `H${tr(ctx, 'propertyPanel.k329')}`,
            boxValue('height'),
            v => patch({ height: v }),
            {
              min: type === 'div' ? 0 : 4,
              disabled: flowChild && !flowCanHeight,
              ...(scopeChild ? { step: 0.5, decimals: 1 } : {}),
              warnOnOverflow: tr(ctx, 'propertyPanel.k368'),
            },
            autoReset('height'),
          )),
        ]),
        flowChild
          ? h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.scopeFlowHint') })
          : scopeChild
            ? (autoAxes.length
                ? h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.scopeAutoHint', { axes: autoAxes.join('/') }) })
                : '')
            : type === 'div'
              ? h('p', { class: 'pd-hint', text: tr(ctx, 'containerProps.autoSizeHint') })
              : '',
        h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.k186') }),
        h('div', { class: 'margin-grid' }, [
          gateItem(ctx, 'ps-margin-top', numField(ctx, tr(ctx, 'propertyPanel.k187'), o.marginTop, v => patch({ marginTop: v }), {}, reset('marginTop', 'ps-margin-top'))),
          gateItem(ctx, 'ps-margin-right', numField(ctx, tr(ctx, 'propertyPanel.k188'), o.marginRight, v => patch({ marginRight: v }), {}, reset('marginRight', 'ps-margin-right'))),
          gateItem(ctx, 'ps-margin-bottom', numField(ctx, tr(ctx, 'propertyPanel.k189'), o.marginBottom, v => patch({ marginBottom: v }), {}, reset('marginBottom', 'ps-margin-bottom'))),
          gateItem(ctx, 'ps-margin-left', numField(ctx, tr(ctx, 'propertyPanel.k190'), o.marginLeft, v => patch({ marginLeft: v }), {}, reset('marginLeft', 'ps-margin-left'))),
        ]),
        ...(showsContentPadding ? (() => {
          const paddingTitle = tr(ctx, 'propertyPanel.contentPaddingDivider')
          const paddingExpanded = isContentPaddingFoldExpanded(ctx)
          const paddingTip = tr(ctx, paddingExpanded ? 'propertyGroup.foldCollapseTip' : 'propertyGroup.foldExpandTip', { v0: paddingTitle })
          return [
            h('div', {
              class: `inline-fold${paddingExpanded ? ' is-expanded' : ''}`,
              dataset: { foldKey: 'content-padding' },
            }, [
              h('div', { class: 'fold-head' }, [
                h('h3', { class: 'pd-divider', text: paddingTitle }),
                h('button', {
                  type: 'button',
                  class: 'collapse-toggle',
                  'aria-expanded': paddingExpanded ? 'true' : 'false',
                  'aria-label': paddingTip,
                  dataset: { tip: paddingTip, test: 'fold-toggle-content-padding' },
                  html: iconSvg('ChevronDown', 12, 'chev'),
                  onClick: () => {
                    setContentPaddingFold(ctx, !paddingExpanded)
                    ctx.repaint()
                  },
                }),
              ]),
              h('div', {
                class: 'fold-body',
                style: paddingExpanded ? '' : { display: 'none' },
              }, [
                h('div', { class: 'margin-grid' }, [
                  gateItem(ctx, 'cp-top', numField(ctx, tr(ctx, 'propertyPanel.k356'), o.contentPaddingTop || undefined, v => patch({ contentPaddingTop: v === 0 ? undefined : v }), { min: 0, max: 100, step: 0.5 }, reset('contentPaddingTop', 'cp-top'))),
                  gateItem(ctx, 'cp-right', numField(ctx, tr(ctx, 'propertyPanel.k357'), o.contentPaddingRight || undefined, v => patch({ contentPaddingRight: v === 0 ? undefined : v }), { min: 0, max: 100, step: 0.5 }, reset('contentPaddingRight', 'cp-right'))),
                  gateItem(ctx, 'cp-bottom', numField(ctx, tr(ctx, 'propertyPanel.k358'), o.contentPaddingBottom || undefined, v => patch({ contentPaddingBottom: v === 0 ? undefined : v }), { min: 0, max: 100, step: 0.5 }, reset('contentPaddingBottom', 'cp-bottom'))),
                  gateItem(ctx, 'cp-left', numField(ctx, tr(ctx, 'propertyPanel.k359'), o.contentPaddingLeft || undefined, v => patch({ contentPaddingLeft: v === 0 ? undefined : v }), { min: 0, max: 100, step: 0.5 }, reset('contentPaddingLeft', 'cp-left'))),
                ]),
                h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.k360') }),
              ]),
            ]),
          ]
        })() : []),
      ]),
    ]))
  }

  // Vue 3 轨的 AppearanceGroup 恒渲染：非文本元素出空态提示，表格元素只留空 form（分组标题仍在）
  /** 元素级旋转行（判据一律取 core 单点，画布所见必须等于出纸）：
   *  排除类型（表格/流式列表）都不出行；码类无 ≥385dpi 承诺时自由角度置灰、
   *  只留 90° 步进（契约五，出纸端同门槛会把斜角吸附成直角）；
   *  数值输入复用 stepper（± 按钮由 .pd-rotate-stepper 派生样式藏掉），两侧为 90° 步进按钮；
   *  显式 0 是有效自定义值（C 档自动显示），未设才写 undefined 删键；画布与出纸同口径 */
  const rotateCurrent = typeof o.rotate === 'number' && Number.isFinite(o.rotate)
    ? normalizeRotationAngle(o.rotate)
    : undefined
  const rotateCommit = (v: number | undefined): void =>
    patch({ rotate: v === undefined ? undefined : normalizeRotationAngle(v) })
  const angleEditable = isFreeAngleEditable(type, o)
  const rotateBlocked = isRotationExcludedType(type)
  const rotateRow = rotateBlocked ? '' : gateItem(ctx, 'ap-rotate', fieldHelp(tr(ctx, 'propertyPanel.k191'),
    h('div', { class: 'pd-rotate-row' }, [
      h('button', {
        type: 'button', class: 'pd-rotate-btn',
        title: tr(ctx, 'propertyPanel.k192'), 'aria-label': tr(ctx, 'propertyPanel.k193'), text: '↺',
        onClick: () => rotateCommit((rotateCurrent ?? 0) - 90),
      }),
      h('div', { class: 'pd-rotate-stepper' }, [stepper({
        value: rotateCurrent, min: 0, max: 359, placeholder: '0', disabled: !angleEditable,
        onCommit: v => rotateCommit(v),
      })]),
      h('button', {
        type: 'button', class: 'pd-rotate-btn',
        title: tr(ctx, 'propertyPanel.k194'), 'aria-label': tr(ctx, 'propertyPanel.k195'), text: '↻',
        onClick: () => rotateCommit((rotateCurrent ?? 0) + 90),
      }),
    ]),
    tr(ctx, 'propertyTips.ap-rotate'), reset('rotate', 'ap-rotate')))
  /** 置灰原因常驻说明（与 Vue 3 轨的 .pd-rotate-note 同文案，出自 core 单点常量） */
  const rotateNote = rotateBlocked || angleEditable
    ? ''
    : h('p', { class: 'pd-hint pd-rotate-note', text: codeObliqueNote(ctx.t ?? trG) })

  rows.push(group(ctx, 'appearance', tr(ctx, 'propertyPanel.k196'), 'Brush', [
    h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, isText ? [
      autoWidthSwitch(ctx, o, type, patch, reset('autoWidth', 'cb-auto-width')),
      gateItem(ctx, 'ap-font-family', field(tr(ctx, 'propertyPanel.k197'), renderFontSelect({
        id: 'prop-font',
        state: ctx.state,
        fonts: ctx.host.fonts,
        value: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
        placeholder: tr(ctx, 'propertyPanel.k198'),
        onChange: v => patch({ fontFamily: v }),
      }), undefined, reset('fontFamily', 'ap-font-family'))),
      h('div', { class: 'margin-grid' }, [
        gateItem(ctx, 'ap-font-size', field(tr(ctx, 'propertyPanel.k199'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          stepper({ value: o.fontSize, min: 8, max: 72, onCommit: v => patch({ fontSize: v }) }),
          renderFxBindingButton(ctx, {
            propKey: 'fontSize',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('fontSize', 'ap-font-size'))),
        gateItem(ctx, 'ap-font-weight', field(tr(ctx, 'propertyPanel.k200'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          h('select', {
            class: 'pd-input',
            onChange: (ev: Event) => patch({ fontWeight: (ev.target as HTMLSelectElement).value }),
          }, [
            { value: 'normal', label: tr(ctx, 'propertyPanel.k201') }, { value: 'bold', label: tr(ctx, 'propertyPanel.k202') },
            { value: 'bolder', label: tr(ctx, 'propertyPanel.k203') }, { value: 'lighter', label: tr(ctx, 'propertyPanel.k204') },
          ].map(opt => h('option', { value: opt.value, selected: String(o.fontWeight ?? 'normal') === opt.value, text: opt.label }))),
          renderFxBindingButton(ctx, {
            propKey: 'fontWeight',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('fontWeight', 'ap-font-weight'))),
      ]),
      h('div', { class: 'margin-grid' }, [
        gateItem(ctx, 'ap-font-style', selectField(ctx, tr(ctx, 'propertyPanel.fontStyle'), String(o.fontStyle ?? 'normal'), [
          { value: 'normal', label: tr(ctx, 'propertyPanel.fontStyleNormal') }, { value: 'italic', label: tr(ctx, 'propertyPanel.fontStyleItalic') },
        ], v => patch({ fontStyle: v === 'italic' ? 'italic' : undefined }), undefined, reset('fontStyle', 'ap-font-style'))),
        !autoMode ? gateItem(ctx, 'ap-text-fit', selectField(ctx, tr(ctx, 'propertyPanel.k220'), resolveElementTextFit(type, o), [
          { value: 'clip', label: tr(ctx, 'propertyPanel.k221') }, { value: 'shrink', label: tr(ctx, 'propertyPanel.k222') },
          // fixedHeight 类型（复选框等）高度钉死，autoHeight 会破坏几何夹取：不出该档（与 core resolveElementTextFit 同判据）
          ...(getElementCapabilities(type).fixedHeight === true ? [] : [{ value: 'autoHeight', label: tr(ctx, 'propertyPanel.k223') }]),
        ], v => patch({ textFit: v }), undefined, reset('textFit', 'ap-text-fit'))) : '',
      ].filter(Boolean)),
      !autoMode && o.textFit === 'shrink' ? gateItem(ctx, 'ap-shrink-min', field(tr(ctx, 'propertyPanel.k224'), stepper({
        value: o.shrinkMinFontSize, min: 1, max: 72, step: 0.5, placeholder: tr(ctx, 'propertyPanel.k225'),
        onCommit: v => patch({ shrinkMinFontSize: v || undefined }),
      }), undefined, reset('shrinkMinFontSize', 'ap-shrink-min'))) : '',
      type === 'longText' ? gateItem(ctx, 'ap-long-text-indent', fieldHelp(tr(ctx, 'propertyPanel.k226'), stepper({ value: o.longTextIndent, min: 0, max: 10, placeholder: tr(ctx, 'propertyPanel.k227'), onCommit: v => patch({ longTextIndent: v || undefined }) }), tr(ctx, 'propertyTips.ap-long-text-indent'), reset('longTextIndent', 'ap-long-text-indent'))) : '',
      h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.appearanceAlign') }),
      gateItem(ctx, 'ap-align', field(tr(ctx, 'propertyPanel.k205'), radioGroup('ta', [
        { value: 'left', label: tr(ctx, 'propertyPanel.k206') }, { value: 'center', label: tr(ctx, 'propertyPanel.k207') }, { value: 'right', label: tr(ctx, 'propertyPanel.k208') }, { value: 'justify', label: tr(ctx, 'propertyPanel.k209') },
      ], o.textAlign || 'left', v => patch({ textAlign: v })), undefined, reset('textAlign', 'ap-align'))),
      gateItem(ctx, 'ap-vertical-align', field(tr(ctx, 'propertyPanel.k210'), radioGroup('va', [
        { value: 'top', label: tr(ctx, 'propertyPanel.k211') }, { value: 'middle', label: tr(ctx, 'propertyPanel.k212') }, { value: 'bottom', label: tr(ctx, 'propertyPanel.k213') },
      ], o.verticalAlign || (type === 'checkboxLabel' ? 'middle' : 'top'), v => patch({ verticalAlign: v })), undefined, reset('verticalAlign', 'ap-vertical-align'))),
      h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.appearanceColorSpacing') }),
      h('div', { class: 'color-row' }, [
        gateItem(ctx, 'ap-color', field(tr(ctx, 'propertyPanel.k214'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          colorTrigger(o.color, v => patch({ color: v }), tr(ctx, 'propertyPanel.k215')),
          renderFxBindingButton(ctx, {
            propKey: 'color',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('color', 'ap-color'))),
        gateItem(ctx, 'ap-bg-color', field(tr(ctx, 'propertyPanel.k216'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          colorTrigger(o.backgroundColor, v => patch({ backgroundColor: v }), tr(ctx, 'propertyPanel.k217')),
          renderFxBindingButton(ctx, {
            propKey: 'backgroundColor',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('backgroundColor', 'ap-bg-color'))),
      ]),
      h('div', { class: 'margin-grid' }, [
        gateItem(ctx, 'ap-line-height', numField(ctx, tr(ctx, 'propertyPanel.k218'), o.lineHeight, v => patch({ lineHeight: v || undefined }), { min: 0, max: 100 }, reset('lineHeight', 'ap-line-height'))),
        gateItem(ctx, 'ap-letter-spacing', numField(ctx, tr(ctx, 'propertyPanel.k219'), o.letterSpacing, v => patch({ letterSpacing: v || undefined }), { min: 0, max: 20, step: 0.5 }, reset('letterSpacing', 'ap-letter-spacing'))),
      ]),
      h('div', { class: 'margin-grid' }, [
        gateItem(ctx, 'ap-opacity', field(tr(ctx, 'propertyPanel.opacity'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          stepper({ value: o.opacity, min: 0, max: 1, step: 0.1, onCommit: v => patch({ opacity: v }) }),
          renderFxBindingButton(ctx, {
            propKey: 'opacity',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('opacity', 'ap-opacity'))),
        gateItem(ctx, 'ap-border-radius', field(tr(ctx, 'propertyPanel.borderRadius'), h('div', { style: { display: 'flex', alignItems: 'center' } }, [
          stepper({ value: o.borderRadius, min: 0, max: 50, step: 0.5, onCommit: v => patch({ borderRadius: v || undefined }) }),
          renderFxBindingButton(ctx, {
            propKey: 'borderRadius',
            dynamic: o.dynamic,
            designData: ctx.host.designData?.[0],
            onUpdateDynamic: next => patch({ dynamic: next }),
          }),
        ]), undefined, reset('borderRadius', 'ap-border-radius'))),
      ]),
      h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.appearanceTextFlow') }),
      h('div', { class: 'margin-grid' }, [
        !autoMode ? gateItem(ctx, 'ap-word-wrap', switchField(ctx, tr(ctx, 'propertyPanel.k228'), o.wordWrap !== false, v => patch({ wordWrap: v }), reset('wordWrap', 'ap-word-wrap'))) : '',
        !autoMode ? gateItem(ctx, 'ap-keep-line-breaks', switchField(ctx, tr(ctx, 'propertyPanel.k229'), o.keepLineBreaks === true, v => patch({ keepLineBreaks: v }), reset('keepLineBreaks', 'ap-keep-line-breaks'))) : '',
      ].filter(Boolean)),
      h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.appearanceRotate') }),
      rotateRow,
      rotateNote,
      rotateBlocked ? '' : renderOverrideToggle(ctx, 'appearance', 'ap-rotate'),
    ] : [
      // 平铺条件项：不能在这里套数组，common 的 h() 不摊平嵌套子节点（会让 paint 递归抛 TypeError）
      type === 'image' ? gateItem(ctx, 'ap-img-fit', selectField(ctx, tr(ctx, 'propertyPanel.k230'), String(o.fit ?? 'contain'), imageFitOptions(ctx.t ?? trG),
        v => patch({ fit: v }), tr(ctx, 'propertyTips.ap-img-fit'), reset('fit', 'ap-img-fit'))) : '',
      // 只有剪裁档有「被裁掉的那条边」可挪，其余档不出这一行（与 Vue 3 轨 AppearanceGroup、两端单元格台同一门禁）
      type === 'image' && o.fit === 'cover' ? gateItem(ctx, 'ap-img-object-position', cropAnchorField(ctx, {
        fieldKey: 'ap-img-object-position', label: tr(ctx, 'propertyPanel.k231'), src: resolveDesignImageSrc(o.src as string),
        widthMm: Number(o.width) || 0, heightMm: Number(o.height) || 0, fit: o.fit as string | undefined,
        scale: o.fitScale as number | undefined,
        value: o.objectPosition === undefined ? undefined : String(o.objectPosition),
        onCommit: v => patch({ objectPosition: v }),
        onScaleCommit: v => patch({ fitScale: v }),
        resetAnchor: reset('objectPosition', 'ap-img-object-position'),
        resetScale: reset('fitScale', 'ap-img-fit-scale'),
      })) : '',
      rotateRow,
      rotateNote,
      rotateBlocked ? '' : renderOverrideToggle(ctx, 'appearance', 'ap-rotate'),
      // 旋转行已覆盖全部可旋转的非文本类型，空态只剩不支持旋转的 flowList（表格走上方空 form）
      type === 'flowList' ? h('p', { class: 'pd-empty', text: tr(ctx, 'propertyPanel.k232') }) : '',
    ].filter(Boolean)),
  ]))

  if (type === 'checkboxLabel') {
    const labelText = String(o.formatter ?? o.testData ?? '')
    const geometry = resolveCheckboxGeometry({
      variant: labelText.trim() === '' ? 'box' : 'label',
      width: o.width ?? 0,
      height: o.height ?? 0,
      boxEdgeMm: labelText.trim() === '' ? undefined : resolveLabelCheckboxEdgeMm(o),
      checkedPadding: typeof o.checkedPadding === 'number' ? o.checkedPadding : 0.6,
      checkedLineWidth: typeof o.checkedLineWidth === 'number' ? o.checkedLineWidth : 0.6,
    })
    rows.push(group(ctx, 'checkbox', tr(ctx, 'propertyPanel.k331'), 'SquareCheckBig', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        gateItem(ctx, 'cb-checked-style', selectField(ctx, tr(ctx, 'propertyPanel.k332'), String(o.checkedStyle ?? 'check'), [
          { value: 'check', label: tr(ctx, 'propertyPanel.k333') },
          { value: 'cross', label: tr(ctx, 'propertyPanel.k334') },
          { value: 'fill', label: tr(ctx, 'propertyPanel.k335') },
        ], v => patch({ checkedStyle: v as 'check' | 'cross' | 'fill' }), undefined, reset('checkedStyle', 'cb-checked-style'))),
        gateItem(ctx, 'cb-checked-color', field(tr(ctx, 'propertyPanel.k336'), colorTrigger(o.checkedColor, v => patch({ checkedColor: v }), '#333333'), undefined, reset('checkedColor', 'cb-checked-color'))),
        gateItem(ctx, 'cb-checked-line-width', numField(ctx, tr(ctx, 'propertyPanel.k337'), o.checkedLineWidth, v => patch({ checkedLineWidth: v }), { min: 0, max: 20, step: 0.1 }, reset('checkedLineWidth', 'cb-checked-line-width'))),
        gateItem(ctx, 'cb-checked-padding', numField(ctx, tr(ctx, 'propertyPanel.k338'), o.checkedPadding, v => patch({ checkedPadding: v }), { min: 0, max: 20, step: 0.1 }, reset('checkedPadding', 'cb-checked-padding'))),
        gateItem(ctx, 'cb-checkbox-radius', numField(ctx, tr(ctx, 'propertyPanel.k339'), o.checkboxRadius, v => patch({ checkboxRadius: v }), { min: 0, max: 20, step: 0.5 }, reset('checkboxRadius', 'cb-checkbox-radius'))),
        // 方框边框走 boxBorder* 专属字段；「边框与背景」组的 borderWidth 是元素边框（同文本），二者互不混用
        gateItem(ctx, 'cb-box-border-style', selectField(ctx, tr(ctx, 'propertyPanel.k282'), String(o.boxBorderStyle ?? 'solid'),
          BORDER_LINE_STYLES.map(s => ({ value: s.value, label: tr(ctx, s.labelKey) })),
          v => patch({ boxBorderStyle: v === 'solid' ? undefined : v }), undefined, reset('boxBorderStyle', 'cb-box-border-style'))),
        h('div', { class: 'border-row' }, [
          gateItem(ctx, 'cb-box-border-width', numField(ctx, tr(ctx, 'propertyPanel.k283'), o.boxBorderWidth,
            v => patch({ boxBorderWidth: v }), { min: 0, max: 20, step: 0.25 }, reset('boxBorderWidth', 'cb-box-border-width'))),
          gateItem(ctx, 'cb-box-border-color', field(tr(ctx, 'propertyPanel.k285'), colorTrigger(o.boxBorderColor, v => patch({ boxBorderColor: v }), '#333'), undefined, reset('boxBorderColor', 'cb-box-border-color'))),
        ]),
        gateItem(ctx, 'cb-box-bg-color', field(tr(ctx, 'propertyPanel.k353'), colorTrigger(o.boxBackgroundColor, v => patch({ boxBackgroundColor: v }), tr(ctx, 'propertyPanel.k288')), undefined, reset('boxBackgroundColor', 'cb-box-bg-color'))),
        h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.k354') }),
        // 布尔开关写字面值；表达式走下一行文本输入，二者都落同一个 checked 键
        gateItem(ctx, 'cb-checked', switchField(ctx, tr(ctx, 'propertyPanel.k340'), isCheckedValue(o.checked), v => patch({ checked: v }))),
        gateItem(ctx, 'cb-checked-expression', field(tr(ctx, 'propertyPanel.k341'), h('input', {
          class: 'pd-input',
          value: typeof o.checked === 'string' ? o.checked : '',
          placeholder: '{isVaccinated}',
          onChange: (ev: Event) => patch({ checked: (ev.target as HTMLInputElement).value || undefined }),
        }))),
        gateItem(ctx, 'cb-label-position', field(tr(ctx, 'propertyPanel.k342'), radioGroup('cb-label-pos', [
          { value: 'left', label: tr(ctx, 'propertyPanel.k343') },
          { value: 'right', label: tr(ctx, 'propertyPanel.k344') },
        ], o.labelPosition || 'left', v => patch({ labelPosition: v as 'left' | 'right' })), undefined, reset('labelPosition', 'cb-label-position'))),
        gateItem(ctx, 'cb-label-gap', numField(ctx, tr(ctx, 'propertyPanel.k345'), o.labelGap, v => patch({ labelGap: v }), { min: 0, max: 50, step: 0.5 }, reset('labelGap', 'cb-label-gap'))),
        gateItem(ctx, 'cb-box-size', selectField(ctx, tr(ctx, 'propertyPanel.k347'), String(o.checkboxSizeMode ?? 'height'), [
          { value: 'height', label: tr(ctx, 'propertyPanel.k348') },
          { value: 'fontSize', label: tr(ctx, 'propertyPanel.k349') },
        ], v => patch({ checkboxSizeMode: v === 'height' ? undefined : v as 'fontSize' }), undefined, reset('checkboxSizeMode', 'cb-box-size'))),
        // 上限跟容器高度：与 core 的边长夹取同口径，不在面板里写出会溢出纸面的值
        gateItem(ctx, 'cb-box-size-mm', numField(ctx, tr(ctx, 'propertyPanel.k350'), o.checkboxSize, v => patch({ checkboxSize: v }), { min: 0, max: Math.max(o.height ?? 0, 0.5), step: 0.5 }, reset('checkboxSize', 'cb-box-size-mm'))),
        h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.k351') }),
        geometry.ok ? '' : h('p', { class: 'pd-hint', text: tr(ctx, 'propertyPanel.k346') }),
      ].flat().filter(Boolean)),
    ]))
  }

  if (isCode) {
    const isBarcode = type === 'barcode'
    // 码制归一化大写（存量模板可能是小写 code128，不归一化下拉框匹配不到选项）
    const barcodeType = String(o.barcodeType || 'CODE128').toUpperCase()
    const dpi = o.printerDpi ? String(o.printerDpi) : ''
    /** 条宽推荐段：只在填了分辨率时出现，只给参考不回写值（与画布元素台共用 core 文案） */
    const barWidthRec = barcodeBarWidthRecommendText(o.printerDpi, o.barWidth, ctx.t ?? trG)
    rows.push(group(ctx, 'code', tr(ctx, 'propertyPanel.k233'), 'Postcard', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        isBarcode ? [
          gateItem(ctx, 'cd-type', selectField(ctx, tr(ctx, 'propertyPanel.k234'), barcodeType, [
            { value: 'CODE128', label: tr(ctx, 'propertyPanel.k235') }, { value: 'EAN13', label: tr(ctx, 'propertyPanel.k236') },
            { value: 'EAN8', label: 'EAN8' }, { value: 'UPC', label: 'UPC' },
            { value: 'CODE39', label: 'CODE39' }, { value: 'ITF14', label: 'ITF14' },
          ], v => patch({ barcodeType: v === 'CODE128' ? undefined : v }))),
          gateItem(ctx, 'cd-dpi', selectField(ctx, tr(ctx, 'propertyPanel.k237'), dpi, [
            { value: '', label: tr(ctx, 'propertyPanel.k238') }, { value: '203', label: tr(ctx, 'propertyPanel.k239') },
            { value: '300', label: tr(ctx, 'propertyPanel.k240') }, { value: '600', label: tr(ctx, 'propertyPanel.k241') },
          ], v => patch({ printerDpi: Number(v) > 0 ? Number(v) : undefined }), undefined, reset('printerDpi', 'cd-dpi'))),
          gateItem(ctx, 'cd-dpi', h('p', {
            class: 'pd-hint',
            text: tr(ctx, 'propertyPanel.k242'),
          })),
          gateItem(ctx, 'cd-bar-width', numField(ctx, tr(ctx, 'propertyPanel.k243'), o.barWidth ?? 2, v => patch({ barWidth: v }), { min: 2, max: 8, step: 0.5 }, reset('barWidth', 'cd-bar-width'))),
          gateItem(ctx, 'cd-bar-width', h('p', {
            class: 'pd-hint',
            text: (dpi
              ? tr(ctx, 'propertyPanel.k244')
              : tr(ctx, 'propertyPanel.k245')) + (barWidthRec ? `。${barWidthRec}` : ''),
          })),
          gateItem(ctx, 'cd-bar-quiet-zone', fieldHelp(tr(ctx, 'propertyPanel.k246'), stepper({
            value: o.barQuietZone, min: 0, max: 20, placeholder: tr(ctx, 'propertyPanel.k247'),
            onCommit: v => patch({ barQuietZone: v }),
          }), tr(ctx, 'propertyTips.cd-bar-quiet-zone'), reset('barQuietZone', 'cd-bar-quiet-zone'))),
          gateItem(ctx, 'cd-bar-height', fieldHelp(tr(ctx, 'propertyPanel.k248'), stepper({
            value: o.barHeight, min: 1, max: 100, placeholder: tr(ctx, 'propertyPanel.k249'),
            onCommit: v => patch({ barHeight: v ?? undefined }),
          }), tr(ctx, 'propertyTips.cd-bar-height'), reset('barHeight', 'cd-bar-height'))),
          gateItem(ctx, 'cd-show-text', switchField(ctx, tr(ctx, 'propertyPanel.k250'), o.hideTitle !== true, v => patch({ hideTitle: v ? undefined : true }), reset('hideTitle', 'cd-show-text'))),
          gateItem(ctx, 'cd-font-size', field(tr(ctx, 'propertyPanel.k251'), stepper({
            value: o.fontSize, min: 5, max: 24, placeholder: tr(ctx, 'propertyPanel.k252'),
            onCommit: v => patch({ fontSize: v || undefined }),
          }), undefined, reset('fontSize', 'cd-font-size'))),
        ] : [
          gateItem(ctx, 'cd-ec-level', selectField(ctx, tr(ctx, 'propertyPanel.k253'), String(o.qrCodeLevel ?? 'M'), [
            { value: 'L', label: tr(ctx, 'propertyPanel.k254') }, { value: 'M', label: tr(ctx, 'propertyPanel.k255') },
            { value: 'Q', label: 'Q' }, { value: 'H', label: tr(ctx, 'propertyPanel.k256') },
          ], v => patch({ qrCodeLevel: v }), undefined, reset('qrCodeLevel', 'cd-ec-level'))),
          gateItem(ctx, 'cd-quiet-zone', fieldHelp(tr(ctx, 'propertyPanel.k257'), stepper({
            value: o.qrQuietZone, min: 0, max: 8, placeholder: tr(ctx, 'propertyPanel.k258'),
            onCommit: v => patch({ qrQuietZone: v }),
          }), tr(ctx, 'propertyTips.cd-quiet-zone'), reset('qrQuietZone', 'cd-quiet-zone'))),
          gateItem(ctx, 'cd-fg-color', field(tr(ctx, 'propertyPanel.k362'), colorTrigger(o.qrForegroundColor, v => patch({ qrForegroundColor: v || undefined })), undefined, reset('qrForegroundColor', 'cd-fg-color'))),
          gateItem(ctx, 'cd-show-value', switchField(ctx, tr(ctx, 'propertyPanel.k363'), o.qrShowText === true, v => patch({ qrShowText: v ? true : undefined }), reset('qrShowText', 'cd-show-value'))),
          ...(o.qrShowText === true ? [
            gateItem(ctx, 'cd-text-position', selectField(ctx, tr(ctx, 'propertyPanel.k364'), String(o.qrTextPosition || 'top'), [
              { value: 'top', label: tr(ctx, 'propertyPanel.k211') }, { value: 'bottom', label: tr(ctx, 'propertyPanel.k213') },
            ], v => patch({ qrTextPosition: v === 'top' ? undefined : v }), undefined, reset('qrTextPosition', 'cd-text-position'))),
            gateItem(ctx, 'cd-text-font-size', field(tr(ctx, 'propertyPanel.k365'), stepper({
              value: o.fontSize, min: 5, max: 24, placeholder: tr(ctx, 'propertyPanel.k252'),
              onCommit: v => patch({ fontSize: v || undefined }),
            }), undefined, reset('fontSize', 'cd-text-font-size'))),
          ] : []),
        ],
        divider(tr(ctx, 'propertyPanel.k259')),
        isBarcode ? h('p', {
          class: 'pd-hint',
          text: tr(ctx, 'propertyPanel.k260'),
        }) : '',
        !isBarcode ? gateItem(ctx, 'cd-fit', selectField(ctx, tr(ctx, 'propertyPanel.k261'), String(o.fit || 'contain'), imageFitOptions(ctx.t ?? trG),
          v => patch({ fit: v || undefined }), undefined, reset('fit', 'cd-fit'))) : '',
        gateItem(ctx, 'cd-max-width', field(tr(ctx, 'propertyPanel.k262'), stepper({
          value: o.maxWidth, min: 1, max: 200, placeholder: tr(ctx, 'propertyPanel.k263'),
          onCommit: v => patch({ maxWidth: v || undefined }),
        }), undefined, reset('maxWidth', 'cd-max-width'))),
        gateItem(ctx, 'cd-max-height', field(tr(ctx, 'propertyPanel.k264'), stepper({
          value: o.maxHeight, min: 1, max: 200, placeholder: tr(ctx, 'propertyPanel.k265'),
          onCommit: v => patch({ maxHeight: v || undefined }),
        }), undefined, reset('maxHeight', 'cd-max-height'))),
      ].flat().filter(Boolean)),
    ]))
  }

  if (cellSelected && !scopePath) {
    rows.push(tableRowGroup(ctx, el))
    rows.push(tableCellGroup(ctx, el))
    const cellChildren = nestedTablePath(s, el)
      ? nestedTableCellChildrenGroup(ctx, el, s.tableSelection!)
      : tableCellContainerGroups(ctx, el, s.tableSelection!)
    if (cellChildren) rows.push(cellChildren)
  }
  if (isTable) {
    // 作用域内嵌套表格只暴露列表数据源（行/列/单元格/分页等结构分组仍隐藏）
    rows.push(scopePath ? tableDataSourceGroup(ctx, el) : tableSettingsGroup(ctx, el))
  }
  // 流式列表：列数与行高必须指定、跨列默认关、放不下只提示不写值（与 Vue 3 轨 FlowListGroup 逐项一致）
  if (type === 'flowList') {
    const cols = resolveFlowColumns(o.flowColumns)
    const rowH = resolveFlowRowHeight(o.flowRowHeight)
    const gap = resolveFlowGapX(o.flowGapX)
    const maxSpan = resolveFlowMaxSpan(o.flowMaxSpan, cols)
    const fitCols = suggestFlowColumns(o.width ?? 0, gap, o.fontSize ?? 12)
    const layoutMode = resolveFlowLayoutMode(o.flowLayoutMode)
    const isDynamic = layoutMode === 'dynamic'
    const padding = resolveFlowPadding(o as unknown as Record<string, unknown>)
    const commitPadding = (key: 'flowPaddingTop' | 'flowPaddingRight' | 'flowPaddingBottom' | 'flowPaddingLeft', v: number) => {
      patch({ [key]: typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0 })
    }
    // 分组键与 Vue 3 轨 FlowListGroup 的 group-key 同串，两侧折叠偏好才互通
    rows.push(group(ctx, 'flowList', tr(ctx, 'propertyPanel.k266'), 'Grid3x3', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        gateItem(ctx, 'fl-layout-mode', selectField(
          ctx, tr(ctx, 'propertyPanel.k267'), layoutMode,
          [{ value: 'fixed', label: tr(ctx, 'propertyPanel.k268') }, { value: 'dynamic', label: tr(ctx, 'propertyPanel.k269') }],
          v => patch({ flowLayoutMode: v === 'dynamic' ? 'dynamic' : 'fixed' }),
          tr(ctx, 'propertyTips.fl-layout-mode'),
        )),
        ...(isDynamic ? [
          gateItem(ctx, 'fl-padding-top', fieldHelp(tr(ctx, 'propertyPanel.k270'), stepper({
            value: padding.top, min: 0, max: 100, step: 0.5,
            onCommit: v => commitPadding('flowPaddingTop', v),
          }), tr(ctx, 'propertyTips.fl-padding-top'))),
          gateItem(ctx, 'fl-padding-right', fieldHelp(tr(ctx, 'propertyPanel.k271'), stepper({
            value: padding.right, min: 0, max: 100, step: 0.5,
            onCommit: v => commitPadding('flowPaddingRight', v),
          }), tr(ctx, 'propertyTips.fl-padding-right'))),
          gateItem(ctx, 'fl-padding-bottom', fieldHelp(tr(ctx, 'propertyPanel.k272'), stepper({
            value: padding.bottom, min: 0, max: 100, step: 0.5,
            onCommit: v => commitPadding('flowPaddingBottom', v),
          }), tr(ctx, 'propertyTips.fl-padding-bottom'))),
          gateItem(ctx, 'fl-padding-left', fieldHelp(tr(ctx, 'propertyPanel.k273'), stepper({
            value: padding.left, min: 0, max: 100, step: 0.5,
            onCommit: v => commitPadding('flowPaddingLeft', v),
          }), tr(ctx, 'propertyTips.fl-padding-left'))),
        ] : []),
        gateItem(ctx, 'fl-columns', fieldHelp(tr(ctx, 'propertyPanel.k274'), stepper({
          value: cols, min: 1, max: 12,
          onCommit: v => patch({
            flowColumns: resolveFlowColumns(v),
            flowMaxSpan: resolveFlowMaxSpan(o.flowMaxSpan, resolveFlowColumns(v)),
          }),
        }), tr(ctx, 'propertyTips.fl-columns'))),
        gateItem(ctx, 'fl-row-height', fieldHelp(tr(ctx, 'propertyPanel.k275'), stepper({
          value: rowH, min: 3, max: 100, step: 0.5,
          onCommit: v => patch({ flowRowHeight: resolveFlowRowHeight(v) }),
        }), tr(ctx, 'propertyTips.fl-row-height'))),
        gateItem(ctx, 'fl-gap-x', fieldHelp(tr(ctx, 'propertyPanel.k276'), stepper({
          value: gap, min: 0, max: 50, step: 0.5,
          onCommit: v => patch({ flowGapX: resolveFlowGapX(v) }),
        }), tr(ctx, 'propertyTips.fl-gap-x'))),
        // 关开关不动 flowMaxSpan：与 Vue 3 轨 onAutoSpanChange 同口径，只开时补钳一次
        gateItem(ctx, 'fl-auto-span', switchField(ctx, tr(ctx, 'propertyPanel.k277'), o.flowAutoSpan === true, v => {
          patch(v ? { flowAutoSpan: v, flowMaxSpan: maxSpan } : { flowAutoSpan: v })
        })),
        o.flowAutoSpan === true ? gateItem(ctx, 'fl-max-span', fieldHelp(tr(ctx, 'propertyPanel.k278'), stepper({
          value: maxSpan, min: 1, max: cols,
          onCommit: v => patch({ flowMaxSpan: resolveFlowMaxSpan(v, cols) }),
        }), tr(ctx, 'propertyTips.fl-max-span'))) : '',
        cols > fitCols ? h('p', {
          class: 'pd-hint',
          text: tr(ctx, 'propertyPanel.k279', { v0: cols, v1: fitCols, v2: cols }),
        }) : '',
        // 单元模板与列表源不在本分组：模板写在「内容」分组的一条完整表达式里（{drugs.name} {drugs.spec}），
        // 列表源由表达式里出现的数组字段检出（core detectFlowListKey），与出纸同一口径
      ].flat().filter(Boolean)),
    ]))
  }

  // 布局容器（div）：内置布局/循环/固定占位/分页属性组
  if (type === 'div') {
    const dir = o.direction === 'column' ? 'column' : 'row'
    const cols = typeof o.columns === 'number' && Number.isFinite(o.columns) ? Math.max(0, Math.floor(o.columns)) : 0
    const pagMode = o.paginationMode === 'dynamic' ? 'dynamic' : 'fixed'
    const overflowVal = o.overflow === 'visible' ? 'visible' : 'hidden'
    // 统一容器组顺序：排布 → 子元素（盒模型/边框由下方公共分组承接）
    const childrenGroup = containerGroups(ctx, el, 'div')
    rows.push(group(ctx, 'div-layout', tr(ctx, 'containerProps.divGroup'), 'Layers', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        ...(scopePath ? [] : [
          selectField(ctx, tr(ctx, 'containerProps.paginationMode'), pagMode, [
            { value: 'fixed', label: tr(ctx, 'containerProps.fixedBox') },
            { value: 'dynamic', label: tr(ctx, 'containerProps.dynamicPage') },
          ], v => patch({ paginationMode: v === 'dynamic' ? 'dynamic' : 'fixed' }), tr(ctx, 'propertyTips.dc-pagination-mode')),
          selectField(ctx, tr(ctx, 'containerProps.direction'), dir, [
            { value: 'row', label: tr(ctx, 'containerProps.dirRow') },
            { value: 'column', label: tr(ctx, 'containerProps.dirColumn') },
          ], v => patch({ direction: v === 'column' ? 'column' : 'row' }), tr(ctx, 'propertyTips.dc-direction')),
          dir === 'row' ? fieldHelp(tr(ctx, 'containerProps.columns'), stepper({
            value: cols, min: 0, max: 12,
            onCommit: v => patch({ columns: Math.max(0, Math.floor(v)) }),
          }), tr(ctx, 'propertyTips.dc-columns')) : '',
          fieldHelp(tr(ctx, 'containerProps.gapX'), stepper({
            value: typeof o.gapX === 'number' ? o.gapX : 1, min: 0, max: 50, step: 0.5,
            onCommit: v => patch({ gapX: Math.max(0, v) }),
          }), tr(ctx, 'propertyTips.dc-gap-x')),
          fieldHelp(tr(ctx, 'containerProps.gapY'), stepper({
            value: typeof o.gapY === 'number' ? o.gapY : 0, min: 0, max: 50, step: 0.5,
            onCommit: v => patch({ gapY: Math.max(0, v) }),
          }), tr(ctx, 'propertyTips.dc-gap-y')),
          fieldHelp(tr(ctx, 'containerProps.alignY'), radioGroup('div-align-y', [
            { value: 'top', label: tr(ctx, 'containerProps.alignTop') },
            { value: 'middle', label: tr(ctx, 'containerProps.alignMiddle') },
            { value: 'bottom', label: tr(ctx, 'containerProps.alignBottom') },
          ], o.verticalAlign === 'middle' ? 'middle' : o.verticalAlign === 'bottom' ? 'bottom' : 'top',
          v => patch({ verticalAlign: v === 'top' ? undefined : v })), tr(ctx, 'propertyTips.dc-align-y')),
          fieldHelp(tr(ctx, 'containerProps.alignX'), radioGroup('div-align-x', [
            { value: 'left', label: tr(ctx, 'containerProps.alignLeft') },
            { value: 'center', label: tr(ctx, 'containerProps.alignCenter') },
            { value: 'right', label: tr(ctx, 'containerProps.alignRight') },
          ], o.textAlign === 'center' || o.textAlign === 'right' ? o.textAlign : 'left',
          v => patch({ textAlign: v === 'left' ? undefined : v })), tr(ctx, 'propertyTips.dc-align-x')),
          dir === 'row' && cols === 0 ? switchField(ctx, tr(ctx, 'containerProps.wrap'), o.wrap !== false, v => patch({ wrap: v }), undefined, tr(ctx, 'propertyTips.dc-wrap')) : '',
          dir === 'row' && cols > 0 ? switchField(ctx, tr(ctx, 'containerProps.autoSpan'), o.autoSpan === true, v => patch({ autoSpan: v }), undefined, tr(ctx, 'propertyTips.dc-auto-span')) : '',
          dir === 'row' && cols > 0 && o.autoSpan === true ? fieldHelp(tr(ctx, 'containerProps.maxSpan'), stepper({
            value: typeof o.maxSpan === 'number' ? o.maxSpan : 2, min: 1, max: cols,
            onCommit: v => patch({ maxSpan: Math.min(cols, Math.max(1, Math.floor(v))) }),
          }), tr(ctx, 'propertyTips.dc-max-span')) : '',
          // 数据源不在此处：统一由绑定注册表驱动「内容」分组（div.bindings → options.dataSource）
          pagMode === 'fixed' ? fieldHelp(tr(ctx, 'containerProps.fixedColumns'), stepper({
            value: typeof o.fixedColumns === 'number' ? o.fixedColumns : 0, min: 0, max: 20,
            onCommit: v => patch({ fixedColumns: Math.max(0, Math.floor(v)) }),
          }), tr(ctx, 'propertyTips.dc-fixed-columns')) : '',
          pagMode === 'fixed' ? fieldHelp(tr(ctx, 'containerProps.fixedRows'), stepper({
            value: typeof o.fixedRows === 'number' ? o.fixedRows : 0, min: 0, max: 50,
            onCommit: v => patch({ fixedRows: Math.max(0, Math.floor(v)) }),
          }), tr(ctx, 'propertyTips.dc-fixed-rows')) : '',
        ]),
        fieldHelp(tr(ctx, 'containerProps.padding'), stepper({
          value: typeof o.padding === 'number' ? o.padding : 0, min: 0, max: 50, step: 0.5,
          onCommit: v => patch({ padding: Math.max(0, v) }),
        }), tr(ctx, 'propertyTips.dc-padding')),
        ...(scopePath ? [] : [
          selectField(ctx, tr(ctx, 'containerProps.overflow'), overflowVal, [
            { value: 'hidden', label: tr(ctx, 'containerProps.overflowHidden') },
            { value: 'visible', label: tr(ctx, 'containerProps.overflowVisible') },
          ], v => patch({ overflow: v === 'visible' ? 'visible' : 'hidden' }), tr(ctx, 'propertyTips.dc-overflow')),
        ]),
      ].filter(Boolean)),
    ]))
    pendingContainerChildren = childrenGroup
  }

  // 区块（cell）：内置最小布局块属性组
  if (type === 'cell') {
    const childLayout = o.childLayout === 'flow' ? 'flow' : 'absolute'
    const dir = o.direction === 'column' ? 'column' : 'row'
    const childrenGroup = containerGroups(ctx, el, 'cell')
    rows.push(group(ctx, 'cell-layout', tr(ctx, 'containerProps.cellGroup'), 'Square', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        ...(scopePath ? [] : [
          selectField(ctx, tr(ctx, 'containerProps.childLayout'), childLayout, [
            { value: 'absolute', label: tr(ctx, 'containerProps.layoutAbsolute') },
            { value: 'flow', label: tr(ctx, 'containerProps.layoutFlow') },
          ], v => patch({ childLayout: v === 'flow' ? 'flow' : 'absolute' })),
          childLayout === 'flow' ? selectField(ctx, tr(ctx, 'containerProps.direction'), dir, [
            { value: 'row', label: tr(ctx, 'containerProps.dirRow') },
            { value: 'column', label: tr(ctx, 'containerProps.dirColumn') },
          ], v => patch({ direction: v === 'column' ? 'column' : 'row' })) : '',
          childLayout === 'flow' ? field(tr(ctx, 'containerProps.gapX'), stepper({
            value: typeof o.gapX === 'number' ? o.gapX : 1, min: 0, max: 50, step: 0.5,
            onCommit: v => patch({ gapX: Math.max(0, v) }),
          })) : '',
          childLayout === 'flow' ? field(tr(ctx, 'containerProps.gapY'), stepper({
            value: typeof o.gapY === 'number' ? o.gapY : 0, min: 0, max: 50, step: 0.5,
            onCommit: v => patch({ gapY: Math.max(0, v) }),
          })) : '',
          childLayout === 'flow' ? fieldHelp(tr(ctx, 'containerProps.alignY'), radioGroup('cell-align-y', [
            { value: 'top', label: tr(ctx, 'containerProps.alignTop') },
            { value: 'middle', label: tr(ctx, 'containerProps.alignMiddle') },
            { value: 'bottom', label: tr(ctx, 'containerProps.alignBottom') },
          ], o.verticalAlign === 'middle' ? 'middle' : o.verticalAlign === 'bottom' ? 'bottom' : 'top',
          v => patch({ verticalAlign: v === 'top' ? undefined : v })), tr(ctx, 'propertyTips.dc-align-y')) : '',
          childLayout === 'flow' ? fieldHelp(tr(ctx, 'containerProps.alignX'), radioGroup('cell-align-x', [
            { value: 'left', label: tr(ctx, 'containerProps.alignLeft') },
            { value: 'center', label: tr(ctx, 'containerProps.alignCenter') },
            { value: 'right', label: tr(ctx, 'containerProps.alignRight') },
          ], o.textAlign === 'center' || o.textAlign === 'right' ? o.textAlign : 'left',
          v => patch({ textAlign: v === 'left' ? undefined : v })), tr(ctx, 'propertyTips.dc-align-x')) : '',
        ]),
        switchField(ctx, tr(ctx, 'containerProps.autoWidth'), o.autoWidth === true, v => patch({ autoWidth: v })),
        o.autoWidth === true ? field(tr(ctx, 'containerProps.maxWidth'), stepper({
          value: typeof o.maxWidth === 'number' ? o.maxWidth : 0, min: 0, max: 500, step: 1,
          onCommit: v => patch({ maxWidth: v > 0 ? v : undefined }),
        })) : '',
        field(tr(ctx, 'containerProps.padding'), stepper({
          value: typeof o.padding === 'number' ? o.padding : 0, min: 0, max: 50, step: 0.5,
          onCommit: v => patch({ padding: Math.max(0, v) }),
        })),
      ].filter(Boolean)),
    ]))
    pendingContainerChildren = childrenGroup
  }

  /** 整圈四字段副本：预设与单边都在副本上改，再经 updateElement 收口（历史与重绘同一条路） */
  const borderFields = (): Pick<ElementOptions, 'borderWidth' | 'borderStyle' | 'borderColor' | 'borders'> => ({
    borderWidth: o.borderWidth, borderStyle: o.borderStyle, borderColor: o.borderColor, borders: o.borders,
  })
  const applyBorderPresetTo = (preset: BorderPreset) => {
    const next = borderFields()
    applyElementBorderPreset(next, preset, effectiveElementBorderSpec(next))
    patch(next)
  }
  /** 勾/撤单边：整圈生效时撤一边会把其余三边展开成分边（否则整圈照样盖住那条边） */
  const toggleBorderEdge = (side: ElementBorderSide) => {
    const next = borderFields()
    setElementBorderEdgeVisible(next, side, !elementBorderEdgeVisible(next, side))
    patch(next)
  }

  /** 三行显示「当前生效规格」（方案 B）：mixed／未设都留空，宽度与线型用「混合」占位说破各边不一 */
  const borderDisplay = resolveElementBorderDisplay(o)
  const styleMixed = borderDisplay.style === 'mixed'
  const displayWidth = typeof borderDisplay.width === 'number' ? borderDisplay.width : undefined
  const displayStyle = styleMixed || borderDisplay.style === undefined ? '' : borderDisplay.style
  const displayColor = typeof borderDisplay.color === 'string' ? borderDisplay.color : undefined
  const patchBorderField = (key: ElementBorderFieldKey, value: number | string | undefined) => {
    const next = borderFields()
    setElementBorderField(next, key, value)
    patch(next)
  }
  const lineStyles = BORDER_LINE_STYLES.map(o => ({ ...o, label: tr(ctx, o.labelKey) }))
  const styleOptions = styleMixed
    ? [{ value: '', label: tr(ctx, 'propertyPanel.k280') }, ...lineStyles]
    : lineStyles

  rows.push(group(ctx, 'border-bg', tr(ctx, 'propertyPanel.k281'), 'Picture', [
    h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
      gateItem(ctx, 'bb-border-style', selectField(ctx, tr(ctx, 'propertyPanel.k282'), displayStyle, styleOptions,
        v => patchBorderField('borderStyle', v))),
      h('div', { class: 'border-row' }, [
        gateItem(ctx, 'bb-border-width', numField(ctx, tr(ctx, 'propertyPanel.k283'), displayWidth,
          v => patchBorderField('borderWidth', v),
          { min: 0, max: 20, step: 0.25, placeholder: borderDisplay.width === 'mixed' ? tr(ctx, 'propertyPanel.k284') : undefined },
          reset('borderWidth', 'bb-border-width'))),
        gateItem(ctx, 'bb-border-color', field(tr(ctx, 'propertyPanel.k285'), colorTrigger(displayColor, v => patchBorderField('borderColor', v), tr(ctx, 'propertyPanel.k286')), undefined, reset('borderColor', 'bb-border-color'))),
      ]),
      // rect/oval/hline/vline/table 用 border 画自身本体，写分边不出效果（与出纸 resolveElementBorder 同一排除表）
      ...(acceptsElementBorder(type) ? [
        h('div', { class: 'pd-button-group border-presets' }, ELEMENT_BORDER_PRESETS.map(p => h('button', {
          type: 'button', class: 'pd-button small', text: tr(ctx, p.labelKey), disabled: p.value === 'inner',
          onClick: () => applyBorderPresetTo(p.value),
        }))),
        h('div', { class: 'pd-checkbox-group' }, ELEMENT_BORDER_EDGES.map(edge => h('label', { class: 'pd-checkbox' }, [
          h('input', {
            type: 'checkbox', checked: elementBorderEdgeVisible(o, edge.value),
            onChange: () => toggleBorderEdge(edge.value),
          }),
          h('span', { text: tr(ctx, edge.labelKey) }),
        ]))),
        h('p', { class: 'pd-hint', text: tr(ctx, ELEMENT_BORDER_APPLY_HINT_KEY) }),
      ] : []),
      gateItem(ctx, 'bb-bg-color', field(tr(ctx, 'propertyPanel.k287'), colorTrigger(o.backgroundColor, v => patch({ backgroundColor: v }), tr(ctx, 'propertyPanel.k288')), undefined, reset('backgroundColor', 'bb-bg-color'))),
    ]),
  ]))
  if (pendingContainerChildren) rows.push(pendingContainerChildren)

  if (!isTable || !o.tableRows?.some(row => row.type === 'grid')) {
    if (!scopePath) rows.push(paginationGroup(ctx, el))
  }

  rows.push(group(ctx, 'advanced', tr(ctx, 'propertyPanel.k289'), 'Setting', [
    h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
      h('div', { class: 'adv-layer' }, [
        h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.advLayerPosition') }),
        h('div', { class: 'advanced-row' }, [
          gateItem(ctx, 'ad-locked', switchField(ctx, tr(ctx, 'propertyPanel.k290'), !!o.locked, v => patch({ locked: v }), reset('locked', 'ad-locked'), undefined, false, { lockedToggle: '' })),
          gateItem(ctx, 'ad-fixed', switchField(ctx, tr(ctx, 'propertyPanel.k291'), !!o.repeatOnEveryPage, v => patch({ repeatOnEveryPage: v }), reset('repeatOnEveryPage', 'ad-fixed'))),
          gateItem(ctx, 'ad-fixed-position', switchField(ctx, tr(ctx, 'propertyPanel.k292'), !!o.fixed, v => patch({ fixed: v }), reset('fixed', 'ad-fixed-position'), tr(ctx, 'propertyTips.ad-fixed-position'))),
        ]),
        gateItem(ctx, 'ad-z-index', numField(ctx, tr(ctx, 'propertyPanel.k293'), o.zIndex, v => patch({ zIndex: v }), { min: 0, max: 999 }, reset('zIndex', 'ad-z-index'))),
        // 与出纸端 canHideOnPage 一致：仅页眉/页脚/固定定位/每页重复元素展示 printOn，避免正文流式元素设置后静默无效
        (el.zone === 'header' || el.zone === 'footer' || o.fixed === true || o.repeatOnEveryPage === true)
          ? gateItem(ctx, 'ad-print-on', selectField(ctx, tr(ctx, 'propertyPanel.printOn'), String(o.printOn ?? 'all'), [
              { value: 'all', label: tr(ctx, 'propertyPanel.printOnAll') },
              { value: 'firstPage', label: tr(ctx, 'propertyPanel.printOnFirst') },
              { value: 'lastPage', label: tr(ctx, 'propertyPanel.printOnLast') },
              { value: 'notFirstPage', label: tr(ctx, 'propertyPanel.printOnNotFirst') },
              { value: 'oddPages', label: tr(ctx, 'propertyPanel.printOnOdd') },
              { value: 'evenPages', label: tr(ctx, 'propertyPanel.printOnEven') },
            ], v => patch({ printOn: v === 'all' ? undefined : (v as PrintOnMode) }), undefined, reset('printOn', 'ad-print-on')))
          : '',
      ].filter(Boolean)),
      h('div', { class: 'adv-layer' }, [
        h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.advLayerRules') }),
        gateItem(ctx, 'ad-logic', renderVisualRulesEditor(ctx, {
          scope: type === 'checkboxLabel' ? 'checkbox' : type === 'image' ? 'image' : propertyGroup,
          values: o,
          binding: type === 'image' ? o.src : o.formatter,
          nonFlow: !scopeChild && (el.zone === 'header' || el.zone === 'footer' || !!o.fixed || !!o.repeatOnEveryPage),
          rules: o.rules,
          designData: ctx.host.designData?.[0],
          onUpdateRules: next => patch({ rules: next }),
        })),
        gateItem(ctx, 'ad-bindings', h('div', { class: 'pd-field' }, [
          h('label', { class: 'pd-label', text: tr(ctx, 'dynamicEditor.bindings') }),
          h('textarea', {
            class: 'pd-input', rows: 4, spellcheck: false,
            text: stringifyDynamicRules(o.dynamic),
            onChange: (ev: Event) => {
              const input = ev.target as HTMLTextAreaElement
              try {
                patch({ dynamic: parseDynamicRules(input.value, type) })
                input.removeAttribute('data-invalid')
                const error = input.parentElement?.querySelector('.dynamic-editor-error')
                if (error) error.textContent = tr(ctx, 'dynamicEditor.hint')
              } catch (error) {
                input.setAttribute('data-invalid', 'true')
                const hint = input.parentElement?.querySelector('.dynamic-editor-error')
                if (hint) hint.textContent = error instanceof Error ? error.message : String(error)
              }
            },
          }),
          h('p', { class: 'pd-hint dynamic-editor-error', text: tr(ctx, 'dynamicEditor.hint') }),
        ])),
      ]),
      h('div', { class: 'adv-layer' }, [
        h('h3', { class: 'pd-divider', text: tr(ctx, 'propertyPanel.advLayerDanger') }),
        gateItem(ctx, 'ad-delete', h('div', { class: 'pd-field' }, [
          h('button', {
            type: 'button', class: 'pd-button danger',
            text: (() => {
              if (!scopeChild || !directPath) return tr(ctx, 'propertyPanel.k294')
              const count = subtreeElementCount(el)
              return count > 0
                ? tr(ctx, 'canvas.scopeDeleteWithCount', { type: layerTypeLabel(el, ctx), count })
                : tr(ctx, 'canvas.scopeDelete')
            })(),
            onClick: () => ctx.fire('delete'),
          }),
        ])),
      ]),
    ]),
  ], false, [
    h('button', {
      type: 'button', class: 'group-help', title: tr(ctx, 'propertyPanel.k295'), 'aria-label': tr(ctx, 'propertyPanel.k296'), text: '?',
      onClick: (ev: Event) => {
        ev.stopPropagation()
        ctx.fire('help', 'advanced-settings')
      },
    }),
  ]))

  const content = h('div', {
    class: `property-content${scopeChildLocked ? ' scope-child-locked' : ''}`,
    'aria-disabled': scopeChildLocked ? 'true' : 'false',
  }, [
    scopeChildLocked ? h('p', { class: 'pd-hint scope-locked-hint', text: tr(ctx, 'canvas.scopeLockedChild') }) : '',
    ...rows,
  ] as never)
  if (scopeChildLocked) applyLockedControls(content, ctx)
  return content
}

function pagePane(ctx: ShellCtx) {
  const s = ctx.store
  const t = s.templateData
  const patch = (p: Record<string, unknown>) => s.updateTemplateData(p as never)
  // 拼版启用且每格占位宽高互换性变化（0/180 ↔ 90/270）时，列数自动铺满新档位上限（与 Vue 3 轨同口径）；
  // 同档位内切换占位不变，不重排——作者手动改小的列数得以保留
  const patchOutputRotation = (v: number) => {
    const tiling = t.tiling
    const swapped = (r: unknown) => r === 90 || r === 270
    if (tiling?.enabled && swapped(v) !== swapped(t.outputRotation)) {
      const maxColumns = computeMaxColumns({ ...t, outputRotation: v } as never)
      patch({ outputRotation: v, tiling: { ...tiling, columns: Math.max(maxColumns, 1) } })
      return
    }
    patch({ outputRotation: v })
  }
  const groups: { group: string; items: { key: string; label: string }[] }[] = []
  for (const [key, preset] of Object.entries(PAPER_PRESETS)) {
    const name = tr(ctx, `constants.paper.group.${preset.group}`)
    let bucket = groups.find(g => g.group === name)
    if (!bucket) { bucket = { group: name, items: [] }; groups.push(bucket) }
    bucket.items.push({ key, label: tr(ctx, preset.labelKey) })
  }
  const custom = !PAPER_PRESETS[t.paperSize]
  const continuous = isContinuousPaperSize(t.paperSize)

  return h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
    divider(tr(ctx, 'propertyPanel.k298')),
    field(tr(ctx, 'propertyPanel.k299'), h('select', {
      class: 'pd-select',
      style: { width: '100%' },
      onChange: (ev: Event) => patch({ paperSize: (ev.target as HTMLSelectElement).value }),
    }, [
      ...groups.map(g => h('optgroup', { label: g.group },
        g.items.map(i => h('option', { value: i.key, text: i.label, selected: t.paperSize === i.key })))),
      h('option', { value: 'CUSTOM', text: tr(ctx, 'propertyPanel.k300'), selected: custom }),
    ])),
    (continuous || custom) ? field(continuous ? tr(ctx, 'propertyPanel.k301') : tr(ctx, 'propertyPanel.k302'), h('div', { class: 'custom-size-grid' }, [
      stepper({ value: Number(t.customWidth ?? 0), min: 25, max: 2000, onCommit: v => patch({ customWidth: v }) }),
      ...(custom ? [h('span', { class: 'custom-size-x', text: '×' }),
        stepper({ value: Number(t.customHeight ?? 0), min: 25, max: 2000, onCommit: v => patch({ customHeight: v }) })] : []),
    ])) : '',
    !continuous ? field(tr(ctx, 'propertyPanel.k303'), radioGroup('ori', [
      { value: 'portrait', label: tr(ctx, 'propertyPanel.k304') }, { value: 'landscape', label: tr(ctx, 'propertyPanel.k305') },
    ], t.orientation === 'landscape' ? 'landscape' : 'portrait', v => patch({ orientation: v })),
      tr(ctx, 'propertyPanel.k306')) : '',
    // canvas：连续纸隐藏内容旋转（无旋转概念）；拼版启用时按每格内容旋转
    !continuous ? field(tr(ctx, 'propertyPanel.k307'), radioGroup('rot', [
      { value: '0', label: '0°' }, { value: '90', label: '90°' },
      { value: '180', label: '180°' }, { value: '270', label: '270°' },
    ], String(t.outputRotation ?? 0), v => patchOutputRotation(Number(v)), true),
      t.tiling?.enabled
        ? tr(ctx, 'propertyPanel.k308')
        : tr(ctx, 'propertyPanel.k309')) : '',
    field(tr(ctx, 'propertyPanel.k310'), h('div', { class: 'page-bg-row' }, [
      colorTrigger(t.pageBackground, v => patch({ pageBackground: v }), tr(ctx, 'propertyPanel.k311'), 'page-bg-picker'),
    ]), undefined, resetButton({
      target: t as Record<string, any>, base: { pageBackground: undefined } as Record<string, any>,
      propKey: 'pageBackground', write: () => patch({ pageBackground: undefined }),
    })),
    designBackgroundSection(ctx),
    s.pages.length > 1 ? '' : tilingSection(ctx),
    !continuous ? safetyMarginSection(ctx) : '',
    divider(tr(ctx, 'propertyPanel.k312')),
    h('div', { class: 'margin-grid' }, [
      numField(ctx, tr(ctx, 'propertyPanel.k313'), t.margins.top, v => patch({ margins: { ...t.margins, top: v } }), { min: 0, max: 50 }),
      numField(ctx, tr(ctx, 'propertyPanel.k314'), t.margins.bottom, v => patch({ margins: { ...t.margins, bottom: v } }), { min: 0, max: 100 }),
      numField(ctx, tr(ctx, 'propertyPanel.k315'), t.margins.left, v => patch({ margins: { ...t.margins, left: v } }), { min: 0, max: 50 }),
      numField(ctx, tr(ctx, 'propertyPanel.k316'), t.margins.right, v => patch({ margins: { ...t.margins, right: v } }), { min: 0, max: 50 }),
    ]),
    divider(tr(ctx, 'propertyPanel.k317')),
    numField(ctx, tr(ctx, 'propertyPanel.k318'), t.header.height ?? 10, v => patch({ header: { ...t.header, height: v } }), { min: 0, max: 100, step: 0.1 }),
    numField(ctx, tr(ctx, 'propertyPanel.k319'), t.footer.height ?? 10, v => patch({ footer: { ...t.footer, height: v } }), { min: 0, max: 100, step: 0.1 }),
    watermarkSection(ctx),
  ].filter(Boolean))
}

/** 「自定义属性」pane：plugin-kit UI 渲染进 .property-content；未搜索恒显示，搜索时按关键词命中 */
function customPane(ctx: ShellCtx, el: RuntimeElement, custom: PluginPropertyTab) {
  const keyword = (ctx.state.propSearch ?? '').trim()
  const visible = !keyword || matchKeywords(keyword, [...custom.searchKeywords, custom.label])
  const content = document.createElement('div')
  content.className = 'property-content'
  if (visible) {
    try {
      mountElementUIResult(`property:${el.id}`, custom.ui.renderProperty!({
        element: el,
        // 与画布同口径：宿主注入真实业务数据时优先用之，未注入回落内置 demo 数据
        data: ctx.host.designData?.length ? ctx.host.designData : [DEFAULT_DEMO_DATA],
        // 业务字段清单交给插件：图表类插件据此生成数据源 / 类目 / 数值字段下拉
        fields: ctx.host.fields ?? [],
        update: partial => {
          // 嵌套元素不在顶层：按选中路径原位写入，否则回落到顶层更新。
          const scope = ctx.scopePath ?? null
          if (scope) {
            const path = ctx.store.nestedSelection
            if (!path || !isDirectChildElementPath(scope, path)) return
            ctx.store.updateElementAtPath(path, partial)
            return
          }
          const path = ctx.store.nestedSelection
          if (path) ctx.store.updateElementAtPath(path, partial)
          else ctx.store.updateElement(el.id, partial)
        },
        repaint: () => ctx.repaint(),
        openExpression: (target, onApply) => ctx.fire('open-plugin-expression', { target, onApply }),
        // 插件 UI 用契约里的 t 取词；不传会退回 core 全局 locale（与实例 lang 脱节）
        t: ctx.t ?? trG,
      }), content)
    } catch {
      // 插件渲染失败时保持空内容，不打断属性台其余页签
    }
  }
  return h('div', {
    class: 'pd-tab-pane', role: 'tabpanel',
    // 滚动记账键：整树重建会换掉 pane 节点，paint 尾部按该键回写 scrollTop（见 print-designer.ts）
    dataset: { pane: 'prop:custom' },
    style: ctx.state.propTab === 'custom' ? '' : { display: 'none' },
  }, [content])
}

/** 计算多个选中元素的公共数值：全部一致时返回该值，不一致返回 undefined（显示多值占位） */
function sharedNumericValue(els: readonly RuntimeElement[], pick: (el: RuntimeElement) => number): number | undefined {
  if (!els.length) return undefined
  const first = pick(els[0]!)
  for (let i = 1; i < els.length; i++) {
    if (Math.abs(pick(els[i]!) - first) > 1e-6) return undefined
  }
  return first
}

/**
 * 多选属性台：参照 FastReport Object Inspector 语义，
 * 展示选中数量并支持批量绝对赋值位置/尺寸（单条历史记录；表格自动按比例同步列宽/行高矩阵）。
 */
function multiElementPane(ctx: ShellCtx, els: readonly RuntimeElement[]) {
  const s = ctx.store
  const ids = els.map(e => e.id)
  const mixed = tr(ctx, 'propertyPanel.mixed')
  const patchAll = (p: Partial<RuntimeElement['options']>) => s.updateElements(ids, p)
  const leftVal = sharedNumericValue(els, e => e.options.left)
  const topVal = sharedNumericValue(els, e => e.options.top)
  const widthVal = sharedNumericValue(els, e => e.options.width)
  const heightVal = sharedNumericValue(els, e => e.options.height)

  return h('div', { class: 'property-content multi-select-panel' }, [
    h('p', {
      class: 'pd-hint multi-select-summary',
      text: tr(ctx, 'propertyPanel.multiSelectedCount', { count: els.length }),
    }),
    group(ctx, 'position-size', tr(ctx, 'propertyPanel.k185'), 'Location', [
      h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
        h('div', { class: 'position-grid' }, [
          gateItem(ctx, 'ps-left', numField(ctx, 'X', leftVal, v => patchAll({ left: v }), { min: 0, placeholder: leftVal === undefined ? mixed : undefined })),
          gateItem(ctx, 'ps-top', numField(ctx, 'Y', topVal, v => patchAll({ top: v }), { min: 0, placeholder: topVal === undefined ? mixed : undefined })),
          gateItem(ctx, 'ps-width', numField(ctx, 'W', widthVal, v => patchAll({ width: v }), { min: 3.5, placeholder: widthVal === undefined ? mixed : undefined })),
          gateItem(ctx, 'ps-height', numField(ctx, 'H', heightVal, v => patchAll({ height: v }), { min: 3.5, placeholder: heightVal === undefined ? mixed : undefined })),
        ]),
      ]),
    ]),
  ])
}

export function renderPropertyPanel(ctx: ShellCtx) {
  const s = ctx.store
  const st = ctx.state
  const scope = ctx.scopePath ?? null
  const selectedEls = s.selectedElements
  const isMulti = !scope && selectedEls.length > 1
  const scopeDirect = scope && s.nestedSelection && isDirectChildElementPath(scope, s.nestedSelection)
    ? s.nestedSelection
    : null
  // 单元格级 nestedSelection 以 cell 步结尾，解析归属元素（嵌套表格）而非回落顶层容器
  const selectionEl = (() => {
    const sel = s.nestedSelection
    if (!sel) return s.resolveSelection()?.element ?? null
    const steps = [...sel.steps]
    while (steps.length > 0 && steps[steps.length - 1]!.relation === 'cell') steps.pop()
    return steps.length > 0 ? (s.resolvePath({ rootId: sel.rootId, steps })?.element ?? null) : (s.resolveSelection()?.element ?? null)
  })()
  // 作用域内只认当前层直接子节点选区；非法 nestedSelection 不渲染可写控件，回落概览。
  const el = scope
    ? (scopeDirect ? (s.resolvePath(scopeDirect)?.element ?? null) : null)
    : (isMulti ? null : (selectionEl ?? s.selectedElement))
  // 有插件 UI 且 hasProperties 通过时，页签表第一项为「自定义属性」（Vue 3 轨 同口径）
  const customTab = el ? getPluginPropertyTab(el) : undefined
  const resolvedTab: 'element' | 'page' | 'custom' = scope
    ? (st.propTab === 'custom' && customTab ? 'custom' : 'element')
    : (isMulti || el ? (st.propTab === 'custom' && !customTab ? 'element' : st.propTab) : 'page')
  if (st.propCollapsed) {
    const collapsedTabs: ['element' | 'page', string, string][] = scope
      ? [['element', tr(ctx, 'propertyPanel.k321'), '▦']]
      : [['element', tr(ctx, 'propertyPanel.k321'), '▦'], ['page', tr(ctx, 'propertyPanel.k322'), '▤']]
    return h('div', { class: 'property-panel collapsed' }, [
      h('div', { class: 'prop-collapsed' }, [
        h('button', {
          type: 'button', class: 'pc-btn', title: tr(ctx, 'propertyPanel.k320'), text: '«',
          onClick: () => { st.propCollapsed = false; ctx.repaint() },
        }),
        ...(customTab
          ? [h('button', {
              type: 'button', class: `pc-btn${st.propTab === 'custom' ? ' on' : ''}`, title: customTab.label,
              html: iconSvg(customTab.icon, 14) || iconSvg('Shapes', 14),
              onClick: () => { st.propTab = 'custom'; st.propCollapsed = false; ctx.repaint() },
            })]
          : []),
        ...collapsedTabs.map(([tab, title, glyph]) =>
          h('button', {
            type: 'button', class: `pc-btn${resolvedTab === tab ? ' on' : ''}`, title, text: glyph,
            onClick: () => { st.propTab = tab; st.propCollapsed = false; ctx.repaint() },
          })),
      ]),
    ])
  }
  const tab = resolvedTab
  const hasSelection = !!scope || isMulti || !!el
  const bannerPath = scope ?? (hasSelection ? (s.nestedSelection ?? null) : null)
  const scopeBanner = (() => {
    if (!bannerPath) return ''
    const scopeLabel = scopePathLabel(ctx, bannerPath)
    const canGoUp = scope
      ? !ctx.scopeRootPath || elementPathKey(ctx.scopeRootPath) !== elementPathKey(scope)
      : false
    return h('div', {
      class: 'prop-scope', dataset: { propScope: '' }, 'aria-live': 'polite',
    }, [
      h('span', { class: 'prop-scope-tag', text: tr(ctx, 'propertyPanel.k366') }),
      h('span', { class: 'prop-scope-path', title: scopeLabel, text: scopeLabel }),
      scope && canGoUp
        ? h('button', {
            type: 'button', class: 'prop-scope-up',
            title: tr(ctx, 'propertyPanel.k367'), 'aria-label': tr(ctx, 'propertyPanel.k367'),
            text: '↑', onClick: () => ctx.fire('drill-up'),
          })
        : '',
    ].filter(Boolean))
  })()
  return h('div', { class: 'property-panel' }, [
    h('div', { class: 'prop-head' }, [
      h('span', { class: 'prop-title', text: tr(ctx, 'propertyPanel.k323') }),
      h('button', {
        type: 'button', class: 'collapse-btn', title: tr(ctx, 'propertyPanel.k324'), text: '»',
        onClick: () => { st.propCollapsed = true; ctx.repaint() },
      }),
    ]),
    scopeBanner,
    h('div', { class: 'pd-tabs prop-tabs' }, [
      h('div', { class: 'pd-tab-bar', role: 'tablist' }, [
        ...(customTab
          ? [h('button', {
              type: 'button', class: `pd-tab${tab === 'custom' ? ' active' : ''}`,
              text: customTab.label, onClick: () => { st.propTab = 'custom'; ctx.repaint() },
            })]
          : []),
        h('button', {
          type: 'button', class: `pd-tab${tab === 'element' ? ' active' : ''}`,
          text: tr(ctx, 'propertyPanel.k325'), onClick: () => { st.propTab = 'element'; ctx.repaint() },
        }),
        ...(scope ? [] : [h('button', {
          type: 'button', class: `pd-tab${tab === 'page' ? ' active' : ''}`,
          text: tr(ctx, 'propertyPanel.k326'), onClick: () => { st.propTab = 'page'; ctx.repaint() },
        })]),
      ]),
      // 页签同 Vue 3 轨的 v-show：节点常驻，切换只切 display
      customTab && el ? customPane(ctx, el, customTab) : '',
      h('div', {
        class: 'pd-tab-pane', role: 'tabpanel',
        dataset: { pane: 'prop:element' },
        style: tab === 'element' ? '' : { display: 'none' },
      }, scope
        ? (el
            ? [renderPropertySearch(ctx), elementPane(ctx, el)]
            : [renderScopePane(ctx)])
        : isMulti
          ? [renderPropertySearch(ctx), multiElementPane(ctx, selectedEls)]
          : el
            // canvas：元素页签内先渲染 PropertySearch，再是 .property-content 分组们
            ? [renderPropertySearch(ctx), elementPane(ctx, el)]
            : [h('p', { class: 'pd-empty', text: tr(ctx, 'propertyPanel.k327') })]),
      ...(scope ? [] : [h('div', {
        class: 'pd-tab-pane', role: 'tabpanel',
        dataset: { pane: 'prop:page' },
        style: tab === 'page' ? '' : { display: 'none' },
      }, [pagePane(ctx)])]),
    ].filter(Boolean)),
  ])
}
