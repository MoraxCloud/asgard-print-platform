import { describe, expect, it } from 'vitest'
import { generateHtml } from './html-generator.js'

const fixture = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] },
  footer: { height: 0, elements: [] },
  elements: [
    { id: 'txt-1', type: 'text', options: { left: 10, top: 10, width: 60, height: 8, formatter: '普通文本', fontSize: 12, textFit: 'shrink' } },
    { id: 'long-1', type: 'longText', options: { left: 10, top: 20, width: 60, height: 12, formatter: '长文本', autoHeight: true } },
    { id: 'chk-1', type: 'checkboxLabel', options: { left: 10, top: 40, width: 40, height: 6, formatter: '勾选项', checked: true } },
    { id: 'line-1', type: 'hline', options: { left: 10, top: 50, width: 60, borderWidth: 0.75 } },
    { id: 'flow-1', type: 'flowList', options: { left: 10, top: 55, width: 60, height: 20, flowColumns: 2, testData: 'a\nb' } },
    { id: 'tbl-1', type: 'table', options: {
      left: 10, top: 80, width: 100, tableColWidths: [40, 60],
      tableRows: [
        { id: 'r0', type: 'header', height: 8, cells: [{ id: 'h0', formatter: '表头 A' }, { id: 'h1', formatter: '表头 B' }] },
        { id: 'r1', type: 'data', height: 10, cells: [{ id: 'd0', formatter: '值' }, { id: 'd1', formatter: '合并', rowspan: 1, colspan: 1, merged: false }] },
      ],
    } },
  ],
}

describe('元素本体渲染金样', () => {
  it('测量趟输出与旧实现逐字一致', async () => {
    const html = generateHtml(fixture as any, [], undefined, { isMeasurementPass: true })
      .replace(/<style>[\s\S]*?<\/style>/g, '')
    await expect(html).toMatchFileSnapshot('./__snapshots__/html-generator.golden.html')
  })
})
