#!/usr/bin/env node
// 图表 OFD 导出视觉验证（PDCA 检查阶段）：
// 读取 /tmp/chart-export.ofd → ofd-reader 审计 → ofd-lab Canvas 渲染器出 PNG → pngjs 像素统计。
// 用法：node scripts/visual-verify-chart-ofd.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import { readAndAuditOfd } from '../../../../tools/ofd-lab/src/ofd-reader.mjs'
import { renderOfdPagesToPng } from '../../../../tools/ofd-lab/src/ofd-canvas-renderer.mjs'

const OFD_PATH = '/tmp/chart-export.ofd'
const PNG_PATH = '/tmp/chart-export.ofd.png'

if (!existsSync(OFD_PATH)) {
  console.error(`缺少 ${OFD_PATH}，请先运行 chart-export.visual.spec.ts 生成`)
  process.exit(2)
}

const ofdBytes = readFileSync(OFD_PATH)
const audit = readAndAuditOfd(ofdBytes)

// 漏斗图单独导出（chart-export-funnel.ofd）：polygon/polyline 图元必须在浏览器渲染中出现彩色块
const FUNNEL_OFD = '/tmp/chart-export-funnel.ofd'

const browser = await chromium.launch({ headless: true, channel: 'chrome' })
let pngs
let funnelPng
try {
  const page = await browser.newPage()
  pngs = await renderOfdPagesToPng(page, audit, 144)
  if (existsSync(FUNNEL_OFD)) {
    const fAudit = readAndAuditOfd(readFileSync(FUNNEL_OFD))
    funnelPng = (await renderOfdPagesToPng(page, fAudit, 144))[0]
  }
} finally {
  await browser.close()
}
if (pngs.length === 0) {
  console.error('OFD 渲染未产出页面')
  process.exit(2)
}
writeFileSync(PNG_PATH, pngs[0])

const png = PNG.sync.read(pngs[0])
const { width, height, data } = png
const readPixel = (x, y) => {
  const i = (y * width + x) * 4
  return [data[i], data[i + 1], data[i + 2]]
}
const MM = width / 148
const chart = {
  x0: Math.round(10 * MM), y0: 0,
  x1: Math.round(130 * MM), y1: Math.round(60 * MM),
}
const isBarBlue = (r, g, b) => b > 120 && b - r > 60 && b - g > 30
const isDarkText = (r, g, b) => Math.max(r, g, b) < 160 && Math.max(r, g, b) - Math.min(r, g, b) < 45

const lineRows = new Set()
for (let y = chart.y0; y <= chart.y1; y++) {
  let n = 0
  for (let x = chart.x0; x <= chart.x1; x++) if (isDarkText(...readPixel(x, y))) n++
  if (n > 100) lineRows.add(y)
}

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
const textClusters = columnClusters(isDarkText, chart, { skip: lineRows, min: 10 })
const categoryClusters = textClusters.filter(c => c.center > chart.x0 + 20)
const valueRegion = { x0: chart.x0, x1: chart.x0 + Math.round((chart.x1 - chart.x0) * 0.2), y0: chart.y0, y1: chart.y1 }
const valueClusters = rowClusters(isDarkText, valueRegion, { min: 5 })

console.log('PNG:', `${width}x${height}`, 'chart 区域:', chart)
console.log('柱体列簇:', barClusters.map(c => `x=${c.center}(${c.count})`).join(' '))
console.log('文字列簇:', textClusters.map(c => `x=${c.center}(${c.count})`).join(' '))
console.log('数值文字行簇:', valueClusters.map(c => `y=${c.center}(${c.count})`).join(' '))

let funnelPixels = -1
if (funnelPng) {
  const fPng = PNG.sync.read(funnelPng)
  const fMM = fPng.width / 148
  const fRegion = { x0: 0, y0: 0, x1: Math.round(130 * fMM), y1: Math.round(60 * fMM) }
  const isColored = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) > 40 && Math.max(r, g, b) > 80
  funnelPixels = 0
  for (let y = fRegion.y0; y <= fRegion.y1; y++) {
    for (let x = fRegion.x0; x <= fRegion.x1; x++) {
      const i = (y * fPng.width + x) * 4
      if (isColored(fPng.data[i], fPng.data[i + 1], fPng.data[i + 2])) funnelPixels++
    }
  }
}
console.log('漏斗彩色像素:', funnelPixels)

const failures = []
if (barClusters.length < 3) failures.push(`柱体应有 3 簇，实际 ${barClusters.length}`)
if (categoryClusters.length < 3) failures.push(`坐标文字应有 3 簇，实际 ${categoryClusters.length}`)
const spread = categoryClusters.length >= 2
  ? categoryClusters[categoryClusters.length - 1].center - categoryClusters[0].center
  : 0
if (spread < (chart.x1 - chart.x0) * 0.4) failures.push(`坐标文字横向分布过窄：${spread} 像素`)
if (valueClusters.length < 2) failures.push(`数值轴文字应有 >=2 行簇，实际 ${valueClusters.length}`)
if (funnelPixels < 0) failures.push(`缺少 ${FUNNEL_OFD}`)
else if (funnelPixels < 3000) failures.push(`漏斗图形彩色像素过少：${funnelPixels}`)

if (failures.length > 0) {
  console.error('视觉验证失败：')
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}
console.log('视觉验证通过：柱体分簇、坐标文字均落在各自位置')
