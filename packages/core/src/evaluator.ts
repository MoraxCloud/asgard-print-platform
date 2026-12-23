// packages/print-core/src/evaluator.ts
import { t as tr } from './i18n/index.js'
import type { ASTNode, ExprFunction } from './types.js'
import {
  decimalAdd,
  decimalDivide,
  decimalModulo,
  decimalMultiply,
  decimalSubtract,
  isNumericLike,
  toNumber,
} from './numeric.js'

const SAFE_GLOBALS: Record<string, any> = {
  Math, Number, String, Boolean, parseInt, parseFloat, isNaN,
  true: true, false: false, null: null, undefined,
}

const DANGEROUS_PROPS = new Set([
  'constructor', '__proto__', 'prototype',
  '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
])

const CALLABLE_GLOBALS = new Set(['Number', 'String', 'Boolean', 'parseInt', 'parseFloat', 'isNaN'])

export function evaluate(
  node: ASTNode,
  context: Record<string, any>,
  functions: Record<string, ExprFunction> = {},
): any {
  switch (node.type) {
    case 'num':
      return node.value
    case 'str':
      return node.value
    case 'bool':
      return node.value
    case 'ident':
      return evalIdent(node.name, context, functions)
    case 'binary':
      return evalBinary(node, context, functions)
    case 'unary':
      return evalUnary(node, context, functions)
    case 'ternary':
      return evaluate(node.cond, context, functions)
        ? evaluate(node.consequent, context, functions)
        : evaluate(node.alternate, context, functions)
    case 'member':
      return evalMember(node, context, functions)
    case 'call':
      return evalCall(node, context, functions)
    case 'array':
      return node.elements.map(e => evaluate(e, context, functions))
    case 'object':
      return Object.fromEntries(
        node.properties.map(p => [p.key, evaluate(p.value, context, functions)])
      )
  }
}

function evalIdent(name: string, context: Record<string, any>, functions: Record<string, ExprFunction>): any {
  if (Object.prototype.hasOwnProperty.call(context, name)) {
    return context[name]
  }
  if (Object.prototype.hasOwnProperty.call(SAFE_GLOBALS, name)) {
    return SAFE_GLOBALS[name]
  }
  throw new Error(tr('diagnostic.evaluator.undefinedIdentifier', { name }))
}

function evalBinary(node: { op: string; left: ASTNode; right: ASTNode }, context: Record<string, any>, functions: Record<string, ExprFunction>): any {
  const left = evaluate(node.left, context, functions)
  if (node.op === '&&') return left ? evaluate(node.right, context, functions) : left
  if (node.op === '||') return left ? left : evaluate(node.right, context, functions)
  if (node.op === '??') return left == null ? evaluate(node.right, context, functions) : left
  const right = evaluate(node.right, context, functions)

  switch (node.op) {
    // 数值运算统一走十进制精确实现：消除 0.1 + 0.2 类浮点噪声、字符串数字按数值处理、除零兜底 0
    case '+':
      return isNumericOperands(left, right) ? decimalAdd(left, right) : concatOperands(left, right)
    case '-': return decimalSubtract(left, right)
    case '*': return decimalMultiply(left, right)
    case '/': return decimalDivide(left, right)
    case '%': return decimalModulo(left, right)
    case '<': return left < right
    case '>': return left > right
    case '<=': return left <= right
    case '>=': return left >= right
    case '==': return left == right
    case '!=': return left != right
    case '===': return left === right
    case '!==': return left !== right
    default:
      throw new Error(tr('diagnostic.evaluator.unknownOperator', { op: node.op }))
  }
}

function evalUnary(node: { op: string; arg: ASTNode }, context: Record<string, any>, functions: Record<string, ExprFunction>): any {
  const arg = evaluate(node.arg, context, functions)
  switch (node.op) {
    case '-': return decimalSubtract(0, arg)
    case '+': return toNumber(arg)
    case '!': return !arg
    default:
      throw new Error(tr('diagnostic.evaluator.unknownUnaryOperator', { op: node.op }))
  }
}

/** 字符串拼接：null / undefined 视为空串，避免单据上印出 "null" */
function concatOperands(left: unknown, right: unknown): string {
  return `${left == null ? '' : String(left)}${right == null ? '' : String(right)}`
}

/**
 * `+` 是否按数值相加：两侧都是数字（或可解析为数字的非空字符串）、
 * 或一侧为数字另一侧为空值（null / undefined / 空串按 0）时才走数值运算；
 * 其余情况保持字符串拼接，避免破坏 `name + '有限公司'` 一类既有写法。
 */
function isNumericOperands(left: unknown, right: unknown): boolean {
  const l = operandKind(left)
  const r = operandKind(right)
  if (l === 'other' || r === 'other') return false
  return l === 'num' || r === 'num'
}

function operandKind(value: unknown): 'num' | 'neutral' | 'other' {
  if (value == null || value === '') return 'neutral'
  if (isNumericLike(value)) return 'num'
  return 'other'
}

function evalMember(
  node: { object: ASTNode; property: string; propertyExpr?: ASTNode; computed: boolean },
  context: Record<string, any>,
  functions: Record<string, ExprFunction>,
): any {
  const obj = evaluate(node.object, context, functions)
  if (obj == null) {
    throw new Error(tr('diagnostic.evaluator.nullProperty'))
  }
  let prop: string
  if (node.computed && node.propertyExpr) {
    const rawKey = evaluate(node.propertyExpr, context, functions)
    if (typeof rawKey !== 'string' && typeof rawKey !== 'number') {
      throw new Error(tr('diagnostic.evaluator.forbiddenProperty', { property: String(rawKey) }))
    }
    prop = String(rawKey)
  } else {
    prop = node.property
  }
  if (DANGEROUS_PROPS.has(prop)) {
    throw new Error(tr('diagnostic.evaluator.forbiddenProperty', { property: prop }))
  }
  if (node.computed && !Object.prototype.hasOwnProperty.call(obj, prop)) {
    return undefined
  }
  return (obj as any)[prop]
}

function evalCall(node: { callee: ASTNode; args: ASTNode[] }, context: Record<string, any>, functions: Record<string, ExprFunction>): any {
  // 全局函数
  if (node.callee.type === 'ident' && CALLABLE_GLOBALS.has(node.callee.name)) {
    const fn = SAFE_GLOBALS[node.callee.name]
    const args = node.args.map(a => evaluate(a, context, functions))
    return fn(...args)
  }

  // Math 静态方法（仅允许静态成员访问，禁止计算下标动态调用）
  if (node.callee.type === 'member' && !node.callee.computed && node.callee.object.type === 'ident' && node.callee.object.name === 'Math') {
    const method = (Math as any)[node.callee.property]
    if (typeof method !== 'function') {
      throw new Error(tr('diagnostic.evaluator.mathNotMethod', { name: node.callee.property }))
    }
    const args = node.args.map(a => evaluate(a, context, functions))
    return method(...args)
  }

  // 自定义函数
  let fnName: string | undefined
  if (node.callee.type === 'ident') {
    fnName = node.callee.name
  } else if (node.callee.type === 'member') {
    // obj.method() 形式暂不支持，只支持顶级函数
    throw new Error(tr('diagnostic.evaluator.noMethodCall'))
  }

  if (fnName && functions[fnName]) {
    const args = node.args.map(a => evaluate(a, context, functions))
    return functions[fnName](...args)
  }

  // 如果标识符在上下文中但不是函数
  if (fnName && Object.prototype.hasOwnProperty.call(context, fnName)) {
    throw new Error(tr('diagnostic.evaluator.notFunction', { name: fnName }))
  }

  throw new Error(tr('diagnostic.evaluator.forbiddenCall', { name: fnName ?? '表达式' }))
}
