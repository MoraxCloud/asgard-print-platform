// checkboxLabel 三端验收 · 产物字节级校验（PDF 矢量 / OFD 对象）
// 方法：同一模板「勾选版 vs 全不勾基线」的已绘制路径包围盒差分，勾选图形必须是唯一新增内容。
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { PDFArray, PDFContentStream, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'

const OUT = '/Users/worm/worm-print-platform/docs/superpowers/verification/2026-12-11-checkbox-three-end/evidence'
const MM = 25.4 / 72
const results = []
const check = (name, fn) => {
  try { const d = fn(); results.push({ name, ok: true }); console.log('PASS', name, d ?? '') }
  catch (e) { results.push({ name, ok: false }); console.log('FAIL', name, e.message) }
}
const near = (a, b, tol = 0.15) => Math.abs(a - b) <= tol
const fmt = n => n.toFixed(2)

// ─── PDF 内容流解析：跟踪 q/Q/cm，收集每次绘制操作的页面包围盒（pt） ───
const PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*'])
function mul(m1, m2) {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [
    a1 * a2 + b1 * c2, a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2, c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2, e1 * b2 + f1 * d2 + f2,
  ]
}
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
function paintedBoxes(stream) {
  const tokens = stream.match(/\/[^\s/\[\]<>()]+|<<|>>|\[|\]|<[0-9A-Fa-f\s]*>|\([^)]*\)|-?(?:\d+\.?\d*|\.\d+)|[A-Za-z*'"]+/g) ?? []
  const stack = []
  const out = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const saved = []
  let pts = []
  for (const tok of tokens) {
    if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(tok)) { stack.push(Number(tok)); continue }
    if (tok === 'q') { saved.push(ctm.slice()); stack.length = 0; continue }
    if (tok === 'Q') { ctm = saved.pop() ?? [1, 0, 0, 1, 0, 0]; stack.length = 0; continue }
    if (tok === 'cm') { ctm = mul(stack.splice(-6), ctm); stack.length = 0; continue }
    if (tok === 'm' || tok === 'l') { pts.push(stack.splice(-2)); continue }
    if (tok === 'c') { const n = stack.splice(-6); pts.push(n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)); continue }
    if (tok === 'v' || tok === 'y') { const n = stack.splice(-4); pts.push(n.slice(0, 2), n.slice(2, 4)); continue }
    if (tok === 'h') { stack.length = 0; continue }
    if (tok === 're') {
      const [x, y, w, h] = stack.splice(-4)
      pts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h])
      continue
    }
    if (PAINT.has(tok)) {
      if (pts.length) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const [x, y] of pts) {
          const [X, Y] = apply(ctm, x, y)
          minX = Math.min(minX, X); maxX = Math.max(maxX, X)
          minY = Math.min(minY, Y); maxY = Math.max(maxY, Y)
        }
        out.push({ minX, minY, maxX, maxY, scaleX: Math.hypot(ctm[0], ctm[1]), scaleY: Math.hypot(ctm[2], ctm[3]) })
      }
      pts = []; stack.length = 0; continue
    }
    if (tok === 'n') { pts = []; stack.length = 0; continue }
    stack.length = 0
  }
  return out
}
function pageStream(doc, pageIndex = 0) {
  const contents = doc.getPage(pageIndex).node.lookup(PDFName.of('Contents'))
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : []
  return refs.map(ref => {
    const s = doc.context.lookup(ref)
    if (s instanceof PDFContentStream) return Buffer.from(s.getUnencodedContents()).toString('latin1')
    if (s instanceof PDFRawStream) return Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')
    return ''
  }).join('\n')
}
const sameBox = (a, b, tol = 0.15) => near(a.minX, b.minX, tol) && near(a.minY, b.minY, tol) && near(a.maxX, b.maxX, tol) && near(a.maxY, b.maxY, tol)
const pageHeightMm = doc => doc.getPage(0).getSize().height * MM
/** 勾选版中相对基线新增的绘制盒，附页面坐标（mm，左上原点） */
function diffMarks(mixed, baseline, pageH) {
  return mixed.filter(m => !baseline.some(b => sameBox(m, b))).map(m => ({
    w: (m.maxX - m.minX) * MM, h: (m.maxY - m.minY) * MM,
    viewportX: 100 * m.scaleX * MM,
    cx: ((m.minX + m.maxX) / 2) * MM,
    cy: pageH - ((m.minY + m.maxY) / 2) * MM,
  }))
}

// ─── 导出 PDF（浏览器插件产物） ───
const exportMixedDoc = await PDFDocument.load(readFileSync(`${OUT}/export.pdf`))
const exportBaseDoc = await PDFDocument.load(readFileSync(`${OUT}/export-unchecked.pdf`))
const exportH = pageHeightMm(exportMixedDoc)
const exportMarks = diffMarks(paintedBoxes(pageStream(exportMixedDoc)), paintedBoxes(pageStream(exportBaseDoc)), exportH)

check('导出 PDF：勾选版比基线新增恰好 4 个绘制（3 描边勾 + 1 填充）', () => {
  if (exportMarks.length !== 4) throw new Error(`新增 ${exportMarks.length}：${JSON.stringify(exportMarks)}`)
  return exportMarks.map(m => `视口${fmt(m.viewportX)}mm/盒${fmt(m.w)}×${fmt(m.h)}mm@(${fmt(m.cx)},${fmt(m.cy)})`).join(' | ')
})
check('导出 PDF：勾选视口尺寸 = (height − 2×padding) 推导值', () => {
  const vp = exportMarks.map(m => m.viewportX).sort((a, b) => a - b)
  const want = [6, 6.8, 6.8]
  for (const w of want) if (!vp.some(v => near(v, w, 0.12))) throw new Error(`缺 ${w}mm：${vp.map(fmt)}`)
  return `视口 ${vp.filter(v => v < 10).map(v => fmt(v) + 'mm').join(' / ')}`
})
check('导出 PDF：勾选位置 = 元素盒中心（左/上 + 居中）', () => {
  const six = exportMarks.find(m => near(m.viewportX, 6, 0.12))
  if (!six) throw new Error('找不到 6mm 勾')
  if (!near(six.cx, 34, 0.35) || !near(six.cy, 34, 0.35)) throw new Error(`中心=(${fmt(six.cx)},${fmt(six.cy)})mm，期望 (34,34)`)
  const fill = exportMarks.find(m => near(m.w, 6.8, 0.12) && near(m.h, 6.8, 0.12) && m.viewportX > 10)
  if (!fill) throw new Error('找不到填充勾盒')
  if (!near(fill.cx, 86, 0.35) || !near(fill.cy, 74, 0.35)) throw new Error(`填充中心=(${fmt(fill.cx)},${fmt(fill.cy)})mm，期望 (86,74)`)
  return `6mm@(${fmt(six.cx)},${fmt(six.cy)})，填充@(${fmt(fill.cx)},${fmt(fill.cy)})`
})

// ─── 服务端 PDF（render 微服务；同一模板未勾选基线直接再渲染一次） ───
const template = JSON.parse(readFileSync(`${OUT}/template.json`, 'utf8'))
const unchecked = structuredClone(template)
for (const el of unchecked.elements) el.options.checked = false
const res = await fetch('http://127.0.0.1:3001/render/pdf', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-render-key': 'dev-render-key' },
  body: JSON.stringify({ templateJson: unchecked, printData: {} }),
})
if (!res.ok) throw new Error(`render 基线请求失败：HTTP ${res.status} ${await res.text()}`)
writeFileSync(`${OUT}/server-unchecked.pdf`, Buffer.from(await res.arrayBuffer()))
const serverMixedDoc = await PDFDocument.load(readFileSync(`${OUT}/server.pdf`))
const serverBaseDoc = await PDFDocument.load(readFileSync(`${OUT}/server-unchecked.pdf`))
const serverH = pageHeightMm(serverMixedDoc)
const serverMarks = diffMarks(paintedBoxes(pageStream(serverMixedDoc)), paintedBoxes(pageStream(serverBaseDoc)), serverH)

check('服务端 PDF：A4 纸面', () => {
  const { width, height } = serverMixedDoc.getPage(0).getSize()
  if (!near(width * MM, 210, 0.5) || !near(height * MM, 297, 0.5)) throw new Error(`${fmt(width * MM)}×${fmt(height * MM)}mm`)
  return `${fmt(width * MM)}×${fmt(height * MM)}mm`
})
check('服务端 PDF：与基线差分 = 同一组勾选图形', () => {
  if (serverMarks.length !== 4) throw new Error(`新增 ${serverMarks.length}：${JSON.stringify(serverMarks)}`)
  const vp = serverMarks.map(m => m.viewportX).sort((a, b) => a - b)
  for (const w of [6, 6.8, 6.8]) if (!vp.some(v => near(v, w, 0.12))) throw new Error(`缺 ${w}mm：${vp.map(fmt)}`)
  const six = serverMarks.find(m => near(m.viewportX, 6, 0.12))
  if (!near(six.cx, 34, 0.35) || !near(six.cy, 34, 0.35)) throw new Error(`6mm 中心=(${fmt(six.cx)},${fmt(six.cy)})，期望 (34,34)`)
  const fill = serverMarks.find(m => near(m.w, 6.8, 0.12) && near(m.h, 6.8, 0.12))
  if (!fill || !near(fill.cx, 86, 0.35) || !near(fill.cy, 74, 0.35)) throw new Error(`填充中心=${fill ? `(${fmt(fill.cx)},${fmt(fill.cy)})` : '无'}，期望 (86,74)`)
  return `4 个新增，视口 ${vp.filter(v => v < 10).map(v => fmt(v) + 'mm').join(' / ')}，6mm@(34,34)，填充@(86,74)`
})
check('三端几何一致：导出 PDF 与服务端 PDF 的勾选盒逐项一致（±0.3mm）', () => {
  const pair = (a, b) => near(a.w, b.w, 0.15) && near(a.h, b.h, 0.15) && near(a.cx, b.cx, 0.35) && near(a.cy, b.cy, 0.35)
  for (const m of exportMarks) {
    if (!serverMarks.some(s => pair(m, s))) throw new Error(`导出盒 ${fmt(m.w)}×${fmt(m.h)}@(${fmt(m.cx)},${fmt(m.cy)}) 在服务端无对应`)
  }
  return exportMarks.map(m => `${fmt(m.w)}×${fmt(m.h)}@(${fmt(m.cx)},${fmt(m.cy)})`).join(' | ')
})

// ─── OFD（导出插件 XML 对象） ───
check('导出 OFD：勾选 PathObject 与标签 TextObject 逐项落盘', () => {
  const xml = execFileSync('unzip', ['-p', `${OUT}/export.ofd`, 'Doc_0/Pages/Page_0/Content.xml'], { encoding: 'utf8' })
  const paths = [...xml.matchAll(/<ofd:PathObject\b([^>]*)>([\s\S]*?)<\/ofd:PathObject>/g)].map(m => ({
    attrs: m[1], body: m[2],
    boundary: (m[1].match(/Boundary="([^"]+)"/)?.[1] ?? '').split(' ').map(Number),
    stroke: /Stroke="true"/.test(m[1]), fill: /Fill="true"/.test(m[1]),
    data: m[2].match(/<ofd:AbbreviatedData>([^<]+)</)?.[1] ?? '',
    color: (m[2].match(/<ofd:(?:Stroke|Fill)Color Value="([^"]+)"/)?.[1] ?? '').split(' ').map(Number),
  }))
  const texts = [...xml.matchAll(/<ofd:TextObject[\s\S]*?<ofd:TextCode[^>]*>([^<]+)<\/ofd:TextCode>/g)].map(m => m[1])
  // 边框是 8×8 闭合矩形（M 0 0 L 8 0 L 8 8 L 0 8 C）；勾选是非零小图元
  const marks = paths.filter(p => p.stroke && !p.fill && p.boundary[2] < 7 && /M/.test(p.data) && /L/.test(p.data))
  if (marks.length !== 3) throw new Error(`描边勾选 PathObject=${marks.length}`)
  const fillMark = paths.find(p => !p.stroke && p.fill && near(p.boundary[2], 6.8, 0.05) && near(p.boundary[3], 6.8, 0.05) && p.color.join() === '37,99,235')
  if (!fillMark) throw new Error('缺蓝色填充勾 PathObject')
  const six = marks.find(p => near(p.boundary[2], 6, 0.05))
  if (!six) throw new Error('缺 6mm 勾')
  if (!near(six.boundary[0], 31, 0.05) || !near(six.boundary[1], 31, 0.05)) throw new Error(`6mm 勾位置=${six.boundary.slice(0, 2)}，期望 (31,31)`)
  if (six.color.join() !== '225,29,72') throw new Error(`6mm 勾颜色=${six.color}`)
  for (const label of ['左标签', '右标签', '空表达式']) if (!texts.includes(label)) throw new Error(`缺标签 ${label}`)
  // 未勾选元素（cb-b/cb-e/cb-g）只有边框，无小图元
  for (const y of [30, 90, 110]) {
    const small = paths.filter(p => p.stroke && !p.fill && near(p.boundary[1], y, 0.2) && p.boundary[2] < 7)
    if (small.length) throw new Error(`y=${y}mm 未勾选元素出现了勾选图元 ${small.length} 个`)
  }
  return `描边勾 ${marks.length}（6mm@31,31 #e11d48）+ 填充勾 1（6.8mm #2563eb）+ 标签 ${texts.join('/')}`
})

const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
