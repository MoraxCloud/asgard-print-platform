import { CELL_DYNAMIC_KEYS, ROW_DYNAMIC_KEYS, compilePath } from '@worm-print-platform/core'
import {
  evaluateRuleCondition, type DynamicRule, type PrintBusinessField, type RuleCondition,
  type RuleConditionLeaf, type RuleConditionOperator,
} from '@worm-print-platform/core/designer'

export type RuleScope = 'text' | 'code' | 'image' | 'checkbox' | 'general' | 'table' | 'row' | 'cell' | 'mediaCell' | 'page'
export interface RuleContext {
  scope: RuleScope
  binding?: string
  dataRow?: boolean
  nonFlow?: boolean
  /** 多页模板：页级规则额外开放整页 visible */
  multiPage?: boolean
  designData?: Record<string, unknown>
  values?: object
}

interface RuleTarget {
  value: string
  kind: 'bool' | 'number' | 'color' | 'weight' | 'style' | 'text'
  initial: string | number | boolean
  min?: number
  max?: number
  unit?: 'mm' | 'pt'
}

// 这里的颜色是写入出纸模板的样式值，与设计器当前使用的主题无关。
const targets: RuleTarget[] = [
  { value: 'visible', kind: 'bool', initial: false },
  { value: 'checked', kind: 'bool', initial: true },
  { value: 'color', kind: 'color', initial: '#dc2626' },
  { value: 'backgroundColor', kind: 'color', initial: '#fef3c7' },
  { value: 'fontWeight', kind: 'weight', initial: 'bold' },
  { value: 'fontStyle', kind: 'style', initial: 'italic' },
  { value: 'fontSize', kind: 'number', initial: 12, min: 1, unit: 'pt' },
  { value: 'opacity', kind: 'number', initial: 0.5, min: 0, max: 1 },
  { value: 'borderRadius', kind: 'number', initial: 2, min: 0, unit: 'mm' },
  { value: 'borders.bottom.color', kind: 'color', initial: '#dc2626' },
  { value: 'width', kind: 'number', initial: 40, min: 0, unit: 'mm' },
  { value: 'height', kind: 'number', initial: 8, min: 0, unit: 'mm' },
  { value: 'formatter', kind: 'text', initial: '—' },
  // 页级目标：与 data-binder 的 applyPagePatch 及多页模板 isPageTemplateVisible 对齐
  { value: 'pageBackground', kind: 'color', initial: '#fef3c7' },
  { value: 'watermark.color', kind: 'color', initial: '#dc2626' },
  { value: 'watermark.text', kind: 'text', initial: '' },
  { value: 'watermark.visible', kind: 'bool', initial: false },
  { value: 'watermark.opacity', kind: 'number', initial: 0.5, min: 0, max: 1 },
]

const PAGE_TARGET_KEYS = new Set([
  'pageBackground', 'watermark.color', 'watermark.text', 'watermark.visible', 'watermark.opacity',
])

export function targetsFor(scope: RuleScope, _opts?: { multiPage?: boolean }) {
  if (scope === 'page') {
    // 单页与多页模板同一套页面目标：visible 支持整页显隐
    const allowed = new Set(['visible', ...PAGE_TARGET_KEYS])
    return targets.filter(({ value: key }) => allowed.has(key))
  }
  return targets.filter(({ value: key }) => {
    if (PAGE_TARGET_KEYS.has(key)) return false
    if (scope === 'row') return ROW_DYNAMIC_KEYS.has(key)
    if (scope === 'cell' || scope === 'mediaCell') {
      if (scope === 'mediaCell' && ['fontWeight', 'fontStyle', 'color', 'fontSize'].includes(key)) return false
      return CELL_DYNAMIC_KEYS.has(key) || key.startsWith('borders.')
    }
    if (key === 'checked') return scope === 'checkbox'
    if (scope === 'text' || scope === 'checkbox') return true
    if (key === 'formatter') return scope === 'code'
    if (scope === 'table') return key === 'visible' || key === 'width'
    return ['visible', 'opacity', 'width', 'height', 'borderRadius'].includes(key)
  })
}

export function defaultAction(key: string, values?: object) {
  const meta = targets.find(t => t.value === key)
  if (!meta) return ''
  const watermark = key.startsWith('watermark.') && values && typeof values === 'object'
    ? Reflect.get(values, 'watermark')
    : undefined
  const current: unknown = watermark && typeof watermark === 'object'
    ? Reflect.get(watermark, key.slice('watermark.'.length))
    : values && Reflect.get(values, key)
  if (typeof current === 'number' && Number.isFinite(current)
    && ['width', 'height', 'fontSize'].includes(key) && current >= (meta.min ?? 0)) return current
  if (key === 'formatter' && typeof current === 'string' && current) return current
  if (['pageBackground', 'watermark.color', 'watermark.text'].includes(key)
    && typeof current === 'string' && current) return current
  if (key === 'watermark.opacity' && typeof current === 'number' && Number.isFinite(current)) return current
  return meta.initial
}

type FieldKind = 'number' | 'boolean' | 'string' | 'unknown'
export interface RuleField {
  key: string
  label?: string
  kind: FieldKind
  sample?: unknown
}

export function validField(key: string): boolean {
  return key.split('.').every(s => s && !['__proto__', 'constructor', 'prototype'].includes(s))
}

/** 优先当前绑定，再用示例数据和宿主字段补齐；不展开数组、循环对象或无限深的路径。 */
export function ruleFields(context: RuleContext, declared: readonly PrintBusinessField[] = []): RuleField[] {
  const fields = new Map<string, RuleField>()
  const binding = context.binding?.trim().match(/^\{\s*([\p{L}\d_$.]+)\s*\}$/u)?.[1]
  if (binding && validField(binding)) fields.set(binding, { key: binding, kind: 'unknown' })
  function visit(data: object, prefix = '', depth = 0) {
    for (const [name, sample] of Object.entries(data)) {
      if (fields.size >= 150) return
      const key = prefix + name
      if (!validField(key) || Array.isArray(sample)) continue
      if (sample && typeof sample === 'object') {
        if (depth < 4) visit(sample, key + '.', depth + 1)
        continue
      }
      if (sample == null) fields.set(key, { key, sample, kind: 'unknown' })
      else if (typeof sample === 'string' || typeof sample === 'number' || typeof sample === 'boolean') {
        fields.set(key, { key, sample, kind: typeof sample as FieldKind })
      }
    }
  }
  if (context.designData) visit(context.designData)
  for (const { fieldKey: key, fieldType, fieldLabel } of declared) {
    if (!validField(key) || fieldType === 'list') continue
    const old = fields.get(key)
    const kind = fieldType === 'number' || fieldType === 'boolean' || fieldType === 'string' ? fieldType : 'unknown'
    fields.set(key, { ...old, key, label: fieldLabel, kind: old && old.kind !== 'unknown' ? old.kind : kind })
  }
  if (context.dataRow) {
    for (const key of ['$rowIndex', '$rowCount', '$isFirst', '$isLast']) {
      if (!fields.has(key)) fields.set(key, { key, kind: key.startsWith('$is') ? 'boolean' : 'number' })
    }
  }
  return [...fields.values()]
}

export function isList(op: RuleConditionOperator) {
  return op === 'in' || op === 'notIn'
}

export function noValue(op: RuleConditionOperator) {
  return op === 'empty' || op === 'notEmpty'
}

export function comparisonKind(kind: FieldKind, op: RuleConditionOperator): FieldKind {
  if (['gt', 'gte', 'lt', 'lte'].includes(op)) return 'number'
  if (['contains', 'startsWith', 'endsWith'].includes(op)) return 'string'
  return kind
}

export function conditionFor(field: RuleField, op: RuleConditionOperator = field.kind === 'number' ? 'lt'
  : field.kind === 'boolean' || field.sample != null ? 'eq' : 'notEmpty'): RuleConditionLeaf {
  if (noValue(op)) return { field: field.key, op }
  const kind = comparisonKind(field.kind, op)
  const value = kind === 'boolean' ? true : kind === 'number' ? 0 : field.sample ?? ''
  return { field: field.key, op, value: isList(op) ? [field.sample ?? value] : value }
}

/** 字符串字段中的编号保留前导零，集合运算符写回数组。 */
export function parseComparison(raw: string, field: RuleField, op: RuleConditionOperator): unknown {
  const kind = comparisonKind(field.kind, op)
  const parse = (v: string) => {
    if (kind === 'string') return v
    if (kind === 'boolean' || kind === 'unknown') {
      if (v === 'true' || v === 'false') return v === 'true'
      if (kind === 'boolean') return undefined
    }
    if (v.trim() && Number.isFinite(Number(v)) && (kind === 'number' || /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v))) return Number(v)
    return kind === 'number' ? undefined : v
  }
  if (!isList(op)) return parse(raw)
  const values = raw.split(/[,，\n]/).map(v => v.trim()).filter(Boolean).map(parse)
  return values.length && !values.includes(undefined) ? [...new Set(values)] : undefined
}

export interface RulePreset extends Pick<DynamicRule, 'when' | 'set'> { key: string }

export function rulePresets(context: RuleContext, fields: RuleField[]): RulePreset[] {
  const presets: RulePreset[] = []
  const available = targetsFor(context.scope, { multiPage: context.multiPage })
  const supports = (key: string) => available.some(t => t.value === key)
  const business = fields.filter(f => !f.key.startsWith('$'))
  const first = business[0] ?? { key: 'status', kind: 'unknown' }
  const numeric = business.find(f => f.kind === 'number')
  const flag = business.find(f => f.kind === 'boolean')
  const status = business.find(f => /(^|\.)(status|state|状态)$/i.test(f.key))
  if (context.scope === 'page') {
    const bg = { pageBackground: '#fef3c7' }
    if (status) presets.push({ key: 'pageBg', when: conditionFor(status, 'eq'), set: bg })
    // 写入模板数据的默认水印文字（打印内容，不随界面语言变化）
    if (flag) presets.push({ key: 'watermark', when: conditionFor(flag), set: { 'watermark.text': '\u6c34\u5370', 'watermark.visible': true } })
    if (supports('visible')) presets.push({ key: 'hidePage', when: conditionFor(first, 'empty'), set: { visible: false } })
    presets.push({ key: 'custom', when: conditionFor(first), set: bg })
    return presets
  }
  const emphasis = supports('backgroundColor') ? { backgroundColor: '#fef3c7' }
    : supports('opacity') ? { opacity: 0.5 } : { visible: true }
  if (context.scope === 'row' && context.dataRow) {
    presets.push({ key: 'stripe', when: '$rowIndex % 2 === 1', set: { backgroundColor: '#f1f5f9' } })
    presets.push({ key: 'last', when: { field: '$isLast', op: 'eq', value: true }, set: { fontWeight: 'bold' } })
  }
  if (context.scope === 'checkbox' && flag) {
    presets.push({ key: 'check', when: conditionFor(flag), set: { checked: true } })
  }
  if (supports('color') && (numeric || !business.length || first.kind === 'unknown')) {
    const amount = numeric ?? (business.length ? first : { key: 'amount', kind: 'number' as const })
    presets.push({ key: 'negative', when: conditionFor(amount, 'lt'), set: { color: '#dc2626' } })
    presets.push({ key: 'threshold', when: conditionFor(amount, 'gt'), set: { fontWeight: 'bold' } })
  }
  if (status && supports('backgroundColor')) {
    presets.push({ key: 'highlight', when: conditionFor(status, 'eq'), set: emphasis })
  }
  if (flag && supports('opacity')) presets.push({ key: 'dim', when: conditionFor(flag), set: { opacity: 0.5 } })
  presets.push({ key: 'empty', when: conditionFor(first, 'empty'), set: { visible: false } })
  if (['text', 'cell', 'checkbox'].includes(context.scope)) {
    presets.push({ key: 'fallback', when: conditionFor(first, 'empty'), set: { formatter: '—' } })
  }
  if (context.nonFlow) {
    presets.push({ key: 'firstPage', when: { field: 'pageIndex', op: 'neq', value: 1 }, set: { visible: false } })
    presets.push({ key: 'lastPage', when: 'pageIndex !== totalPages', set: { visible: false } })
  }
  presets.push({ key: 'custom', when: conditionFor(first), set: emphasis })
  return presets
}

export const PAGE_KEY_ELEMENTS_RULE_ID = 'page-key-elements'
export type PageKeyElementsMode = 'all-missing' | 'any-missing'
export interface PageKeyElementsRuleConfig {
  fields: string[]
  mode: PageKeyElementsMode
}
export type PageKeyElementsPreview = 'noFields' | 'noSample' | 'hidden' | 'kept'

const PAGE_SYSTEM_FIELDS = new Set(['pageIndex', 'totalPages', 'printDate', 'printTime'])
const KEY_ELEMENT_BINDING_KEYS = ['formatter', 'src', 'checked', 'dataSource'] as const

export interface PageKeyElementTemplate {
  elements?: readonly unknown[]
  header?: { elements?: readonly unknown[] }
  footer?: { elements?: readonly unknown[] }
}

/** 仅接受完整的纯 `{path}` 绑定（不含表达式组合、原型链、系统字段与数值下标）。 */
export function keyElementBindingPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return undefined
  const inner = trimmed.slice(1, -1).trim()
  if (!inner || inner.includes('{') || inner.includes('}')) return undefined
  const compiled = compilePath(inner)
  if (!compiled.pure || compiled.hasIndex || !compiled.segments.length) return undefined
  const first = compiled.segments[0]
  if (!first || first.kind !== 'key') return undefined
  if (first.key.startsWith('$') || PAGE_SYSTEM_FIELDS.has(first.key)) return undefined
  if (!validField(compiled.canonical)) return undefined
  return compiled.canonical
}

/**
 * 当前页面关键元素候选：从三区/嵌套容器/表格单元格的纯 {path} 绑定提取，
 * 再合并示例数据与宿主声明字段；候选顺序稳定（绑定顺序在前）。
 */
export function pageKeyElementFields(
  template: PageKeyElementTemplate,
  designData?: Record<string, unknown>,
  declared: readonly PrintBusinessField[] = [],
): RuleField[] {
  const fields = new Map<string, RuleField>()
  const addBinding = (raw: unknown) => {
    const path = keyElementBindingPath(raw)
    if (path && !fields.has(path)) fields.set(path, { key: path, kind: 'unknown' })
  }
  const walkElement = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return
    const el = raw as { options?: Record<string, unknown> }
    const opts = el.options
    if (!opts || typeof opts !== 'object') return
    for (const key of KEY_ELEMENT_BINDING_KEYS) addBinding(opts[key])
    const children = Array.isArray(opts.children) ? opts.children : []
    children.forEach(walkElement)
    const rows = Array.isArray(opts.tableRows) ? opts.tableRows : []
    for (const row of rows) {
      const cells = row && typeof row === 'object' && Array.isArray((row as { cells?: unknown[] }).cells)
        ? (row as { cells: unknown[] }).cells
        : []
      for (const rawCell of cells) {
        if (!rawCell || typeof rawCell !== 'object') continue
        const cell = rawCell as Record<string, unknown>
        for (const key of KEY_ELEMENT_BINDING_KEYS) addBinding(cell[key])
        const cellChildren = Array.isArray(cell.children) ? cell.children : []
        cellChildren.forEach(walkElement)
      }
    }
  }
  const roots = [
    ...(template.elements ?? []),
    ...(template.header?.elements ?? []),
    ...(template.footer?.elements ?? []),
  ]
  roots.forEach(walkElement)
  for (const field of ruleFields({ scope: 'page', designData }, declared)) {
    const existing = fields.get(field.key)
    fields.set(field.key, existing
      ? { ...field, label: field.label ?? existing.label }
      : field)
  }
  return [...fields.values()]
}

export function buildPageKeyElementsRule(
  fieldKeys: readonly string[],
  mode: PageKeyElementsMode,
  name?: string,
): DynamicRule {
  return {
    id: PAGE_KEY_ELEMENTS_RULE_ID,
    ...(name ? { name } : {}),
    enabled: true,
    when: {
      logic: mode === 'any-missing' ? 'or' : 'and',
      conditions: [...new Set(fieldKeys)].map(field => ({ field, op: 'empty' as const })),
    },
    set: { visible: false },
    stopOnMatch: false,
  }
}

export function parsePageKeyElementsRule(
  rules: readonly DynamicRule[] | undefined,
): PageKeyElementsRuleConfig | undefined {
  const rule = rules?.find(item => item && item.id === PAGE_KEY_ELEMENTS_RULE_ID)
  if (!rule) return undefined
  const fields: string[] = []
  let mode: PageKeyElementsMode = 'all-missing'
  const collect = (cond: RuleCondition): boolean => {
    if (typeof cond === 'string' || !cond || typeof cond !== 'object') return false
    if ('logic' in cond) {
      if (cond.not) return false
      if (cond.logic === 'or') mode = 'any-missing'
      return cond.conditions.length > 0 && cond.conditions.every(collect)
    }
    if (cond.op !== 'empty' || !validField(cond.field)) return false
    if (!fields.includes(cond.field)) fields.push(cond.field)
    return true
  }
  if (!collect(rule.when) || !fields.length) return undefined
  return { fields, mode }
}

export function pageKeyElementsPreview(
  fieldKeys: readonly string[],
  mode: PageKeyElementsMode,
  designData?: Record<string, unknown>,
): PageKeyElementsPreview {
  if (!fieldKeys.length) return 'noFields'
  if (!designData || typeof designData !== 'object' || !Object.keys(designData).length) return 'noSample'
  try {
    const rule = buildPageKeyElementsRule(fieldKeys, mode)
    return evaluateRuleCondition(rule.when, designData) ? 'hidden' : 'kept'
  } catch {
    return 'kept'
  }
}
