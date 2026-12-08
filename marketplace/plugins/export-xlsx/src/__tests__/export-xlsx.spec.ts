import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import {
  getExportPluginByFormat,
  getExportPluginById,
  type PrintTemplateData,
} from '@worm-print-platform/core'
import {
  exportToXlsx,
  exportXlsxPlugin,
  resolveCellValue,
  sanitizeSheetName,
  type XlsxExportWarning,
} from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

// 1x1 透明 PNG
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function makeTableTemplate(rowsCount = 3, name = '销售明细'): PrintTemplateData {
  return {
    name,
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 12, bottom: 10, left: 12 },
    header: {
      height: 10,
      elements: [
        {
          id: 'hdr-title',
          type: 'text',
          options: { left: 0, top: 0, width: 100, height: 8, formatter: '测试页眉' },
        },
      ],
    },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'tbl-1',
        type: 'table',
        options: {
          left: 0,
          top: 0,
          width: 180,
          height: 30,
          tableMode: 'dynamic',
          dataSource: 'items',
          tablePagination: { enabled: true },
          tableColWidths: [30, 60, 45, 45],
          tableRows: [
            {
              id: 'r-hdr',
              type: 'header',
              height: 8,
              repeatOnPage: true,
              cells: [
                { id: 'c1', formatter: '编号', align: 'center', colspan: 1, rowspan: 1 },
                { id: 'c2', formatter: '品名', align: 'left', colspan: 1, rowspan: 1 },
                { id: 'c3', formatter: '日期', align: 'center', colspan: 1, rowspan: 1 },
                { id: 'c4', formatter: '金额', align: 'right', colspan: 1, rowspan: 1 },
              ],
            },
            {
              id: 'r-data',
              type: 'data',
              height: 8,
              cells: [
                { id: 'd1', formatter: '{code}', align: 'center' },
                { id: 'd2', formatter: '{name}', align: 'left' },
                { id: 'd3', formatter: '{date}', align: 'center' },
                { id: 'd4', formatter: '{amount}', align: 'right' },
              ],
            },
            {
              id: 'r-sub',
              type: 'subtotal',
              height: 8,
              cells: [
                { id: 's1', formatter: '本页小计', colspan: 3, rowspan: 1, align: 'right' },
                { id: 's2', merged: true },
                { id: 's3', merged: true },
                { id: 's4', formatter: '¥{SUM(amount)}', align: 'right' },
              ],
            },
            {
              id: 'r-sum',
              type: 'summary',
              height: 8,
              cells: [
                { id: 't1', formatter: '合计', colspan: 3, rowspan: 1, align: 'right' },
                { id: 't2', merged: true },
                { id: 't3', merged: true },
                { id: 't4', formatter: '{SUM(amount)}', align: 'right' },
              ],
            },
          ],
        },
      },
      {
        id: 'img-logo',
        type: 'image',
        options: { left: 10, top: 2, width: 20, height: 10, src: TINY_PNG_DATA_URL },
      },
    ],
  }
}

async function loadWorkbookFromBlob(blob: Blob): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  const arrayBuffer = await blob.arrayBuffer()
  await wb.xlsx.load(arrayBuffer)
  return wb
}

describe('plugin-export-xlsx', () => {
  it('import 后自动注册到 core 全局导出注册表', () => {
    expect(getExportPluginById('export-xlsx')).toBe(exportXlsxPlugin)
    expect(getExportPluginByFormat('xlsx')).toBe(exportXlsxPlugin)
    expect(exportXlsxPlugin.formats).toEqual(['xlsx'])
  })

  it('resolveCellValue 小计/合计输出数值而非公式，且保留日期与前导零格式', () => {
    const sub = resolveCellValue('¥1,234.50', 'subtotal')
    expect(sub.value).toBe(1234.5)
    expect(sub.numFmt).toContain('#,##0.00')

    const sum = resolveCellValue('88.5', 'summary')
    expect(sum.value).toBe(88.5)

    const dateCell = resolveCellValue('2026-12-08', 'data')
    expect(dateCell.value).toBe('2026-12-08')
    expect(dateCell.numFmt).toBe('@')

    const leadingZero = resolveCellValue('00042', 'data')
    expect(leadingZero.value).toBe('00042')
    expect(leadingZero.numFmt).toBe('@')
  })

  it('sanitizeSheetName 过滤非法字符并去重截断至 31 字符', () => {
    const used = new Set<string>()
    const a = sanitizeSheetName('销售/明细:2026*?[1]'.repeat(3), used)
    const b = sanitizeSheetName('销售/明细:2026*?[1]'.repeat(3), used)
    expect(a.length).toBeLessThanOrEqual(31)
    expect(a).not.toMatch(/[\\/?*[\]:]/)
    expect(b).not.toBe(a)
  })

  it('结构化导出：表头/数据/小计数值/合并单元格/列宽与页面设置', async () => {
    const tpl = makeTableTemplate()
    const printData = {
      items: [
        { code: '001', name: '蓝牙扫码枪', date: '2026-12-01', amount: 120.5 },
        { code: '002', name: '热敏标签纸', date: '2026-12-02', amount: 79.5 },
      ],
    }

    const res = await exportToXlsx(
      { pages: [{ html: '', widthMm: 210, heightMm: 297 }], template: tpl, printData },
      { filename: '测试导出', nonTableStrategy: 'embed' },
    )

    expect(res.filename).toBe('测试导出.xlsx')
    expect(res.blob.size).toBeGreaterThan(0)

    const wb = await loadWorkbookFromBlob(res.blob)
    expect(wb.worksheets).toHaveLength(1)
    const sheet = wb.worksheets[0]!

    // 表头 + 2 条数据 + 合计（单页表无跨页小计或含小计，验证值类型非公式）
    expect(sheet.getRow(1).getCell(1).value).toBe('编号')
    expect(sheet.getRow(2).getCell(1).value).toBe('001')
    expect(sheet.getRow(2).getCell(3).value).toBe('2026-12-01')

    // 最后一行合计应为数值 200，不是公式对象
    const lastRow = sheet.getRow(sheet.rowCount)
    expect(typeof lastRow.getCell(4).value).toBe('number')
    expect(lastRow.getCell(4).value).toBe(200)

    // 合并单元格存在
    expect(sheet.hasMerges).toBe(true)

    // 列宽按设计器换算
    expect(sheet.getColumn(2).width).toBeGreaterThan(sheet.getColumn(1).width!)

    // 页面设置对齐模板
    expect(sheet.pageSetup.orientation).toBe('portrait')
    expect(sheet.pageSetup.paperSize).toBe(9) // A4
    expect(sheet.pageSetup.printArea).toBeDefined()

    // 带 dataURL 的图片已嵌入工作表，页眉文本无渲染器时产生告警而非静默丢弃
    expect(sheet.getImages().length).toBeGreaterThanOrEqual(1)
    expect(res.warnings.some(w => w.code === 'NON_TABLE_EMBED_FALLBACK' && w.elementId === 'hdr-title')).toBe(true)
  })

  it('非表格元素策略 warn：忽略全部非表格元素并逐条告警', async () => {
    const tpl = makeTableTemplate()
    const collected: XlsxExportWarning[] = []
    const res = await exportToXlsx(
      { pages: [{ html: '' }], template: tpl, printData: { items: [{ code: '001', name: 'A', date: '2026-01-01', amount: 10 }] } },
      { nonTableStrategy: 'warn', onWarning: w => collected.push(w) },
    )

    expect(res.warnings.length).toBeGreaterThanOrEqual(2)
    expect(collected.length).toBe(res.warnings.length)
    expect(res.warnings.every(w => w.code === 'NON_TABLE_IGNORED')).toBe(true)
  })

  it('多页模板：支持分 sheet（sheet-per-page）与连续行（continuous）两种模式', async () => {
    const tpl = makeTableTemplate(3, '多页报表')
    // 构造 40 条数据触发 core.paginate 多页切片
    const items = Array.from({ length: 40 }, (_, i) => ({
      code: String(i + 1).padStart(3, '0'),
      name: `商品-${i + 1}`,
      date: '2026-12-08',
      amount: 10,
    }))

    // 模式 1：分 sheet
    const resSheets = await exportToXlsx(
      { pages: [], template: tpl, printData: { items } },
      {
        multiPageMode: 'sheet-per-page',
        sheetName: (pageIndex) => `第${pageIndex}页`,
        nonTableStrategy: 'warn',
      },
    )
    const wbSheets = await loadWorkbookFromBlob(resSheets.blob)
    expect(wbSheets.worksheets.length).toBeGreaterThan(1)
    expect(wbSheets.worksheets[0]!.name).toBe('第1页')
    expect(wbSheets.worksheets[1]!.name).toBe('第2页')

    // 模式 2：连续行（单 sheet 纵向拼接，不重复中间表头）
    const resCont = await exportToXlsx(
      { pages: [], template: tpl, printData: { items } },
      {
        multiPageMode: 'continuous',
        sheetName: '全部明细',
        nonTableStrategy: 'warn',
      },
    )
    const wbCont = await loadWorkbookFromBlob(resCont.blob)
    expect(wbCont.worksheets).toHaveLength(1)
    expect(wbCont.worksheets[0]!.name).toBe('全部明细')

    // 统计表头行「编号」出现次数应仅为 1（续页重复表头已跳过）
    let headerOccurrences = 0
    wbCont.worksheets[0]!.eachRow(row => {
      if (row.getCell(1).value === '编号') headerOccurrences++
    })
    expect(headerOccurrences).toBe(1)
    // 至少包含 1 表头 + 40 条数据
    expect(wbCont.worksheets[0]!.rowCount).toBeGreaterThanOrEqual(41)
  })

  it('真实模板 demos/templates/template-purchase-receipt.json 导出验证', async () => {
    const raw = readFileSync(resolve(REPO_ROOT, 'demos/templates/template-purchase-receipt.json'), 'utf8')
    const template = JSON.parse(raw) as PrintTemplateData
    const printData = {
      supplier: { name: '华东供应链有限公司', address: '上海市浦东新区张江路 88 号' },
      orderNo: 'PO-20261208-001',
      items: [
        { name: '工业级打印头', spec: '300DPI', qty: 2, price: 680, amount: 1360 },
        { name: '碳带耗材', spec: '110mm*300m', qty: 10, price: 25, amount: 250 },
      ],
    }

    const res = await exportToXlsx(
      { pages: [{ html: '' }], template, printData },
      { filename: '采购收货单', nonTableStrategy: 'warn' },
    )
    expect(res.filename).toBe('采购收货单.xlsx')
    const wb = await loadWorkbookFromBlob(res.blob)
    expect(wb.worksheets.length).toBeGreaterThanOrEqual(1)
    const ws = wb.worksheets[0]!
    expect(ws.pageSetup.orientation).toBe('landscape')
    expect(ws.pageSetup.paperSize).toBe(11) // A5
    expect(ws.hasMerges).toBe(true)
  })
})
