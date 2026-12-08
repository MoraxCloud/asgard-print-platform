// print-core/src/render/expression-eval.ts
// 渲染管线表达式求值：基于模板引擎 + 渲染扩展函数（MONEY/DATE/IF 等）与聚合预处理。
// 同构模块：Node（print-render）与浏览器（print-canvas 预览）共用。

import { tokenize } from '../lexer.js'
import { parse } from '../parser.js'
import { evaluate as evaluateAst } from '../evaluator.js'
import { compileTemplate } from '../template-parser.js'
import type { ExprFunction } from '../types.js'
import {
  formatMoney,
  formatDate,
  toUpperCaseAmount,
  ifFn,
  sum,
  avg,
  count,
  min,
  max,
  addNumbers,
  subtractNumbers,
  multiplyNumbers,
  divideNumbers,
  round,
  roundUp,
  roundDown,
  roundHalfEven,
} from '../functions/index.js'

/** 轻量引擎：与 TemplateEngine 同构，避免与包入口 index.ts 形成循环依赖 */
class RenderEngine {
  private functions: Record<string, ExprFunction> = {}

  registerFunction(name: string, fn: ExprFunction): void {
    this.functions[name] = fn
  }

  evaluate(expression: string, context: Record<string, any>): any {
    const tokens = tokenize(expression)
    const ast = parse(tokens)
    return evaluateAst(ast, context, this.functions)
  }

  render(template: string, context: Record<string, any>): string {
    return compileTemplate(template, this.functions)(context)
  }
}

const engine = new RenderEngine()

const MAX_MATCH_PATTERN_LEN = 64
const MAX_MATCH_INPUT_LEN = 1024

/** 静态检测正则是否存在 ReDoS 高危模式（嵌套/交替分支量词、反向引用、环视、Unicode 属性类、量词超限） */
function isSafeRegexPattern(pattern: string): boolean {
  if (pattern.length === 0 || pattern.length > MAX_MATCH_PATTERN_LEN) return false
  // 拦截反向引用（\1..\9）、零宽断言/环视（(?=、(?!、(?<=、(?<!）及 Unicode 属性类（\p{} / \P{}）
  if (/\\[1-9]|\\[pP]\{|\(\?[=!<]/.test(pattern)) return false
  const quantifierCount = (pattern.match(/[*+?{]/g) || []).length
  if (quantifierCount > 8) return false
  // 禁止连续重复量词（如 ++ / ** / +* / {1,5}+）
  if (/(?:[+*?]|\{\d+,?\d*\})\s*(?:[+*]|\{\d+,?\d*\})/.test(pattern)) return false
  // O(n) 分组栈检测：任意分组（含非捕获组 (?:...)）内含量词或交替分支 | 且紧跟量词时一律拦截
  const groupStack: Array<{ hasQuantifier: boolean; hasAlternation: boolean }> = []
  let inCharClass = false
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!
    if (ch === '\\') { i++; continue }
    if (inCharClass) {
      if (ch === ']') inCharClass = false
      continue
    }
    if (ch === '[') { inCharClass = true; continue }
    if (ch === '(') {
      groupStack.push({ hasQuantifier: false, hasAlternation: false })
      // 跳过非捕获组前缀 (?: 避免将 ? 误计为量词
      if (pattern[i + 1] === '?' && pattern[i + 2] === ':') i += 2
      continue
    }
    if (ch === ')') {
      const top = groupStack.pop()
      const riskyInner = Boolean(top && (top.hasQuantifier || top.hasAlternation))
      const next = pattern[i + 1]
      const followedByQuantifier = next === '*' || next === '+' || next === '{'
      if (riskyInner && followedByQuantifier) return false
      if (top && groupStack.length > 0) {
        const parent = groupStack[groupStack.length - 1]!
        if (top.hasQuantifier) parent.hasQuantifier = true
        if (top.hasAlternation) parent.hasAlternation = true
      }
      continue
    }
    if (ch === '|') {
      if (groupStack.length > 0) groupStack[groupStack.length - 1]!.hasAlternation = true
      continue
    }
    if (ch === '*' || ch === '+' || ch === '{') {
      for (const g of groupStack) g.hasQuantifier = true
    }
  }
  return groupStack.length === 0
}

// 扩展格式化函数
const FORMAT_FUNCTIONS: Record<string, (...args: any[]) => any> = {
  MONEY: formatMoney,
  DATE: formatDate,
  UPPER: toUpperCaseAmount,
  IF: ifFn,
  CONCAT: (...args: any[]) => args.filter(v => v != null).map(String).join(''),
  IFEMPTY: (v: any, d: string) => (v != null && v !== '' ? String(v) : d),
  LEN: (s: string) => String(s).length,
  // 四则运算（与 +/-/*// 运算符同一套数值语义，供不方便写运算符的场景使用）
  ADD: addNumbers,
  SUB: subtractNumbers,
  MUL: multiplyNumbers,
  DIV: divideNumbers,
  // 数值修约
  ROUND: round,
  ROUNDUP: roundUp,
  CEIL: roundUp,
  ROUNDDOWN: roundDown,
  FLOOR: roundDown,
  ROUNDBANK: roundHalfEven,
  // 多分支与集合/匹配纯函数（零 JS eval，ReDoS 防护）
  CASE: (target: any, ...pairs: any[]) => {
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      if (target === pairs[i]) return pairs[i + 1]
    }
    return pairs.length % 2 === 1 ? pairs[pairs.length - 1] : ''
  },
  IN: (target: any, ...items: any[]) => {
    const list = items.length === 1 && Array.isArray(items[0]) ? items[0] : items
    return list.includes(target)
  },
  CONTAINS: (source: any, search: any) => {
    if (Array.isArray(source)) return source.includes(search)
    if (source == null || search == null) return false
    return String(source).includes(String(search))
  },
  MATCH: (source: any, pattern: any) => {
    if (source == null || typeof pattern !== 'string' || !isSafeRegexPattern(pattern)) return false
    const input = String(source)
    if (input.length > MAX_MATCH_INPUT_LEN) return false
    try {
      return new RegExp(pattern).test(input)
    } catch {
      return false
    }
  },
}

for (const [name, fn] of Object.entries(FORMAT_FUNCTIONS)) {
  engine.registerFunction(name, fn)
}

// ─── 聚合函数 ───

function aggregate(fn: string, field: string, rows: Record<string, any>[]): number {
  switch (fn.toUpperCase()) {
    case 'SUM': return sum(rows, field)
    case 'AVG': return avg(rows, field)
    case 'COUNT': return count(rows, field)
    case 'MIN': return min(rows, field)
    case 'MAX': return max(rows, field)
    default: return 0
  }
}

/**
 * 在受限沙箱内求值表达式
 * @param expr 表达式字符串
 * @param context 上下文变量
 */
export function safeEval(expr: string, context: Record<string, any>): any {
  return engine.evaluate(expr, context)
}

/**
 * 模板字符串求值：{表达式} 内求值，外为字面文本。
 * 聚合函数 SUM/AVG/COUNT/MIN/MAX(field) 预处理（需 ctx.rows）。
 *
 * @param errorFallback 求值失败（如字段缺失抛「未定义的标识符」）时的整段替代文本。
 *   缺省时保留原表达式文本（历史行为）；传入时用示例值整段回落，使预览不暴露 `{expr}` 原文。
 *   注意：字段存在但求值为空（null/undefined/空串）不抛错，不会触发回落——真实数据始终优先。
 */
export function evaluateTemplate(
  text: string,
  ctx: Record<string, any>,
  errorFallback?: string,
): string {
  if (!text) return ''
  if (!text.includes('{')) return text
  const rows: Record<string, any>[] = Array.isArray(ctx.rows) ? ctx.rows : []

  // 预处理聚合函数
  const processedText = text.replace(/\{([^}]+)\}/g, (_match, inner) => {
    let expr = inner.trim()
    // 聚合函数预处理：SUM(field) -> 数值字面量
    expr = expr.replace(/\b(SUM|AVG|COUNT|MIN|MAX)\(([^)]+)\)/g, (_m: string, fn: string, arg: string) => {
      const field = arg.trim().replace(/^['"]|['"]$/g, '')
      return String(aggregate(fn, field, rows))
    })
    return `{${expr}}`
  })

  try {
    return engine.render(processedText, ctx)
  } catch {
    // 降级：有示例值则整段回落（#IKVLXT），否则保留原表达式
    return errorFallback ?? text
  }
}
