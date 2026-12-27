// 属性台「规则」页签：沿用 store / tableSelection / nestedSelection / scopePath 唯一选区真源，
// 复用 renderVisualRulesEditor 与现有 store 写回路径，不另建选中状态、不改规则引擎。
import { isDirectChildElementPath } from '@worm-print-platform/core'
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
import { commitTableOptions } from './table-props'

export interface RuleTargetSummary {
  name: string
  type: string
  path: string
  code: string
}

export interface RuleTarget {
  summary: RuleTargetSummary
  editor: EditorOptions
  /** 作用域内直接子节点被锁定/拒绝写入时，控件展示禁用态且不写回 */
  locked: boolean
}

export interface RuleEmpty {
  titleKey: string
  descKey: string
}

export type RuleTabResolution =
  | { target: RuleTarget; empty: null }
  | { target: null; empty: RuleEmpty }

/** 元素自身的路径：作用域内认直接子节点，整页认去掉 cell 步后的 nestedSelection */
function elementPathOf(ctx: ShellCtx, el: RuntimeElement): ElementPath | null {
  const s = ctx.store
  if (ctx.scopePath) {
    const sel = s.nestedSelection
    return sel && isDirectChildElementPath(ctx.scopePath, sel) && s.resolvePath(sel)?.element === el
      ? sel
      : null
  }
  const sel = s.nestedSelection
  if (!sel) return null
  const steps = [...sel.steps]
  while (steps.length > 0 && steps[steps.length - 1]!.relation === 'cell') steps.pop()
  const path = steps.length > 0 ? { rootId: sel.rootId, steps } : null
  return path && s.resolvePath(path)?.element === el ? path : null
}

function zoneLabel(ctx: ShellCtx, el: RuntimeElement): string {
  if (el.zone === 'header') return tr(ctx, 'canvas.k11')
  if (el.zone === 'footer') return tr(ctx, 'canvas.k12')
  return tr(ctx, 'propertyPanel.rulesTargetBody')
}

function empty(titleKey: string, descKey: string): RuleTabResolution {
  return { target: null, empty: { titleKey, descKey } }
}

function elementTypeScope(el: RuntimeElement): EditorOptions['scope'] {
  const type = el.printElementType.type
  if (type === 'checkboxLabel') return 'checkbox'
  if (type === 'image') return 'image'
  return getElementPropertyGroup(type)
}

/** 解析当前选区对应的唯一规则目标；无法唯一确定时返回空态，绝不写错目标。 */
export function resolveRuleTabTarget(
  ctx: ShellCtx,
  el: RuntimeElement | null,
  isMulti: boolean,
): RuleTabResolution {
  const s = ctx.store
  if (ctx.scopePath && !el) {
    return empty('propertyPanel.rulesEmptyScope.title', 'propertyPanel.rulesEmptyScope.desc')
  }
  if (isMulti) {
    return empty('propertyPanel.rulesEmptyMulti.title', 'propertyPanel.rulesEmptyMulti.desc')
  }
  if (!el) {
    return empty('propertyPanel.rulesEmptyNoTarget.title', 'propertyPanel.rulesEmptyNoTarget.desc')
  }

  const elPath = elementPathOf(ctx, el)
  const locked = !!(elPath && s.scopeActionRejection(elPath))
  const basePath = elPath && elPath.steps.length > 0
    ? scopePathLabel(ctx, elPath)
    : ctx.scopePath
      ? scopePathLabel(ctx, ctx.scopePath)
      : zoneLabel(ctx, el)

  if (el.printElementType.type !== 'table') {
    const o = el.options
    const scopeChild = !!ctx.scopePath
    const nonFlow = !scopeChild && (el.zone === 'header' || el.zone === 'footer' || !!o.fixed || !!o.repeatOnEveryPage)
    const type = el.printElementType.type
    return {
      target: {
        summary: {
          name: layerLabel(el, ctx),
          type: layerTypeLabel(el, ctx),
          path: basePath,
          code: tr(ctx, 'propertyPanel.rulesCodeElement'),
        },
        editor: {
          scope: elementTypeScope(el),
          values: o,
          binding: type === 'image' ? o.src : o.formatter,
          nonFlow,
          rules: o.rules,
          designData: ctx.host.designData?.[0],
          onUpdateRules: next => {
            const patch: Partial<ElementOptions> = { rules: next }
            if (elPath) s.updateElementAtPath(elPath, patch)
            else s.updateElement(el.id, patch)
          },
        },
        locked,
      },
      empty: null,
    }
  }

  // 表格：整表 / 单格（含合并格按主格）/ 明确整行选区，其余一律空态
  const sel = s.tableSelection
  const rows = el.options.tableRows ?? []
  if (!sel || sel.elementId !== el.id) {
    const o = el.options
    const nonFlow = !ctx.scopePath
      && (el.zone === 'header' || el.zone === 'footer' || !!o.fixed || !!o.repeatOnEveryPage)
    return {
      target: {
        summary: {
          name: layerLabel(el, ctx),
          type: tr(ctx, 'propertyPanel.rulesTargetTable'),
          path: basePath,
          code: tr(ctx, 'propertyPanel.rulesCodeElement'),
        },
        editor: {
          scope: 'table',
          values: o,
          nonFlow,
          rules: o.rules,
          designData: ctx.host.designData?.[0],
          onUpdateRules: next => commitTableOptions(ctx, el, { rules: next }),
        },
        locked,
      },
      empty: null,
    }
  }

  // 与画布选区同源：先按合并格归一化，再判定单选/多选，避免未归一化坐标误判为空
  const rect = normalizeSelection(rows, { r: sel.r1, c: sel.c1 }, { r: sel.r2, c: sel.c2 })
  const targetRow = rows[rect.r1]
  if (!targetRow) return empty('propertyPanel.rulesEmptyNoTarget.title', 'propertyPanel.rulesEmptyNoTarget.desc')
  const groupMode = resolveCellGroupMode(rows, rect)
  if (groupMode.count === 0) {
    return empty('propertyPanel.rulesEmptyNoTarget.title', 'propertyPanel.rulesEmptyNoTarget.desc')
  }
  if (targetRow.type === 'grid' && rect.r1 === rect.r2) {
    return empty('propertyPanel.rulesEmptyGrid.title', 'propertyPanel.rulesEmptyGrid.desc')
  }

  // 可写格只有 1 个：单格选区（跨行/跨列的合并格按主格解析）
  if (groupMode.mode === 'single') {
    const main = findMainCell(rows, rect.r1, rect.c1)
    const row = rows[main.r]
    const cell = row?.cells[main.c]
    if (!row || !cell || row.type === 'grid') {
      return empty('propertyPanel.rulesEmptyGrid.title', 'propertyPanel.rulesEmptyGrid.desc')
    }
    const rowNo = main.r + 1
    const colNo = main.c + 1
    const isTextCell = (cell.cellType ?? 'text') === 'text'
    return {
      target: {
        summary: {
          name: `${tr(ctx, 'propertyPanel.rulesTargetCell')} (${rowNo},${colNo})`,
          type: `${tr(ctx, 'propertyPanel.rulesTargetCell')} · ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })} / ${tr(ctx, 'propertyPanel.rulesColLabel', { col: colNo })}`,
          path: `${layerLabel(el, ctx)} › ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })} › ${tr(ctx, 'propertyPanel.rulesColLabel', { col: colNo })}`,
          code: tr(ctx, 'propertyPanel.rulesCodeCell'),
        },
        editor: {
          titleKey: 'dynamicEditor.cellRulesTitle',
          scope: isTextCell ? 'cell' : 'mediaCell',
          dataRow: row.type === 'data',
          binding: cell.formatter,
          values: cell,
          rules: cell.rules,
          designData: designRowContext(el, main.r, ctx.host.designData?.[0]),
          onUpdateRules: (next: DynamicRule[] | undefined) => commitTableOptions(ctx, el, {
            tableRows: rows.map((r, ri) => ri === main.r
              ? { ...r, cells: r.cells.map((c, ci) => ci === main.c ? { ...c, rules: next } : c) }
              : r),
          }),
        },
        locked,
      },
      empty: null,
    }
  }

  // 多格选区：仅「单行且覆盖全部列」按明确的表格行选区处理，其余拒绝写回
  if (rect.r1 === rect.r2 && rect.c1 === 0 && rect.c2 === targetRow.cells.length - 1 && targetRow.type !== 'grid') {
    const row = targetRow
    const rowNo = rect.r1 + 1
    return {
      target: {
        summary: {
          name: `${tr(ctx, 'propertyPanel.rulesTargetRow')} (${rowNo})`,
          type: `${tr(ctx, 'propertyPanel.rulesTargetRow')} · ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })}`,
          path: `${layerLabel(el, ctx)} › ${tr(ctx, 'propertyPanel.rulesRowLabel', { row: rowNo })}`,
          code: tr(ctx, 'propertyPanel.rulesCodeRow'),
        },
        editor: {
          titleKey: 'dynamicEditor.rowRulesTitle',
          scope: 'row',
          dataRow: row.type === 'data',
          values: row,
          binding: row.cells.find(c => c.formatter?.startsWith('{'))?.formatter,
          rules: row.rules,
          designData: designRowContext(el, rect.r1, ctx.host.designData?.[0]),
          onUpdateRules: next => commitTableOptions(ctx, el, {
            tableRows: rows.map((r, ri) => ri === rect.r1 ? { ...r, rules: next } : r),
          }),
        },
        locked,
      },
      empty: null,
    }
  }

  return empty('propertyPanel.rulesEmptyTableMulti.title', 'propertyPanel.rulesEmptyTableMulti.desc')
}

/** 规则页签内容：有目标时先展示作用对象摘要，再复用既有规则编辑器；空态不渲染任何可写控件。 */
export function renderRulesTab(ctx: ShellCtx, el: RuntimeElement | null, isMulti: boolean): El {
  const resolved = resolveRuleTabTarget(ctx, el, isMulti)
  if (!resolved.target) {
    return h('div', { class: 'pd-field rule-empty', dataset: { ruleEmpty: '' } }, [
      h('b', { text: tr(ctx, resolved.empty.titleKey) }),
      h('p', { text: tr(ctx, resolved.empty.descKey) }),
    ])
  }
  const { summary, editor, locked } = resolved.target
  const content = h('div', {
    class: `pd-field${locked ? ' scope-child-locked' : ''}`,
    'aria-disabled': locked ? 'true' : 'false',
    dataset: { ruleContent: '' },
  }, [
    locked ? lockedHint(ctx) : '',
    h('div', { class: 'rule-target', dataset: { ruleTarget: '' } }, [
      h('div', { class: 'rule-target-top' }, [
        h('span', { class: 'rule-target-badge', text: tr(ctx, 'propertyPanel.rulesTargetHeading') }),
        h('span', { class: 'rule-target-path', title: summary.path, text: summary.path }),
      ]),
      h('div', { class: 'rule-target-main' }, [
        h('div', { class: 'rule-target-copy' }, [
          h('span', { class: 'rule-target-name', text: summary.name }),
          h('span', { class: 'rule-target-type', text: summary.type }),
        ]),
        h('span', { class: 'rule-target-code', text: summary.code }),
      ]),
    ]),
    renderVisualRulesEditor(ctx, editor),
  ] as never)
  if (locked) applyLockedControls(content, ctx)
  return content
}
