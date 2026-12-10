import { describe, expect, it } from 'vitest'
import { tokenize } from '../src/lexer.js'
import { parse } from '../src/parser.js'
import { evaluate } from '../src/evaluator.js'
import type { ExprFunction } from '../src/types.js'

function run(expression: string, context: Record<string, unknown> = {}, functions: Record<string, ExprFunction> = {}) {
  return evaluate(parse(tokenize(expression)), context, functions)
}

describe('逻辑与三目表达式增强', () => {
  it('&& 短路且返回左操作数', () => {
    expect(run('false && missing.value')).toBe(false)
    expect(run('0 && missing.value')).toBe(0)
  })

  it('|| 短路且返回左操作数', () => {
    expect(run('true || missing.value')).toBe(true)
    expect(run("'ok' || missing.value")).toBe('ok')
  })

  it('短路分支不会调用函数', () => {
    let calls = 0
    const touch = () => { calls++; return true }
    expect(run('false && touch()', {}, { touch })).toBe(false)
    expect(run('true || touch()', {}, { touch })).toBe(true)
    expect(calls).toBe(0)
  })

  it('?? 只对 null/undefined 取右侧', () => {
    expect(run("null ?? 'fallback'")).toBe('fallback')
    expect(run("undefined ?? 'fallback'")).toBe('fallback')
    expect(run("0 ?? 'fallback'")).toBe(0)
    expect(run("false ?? 'fallback'")).toBe(false)
    expect(run("'' ?? 'fallback'")).toBe('')
    expect(run("null ?? undefined ?? 'last'")).toBe('last')
  })

  it('and/or/not 关键字别名与符号等价', () => {
    expect(run('true and false')).toBe(false)
    expect(run('false or true')).toBe(true)
    expect(run('not false')).toBe(true)
    expect(run('not (true or missing.value)')).toBe(false)
  })

  it('三目保持右结合并支持嵌套', () => {
    expect(run("false ? 'a' : true ? 'b' : 'c'")).toBe('b')
    expect(run("true ? (false ? 'a' : 'b') : 'c'")).toBe('b')
  })

  it('三目分支保持惰性求值', () => {
    expect(run("true ? 'ok' : missing.value")).toBe('ok')
    expect(run("false ? missing.value : 'ok'")).toBe('ok')
  })

  it('逻辑、空值合并与三目优先级正确', () => {
    expect(run("false || true ? 'yes' : 'no'")).toBe('yes')
    expect(run("null ?? false || true")).toBe(true)
    expect(run("false && true || true")).toBe(true)
    expect(run("true || false && false")).toBe(true)
  })
})
