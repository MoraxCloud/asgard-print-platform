#!/usr/bin/env node
// 图表导出视觉验证（PDCA 检查阶段）：把 /tmp/chart-export.pdf 经 qlmanage 转成 PNG，
// 再用像素统计断言「柱体分三簇」与「坐标文字分散在各自位置」。
// 说明：视觉用例在 happy-dom 中运行，SVG 盒由 inline mm 样式推导，故图表位于 0..60mm。
// 用法：node scripts/visual-verify-chart.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { PNG } from 'pngjs'

const PDF_PATH = '/tmp/chart-export.pdf'
const PNG_PATH = '/tmp/chart-export.pdf.png'

if (!existsSync(PDF_PATH)) {
  console.error(`缺少 ${PDF_PATH}，请先运行 chart-export.visual.spec.ts 生成`)
  process.exit(2)
}
execFileSync('qlmanage', ['-t', '-s', '1400', '-o', '/tmp', PDF_PATH], { stdio: 'ignore' })
if (!existsSync(PNG_PATH)) {
  console.error('qlmanage 未产出 PNG 预览')
  process.exit(2)
}

const png = PNG.sync.read(readFileSync(PNG_PATH))
const { width, data } = png
const readPixel = (x, y) => {
  const i = (y * width + x) * 4
  return [data[i], data[i + 1], data[i + 2]]
}

// A5 纵向 148mm 宽映射到 PNG 全宽；图表 left=10 top=0 width=120 height=60 mm
const MM = width / 148
const chart = {
  x0: Math.round(10 * MM), y0: 0,
  x1: Math.round(130 * MM), y1: Math.round(60 * MM),
}

const isBarBlue = (r, g, b) => b > 120 && b - r > 60 && b - g > 30
const isDarkText = (r, g, b) => Math.max(r, g, b) < 160 && Math.max(r, g, b) - Math.min(r, g, b) < 45

/** 行内暗像素过多视为轴线/网格线，排除后再做文字列聚类 */
function lineRows() {
  const lines = new Set()
  for (let y = chart.y0; y <= chart.y1; y++) {
    let n = 0
    for (let x = chart.x0; x <= chart.x1; x++) if (isDarkText(...readPixel(x, y))) n++
    if (n > 100) lines.add(y)
  }
  return lines
}
const LINE_ROWS = lineRows()

function columnClusters(pred, region, { gap = 8, skip = new Set(), min = 3 } = {}) {
  const counts = new Map()
  for (let y = region.y0; y <= region.y1; y++) {
    if (skip.has(y)) continue
    for (let x = region.x0; x <= region.x1; x++) {
      if (pred(...readPixel(x, y))) counts.set(x, (counts.get(x) ?? 0) + 1)
    }
  }
  const xs = [...counts.keys()].sort((a, b) => a - b)
  const clusters = []
  for (const x of xs) {
    const last = clusters[clusters.length - 1]
    if (last && x - last.to <= gap) {
      last.to = x
      last.count += counts.get(x)
    } else {
      clusters.push({ from: x, to: x, count: counts.get(x) })
    }
  }
  return clusters.filter(c => c.count >= min).map(c => ({ ...c, center: Math.round((c.from + c.to) / 2) }))
}

function rowClusters(pred, region, { gap = 6, min = 3 } = {}) {
  const counts = new Map()
  for (let y = region.y0; y <= region.y1; y++) {
    for (let x = region.x0; x <= region.x1; x++) {
      if (pred(...readPixel(x, y))) counts.set(y, (counts.get(y) ?? 0) + 1)
    }
  }
  const ys = [...counts.keys()].sort((a, b) => a - b)
  const clusters = []
  for (const y of ys) {
    const last = clusters[clusters.length - 1]
    if (last && y - last.to <= gap) {
      last.to = y
      last.count += counts.get(y)
    } else {
      clusters.push({ from: y, to: y, count: counts.get(y) })
    }
  }
  return clusters.filter(c => c.count >= min).map(c => ({ ...c, center: Math.round((c.from + c.to) / 2) }))
}

const barClusters = columnClusters(isBarBlue, chart, { min: 20 })
const categoryClusters = columnClusters(isDarkText, chart, { skip: LINE_ROWS, min: 10 })
const valueRegion = { x0: chart.x0, x1: chart.x0 + Math.round((chart.x1 - chart.x0) * 0.2), y0: chart.y0, y1: chart.y1 }
const valueClusters = rowClusters(isDarkText, valueRegion, { min: 5 })

console.log('PNG:', `${width}x${png.height}`, 'chart 区域:', chart)
console.log('柱体列簇:', barClusters.map(c => `x=${c.center}(${c.count})`).join(' '))
console.log('文字列簇:', categoryClusters.map(c => `x=${c.center}(${c.count})`).join(' '))
console.log('数值文字行簇:', valueClusters.map(c => `y=${c.center}(${c.count})`).join(' '))

// 漏斗图单独导出（chart-export-funnel.pdf）：polygon/polyline 图元必须真实绘出彩色块
const FUNNEL_PDF = '/tmp/chart-export-funnel.pdf'
const FUNNEL_PNG = '/tmp/chart-export-funnel.pdf.png'
const isColored = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) > 40 && Math.max(r, g, b) > 80
let funnelPixels = 0
if (!existsSync(FUNNEL_PDF)) {
  funnelPixels = -1
} else {
  execFileSync('qlmanage', ['-t', '-s', '1400', '-o', '/tmp', FUNNEL_PDF], { stdio: 'ignore' })
  if (existsSync(FUNNEL_PNG)) {
    const fPng = PNG.sync.read(readFileSync(FUNNEL_PNG))
    const fMM = fPng.width / 148
    const region = {
      x0: 0, y0: 0,
      x1: Math.round(130 * fMM), y1: Math.round(60 * fMM),
    }
    for (let y = region.y0; y <= region.y1; y++) {
      for (let x = region.x0; x <= region.x1; x++) {
        const i = (y * fPng.width + x) * 4
        if (isColored(fPng.data[i], fPng.data[i + 1], fPng.data[i + 2])) funnelPixels++
      }
    }
  }
}
console.log('漏斗彩色像素:', funnelPixels)

const failures = []
if (barClusters.length < 3) failures.push(`柱体应有 3 簇，实际 ${barClusters.length}`)
const textClusters = categoryClusters.filter(c => c.center > chart.x0 + 20)
if (textClusters.length < 3) failures.push(`坐标文字应有 3 簇，实际 ${textClusters.length}`)
const spread = textClusters.length >= 2
  ? textClusters[textClusters.length - 1].center - textClusters[0].center
  : 0
if (spread < (chart.x1 - chart.x0) * 0.4) failures.push(`坐标文字横向分布过窄：${spread} 像素`)
if (valueClusters.length < 2) failures.push(`数值轴文字应有 >=2 行簇，实际 ${valueClusters.length}`)
if (funnelPixels < 0) failures.push(`缺少 ${FUNNEL_PDF}`)
else if (funnelPixels < 3000) failures.push(`漏斗图形彩色像素过少：${funnelPixels}`)

if (failures.length > 0) {
  console.error('视觉验证失败：')
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}
console.log('视觉验证通过：柱体分簇、坐标文字均落在各自位置')
