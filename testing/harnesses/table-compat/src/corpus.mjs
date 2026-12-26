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

/** A7 用完整模板文件（多页示例保留 pages 包装，不做第一页截断）。 */
export function loadFullTemplate(name) {
  return JSON.parse(readFileSync(resolve(ROOT, 'demos/templates', name), 'utf8'))
}

/** A7 容器示例的统一示例数据，与模板里的占位字段一一对应。 */
export const CONTAINER_EXAMPLE_DATA = {
  title: '容器分页示例',
  subtitle: '容器嵌套演示',
  date: 'XXXX-XX-XX',
  signer: '某先生',
  company: '示例公司',
  items: ['甲', '乙', '丙', '丁', '戊', '己'].map((name, i) => ({ name, price: (i + 1) * 10 })),
  rows: Array.from({ length: 60 }, (_, i) => ({ seq: i + 1, name: `行${i + 1}`, count: i + 1, note: i % 2 ? '偶数行' : '奇数行' })),
  total: 60,
}

export function buildCases() {
  const list = fixtures.loopList
  const rows = fixtures.tableRows

  const cellTemplate = base([
    {
      id: 'cell',
      type: 'div',
      printElementType: { type: 'div' },
      options: {
        left: 10, top: 10, width: 60, height: 30,
        dataSource: 'list', direction: 'row', columns: 2,
        gapX: 2, gapY: 2, padding: 2, wrap: true, paginationMode: 'fixed',
        children: [{
          id: 'cell-box', type: 'cell', printElementType: { type: 'cell' },
          options: { left: 0, top: 0, width: 20, height: 10, childLayout: 'absolute', children: [text('cell-item', 'ITEM-{name}')] },
        }],
      },
    },
  ])

  const pagingTemplate = base([
    table('paging-table', [
      { type: 'header', height: 12, cells: [{ text: '姓名', span: 1 }] },
      { type: 'data', height: 12, cells: [{ formatter: '{item.name}', span: 1 }] },
    ], { dataSource: 'rows' }),
  ])

  const cellChildTemplate = base([
    table('child-table', [
      { type: 'header', cells: [{ text: '列', span: 1 }] },
      { type: 'data', cells: [{ formatter: '{item.name}', span: 1, children: [text('cell-child', 'CHILD-IN-CELL')] }] },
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
      { id: 'cell-capacity', group: 'A2', template: cellTemplate, printData: { list }, cellId: 'cell' },
      { id: 'grid-row-child', group: 'A3', template: gridTemplate, printData: { rows } },
      { id: 'table-paging', group: 'A4', template: pagingTemplate, printData: { rows }, tableId: 'paging-table' },
      { id: 'cell-child', group: 'A5', template: cellChildTemplate, printData: { rows }, marker: 'CHILD-IN-CELL' },
      { id: 'path-ops', group: 'A6', template: pathTemplate },
      { id: 'container-one-page-multi', group: 'A7', kind: 'single', template: loadRealTemplate('template-loop-page-multi.json'), printData: CONTAINER_EXAMPLE_DATA },
      { id: 'container-pagination', group: 'A7', kind: 'single', template: loadRealTemplate('template-container-pagination.json'), printData: CONTAINER_EXAMPLE_DATA, tableId: 'ex-rows-table' },
      { id: 'container-multipage', group: 'A7', kind: 'multipage', template: loadFullTemplate('template-container-multipage.json'), printData: CONTAINER_EXAMPLE_DATA },
    ],
  }
}
