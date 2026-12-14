// 纯 Node 无 DOM 回退下的图表导出：插件已注册时应把图表 SVG 转为 OFD 矢量对象，而不是 CHART_UNSUPPORTED 丢弃。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import '@worm-print-platform/plugin-echarts'
import type { PrintFontDeclaration, PrintTemplateData } from '@worm-print-platform/core'
import { exportToOfd } from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

const FONT_DECL: PrintFontDeclaration = {
  family: 'TestFont',
  files: [{ url: 'https://cdn.example.com/fonts/TestFont-Regular.ttf', weight: 400 }],
}

function chartTemplate(): PrintTemplateData {
  return {
    name: 'Node 回退图表导出',
    paperSize: 'A5',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    fonts: [FONT_DECL],
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'chart-bar',
        type: 'barChart',
        options: {
          left: 10, top: 10, width: 120, height: 60,
          fontFamily: 'TestFont',
          chartOption: { series: [{ type: 'bar', data: [3, 5, 2] }], xAxis: { type: 'category', data: ['A', 'B', 'C'] }, yAxis: { type: 'value' } },
          chartValueFields: [],
        },
      },
    ],
  }
}

describe('纯 Node 回退图表导出', () => {
  it('已注册图表插件时产出 OFD 矢量对象且不再告警 CHART_UNSUPPORTED', async () => {
    const res = await exportToOfd(
      { pages: [], template: chartTemplate(), printData: {} },
      { fontLoader: async () => DEMO_TTF_BYTES },
    )
    console.log('warnings:', res.warnings.map(w => `${w.code}:${w.elementId ?? ''}`).join(', ') || '(none)')
    expect(res.warnings.some(w => w.code === 'CHART_UNSUPPORTED')).toBe(false)

    const files = unzipSync(new Uint8Array(await res.blob.arrayBuffer()))
    const page0 = strFromU8(files['Doc_0/Pages/Page_0/Content.xml']!)
    // 柱体是 PathObject，坐标文字是 TextObject
    expect(page0).toContain('<ofd:PathObject')
    expect(page0).toContain('<ofd:TextObject')
  })
})
