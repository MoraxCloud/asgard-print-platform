import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from '../validate.js'
import type { OptionIssue } from '../units.js'

const el = (id: string, type: string, options: Record<string, unknown>) => ({
  id, type, printElementType: { type }, options: { left: 0, top: 0, width: 10, height: 10, ...options },
})
const page = (elements: unknown[], extra: Record<string, unknown> = {}) => ({
  paperSize: 'A4', orientation: 'portrait', unit: 'mm',
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
  ...extra,
})
const cell = (id = 'c1', extra: Record<string, unknown> = {}) => ({ id, formatter: '{name}', ...extra })
const table = (
  id: string,
  extra: Record<string, unknown> = {},
  rows: Record<string, unknown>[] = [{ id: 'r1', type: 'header', height: 10, cells: [cell()] }],
) => el(id, 'table', {
  tableColWidths: [40],
  tableRows: rows,
  ...extra,
})
const div = (id: string, children: unknown[], extra: Record<string, unknown> = {}, width = 100) =>
  el(id, 'div', { direction: 'column', width, height: 60, children, ...extra })

const warnings = (input: unknown): OptionIssue[] =>
  validateTemplateJson(input).issues.filter(i => i.level === 'warning')
const warningCodes = (input: unknown): string[] =>
  warnings(input).map(i => i.code).filter((code): code is string => Boolean(code))
const hasCode = (input: unknown, code: string): boolean =>
  warnings(input).some(i => i.code === code && i.message.startsWith(`[${code}]`))

describe('契约嵌套表格分页 warning', () => {
  it('固定容器显式配置跨页项触发 pagination-ignored', () => {
    const withRepeat = page([div('d1', [table('tb', {}, [
      { id: 'r1', type: 'header', height: 10, repeatOnPage: true, cells: [cell()] },
    ])])])
    expect(hasCode(withRepeat, 'nested-table.pagination-ignored')).toBe(true)

    const withRowsPerPage = page([div('d1', [table('tb', { tableGridRowsPerPage: 3 })])])
    expect(hasCode(withRowsPerPage, 'nested-table.pagination-ignored')).toBe(true)
  })

  it('顶层动态容器内普通表格关闭分页且显式配置跨页项触发 pagination-ignored', () => {
    const t = page([div('d1', [table('tb', {
      tablePagination: { enabled: false },
      tableRows: [{ id: 'r1', type: 'footer', height: 10, repeatOnPage: true, cells: [cell()] }],
    })], { paginationMode: 'dynamic' })])
    expect(hasCode(t, 'nested-table.pagination-ignored')).toBe(true)
    expect(hasCode(t, 'nested-table.indirect-split')).toBe(false)
  })

  it('非页面顶层动态容器显式配置跨页项触发 pagination-ignored', () => {
    const t = page([div('d1', [div('d2', [table('tb', {
      tableGridRowsPerPage: 4,
    })], { paginationMode: 'dynamic' })], { paginationMode: 'dynamic' })])
    expect(hasCode(t, 'nested-table.pagination-ignored')).toBe(true)
  })

  it('网格块不触发 pagination-ignored（tablePagination.enabled 对网格不生效）', () => {
    const gridRows = [{ id: 'g1', type: 'grid', height: 10, repeatOnPage: true, cells: [cell()] }]
    const t = page([div('d1', [table('tb', {
      tableGridMode: 'dynamic',
      tableGridRowsPerPage: 2,
      tablePagination: { enabled: false },
      tableRows: gridRows,
    })], { paginationMode: 'dynamic' })])
    expect(hasCode(t, 'nested-table.pagination-ignored')).toBe(false)
    expect(warningCodes(t)).toEqual([])
  })

  it('顶层动态容器内普通表格未关闭分页时无原子 warning', () => {
    const t = page([div('d1', [table('tb', {}, [
      { id: 'r1', type: 'header', height: 10, repeatOnPage: true, cells: [cell()] },
    ])], { paginationMode: 'dynamic' })])
    expect(warningCodes(t).filter(c => c.startsWith('nested-table.'))).toEqual([])
  })

  it('非页面顶层动态 div（含 div → div → table、固定顶层 div）触发 indirect-split', () => {
    const fixedTop = page([div('d1', [table('tb')])])
    const nestedDynamicOuter = page([div('d1', [div('d2', [table('tb')], { paginationMode: 'dynamic' })], {
      paginationMode: 'dynamic',
    })])
    const nestedDynamicInner = page([div('d1', [div('d2', [table('tb')])], {
      paginationMode: 'dynamic',
    })])
    for (const t of [fixedTop, nestedDynamicOuter, nestedDynamicInner]) {
      expect(hasCode(t, 'nested-table.indirect-split'), JSON.stringify(t).slice(0, 80)).toBe(true)
    }
  })
})

describe('契约嵌套表格宽度溢出 warning', () => {
  const borders = {
    left: { width: 1, style: 'solid', color: '#000' },
    right: { width: 1, style: 'solid', color: '#000' },
  }

  it('固定容器内容宽不足时提示将被容器裁剪', () => {
    const t = page([div('d1', [table('tb', { tableColWidths: [30, 30] })], {
      padding: 2, borders,
    }, 50)])
    expect(hasCode(t, 'nested-table.width-overflow')).toBe(true)
    const hit = warnings(t).find(i => i.code === 'nested-table.width-overflow')!
    expect(hit.message).toContain('将被容器裁剪')
  })

  it('动态容器内容宽不足时提示溢出边框显示、可能被纸面裁剪', () => {
    const t = page([div('d1', [table('tb', { tableColWidths: [30, 30] })], {
      paginationMode: 'dynamic', padding: 2, borders,
    }, 50)])
    expect(hasCode(t, 'nested-table.width-overflow')).toBe(true)
    const hit = warnings(t).find(i => i.code === 'nested-table.width-overflow')!
    expect(hit.message).toContain('溢出边框显示')
    expect(hit.message).toContain('可能被纸面裁剪')
  })

  it('缺列宽时回退表格 options.width 判溢出；宽度足够时不触发', () => {
    const overflow = page([div('d1', [table('tb', { tableColWidths: [], width: 60 })], {
      padding: 2, borders,
    }, 50)])
    expect(hasCode(overflow, 'nested-table.width-overflow')).toBe(true)

    const ok = page([div('d1', [table('tb', { tableColWidths: [20, 20] })], {
      padding: 2, borders,
    }, 50)])
    expect(hasCode(ok, 'nested-table.width-overflow')).toBe(false)
  })
})

describe('契约同一视觉行多个可切片嵌套表格 warning', () => {
  it('顶层动态容器同一视觉行含两个可切片表格触发 multi-split-row', () => {
    const t = page([div('d1', [
      table('tb1', { width: 50, tableColWidths: [50] }),
      table('tb2', { width: 50, tableColWidths: [50] }),
    ], { direction: 'row', columns: 0, paginationMode: 'dynamic' }, 120)])
    expect(hasCode(t, 'nested-table.multi-split-row')).toBe(true)
  })

  it('纵向排列每行仅一个表格、或同行含原子表格、或固定容器均不触发', () => {
    const column = page([div('d1', [
      table('tb1', { width: 50, tableColWidths: [50] }),
      table('tb2', { width: 50, tableColWidths: [50] }),
    ], { direction: 'column', paginationMode: 'dynamic' }, 120)])
    const oneAtomic = page([div('d1', [
      table('tb1', { width: 50, tableColWidths: [50] }),
      table('tb2', { width: 50, tableColWidths: [50], tablePagination: { enabled: false } }),
    ], { direction: 'row', columns: 0, paginationMode: 'dynamic' }, 120)])
    const fixed = page([div('d1', [
      table('tb1', { width: 50, tableColWidths: [50] }),
      table('tb2', { width: 50, tableColWidths: [50] }),
    ], { direction: 'row', columns: 0 }, 120)])
    for (const t of [column, oneAtomic, fixed]) {
      expect(hasCode(t, 'nested-table.multi-split-row')).toBe(false)
    }
  })
})

describe('契约诊断码与消息前缀一致性', () => {
  it('所有新 warning 均带 code 且与 [code] 前缀一致', () => {
    const t = page([div('d1', [
      table('tb1', {
        width: 50, tableColWidths: [30, 30],
        tablePagination: { enabled: false },
        tableRows: [{ id: 'r1', type: 'header', height: 10, repeatOnPage: true, cells: [cell()] }],
      }),
      table('tb2', { width: 50, tableColWidths: [50] }),
    ], { direction: 'row', columns: 0, paginationMode: 'dynamic', padding: 1 }, 60)])
    const issues = warnings(t)
    expect(issues.length).toBeGreaterThan(0)
    for (const issue of issues) {
      expect(issue.code).toBeTruthy()
      expect(issue.message.startsWith(`[${issue.code}]`)).toBe(true)
    }
    expect(warningCodes(t)).toEqual(expect.arrayContaining([
      'nested-table.pagination-ignored',
      'nested-table.width-overflow',
    ]))
  })

  it('Task 1 拒绝原因与契约 code 字段一致', () => {
    const nestedInTable = page([table('tb', {
      tableRows: [{ id: 'r1', type: 'header', height: 10, cells: [cell('c1', {
        formatter: '', children: [div('d1', [table('inner', { width: 40, tableColWidths: [40] })])],
      })] }],
    })])
    const errs = validateTemplateJson(nestedInTable).issues.filter(i => i.level === 'error')
    const hit = errs.find(i => i.code === 'nested-table.in-table-ancestor')
    expect(hit).toBeTruthy()
    expect(hit!.message.startsWith('[nested-table.in-table-ancestor]')).toBe(true)
  })
})
