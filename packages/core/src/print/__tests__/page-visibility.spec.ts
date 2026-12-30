import { describe, expect, it } from 'vitest'
import { evaluatePageVisibility, pageVisibilityNeedsPageNumbers } from '../page-visibility.js'

const rule = (fields: string[], logic: 'and' | 'or' = 'and') => ({
  when: { logic, conditions: fields.map(field => ({ field, op: 'empty' as const })) },
  set: { visible: false },
})

describe('页面级可见性求值', () => {
  it('静态 visible、dynamic.visible 与规则按顺序求值', () => {
    expect(evaluatePageVisibility({ visible: false }, {}).visible).toBe(false)
    expect(evaluatePageVisibility({ dynamic: { visible: 'urgent' } }, { urgent: false }).visible).toBe(false)
    expect(evaluatePageVisibility({ dynamic: { visible: 'urgent' } }, { urgent: true }).visible).toBe(true)

    const page = {
      dynamic: { visible: 'show' },
      rules: [
        { when: 'show', set: { visible: false } },
        { when: 'show', set: { visible: true } },
      ],
    }
    expect(evaluatePageVisibility(page, { show: true }).visible).toBe(true)
    expect(evaluatePageVisibility(page, { show: false }).visible).toBe(false)
  })

  it('关键元素全部缺失（and）与任一缺失（or）', () => {
    const andPage = { rules: [rule(['prescNo', 'patientName'], 'and')] }
    expect(evaluatePageVisibility(andPage, {}).visible).toBe(false)
    expect(evaluatePageVisibility(andPage, { prescNo: '' }).visible).toBe(false)
    expect(evaluatePageVisibility(andPage, { prescNo: 'P1' }).visible).toBe(true)

    const orPage = { rules: [rule(['prescNo', 'patientName'], 'or')] }
    expect(evaluatePageVisibility(orPage, { prescNo: 'P1' }).visible).toBe(false)
    expect(evaluatePageVisibility(orPage, { prescNo: 'P1', patientName: '张三' }).visible).toBe(true)
  })

  it('规则支持 enabled:false 跳过、stopOnMatch 短路与仅针对 visible 合并', () => {
    const page = {
      rules: [
        { enabled: false, when: 'skip', set: { visible: false } },
        { when: 'skip', set: { pageBackground: '#fef3c7' }, stopOnMatch: true },
        { when: 'skip', set: { visible: false } },
      ],
    }
    expect(evaluatePageVisibility(page, { skip: true }).visible).toBe(true)
    expect(evaluatePageVisibility(page, { skip: false }).visible).toBe(true)

    const patchPage = { rules: [{ when: 'always', set: { 'watermark.text': '草稿' } }] }
    expect(evaluatePageVisibility(patchPage, { always: true }).visible).toBe(true)
  })

  it('页码依赖延迟到第二阶段，并按 1 基 pageIndex/totalPages 求值', () => {
    const page = {
      rules: [{ when: { field: 'pageIndex', op: 'eq', value: 2 }, set: { visible: false } }],
    }
    expect(pageVisibilityNeedsPageNumbers(page)).toBe(true)
    expect(evaluatePageVisibility(page, {})).toMatchObject({ visible: true, deferred: true })
    expect(evaluatePageVisibility(page, {}, { pageIndex: 2, totalPages: 3 })).toMatchObject({ visible: false, deferred: true })
    expect(evaluatePageVisibility(page, {}, { pageIndex: 1, totalPages: 3 })).toMatchObject({ visible: true, deferred: true })

    const dynamicPage = { dynamic: { visible: 'pageIndex === totalPages' } }
    expect(pageVisibilityNeedsPageNumbers(dynamicPage)).toBe(true)
    expect(evaluatePageVisibility(dynamicPage, { pageIndex: 1, totalPages: 2 }, { pageIndex: 1, totalPages: 2 }).visible).toBe(false)
    expect(evaluatePageVisibility(dynamicPage, {}, { pageIndex: 2, totalPages: 2 }).visible).toBe(true)

    const nonDeferred = { dynamic: { visible: 'pageIndex === totalPages' } }
    expect(pageVisibilityNeedsPageNumbers({ visible: false, dynamic: { visible: 'true' } })).toBe(false)
    expect(evaluatePageVisibility({ visible: true }, {})).toMatchObject({ visible: true, deferred: false })
    expect(pageVisibilityNeedsPageNumbers(nonDeferred)).toBe(true)
  })

  it('表达式/规则错误收集到 errors 且不抛出，保留当前可见性', () => {
    const badDynamic = evaluatePageVisibility({ dynamic: { visible: 'foo(' } }, {})
    expect(badDynamic.visible).toBe(true)
    expect(badDynamic.errors.length).toBeGreaterThan(0)

    const badRule = evaluatePageVisibility({
      rules: [{ when: { field: '__proto__.x', op: 'eq', value: 1 }, set: { visible: false } }],
    }, {})
    expect(badRule.visible).toBe(true)
    expect(badRule.errors.length).toBeGreaterThan(0)
  })
})
