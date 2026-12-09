// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { exportToXlsx, extractPagesFromHostHtml } from '../index.js'

describe('export-xlsx 宿主 HTML 复用与字体归一化 (happy-dom)', () => {
  it('直接复用宿主多页 HTML（pages[0].html + 各页尺寸）生成多 sheet 工作簿且不二次渲染', async () => {
    const tpl: PrintTemplateData = {
      name: '宿主对账单',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      fonts: [{ family: 'Noto Sans SC', aliases: ['微软雅黑'], files: [{ url: 'https://cdn.example.com/noto.ttf', weight: 400 }] }],
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [],
    }

    const hostHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
      <section class="print-page">
        <div data-element-id="tbl-1">
          <table class="print-table">
            <colgroup><col style="width:40mm;"/><col style="width:60mm;"/></colgroup>
            <thead><tr style="height:8mm;"><th style="font-family:&quot;微软雅黑&quot;;font-weight:bold;">品名</th><th>金额</th></tr></thead>
            <tbody>
              <tr style="height:8mm;"><td style="font-family:&quot;微软雅黑&quot;;">宿主渲染项A</td><td>100</td></tr>
              <tr data-row-type="subtotal" style="height:8mm;"><td>本页小计</td><td>¥100.00</td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <section class="print-page">
        <div data-element-id="tbl-1">
          <table class="print-table">
            <colgroup><col style="width:40mm;"/><col style="width:60mm;"/></colgroup>
            <thead><tr style="height:8mm;"><th>品名</th><th>金额</th></tr></thead>
            <tbody>
              <tr style="height:8mm;"><td>宿主渲染项B</td><td>200</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </body></html>`

    const pages = extractPagesFromHostHtml(
      [
        { html: hostHtml, widthMm: 210, heightMm: 297 },
        { html: '', widthMm: 210, heightMm: 297 },
      ],
      tpl,
    )
    expect(pages).toHaveLength(2)
    expect(pages[0]!.tableSlices[0]!.rows[0]!.cells[0]!.fontFamily).toBe('Noto Sans SC')

    const res = await exportToXlsx(
      {
        pages: [
          { html: hostHtml, widthMm: 210, heightMm: 297 },
          { html: '', widthMm: 210, heightMm: 297 },
        ],
        template: tpl,
        printData: {},
      },
      { multiPageMode: 'sheet-per-page' },
    )

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await res.blob.arrayBuffer())
    expect(wb.worksheets).toHaveLength(2)
    expect(wb.worksheets[0]!.getCell('A2').value).toBe('宿主渲染项A')
    expect(wb.worksheets[0]!.getCell('B3').value).toBe(100)
    expect(wb.worksheets[0]!.getCell('A2').font?.name).toBe('Noto Sans SC')
    expect(wb.worksheets[1]!.getCell('A2').value).toBe('宿主渲染项B')
  })
})
