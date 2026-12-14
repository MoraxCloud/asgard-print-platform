// 固定样例：A1 用仓库真实模板，其余用 harness 自构造模板（数据在 fixtures/tables.json）。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT } from './harness.mjs'

const fixtures = JSON.parse(readFileSync(resolve(ROOT, 'testing/harnesses/table-compat/fixtures/tables.json'), 'utf8'))

// demos/templates 下全部真实模板（多页取第一页）；列表显式维护，避免新增文件悄悄改变基线集合。
const A1_TEMPLATES = [
  'template-comprehensive-showcase.json',
  'template-dot-matrix-triplicate.json',
  'template-health-report.json',
  'template-multipage-mixed-orientation.json',
  'template-pagination-edge.json',
  'template-payment-request.json',
  'template-purchase-receipt.json',
  'template-sampling-form.json',
  'template-table-grid-sampling.json',
  'template-unified-font-pagination.json',
]

function base(elements) {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements,
  }
}

function text(id, formatter, extra = {}) {
  return { id, type: 'text', printElementType: { type: 'text' }, options: { left: 0, top: 0, width: 40, height: 6, formatter, ...extra } }
}

function table(id, rows, extra = {}) {
  return {
    id,
    type: 'table',
    printElementType: { type: 'table' },
    options: { left: 0, top: 0, width: 180, tableColWidths: [180], rowHeight: 8, tableRows: rows, ...extra },
  }
}

export function loadRealTemplate(name) {
  const json = JSON.parse(readFileSync(resolve(ROOT, 'demos/templates', name), 'utf8'))
  // demos 模板可能是多页结构；A1 只验单页渲染，取第一页（仍是真实模板数据）。
  return Array.isArray(json.pages) ? json.pages[0] : json
}

export function buildCases() {
  const list = fixtures.loopList
  const rows = fixtures.tableRows

  const loopTemplate = base([
    {
      id: 'loop',
      type: 'loopContainer',
      printElementType: { type: 'loopContainer' },
      options: {
        left: 10, top: 10, width: 60, height: 30,
        dataSource: 'list', itemWidth: 20, itemHeight: 10,
        itemGapX: 2, itemGapY: 2, padding: 2, wrap: true,
        itemTemplate: [text('loop-item', 'ITEM-{{item.name}}')],
      },
    },
  ])

  const pagingTemplate = base([
    table('paging-table', [
      { type: 'header', height: 12, cells: [{ text: '姓名', span: 1 }] },
      { type: 'data', height: 12, cells: [{ formatter: '{{item.name}}', span: 1 }] },
    ], { dataSource: 'rows' }),
  ])

  const cellChildTemplate = base([
    table('child-table', [
      { type: 'header', cells: [{ text: '列', span: 1 }] },
      { type: 'data', cells: [{ formatter: '{{item.name}}', span: 1, children: [text('cell-child', 'CHILD-IN-CELL')] }] },
    ], { dataSource: 'rows' }),
  ])

  const gridTemplate = base([
    table('grid-table', [
      { type: 'grid', height: 8, cells: [{ span: 1, children: [text('grid-child', 'GRID-CHILD')] }] },
    ], { tableGridMode: 'fixed', tableGridPrefixColumns: 0, tableGridCellsPerRecord: 1 }),
  ])

  const pathTemplate = base([
    table('path-table', [
      { type: 'data', cells: [{ span: 1, children: [text('path-a', 'A')] }] },
      { type: 'data', cells: [{ span: 1, children: [text('path-b', 'B')] }] },
    ]),
  ])

  return {
    fixtures,
    cases: [
      ...A1_TEMPLATES.map(name => ({
        id: name.replace(/^template-|\.json$/g, ''),
        group: 'A1',
        template: loadRealTemplate(name),
        baseline: `${name.replace(/^template-|\.json$/g, '')}.html`,
      })),
      { id: 'loop-capacity', group: 'A2', template: loopTemplate, printData: { list }, loopId: 'loop' },
      { id: 'grid-row-child', group: 'A3', template: gridTemplate, printData: { rows } },
      { id: 'table-paging', group: 'A4', template: pagingTemplate, printData: { rows }, tableId: 'paging-table' },
      { id: 'cell-child', group: 'A5', template: cellChildTemplate, printData: { rows }, marker: 'CHILD-IN-CELL' },
      { id: 'path-ops', group: 'A6', template: pathTemplate },
    ],
  }
}
