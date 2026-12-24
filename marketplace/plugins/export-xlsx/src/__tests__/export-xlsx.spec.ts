import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import {
  getExportPluginByFormat,
  getExportPluginById,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import {
  buildXlsxArchive,
  colIndexToLetter,
  exportToXlsx,
  exportXlsxPlugin,
  parseExcelCellValue,
  sanitizeSheetName,
} from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

async function unzipXlsx(blob: Blob): Promise<Record<string, string>> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  const raw = unzipSync(buf)
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) out[k] = strFromU8(v)
  return out
}

function makeOrderTemplate(): PrintTemplateData {
  return {
    name: '采购订单',
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: {
      height: 12,
      elements: [
        { id: 'h-title', type: 'text', options: { left: 0, top: 0, width: 100, height: 8, formatter: '采购订单 - {orderNo}' } },
        { id: 'h-line', type: 'hline', options: { left: 0, top: 10, width: 190, height: 1 } },
      ],
    },
    footer: {
      height: 8,
      elements: [
        { id: 'f-sign', type: 'text', options: { left: 0, top: 0, width: 80, height: 6, formatter: '制单人：{creator}' } },
      ],
    },
    elements: [
      { id: 'bc-1', type: 'barcode', options: { left: 0, top: 2, width: 60, height: 12, formatter: '{barcode}' } },
      { id: 'rect-bg', type: 'rect', options: { left: 0, top: 0, width: 190, height: 15 } },
      {
        id: 'tbl-1',
        type: 'table',
        options: {
          left: 0,
          top: 20,
          width: 180,
          height: 40,
          tableColWidths: [30, 60, 30, 30, 30],
          tableRows: [
            {
              id: 'r-h1',
              type: 'header',
              height: 8,
              cells: [
                { id: 'c1', formatter: '编号', rowspan: 2 },
                { id: 'c2', formatter: '商品信息', colspan: 2 },
                { id: 'c3', merged: true },
                { id: 'c4', formatter: '金额信息', colspan: 2 },
                { id: 'c5', merged: true },
              ],
            },
            {
              id: 'r-h2',
              type: 'header',
              height: 8,
              cells: [
                { id: 'c6', merged: true },
                { id: 'c7', formatter: '品名' },
                { id: 'c8', formatter: '条码' },
                { id: 'c9', formatter: '数量' },
                { id: 'c10', formatter: '金额' },
              ],
            },
            {
              id: 'r-data',
              type: 'data',
              height: 8,
              dataSource: 'items',
              cells: [
                { id: 'd1', formatter: '{code}' },
                { id: 'd2', formatter: '{name}' },
                { id: 'd3', formatter: '{ean}' },
                { id: 'd4', formatter: '{qty}' },
                { id: 'd5', formatter: '{amount}' },
              ],
            },
            {
              id: 'r-sub',
              type: 'subtotal',
              height: 8,
              cells: [
                { id: 's1', formatter: '本页小计' },
                { id: 's2', formatter: '' },
                { id: 's3', formatter: '' },
                { id: 's4', formatter: '' },
                { id: 's5', formatter: '{SUM(amount)}' },
              ],
            },
            {
              id: 'r-sum',
              type: 'summary',
              height: 8,
              cells: [
                { id: 'm1', formatter: '合计' },
                { id: 'm2', formatter: '' },
                { id: 'm3', formatter: '' },
                { id: 'm4', formatter: '{SUM(qty)}' },
                { id: 'm5', formatter: '{SUM(amount)}' },
              ],
            },
          ],
        },
      },
    ],
  }
}

describe('plugin-export-xlsx（纯数据同源导出）', () => {
  it('import 后自动注册到 core 全局导出注册表', () => {
    expect(getExportPluginById('export-xlsx')).toBe(exportXlsxPlugin)
    expect(getExportPluginByFormat('xlsx')).toBe(exportXlsxPlugin)
    expect(exportXlsxPlugin.formats).toEqual(['xlsx'])
  })

  it('基础工具函数：列名转换、数值安全识别（保护前导零与长条码）与 Sheet 名净化', () => {
    expect(colIndexToLetter(0)).toBe('A')
    expect(colIndexToLetter(25)).toBe('Z')
    expect(colIndexToLetter(26)).toBe('AA')

    expect(parseExcelCellValue('123.45')).toBe(123.45)
    expect(parseExcelCellValue('1,234.50')).toBe(1234.5)
    expect(parseExcelCellValue('-88')).toBe(-88)
    // 前导零与 13 位 EAN 条码必须保留为文本，避免科学计数法失真
    expect(parseExcelCellValue('00123')).toBe('00123')
    expect(parseExcelCellValue('6901234567890')).toBe('6901234567890')

    const used = new Set<string>()
    expect(sanitizeSheetName('采购/单:2026*', used)).toEqual({ name: '采购_单_2026_', changed: true })
    expect(sanitizeSheetName('采购_单_2026_', used)).toEqual({ name: '采购_单_2026__2', changed: true })
  })

  it('完整单据导出：复用 bindData、跳过分页小计、保留数值类型与条码文本、表头多级合并无冲突', async () => {
    const res = await exportToXlsx(
      {
        pages: [],
        template: makeOrderTemplate(),
        printData: {
          orderNo: 'PO-2026-001',
          barcode: '6901234567890',
          creator: '张三',
          items: [
            { code: '001', name: '主板', ean: '6901111111111', qty: 2, amount: 1000 },
            { code: '002', name: '内存条', ean: '6902222222222', qty: 4, amount: 800 },
          ],
        },
      },
      { filename: '采购订单数据' },
    )

    expect(res.filename).toBe('采购订单数据.xlsx')
    expect(res.sheetCount).toBe(1)
    expect(res.warnings).toEqual([])

    const files = await unzipXlsx(res.blob)
    expect(files['[Content_Types].xml']).toBeDefined()
    expect(files['xl/workbook.xml']).toBeDefined()
    expect(files['xl/styles.xml']).toBeDefined()
    expect(files['xl/worksheets/sheet1.xml']).toBeDefined()

    const sheet1 = files['xl/worksheets/sheet1.xml']!
    // 单据头、条码编码值、明细数据、汇总行、制单人全部完整
    expect(sheet1).toContain('采购订单 - PO-2026-001')
    expect(sheet1).toContain('6901234567890')
    expect(sheet1).toContain('主板')
    expect(sheet1).toContain('内存条')
    expect(sheet1).toContain('制单人：张三')
    // 跳过分页专用 subtotal
    expect(sheet1).not.toContain('本页小计')
    // 前导零编号与 13 位条码保持 inlineStr，数量与金额写入真实 number (t="n")
    expect(sheet1).toContain('t="inlineStr"><is><t xml:space="preserve">001</t>')
    expect(sheet1).toContain('t="inlineStr"><is><t xml:space="preserve">6901111111111</t>')
    expect(sheet1).toContain('t="n"><v>1000</v>')
    expect(sheet1).toContain('t="n"><v>1800</v>')
    // 表头多级合并正确写入
    expect(sheet1).toContain('<mergeCells count="3">')
  })

  it('sheet-per-table 模式拆分为单据信息与独立数据表 Sheet', async () => {
    const res = await exportToXlsx(
      {
        pages: [],
        template: makeOrderTemplate(),
        printData: {
          orderNo: 'PO-002',
          barcode: '6909999999999',
          creator: '李四',
          items: [{ code: '001', name: '硬盘', ean: '6903333333333', qty: 1, amount: 500 }],
        },
      },
      { sheetMode: 'sheet-per-table' },
    )

    expect(res.sheetCount).toBe(2)
    const files = await unzipXlsx(res.blob)
    expect(files['xl/workbook.xml']).toContain('name="单据信息"')
    expect(files['xl/workbook.xml']).toContain('name="数据表1"')
    expect(files['xl/worksheets/sheet1.xml']).toContain('PO-002')
    expect(files['xl/worksheets/sheet2.xml']).toContain('硬盘')
    expect(files['xl/worksheets/sheet2.xml']).toContain('t="n"><v>500</v>')
  })

  it('重叠合并防线与空模板告警', async () => {
    // 故意构造重叠合并，验证不会产出交叠 <mergeCell>
    const { bytes } = buildXlsxArchive([
      {
        name: 'OverlapGuard',
        rows: [
          { cells: [{ value: 'A', style: 1, colspan: 2, rowspan: 2 }, { value: 'B', style: 1 }] },
          { cells: [{ value: 'C', style: 1, colspan: 2 }, null] },
        ],
      },
    ])
    const sheetXml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']!)
    expect(sheetXml).toContain('<mergeCells count="1">')
    expect(sheetXml).toContain('ref="A1:B2"')

    const emptyRes = await exportToXlsx({
      pages: [],
      template: {
        name: '空模板',
        paperSize: 'A4',
        orientation: 'portrait',
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        header: { height: 0, elements: [] },
        footer: { height: 0, elements: [] },
        elements: [{ id: 'l1', type: 'hline', options: { left: 0, top: 0, width: 100, height: 1 } }],
      },
      printData: {},
    })
    expect(emptyRes.warnings.some(w => w.code === 'EMPTY_EXPORT')).toBe(true)
    expect(emptyRes.sheetCount).toBe(1)
  })

  it('真实模板 demos/templates/template-purchase-receipt.json 端到端纯数据导出验证', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    const res = await exportToXlsx(
      {
        pages: [],
        template,
        printData: {
          order: { no: 'PO-2026-888' },
          supplier: { name: '测试供应商', address: '北京海淀' },
          receiver: { name: '王五', phone: '13800138000' },
          goods: [
            { name: '主板', spec: 'ATX', qty: 2, price: 500 },
            { name: '固态硬盘', spec: '1TB', qty: 3, price: 400 },
          ],
        },
      },
      { filename: '采购收货单' },
    )

    expect(res.filename).toBe('采购收货单.xlsx')
    expect(res.rowCount).toBeGreaterThanOrEqual(4)
    const files = await unzipXlsx(res.blob)
    const sheet1 = files['xl/worksheets/sheet1.xml']!
    expect(sheet1).toContain('采购收货单')
    expect(sheet1).toContain('测试供应商')
    expect(sheet1).toContain('PO-2026-888')
    expect(sheet1).toContain('主板')
    expect(sheet1).toContain('固态硬盘')
    expect(sheet1).toContain('t="n"><v>500</v>')
    expect(sheet1).toContain('t="n"><v>400</v>')
    // 跳过分页纯页码占位符
    expect(sheet1).not.toContain('{pageIndex}/{totalPages}')
    // 顺序校验：标题 < 供应商表 < 商品明细表 < 底部「客户签字：」
    const idxTitle = sheet1.indexOf('采购收货单')
    const idxSupplier = sheet1.indexOf('测试供应商')
    const idxGoods = sheet1.indexOf('商品名称')
    const idxSign = sheet1.indexOf('客户签字：')
    expect(idxTitle).toBeGreaterThan(-1)
    expect(idxSupplier).toBeGreaterThan(idxTitle)
    expect(idxGoods).toBeGreaterThan(idxSupplier)
    expect(idxSign).toBeGreaterThan(idxGoods)
  })

  it('递归提取 div → div → cell → checkboxLabel 容器内绑定数据（采样登记表结构）', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-sampling-form-nested.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    const res = await exportToXlsx({
      pages: [],
      template,
      printData: {
        animalTypesRow1: [{ name: '种', checked: true }, { name: '蛋', checked: false }],
        animalTypesRow2: [{ name: '猪', checked: true }, { name: '育肥猪', checked: false }],
        animalTypesRow3: [{ name: '鸡', checked: false }],
        animalTypesRow4: [{ name: '羊', checked: true }],
        sampleTypes: [{ name: '血清', checked: true }, { name: '拭子', checked: false }],
      },
    })
    const files = await unzipXlsx(res.blob)
    const sheet1 = files['xl/worksheets/sheet1.xml']!
    expect(sheet1).toContain('☑ 种')
    expect(sheet1).toContain('☐ 蛋')
    expect(sheet1).toContain('☑ 猪')
    expect(sheet1).toContain('☐ 育肥猪')
    expect(sheet1).toContain('☑ 羊')
    expect(sheet1).toContain('☑ 血清')
    expect(sheet1).toContain('表号：ZYMK-D1046')
  })
})

function makeNestedTableTemplate(): PrintTemplateData {
  return {
    name: '分组检验报告',
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: {
      height: 12,
      elements: [
        { id: 'h-title', type: 'text', options: { left: 0, top: 0, width: 190, height: 8, formatter: '检验报告 - {reportNo}' } },
      ],
    },
    footer: {
      height: 8,
      elements: [
        { id: 'f-sign', type: 'text', options: { left: 0, top: 0, width: 190, height: 6, formatter: '审核人：{reviewer}' } },
      ],
    },
    elements: [
      {
        id: 'tbl-top',
        type: 'table',
        options: {
          left: 0,
          top: 20,
          width: 180,
          height: 20,
          tableColWidths: [60, 60],
          tableRows: [
            {
              id: 'top-h',
              type: 'header',
              height: 8,
              cells: [
                { id: 'top-h1', formatter: '送检单位' },
                { id: 'top-h2', formatter: '报告编号' },
              ],
            },
            {
              id: 'top-d',
              type: 'data',
              height: 8,
              dataSource: 'batches',
              cells: [
                { id: 'top-d1', formatter: '{lab}' },
                { id: 'top-d2', formatter: '{batchNo}' },
              ],
            },
          ],
        },
      },
      {
        id: 'div-groups',
        type: 'div',
        options: {
          left: 0,
          top: 60,
          width: 180,
          height: 100,
          paginationMode: 'dynamic',
          direction: 'column',
          dataSource: 'groups',
          children: [
            { id: 'txt-group', type: 'text', options: { left: 0, top: 0, width: 180, height: 6, formatter: '分组：{groupName}' } },
            {
              id: 'tbl-nested',
              type: 'table',
              options: {
                left: 0,
                top: 8,
                width: 180,
                height: 40,
                tableColWidths: [60, 60, 60],
                dataSource: 'drugs',
                tableRows: [
                  {
                    id: 'n-h1',
                    type: 'header',
                    height: 8,
                    cells: [
                      { id: 'n-hc1', formatter: '项目', colspan: 2 },
                      { id: 'n-hc2', merged: true },
                      { id: 'n-hc3', formatter: '金额' },
                    ],
                  },
                  {
                    id: 'n-h2',
                    type: 'header',
                    height: 8,
                    cells: [
                      { id: 'n-hc4', formatter: '药品' },
                      { id: 'n-hc5', formatter: '数量' },
                      { id: 'n-hc6', merged: true },
                    ],
                  },
                  {
                    id: 'n-d',
                    type: 'data',
                    height: 8,
                    dataSource: 'drugs',
                    cells: [
                      { id: 'n-d1', formatter: '{name}' },
                      { id: 'n-d2', formatter: '{qty}' },
                      { id: 'n-d3', formatter: '{amount}' },
                    ],
                  },
                  {
                    id: 'n-sub',
                    type: 'subtotal',
                    height: 8,
                    cells: [
                      { id: 'n-s1', formatter: '本页小计' },
                      { id: 'n-s2', formatter: '{SUM(qty)}' },
                      { id: 'n-s3', formatter: '{SUM(amount)}' },
                    ],
                  },
                  {
                    id: 'n-sum',
                    type: 'summary',
                    height: 8,
                    cells: [
                      { id: 'n-m1', formatter: '合计' },
                      { id: 'n-m2', formatter: '{SUM(qty)}' },
                      { id: 'n-m3', formatter: '{SUM(amount)}' },
                    ],
                  },
                  {
                    id: 'n-foot',
                    type: 'footer',
                    height: 8,
                    cells: [
                      { id: 'n-f1', formatter: '组尾注' },
                      { id: 'n-f2', formatter: '{groupName}' },
                      { id: 'n-f3', formatter: '' },
                    ],
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  }
}

const NESTED_PRINT_DATA = {
  reportNo: 'RPT-2026-01',
  reviewer: '王审核',
  batches: [{ lab: '中心实验室', batchNo: 'B-001' }],
  groups: [
    {
      groupName: '组一',
      drugs: [
        { name: '阿莫西林', qty: 2, amount: 120 },
        { name: '头孢克肟', qty: 3, amount: 230 },
      ],
    },
    {
      groupName: '组二',
      drugs: [
        { name: '布洛芬', qty: 1, amount: 45 },
        { name: '对乙酰氨基酚', qty: 4, amount: 360 },
      ],
    },
  ],
}

describe('plugin-export-xlsx（布局容器循环内嵌套表格递归提取）', () => {
  it('单表模式：顶层表格与多组嵌套表格的表头/数据/汇总/表脚完整且不重复、顺序稳定', async () => {
    const res = await exportToXlsx(
      { pages: [], template: makeNestedTableTemplate(), printData: NESTED_PRINT_DATA },
      { filename: '嵌套表格导出' },
    )
    expect(res.warnings).toEqual([])
    const files = await unzipXlsx(res.blob)
    const sheet1 = files['xl/worksheets/sheet1.xml']!

    // 页眉、顶层表格、页脚不回归
    expect(sheet1).toContain('检验报告 - RPT-2026-01')
    expect(sheet1).toContain('中心实验室')
    expect(sheet1).toContain('审核人：王审核')
    // 嵌套表头合并保留（两组实例各保留一处 colspan=2 合并）
    expect(sheet1).toContain('<mergeCells count="2">')
    expect(sheet1).toContain('<mergeCell ref="A8:B8"/>')
    expect(sheet1).toContain('<mergeCell ref="A17:B17"/>')
    expect(sheet1).toContain('项目')
    expect(sheet1).toContain('金额')
    expect(sheet1).toContain('药品')
    expect(sheet1).toContain('数量')
    // 两组循环实例的完整数据、汇总、表脚
    for (const text of ['分组：组一', '分组：组二', '阿莫西林', '头孢克肟', '布洛芬', '对乙酰氨基酚', '合计', '组尾注', '组一', '组二']) {
      expect(sheet1).toContain(text)
    }
    for (const num of [120, 230, 45, 360, 350, 405]) {
      expect(sheet1).toContain(`t="n"><v>${num}</v>`)
    }
    // 跳过分页专用 subtotal
    expect(sheet1).not.toContain('本页小计')
    // 顺序稳定：组一明细在组二明细之前，且每组内部保持明细顺序
    const idx = (s: string) => sheet1.indexOf(s)
    expect(idx('阿莫西林')).toBeGreaterThan(-1)
    expect(idx('阿莫西林')).toBeLessThan(idx('头孢克肟'))
    expect(idx('头孢克肟')).toBeLessThan(idx('布洛芬'))
    expect(idx('布洛芬')).toBeLessThan(idx('对乙酰氨基酚'))
    // 每组数据仅出现一次
    expect(sheet1.match(/阿莫西林/g)?.length).toBe(1)
    expect(sheet1.match(/对乙酰氨基酚/g)?.length).toBe(1)
    expect(sheet1.match(/组尾注/g)?.length).toBe(2)
  })

  it('sheet-per-table 模式：顶层表格与每个嵌套表格实例各自成 Sheet', async () => {
    const res = await exportToXlsx(
      { pages: [], template: makeNestedTableTemplate(), printData: NESTED_PRINT_DATA },
      { sheetMode: 'sheet-per-table' },
    )
    expect(res.sheetCount).toBe(4)
    const files = await unzipXlsx(res.blob)
    expect(files['xl/workbook.xml']).toContain('name="单据信息"')
    const sheet2 = files['xl/worksheets/sheet2.xml']!
    const sheet3 = files['xl/worksheets/sheet3.xml']!
    const sheet4 = files['xl/worksheets/sheet4.xml']!

    expect(sheet2).toContain('中心实验室')
    expect(sheet3).toContain('阿莫西林')
    expect(sheet3).toContain('头孢克肟')
    expect(sheet3).not.toContain('布洛芬')
    expect(sheet3).toContain('t="n"><v>350</v>')
    expect(sheet4).toContain('布洛芬')
    expect(sheet4).toContain('对乙酰氨基酚')
    expect(sheet4).not.toContain('阿莫西林')
    expect(sheet4).toContain('t="n"><v>405</v>')
    for (const sheet of [sheet3, sheet4]) {
      expect(sheet).toContain('项目')
      expect(sheet).toContain('数量')
      expect(sheet).toContain('合计')
      expect(sheet).toContain('组尾注')
      expect(sheet).not.toContain('本页小计')
    }
  })

  it('兼容静态 div.children 与 cell._cellChildren 内的嵌套表格', async () => {
    const staticTemplate: PrintTemplateData = {
      name: '静态容器嵌套表格',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        {
          id: 'div-static',
          type: 'div',
          options: {
            left: 0,
            top: 10,
            width: 180,
            height: 50,
            children: [
              {
                id: 'cell-static',
                type: 'cell',
                options: {
                  left: 0,
                  top: 0,
                  width: 180,
                  height: 40,
                  children: [
                    {
                      id: 'tbl-static',
                      type: 'table',
                      options: {
                        left: 0,
                        top: 0,
                        width: 180,
                        height: 30,
                        tableColWidths: [90, 90],
                        tableRows: [
                          {
                            id: 'st-h',
                            type: 'header',
                            height: 8,
                            cells: [{ id: 'st-h1', formatter: '静态列一' }, { id: 'st-h2', formatter: '静态列二' }],
                          },
                          {
                            id: 'st-d',
                            type: 'data',
                            height: 8,
                            dataSource: 'items',
                            cells: [{ id: 'st-d1', formatter: '{name}' }, { id: 'st-d2', formatter: '{qty}' }],
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    }
    const res = await exportToXlsx(
      { pages: [], template: staticTemplate, printData: { items: [{ name: '静态物料', qty: 7 }] } },
      { sheetMode: 'sheet-per-table' },
    )
    expect(res.sheetCount).toBe(1)
    const sheet1 = (await unzipXlsx(res.blob))['xl/worksheets/sheet1.xml']!
    expect(sheet1).toContain('静态列一')
    expect(sheet1).toContain('静态物料')
    expect(sheet1).toContain('t="n"><v>7</v>')
  })
})
