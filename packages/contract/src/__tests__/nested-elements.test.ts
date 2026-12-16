import { describe, expect, it } from 'vitest'
import { templateDataSchema } from '../schema/template.js'
import { elementTypeSchema } from '../schema/element.js'
import { validateTemplateJson } from '../validate.js'

const el = (id: string, type: string, options: Record<string, unknown>) => ({
  id, type, printElementType: { type }, options: { left: 0, top: 0, width: 10, height: 10, ...options },
})
const page = (elements: unknown[]) => ({
  paperSize: 'A4', orientation: 'portrait', unit: 'mm',
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
})

describe('嵌套元素 schema', () => {
  it('声明了两种容器类型', () => {
    expect(elementTypeSchema.options).toEqual(expect.arrayContaining(['layoutContainer', 'loopContainer']))
  })
  it('cell 与 htmlDiv 已登记为固定类型', () => {
    expect(elementTypeSchema.options).toEqual(expect.arrayContaining(['cell', 'htmlDiv']))
  })
  it('cell 容器嵌套 cell（深度 2）合法', () => {
    const t = page([el('c1', 'cell', { children: [
      el('c2', 'cell', { children: [el('t1', 'text', { formatter: 'x' })] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
  it('cell 超过深度上限被拒绝', () => {
    const t = page([el('c1', 'cell', { children: [
      el('c2', 'cell', { children: [
        el('c3', 'cell', { children: [el('t1', 'text', { formatter: 'x' })] }),
      ] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(false)
  })
  it('htmlDiv 作为顶层元素合法', () => {
    const t = page([el('h1', 'htmlDiv', { formatter: '<p>x</p>' })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
  it('cell 拥有 children 不触发语义错误', () => {
    const t = page([el('c1', 'cell', { children: [el('t1', 'text', { formatter: 'x' })] })])
    const errs = validateTemplateJson(t).issues
      .filter((i) => i.level === 'error')
      .filter((i) => i.message.includes('children') || i.message.includes('只有布局'))
    expect(errs).toHaveLength(0)
  })
  it('layout > loop > text 合法', () => {
    const t = page([el('l1', 'layoutContainer', { children: [
      el('l2', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
  it('超过固定深度被拒绝', () => {
    const t = page([el('a', 'layoutContainer', { children: [
      el('b', 'layoutContainer', { children: [
        el('c', 'layoutContainer', { children: [el('d', 'text', { formatter: 'x' })] }),
      ] }),
    ] })])
    expect(templateDataSchema.safeParse(t).success).toBe(false)
  })
  it('表格单元格 children 合法', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r1', type: 'data', height: 5, cells: [
      { id: 'c1', formatter: '', children: [el('l1', 'loopContainer', { itemTemplate: [el('t1', 'text', { formatter: 'x' })] })] },
    ] }] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
  })
})

describe('嵌套容器语义校验', () => {
  // 只取 error 级：未知键在 legacy 通道只是 warning，拿 issues 全集会让断言因无关告警而假绿
  const codes = (input: unknown) => validateTemplateJson(input).issues
    .filter((i) => i.level === 'error').map((i) => `${i.path}:${i.message}`)

  it('loop 不能直接套 loop（via children）', () => {
    const t = page([el('l1', 'loopContainer', { itemTemplate: [
      el('l2', 'loopContainer', { itemTemplate: [el('t', 'text', { formatter: 'x' })] }),
    ] })])
    expect(codes(t).some((p) => p.includes('itemTemplate'))).toBe(true)
  })
  it('layout 不能放进单元格', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
      { id: 'c', formatter: '', children: [el('l', 'layoutContainer', { children: [] })] },
    ] }] })])
    expect(codes(t).some((p) => p.includes('不允许元素类型 layoutContainer'))).toBe(true)
  })
  it('网格行单元格禁止 children', () => {
    // 合法网格行（列宽/固定模式齐全）：否则 schema 层先失败，语义断言会假绿
    const t = page([el('tb', 'table', {
      tableColWidths: [20], tableGridMode: 'fixed',
      tableRows: [{ id: 'r', type: 'grid', height: 5, cells: [
        { id: 'c', formatter: '', children: [el('t', 'text', { formatter: 'x' })] },
      ] }],
    })])
    expect(codes(t).some((p) => p.includes('网格行单元格不能包含子元素'))).toBe(true)
  })
  it('单元格同时有内容与 children 被拒绝', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
      { id: 'c', formatter: '订单号', children: [el('t', 'text', { formatter: 'x' })] },
    ] }] })])
    expect(codes(t).some((p) => p.includes('已有内容或非文本类型的单元格不能包含子元素'))).toBe(true)
  })
  it('嵌套元素禁止固定尺寸/分组/每页重复', () => {
    const t = page([el('l', 'layoutContainer', { children: [
      el('t', 'text', { formatter: 'x', fixed: true, groupId: 'g', repeatOnEveryPage: true }),
    ] })])
    expect(codes(t).some((p) => p.includes('嵌套元素不支持固定尺寸'))).toBe(true)
  })
})
