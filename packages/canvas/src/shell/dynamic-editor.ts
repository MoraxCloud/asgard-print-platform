import { resolveDataSource, resolveTableRowDataRoot, safeEval } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import {
  isValidDynamicTargetKey,
  t,
  type DynamicOptionKey,
  type DynamicRule,
  type RuleCondition,
  assertDynamicOptionValue, assertSafeExpressionDepth, evaluateRuleCondition,
  MAX_RULES_PER_ELEMENT, ruleReferencesPageNumbers, isPostLayoutSafeKey,
  type RuleConditionLeaf,
  type RuleConditionOperator,
} from '@worm-print-platform/core/designer'
import {
  comparisonKind, conditionFor, defaultAction, isList, noValue, parseComparison, ruleFields, rulePresets,
  targetsFor, validField, type RuleContext, type RuleField, type RulePreset,
} from './rule-defaults.js'
import { h, type El } from '../core/h.js'
import { colorTrigger, tr, type ShellCtx } from './controls.js'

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

/** 与渲染端共享路径解析，设计态始终预览数据源的首条记录。 */
export function designRowContext(el: RuntimeElement, ri: number, root: Record<string, unknown> = {}) {
  const ctx = resolveTableRowDataRoot(el, ri, root)
  if (ctx === root) return root
  const list = resolveDataSource(el.options.dataSource, root).value
  const count = Array.isArray(list) ? list.length : 0
  return { ...ctx, $rowIndex: 0, $rowCount: count, $isFirst: true, $isLast: count === 1 }
}

function previewEvalText(ctx: ShellCtx, expr: string, data: Record<string, unknown> | undefined): string {
  if (!expr.trim()) return ''
  try {
    assertSafeExpressionDepth(expr)
    const val = safeEval(expr, data ?? {})
    const text = typeof val === 'object' ? JSON.stringify(val) : String(val)
    return tr(ctx, 'dynamicEditor.currentVal', { val: text })
  } catch (err) {
    return tr(ctx, 'dynamicEditor.evalError', { msg: err instanceof Error ? err.message : String(err) })
  }
}

let datalistSeq = 0

/**
 * 属性旁路 fx 表达式快捷绑定控件（覆盖颜色、背景色、字号、字重、不透明度、圆角等）。
 */
export function renderFxBindingButton(ctx: ShellCtx, opts: {
  propKey: string
  dynamic?: DynamicRules
  designData?: Record<string, unknown>
  onUpdateDynamic: (next: DynamicRules | undefined) => void
}) {
  const currentExpr = opts.dynamic?.[opts.propKey] ?? ''
  const active = Boolean(currentExpr)
  const isOpen = ctx.state.openFxKey === opts.propKey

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

  return h('div', { class: 'pd-fx-wrap' }, [
    h('button', {
      type: 'button', text: 'fx', class: 'pd-button small pd-fx-btn' + (active ? ' active' : ''),
      dataset: { fxProp: opts.propKey }, 'aria-expanded': String(isOpen),
      title: active
        ? tr(ctx, 'dynamicEditor.fxBound', { expr: currentExpr }) + '\n' + previewEvalText(ctx, currentExpr, opts.designData)
        : tr(ctx, 'dynamicEditor.fxBind', { prop: targetLabel(ctx, opts.propKey) }),
      onClick: () => {
        ctx.state.openFxKey = isOpen ? null : opts.propKey
        ctx.repaint()
      },
    }),
    h('div', { class: 'pd-fx-popover', hidden: !isOpen }, [
      h('input', {
        type: 'text', class: 'pd-input pd-fx-input', dataset: { fxInput: opts.propKey },
        value: currentExpr, placeholder: tr(ctx, 'dynamicEditor.exprPlaceholder'),
        'aria-label': tr(ctx, 'dynamicEditor.exprPlaceholder'),
        onChange: (ev: Event) => {
          const expression = inputValue(ev).trim()
          if (expression) {
            try { assertSafeExpressionDepth(expression) } catch { return invalid(ev, tr(ctx, 'dynamicEditor.invalidValue')) }
          }
          commit(expression)
        },
        onInput: (ev: Event) => {
          clearError(ev)
          const input = ev.currentTarget as HTMLInputElement
          if (input.nextElementSibling) input.nextElementSibling.textContent = previewEvalText(ctx, input.value, opts.designData)
        },
      }),
      h('span', { class: 'pd-fx-preview', text: previewEvalText(ctx, currentExpr, opts.designData) }),
    ]),
  ])
}

function inputValue(ev: Event) {
  return (ev.currentTarget as HTMLInputElement | HTMLSelectElement).value
}

export interface EditorOptions extends RuleContext {
  rules?: DynamicRule[]
  titleKey?: string
  onUpdateRules: (next: DynamicRule[] | undefined) => void
}

function button(cls: string, label: string, onClick: () => void, text = label, disabled = false) {
  return h('button', {
    type: 'button', class: 'pd-button small ' + cls, text,
    title: label, 'aria-label': label, disabled, onClick,
  })
}

function option(value: string, label: string, current: string, disabled = false) {
  return h('option', { value, selected: current === value, text: label, disabled })
}

function invalid(ev: Event, message: string) {
  const input = ev.currentTarget as HTMLInputElement
  input.setCustomValidity(message)
  input.reportValidity()
}

function clearError(ev: Event) {
  const input = ev.currentTarget as HTMLInputElement
  input.setCustomValidity('')
}

function valueSelect(cls: string, title: string, current: unknown, entries: [string, string][], commit: (v: string) => void) {
  const value = String(current)
  return h('select', {
    class: 'pd-select ' + cls, 'aria-label': title, onChange: (e: Event) => commit(inputValue(e)),
  }, [
    ...(!entries.some(([v]) => v === value) ? [option(value, value, value)] : []),
    ...entries.map(([v, label]) => option(v, label, value)),
  ])
}

function boolSelect(ctx: ShellCtx, cls: string, title: string, value: unknown, commit: (v: boolean) => void, visibility = false) {
  return valueSelect(cls, title, value, [
    ['true', tr(ctx, visibility ? 'dynamicEditor.show' : 'dynamicEditor.yes')],
    ['false', tr(ctx, visibility ? 'dynamicEditor.hide' : 'dynamicEditor.no')],
  ], v => commit(v === 'true'))
}

function comparisonInput(ctx: ShellCtx, leaf: RuleConditionLeaf, field: RuleField, update: (leaf: RuleConditionLeaf) => void) {
  if (noValue(leaf.op)) return ''
  const kind = comparisonKind(field.kind, leaf.op)
  const list = isList(leaf.op)
  const label = tr(ctx, list ? 'dynamicEditor.listHint' : 'dynamicEditor.valuePlaceholder')
  const commit = (value: unknown) => update({ ...leaf, value })
  if (!list && kind === 'boolean') return boolSelect(ctx, 'pd-rule-val', label, leaf.value, commit)
  return h('input', {
    type: !list && kind === 'number' ? 'number' : 'text', step: 'any',
    class: 'pd-input pd-rule-val', value: Array.isArray(leaf.value) ? leaf.value.join(', ') : String(leaf.value ?? ''),
    placeholder: label, title: label, 'aria-label': label,
    onInput: clearError,
    onChange: (e: Event) => {
      const value = parseComparison(inputValue(e), field, leaf.op)
      if (value === undefined) return invalid(e, tr(ctx, 'dynamicEditor.invalidValue'))
      commit(value)
    },
  })
}

function conditionInput(
  ctx: ShellCtx, cond: RuleCondition, fields: RuleField[], datalistId: string,
  update: (next: RuleCondition) => void, remove: El | string,
) {
  if (typeof cond === 'string' || 'logic' in cond) {
    // 高级条件逐项原位保留，避免把表达式还原成一个空白条件再参与求值。
    return h('div', { class: 'pd-rule-line' }, [
      h('input', {
        class: 'pd-input pd-rule-expression', type: 'text', readonly: typeof cond !== 'string',
        value: typeof cond === 'string' ? cond : JSON.stringify(cond),
        'aria-label': tr(ctx, 'dynamicEditor.exprPlaceholder'), onInput: clearError,
        onChange: (e: Event) => {
          const expr = inputValue(e).trim()
          try { assertSafeExpressionDepth(expr) } catch { return invalid(e, tr(ctx, 'dynamicEditor.invalidValue')) }
          update(expr)
        },
      }), remove,
    ])
  }
  const field = fields.find(f => f.key === cond.field) ?? { key: cond.field, kind: 'unknown' }
  const sample = field.sample == null ? '' : String(field.sample)
  return h('div', { class: 'pd-rule-cond-row' }, [
    h('div', { class: 'pd-rule-line' }, [
      h('input', {
        class: 'pd-input pd-rule-field', list: datalistId, value: cond.field, autocomplete: 'off',
        placeholder: tr(ctx, 'dynamicEditor.fieldPlaceholder'), 'aria-label': tr(ctx, 'dynamicEditor.fieldPlaceholder'),
        title: field.label ?? field.key, onInput: clearError,
        onChange: (ev: Event) => {
          const key = inputValue(ev).trim()
          if (!validField(key)) return invalid(ev, tr(ctx, 'dynamicEditor.invalidValue'))
          if (key === cond.field) return
          const target = fields.find(f => f.key === key)
          update(target ? conditionFor(target) : { ...cond, field: key })
        },
      }),
      sample ? h('span', { class: 'pd-rule-sample', title: sample, text: tr(ctx, 'dynamicEditor.sample', { val: sample }) }) : '',
      remove,
    ]),
    h('div', { class: 'pd-rule-line' }, [
      h('select', {
        class: 'pd-select pd-rule-op', 'aria-label': tr(ctx, 'dynamicEditor.operator'),
        onChange: (ev: Event) => {
          const op = inputValue(ev) as RuleConditionOperator
          const next = conditionFor(field, op)
          if (!noValue(op) && cond.value !== undefined && comparisonKind(field.kind, op) === comparisonKind(field.kind, cond.op)) {
            const old = Array.isArray(cond.value) ? cond.value : [cond.value]
            next.value = isList(op) ? old : old[0]
          }
          update(next)
        },
      }, RULE_OPERATORS.map(o => option(o.value, tr(ctx, o.labelKey), cond.op))),
      comparisonInput(ctx, cond, field, update),
    ]),
    isList(cond.op) ? h('span', { class: 'pd-hint', text: tr(ctx, 'dynamicEditor.listHint') }) : '',
  ])
}

type Target = ReturnType<typeof targetsFor>[number]

function targetLabel(ctx: ShellCtx, key: string) {
  return tr(ctx, 'dynamicEditor.prop.' + (key === 'borders.bottom.color' ? 'borderBottomColor' : key))
}

function actionInput(ctx: ShellCtx, meta: Target | undefined, raw: unknown, commit: (value: unknown) => void, data?: Record<string, unknown>) {
  const label = tr(ctx, 'dynamicEditor.targetValuePlaceholder')
  const cls = 'pd-rule-target-val'
  if (!meta) return h('span', { class: 'pd-rule-preserved', text: JSON.stringify(raw) })
  const key = meta.value
  const expr = typeof raw === 'string' && raw.startsWith('=')
  const numeric = !expr && meta.kind === 'number'
  function control() {
    if (!expr && meta?.kind === 'bool') return boolSelect(ctx, cls, label, raw, commit, key === 'visible')
    if (!expr && meta?.kind === 'weight') return valueSelect(cls, label, raw,
      ['normal', 'bold', 'bolder', 'lighter'].map((v, i) => [v, tr(ctx, 'propertyPanel.k' + (201 + i))]), commit)
    if (!expr && meta?.kind === 'style') return valueSelect(cls, label, raw, [
      ['normal', tr(ctx, 'propertyPanel.fontStyleNormal')], ['italic', tr(ctx, 'propertyPanel.fontStyleItalic')],
    ], commit)
    return h('input', {
      class: 'pd-input ' + cls, value: String(raw ?? ''), type: numeric ? 'number' : 'text',
      min: numeric ? meta?.min : undefined, max: numeric ? meta?.max : undefined, step: 'any',
      'aria-label': label, placeholder: label, onInput: clearError,
      onChange: (ev: Event) => {
        const text = inputValue(ev)
        const value = numeric ? Number(text) : text
        try {
          if (numeric && (!text.trim() || !(ev.currentTarget as HTMLInputElement).checkValidity())) throw new Error()
          if (text.startsWith('=')) assertSafeExpressionDepth(text.slice(1))
          else assertDynamicOptionValue(key, value)
        } catch { return invalid(ev, tr(ctx, 'dynamicEditor.invalidValue')) }
        commit(value)
      },
    })
  }
  const title = tr(ctx, expr ? 'dynamicEditor.literal' : 'dynamicEditor.exprPlaceholder')
  return h('div', { class: 'pd-rule-line' }, [
    !expr && meta.kind === 'color'
      ? colorTrigger(String(raw), value => commit(value || meta.initial), targetLabel(ctx, key)) : '',
    control(),
    numeric && meta.unit ? h('span', { class: 'pd-rule-unit', text: meta.unit }) : '',
    button('pd-rule-fx' + (expr ? ' active' : ''), title, () => {
      if (!expr) commit('=' + JSON.stringify(raw))
      else {
        let value: unknown
        try {
          assertSafeExpressionDepth(raw.slice(1))
          value = safeEval(raw.slice(1), data ?? {})
          assertDynamicOptionValue(key, value)
        } catch { value = meta.initial }
        commit(value)
      }
    }, 'fx'),
  ])
}

/** 仅显示示例条件的求值结果，页码条件留待分页后判断。 */
function sampleState(rule: DynamicRule, data?: Record<string, unknown>) {
  try {
    if (ruleReferencesPageNumbers(rule)) return 'afterPage'
    if (!data || !Object.keys(data).length) return 'noSample'
    return evaluateRuleCondition(rule.when, data) ? 'matched' : 'missed'
  } catch { return 'invalidValue' }
}

export function renderVisualRulesEditor(ctx: ShellCtx, opts: EditorOptions) {
  const list = opts.rules ?? []
  const fields = ruleFields(opts, ctx.host.fields)
  const presets = rulePresets(opts, fields)
  const targets = targetsFor(opts.scope)
  const datalistId = 'pd-rule-fields-' + ++datalistSeq
  const t = (key: string) => tr(ctx, 'dynamicEditor.' + key)
  const full = list.length >= MAX_RULES_PER_ELEMENT
  const save = (next: DynamicRule[]) => opts.onUpdateRules(next.length ? next : undefined)
  const reveal = (index: number) => { ctx.state.revealRule = { scope: opts.scope, index } }
  const add = (preset: RulePreset) => {
    if (full) return
    reveal(list.length)
    // 尚无可用字段时，预设中的占位名不能直接导致内容被隐藏或替换。
    const condition = preset.when
    const placeholder = typeof condition === 'object' && 'field' in condition &&
      condition.field !== 'pageIndex' && !fields.some(f => f.key === condition.field)
    save([...list, {
      id: 'rule-' + Date.now().toString(36), enabled: !placeholder,
      when: preset.when, set: { ...preset.set }, stopOnMatch: false,
    }])
  }
  const cards = list.map((rule, idx) => {
    const patch = (values: Partial<DynamicRule>) => save(list.map((r, i) => i === idx ? { ...r, ...values } : r))
    const move = (step: number) => {
      const next = list.slice()
      next.splice(idx, 1)
      next.splice(idx + step, 0, rule)
      reveal(idx + step)
      save(next)
    }
    const group = typeof rule.when === 'object' && 'logic' in rule.when ? rule.when : undefined
    const conditions = group?.conditions ?? [rule.when]
    const updateConditions = (next: RuleCondition[]) => {
      patch({ when: next.length === 1 && !group?.not ? next[0]! : { logic: 'and', ...group, conditions: next } })
    }
    const actions = Object.entries(rule.set)
    const updateAction = (i: number, key: string, value: unknown) => {
      patch({ set: Object.fromEntries(actions.map((pair, j) => j === i ? [key, value] : pair)) })
    }
    const state = sampleState(rule, opts.designData)
    const preview = rule.enabled === false ? 'disabled' : state
    const pageRule = state === 'afterPage'
    const choices = pageRule ? targets.filter(t => isPostLayoutSafeKey(t.value, !!opts.nonFlow)) : targets
    const unused = choices.find(t => !Object.hasOwn(rule.set, t.value) && t.value !== 'visible')
      ?? choices.find(t => !Object.hasOwn(rule.set, t.value))
    const actionRows = actions.map(([key, val], i) => {
      const meta = choices.find(p => p.value === key)
      return h('div', { class: 'pd-rule-action-row' }, [
        h('div', { class: 'pd-rule-line' }, [
          h('select', {
            class: 'pd-select pd-rule-target', 'aria-label': t('set'),
            onChange: (e: Event) => {
              const k = inputValue(e)
              if (!Object.hasOwn(rule.set, k)) updateAction(i, k, defaultAction(k, opts.values))
            },
          }, [
            ...(!meta ? [option(key, key, key)] : []),
            ...choices.map(p => option(p.value, targetLabel(ctx, p.value), key, p.value !== key && Object.hasOwn(rule.set, p.value))),
          ]),
          actions.length > 1 ? button('pd-rule-action-del', t('removeAction'), () =>
            patch({ set: Object.fromEntries(actions.filter((_, j) => j !== i)) }), '×') : '',
        ]),
        actionInput(ctx, meta, val, value => updateAction(i, key, value), opts.designData),
      ])
    })
    return h('div', { class: 'pd-rule-card', dataset: { ruleIndex: String(idx) } }, [
      h('div', { class: 'pd-rule-line pd-rule-head' }, [
        h('label', { class: 'pd-rule-toggle' }, [
          h('input', {
            type: 'checkbox', checked: rule.enabled !== false, class: 'pd-rule-enable', 'aria-label': t('enable'),
            onChange: (ev: Event) => patch({ enabled: (ev.currentTarget as HTMLInputElement).checked }),
          }),
          h('span', { text: rule.name || tr(ctx, 'dynamicEditor.ruleNumber', { n: idx + 1 }) }),
        ]),
        h('span', { class: 'pd-rule-state ' + preview, text: t(preview), role: 'status' }),
        ...(list.length > 1 ? [
          button('pd-rule-up', t('up'), () => move(-1), '↑', idx === 0),
          button('pd-rule-down', t('down'), () => move(1), '↓', idx === list.length - 1),
        ] : []),
        button('pd-rule-del', t('deleteRule'), () => save(list.filter((_, i) => i !== idx)), '×'),
      ]),
      h('div', { class: 'pd-rule-line' }, [
        h('span', { class: 'pd-label', text: t('when') }),
        group?.not ? h('span', { class: 'pd-label', text: t('negated') }) : '',
        group && conditions.length > 1 ? valueSelect('pd-rule-logic', t('logic'), group.logic, [
          ['and', t('logicAnd')], ['or', t('logicOr')],
        ], v => patch({ when: { ...group, logic: v === 'or' ? 'or' : 'and' } })) : '',
        button('pd-rule-add-cond', t('addCondition'), () => {
          const field = fields.find(f => !conditions.some(c => typeof c === 'object' && 'field' in c && c.field === f.key))
            ?? fields[0] ?? { key: 'status', kind: 'unknown' }
          updateConditions([...conditions, conditionFor(field)])
        }),
      ]),
      ...conditions.map((cond, i) => conditionInput(ctx, cond, fields, datalistId,
        next => updateConditions(conditions.map((c, j) => i === j ? next : c)),
        conditions.length > 1 ? button('pd-rule-cond-del', t('removeCondition'),
          () => updateConditions(conditions.filter((_, j) => j !== i)), '×') : '')),
      h('div', { class: 'pd-rule-line pd-rule-then' }, [
        h('span', { class: 'pd-label', text: t('set') }),
        button('pd-rule-add-action', t('addAction'), () => {
          if (unused) patch({ set: { ...rule.set, [unused.value]: defaultAction(unused.value, opts.values) } })
        }, t('addAction'), !unused),
      ]),
      ...actionRows,
      h('label', { class: 'pd-rule-toggle', title: t('stopHint') }, [
        h('input', {
          type: 'checkbox', class: 'pd-rule-stop', checked: rule.stopOnMatch === true,
          onChange: (ev: Event) => patch({ stopOnMatch: (ev.currentTarget as HTMLInputElement).checked }),
        }),
        h('span', { text: t('stopOnMatch') }),
      ]),
    ])
  })

  return h('div', { class: 'pd-field pd-visual-rules', dataset: { ruleScope: opts.scope } }, [
    h('datalist', { id: datalistId }, fields.map(f => h('option', { value: f.key, label: f.label }))),
    h('div', { class: 'pd-rule-line' }, [
      h('span', { class: 'pd-label', text: tr(ctx, opts.titleKey ?? 'dynamicEditor.visualTitle') }),
      button('pd-rule-add', t('addRule'), () => add(presets[presets.length - 1]!), t('addRule'), full),
    ]),
    full ? h('span', { class: 'pd-hint', text: tr(ctx, 'dynamicEditor.limit', { n: MAX_RULES_PER_ELEMENT }) })
      : h('select', {
          class: 'pd-select pd-rule-preset', 'aria-label': t('quickAdd'),
          onChange: (ev: Event) => {
            const preset = presets.find(p => p.key === inputValue(ev))
            if (preset) add(preset)
          },
        }, [
          option('', t('quickAdd'), '', true),
          ...presets.filter(p => p.key !== 'custom').map(p => option(p.key, t('preset.' + p.key), '')),
        ]),
    !fields.length ? h('span', { class: 'pd-hint', text: t('noFields') }) : '',
    ...cards,
  ])
}
