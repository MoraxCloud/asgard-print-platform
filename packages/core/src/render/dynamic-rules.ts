import {
  DYNAMIC_OPTION_KEYS,
  type DynamicOptionKey,
  type DynamicRule,
  type PrintOnMode,
  type RuleCondition,
  type RuleConditionGroup,
  type RuleConditionLeaf,
} from '../designer/types.js'
import { getElementPlugin } from '../designer/element-plugin-registry.js'
import { tokenize } from '../lexer.js'
import { parse } from '../parser.js'
import { getByPath } from '../utils.js'
import { safeEval } from './expression-eval.js'
import type { ASTNode } from '../types.js'

export { DYNAMIC_OPTION_KEYS }
export type {
  DynamicOptionKey,
  DynamicRule,
  PrintOnMode,
  RuleCondition,
  RuleConditionGroup,
  RuleConditionLeaf,
}

export const MAX_AST_DEPTH = 32
export const MAX_RULES_PER_ELEMENT = 50
export const MAX_CONDITION_DEPTH = 5

const dynamicOptionKeySet = new Set<string>(DYNAMIC_OPTION_KEYS)

const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])
const BORDER_SIDES = new Set(['top', 'right', 'bottom', 'left'])
const BORDER_PROPS = new Set(['width', 'style', 'color'])
const STRUCTURAL_BLACKLIST = new Set([
  'id', 'type', 'printElementType', 'locked', 'dynamic', 'rules', 'script',
  'tableRows', 'tableColWidths', 'dataSource', 'fields', 'rowStyler', 'styler',
])

const optionKinds: Record<string, readonly string[]> = {
  left: ['number'], top: ['number'], width: ['number'], height: ['number'],
  marginTop: ['number'], marginRight: ['number'], marginBottom: ['number'], marginLeft: ['number'],
  visible: ['boolean'], fontSize: ['number'], fontFamily: ['string'], fontWeight: ['string', 'number'],
  fontStyle: ['string'], color: ['string'], backgroundColor: ['string'],
  opacity: ['number'], borderRadius: ['number'], printOn: ['string'],
  textAlign: ['string'], verticalAlign: ['string'],
  lineHeight: ['number'], letterSpacing: ['number'], textFit: ['string'], shrinkMinFontSize: ['number'],
  wordWrap: ['boolean'], keepLineBreaks: ['boolean'], repeatOnEveryPage: ['boolean'], fixed: ['boolean'],
  zIndex: ['number'], borderWidth: ['number'], borderStyle: ['string'], borderColor: ['string'],
  borders: ['object'], contentPaddingLeft: ['number'], contentPaddingTop: ['number'],
  contentPaddingRight: ['number'], contentPaddingBottom: ['number'], textDecoration: ['string'],
  src: ['string'], formatter: ['string'], checked: ['boolean', 'string', 'number'], rotate: ['number'],
  textType: ['string'], barcodeType: ['string'], barWidth: ['number'], barQuietZone: ['number'],
  barHeight: ['number'], barAutoWidth: ['string'], showBarcodeText: ['boolean'], printerDpi: ['number'],
  qrCodeLevel: ['string'], qrQuietZone: ['number'], fit: ['string'], objectPosition: ['string'],
  fitScale: ['number'], maxWidth: ['number'], maxHeight: ['number'], hideTitle: ['boolean'],
  longTextIndent: ['number'], tableDefaultFontSize: ['number'], tableDefaultFontFamily: ['string'],
  tableDefaultColor: ['string'], tableDefaultPadding: ['number'], tableDefaultBorders: ['object'],
  flowColumns: ['number'], flowRowHeight: ['number'], flowGapX: ['number'], flowAutoSpan: ['boolean'],
  flowMaxSpan: ['number'], flowLayoutMode: ['string'], flowPaddingTop: ['number'],
  flowPaddingRight: ['number'], flowPaddingBottom: ['number'], flowPaddingLeft: ['number'],
}

const optionEnums: Record<string, readonly string[]> = {
  textAlign: ['left', 'center', 'right', 'justify'],
  verticalAlign: ['top', 'middle', 'bottom'],
  fontStyle: ['normal', 'italic'],
  printOn: ['all', 'firstPage', 'lastPage', 'notFirstPage', 'oddPages', 'evenPages'],
  textFit: ['clip', 'shrink', 'autoHeight'],
  fit: ['contain', 'cover', 'fill', 'none', 'scale-down'],
  qrCodeLevel: ['L', 'M', 'Q', 'H'],
  textType: ['barcode', 'qrcode'],
  flowLayoutMode: ['fixed', 'dynamic'],
}

const optionRanges: Record<string, { min?: number; max?: number }> = {
  width: { min: 0 }, height: { min: 0 }, fitScale: { min: 100, max: 400 },
  rotate: { min: 0, max: 360 }, printerDpi: { min: 1 },
  opacity: { min: 0, max: 1 }, borderRadius: { min: 0 }, fontWeight: { min: 100, max: 900 },
}

const COLOR_KEYS = new Set(['color', 'backgroundColor', 'borderColor', 'tableDefaultColor'])
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[\d.\s,%\/+-]+\s*\)|var\(--[a-zA-Z0-9_-]+\)|[a-zA-Z]{2,32})$/
const UNSAFE_CSS_RE = /[;{}]|url\s*\(|expression\s*\(|javascript\s*:/i
const UNSAFE_URL_RE = /^(?:javascript:|vbscript:|data:(?!image\/))/i

/** 阶段二（分页后）允许求值的纯视觉不改几何属性（零重排硬约束） */
const POST_LAYOUT_VISUAL_KEYS = new Set([
  'color', 'backgroundColor', 'borderColor', 'opacity', 'textDecoration', 'fontStyle', 'fontWeight',
])

/** 表格行级允许动态控制的属性 */
export const ROW_DYNAMIC_KEYS = new Set([
  'visible', 'height', 'color', 'backgroundColor', 'fontWeight', 'fontStyle', 'textDecoration',
])

/** 表格单元格级允许动态控制的属性 */
export const CELL_DYNAMIC_KEYS = new Set([
  'visible', 'formatter', 'cellType', 'align', 'valign',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'textDecoration',
  'color', 'backgroundColor', 'opacity', 'padding', 'wordWrap', 'borders',
])

function assertValueKind(key: string, value: unknown, kinds: Record<string, readonly string[]>): void {
  const allowed = kinds[key]
  if (!allowed) return
  const actual = value === null ? 'null' : typeof value
  if (!allowed.includes(actual) || (actual === 'number' && !Number.isFinite(value))) {
    throw new Error(`属性类型错误：${key} 需要 ${allowed.join('/')}`)
  }
}

export function assertSafeCssColor(key: string, value: string): void {
  const trimmed = value.trim()
  if (!trimmed) return
  if (UNSAFE_CSS_RE.test(trimmed) || !SAFE_COLOR_RE.test(trimmed)) {
    throw new Error(`不安全的颜色值：${key}`)
  }
}

export function assertSafeCssString(key: string, value: string): void {
  if (UNSAFE_CSS_RE.test(value) || /["<>\\]/.test(value)) {
    throw new Error(`不安全的 CSS 属性值：${key}`)
  }
}

export function assertSafeSrcUrl(value: string): void {
  if (UNSAFE_URL_RE.test(value.replace(/[\x00-\x20]/g, ''))) {
    throw new Error(`不安全的资源地址：src`)
  }
}

/** 校验点号路径目标键（支持单边边框、分页配置、显式扩展键白名单及插件 optionMeta 属性） */
export function isValidDynamicTargetKey(
  key: string,
  elementType?: string,
  extraAllowedKeys?: ReadonlySet<string>,
): boolean {
  if (!key || typeof key !== 'string') return false
  if (STRUCTURAL_BLACKLIST.has(key)) return false
  if (dynamicOptionKeySet.has(key)) return true

  const parts = key.split('.')
  if (parts.some(seg => !seg || FORBIDDEN_PATH_SEGMENTS.has(seg))) return false

  // borders.<side>.<prop> 或 tableDefaultBorders.<side>.<prop>
  if ((parts[0] === 'borders' || parts[0] === 'tableDefaultBorders') && parts.length === 3) {
    return BORDER_SIDES.has(parts[1]!) && BORDER_PROPS.has(parts[2]!)
  }
  if (parts[0] === 'pagination' && parts.length === 2) {
    return parts[1] === 'pageable' || parts[1] === 'keepWithNext'
  }
  if (parts[0] === 'tablePagination' && parts.length === 2) {
    return parts[1] === 'enabled'
  }

  if (parts.length === 1) {
    if (extraAllowedKeys?.has(key)) return true
    // 插件扩展元素通过 optionMeta 声明的属性自动允许动态控制（与 extraAllowedKeys 取并集）
    if (elementType) {
      const plugin = getElementPlugin(elementType)
      if (plugin?.kind.optionMeta && Object.prototype.hasOwnProperty.call(plugin.kind.optionMeta, key)) {
        return true
      }
    }
  }
  return false
}

export function assertDynamicOptionValue(key: string, value: unknown): void {
  // 点号路径细粒度校验
  if (key.includes('.')) {
    const parts = key.split('.')
    if ((parts[0] === 'borders' || parts[0] === 'tableDefaultBorders') && parts.length === 3) {
      const prop = parts[2]!
      if (prop === 'width') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
          throw new Error(`属性类型或范围错误：${key} 需要非负数字`)
        }
        return
      }
      if (prop === 'style') {
        if (typeof value !== 'string' || !['solid', 'dashed', 'dotted', 'double', 'none'].includes(value)) {
          throw new Error(`属性枚举值错误：${key}=${String(value)}`)
        }
        return
      }
      if (prop === 'color') {
        if (typeof value !== 'string') throw new Error(`属性类型错误：${key} 需要 string`)
        assertSafeCssColor(key, value)
        return
      }
    }
    if (parts[0] === 'pagination' || parts[0] === 'tablePagination') {
      if (typeof value !== 'boolean') throw new Error(`属性类型错误：${key} 需要 boolean`)
      return
    }
    return
  }

  if (key === 'borders' || key === 'tableDefaultBorders') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('边框格式错误')
    for (const [side, edge] of Object.entries(value)) {
      if (!BORDER_SIDES.has(side) || !edge || typeof edge !== 'object') throw new Error('边框方向错误')
      for (const [prop, field] of Object.entries(edge)) {
        if (!BORDER_PROPS.has(prop)) throw new Error('边框属性错误')
        assertDynamicOptionValue(`${key}.${side}.${prop}`, field)
      }
    }
  }
  assertValueKind(key, value, optionKinds)
  const allowed = optionEnums[key]
  if (allowed && !allowed.includes(String(value))) {
    throw new Error(`属性枚举值错误：${key}=${String(value)}`)
  }
  const range = optionRanges[key]
  if (range && typeof value === 'number') {
    if (range.min !== undefined && value < range.min) throw new Error(`属性值小于下限：${key}`)
    if (range.max !== undefined && value > range.max) throw new Error(`属性值大于上限：${key}`)
  }
  if (typeof value === 'string') {
    if (COLOR_KEYS.has(key)) assertSafeCssColor(key, value)
    else if (key === 'fontWeight' || key === 'fontStyle' || key === 'align' || key === 'valign' || key === 'objectPosition' || key === 'fontFamily' || key === 'tableDefaultFontFamily' || key === 'borderStyle' || key === 'textDecoration') {
      assertSafeCssString(key, value)
    } else if (key === 'src') {
      assertSafeSrcUrl(value)
    }
  }
}

export function isDynamicOptionKey(key: string): key is DynamicOptionKey {
  return dynamicOptionKeySet.has(key)
}

/** 不可变写入动态属性（支持点号路径；单边边框不存在时自动补齐 width/style/color 兄弟默认值） */
export function applyDynamicPatchValue(target: Record<string, any>, key: string, value: unknown): void {
  if (FORBIDDEN_PATH_SEGMENTS.has(key)) throw new Error(`非法路径：${key}`)
  if (!key.includes('.')) {
    target[key] = value
    return
  }
  const parts = key.split('.')
  if (parts.some(seg => !seg || FORBIDDEN_PATH_SEGMENTS.has(seg))) {
    throw new Error(`非法路径：${key}`)
  }
  if ((parts[0] === 'borders' || parts[0] === 'tableDefaultBorders') && parts.length === 3) {
    const rootKey = parts[0]!
    const side = parts[1]!
    const prop = parts[2]!
    const prevRoot = (target[rootKey] && typeof target[rootKey] === 'object') ? target[rootKey] : {}
    const prevEdge = (prevRoot[side] && typeof prevRoot[side] === 'object')
      ? prevRoot[side]
      : { width: 0.75, style: 'solid', color: '#333333' }
    target[rootKey] = {
      ...prevRoot,
      [side]: { ...prevEdge, [prop]: value },
    }
    return
  }
  if ((parts[0] === 'pagination' || parts[0] === 'tablePagination') && parts.length === 2) {
    const rootKey = parts[0]!
    const prevRoot = (target[rootKey] && typeof target[rootKey] === 'object') ? target[rootKey] : {}
    target[rootKey] = { ...prevRoot, [parts[1]!]: value }
  }
}

/** 计算表达式 AST 最大深度（防超深嵌套 DoS） */
export function getExpressionAstDepth(expression: string): number {
  const ast = parse(tokenize(expression))
  const depth = (node: ASTNode): number => {
    switch (node.type) {
      case 'binary': return 1 + Math.max(depth(node.left), depth(node.right))
      case 'unary': return 1 + depth(node.arg)
      case 'ternary': return 1 + Math.max(depth(node.cond), depth(node.consequent), depth(node.alternate))
      case 'member': return 1 + Math.max(depth(node.object), node.propertyExpr ? depth(node.propertyExpr) : 0)
      case 'call': return 1 + Math.max(depth(node.callee), ...node.args.map(depth), 0)
      case 'array': return 1 + Math.max(...node.elements.map(depth), 0)
      case 'object': return 1 + Math.max(...node.properties.map(p => depth(p.value)), 0)
      default: return 1
    }
  }
  return depth(ast)
}

export function assertSafeExpressionDepth(expression: string): void {
  const d = getExpressionAstDepth(expression)
  if (d > MAX_AST_DEPTH) {
    throw new Error(`表达式嵌套深度超限（${d} > ${MAX_AST_DEPTH}）`)
  }
}

export function expressionReferencesPageNumbers(expression: string): boolean {
  let ast: ASTNode
  try {
    ast = parse(tokenize(expression))
  } catch {
    return false
  }
  const visit = (node: ASTNode): boolean => {
    switch (node.type) {
      case 'ident': return node.name === 'pageIndex' || node.name === 'totalPages'
      case 'binary': return visit(node.left) || visit(node.right)
      case 'unary': return visit(node.arg)
      case 'ternary': return visit(node.cond) || visit(node.consequent) || visit(node.alternate)
      case 'member': return visit(node.object) || (node.propertyExpr ? visit(node.propertyExpr) : false)
      case 'call': return visit(node.callee) || node.args.some(visit)
      case 'array': return node.elements.some(visit)
      case 'object': return node.properties.some(property => visit(property.value))
      default: return false
    }
  }
  return visit(ast)
}

export function conditionReferencesPageNumbers(cond: RuleCondition, depth = 1): boolean {
  if (depth > MAX_CONDITION_DEPTH) throw new Error('规则条件嵌套深度超限')
  if (typeof cond === 'string') return expressionReferencesPageNumbers(cond)
  if ('logic' in cond) return cond.conditions.some(child => conditionReferencesPageNumbers(child, depth + 1))
  return cond.field === 'pageIndex' || cond.field === 'totalPages'
}

export function ruleReferencesPageNumbers(rule: DynamicRule): boolean {
  if (conditionReferencesPageNumbers(rule.when)) return true
  for (const val of Object.values(rule.set ?? {})) {
    if (typeof val === 'string' && val.startsWith('=') && expressionReferencesPageNumbers(val.slice(1))) {
      return true
    }
  }
  return false
}

/** 阶段二（分页后）属性安全判据：纯视觉不改几何，或非流式区域（页眉/页脚/fixed/repeat）显隐 */
export function isPostLayoutSafeKey(key: string, isNonFlowArea: boolean): boolean {
  if (POST_LAYOUT_VISUAL_KEYS.has(key)) return true
  if (key.startsWith('borders.') && key.endsWith('.color')) return true
  if (isNonFlowArea && (key === 'visible' || key === 'printOn')) return true
  return false
}

/** 对标 FastReport PrintOn 的页码显隐求值 */
export function resolvePrintOnVisibility(
  mode: PrintOnMode | undefined,
  pageIndex: number,
  totalPages: number,
): boolean {
  switch (mode) {
    case 'firstPage': return pageIndex === 1
    case 'lastPage': return pageIndex === totalPages
    case 'notFirstPage': return pageIndex > 1
    case 'oddPages': return pageIndex % 2 === 1
    case 'evenPages': return pageIndex % 2 === 0
    case 'all':
    case undefined:
    default:
      return true
  }
}

const MAX_EQUALS_DEPTH = 16

/** 统一的值等值比较（含 NaN === NaN、-0 === +0 及对象/数组结构比较），保证 eq 与 neq 严格互补 */
function looseEquals(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b || Object.is(a, b)) return true
  if (a == null || b == null) return false
  if (typeof a !== typeof b) return false
  if (typeof a !== 'object') return false
  if (depth > MAX_EQUALS_DEPTH) return false
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime())
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, idx) => looseEquals(item, b[idx], depth + 1))
  }
  const keysA = Object.keys(a as Record<string, unknown>)
  const keysB = Object.keys(b as Record<string, unknown>)
  if (keysA.length !== keysB.length) return false
  return keysA.every(
    k => Object.prototype.hasOwnProperty.call(b, k)
      && looseEquals((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth + 1),
  )
}

/** 求值单条规则条件（支持结构化条件树或纯 AST 表达式，零 JS eval） */
export function evaluateRuleCondition(
  cond: RuleCondition,
  data: Record<string, any>,
  depth = 1,
): boolean {
  if (depth > MAX_CONDITION_DEPTH) {
    throw new Error(`规则条件嵌套深度超限（>${MAX_CONDITION_DEPTH}）`)
  }
  if (typeof cond === 'string') {
    assertSafeExpressionDepth(cond)
    return Boolean(safeEval(cond, data))
  }
  if (!cond || typeof cond !== 'object' || Array.isArray(cond)) {
    throw new Error('非法规则条件：when 必须是表达式字符串或条件对象')
  }
  if ('logic' in cond) {
    const matched = cond.logic === 'or'
      ? cond.conditions.some(c => evaluateRuleCondition(c, data, depth + 1))
      : cond.conditions.every(c => evaluateRuleCondition(c, data, depth + 1))
    return cond.not ? !matched : matched
  }

  if (cond.field.split('.').some(seg => !seg || FORBIDDEN_PATH_SEGMENTS.has(seg))) {
    throw new Error(`非法条件字段：${cond.field}`)
  }
  const actual = getByPath(data, cond.field)
  if (typeof actual === 'function') {
    throw new Error(`非法条件字段（解析到函数引用）：${cond.field}`)
  }
  const expected = cond.value
  switch (cond.op) {
    case 'eq': return looseEquals(actual, expected)
    case 'neq': return !looseEquals(actual, expected)
    case 'gt': return Number(actual) > Number(expected)
    case 'gte': return Number(actual) >= Number(expected)
    case 'lt': return Number(actual) < Number(expected)
    case 'lte': return Number(actual) <= Number(expected)
    case 'in': {
      if (!Array.isArray(expected)) throw new Error('条件运算符 in 的比较值必须是数组')
      return expected.includes(actual)
    }
    case 'notIn': {
      if (!Array.isArray(expected)) throw new Error('条件运算符 notIn 的比较值必须是数组')
      return !expected.includes(actual)
    }
    case 'contains': return actual != null && expected != null && String(expected) !== '' && String(actual).includes(String(expected))
    case 'startsWith': return actual != null && expected != null && String(expected) !== '' && String(actual).startsWith(String(expected))
    case 'endsWith': return actual != null && expected != null && String(expected) !== '' && String(actual).endsWith(String(expected))
    case 'empty': return actual == null || actual === '' || (Array.isArray(actual) && actual.length === 0)
    case 'notEmpty': return actual != null && actual !== '' && !(Array.isArray(actual) && actual.length === 0)
    default:
      throw new Error(`未知条件运算符：${String((cond as any).op)}`)
  }
}

/** 求值规则 set 补丁项：以 '=' 开头按纯 AST 表达式求值，否则按字面目标值直接使用 */
export function resolveRuleSetValue(rawValue: unknown, data: Record<string, any>): unknown {
  if (typeof rawValue === 'string' && rawValue.startsWith('=')) {
    const expr = rawValue.slice(1)
    assertSafeExpressionDepth(expr)
    return safeEval(expr, data)
  }
  return rawValue
}

/**
 * 求值一组声明式规则并返回合并后的有序补丁键值对。
 * - 不修改原对象，调用方按需校验并应用。
 * - 支持 stopOnMatch 命中短路。
 */
export function evaluateDynamicRules(
  rules: readonly DynamicRule[],
  data: Record<string, any>,
): { patches: Array<{ key: string; value: unknown; ruleId?: string }>; errors: string[] } {
  const patches: Array<{ key: string; value: unknown; ruleId?: string }> = []
  const errors: string[] = []
  if (rules.length > MAX_RULES_PER_ELEMENT) {
    errors.push(`单元素规则数量超限（${rules.length} > ${MAX_RULES_PER_ELEMENT}）`)
    return { patches, errors }
  }
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]
    const tag = rule && typeof rule === 'object' && rule.id ? `规则[${rule.id}]` : `规则#${i + 1}`
    try {
      if (!rule || typeof rule !== 'object') throw new Error('规则必须为对象')
      if (rule.enabled === false) continue
      const matched = evaluateRuleCondition(rule.when, data)
      if (!matched) continue
      for (const [key, rawVal] of Object.entries(rule.set ?? {})) {
        try {
          const resolved = resolveRuleSetValue(rawVal, data)
          patches.push({ key, value: resolved, ruleId: rule.id })
        } catch (err) {
          errors.push(`${tag}.${key}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      if (rule.stopOnMatch) break
    } catch (err) {
      errors.push(`${tag}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return { patches, errors }
}

function normalizeScopedPatchValue(key: string, value: unknown): unknown {
  if (key === 'visible' && typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
  }
  return value
}

/**
 * 统一求值作用域级（表格行/单元格等）dynamic + rules 补丁：
 * 渲染管线（data-binder）与设计态画布（canvas/table）共用同一纯函数，保证两端行为一致。
 */
export function evaluateScopedDynamicPatches(
  rawDynamic: Record<string, string> | undefined,
  rawRules: readonly DynamicRule[] | undefined,
  allowedKeys: ReadonlySet<string>,
  allowBorderPaths: boolean,
  ctx: Record<string, any>,
  onError?: (message: string) => void,
): Record<string, any> {
  const patch: Record<string, any> = {}
  const isAllowed = (k: string): boolean => {
    if (allowedKeys.has(k)) return true
    if (allowBorderPaths && k.startsWith('borders.') && isValidDynamicTargetKey(k)) return true
    return false
  }
  if (rawDynamic && typeof rawDynamic === 'object' && !Array.isArray(rawDynamic)) {
    for (const [k, expr] of Object.entries(rawDynamic)) {
      if (!isAllowed(k) || typeof expr !== 'string') {
        onError?.(`非法表格动态属性：${k}`)
        continue
      }
      try {
        assertSafeExpressionDepth(expr)
        const val = normalizeScopedPatchValue(k, safeEval(expr, ctx))
        assertDynamicOptionValue(k, val)
        applyDynamicPatchValue(patch, k, val)
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err))
      }
    }
  }
  if (Array.isArray(rawRules) && rawRules.length > 0) {
    const { patches, errors } = evaluateDynamicRules(rawRules, ctx)
    for (const msg of errors) onError?.(msg)
    for (const item of patches) {
      if (!isAllowed(item.key)) {
        onError?.(`非法表格动态属性：${item.key}`)
        continue
      }
      try {
        const val = normalizeScopedPatchValue(item.key, item.value)
        assertDynamicOptionValue(item.key, val)
        applyDynamicPatchValue(patch, item.key, val)
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err))
      }
    }
  }
  return patch
}

/** 画布和出纸共用的元素求值入口。仅分页后的视觉属性延迟求值，不写回模板。 */
export function resolveElementLogic<T extends object>(
  source: T & { dynamic?: unknown; rules?: unknown },
  elementType: string,
  data: Record<string, unknown>,
  nonFlow = false,
) {
  const errors: string[] = []
  const rules: DynamicRule[] = Array.isArray(source.rules) ? source.rules : []
  if (!source.dynamic && !rules.length) return { options: source, hidden: false, errors }
  const options: Record<string, unknown> = { ...source } as Record<string, unknown>
  const later: Record<string, string> = {}
  const pageRules: DynamicRule[] = []
  const report = (e: unknown) => errors.push(e instanceof Error ? e.message : String(e))
  const check = (key: string, page: boolean) => {
    if (!isValidDynamicTargetKey(key, elementType)) throw new Error(`非法动态属性：${key}`)
    if (page && !isPostLayoutSafeKey(key, nonFlow)) throw new Error(`页码条件不允许修改属性：${key}`)
  }
  let hidden = false
  function write(key: string, value: unknown) {
    check(key, false)
    assertDynamicOptionValue(key, value)
    applyDynamicPatchValue(options, key, value)
    if (key === 'visible') hidden = !value
  }
  for (const [key, expr] of Object.entries(source.dynamic ?? {})) {
    try {
      if (typeof expr !== 'string') throw new Error(`非法动态表达式：${key}`)
      assertSafeExpressionDepth(expr)
      const page = expressionReferencesPageNumbers(expr)
      check(key, page)
      if (page) later[key] = expr
      else {
        const value = safeEval(expr, data)
        write(key, key === 'visible' ? Boolean(value) : value)
      }
    } catch (e) { report(e) }
  }
  if (rules.length > MAX_RULES_PER_ELEMENT) errors.push('单元素规则数量超限')
  else for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]
    const tag = rule && typeof rule === 'object' && rule.id ? `规则[${rule.id}]` : `规则#${i + 1}`
    try {
      if (!rule || typeof rule !== 'object') throw new Error('规则必须为对象')
      if (rule.enabled === false) continue
      if (ruleReferencesPageNumbers(rule)) {
        const safeSet: Record<string, unknown> = {}
        for (const [key, raw] of Object.entries(rule.set ?? {})) {
          try {
            check(key, true)
            safeSet[key] = raw
          } catch (e) { errors.push(`${tag}.${key}: ${e instanceof Error ? e.message : String(e)}`) }
        }
        if (Object.keys(safeSet).length > 0) pageRules.push({ ...rule, set: safeSet })
        continue
      }
      if (!evaluateRuleCondition(rule.when, data)) continue
      for (const [key, raw] of Object.entries(rule.set ?? {})) {
        try { write(key, resolveRuleSetValue(raw, data)) } catch (e) { errors.push(`${tag}.${key}: ${e instanceof Error ? e.message : String(e)}`) }
      }
      if (rule.stopOnMatch) break
    } catch (e) { errors.push(`${tag}: ${e instanceof Error ? e.message : String(e)}`) }
  }
  if (Object.keys(later).length) options._postLayoutDynamic = later
  if (pageRules.length) options._postLayoutRules = pageRules
  return { options: options as T, hidden, errors }
}
