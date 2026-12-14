import { PNG } from 'pngjs'

function normalizeText(raw) {
  return String(raw ?? '')
    .replace(/\u0000/g, '')
    .replace(/\s+/g, '')
    .trim()
}

/** B1: 归一化文本字符级比对 */
export function diffText(ofdText, pdfText) {
  const a = Array.from(normalizeText(ofdText))
  const b = Array.from(normalizeText(pdfText))
  const countMap = (arr) => {
    const m = new Map()
    for (const ch of arr) m.set(ch, (m.get(ch) ?? 0) + 1)
    return m
  }
  const ma = countMap(a)
  const mb = countMap(b)
  let missingInOfd = 0
  let extraInOfd = 0
  const missingChars = []
  for (const [ch, cnt] of mb.entries()) {
    const diff = cnt - (ma.get(ch) ?? 0)
    if (diff > 0) {
      missingInOfd += diff
      if (missingChars.length < 12) missingChars.push(ch)
    }
  }
  for (const [ch, cnt] of ma.entries()) {
    const diff = cnt - (mb.get(ch) ?? 0)
    if (diff > 0) extraInOfd += diff
  }
  const recall = b.length === 0 ? 1 : Math.max(0, (b.length - missingInOfd) / b.length)
  return {
    ofdCharCount: a.length,
    pdfCharCount: b.length,
    missingInOfd,
    extraInOfd,
    missingChars,
    recall,
  }
}

/** B2: 匹配文本行几何中心距（mm） */
export function diffGeometry(ofdLines, pdfLines) {
  const dists = []
  const used = new Set()
  for (const p of pdfLines) {
    const normP = normalizeText(p.text)
    if (!normP) continue
    let bestIdx = -1
    let bestDist = Infinity
    for (let i = 0; i < ofdLines.length; i++) {
      if (used.has(i)) continue
      const o = ofdLines[i]
      const normO = normalizeText(o.text)
      if (!normO) continue
      if (normO !== normP && !normO.includes(normP) && !normP.includes(normO)) continue
      const d = Math.hypot(o.cxMm - p.cxMm, o.cyMm - p.cyMm)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    if (bestIdx >= 0) {
      used.add(bestIdx)
      dists.push(bestDist)
    }
  }
  dists.sort((x, y) => x - y)
  const medianMm = dists.length > 0 ? dists[Math.floor(dists.length / 2)] : 0
  const p95Mm = dists.length > 0 ? dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.95))] : 0
  return {
    matchedCount: dists.length,
    totalPdfLines: pdfLines.length,
    medianCenterDistMm: Number(medianMm.toFixed(3)),
    p95CenterDistMm: Number(p95Mm.toFixed(3)),
  }
}

/** B3: 144 DPI 逐像素比对并生成三联并排图（左 OFD / 中 PDF / 右红框 Diff） */
export function diffPixels(ofdPngBuf, pdfPngBuf, tolerance = 20) {
  const imgA = PNG.sync.read(ofdPngBuf)
  const imgB = PNG.sync.read(pdfPngBuf)
  const w = Math.max(imgA.width, imgB.width)
  const h = Math.max(imgA.height, imgB.height)
  const total = w * h
  let diffPixelsCount = 0

  // 三联并排图：左 OFD | 中 PDF | 右高亮差异
  const combined = new PNG({ width: w * 3, height: h })
  const readPixel = (img, x, y) => {
    if (x >= img.width || y >= img.height) return [255, 255, 255, 255]
    const idx = (y * img.width + x) * 4
    return [img.data[idx], img.data[idx + 1], img.data[idx + 2], img.data[idx + 3]]
  }
  const writePixel = (dst, x, y, r, g, b, a = 255) => {
    const idx = (y * dst.width + x) * 4
    dst.data[idx] = r
    dst.data[idx + 1] = g
    dst.data[idx + 2] = b
    dst.data[idx + 3] = a
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [ar, ag, ab] = readPixel(imgA, x, y)
      const [br, bg, bb] = readPixel(imgB, x, y)
      writePixel(combined, x, y, ar, ag, ab)
      writePixel(combined, w + x, y, br, bg, bb)
      const delta = Math.max(Math.abs(ar - br), Math.abs(ag - bg), Math.abs(ab - bb))
      if (delta > tolerance) {
        diffPixelsCount++
        writePixel(combined, w * 2 + x, y, 220, 38, 38)
      } else {
        const gray = Math.round(0.3 * ar + 0.59 * ag + 0.11 * ab)
        const muted = Math.min(255, Math.round(gray * 0.35 + 165))
        writePixel(combined, w * 2 + x, y, muted, muted, muted)
      }
    }
  }

  const diffRatio = total > 0 ? diffPixelsCount / total : 0
  return {
    width: w,
    height: h,
    diffPixelsCount,
    diffRatio,
    diffPercent: Number((diffRatio * 100).toFixed(3)),
    sideBySidePng: PNG.sync.write(combined),
  }
}
