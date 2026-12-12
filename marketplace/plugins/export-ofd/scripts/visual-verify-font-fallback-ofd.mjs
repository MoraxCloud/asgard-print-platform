#!/usr/bin/env node
// 系统字体回退 OFD 视觉验证（PDCA 检查阶段）：
// 读取导出的 OFD → ofd-reader 审计 → ofd-lab Canvas 渲染器出 PNG → pngjs 像素统计，
// 断言文字区域内存在成簇暗像素（中文真实字形）且无区域外溢出。
// 覆盖两种场景：fontFamily 留空、模板声明了本机未安装的字体。
// 用法：node scripts/visual-verify-font-fallback-ofd.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import { readAndAuditOfd } from '../../../../tools/ofd-lab/src/ofd-reader.mjs'
import { renderOfdPagesToPng } from '../../../../tools/ofd-lab/src/ofd-canvas-renderer.mjs'

const TARGETS = [
  { ofd: '/tmp/font-fallback.ofd', label: 'fontFamily 留空回落' },
  { ofd: '/tmp/font-fallback-missing.ofd', label: '声明字体本机未安装回落' },
]

const isDark = (r, g, b) => Math.max(r, g, b) < 170

function darkCount(readPixel, r) {
  let n = 0
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (isDark(...readPixel(x, y))) n++
  return n
}

function columnClusters(readPixel, r, { gap = 5, min = 2 } = {}) {
  const counts = new Map()
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) if (isDark(...readPixel(x, y))) counts.set(x, (counts.get(x) ?? 0) + 1)
  }
  const xs = [...counts.keys()].sort((a, b) => a - b)
  const clusters = []
  for (const x of xs) {
    const last = clusters[clusters.length - 1]
    if (last && x - last.to <= gap) {
      last.to = x
      last.count += counts.get(x)
    } else clusters.push({ from: x, to: x, count: counts.get(x) })
  }
  return clusters.filter(c => c.count >= min)
}

function rowSpan(readPixel, r) {
  let y0 = Infinity
  let y1 = -1
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) {
      if (isDark(...readPixel(x, y))) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); break }
    }
  }
  return y1 >= y0 ? { y0, y1, height: y1 - y0 + 1 } : { y0: 0, y1: 0, height: 0 }
}

function verify(label, pngBuffer) {
  const png = PNG.sync.read(pngBuffer)
  const { width, height, data } = png
  const readPixel = (x, y) => {
    const i = (y * width + x) * 4
    return [data[i], data[i + 1], data[i + 2]]
  }

  // A5 纵向 148mm 宽映射到 PNG 全宽；文字盒 left=20 top=30 width=100 height=20 mm
  const MM = width / 148
  const region = {
    x0: Math.round(20 * MM), y0: Math.round(30 * MM),
    x1: Math.round(120 * MM), y1: Math.round(50 * MM),
  }
  const control = {
    x0: Math.round(125 * MM), y0: region.y0,
    x1: Math.round(145 * MM), y1: region.y1,
  }

  const textPixels = darkCount(readPixel, region)
  const spillPixels = darkCount(readPixel, control)
  const clusters = columnClusters(readPixel, region, { gap: 2 })
  const span = rowSpan(readPixel, region)

  console.log(`[${label}] PNG:`, `${width}x${height}`, '文字区暗像素:', textPixels,
    '列簇数:', clusters.length, '字高:', span.height, '区域外暗像素:', spillPixels)

  const failures = []
  if (textPixels < 200) failures.push(`文字区暗像素过少（${textPixels}），可能未渲染出字形`)
  if (clusters.length < 6) failures.push(`文字列簇应有 >=6（8 个汉字 + ABC），实际 ${clusters.length}`)
  if (span.height < Math.round(3 * MM)) failures.push(`字高过小（${span.height} 像素），可能是空字体回退`)
  if (spillPixels > 5) failures.push(`文字溢出到区域外（${spillPixels} 像素）`)
  return failures.map(f => `[${label}] ${f}`)
}

for (const t of TARGETS) {
  if (!existsSync(t.ofd)) {
    console.error(`缺少 ${t.ofd}，请先运行 font-fallback.visual.spec.ts 生成`)
    process.exit(2)
  }
}

const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const results = []
try {
  const page = await browser.newPage()
  for (const t of TARGETS) {
    const audit = readAndAuditOfd(readFileSync(t.ofd))
    const pngs = await renderOfdPagesToPng(page, audit, 144)
    if (pngs.length === 0) {
      console.error(`[${t.label}] OFD 渲染未产出页面`)
      process.exit(2)
    }
    writeFileSync(`${t.ofd}.png`, pngs[0])
    results.push(verify(t.label, pngs[0]))
  }
} finally {
  await browser.close()
}

const failures = results.flat()
if (failures.length > 0) {
  console.error('视觉验证失败：')
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}
console.log('视觉验证通过：两种回退场景的中文字体均已真实渲染为成簇字形且未溢出')
