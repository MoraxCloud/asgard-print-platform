import { describe, expect, it } from 'vitest'
import { gridError, gridHints, syncGridRows } from '../designer/utils/table-grid.js'
import { canMergeReason, resizeGridRows, setRowTypeRange, scaleTableMatrix } from '../designer/utils/table-matrix.js'
import type { TableRow } from '../designer/types.js'
import { bindData, bindGridRows, previewGridRows } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import { paginate } from './pagination-engine.js'
import type { RenderRow, TemplateData } from './types.js'

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ a: 'A' + i, b: 'B' + i }))
function table(n = 2, group = 2, widths = [15, 10, 20, 10, 20]) {
  const row = (type: TableRow['type']): TableRow => ({
    id: type, type, height: 10, repeatOnPage: type !== 'grid',
    cells: widths.map((_, i) => ({
      id: type + i, formatter: type !== 'grid' ? (i ? '' : type)
        : i === 0 ? '{label}' : i % 2 ? '{items.a}' : '{b}',
      mergeSameValue: type === 'grid' && i === 0,
    })),
  })
  const rows = [row('header'), row('grid'), row('footer')]
  resizeGridRows(rows, n)
  return {
    top: 0, left: 0, height: rows.length * 10, width: widths.reduce((a, b) => a + b),
    dataSource: 'items', tableRows: rows, tableColWidths: widths, tablePagination: { enabled: false },
    tableGridMode: n ? 'fixed' as const : 'dynamic' as const, tableGridRowsPerPage: 2,
    tableGridPrefixColumns: 1, tableGridCellsPerRecord: group, tableGridAllowSpan: true,
  }
}

function print(o: ReturnType<typeof table>, count: number, room = 100, border = 0) {
  const template: TemplateData = {
    paperSize: 'A4', orientation: 'portrait', safetyMargin: 0,
    margins: { top: 0, right: 0, bottom: 297 - room, left: 0 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 't', type: 'table', options: o }],
  }
  const t = bindData(template, { label: '前缀', items: items(count) })
  const rows: RenderRow[] = t.elements[0]!.options._renderRows
  const pages = paginate(t, new Map([['t', {
    id: 't', measuredHeight: rows.length * 10 + border, measuredRowHeights: rows.map(r => r.height),
  }]]))
  const html = generateHtml(t, pages, { items: items(count) })
  return { pages, html, lengths: html.split('<section class="print-page"').slice(1).map(s => (s.match(/<tr/g) ?? []).length) }
}

describe('网格绑定与分页', () => {
  it('分组按记录展开，行尾残列留空，不篡改模板，不误用其他列表', () => {
    const o = table(1, 2, [10, 10, 10, 10, 10, 10])
    const before = JSON.stringify(o)
    const body = bindGridRows(o, { label: '左', items: items(3) })
    expect(body.rows.map(r => r.cells.map(c => c.content))).toEqual([
      ['左', 'A0', 'B0', 'A1', 'B1', ''], ['左', 'A2', 'B2', '', '', ''],
    ])
    expect(gridHints(o)).toContain('grid.tail-slots')
    expect(bindGridRows(o, { another: items(2) }).rows).toEqual([])
    expect(JSON.stringify(o)).toBe(before)
  })

  it('固定和动态每页相同的记录，末页只给固定模式补行', () => {
    const fixed = print(table(), 9)
    const dynamic = print(table(0), 9)
    expect(fixed.lengths).toEqual([4, 4, 4])
    expect(dynamic.lengths).toEqual([4, 4, 3])
    for (const { html } of [fixed, dynamic]) {
      expect(html.match(/A\d/g)).toEqual(items(9).map(r => r.a))
      expect(html.match(/前缀/g)).toHaveLength(3)
      expect(html).toContain('text-overflow:ellipsis')
      expect(html).toContain('rowspan="2"')
    }
    expect(print(table(), 0).lengths).toEqual([4])
    expect(print(table(0), 0).lengths).toEqual([2])
  })

  it('登记表每页三组十四行，四十三条数据的续页不重放上一页的记录', () => {
    const o = table(14, 2, [15, 25, 22, 25, 22, 25, 22])
    const { lengths, html } = print(o, 43, 200)
    expect(lengths).toEqual([16, 16])
    expect(html.match(/B\d+/g)).toEqual(items(43).map(i => i.b))
  })

  it('页高限制小于配置上限时降级，整页连一行也放不下时报错', () => {
    const result = print(table(5), 9, 49)
    expect(result.lengths).toEqual([4, 4, 4])
    expect(result.pages[0]!.warnings?.length).toBeGreaterThan(0)
    expect(() => print(table(), 1, 29)).toThrow()
  })

  it('折叠外边框也占页高，不能在临界高度多放一行', () => {
    expect(print(table(0), 4, 40).lengths).toEqual([4])
    expect(print(table(0), 4, 40, 0.26).lengths).toEqual([3, 3])
  })

  it('非重复表脚随末条换页，前页保留空行且记录不重不漏', () => {
    const o = table(3)
    o.tableRows[4]!.repeatOnPage = false
    const { lengths, html } = print(o, 6, 40)
    expect(lengths).toEqual([4, 4])
    expect(html.match(/A\d/g)).toEqual(items(6).map(i => i.a))
  })

  it.each([[true, true], [true, false], [false, true], [false, false]])('表头 %s、表脚 %s', (head, foot) => {
    const o = table(0)
    o.tableRows[0]!.repeatOnPage = head
    o.tableRows[2]!.repeatOnPage = foot
    const { html } = print(o, 9)
    expect(html.match(/>header</g)).toHaveLength(head ? 3 : 1)
    expect(html.match(/>footer</g)).toHaveLength(foot ? 3 : 1)
  })

  it('部分表头续页重复：续片只重复末尾表头行', () => {
    const o = table(0)
    const header = o.tableRows[0]!
    header.repeatOnPage = false
    header.cells.forEach((cell, i) => { cell.formatter = i === 0 ? 'H1' : '' })
    const h2 = JSON.parse(JSON.stringify(header)) as TableRow
    h2.id = 'header-2'
    h2.repeatOnPage = true
    h2.cells = h2.cells.map((cell, i) => ({ ...cell, id: `h2-c${i}`, formatter: i === 0 ? 'H2' : '' }))
    o.tableRows.splice(1, 0, h2)
    o.tableRows.find(row => row.type === 'footer')!.repeatOnPage = false

    const { pages, html } = print(o, 9, 100)
    expect(pages.length).toBeGreaterThan(1)
    expect(html.match(/H1/g)).toHaveLength(1)
    expect(html.match(/H2/g)).toHaveLength(pages.length)
  })

  it('单格按实际列宽重排，超长整组换行，跨列关闭和非文本不占相邻格', () => {
    const o = table(1, 1, [10, 10, 15, 10])
    const data = { items: [{ a: '一' }, { a: '二' }, { a: '一二三四' }, { a: '长'.repeat(40) }] }
    const body = () => bindGridRows(o, data).rows.map(r => r.cells.slice(1).map(c => c.merged ? 0 : c.colspan))
    expect(body()).toEqual([[1, 1, 1], [2, 0, 1], [3, 0, 0]])
    const cell = o.tableRows[1]!.cells[1]!
    cell.gridMaxSpan = 2
    expect(body().at(-1)).toEqual([2, 0, 1])
    cell.cellType = 'image'
    expect(body()).toEqual([[1, 1, 1], [1, 1, 1]])
    cell.cellType = 'text'
    o.tableGridAllowSpan = false
    expect(body()).toEqual([[1, 1, 1], [1, 1, 1]])
  })

  it('保留含页码表达式的记录上下文，空位没有延迟求值', () => {
    const o = table(0, 1)
    o.tableGridAllowSpan = false
    o.tableRows[1]!.cells[1]!.formatter = '{items.a}-{pageIndex}'
    const { html } = print(o, 9)
    expect(html).toContain('A8-2')
    expect(html.match(/A\d-/g)).toHaveLength(9)
  })
})

describe('网格编辑与结构校验', () => {
  it('编辑后续行和后续组，保留物理 ID，行高同步，缩放时消除舍入差', () => {
    const o = table(3)
    const row = o.tableRows[2]!
    row.height = 12
    row.cells[3]!.formatter = '{items.b}'
    expect(gridError(o)).toBe('grid.row-heterogeneous')
    syncGridRows(o, { r1: 2, r2: 2, c1: 3, c2: 3 })
    expect(gridError(o)).toBeUndefined()
    expect(o.tableRows[1]!.cells[1]!.formatter).toBe('{items.b}')
    expect(o.tableRows[1]!.height).toBe(12)
    expect(new Set(o.tableRows.flatMap(r => r.cells.map(c => c.id))).size).toBe(25)
    expect(previewGridRows(o, { items: items(3) })?.[1]?.[1]?.formatter).toBe('B2')
    expect(gridError({ ...o, ...scaleTableMatrix(o, o.width, 43.7) })).toBeUndefined()
  })

  it('可一次转换默认表格所有明细行，拒绝混排、跨区合并和越界列数', () => {
    const o = table(3)
    const rows = o.tableRows
    rows[1]!.type = 'data'
    rows[2]!.type = 'subtotal'
    rows[3]!.type = 'summary'
    expect(setRowTypeRange(rows, 1, 1, 'grid')).toBeTruthy()
    expect(setRowTypeRange(rows, 1, 3, 'grid')).toBeNull()
    expect(gridError({ ...o, tableGridMode: 'dynamic' })).toBe('grid.template-count')
    expect(gridError({ ...o, tableGridPrefixColumns: 4 })).toBe('grid.columns-invalid')
    const rect = { r1: 1, r2: 1, c1: 0, c2: 1 }
    expect(canMergeReason(rows, rect, 1)).toBeTruthy()
    expect(canMergeReason(rows, rect, 2)).toBeNull()
    rows[1]!.cells[0]!.colspan = 2
    expect(gridError(o)).toBe('grid.prefix-merge-overflow')
  })

  it('previewGridRows 在 hideDuplicate 模式下保留格框并置空后续同值预览，循环区禁止 mergeSameValueMode', () => {
    const o = table(3)
    for (const r of o.tableRows) {
      if (r.type === 'grid') {
        r.cells[0]!.mergeSameValue = true
        r.cells[0]!.mergeSameValueMode = 'hideDuplicate'
      }
    }
    expect(gridError(o)).toBeUndefined()
    const preview = previewGridRows(o, { label: '标签', items: items(3) })!
    expect(preview[0]![0]!.formatter).toBe('标签')
    expect(preview[1]![0]!.formatter).toBe('')
    expect(preview[2]![0]!.formatter).toBe('')
    expect(preview[1]![0]!.merged).toBe(false)
    expect(preview[0]![0]!.rowspan).toBe(1)

    const bad = table(2)
    for (const r of bad.tableRows) {
      if (r.type === 'grid') r.cells[1]!.mergeSameValueMode = 'hideDuplicate'
    }
    expect(gridError(bad)).toBe('grid.merge-invalid')
  })
})
