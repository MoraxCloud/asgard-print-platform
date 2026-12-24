import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from '../validate.js'

function template(options: Record<string, unknown>) {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 'badge', type: 'text', printElementType: { type: 'text' }, options: {
      left: 0, top: 0, width: 20, height: 10, ...options,
    } }],
  }
}

describe('dynamic 契约与脚本移除', () => {
  it('接受合法表达式动态规则', () => {
    const result = validateTemplateJson(template({
      dynamic: { visible: 'urgent === true', color: "'#d0021b'" },
    }))
    expect(result.unknownKeys).not.toContain('elements[0].options.dynamic')
    expect(result.ok).toBe(true)
  })

  it('拒绝动态规则写入结构属性', () => {
    const result = validateTemplateJson(template({ dynamic: { tableRows: '[]' } }))
    expect(result.ok).toBe(false)
    expect(result.issues.some(issue => issue.path.includes('dynamic') && issue.message.includes('tableRows'))).toBe(true)
  })

  it('接受图片、码制、表格与 flowList 动态属性', () => {
    const result = validateTemplateJson(template({
      dynamic: {
        barcodeType: "'CODE128'",
        fit: "'cover'",
        tableDefaultFontSize: '14',
        flowColumns: '3',
        flowLayoutMode: "'dynamic'",
      },
    }))
    expect(result.ok).toBe(true)
    expect(result.issues.filter(issue => issue.level === 'error')).toHaveLength(0)
  })

  it('拒绝元素脚本并从返回数据中剥离', () => {
    const result = validateTemplateJson(template({ script: 'return { visible: true }' }))
    expect(result.ok).toBe(false)
    expect(result.issues.some(issue => issue.path === 'elements[0].options.script' && issue.level === 'error')).toBe(true)
    const data = result.data as { elements: Array<{ options: Record<string, unknown> }> }
    expect(data.elements[0]?.options.script).toBeUndefined()
  })

  it('接受声明式 rules、点号边框路径与新增外观/页码属性', () => {
    const result = validateTemplateJson(template({
      opacity: 0.85,
      borderRadius: 2,
      fontStyle: 'italic',
      printOn: 'lastPage',
      dynamic: { 'borders.bottom.color': "'#dc2626'" },
      rules: [
        {
          id: 'r1',
          when: {
            logic: 'and',
            conditions: [
              { field: 'status', op: 'eq', value: 'OVERDUE' },
              { field: 'amount', op: 'gt', value: 100 },
            ],
          },
          set: { color: '#dc2626', 'borders.bottom.color': '#dc2626', opacity: 0.9 },
          stopOnMatch: true,
        },
      ],
    }))
    expect(result.ok).toBe(true)
  })

  it('拒绝 rules 中写入结构黑名单属性', () => {
    const result = validateTemplateJson(template({
      rules: [{ when: 'true', set: { tableRows: [] } }],
    }))
    expect(result.ok).toBe(false)
    expect(result.issues.some(issue => issue.path.includes('rules') && issue.message.includes('tableRows'))).toBe(true)
  })

  it('不依赖运行时插件注册表：放行插件扩展属性键，同时拦截原型链污染路径', () => {
    const extRes = validateTemplateJson(template({
      rules: [{ when: 'true', set: { badgeTheme: 'warning' } }],
    }))
    expect(extRes.ok).toBe(true)

    const protoRes = validateTemplateJson(template({
      dynamic: { 'borders.__proto__.color': "'#000'" },
    }))
    expect(protoRes.ok).toBe(false)

    const protoFieldRes = validateTemplateJson(template({
      rules: [{ when: { field: 'constructor.name', op: 'eq', value: 'Object' }, set: { color: '#000' } }],
    }))
    expect(protoFieldRes.ok).toBe(false)
  })

  it('P1-4（BUG-02）：in/notIn 的比较值非数组时契约拒绝，为数组时通过', () => {
    const badIn = validateTemplateJson(template({
      rules: [{ when: { field: 'status', op: 'in', value: 'A,B' }, set: { color: '#000' } }],
    }))
    expect(badIn.ok).toBe(false)

    const badNotIn = validateTemplateJson(template({
      rules: [{ when: { field: 'status', op: 'notIn', value: 'A,B' }, set: { color: '#000' } }],
    }))
    expect(badNotIn.ok).toBe(false)

    const okIn = validateTemplateJson(template({
      rules: [{ when: { field: 'status', op: 'in', value: ['A', 'B'] }, set: { color: '#000' } }],
    }))
    expect(okIn.ok).toBe(true)
  })

  it('P1/P2：契约层前置校验 set 字面值类型与范围，同时放行 = 表达式、var(--brand) 与数字 fontWeight', () => {
    const badOpacity = validateTemplateJson(template({
      rules: [{ when: 'true', set: { opacity: 5 } }],
    }))
    expect(badOpacity.ok).toBe(false)

    const badFontSize = validateTemplateJson(template({
      rules: [{ when: 'true', set: { fontSize: 'big' } }],
    }))
    expect(badFontSize.ok).toBe(false)

    const okExprAndStyle = validateTemplateJson(template({
      rules: [{
        when: 'true',
        set: { opacity: '=amount > 0 ? 1 : 0.5', color: 'var(--brand)', fontWeight: 700 },
      }],
    }))
    expect(okExprAndStyle.ok).toBe(true)
  })
})
