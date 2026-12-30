// 属性台「规则」页签：按页面全部元素分组展示规则（折叠面板），与画布选区双向同步。
// 写回仍复用现有 store 路径与 renderVisualRulesEditor，不另建规则引擎或第二套画布选区真源。
import { elementPathKey, isDirectChildElementPath } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import type { DynamicRule, ElementOptions, RuntimeElement } from '@worm-print-platform/core/designer'
import { findMainCell, normalizeSelection, resolveCellGroupMode } from '@worm-print-platform/core/designer'
import { getElementPropertyGroup } from '../core/element-definitions'
import { h } from '../core/h'
import type { El } from '../core/h'
import { tr } from './controls'
import type { ShellCtx } from './controls'
import { designRowContext, renderVisualRulesEditor } from './dynamic-editor'
import type { EditorOptions } from './dynamic-editor'
import { applyLockedControls, lockedHint } from './locked-controls'
import { layerLabel, layerTypeLabel, scopePathLabel } from './panels'
import {
  buildPageKeyElementsRule, PAGE_KEY_ELEMENTS_RULE_ID, pageKeyElementFields,
  pageKeyElementsPreview, parsePageKeyElementsRule, type PageKeyElementsMode, type RuleField,
} from './rule-defaults'
import { commitTableOptions } from './table-props'

export interface RuleSubTarget {
  /** 分组内目标 key：'row:i' / 'cell:r:c' */
  key: string
  title: string
  pathLabel: string
  code: string
  editor: EditorOptions
}

export interface RuleElementGroup {
  /** elementPathKey(path)，分组与选中同步的稳定键 */
  key: string
  path: ElementPath
  element: RuntimeElement
  name: string
  type: string
  pathLabel: string
  code: string
  editor: EditorOptions
  locked: boolean
  subTargets: RuleSubTarget[]
}

interface ActiveSelection {
  groupKey: string
  targetKey: string
}

function zoneLabel(ctx: ShellCtx, el: RuntimeElement): string {
  if (el.zone === 'header') return tr(ctx, 'canvas.k11')
  if (el.zone === 'footer') return tr(ctx, 'canvas.k12')
  return tr(ctx, 'propertyPanel.rulesTargetBody')
}

function elementTypeScope(el: RuntimeElement): EditorOptions['scope'] {
  const type = el.printElementType.type
  if (type === 'checkboxLabel') return 'checkbox'
  if (type === 'image') return 'image'
  return getElementPropertyGroup(type)
}

function basePathOf(ctx: ShellCtx, el: RuntimeElement, path: ElementPath): string {
  if (path.steps.length > 0) return scopePathLabel(ctx, path)
  if (ctx.scopePath) return scopePathLabel(ctx, ctx.scopePath)
  return zoneLabel(ctx, el)
}

/** 元素自身（含整表）规则编辑器：写回路径按顶层/嵌套分别落在 updateElement / updateElementAtPath */
function elementEditor(ctx: ShellCtx, el: RuntimeElement, path: ElementPath, groupKey: string): EditorOptions {
  const s = ctx.store
  const o = el.options
  const type = el.printElementType.type
  const nonFlow = !ctx.scopePath
    && (el.zone === 'header' || el.zone === 'footer' || !!o.fixed || !!o.repeatOnEveryPage)
  return {
    scope: type === 'table' ? 'table' : elementTypeScope(el),
    values: o,
    binding: type === 'image' ? o.src : o.formatter,
    nonFlow,
    rules: o.rules,
    designData: ctx.host.designData?.[0],
    groupKey,
    targetKey: 'element',
    onUpdateRules: next => {
      const patch: Partial<ElementOptions> = { rules: next }
      if (path.steps.length > 0) s.updateElementAtPath(path, patch)
      else s.updateElement(el.id, patch)
    },
  }
}

/** 表格行/单元格子目标：有规则或当前画布选中的行/格都展示，写回沿用 commitTableOptions */
function tableSubTargets(ctx: ShellCtx, el: RuntimeElement, groupKey: string, active: ActiveSelection | null): RuleSubTarget[] {
  const rows = el.options.tableRows ?? []
  const tableLabel = layerLabel(el, ctx)
  const out: RuleSubTarget[] = []
  rows.forEach((row, ri) => {
    const rowNo = ri + 1
    const isActiveRow = active?.groupKey === groupKey && active.targetKey === `row:${ri}`
    if (row.rules?.length || isActiveRow) {
      const key = `row:${ri}`
      out.push({
        key,
        title: `${tr(ctx, 'propertyPanel.rulesTargetRow')} (${rowNo})`,
        pathLabel: `${tableLabel} › ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })}`,
        code: tr(ctx, 'propertyPanel.rulesCodeRow'),
        editor: {
          titleKey: 'dynamicEditor.rowRulesTitle',
          scope: 'row',
          dataRow: row.type === 'data',
          values: row,
          binding: row.cells.find(c => c.formatter?.startsWith('{'))?.formatter,
          rules: row.rules,
          designData: designRowContext(el, ri, ctx.host.designData?.[0]),
          groupKey,
          targetKey: key,
          onUpdateRules: next => commitTableOptions(ctx, el, {
            tableRows: rows.map((r, i) => i === ri ? { ...r, rules: next } : r),
          }),
        },
      })
    }
    row.cells.forEach((cell, ci) => {
      const key = `cell:${ri}:${ci}`
      const isActiveCell = active?.groupKey === groupKey && active.targetKey === key
      if (cell.merged || (!cell.rules?.length && !isActiveCell)) return
      const colNo = ci + 1
      out.push({
        key,
        title: `${tr(ctx, 'propertyPanel.rulesTargetCell')} (${rowNo},${colNo})`,
        pathLabel: `${tableLabel} › ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })} › ${tr(ctx, 'propertyPanel.rulesColLabel', { col: colNo })}`,
        code: tr(ctx, 'propertyPanel.rulesCodeCell'),
        editor: {
          titleKey: 'dynamicEditor.cellRulesTitle',
          scope: (cell.cellType ?? 'text') === 'text' ? 'cell' : 'mediaCell',
          dataRow: row.type === 'data',
          binding: cell.formatter,
          values: cell,
          rules: cell.rules,
          designData: designRowContext(el, ri, ctx.host.designData?.[0]),
          groupKey,
          targetKey: key,
          onUpdateRules: (next: DynamicRule[] | undefined) => commitTableOptions(ctx, el, {
            tableRows: rows.map((r, i) => i === ri
              ? { ...r, cells: r.cells.map((c, j) => j === ci ? { ...c, rules: next } : c) }
              : r),
          }),
        },
      })
    })
  })
  return out
}

/** 收集当前页（或当前作用域下）全部元素及其可解析路径，按元素分组展示 */
function collectGroups(ctx: ShellCtx): RuleElementGroup[] {
  const s = ctx.store
  const entries: { el: RuntimeElement; path: ElementPath }[] = []
  const walk = (el: RuntimeElement, path: ElementPath) => {
    entries.push({ el, path })
    const children = (Array.isArray(el.options.children) ? el.options.children : []) as RuntimeElement[]
    for (const child of children) {
      walk(child, { rootId: path.rootId, steps: [...path.steps, { relation: 'children', id: child.id }] })
    }
    const rows = el.options.tableRows ?? []
    rows.forEach((row, ri) => {
      row.cells.forEach((cell, ci) => {
        const cellChildren = (Array.isArray(cell.children) ? cell.children : []) as RuntimeElement[]
        for (const child of cellChildren) {
          walk(child, {
            rootId: path.rootId,
            steps: [...path.steps, { relation: 'cell', row: ri, column: ci }, { relation: 'children', id: child.id }],
          })
        }
      })
    })
  }
  if (ctx.scopePath) {
    const scopeEl = s.resolvePath(ctx.scopePath)?.element
    const children = (Array.isArray(scopeEl?.options.children) ? scopeEl!.options.children : []) as RuntimeElement[]
    for (const child of children) {
      walk(child, {
        rootId: ctx.scopePath.rootId,
        steps: [...ctx.scopePath.steps, { relation: 'children', id: child.id }],
      })
    }
  } else {
    for (const el of s.templateData.elements as RuntimeElement[]) {
      walk(el, { rootId: el.id, steps: [] })
    }
  }
  const active = activeSelection(ctx)
  return entries.map(({ el, path }) => {
    const key = elementPathKey(path)
    return {
      key,
      path,
      element: el,
      name: layerLabel(el, ctx),
      type: layerTypeLabel(el, ctx),
      pathLabel: basePathOf(ctx, el, path),
      code: tr(ctx, 'propertyPanel.rulesCodeElement'),
      editor: elementEditor(ctx, el, path, key),
      locked: !!ctx.scopePath && !!s.scopeActionRejection(path),
      subTargets: el.printElementType.type === 'table' ? tableSubTargets(ctx, el, key, active) : [],
    }
  })
}

/** 从唯一选区真源解析当前高亮的元素分组与目标 */
function activeSelection(ctx: ShellCtx): ActiveSelection | null {
  const s = ctx.store
  if (ctx.scopePath) {
    const sel = s.nestedSelection
    return sel && isDirectChildElementPath(ctx.scopePath, sel)
      ? { groupKey: elementPathKey(sel), targetKey: 'element' }
      : null
  }
  const sel = s.nestedSelection
  if (sel) {
    const steps = [...sel.steps]
    const cellStep = steps[steps.length - 1]
    if (cellStep?.relation === 'cell') {
      const parent = steps.slice(0, -1)
      if (!parent.length) return null
      const groupKey = elementPathKey({ rootId: sel.rootId, steps: parent })
      const tsel = s.tableSelection
      if (tsel && tsel.r1 === tsel.r2 && tsel.c1 === tsel.c2) {
        return { groupKey, targetKey: `cell:${tsel.r1}:${tsel.c1}` }
      }
      return { groupKey, targetKey: `cell:${cellStep.row}:${cellStep.column}` }
    }
    return { groupKey: elementPathKey(sel), targetKey: 'element' }
  }
  const tsel = s.tableSelection
  if (tsel) {
    const groupKey = elementPathKey({ rootId: tsel.elementId, steps: [] })
    const rows = s.elements.find(e => e.id === tsel.elementId)?.options.tableRows ?? []
    const rect = normalizeSelection(rows, { r: tsel.r1, c: tsel.c1 }, { r: tsel.r2, c: tsel.c2 })
    const mode = resolveCellGroupMode(rows, rect)
    if (mode.mode === 'single') {
      const main = findMainCell(rows, rect.r1, rect.c1)
      return { groupKey, targetKey: `cell:${main.r}:${main.c}` }
    }
    if (rect.r1 === rect.r2 && rect.c1 === 0 && rect.c2 === (rows[rect.r1]?.cells.length ?? 0) - 1) {
      return { groupKey, targetKey: `row:${rect.r1}` }
    }
    return { groupKey, targetKey: 'element' }
  }
  if (s.selectedIds.size === 1) {
    const el = s.selectedElement
    if (el) return { groupKey: elementPathKey({ rootId: el.id, steps: [] }), targetKey: 'element' }
  }
  return null
}

/** 当前画布选区对应的规则分组 key，供设计器在选区变化时滚动定位 */
export function activeRuleGroupKey(ctx: ShellCtx): string | null {
  return activeSelection(ctx)?.groupKey ?? null
}

/** 规则面板选中某条规则 → 画布选中该规则所属元素（嵌套元素走路径，表格行/格走 tableSelection） */
function selectCanvasTarget(ctx: ShellCtx, group: RuleElementGroup, targetKey: string): void {
  const s = ctx.store
  if (ctx.scopePath && (group.path.steps.length === 0 || !isDirectChildElementPath(ctx.scopePath, group.path))) {
    ctx.fire('drill-close')
  }
  const rowMatch = /^row:(\d+)$/.exec(targetKey)
  const cellMatch = /^cell:(\d+):(\d+)$/.exec(targetKey)
  if (rowMatch || cellMatch) {
    s.selectOne(group.element.id)
    if (rowMatch) {
      const r = Number(rowMatch[1])
      const count = group.element.options.tableRows?.[r]?.cells.length ?? 0
      s.setTableSelection({ elementId: group.element.id, r1: r, c1: 0, r2: r, c2: Math.max(0, count - 1) })
    } else {
      const r = Number(cellMatch![1])
      const c = Number(cellMatch![2])
      s.setTableSelection({ elementId: group.element.id, r1: r, c1: c, r2: r, c2: c })
    }
    return
  }
  if (group.path.steps.length > 0) s.setNestedSelection(group.path)
  else s.selectOne(group.element.id)
}

/** 当前目标下被选中的规则下标；画布选中元素且尚无显式选择时默认高亮第一条规则 */
function selectedRuleIndex(ctx: ShellCtx, groupKey: string, targetKey: string, rules: DynamicRule[], active: ActiveSelection | null): number {
  const sel = ctx.state.selectedRule
  if (sel && sel.groupKey === groupKey && sel.targetKey === targetKey) {
    if (sel.ruleId) {
      const byId = rules.findIndex(r => r.id === sel.ruleId)
      if (byId >= 0) return byId
    }
    if (sel.index < rules.length) return sel.index
  }
  return active && active.groupKey === groupKey && active.targetKey === targetKey && rules.length ? 0 : -1
}

function ruleSummary(ctx: ShellCtx, name: string, type: string, pathLabel: string, code: string): El {
  return h('div', { class: 'rule-target', dataset: { ruleTarget: '' } }, [
    h('div', { class: 'rule-target-top' }, [
      h('span', { class: 'rule-target-badge', text: tr(ctx, 'propertyPanel.rulesTargetHeading') }),
      h('span', { class: 'rule-target-path', title: pathLabel, text: pathLabel }),
    ]),
    h('div', { class: 'rule-target-main' }, [
      h('div', { class: 'rule-target-copy' }, [
        h('span', { class: 'rule-target-name', text: name }),
        h('span', { class: 'rule-target-type', text: type }),
      ]),
      h('span', { class: 'rule-target-code', text: code }),
    ]),
  ])
}

function renderEditor(ctx: ShellCtx, group: RuleElementGroup, sub: RuleSubTarget | null, active: ActiveSelection | null): El {
  const editor = sub ? sub.editor : group.editor
  const targetKey = sub ? sub.key : 'element'
  const rules = editor.rules ?? []
  const selectedIndex = selectedRuleIndex(ctx, group.key, targetKey, rules, active)
  const onSelectRule = (index: number, rule: DynamicRule) => {
    ctx.state.selectedRule = { groupKey: group.key, targetKey, index, ruleId: rule.id }
    ctx.state.revealRuleGroup = group.key
    selectCanvasTarget(ctx, group, targetKey)
    ctx.repaint()
  }
  return renderVisualRulesEditor(ctx, {
    ...editor,
    selectedRuleIndex: selectedIndex,
    onSelectRule,
  })
}

function pageKeyElementsText(ctx: ShellCtx, key: string): string {
  return tr(ctx, `dynamicEditor.pageKey.${key}`)
}

function keyElementFieldLabel(field: RuleField): string {
  return field.label && field.label !== field.key ? `${field.label} (${field.key})` : field.key
}

/** 页面关键元素草稿：首次进入或切页时按当前页已有规则初始化 */
function pageKeyElementsDraft(ctx: ShellCtx) {
  const pageIndex = ctx.store.activePageIndex
  const current = ctx.state.pageKeyElements
  if (current && current.pageIndex === pageIndex) return current
  const parsed = parsePageKeyElementsRule(ctx.store.templateData.rules)
  const draft = {
    pageIndex,
    fields: parsed?.fields ?? [],
    mode: parsed?.mode ?? ('all-missing' as PageKeyElementsMode),
  }
  ctx.state.pageKeyElements = draft
  return draft
}

/** 页面规则分组内的「关键元素缺失隐藏页面」可视化配置区块 */
function renderPageKeyElements(ctx: ShellCtx): El {
  const s = ctx.store
  const draft = pageKeyElementsDraft(ctx)
  const candidates = pageKeyElementFields(s.templateData, ctx.host.designData?.[0], ctx.host.fields)
  const candidateMap = new Map(candidates.map(field => [field.key, field]))
  for (const key of draft.fields) {
    if (!candidateMap.has(key)) candidateMap.set(key, { key, kind: 'unknown' })
  }
  const allCandidates = [...candidateMap.values()]
  const selected = new Set(draft.fields)
  const ordered = allCandidates.filter(field => selected.has(field.key)).map(field => field.key)
  const ruleName = pageKeyElementsText(ctx, 'ruleName')
  const previewRule = ordered.length
    ? buildPageKeyElementsRule(ordered, draft.mode, ruleName)
    : null
  const preview = pageKeyElementsPreview(ordered, draft.mode, ctx.host.designData?.[0])
  const previewText: Record<typeof preview, string> = {
    noFields: pageKeyElementsText(ctx, 'noFields'),
    noSample: pageKeyElementsText(ctx, 'noSample'),
    hidden: pageKeyElementsText(ctx, 'hidden'),
    kept: pageKeyElementsText(ctx, 'kept'),
  }
  const previewClass = preview === 'hidden' ? ' matched' : preview === 'kept' ? ' missed' : ''
  const toggleField = (key: string, checked: boolean) => {
    draft.fields = checked
      ? [...new Set([...draft.fields, key])]
      : draft.fields.filter(item => item !== key)
    ctx.repaint()
  }
  const writeRule = () => {
    if (!previewRule) return
    const rules = s.templateData.rules ?? []
    const index = rules.findIndex(rule => rule.id === PAGE_KEY_ELEMENTS_RULE_ID)
    const next = index >= 0
      ? rules.map((rule, i) => i === index ? previewRule : rule)
      : [...rules, previewRule]
    s.updateTemplateData({ rules: next })
  }
  const undo = () => {
    ctx.state.pageKeyElements = null
    s.undo()
  }
  const rows: El[] = [
    h('div', { class: 'pd-rule-line' }, [
      h('span', { class: 'pd-label', text: pageKeyElementsText(ctx, 'title') }),
      h('span', {
        class: `pd-rule-state pd-page-key-state${previewClass}`,
        dataset: { pageKeyState: preview },
        role: 'status',
        text: previewText[preview],
      }),
    ]),
  ]
  if (s.pages.length > 1) {
    rows.push(h('div', { class: 'pd-rule-line' }, [
      h('span', { class: 'pd-label', text: pageKeyElementsText(ctx, 'page') }),
      h('select', {
        class: 'pd-select pd-page-key-page',
        'aria-label': pageKeyElementsText(ctx, 'page'),
        onChange: (ev: Event) => {
          const index = Number((ev.currentTarget as HTMLSelectElement).value)
          if (!Number.isInteger(index) || index === s.activePageIndex) return
          ctx.state.pageKeyElements = null
          s.switchPage(index)
          ctx.repaint()
        },
      }, s.pages.map((page, index) => h('option', {
        value: String(index),
        selected: index === s.activePageIndex,
        text: page.name || tr(ctx, 'panels.k162', { v0: index + 1 }),
      }))),
    ]))
  }
  rows.push(h('div', { class: 'pd-rule-line' }, [
    h('span', { class: 'pd-label', text: pageKeyElementsText(ctx, 'fields') }),
  ]))
  rows.push(allCandidates.length
    ? h('div', {
        class: 'pd-key-elements-list',
        role: 'group',
        'aria-label': pageKeyElementsText(ctx, 'fields'),
      }, allCandidates.map(field => h('label', {
        class: 'pd-checkbox',
        title: field.sample !== undefined ? `${field.key} · ${String(field.sample)}` : field.key,
      }, [
        h('input', {
          type: 'checkbox',
          class: 'pd-key-element-check',
          value: field.key,
          checked: selected.has(field.key),
          onChange: (ev: Event) => toggleField(field.key, (ev.currentTarget as HTMLInputElement).checked),
        }),
        h('span', { text: keyElementFieldLabel(field) }),
      ])))
    : h('p', { class: 'pd-hint', text: pageKeyElementsText(ctx, 'noCandidates') }))
  rows.push(h('div', { class: 'pd-rule-line' }, [
    h('span', { class: 'pd-label', text: pageKeyElementsText(ctx, 'mode') }),
    h('select', {
      class: 'pd-select pd-page-key-mode',
      'aria-label': pageKeyElementsText(ctx, 'mode'),
      onChange: (ev: Event) => {
        draft.mode = (ev.currentTarget as HTMLSelectElement).value === 'any-missing'
          ? 'any-missing'
          : 'all-missing'
        ctx.repaint()
      },
    }, [
      h('option', {
        value: 'all-missing', selected: draft.mode === 'all-missing',
        text: pageKeyElementsText(ctx, 'modeAll'),
      }),
      h('option', {
        value: 'any-missing', selected: draft.mode === 'any-missing',
        text: pageKeyElementsText(ctx, 'modeAny'),
      }),
    ]),
  ]))
  if (previewRule) {
    rows.push(h('div', { class: 'pd-rule-line' }, [
      h('span', { class: 'pd-label', text: pageKeyElementsText(ctx, 'json') }),
    ]))
    rows.push(h('pre', {
      class: 'pd-key-elements-json',
      dataset: { pageKeyJson: '' },
      'aria-label': pageKeyElementsText(ctx, 'json'),
      text: JSON.stringify(previewRule, null, 2),
    }))
  }
  rows.push(h('div', { class: 'pd-rule-line' }, [
    h('button', {
      type: 'button',
      class: 'pd-button primary small pd-page-key-write',
      disabled: !previewRule,
      text: pageKeyElementsText(ctx, 'write'),
      onClick: writeRule,
    }),
    h('button', {
      type: 'button',
      class: 'pd-button small pd-page-key-undo',
      disabled: !s.canUndo,
      text: pageKeyElementsText(ctx, 'undo'),
      onClick: undo,
    }),
  ]))
  return h('div', {
    class: 'pd-rule-card pd-page-key-elements',
    dataset: { pageKeyElements: '' },
  }, rows)
}

/** 页面级规则分组：整页层级顶部独立折叠面板，写回当前页 templateData.rules（多页模板按当前页写回） */
function renderPageRuleGroup(ctx: ShellCtx): El {
  const t = ctx.store.templateData
  const key = 'page'
  const rules = t.rules ?? []
  const isOpen = ctx.state.ruleGroupToggles?.get(key) ?? false
  const name = tr(ctx, 'propertyPanel.rulesPageGroup')
  const type = tr(ctx, 'propertyPanel.tabShort.page')
  const pathLabel = t.name && t.name !== name ? `${name} › ${t.name}` : name
  const meta = { ruleGroupKey: key, rulePageGroup: '' }
  const head = h('button', {
    type: 'button', class: 'rule-group-head',
    'data-rule-group-toggle': key,
    'aria-expanded': isOpen ? 'true' : 'false',
    'aria-controls': 'pd-rule-group-page',
    title: pathLabel,
    onClick: () => {
      if (!ctx.state.ruleGroupToggles) ctx.state.ruleGroupToggles = new Map()
      ctx.state.ruleGroupToggles.set(key, !isOpen)
      ctx.repaint()
    },
  }, [
    h('span', { class: 'rule-group-chevron', text: isOpen ? '▾' : '▸', 'aria-hidden': 'true' }),
    h('span', { class: 'rule-group-copy' }, [
      h('span', { class: 'rule-group-name', text: name }),
      h('span', { class: 'rule-group-type', text: type }),
    ]),
    h('span', {
      class: `rule-group-count${rules.length ? ' has-rules' : ''}`,
      text: String(rules.length),
    }),
  ])
  if (!isOpen) {
    return h('div', { class: 'rule-group rule-group-page', dataset: meta }, [head])
  }
  const multiPage = ctx.store.pages.length > 1
  const code = multiPage ? 'pages[i].rules' : tr(ctx, 'propertyPanel.rulesCodePage')
  const editor: EditorOptions = {
    scope: 'page',
    titleKey: 'dynamicEditor.pageRulesTitle',
    values: t,
    rules,
    multiPage,
    designData: ctx.host.designData?.[0],
    groupKey: key,
    targetKey: 'page',
    onUpdateRules: next => ctx.store.updateTemplateData({ rules: next }),
  }
  const body = h('div', {
    class: 'rule-group-body', id: 'pd-rule-group-page', dataset: { ruleGroupBody: key },
  }, [
    ruleSummary(ctx, name, type, pathLabel, code),
    renderPageKeyElements(ctx),
    renderVisualRulesEditor(ctx, {
      ...editor,
      selectedRuleIndex: selectedRuleIndex(ctx, key, 'page', rules, null),
      onSelectRule: (index, rule) => {
        // 页面规则不对应画布元素：仅高亮规则条目，不改动画布选区
        ctx.state.selectedRule = { groupKey: key, targetKey: 'page', index, ruleId: rule.id }
        ctx.repaint()
      },
    }),
  ] as never)
  return h('div', { class: 'rule-group rule-group-page is-open', dataset: meta }, [head, body])
}

/** 规则页签内容：按页面元素分组的折叠面板，默认折叠；画布选中元素时自动高亮并展开对应分组。 */
export function renderRulesTab(ctx: ShellCtx): El {
  const groups = collectGroups(ctx)
  const active = activeSelection(ctx)
  if (!groups.length && ctx.scopePath) {
    return h('div', { class: 'pd-field rule-empty', dataset: { ruleEmpty: '' } }, [
      h('b', { text: tr(ctx, 'propertyPanel.rulesEmptyNoTarget.title') }),
      h('p', { text: tr(ctx, 'propertyPanel.rulesEmptyNoTarget.desc') }),
    ])
  }
  const toggles = ctx.state.ruleGroupToggles
  const panels: El[] = ctx.scopePath ? [] : [renderPageRuleGroup(ctx)]
  panels.push(...groups.map(group => {
    const isActive = active?.groupKey === group.key
    const isOpen = toggles?.get(group.key) ?? isActive
    const ruleCount = (group.editor.rules?.length ?? 0)
      + group.subTargets.reduce((n, sub) => n + (sub.editor.rules?.length ?? 0), 0)
    const head = h('button', {
      type: 'button',
      class: 'rule-group-head',
      'data-rule-group-toggle': group.key,
      'aria-expanded': isOpen ? 'true' : 'false',
      'aria-controls': `pd-rule-group-${group.key}`,
      title: group.pathLabel,
      onClick: () => {
        if (!toggles) ctx.state.ruleGroupToggles = new Map()
        ctx.state.ruleGroupToggles!.set(group.key, !isOpen)
        ctx.repaint()
      },
    }, [
      h('span', { class: 'rule-group-chevron', text: isOpen ? '▾' : '▸', 'aria-hidden': 'true' }),
      h('span', { class: 'rule-group-copy' }, [
        h('span', { class: 'rule-group-name', text: group.name }),
        h('span', { class: 'rule-group-type', text: group.type }),
      ]),
      h('span', {
        class: `rule-group-count${ruleCount ? ' has-rules' : ''}`,
        text: String(ruleCount),
      }),
    ])
    if (!isOpen) {
      return h('div', {
        class: `rule-group${isActive ? ' is-active' : ''}`,
        dataset: { ruleGroupKey: group.key },
      }, [head])
    }
    const subPanel = (sub: RuleSubTarget) => h('div', {
      class: 'rule-sub-target',
      dataset: { ruleSubTarget: sub.key },
    }, [
      ruleSummary(ctx, sub.title, '', sub.pathLabel, sub.code),
      renderEditor(ctx, group, sub, active),
    ])
    // 画布选中的行/格子目标置顶，随后才是整表规则与其余已有规则的子目标
    const activeSub = active?.groupKey === group.key
      ? group.subTargets.find(sub => sub.key === active.targetKey)
      : undefined
    const body = h('div', {
      class: 'rule-group-body',
      id: `pd-rule-group-${group.key}`,
      dataset: { ruleGroupBody: group.key },
    }, [
      group.locked ? lockedHint(ctx) : '',
      ...(activeSub ? [subPanel(activeSub)] : []),
      ruleSummary(ctx, group.name, group.type, group.pathLabel, group.code),
      renderEditor(ctx, group, null, active),
      ...group.subTargets.filter(sub => sub !== activeSub).map(subPanel),
    ] as never)
    if (group.locked) applyLockedControls(body, ctx)
    return h('div', {
      class: `rule-group is-open${isActive ? ' is-active' : ''}`,
      dataset: { ruleGroupKey: group.key },
    }, [head, body])
  }))
  return h('div', { class: 'rule-groups', dataset: { ruleGroups: '' } }, panels)
}
