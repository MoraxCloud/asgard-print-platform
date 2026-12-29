import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from '../validate.js'

function page(extra: Record<string, unknown> = {}) {
  return {
    unit: 'mm',
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{
      id: 'title', type: 'text', printElementType: { type: 'text' },
      options: { left: 0, top: 0, width: 60, height: 10, formatter: '{title}' },
    }],
    ...extra,
  }
}

const keyRule = {
  id: 'page-key-elements',
  name: '关键元素缺失隐藏页面',
  enabled: true,
  when: {
    logic: 'and',
    conditions: [
      { field: 'prescNo', op: 'empty' },
      { field: 'patientName', op: 'empty' },
    ],
  },
  set: { visible: false },
  stopOnMatch: false,
}

describe('页面级 visible / dynamic / rules 契约', () => {
  it('接受单页 visible、dynamic 与关键元素规则', () => {
    const res = validateTemplateJson(page({
      visible: false,
      dynamic: {
        visible: 'urgent === true',
        pageBackground: "urgent ? '#fff7ed' : '#ffffff'",
        'watermark.text': "'加急件'",
      },
      rules: [
        keyRule,
        {
          when: { field: 'amount', op: 'lt', value: 0 },
          set: {
            visible: '=amount < 0',
            pageBackground: '#fef3c7',
            'watermark.color': '#dc2626',
            'watermark.text': '草稿',
            'watermark.visible': true,
            'watermark.opacity': 0.35,
          },
        },
      ],
    }))
    expect(res.issues.filter(i => i.level === 'error')).toEqual([])
    expect(res.ok).toBe(true)
  })

  it('接受多页模板每页独立的页面规则与可见性', () => {
    const res = validateTemplateJson({
      version: 1,
      dataSourceVersion: 2,
      pages: [
        page({ name: '封面', visible: false }),
        page({ name: '正文', rules: [keyRule] }),
      ],
    })
    expect(res.issues.filter(i => i.level === 'error')).toEqual([])
    expect(res.ok).toBe(true)
  })

  it('拒绝页面规则写入非页面目标（元素属性、结构属性与未知键）', () => {
    for (const key of ['color', 'tableRows', 'watermark.enabled', 'badgeTheme', '__proto__']) {
      const res = validateTemplateJson(page({
        rules: [{ when: 'true', set: { [key]: key === 'tableRows' ? [] : '#000' } }],
      }))
      expect(res.ok, key).toBe(false)
      expect(res.issues.some(issue => issue.path.includes('rules')), key).toBe(true)
    }
  })

  it('拒绝页面规则目标字面值的类型、范围与不安全颜色，同时放行 = 表达式', () => {
    const badValues: Array<Record<string, unknown>> = [
      { visible: 'yes' },
      { visible: 1 },
      { 'watermark.visible': 'true' },
      { 'watermark.opacity': 2 },
      { 'watermark.opacity': -0.1 },
      { 'watermark.opacity': 'half' },
      { 'watermark.text': 123 },
      { pageBackground: 'red; background: url(http://evil)' },
      { 'watermark.color': 'javascript:alert(1)' },
    ]
    for (const set of badValues) {
      const res = validateTemplateJson(page({
        rules: [{ when: 'true', set }],
      }))
      expect(res.ok, JSON.stringify(set)).toBe(false)
      expect(res.issues.some(issue => issue.path.includes('rules'))).toBe(true)
    }

    const ok = validateTemplateJson(page({
      rules: [{
        when: 'true',
        set: {
          visible: '=amount > 0',
          pageBackground: '=urgent ? "#fff7ed" : "#ffffff"',
          'watermark.color': '=urgent ? "#dc2626" : "#cccccc"',
          'watermark.text': '=title',
          'watermark.visible': '=urgent',
          'watermark.opacity': '=urgent ? 0.35 : 0.2',
        },
      }],
    }))
    expect(ok.ok).toBe(true)
  })

  it('拒绝页面 dynamic 的非法键、非字符串值、原型链路径与不支持目标', () => {
    for (const dynamic of [
      { color: "'#000'" },
      { 'watermark.enabled': 'true' },
      { visible: true },
      { 'watermark.__proto__.x': '1' },
      { constructor: '1' },
    ] as Array<Record<string, unknown>>) {
      const res = validateTemplateJson(page({ dynamic }))
      expect(res.ok, JSON.stringify(dynamic)).toBe(false)
    }
    expect(validateTemplateJson(page({ dynamic: { visible: 'true' } })).ok).toBe(true)
  })

  it('页面规则条件沿用结构校验：拒绝原型链字段与非法 in 值', () => {
    const proto = validateTemplateJson(page({
      rules: [{ when: { field: '__proto__.x', op: 'eq', value: 1 }, set: { visible: false } }],
    }))
    expect(proto.ok).toBe(false)

    const badIn = validateTemplateJson(page({
      rules: [{ when: { field: 'status', op: 'in', value: 'A,B' }, set: { visible: false } }],
    }))
    expect(badIn.ok).toBe(false)
  })
})
