// @vitest-environment happy-dom
// 图表元素 PDF 导出的视觉验证用例（PDCA 检查阶段）：
// 用真实 ECharts SSR SVG 构造宿主已渲染页面，走 exportToPdf 全链路，
// 落盘 /tmp/chart-export.pdf 供 scripts/visual-verify-chart.mjs 做像素级目检。
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import '@worm-print-platform/plugin-echarts'
import { renderChartToSvg } from '@worm-print-platform/plugin-echarts/kit'
import type { PrintFontDeclaration, PrintTemplateData } from '@worm-print-platform/core'
import { exportToPdf } from '../index.js'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')
const DEMO_TTF_BYTES = new Uint8Array(
  readFileSync(resolve(REPO_ROOT, 'demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

const FONT_DECL: PrintFontDeclaration = {
  family: 'TestFont',
  files: [{ url: 'https://cdn.example.com/fonts/TestFont-Regular.ttf', weight: 400 }],
}

const CHART_SVG = renderChartToSvg({
  key: 'chart-bar',
  type: 'barChart',
  option: {
    series: [{ type: 'bar', data: [3, 5, 2] }],
    xAxis: { type: 'category', data: ['A', 'B', 'C'] },
    yAxis: { type: 'value' },
  },
  widthMm: 120,
  heightMm: 60,
})

// 漏斗图是 polygon/polyline 图元的代表：曾因解析器只认 path 而整体丢失。
const FUNNEL_SVG = renderChartToSvg({
  key: 'chart-funnel',
  type: 'funnelChart',
  option: {
    series: [{ type: 'funnel', data: [{ name: 'A', value: 3 }, { name: 'B', value: 5 }, { name: 'C', value: 2 }] }],
  },
  widthMm: 120,
  heightMm: 60,
})

function chartTemplate(): PrintTemplateData {
  return {
    name: '图表导出视觉验证',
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
          left: 10, top: 0, width: 120, height: 60,
          fontFamily: 'TestFont',
          chartOption: { series: [{ type: 'bar', data: [3, 5, 2] }] },
          chartValueFields: [],
        },
      },
    ],
  }
}

/** 模拟真实浏览器布局后的宿主 HTML：SVG 的 100% 尺寸已解析为 mm 盒 */
function hostHtml(): string {
  const svg = CHART_SVG.replace(
    'style="display:block;width:100%;height:100%"',
    'style="display:block;width:120mm;height:60mm"',
  )
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
<section class="print-page" style="position:relative;width:148mm;height:210mm;background:#fff;">
  <div class="print-element" data-element-id="chart-bar" style="position:absolute;left:10mm;top:0mm;width:120mm;height:60mm;">${svg}</div>
</section></body></html>`
}

function funnelTemplate(): PrintTemplateData {
  return {
    name: '漏斗图导出视觉验证',
    paperSize: 'A5',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    fonts: [FONT_DECL],
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'chart-funnel',
        type: 'funnelChart',
        options: {
          left: 10, top: 0, width: 120, height: 60,
          fontFamily: 'TestFont',
          chartOption: { series: [{ type: 'funnel', data: [{ name: 'A', value: 3 }, { name: 'B', value: 5 }, { name: 'C', value: 2 }] }] },
          chartValueFields: [],
        },
      },
    ],
  }
}

function funnelHostHtml(): string {
  const svg = FUNNEL_SVG.replace(
    'style="display:block;width:100%;height:100%"',
    'style="display:block;width:120mm;height:60mm"',
  )
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
<section class="print-page" style="position:relative;width:148mm;height:210mm;background:#fff;">
  <div class="print-element" data-element-id="chart-funnel" style="position:absolute;left:10mm;top:0mm;width:120mm;height:60mm;">${svg}</div>
</section></body></html>`
}

describe('图表元素 PDF 导出视觉验证', () => {
  it('生成可目检的 PDF（图表柱体与坐标文字均在各自位置）', async () => {
    const res = await exportToPdf(
      {
        pages: [{ html: hostHtml(), widthMm: 148, heightMm: 210 }],
        template: chartTemplate(),
        printData: {},
      },
      { fontLoader: async () => DEMO_TTF_BYTES, showCropMarks: false },
    )
    const bytes = new Uint8Array(await res.blob.arrayBuffer())
    writeFileSync('/tmp/chart-export.pdf', bytes)
    console.log('warnings:', res.warnings.map(w => `${w.code}:${w.elementId ?? ''}`).join(', ') || '(none)')
    expect(res.pageCount).toBe(1)
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })

  it('生成漏斗图可目检 PDF（polygon/polyline 图元不被丢弃）', async () => {
    const res = await exportToPdf(
      {
        pages: [{ html: funnelHostHtml(), widthMm: 148, heightMm: 210 }],
        template: funnelTemplate(),
        printData: {},
      },
      { fontLoader: async () => DEMO_TTF_BYTES, showCropMarks: false },
    )
    const bytes = new Uint8Array(await res.blob.arrayBuffer())
    writeFileSync('/tmp/chart-export-funnel.pdf', bytes)
    expect(res.pageCount).toBe(1)
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })
})
