/**
 * 零依赖轻量 TrueType / OpenType `cmap` 表解析器（支持 Format 4 BMP 与 Format 12 全 Unicode）。
 * 浏览器与 Node 通用，用于在 OFD 导出阶段基于真实嵌入字体字节检查字形覆盖，避免漏检缺字。
 */

export interface TtfCmapChecker {
  hasCodePoint(cp: number): boolean
}

interface CmapRange {
  start: number
  end: number
}

function findInRanges(ranges: readonly CmapRange[], cp: number): boolean {
  let lo = 0
  let hi = ranges.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const r = ranges[mid]!
    if (cp < r.start) hi = mid - 1
    else if (cp > r.end) lo = mid + 1
    else return true
  }
  return false
}

function parseFormat12(view: DataView, tableOffset: number): TtfCmapChecker | null {
  if (tableOffset + 16 > view.byteLength) return null
  const numGroups = view.getUint32(tableOffset + 12, false)
  if (tableOffset + 16 + numGroups * 12 > view.byteLength) return null
  const ranges: CmapRange[] = []
  let pos = tableOffset + 16
  for (let i = 0; i < numGroups; i++) {
    const startCharCode = view.getUint32(pos, false)
    const endCharCode = view.getUint32(pos + 4, false)
    const startGlyphId = view.getUint32(pos + 8, false)
    pos += 12
    if (startGlyphId !== 0 || endCharCode > startCharCode) {
      ranges.push({ start: startCharCode, end: endCharCode })
    }
  }
  ranges.sort((a, b) => a.start - b.start)
  return { hasCodePoint: (cp: number) => findInRanges(ranges, cp) }
}

function parseFormat4(view: DataView, tableOffset: number): TtfCmapChecker | null {
  if (tableOffset + 14 > view.byteLength) return null
  const segCountX2 = view.getUint16(tableOffset + 6, false)
  const segCount = segCountX2 >> 1
  const endCodeOffset = tableOffset + 14
  const startCodeOffset = endCodeOffset + segCountX2 + 2
  const idDeltaOffset = startCodeOffset + segCountX2
  const idRangeOffsetBase = idDeltaOffset + segCountX2
  if (idRangeOffsetBase + segCountX2 > view.byteLength) return null

  const segments: Array<{ start: number; end: number; delta: number; rangeOffset: number; rangeOffsetPos: number }> = []
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(endCodeOffset + i * 2, false)
    const start = view.getUint16(startCodeOffset + i * 2, false)
    if (start === 0xffff && end === 0xffff) continue
    const delta = view.getInt16(idDeltaOffset + i * 2, false)
    const rangeOffsetPos = idRangeOffsetBase + i * 2
    const rangeOffset = view.getUint16(rangeOffsetPos, false)
    segments.push({ start, end, delta, rangeOffset, rangeOffsetPos })
  }

  return {
    hasCodePoint(cp: number): boolean {
      if (cp < 0 || cp > 0xffff) return false
      let lo = 0
      let hi = segments.length - 1
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        const seg = segments[mid]!
        if (cp < seg.start) hi = mid - 1
        else if (cp > seg.end) lo = mid + 1
        else {
          if (seg.rangeOffset === 0) {
            return ((cp + seg.delta) & 0xffff) !== 0
          }
          const glyphAddr = seg.rangeOffsetPos + seg.rangeOffset + (cp - seg.start) * 2
          if (glyphAddr + 2 > view.byteLength) return false
          const glyphIndex = view.getUint16(glyphAddr, false)
          if (glyphIndex === 0) return false
          return ((glyphIndex + seg.delta) & 0xffff) !== 0
        }
      }
      return false
    },
  }
}

/**
 * 解析 TTF/OTF 字节中的 `cmap` 表；无法识别（如测试桩伪字节）时返回 null（不抛错）。
 */
export function parseTtfCmap(bytes: Uint8Array): TtfCmapChecker | null {
  if (!bytes || bytes.byteLength < 12) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sfntVersion = view.getUint32(0, false)
  // TrueType: 0x00010000 或 'true'(0x74727565)；OpenType CFF: 'OTTO'(0x4f54544f)
  if (sfntVersion !== 0x00010000 && sfntVersion !== 0x4f54544f && sfntVersion !== 0x74727565) {
    return null
  }
  const numTables = view.getUint16(4, false)
  if (12 + numTables * 16 > bytes.byteLength) return null

  let cmapOffset = 0
  for (let i = 0; i < numTables; i++) {
    const entry = 12 + i * 16
    const tag = view.getUint32(entry, false)
    // 'cmap' = 0x636d6170
    if (tag === 0x636d6170) {
      cmapOffset = view.getUint32(entry + 8, false)
      break
    }
  }
  if (!cmapOffset || cmapOffset + 4 > bytes.byteLength) return null

  const numSubtables = view.getUint16(cmapOffset + 2, false)
  if (cmapOffset + 4 + numSubtables * 8 > bytes.byteLength) return null

  let format12Offset = 0
  let format4Offset = 0

  for (let i = 0; i < numSubtables; i++) {
    const rec = cmapOffset + 4 + i * 8
    const platformId = view.getUint16(rec, false)
    const encodingId = view.getUint16(rec + 2, false)
    const subOffset = cmapOffset + view.getUint32(rec + 4, false)
    if (subOffset + 2 > bytes.byteLength) continue
    const format = view.getUint16(subOffset, false)
    const isUnicode = platformId === 0 || (platformId === 3 && (encodingId === 1 || encodingId === 10))
    if (!isUnicode) continue
    if (format === 12 && !format12Offset) format12Offset = subOffset
    else if (format === 4 && !format4Offset) format4Offset = subOffset
  }

  if (format12Offset) {
    const checker = parseFormat12(view, format12Offset)
    if (checker) return checker
  }
  if (format4Offset) {
    return parseFormat4(view, format4Offset)
  }
  return null
}
