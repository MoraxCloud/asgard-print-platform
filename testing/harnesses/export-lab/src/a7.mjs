/**
 * A7 像素对照（附录判据，分阶段接入）：打印基线 vs 直接导出产物逐页栅格化差异。
 * 口径见 testing/plans/pdf-ofd-export.md §4.3/§5 第 8 步：
 *   逐像素通道最大绝对差 > tolerance 记为 diff → 膨胀 → 连通域；
 *   每个差异域内分别取基线侧/产物侧墨迹的包围盒与质心，按 IoU+面积比判定是否为同一内容
 *   → 质心差换算 mm；任一匹配域偏移 > 5mm 判红；仅单侧的域（≥ 噪声下限）算新增/丢失。
 * 说明：两侧区域被约束在同一差异域内（而非全页两两匹配），避免跨行/跨字的假配对；
 * 参数（tolerance/膨胀/噪声下限/偏移上限）为初始值，待噪声基线确定后由 owner 固化。
 * 噪声基线建立期内只写报告附录，不参与退出码（owner 2026-12-13 确认）。
 */
import { PNG } from 'pngjs'

export const A7_DEFAULTS = {
  dpi: 150,
  tolerance: 20,
  blobRadius: 2,
  noiseFloorMm2: 0.5,
  offsetLimitMm: 5,
  inkThreshold: 250,
  /** 质心偏移只对紧凑差异域有意义；超过该包围盒对角线的宽域单独计数，不参与偏移判红。 */
  maxBlobDiagonalMm: 40,
}

function readPixel(img, x, y) {
  if (x >= img.width || y >= img.height) return [255, 255, 255, 255]
  const idx = (y * img.width + x) * 4
  return [img.data[idx], img.data[idx + 1], img.data[idx + 2], img.data[idx + 3]]
}

/** 墨迹掩码：非白（任一通道低于阈值）。 */
export function inkMask(img, threshold = A7_DEFAULTS.inkThreshold) {
  const mask = new Uint8Array(img.width * img.height)
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const [r, g, b, a] = readPixel(img, x, y)
      if (a > 0 && Math.min(r, g, b) < threshold) mask[y * img.width + x] = 1
    }
  }
  return mask
}

/** 差异掩码：两图按最大画布白底对齐，通道最大绝对差 > tolerance。 */
export function diffMask(bufA, bufB, tolerance = A7_DEFAULTS.tolerance) {
  const imgA = PNG.sync.read(bufA)
  const imgB = PNG.sync.read(bufB)
  const width = Math.max(imgA.width, imgB.width)
  const height = Math.max(imgA.height, imgB.height)
  const mask = new Uint8Array(width * height)
  let diffPixels = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = readPixel(imgA, x, y)
      const b = readPixel(imgB, x, y)
      const delta = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))
      if (delta > tolerance) {
        mask[y * width + x] = 1
        diffPixels++
      }
    }
  }
  return { width, height, mask, diffPixels, imgA, imgB }
}

/** 形态学膨胀（方形邻域，半径 r）。 */
export function dilate(mask, width, height, radius) {
  if (radius <= 0) return mask
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      const y0 = Math.max(0, y - radius)
      const y1 = Math.min(height - 1, y + radius)
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width - 1, x + radius)
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) out[yy * width + xx] = 1
      }
    }
  }
  return out
}

/** 8 连通域标注：返回每个域的像素索引列表与包围盒。 */
export function connectedComponents(mask, width, height) {
  const visited = new Uint8Array(width * height)
  const regions = []
  const stack = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue
    stack.length = 0
    stack.push(start)
    visited[start] = 1
    const pixels = []
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    while (stack.length) {
      const idx = stack.pop()
      pixels.push(idx)
      const x = idx % width
      const y = (idx - x) / width
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const nidx = ny * width + nx
          if (mask[nidx] && !visited[nidx]) {
            visited[nidx] = 1
            stack.push(nidx)
          }
        }
      }
    }
    regions.push({ pixels, minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 })
  }
  return regions
}

function bboxIoU(a, b) {
  const ix = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) + 1)
  const iy = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) + 1)
  const inter = ix * iy
  if (inter === 0) return 0
  const union = a.width * a.height + b.width * b.height - inter
  return union > 0 ? inter / union : 0
}

function percentile(sorted, p) {
  if (!sorted.length) return 0
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}

/**
 * 单页 A7 对照。
 * @returns 每个差异域的两侧归属、偏移统计（mm）、未匹配域面积、判定与并排证据图。
 */
export function comparePagePng(basePng, artifactPng, opts = {}) {
  const o = { ...A7_DEFAULTS, ...opts }
  const pxToMm = 25.4 / o.dpi
  const { width, height, mask, diffPixels, imgA, imgB } = diffMask(basePng, artifactPng, o.tolerance)
  const baseInk = inkMask(imgA, o.inkThreshold)
  const artifactInk = inkMask(imgB, o.inkThreshold)
  const blobs = connectedComponents(dilate(mask, width, height, o.blobRadius), width, height)
  const minAreaPx = Math.ceil(o.noiseFloorMm2 / (pxToMm * pxToMm))

  const baseRegions = []
  const artifactRegions = []
  const matchedBaseRegions = []
  const missingBaseRegions = []
  const addedArtifactRegions = []
  const offsets = []
  let missingAreaPx = 0
  let addedAreaPx = 0

  for (const blob of blobs) {
    let baseArea = 0
    let artArea = 0
    let baseSumX = 0
    let baseSumY = 0
    let artSumX = 0
    let artSumY = 0
    let baseMinX = width
    let baseMinY = height
    let baseMaxX = -1
    let baseMaxY = -1
    let artMinX = width
    let artMinY = height
    let artMaxX = -1
    let artMaxY = -1
    // 只在原始差异像素上归属两侧，避免把共同内容算进质心
    for (const idx of blob.pixels) {
      if (!mask[idx]) continue
      const x = idx % width
      const y = (idx - x) / width
      if (baseInk[idx]) {
        baseArea++
        baseSumX += x
        baseSumY += y
        if (x < baseMinX) baseMinX = x
        if (x > baseMaxX) baseMaxX = x
        if (y < baseMinY) baseMinY = y
        if (y > baseMaxY) baseMaxY = y
      }
      if (artifactInk[idx]) {
        artArea++
        artSumX += x
        artSumY += y
        if (x < artMinX) artMinX = x
        if (x > artMaxX) artMaxX = x
        if (y < artMinY) artMinY = y
        if (y > artMaxY) artMaxY = y
      }
    }
    if (baseArea < minAreaPx && artArea < minAreaPx) continue
    const baseRegion = baseArea > 0
      ? { area: baseArea, minX: baseMinX, minY: baseMinY, maxX: baseMaxX, maxY: baseMaxY, width: baseMaxX - baseMinX + 1, height: baseMaxY - baseMinY + 1, cx: baseSumX / baseArea, cy: baseSumY / baseArea }
      : null
    const artRegion = artArea > 0
      ? { area: artArea, minX: artMinX, minY: artMinY, maxX: artMaxX, maxY: artMaxY, width: artMaxX - artMinX + 1, height: artMaxY - artMinY + 1, cx: artSumX / artArea, cy: artSumY / artArea }
      : null
    if (baseRegion) baseRegions.push(baseRegion)
    if (artRegion) artifactRegions.push(artRegion)
    if (baseRegion && artRegion) {
      const offsetMm = Math.hypot(artRegion.cx - baseRegion.cx, artRegion.cy - baseRegion.cy) * pxToMm
      const diagonalMm = Math.hypot(baseRegion.width, baseRegion.height) * pxToMm
      offsets.push({
        offsetMm,
        iou: bboxIoU(baseRegion, artRegion),
        diagonalMm,
        bboxMm: [baseRegion.minX, baseRegion.minY, baseRegion.maxX, baseRegion.maxY].map(v => Number((v * pxToMm).toFixed(1))),
        baseArea: baseRegion.area,
        artifactArea: artRegion.area,
      })
      matchedBaseRegions.push(baseRegion)
    } else if (baseRegion) {
      missingAreaPx += baseRegion.area
      missingBaseRegions.push(baseRegion)
    } else if (artRegion) {
      addedAreaPx += artRegion.area
      addedArtifactRegions.push(artRegion)
    }
  }

  const sorted = offsets.map(x => x.offsetMm).sort((a, b) => a - b)
  const maxOffsetMm = sorted.length ? sorted[sorted.length - 1] : 0
  const compactOffsets = offsets.filter(x => x.diagonalMm <= o.maxBlobDiagonalMm)
  const offsetViolations = compactOffsets.filter(x => x.offsetMm > o.offsetLimitMm).length
  const wideBlobs = offsets.length - compactOffsets.length
  const missingRegions = baseRegions.length - offsets.length
  const addedRegions = artifactRegions.length - offsets.length
  const verdict = offsetViolations > 0
    ? 'offsets'
    : missingRegions > 0 || addedRegions > 0 ? 'unmatched' : 'clean'

  // 并排证据图：左基线 / 中产物 / 右差异（红）+ 匹配域（绿框）+ 未匹配（蓝=丢失，品红=新增）
  const combined = new PNG({ width: width * 3, height })
  const setPx = (dst, x, y, r, g, b) => {
    const idx = (y * dst.width + x) * 4
    dst.data[idx] = r
    dst.data[idx + 1] = g
    dst.data[idx + 2] = b
    dst.data[idx + 3] = 255
  }
  const drawBox = (dst, ox, region, [r, g, b]) => {
    for (let x = region.minX; x <= region.maxX; x++) {
      setPx(dst, ox + x, region.minY, r, g, b)
      setPx(dst, ox + x, region.maxY, r, g, b)
    }
    for (let y = region.minY; y <= region.maxY; y++) {
      setPx(dst, ox + region.minX, y, r, g, b)
      setPx(dst, ox + region.maxX, y, r, g, b)
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = readPixel(imgA, x, y)
      const b = readPixel(imgB, x, y)
      setPx(combined, x, y, a[0], a[1], a[2])
      setPx(combined, width + x, y, b[0], b[1], b[2])
      if (mask[y * width + x]) setPx(combined, width * 2 + x, y, 220, 38, 38)
      else {
        const gray = Math.round(0.3 * a[0] + 0.59 * a[1] + 0.11 * a[2])
        const muted = Math.min(255, Math.round(gray * 0.35 + 165))
        setPx(combined, width * 2 + x, y, muted, muted, muted)
      }
    }
  }
  for (const region of matchedBaseRegions) drawBox(combined, width * 2, region, [22, 163, 74])
  for (const region of missingBaseRegions) drawBox(combined, width * 2, region, [37, 99, 235])
  for (const region of addedArtifactRegions) drawBox(combined, width * 2, region, [192, 38, 211])

  return {
    width,
    height,
    diffPixels,
    diffRatio: width * height > 0 ? diffPixels / (width * height) : 0,
    blobs: blobs.length,
    matched: offsets.length,
    maxOffsetMm: Number(maxOffsetMm.toFixed(3)),
    p95OffsetMm: Number(percentile(sorted, 0.95).toFixed(3)),
    medianOffsetMm: Number(percentile(sorted, 0.5).toFixed(3)),
    offsetViolations,
    wideBlobs,
    missingRegions,
    addedRegions,
    missingAreaMm2: Number((missingAreaPx * pxToMm * pxToMm).toFixed(3)),
    addedAreaMm2: Number((addedAreaPx * pxToMm * pxToMm).toFixed(3)),
    minMatchIoU: offsets.length ? Number(Math.min(...offsets.map(x => x.iou)).toFixed(3)) : null,
    topOffsets: compactOffsets
      .filter(x => x.offsetMm > o.offsetLimitMm)
      .sort((a, b) => b.offsetMm - a.offsetMm)
      .slice(0, 5)
      .map(x => ({
        offsetMm: Number(x.offsetMm.toFixed(2)),
        iou: Number(x.iou.toFixed(3)),
        bboxMm: x.bboxMm,
        baseArea: x.baseArea,
        artifactArea: x.artifactArea,
      })),
    missingBoxes: missingBaseRegions
      .slice()
      .sort((a, b) => b.area - a.area)
      .slice(0, 3)
      .map(r => ({
        bboxMm: [r.minX, r.minY, r.maxX, r.maxY].map(v => Number((v * pxToMm).toFixed(1))),
        areaMm2: Number((r.area * pxToMm * pxToMm).toFixed(2)),
      })),
    addedBoxes: addedArtifactRegions
      .slice()
      .sort((a, b) => b.area - a.area)
      .slice(0, 3)
      .map(r => ({
        bboxMm: [r.minX, r.minY, r.maxX, r.maxY].map(v => Number((v * pxToMm).toFixed(1))),
        areaMm2: Number((r.area * pxToMm * pxToMm).toFixed(2)),
      })),
    verdict,
    sideBySidePng: PNG.sync.write(combined),
  }
}
