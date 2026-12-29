// 左栏素材台 / 页签栏 / 状态栏：DOM 类名对齐 Vue 3 轨的
// LeftPanel.vue、FieldTreePanel.vue、LayerPanel.vue、PageTabs.vue、StatusBar.vue。
import { tr } from './controls.js'
import { collectLayerTree, elementPathKey, isDirectChildElementPath, resolveTableCellPath } from '@worm-print-platform/core'
import type { ElementPath, LayerTreeNode } from '@worm-print-platform/core'
import { PAPER_PRESETS, copyTextToClipboard, getPaperDimensions, groupFields, isWideMaterialLabel } from '@worm-print-platform/core/designer'
import type { ElementType, PrintBusinessField, RuntimeElement } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import { iconSvg } from '../core/icons'
import { CANVAS_VERSION } from '../version'
import {
  BUILTIN_ELEMENT_DEFINITIONS, getElementLayerIcon, getMaterialElementDefinitions,
} from '../core/element-definitions'
import type { ElementDefinition } from '../core/element-definitions'
import type { ShellCtx } from './controls'

/**
 * 元素库：由统一注册表派生的「内置基线快照」，与 Vue 3 轨 LeftPanel.elementTypes 同序同图标。
 * 运行时素材台请用 `getMaterialElementDefinitions()`（含插件动态项与自定义覆盖）。
 */
export const ELEMENT_TYPES: { type: ElementType; label: string; icon: string }[] =
  BUILTIN_ELEMENT_DEFINITIONS.filter(def => def.material)
    .map(def => ({ type: def.type as ElementType, label: def.label, icon: def.icon }))

/** 图标名 → 内联 SVG；本包与 Vue 3 轨两侧对未知名统一回落 Shapes */
function iconMarkup(name: string | undefined, size: number): string {
  return iconSvg(name ?? 'Shapes', size) || iconSvg('Shapes', size)
}

export function renderLeftPanel(ctx: ShellCtx) {
  const st = ctx.state
  if (st.leftCollapsed) {
    return h('div', { class: 'left-panel collapsed' }, [
      h('div', { class: 'left-collapsed' }, [
        collapseBtn('ChevronsRight', tr(ctx, 'panels.k137'), () => { st.leftCollapsed = false; ctx.repaint() }),
        ...([['elements', tr(ctx, 'panels.k138'), 'Table2'], ['fields', tr(ctx, 'panels.k139'), 'ListTree'], ['layers', tr(ctx, 'panels.k140'), 'Layers']] as const).map(([tab, title, icon]) =>
          h('button', {
            type: 'button', class: `lc-btn${st.leftTab === tab ? ' on' : ''}`, title,
            html: iconMarkup(icon, 14),
            onClick: () => { st.leftTab = tab; st.leftCollapsed = false; ctx.repaint() },
          })),
      ]),
    ])
  }

  // Vue 3 轨的三个页签都是 `v-show`（节点常驻、只切 display），这里同构：
  // 只渲染当前页签会让隐藏 DOM 签名与 Vue 3 轨 不一致，也会让页签切换时的首帧布局测量落空
  const tabPane = (tab: string, children: unknown[], extraClass = '') => h('div', {
    class: `pd-tab-pane${extraClass ? ` ${extraClass}` : ''}`, role: 'tabpanel',
    // 滚动记账键：整树重建会换掉 pane 节点，paint 尾部按该键回写 scrollTop（见 print-designer.ts）
    dataset: { pane: `left:${tab}` },
    style: st.leftTab === tab ? '' : { display: 'none' },
  }, children)

  return h('div', { class: 'left-panel' }, [
    h('div', { class: 'left-head' }, [
      h('span', { class: 'left-title', text: tr(ctx, 'panels.k141') }),
      collapseBtn('ChevronsLeft', tr(ctx, 'panels.k142'), () => { st.leftCollapsed = true; ctx.repaint() }),
    ]),
    h('div', { class: 'pd-tabs left-tabs' }, [
      h('div', { class: 'pd-tab-bar', role: 'tablist' }, [
        ...([['elements', tr(ctx, 'panels.k143')], ['fields', tr(ctx, 'panels.k144')], ['layers', tr(ctx, 'panels.k145')]] as const).map(([tab, label]) =>
          h('button', {
            type: 'button', class: `pd-tab${st.leftTab === tab ? ' active' : ''}`,
            text: label,
            onClick: () => { st.leftTab = tab; ctx.repaint() },
          })),
      ]),
      tabPane('elements', elementsPane(ctx), 'material-grid'),
      tabPane('fields', [fieldsPane(ctx)]),
      tabPane('layers', [layersPane(ctx)]),
    ]),
  ])
}

function collapseBtn(icon: string, title: string, onClick: () => void) {
  return h('button', { type: 'button', class: 'collapse-btn', title, html: iconMarkup(icon, 14), onClick })
}

/** 内置元素类型的 label 翻译键（label 在模块加载时由 trG 冻结为中文，渲染时必须按 locale 重取） */
const ELEMENT_LABEL_KEYS: Record<string, string> = {
  text: 'elementDefinitions.k553', barcode: 'elementDefinitions.k554', qrcode: 'elementDefinitions.k555',
  image: 'elementDefinitions.k556', table: 'elementDefinitions.k557', longText: 'elementDefinitions.k558',
  flowList: 'elementDefinitions.k559', hline: 'elementDefinitions.k560', vline: 'elementDefinitions.k561',
  rect: 'elementDefinitions.k562', oval: 'elementDefinitions.k563', pageNumber: 'elementDefinitions.k564',
  checkboxLabel: 'elementDefinitions.k568',
  div: 'elementDefinitions.k569', cell: 'elementDefinitions.k570',
  // 图表插件十类（键在 echarts 插件语言包；旧的数字后缀键已废弃，统一用语义键）
  barChart: 'echarts.series.typeNames.bar', barHChart: 'echarts.series.typeNames.barH',
  lineChart: 'echarts.series.typeNames.line', areaChart: 'echarts.series.typeNames.area',
  pieChart: 'echarts.series.typeNames.pie', doughnutChart: 'echarts.series.typeNames.doughnut',
  scatterChart: 'echarts.series.typeNames.scatter', radarChart: 'echarts.series.typeNames.radar',
  funnelChart: 'echarts.series.typeNames.funnel', gaugeChart: 'echarts.series.typeNames.gauge',
}

/** 素材台按频度排序：高频常用前置，容器/循环/复选框后置；未列入的插件与自定义素材保持注册顺序置末 */
const MATERIAL_FREQUENCY_ORDER = [
  'text', 'barcode', 'qrcode', 'image', 'table', 'hline', 'vline',
  'longText', 'rect', 'oval', 'checkboxLabel', 'flowList', 'div', 'cell',
]
const MATERIAL_RANK = new Map(MATERIAL_FREQUENCY_ORDER.map((type, index) => [type, index]))

export function orderedMaterialDefinitions(): ElementDefinition[] {
  return getMaterialElementDefinitions()
    .map((def, index) => ({ def, index }))
    .sort((a, b) =>
      (MATERIAL_RANK.get(a.def.type) ?? MATERIAL_FREQUENCY_ORDER.length)
      - (MATERIAL_RANK.get(b.def.type) ?? MATERIAL_FREQUENCY_ORDER.length)
      || a.index - b.index)
    .map(entry => entry.def)
}

/** 素材译文：内置类型与插件类型都按 type 取当前实例语言，未登记时回落定义自带 label */
export function materialLabel(ctx: ShellCtx, item: Pick<ElementDefinition, 'type' | 'label'>): string {
  const key = ELEMENT_LABEL_KEYS[item.type]
  const candidate = key ? tr(ctx, key) : undefined
  return candidate && candidate !== key ? candidate : item.label
}

/** 素材台分组标题的英文映射（group 来自 core 插件描述符，中文常量） */
// 插件元素分组标题 → 语言包 key（group 来自插件描述符，按英文 type 识别避免中文字面量）
const MATERIAL_GROUP_BY_TYPE: Record<string, string> = {
  barChart: 'elementGroup.chart',
  div: 'containers.group',
  cell: 'containers.group',
}

function materialCard(ctx: ShellCtx, type: string, label: string, icon: string, translatedLabel?: string) {
  const activate = (): void => { ctx.fire('material-activate', { type }) }
  return h('div', {
    // 与 Vue 3 轨 LeftPanel 同构：标签文本较长的素材在两列栅格下独占整行
    class: `material-card${isWideMaterialLabel(translatedLabel ?? label) ? ' material-card--wide' : ''}`,
    draggable: true,
    role: 'button',
    tabindex: '0',
    'aria-label': translatedLabel ?? label,
    dataset: { test: `material-${type}` },
    onDragstart: (ev: Event) => {
      const dt = (ev as DragEvent).dataTransfer
      dt?.setData('elementType', type)
      // 宽效果集，理由同 canvas LeftPanel：收窄会让 macOS 的 ⌘ 重算落到允许集外被会话拒绝
      if (dt) dt.effectAllowed = 'all'
    },
    onClick: activate,
    onKeydown: (ev: Event) => {
      const e = ev as KeyboardEvent
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      activate()
    },
  }, [
    h('span', { class: 'material-icon', 'data-icon': icon, html: iconMarkup(icon, 14) }),
    h('span', { class: 'material-label', text: translatedLabel ?? label }),
  ])
}

/** 素材台：统一注册表（内置 + 自定义覆盖 + 插件项）按频度顺序出卡，group 出分组标题 */
function elementsPane(ctx: ShellCtx): unknown[] {
  const cards: unknown[] = []
  let prevGroup: string | undefined
  for (const item of orderedMaterialDefinitions()) {
    const group = (item as { group?: string }).group
    // 与 Vue 3 轨 LeftPanel 的 groupStart 同判据：首个同组项前渲染分组标题
    if (group && group !== prevGroup) {
      const groupKey = MATERIAL_GROUP_BY_TYPE[item.type]
      cards.push(h('div', { class: 'material-group-title', text: groupKey ? tr(ctx, groupKey) : group }))
    }
    if (group) prevGroup = group
    cards.push(materialCard(ctx, item.type, item.label, item.icon, materialLabel(ctx, item)))
  }
  return [h('div', { class: 'panel-title', text: tr(ctx, 'panels.k146') }), ...cards]
}

function fieldsPane(ctx: ShellCtx) {
  const st = ctx.state
  const mode = st.fieldDisplay ?? 'both'
  const groups = groupFields(ctx.store.fields as PrintBusinessField[])
  const keyword = (st.fieldSearch ?? '').trim().toLowerCase()
  const matched = keyword
    ? groups.map(g => ({ ...g, fields: g.fields.filter(f =>
      `${f.fieldLabel}${f.fieldKey}`.toLowerCase().includes(keyword)) }))
      .filter(g => g.fields.length)
    : groups
  return h('div', { class: 'field-tree-panel' }, [
    h('div', { class: 'panel-title', text: tr(ctx, 'panels.k147') }),
    h('input', {
      class: 'pd-input search-input', type: 'search', placeholder: tr(ctx, 'panels.k148'),
      dataset: { focusKey: 'field-search' },
      'aria-label': tr(ctx, 'panels.k149'), value: st.fieldSearch ?? '',
      onInput: (ev: Event) => { st.fieldSearch = (ev.target as HTMLInputElement).value },
      onChange: () => ctx.repaint(),
    }),
    h('div', { class: 'tree-container' }, matched.flatMap(group => {
      const collapsed = st.collapsedGroups.has(group.key) && !keyword
      const header = group.key ? h('div', {
        class: `field-group-header${group.isList ? ' is-list' : ''}`,
        onClick: () => {
          collapsed ? st.collapsedGroups.delete(group.key) : st.collapsedGroups.add(group.key)
          ctx.repaint()
        },
      }, [
        h('span', { class: 'expand-icon', text: collapsed ? '▶' : '▼' }),
        h('span', { class: 'node-icon', text: group.isList ? '📋' : '📁' }),
        h('span', { class: 'group-label', text: group.label, 'data-tip': group.label }),
      ]) : ''
      const rows = collapsed ? [] : group.fields.map(field => h('div', {
        class: 'field-row',
        draggable: true,
        'data-tip': tr(ctx, 'panels.k150', { v0: field.fieldLabel, v1: field.fieldKey }),
        style: { paddingLeft: `${group.key ? 22 : 8}px` },
        onDragstart: (ev: Event) => {
          const dt = (ev as DragEvent).dataTransfer
          dt?.setData('fieldKey', field.fieldKey)
          // 与 Vue 3 轨 FieldTreePanel 同口径：宽效果集，macOS 的 ⌘ 重算不能被会话拒绝
          if (dt) dt.effectAllowed = 'all'
        },
        // 单击复制字段中文名（对齐 canvas FieldTreePanel 的 onCopyField，Gitee #IKRIZM）
        onClick: () => {
          copyTextToClipboard(field.fieldLabel || field.fieldKey).then((ok) => {
            if (!ok) return
            st.copiedFieldKey = field.fieldKey
            ctx.repaint()
            setTimeout(() => {
              if (st.copiedFieldKey !== field.fieldKey) return
              st.copiedFieldKey = ''
              ctx.repaint()
            }, 1200)
          })
        },
      }, [
        h('span', { class: 'node-icon', text: '📄' }),
        h('span', { class: 'node-meta' }, [
          mode !== 'key' ? h('span', { class: 'node-label', text: field.fieldLabel || field.fieldKey }) : '',
          mode !== 'label' ? h('span', {
            class: `node-key${mode === 'key' ? ' is-primary' : ''}`,
            text: mode === 'key' ? field.fieldKey : `(${field.fieldKey})`,
          }) : '',
        ].filter(Boolean) as never),
        st.copiedFieldKey === field.fieldKey ? h('span', { class: 'copy-hint', text: tr(ctx, 'panels.k151') }) : '',
      ].filter(Boolean)))
      return [header, h('div', {}, rows.filter(Boolean))].filter(Boolean)
    })),
    matched.length === 0 ? h('p', { class: 'pd-empty', text: tr(ctx, 'panels.k152') }) : '',
  ].filter(Boolean))
}

/** 元素类型名：按当前实例语言取译文，不混入图层自定义 title。 */
export function elementTypeLabel(ctx: ShellCtx, type: string): string {
  const key = ELEMENT_LABEL_KEYS[type]
  return key ? tr(ctx, key) : type
}

export function layerTypeLabel(layer: RuntimeElement, ctx: ShellCtx): string {
  return elementTypeLabel(ctx, layer.printElementType.type)
}

/** 图层名：自定义 title 优先；否则按类型名与稳定编号拼接。 */
export function layerLabel(layer: RuntimeElement, ctx: ShellCtx): string {
  if (layer.options.title) return layer.options.title
  const typeLabel = layerTypeLabel(layer, ctx)
  const no = layer.options.layerNo
  return typeof no === 'number' && Number.isInteger(no) && no > 0
    ? tr(ctx, 'panels.layerNumbered', { name: typeLabel, n: no })
    : typeLabel
}

// ─── 作用域路径标签（属性台/容器属性的面包屑文本） ───
function elementTypeOf(el: RuntimeElement | undefined | null): string {
  return String(el?.printElementType?.type ?? '')
}
function isContainerType(type: string): type is 'div' | 'cell' {
  return type === 'div' || type === 'cell'
}
function tableLabelOf(ctx: ShellCtx, table: RuntimeElement | undefined): string {
  return table ? layerLabel(table, ctx) : tr(ctx, 'cellCanvas.k11')
}

/** 作用域路径的可读标签：容器/表格/单元格面包屑，末级叶子再补元素名。 */
export function scopePathLabel(ctx: ShellCtx, path: ElementPath): string {
  const store = ctx.store
  const labels: string[] = []
  const root = store.resolvePath({ rootId: path.rootId, steps: [] })?.element
  const rootType = elementTypeOf(root)
  if (isContainerType(rootType)) {
    labels.push(root ? layerLabel(root, ctx) : tr(ctx, rootType === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570'))
  }
  for (let i = 0; i < path.steps.length; i++) {
    const step = path.steps[i]!
    const prefix: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i + 1) }
    if (step.relation === 'cell') {
      const tablePath: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, i) }
      labels.push(tableLabelOf(ctx, store.resolvePath(tablePath)?.element))
      labels.push(tr(ctx, 'cellCanvas.k7', { row: step.row + 1, col: step.column + 1 }))
      continue
    }
    const el = store.resolvePath(prefix)?.element
    const type = elementTypeOf(el)
    if (isContainerType(type)) {
      labels.push(el ? layerLabel(el, ctx) : tr(ctx, type === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570'))
    }
  }
  const target = store.resolvePath(path)?.element
  const last = path.steps[path.steps.length - 1]
  if (path.steps.length === 0) {
    return isContainerType(rootType)
      ? labels[0]!
      : tableLabelOf(ctx, target)
  }
  if (target && last?.relation === 'children' && !isContainerType(elementTypeOf(target))) {
    labels.push(layerLabel(target, ctx))
  }
  return labels.join(' › ')
}

/** 选中图层的 AI 提示词：模板名称 + 图层 ID + 图层名，嵌套层再附可读路径。 */
function layerAiPrompt(ctx: ShellCtx, path: ElementPath, id: string, label: string): string {
  const templateName = ctx.store.templateData.name?.trim()
    || (typeof document !== 'undefined' ? document.title.trim() : '')
    || tr(ctx, 'panels.layerPromptUntitled')
  const lines = [
    tr(ctx, 'panels.layerPromptTemplate', { name: templateName }),
    tr(ctx, 'panels.layerPromptId', { id }),
    tr(ctx, 'panels.layerPromptName', { name: label }),
  ]
  if (path.steps.length) lines.push(tr(ctx, 'panels.layerPromptPath', { path: scopePathLabel(ctx, path) }))
  return lines.join('\n')
}

/** 提示词中的图层 ID：元素取自身 id；表格单元格中间节点取单元格 id，缺 id 时回退可定位的路径 key。 */
function layerPromptId(ctx: ShellCtx, node: LayerTreeNode<RuntimeElement>): string | null {
  if (node.element) return node.element.id
  const last = node.path.steps[node.path.steps.length - 1]
  if (node.type !== 'table-cell' || last?.relation !== 'cell') return null
  const hit = resolveTableCellPath({ elements: ctx.store.templateData.elements as RuntimeElement[] }, node.path)
  const id = typeof hit?.cell.id === 'string' ? hit.cell.id.trim() : ''
  return id || elementPathKey(node.path)
}

/** 图层面板（可折叠树）：根层按 zIndex 降序，嵌套层按 children/cells 数组顺序；表格只展开有嵌套的单元格。 */
export function layersPane(ctx: ShellCtx) {
  const s = ctx.store
  const st = ctx.state
  // 会话内展开态：缺省视为全部折叠；与字段折叠同构，直接改 state + repaint，不经动作分发
  const expanded = st.expandedLayerPaths ?? (st.expandedLayerPaths = new Set<string>())
  const selected = s.elements.filter(e => s.selectedIds.has(e.id))
  const canGroup = selected.length >= 2
  const canUngroup = selected.some(e => !!(e.options as { groupId?: string }).groupId)
  const zoneTag = (el: RuntimeElement) => el.zone === 'header' ? tr(ctx, 'panels.k153') : el.zone === 'footer' ? tr(ctx, 'panels.k154') : ''
  const scope = ctx.scopePath ?? null
  const nestedKey = s.nestedSelection ? elementPathKey(s.nestedSelection) : null
  const cellOnlySelection = !!s.selectedTableCell

  // collectLayerTree 的根节点顺序即模板顺序；根层另按 zIndex 降序（保持现状）
  const roots = collectLayerTree({ elements: s.elements as RuntimeElement[] })
    .sort((a, b) => ((b.element?.options as { zIndex?: number } | undefined)?.zIndex ?? 0)
      - ((a.element?.options as { zIndex?: number } | undefined)?.zIndex ?? 0))

  const toggle = (key: string) => {
    if (expanded.has(key)) expanded.delete(key)
    else expanded.add(key)
    ctx.repaint()
  }

  const renderNode = (node: LayerTreeNode<RuntimeElement>, depth: number): unknown[] => {
    const key = elementPathKey(node.path)
    const isExpanded = expanded.has(key)
    const element = node.element
    const isCellNode = node.type === 'table-cell'
    const icon = isCellNode ? 'Table2' : getElementLayerIcon(element?.printElementType.type)
    const lastStep = node.path.steps[node.path.steps.length - 1]
    const cellPos = isCellNode && lastStep?.relation === 'cell' ? lastStep : null
    const label = cellPos
      ? tr(ctx, 'panels.layerCell', { row: cellPos.row + 1, col: cellPos.column + 1 })
      : element ? layerLabel(element, ctx) : ''
    const isScopeNode = !!scope && elementPathKey(scope) === key
    const isScopeDirectChild = !!scope && isDirectChildElementPath(scope, node.path)
    const isScopeLocked = !!scope && !isScopeNode && !isScopeDirectChild
    const isActive = isScopeNode
      ? false
      : depth === 0
        ? s.selectedIds.has(node.path.rootId) && !cellOnlySelection && !scope
        : nestedKey === key
    // 可复制的图层：普通元素取自身，表格单元格中间节点也能复制（element 为空）
    const promptId = isActive ? layerPromptId(ctx, node) : null
    const promptText = promptId ? layerAiPrompt(ctx, node.path, promptId, label) : ''
    // 当前项标记：有嵌套选中时只看嵌套路径，否则看根选中；供滚动定位与测试使用
    const isCurrent = nestedKey ? nestedKey === key : depth === 0 && s.selectedIds.has(node.path.rootId)
    const expandable = node.children.length > 0
    const dataset: Record<string, string> = {}
    if (depth === 0 && element) dataset.layerId = node.path.rootId
    if (isCellNode) dataset.layerType = 'table-cell'
    if (isCurrent) dataset.layerCurrent = ''
    if (isScopeNode) dataset.layerScope = 'true'
    if (isScopeLocked) dataset.layerLocked = 'true'
    const scopeClick = (ev: Event) => {
      ev.stopPropagation()
      if (!scope) return
      if (isScopeNode) return
      if (!isScopeDirectChild) {
        ctx.fire('scope-notice', 'canvas.scopeNoticeCrossLayer')
        return
      }
      ctx.fire('scope-select-path', node.path)
    }
    const scopeDblclick = () => {
      if (!scope) return
      if (!isScopeDirectChild) {
        ctx.fire('scope-notice', isScopeNode ? 'canvas.scopeNoticeCrossLayer' : 'canvas.scopeNoticeCrossLayer')
        return
      }
      const locked = element?.options.locked === true
      if (locked) {
        ctx.fire('scope-select-path', node.path)
        ctx.fire('scope-notice', 'canvas.scopeNoticeLocked')
        return
      }
      ctx.fire('scope-open-path', node.path)
    }
    const editCell = (() => {
      if (!isCellNode || scope) return null
      const hit = resolveTableCellPath({ elements: s.templateData.elements as RuntimeElement[] }, node.path)
      const reasonKey = hit?.table.options.locked
        ? 'canvas.scopeLockedCell'
        : hit?.cell.merged
          ? 'canvas.scopeMergedCell'
          : ''
      const reason = reasonKey ? tr(ctx, reasonKey) : ''
      const actionTitle = reason || tr(ctx, 'panels.editCellLayoutAria', {
        row: cellPos ? cellPos.row + 1 : 1,
        col: cellPos ? cellPos.column + 1 : 1,
      })
      return h('button', {
        type: 'button',
        class: 'layer-edit-cell',
        dataset: { layerEditCell: '' },
        'aria-disabled': reasonKey ? 'true' : 'false',
        'aria-label': actionTitle,
        title: actionTitle,
        onClick: (ev: Event) => {
          ev.stopPropagation()
          if (reasonKey) { ctx.fire('scope-notice', { key: reasonKey }); return }
          ctx.fire('cell-enter-layout', node.path)
        },
      }, [tr(ctx, 'panels.editCellLayout')])
    })()
    const row = h('div', {
      class: `layer-item${depth > 0 ? ' layer-child' : ''}${isActive ? ' active' : ''}${isCellNode ? ' layer-cell-node' : ''}${isScopeNode ? ' layer-scope-node' : ''}${isScopeLocked ? ' layer-locked' : ''}`,
      style: depth > 0 ? { paddingLeft: `${8 + depth * 14}px` } : {},
      dataset,
      onMousedown: !scope
        ? (ev: Event) => ctx.fire('layer-mousedown', {
          id: node.path.rootId,
          path: node.path,
          event: ev,
          elementType: element ? String(element.printElementType?.type ?? '') : node.type,
          locked: element?.options.locked === true,
        })
        : undefined,
      onClick: scope ? scopeClick : (ev: Event) => {
        if (depth === 0) s.selectElement(node.path.rootId, (ev as MouseEvent).ctrlKey || (ev as MouseEvent).metaKey)
        else s.setNestedSelection(node.path)
      },
      onDblclick: scope ? scopeDblclick : undefined,
    }, [      expandable
        ? h('button', {
          type: 'button', class: 'layer-expand-btn',
          title: isExpanded ? tr(ctx, 'panels.collapseLayer') : tr(ctx, 'panels.expandLayer'),
          'aria-label': isExpanded ? tr(ctx, 'panels.collapseLayer') : tr(ctx, 'panels.expandLayer'),
          'aria-expanded': String(isExpanded),
          dataset: { layerExpand: '' },
          text: isExpanded ? '▾' : '▸',
          onMousedown: (ev: Event) => { ev.stopPropagation() },
          onClick: (ev: Event) => { ev.stopPropagation(); toggle(key) },
        })
        : h('span', { class: 'layer-expand-spacer' }),
      h('span', { class: 'layer-icon', 'data-icon': icon ?? 'Shapes', html: iconMarkup(icon, 12) }),
      h('span', { class: 'layer-name', text: label }),
      isScopeNode ? h('span', { class: 'layer-scope-badge', text: tr(ctx, 'canvas.scopeLabel') }) : '',
      isScopeLocked ? h('span', { class: 'layer-lock-mark', text: '🔒', 'aria-label': tr(ctx, 'canvas.scopeNoticeLocked') }) : '',
      depth === 0 && element && zoneTag(element) ? h('span', { class: 'layer-zone', text: zoneTag(element) }) : '',
      depth === 0 && element ? h('span', { class: 'layer-zindex', text: `z:${element.options.zIndex ?? 0}` }) : '',
      promptId ? h('button', {
        type: 'button', class: 'layer-copy-prompt',
        'aria-label': tr(ctx, 'panels.copyLayerPrompt'),
        dataset: { test: 'copy-layer-prompt', layerKey: key, tip: `${tr(ctx, 'panels.copyLayerPrompt')}\n${promptText}` },
        html: iconSvg('Copy', 12),
        onMousedown: (ev: Event) => { ev.stopPropagation() },
        onClick: (ev: Event) => {
          ev.stopPropagation()
          copyTextToClipboard(promptText).then((ok) => {
            if (!ok) return
            st.copiedLayerKey = key
            ctx.repaint()
            setTimeout(() => {
              if (st.copiedLayerKey !== key) return
              st.copiedLayerKey = ''
              ctx.repaint()
            }, 1200)
          })
        },
      }) : '',
      isActive && st.copiedLayerKey === key ? h('span', { class: 'copy-hint', text: tr(ctx, 'panels.k151') }) : '',
      editCell,
    ].filter(Boolean))
    return isExpanded
      ? [row, ...node.children.flatMap(child => renderNode(child, depth + 1))]
      : [row]
  }

  return h('div', { class: 'layer-panel' }, [
    h('div', { class: 'panel-title', text: tr(ctx, 'panels.k155') }),
    ...roots.flatMap(root => renderNode(root, 0)),
    roots.length ? h('div', { class: 'layer-actions' }, [
      ...([['top', tr(ctx, 'panels.k156'), 'ArrowUpToLine'], ['up', tr(ctx, 'panels.k157'), 'ArrowUp'], ['down', tr(ctx, 'panels.k158'), 'ArrowDown'], ['bottom', tr(ctx, 'panels.k159'), 'ArrowDownToLine']] as const).map(([dir, title, icon]) =>
        h('button', {
          type: 'button', class: 'pd-button small', title,
          html: iconSvg(icon, 14),
          onClick: () => ctx.fire('move-layer', dir),
        })),
    ]) : '',
    (canGroup || canUngroup) ? h('div', { class: 'layer-actions' }, [
      canGroup ? h('button', {
        type: 'button', class: 'pd-button small', title: tr(ctx, 'panels.k160'),
        html: iconSvg('Group', 14), onClick: () => ctx.fire('group'),
      }) : '',
      canUngroup ? h('button', {
        type: 'button', class: 'pd-button small', title: tr(ctx, 'panels.k161'),
        html: iconSvg('Ungroup', 14), onClick: () => ctx.fire('ungroup'),
      }) : '',
    ].filter(Boolean)) : '',
  ].filter(Boolean))
}

export function renderPageTabs(ctx: ShellCtx) {
  const s = ctx.store
  const st = ctx.state
  const inScope = !!ctx.scopePath
  const multi = s.pages.length > 1
  const activeName = s.pages[s.activePageIndex]?.name || tr(ctx, 'panels.k162', { v0: s.activePageIndex + 1 })
  const tiling = s.tilingEnabled
  return h('div', { class: 'page-tabs' }, [
    h('div', { class: 'page-tabs-list' }, s.pages.map((p, i) => {
      if (st.renamingPage === i) {
        return h('input', {
          class: 'page-tab-rename',
          dataset: { test: 'page-rename-input', focusKey: `page-rename:${i}` },
          value: st.renameText ?? '',
          onInput: (ev: Event) => { st.renameText = (ev.target as HTMLInputElement).value },
          onBlur: () => commitRename(),
          onKeydown: (ev: Event) => {
            const k = ev as KeyboardEvent
            if (k.key === 'Enter') { commitRename(); return }
            if (k.key === 'Escape') { st.renamingPage = null; ctx.repaint() }
          },
        })
      }
      return h('button', {
        type: 'button',
        class: `page-tab${i === s.activePageIndex ? ' active' : ''}`,
        dataset: { tip: p.name ? tr(ctx, 'panels.k163', { v0: p.name }) : tr(ctx, 'panels.k164') },
        disabled: inScope,
        text: p.name || tr(ctx, 'panels.k165', { v0: i + 1 }),
        onClick: () => { if (!inScope) s.switchPage(i) },
        onDblclick: () => {
          if (inScope) return
          st.renamingPage = i; st.renameText = p.name ?? ''; ctx.repaint()
        },
      })
    })),
    h('div', { class: 'page-tabs-actions' }, [
      h('button', {
        type: 'button', dataset: { test: 'add-page', tip: tiling ? tr(ctx, 'panels.k166') : tr(ctx, 'panels.k167') },
        disabled: tiling || inScope, text: '＋', onClick: () => ctx.fire('add-page'),
      }),
      h('button', {
        type: 'button', dataset: { test: 'duplicate-page', tip: tiling ? tr(ctx, 'panels.k168') : tr(ctx, 'panels.k169', { v0: activeName }) },
        disabled: tiling || inScope, text: '⧉', onClick: () => ctx.fire('duplicate-page'),
      }),
      h('button', {
        type: 'button', dataset: { test: 'delete-page', tip: multi ? tr(ctx, 'panels.k170', { v0: activeName }) : tr(ctx, 'panels.k171') },
        disabled: !multi || inScope, text: '✕', onClick: () => ctx.fire('delete-page'),
      }),
      h('button', {
        type: 'button', dataset: { test: 'move-left', tip: tr(ctx, 'panels.k172', { v0: activeName }) },
        disabled: inScope || s.activePageIndex <= 0, text: '←', onClick: () => ctx.fire('move-page', -1),
      }),
      h('button', {
        type: 'button', dataset: { test: 'move-right', tip: tr(ctx, 'panels.k173', { v0: activeName }) },
        disabled: inScope || s.activePageIndex >= s.pages.length - 1, text: '→', onClick: () => ctx.fire('move-page', 1),
      }),
    ]),
  ])

  function commitRename() {
    const name = (st.renameText ?? '').trim()
    if (st.renamingPage !== null && name) s.renamePage(st.renamingPage, name)
    st.renamingPage = null
    ctx.repaint()
  }
}

export function renderStatusBar(ctx: ShellCtx) {
  const s = ctx.store
  const t = s.templateData
  // 与 Vue 3 轨的 paperLabel 同口径：预设名（含尺寸）+ 方向 + 实际长宽 + 出纸旋转提示
  const dim = getPaperDimensions(t)
  const orient = t.orientation === 'landscape' ? tr(ctx, 'panels.k174') : tr(ctx, 'panels.k175')
  const preset = PAPER_PRESETS[t.paperSize]
  const name = preset ? tr(ctx, preset.labelKey) : t.paperSize
  const rot = t.outputRotation
  const paper = `${name} ${orient} ${Math.round(dim.width)}×${Math.round(dim.height)}mm${rot ? tr(ctx, 'panels.paperRotated', { rot }) : ''}`
  return h('div', { class: 'status-bar' }, [
    // Vue 3 轨的坐标位是 v-if，无坐标时不占位：这里用 display 同步隐藏
    h('span', { class: 'status-item coord', dataset: { coord: '' }, style: { display: 'none' } }),
    h('span', { class: 'status-item', text: tr(ctx, 'panels.k176', { v0: s.scale }) }),
    h('span', {
      class: 'status-item',
      text: tr(ctx, 'panels.statusElements', {
        count: s.elements.length,
        selected: s.selectedIds.size ? tr(ctx, 'panels.statusSelected', { n: s.selectedIds.size }) : '',
      }),
    }),
    h('span', { class: 'status-item status-version', text: `v${CANVAS_VERSION}` }),
    h('span', { class: 'status-item status-paper', text: paper }),
    ctx.scopePath
      ? h('span', {
          class: 'status-item status-scope',
          dataset: { statusScope: '' },
          text: tr(ctx, 'canvas.scopeStatus', { path: scopePathLabel(ctx, ctx.scopePath) }),
        })
      : '',
    ctx.scopeNotice
      ? h('span', {
          class: 'status-item status-scope-notice',
          dataset: { statusScopeNotice: '' },
          role: 'status',
          text: ctx.scopeNotice,
        })
      : '',
  ])
}
