import { CELL_DYNAMIC_KEYS, resolveDataSource, resolveTableRowDataRoot } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import {
  isValidDynamicTargetKey,
  t,
  type DynamicOptionKey,
  type DynamicRule,
  type RuleCondition,
  type RuleConditionGroup,
  type RuleConditionLeaf,
  type RuleConditionOperator,
} from '@worm-print-platform/core/designer'
import { safeEval } from '@worm-print-platform/core'
import { h } from '../core/h'
import { tr, type ShellCtx } from './controls'

export type DynamicRules = Partial<Record<DynamicOptionKey, string>> & Record<string, string | undefined>

export function parseDynamicRules(source: string, elementType?: string): DynamicRules {
  if (!source.trim()) return {}
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    throw new Error(t('dynamicEditor.invalidJson'))
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(t('dynamicEditor.invalidObject'))
  }
  for (const [key, expression] of Object.entries(value)) {
    if (!isValidDynamicTargetKey(key, elementType)) {
      throw new Error(t('dynamicEditor.unsupportedKey', { key }))
    }
    if (typeof expression !== 'string') {
      throw new Error(t('dynamicEditor.expressionNotString', { key }))
    }
  }
  return value as DynamicRules
}

export function stringifyDynamicRules(rules: DynamicRules | undefined): string {
  return JSON.stringify(rules ?? {}, null, 2)
}

const RULE_OPERATORS: ReadonlyArray<{ value: RuleConditionOperator; labelKey: string }> = [
  { value: 'eq', labelKey: 'dynamicEditor.op.eq' },
  { value: 'neq', labelKey: 'dynamicEditor.op.neq' },
  { value: 'gt', labelKey: 'dynamicEditor.op.gt' },
  { value: 'gte', labelKey: 'dynamicEditor.op.gte' },
  { value: 'lt', labelKey: 'dynamicEditor.op.lt' },
  { value: 'lte', labelKey: 'dynamicEditor.op.lte' },
  { value: 'in', labelKey: 'dynamicEditor.op.in' },
  { value: 'notIn', labelKey: 'dynamicEditor.op.notIn' },
  { value: 'contains', labelKey: 'dynamicEditor.op.contains' },
  { value: 'startsWith', labelKey: 'dynamicEditor.op.startsWith' },
  { value: 'endsWith', labelKey: 'dynamicEditor.op.endsWith' },
  { value: 'empty', labelKey: 'dynamicEditor.op.empty' },
  { value: 'notEmpty', labelKey: 'dynamicEditor.op.notEmpty' },
]

export const VISUAL_TARGET_PROPS: ReadonlyArray<{ value: string; labelKey: string; kind: 'bool' | 'color' | 'number' | 'text' }> = [
  { value: 'visible', labelKey: 'dynamicEditor.prop.visible', kind: 'bool' },
  { value: 'color', labelKey: 'dynamicEditor.prop.color', kind: 'color' },
  { value: 'backgroundColor', labelKey: 'dynamicEditor.prop.backgroundColor', kind: 'color' },
  { value: 'fontWeight', labelKey: 'dynamicEditor.prop.fontWeight', kind: 'text' },
  { value: 'fontStyle', labelKey: 'dynamicEditor.prop.fontStyle', kind: 'text' },
  { value: 'fontSize', labelKey: 'dynamicEditor.prop.fontSize', kind: 'number' },
  { value: 'opacity', labelKey: 'dynamicEditor.prop.opacity', kind: 'number' },
  { value: 'borderRadius', labelKey: 'dynamicEditor.prop.borderRadius', kind: 'number' },
  { value: 'borders.bottom.color', labelKey: 'dynamicEditor.prop.borderBottomColor', kind: 'color' },
  { value: 'width', labelKey: 'dynamicEditor.prop.width', kind: 'number' },
  { value: 'height', labelKey: 'dynamicEditor.prop.height', kind: 'number' },
  { value: 'formatter', labelKey: 'dynamicEditor.prop.formatter', kind: 'text' },
]

export const CELL_VISUAL_TARGET_PROPS = VISUAL_TARGET_PROPS.filter(p =>
  CELL_DYNAMIC_KEYS.has(p.value) || p.value.startsWith('borders.'),
)

/** 与渲染端共享路径解析，设计态始终预览数据源的首条记录。 */
export function designRowContext(el: RuntimeElement, ri: number, root: Record<string, unknown> = {}) {
  const ctx = resolveTableRowDataRoot(el, ri, root)
  if (ctx === root) return root
  const list = resolveDataSource(el.options.dataSource, root).value
  const count = Array.isArray(list) ? list.length : 0
  return { ...ctx, $rowIndex: 0, $rowCount: count, $isFirst: true, $isLast: count === 1 }
}

export const ROW_VISUAL_TARGET_PROPS = VISUAL_TARGET_PROPS.filter(p =>
  ['visible', 'height', 'color', 'backgroundColor', 'fontWeight', 'fontStyle'].includes(p.value),
)

function coerceTargetValue(propKey: string, raw: string): unknown {
  if (raw.startsWith('=')) return raw
  const meta = VISUAL_TARGET_PROPS.find(p => p.value === propKey)
  if (meta?.kind === 'bool') {
    return raw === 'true' || raw === '1'
  }
  if (meta?.kind === 'number') {
    const n = Number(raw)
    return Number.isFinite(n) ? n : 0
  }
  return raw
}

function coerceCompareValue(raw: string): unknown {
  if (raw === 'true') return true
  if (raw === 'false') return false
  const trimmed = raw.trim()
  if (trimmed !== '' && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed)
  }
  return raw
}

function previewEvalText(ctx: ShellCtx, expr: string, data: Record<string, any> | undefined): string {
  if (!expr.trim()) return ''
  try {
    const val = safeEval(expr, data ?? {})
    const text = typeof val === 'object' ? JSON.stringify(val) : String(val)
    return tr(ctx, 'dynamicEditor.currentVal', { val: text })
  } catch (err) {
    return tr(ctx, 'dynamicEditor.evalError', { msg: err instanceof Error ? err.message : String(err) })
  }
}

/** 将 RuleCondition 归一化为可编辑的条件列表与逻辑组合，保留嵌套子组/表达式节点避免编辑回写时数据丢失 */
function unpackWhen(
  when: RuleCondition,
  defaultField: string,
): { logic: 'and' | 'or'; leaves: RuleConditionLeaf[]; preserved: RuleCondition[]; not?: boolean } {
  if (typeof when === 'object' && when && 'logic' in when) {
    const group = when as RuleConditionGroup
    const leaves: RuleConditionLeaf[] = []
    const preserved: RuleCondition[] = []
    for (const c of group.conditions) {
      if (typeof c === 'object' && c !== null && 'field' in c) leaves.push(c)
      else preserved.push(c)
    }
    return {
      logic: group.logic,
      leaves: leaves.length > 0 ? leaves : [{ field: defaultField, op: 'eq', value: '' }],
      preserved,
      not: group.not,
    }
  }
  if (typeof when === 'object' && when && 'field' in when) {
    return { logic: 'and', leaves: [when], preserved: [] }
  }
  if (typeof when === 'string') {
    return { logic: 'and', leaves: [{ field: defaultField, op: 'eq', value: '' }], preserved: [when] }
  }
  return { logic: 'and', leaves: [{ field: defaultField, op: 'eq', value: '' }], preserved: [] }
}

function packWhen(
  logic: 'and' | 'or',
  leaves: RuleConditionLeaf[],
  preserved: RuleCondition[] = [],
  not?: boolean,
): RuleCondition {
  const merged: RuleCondition[] = [...leaves, ...preserved]
  if (merged.length === 1 && !not) return merged[0]!
  return { logic, ...(not ? { not: true } : {}), conditions: merged }
}

let datalistSeq = 0

/**
 * 属性旁路 fx 表达式快捷绑定控件（覆盖颜色、背景色、字号、字重、不透明度、圆角等）。
 */
export function renderFxBindingButton(ctx: ShellCtx, opts: {
  propKey: string
  dynamic?: DynamicRules
  designData?: Record<string, any>
  onUpdateDynamic: (next: DynamicRules | undefined) => void
}) {
  const currentExpr = opts.dynamic?.[opts.propKey] ?? ''
  const active = Boolean(currentExpr)
  const isOpen = active || ctx.state.openFxKey === opts.propKey

  const commit = (raw: string): void => {
    const trimmed = raw.trim()
    const next: Record<string, string | undefined> = { ...(opts.dynamic ?? {}) }
    if (!trimmed) {
      delete next[opts.propKey]
    } else {
      next[opts.propKey] = trimmed
    }
    opts.onUpdateDynamic(Object.keys(next).length > 0 ? (next as DynamicRules) : undefined)
  }

  return h('div', { class: 'pd-fx-wrap', style: { display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: '4px' } }, [
    h('button', {
      type: 'button',
      class: `pd-fx-btn${active ? ' active' : ''}`,
      dataset: { fxProp: opts.propKey },
      title: active
        ? `${tr(ctx, 'dynamicEditor.fxBound', { expr: currentExpr })}\n${previewEvalText(ctx, currentExpr, opts.designData)}`
        : tr(ctx, 'dynamicEditor.fxBind', { prop: opts.propKey }),
      style: {
        fontSize: '11px',
        fontWeight: '600',
        padding: '1px 5px',
        borderRadius: '3px',
        border: active ? '1px solid #2563eb' : '1px solid #cbd5e1',
        background: active ? '#eff6ff' : 'transparent',
        color: active ? '#2563eb' : '#64748b',
        cursor: 'pointer',
      },
      text: 'fx',
      onClick: () => {
        ctx.state.openFxKey = ctx.state.openFxKey === opts.propKey ? null : opts.propKey
        ctx.repaint()
      },
    }),
    h('div', {
      class: 'pd-fx-popover',
      style: {
        display: isOpen ? 'flex' : 'none',
        alignItems: 'center',
        gap: '4px',
      },
    }, [
      h('input', {
        type: 'text',
        class: 'pd-input pd-fx-input',
        dataset: { fxInput: opts.propKey },
        value: currentExpr,
        placeholder: opts.propKey === 'color' ? "amount < 0 ? '#dc2626' : '#333'" : tr(ctx, 'dynamicEditor.exprPlaceholder'),
        style: { width: '124px', fontSize: '11px', padding: '2px 4px' },
        onChange: (ev: Event) => {
          commit((ev.target as HTMLInputElement).value)
        },
      }),
      active
        ? h('span', {
            class: 'pd-fx-preview',
            style: { fontSize: '10px', color: '#2563eb', maxWidth: '84px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
            text: previewEvalText(ctx, currentExpr, opts.designData),
          })
        : '',
    ]),
  ])
}

/**
 * 可视化「条件规则」编排器（支持多条件 AND/OR 组合、单条规则多属性联动与 stopOnMatch）。
 */
export function renderVisualRulesEditor(ctx: ShellCtx, opts: {
  rules?: DynamicRule[]
  designData?: Record<string, any>
  titleKey?: string
  targetProps?: ReadonlyArray<{ value: string; labelKey: string; kind: 'bool' | 'color' | 'number' | 'text' }>
  onUpdateRules: (next: DynamicRule[] | undefined) => void
}) {
  const list: DynamicRule[] = Array.isArray(opts.rules) ? opts.rules : []
  const dataKeys = Object.keys(opts.designData ?? {})
  const targetProps = opts.targetProps ?? VISUAL_TARGET_PROPS
  const defaultField = dataKeys[0] ?? 'status'
  const datalistId = `pd-rule-fields-${opts.titleKey ?? 'el'}-${++datalistSeq}`

  const updateAt = (idx: number, nextRule: DynamicRule): void => {
    opts.onUpdateRules(list.map((r, i) => (i === idx ? nextRule : r)))
  }

  const removeAt = (idx: number): void => {
    const next = list.filter((_, i) => i !== idx)
    opts.onUpdateRules(next.length > 0 ? next : undefined)
  }

  const addRule = (): void => {
    const created: DynamicRule = {
      id: `rule-${Date.now().toString(36)}`,
      enabled: true,
      when: { field: defaultField, op: 'eq', value: '' },
      set: { [targetProps[0]?.value ?? 'color']: targetProps[0]?.kind === 'bool' ? false : '#dc2626' },
      stopOnMatch: false,
    }
    opts.onUpdateRules([...list, created])
  }

  const cards = list.map((rule, idx) => {
    const { logic, leaves, preserved, not } = unpackWhen(rule.when, defaultField)
    const setEntries = Object.entries(rule.set ?? {})
    const actions: Array<[string, unknown]> = setEntries.length > 0
      ? setEntries
      : [[targetProps[0]?.value ?? 'color', '#dc2626']]

    const updateLeaves = (nextLogic: 'and' | 'or', nextLeaves: RuleConditionLeaf[]) => {
      updateAt(idx, { ...rule, when: packWhen(nextLogic, nextLeaves, preserved, not) })
    }

    const updateActions = (nextActions: Array<[string, unknown]>) => {
      const nextSet: Record<string, unknown> = {}
      for (const [k, v] of nextActions) nextSet[k] = v
      updateAt(idx, { ...rule, set: nextSet })
    }

    const condRows = leaves.map((leaf, ci) =>
      h('div', { class: 'pd-rule-cond-row', style: { display: 'flex', gap: '4px', alignItems: 'center' } }, [
        ci === 0
          ? h('span', { style: { fontSize: '11px', color: '#475569', minWidth: '16px' }, text: tr(ctx, 'dynamicEditor.when') })
          : h('select', {
              class: 'pd-input pd-rule-logic',
              style: { width: '56px', fontSize: '10px', padding: '1px' },
              onChange: (ev: Event) => {
                updateLeaves((ev.target as HTMLSelectElement).value as 'and' | 'or', leaves)
              },
            }, [
              h('option', { value: 'and', selected: logic === 'and', text: tr(ctx, 'dynamicEditor.logicAnd') }),
              h('option', { value: 'or', selected: logic === 'or', text: tr(ctx, 'dynamicEditor.logicOr') }),
            ]),
        h('input', {
          type: 'text',
          class: 'pd-input pd-rule-field',
          list: datalistId,
          value: leaf.field,
          placeholder: tr(ctx, 'dynamicEditor.fieldPlaceholder'),
          style: { flex: '1', fontSize: '11px', padding: '2px 4px', minWidth: '48px' },
          onChange: (ev: Event) => {
            const next = leaves.map((l, i) => (i === ci ? { ...l, field: (ev.target as HTMLInputElement).value.trim() } : l))
            updateLeaves(logic, next)
          },
        }),
        h('select', {
          class: 'pd-input pd-rule-op',
          style: { width: '74px', fontSize: '11px', padding: '2px' },
          onChange: (ev: Event) => {
            const next = leaves.map((l, i) => (i === ci ? { ...l, op: (ev.target as HTMLSelectElement).value as RuleConditionOperator } : l))
            updateLeaves(logic, next)
          },
        }, RULE_OPERATORS.map(op => h('option', {
          value: op.value,
          selected: op.value === leaf.op,
          text: tr(ctx, op.labelKey),
        }))),
        leaf.op === 'empty' || leaf.op === 'notEmpty'
          ? ''
          : h('input', {
              type: 'text',
              class: 'pd-input pd-rule-val',
              value: leaf.value === undefined ? '' : String(leaf.value),
              placeholder: tr(ctx, 'dynamicEditor.valuePlaceholder'),
              style: { width: '58px', fontSize: '11px', padding: '2px 4px' },
              onChange: (ev: Event) => {
                const next = leaves.map((l, i) => (i === ci ? { ...l, value: coerceCompareValue((ev.target as HTMLInputElement).value) } : l))
                updateLeaves(logic, next)
              },
            }),
        leaves.length > 1
          ? h('button', {
              type: 'button',
              class: 'pd-rule-cond-del',
              style: { border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: '11px' },
              text: '×',
              onClick: () => updateLeaves(logic, leaves.filter((_, i) => i !== ci)),
            })
          : '',
      ]),
    )

    const actionRows = actions.map(([actKey, actVal], ai) =>
      h('div', { class: 'pd-rule-action-row', style: { display: 'flex', gap: '4px', alignItems: 'center' } }, [
        h('span', { style: { fontSize: '11px', color: '#475569', minWidth: '16px' }, text: ai === 0 ? tr(ctx, 'dynamicEditor.set') : '' }),
        h('select', {
          class: 'pd-input pd-rule-target',
          style: { flex: '1', fontSize: '11px', padding: '2px' },
          onChange: (ev: Event) => {
            const newKey = (ev.target as HTMLSelectElement).value
            const next = actions.map((pair, i) => (i === ai ? [newKey, coerceTargetValue(newKey, String(pair[1]))] as [string, unknown] : pair))
            updateActions(next)
          },
        }, targetProps.map(p => h('option', {
          value: p.value,
          selected: p.value === actKey,
          text: tr(ctx, p.labelKey),
        }))),
        h('input', {
          type: 'text',
          class: 'pd-input pd-rule-target-val',
          value: String(actVal),
          placeholder: tr(ctx, 'dynamicEditor.targetValuePlaceholder'),
          style: { width: '70px', fontSize: '11px', padding: '2px 4px' },
          onChange: (ev: Event) => {
            const val = coerceTargetValue(actKey, (ev.target as HTMLInputElement).value)
            const next = actions.map((pair, i) => (i === ai ? [actKey, val] as [string, unknown] : pair))
            updateActions(next)
          },
        }),
        actions.length > 1
          ? h('button', {
              type: 'button',
              class: 'pd-rule-action-del',
              style: { border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: '11px' },
              text: '×',
              onClick: () => updateActions(actions.filter((_, i) => i !== ai)),
            })
          : '',
      ]),
    )

    return h('div', {
      class: 'pd-rule-card',
      dataset: { ruleIndex: String(idx) },
      style: {
        border: '1px solid #e2e8f0',
        borderRadius: '4px',
        padding: '6px',
        marginBottom: '6px',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      },
    }, [
      ...condRows,
      ...actionRows,
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' } }, [
        h('div', { style: { display: 'flex', gap: '4px' } }, [
          h('button', {
            type: 'button',
            class: 'pd-button small pd-rule-add-cond',
            style: { fontSize: '10px', padding: '1px 5px' },
            text: tr(ctx, 'dynamicEditor.addCondition'),
            onClick: () => updateLeaves(logic, [...leaves, { field: defaultField, op: 'eq', value: '' }]),
          }),
          h('button', {
            type: 'button',
            class: 'pd-button small pd-rule-add-action',
            style: { fontSize: '10px', padding: '1px 5px' },
            text: tr(ctx, 'dynamicEditor.addAction'),
            onClick: () => {
              const unused = targetProps.find(p => !actions.some(([k]) => k === p.value)) ?? targetProps[0]!
              updateActions([...actions, [unused.value, unused.kind === 'bool' ? false : '#dc2626']])
            },
          }),
        ]),
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
          h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '10px', color: '#475569' } }, [
            h('input', {
              type: 'checkbox',
              class: 'pd-rule-stop',
              checked: rule.stopOnMatch === true,
              onChange: (ev: Event) => updateAt(idx, { ...rule, stopOnMatch: (ev.target as HTMLInputElement).checked }),
            }),
            h('span', { text: tr(ctx, 'dynamicEditor.stopOnMatch') }),
          ]),
          h('button', {
            type: 'button',
            class: 'pd-rule-del',
            title: tr(ctx, 'dynamicEditor.deleteRule'),
            style: { border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: '12px' },
            text: '×',
            onClick: () => removeAt(idx),
          }),
        ]),
      ]),
    ])
  })

  return h('div', { class: 'pd-field pd-visual-rules' }, [
    h('datalist', { id: datalistId }, dataKeys.map(k => h('option', { value: k }))),
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' } }, [
      h('label', { class: 'pd-label', text: tr(ctx, opts.titleKey ?? 'dynamicEditor.visualTitle') }),
      h('button', {
        type: 'button',
        class: 'pd-button pd-rule-add',
        style: { fontSize: '11px', padding: '2px 6px' },
        text: tr(ctx, 'dynamicEditor.addRule'),
        onClick: addRule,
      }),
    ]),
    ...cards,
  ])
}
