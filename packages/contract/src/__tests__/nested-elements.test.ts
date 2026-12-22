import { describe, expect, it } from 'vitest'
import { templateDataSchema } from '../schema/template.js'
import { elementTypeSchema } from '../schema/element.js'
import { validateTemplateJson } from '../validate.js'

const el = (id: string, type: string, options: Record<string, unknown>) => ({
  id, type, printElementType: { type }, options: { left: 0, top: 0, width: 10, height: 10, ...options },
})
const page = (elements: unknown[], extra: Record<string, unknown> = {}) => ({
  paperSize: 'A4', orientation: 'portrait', unit: 'mm',
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
  ...extra,
})

describe('嵌套元素 schema', () => {
  it('内置容器类型包含 div 与 cell，不含旧容器', () => {
    expect(elementTypeSchema.options).toEqual(expect.arrayContaining(['div', 'cell']))
    expect(elementTypeSchema.options).not.toContain('htmlDiv')
    expect(elementTypeSchema.options).not.toContain('layoutContainer')
    expect(elementTypeSchema.options).not.toContain('loopContainer')
    expect(elementTypeSchema.options).not.toContain('recordList')
  })

  it('采样登记两层布局容器路径：tableCell → div → div → cell → checkboxLabel 合法且不再报 warning', () => {
    const t = page([el('tb', 'table', {
      tableColWidths: [80],
      tableRows: [{
        id: 'r1', type: 'header', height: 20, cells: [{
          id: 'c1', formatter: '',
          children: [el('outer-div', 'div', {
            direction: 'column',
            children: [el('group-div', 'div', {
              direction: 'row', dataSource: 'animals',
              children: [el('tag-cell', 'cell', {
                childLayout: 'flow', autoWidth: true,
                children: [el('cb1', 'checkboxLabel', { formatter: '{label}', autoWidth: true })],
              })],
            })],
          })],
        }],
      }],
    })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
    const issues = validateTemplateJson(t).issues
    expect(issues.filter(i => i.level === 'error')).toHaveLength(0)
    expect(issues.some(i => i.message.includes('div.depth-exceeded'))).toBe(false)
  })

  it('cell 拥有叶子 children 合法', () => {
    const t = page([el('c1', 'cell', { childLayout: 'absolute', children: [el('t1', 'text', { formatter: 'x' })] })])
    expect(templateDataSchema.safeParse(t).success).toBe(true)
    const errs = validateTemplateJson(t).issues.filter(i => i.level === 'error')
    expect(errs).toHaveLength(0)
  })
})

describe('嵌套容器语义校验', () => {
  const errs = (input: unknown) => validateTemplateJson(input).issues
    .filter((i) => i.level === 'error').map((i) => `${i.path}:${i.message}`)
  const warns = (input: unknown) => validateTemplateJson(input).issues
    .filter((i) => i.level === 'warning').map((i) => `${i.path}:${i.message}`)

  it('已删除的 layoutContainer / loopContainer / recordList / htmlDiv 报错', () => {
    for (const type of ['layoutContainer', 'loopContainer', 'recordList', 'htmlDiv']) {
      const t = page([el('old', type, {})])
      expect(errs(t).some((m) => m.includes(type))).toBe(true)
    }
  })

  it('itemTemplate 已移除并报错', () => {
    const t = page([el('d1', 'div', { itemTemplate: [el('c', 'cell', {})] })])
    expect(errs(t).some((p) => p.includes('itemTemplate 已移除'))).toBe(true)
  })

  it('div 超过 2 层嵌套报 div.depth-exceeded', () => {
    const t = page([el('d1', 'div', {
      children: [el('d2', 'div', {
        children: [el('d3', 'div', { children: [] })],
      })],
    })])
    expect(errs(t).some((m) => m.includes('div.depth-exceeded'))).toBe(true)
  })

  it('表格单元格内第 3 层 div 为存量结构：只提示 warning，不阻断加载与出纸', () => {
    const t = page([el('tb', 'table', {
      tableColWidths: [80],
      tableRows: [{ id: 'r1', type: 'header', height: 20, cells: [{ id: 'c1', formatter: '', children: [
        el('d1', 'div', { children: [el('d2', 'div', { children: [el('d3', 'div', { children: [] })] })] }),
      ] }] }],
    })])
    expect(errs(t).some((m) => m.includes('div.depth-exceeded'))).toBe(false)
    expect(warns(t).some((m) => m.includes('div.depth-exceeded'))).toBe(true)
  })

  it('div 内直接放叶子元素报 div.invalid-child', () => {
    const t = page([el('d1', 'div', { children: [el('t1', 'text', { formatter: 'x' })] })])
    expect(errs(t).some((m) => m.includes('div.invalid-child'))).toBe(true)
  })

  it('cell 内嵌 cell 或 div 报 cell.container-child', () => {
    const t1 = page([el('c1', 'cell', { children: [el('c2', 'cell', {})] })])
    expect(errs(t1).some((m) => m.includes('cell.container-child'))).toBe(true)
    const t2 = page([el('c1', 'cell', { children: [el('d1', 'div', {})] })])
    expect(errs(t2).some((m) => m.includes('cell.container-child'))).toBe(true)
  })

  it('动态 div 放页眉/页脚报 error；配固定占位或放表格单元格报 warning', () => {
    const inHeader = page([], { header: { height: 20, elements: [el('d1', 'div', { paginationMode: 'dynamic' })] } })
    expect(errs(inHeader).some((m) => m.includes('div.dynamic-in-zone'))).toBe(true)

    const withPlaceholders = page([el('d2', 'div', { paginationMode: 'dynamic', fixedColumns: 3, fixedRows: 2 })])
    expect(warns(withPlaceholders).some((m) => m.includes('div.placeholders-in-dynamic'))).toBe(true)

    const inCell = page([el('tb', 'table', {
      tableColWidths: [40],
      tableRows: [{ id: 'r', type: 'header', height: 10, cells: [{ id: 'c', formatter: '', children: [el('d3', 'div', { paginationMode: 'dynamic' })] }] }],
    })])
    expect(warns(inCell).some((m) => m.includes('div.dynamic-in-table-cell'))).toBe(true)
  })

  it('网格行单元格禁止 children', () => {
    const t = page([el('tb', 'table', {
      tableColWidths: [20], tableGridMode: 'fixed',
      tableRows: [{ id: 'r', type: 'grid', height: 5, cells: [
        { id: 'c', formatter: '', children: [el('t', 'text', { formatter: 'x' })] },
      ] }],
    })])
    expect(errs(t).some((p) => p.includes('网格行单元格不能包含子元素'))).toBe(true)
  })

  it('单元格同时有内容与 children 被拒绝', () => {
    const t = page([el('tb', 'table', { tableRows: [{ id: 'r', type: 'data', height: 5, cells: [
      { id: 'c', formatter: '订单号', children: [el('t', 'text', { formatter: 'x' })] },
    ] }] })])
    expect(errs(t).some((p) => p.includes('已有内容或非文本类型的单元格不能包含子元素'))).toBe(true)
  })

  it('嵌套元素禁止固定尺寸/分组/每页重复', () => {
    const t = page([el('c', 'cell', { children: [
      el('t', 'text', { formatter: 'x', fixed: true, groupId: 'g', repeatOnEveryPage: true }),
    ] })])
    expect(errs(t).some((p) => p.includes('嵌套元素不支持固定尺寸'))).toBe(true)
  })

  it('同一父容器内 ID 重复报 error', () => {
    const t = page([el('d1', 'div', { children: [
      el('dup', 'cell', {}), el('dup', 'cell', {}),
    ] })])
    expect(errs(t).some((m) => m.includes('重复') && m.includes('dup'))).toBe(true)
  })

  it('不同父容器内的同 ID 合法（同父唯一，不要求全局唯一）', () => {
    const t = page([
      el('d1', 'div', { children: [el('same', 'cell', {})] }),
      el('d2', 'div', { children: [el('same', 'cell', {})] }),
    ])
    expect(errs(t).some((m) => m.includes('重复') && m.includes('same'))).toBe(false)
  })
})
