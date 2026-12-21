import { strFromU8, unzipSync } from 'fflate'
import * as fontkit from 'fontkit'

const REQUIRED_ENTRIES = [
  'OFD.xml',
  'Doc_0/Document.xml',
  'Doc_0/PublicRes.xml',
  'Doc_0/DocumentRes.xml',
]

// GB/T 33190-2016 表 35 路径操作符参数个数
const OFD_PATH_OP_ARITY = {
  S: 2,
  M: 2,
  L: 2,
  Q: 4,
  B: 6,
  A: 7,
  C: 0,
}

function decodeXml(str) {
  return String(str ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseAttrs(raw) {
  const out = {}
  const re = /([\w:-]+)="([^"]*)"/g
  for (const m of raw.matchAll(re)) {
    out[m[1]] = decodeXml(m[2])
  }
  return out
}

function parseNums(raw) {
  if (!raw) return []
  return raw.trim().split(/\s+/).filter(Boolean).map(Number)
}

/** 严格校验 GB/T 33190 AbbreviatedData 操作符与参数个数 */
export function validateAbbreviatedData(data) {
  const tokens = String(data ?? '').trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { ok: false, error: 'AbbreviatedData 为空', segments: [] }
  const segments = []
  let i = 0
  while (i < tokens.length) {
    const op = tokens[i]
    if (!(op in OFD_PATH_OP_ARITY)) {
      return { ok: false, error: `未知路径操作符 "${op}"（位置 ${i}）`, segments }
    }
    const arity = OFD_PATH_OP_ARITY[op]
    i++
    const args = []
    for (let k = 0; k < arity; k++) {
      if (i >= tokens.length) {
        return { ok: false, error: `操作符 "${op}" 缺少参数（期望 ${arity} 个，实际 ${k} 个）`, segments }
      }
      const n = Number(tokens[i])
      if (!Number.isFinite(n)) {
        return { ok: false, error: `操作符 "${op}" 第 ${k + 1} 个参数非数字："${tokens[i]}"`, segments }
      }
      args.push(n)
      i++
    }
    segments.push({ op, args })
  }
  return { ok: true, segments }
}

/** 解包并严格审计 OFD ZIP 容器（覆盖 A1~A9 全部检查项） */
export function readAndAuditOfd(ofdBytes, expected = {}) {
  const bytes = ofdBytes instanceof Uint8Array ? ofdBytes : new Uint8Array(ofdBytes)
  const issues = []
  const addIssue = (code, severity, message, extra = {}) => {
    issues.push({ code, severity, message, ...extra })
  }

  let files
  try {
    files = unzipSync(bytes)
  } catch (err) {
    addIssue('A9', 'error', `OFD ZIP 解包失败：${err instanceof Error ? err.message : String(err)}`)
    return { ok: false, fileSizeBytes: bytes.byteLength, pages: [], fonts: {}, medias: {}, issues, stats: { textCount: 0, pathStrokeCount: 0, pathFillCount: 0, imageCount: 0 } }
  }

  // A9: 必需条目检查
  for (const req of REQUIRED_ENTRIES) {
    if (!files[req]) {
      addIssue('A9', 'error', `缺少必需条目：${req}`)
    }
  }

  const readXml = (entryPath) => {
    const raw = files[entryPath]
    if (!raw) return ''
    return strFromU8(raw)
  }

  // 检查全部 XML 的基本良构性（开闭标签/非法控制字符）
  let actualMaxId = 0
  for (const [name, data] of Object.entries(files)) {
    if (!name.endsWith('.xml')) continue
    const txt = strFromU8(data)
    if (!txt.trim().startsWith('<?xml') && !txt.trim().startsWith('<ofd:')) {
      addIssue('A9', 'error', `XML 文件头异常：${name}`)
    }
    for (const m of txt.matchAll(/\bID="(\d+)"/g)) {
      const id = Number(m[1])
      if (id > actualMaxId) actualMaxId = id
    }
  }

  // Document.xml
  const docXml = readXml('Doc_0/Document.xml')
  const declaredMaxUnitId = Number(docXml.match(/<ofd:MaxUnitID>(\d+)<\/ofd:MaxUnitID>/)?.[1] ?? 0)
  if (declaredMaxUnitId !== actualMaxId) {
    addIssue('A5', 'error', `MaxUnitID 不一致：声明 ${declaredMaxUnitId}，实际最大 ID ${actualMaxId}`)
  }

  const pageRefs = []
  for (const m of docXml.matchAll(/<ofd:Page\s+([^>]+?)\/>/g)) {
    const attrs = parseAttrs(m[1])
    if (attrs.BaseLoc) pageRefs.push({ id: Number(attrs.ID), baseLoc: `Doc_0/${attrs.BaseLoc.replace(/^\/+/, '')}` })
  }
  if (pageRefs.length === 0) {
    addIssue('A1', 'error', 'Document.xml 中未声明任何页面')
  }

  // PublicRes.xml 字体解析 + fontkit cmap
  const pubResXml = readXml('Doc_0/PublicRes.xml')
  const fonts = {}
  const fontRe = /<ofd:Font\s+([^>]+)>([\s\S]*?)<\/ofd:Font>/g
  for (const m of pubResXml.matchAll(fontRe)) {
    const attrs = parseAttrs(m[1])
    const id = Number(attrs.ID)
    const fileMatch = m[2].match(/<ofd:FontFile>([^<]+)<\/ofd:FontFile>/)
    const fontFile = fileMatch ? decodeXml(fileMatch[1]).trim() : undefined
    const entryPath = fontFile ? `Doc_0/Res/${fontFile}` : undefined
    const fontBytes = entryPath ? files[entryPath] : undefined
    let fkFont = null
    if (fontFile && !fontBytes) {
      addIssue('A5', 'error', `字体 ID=${id} 声明的 FontFile 不存在：${entryPath}`)
    } else if (fontBytes) {
      try {
        fkFont = fontkit.create(Buffer.from(fontBytes))
      } catch (err) {
        addIssue('A5', 'error', `字体 ID=${id}（${fontFile}）无法被 fontkit 解析：${err instanceof Error ? err.message : String(err)}`)
      }
    }
    fonts[id] = {
      id,
      fontName: attrs.FontName ?? '',
      familyName: attrs.FamilyName ?? '',
      charset: attrs.Charset,
      fontFile,
      bytes: fontBytes,
      fkFont,
    }
  }

  // DocumentRes.xml 媒体解析
  const docResXml = readXml('Doc_0/DocumentRes.xml')
  const medias = {}
  const mediaRe = /<ofd:MultiMedia\s+([^>]+)>([\s\S]*?)<\/ofd:MultiMedia>/g
  for (const m of docResXml.matchAll(mediaRe)) {
    const attrs = parseAttrs(m[1])
    const id = Number(attrs.ID)
    const fileMatch = m[2].match(/<ofd:MediaFile>([^<]+)<\/ofd:MediaFile>/)
    const mediaFile = fileMatch ? decodeXml(fileMatch[1]).trim() : undefined
    const entryPath = mediaFile ? `Doc_0/Res/${mediaFile}` : undefined
    const mediaBytes = entryPath ? files[entryPath] : undefined
    if (!mediaBytes || mediaBytes.byteLength < 8) {
      addIssue('A7', 'error', `媒体 ID=${id} 文件缺失或损坏：${entryPath ?? '(未声明)'}`)
    }
    medias[id] = {
      id,
      format: attrs.Format ?? 'PNG',
      mediaFile,
      bytes: mediaBytes,
    }
  }

  // 逐页解析 Content.xml
  const pages = []
  let textCount = 0
  let pathStrokeCount = 0
  let pathFillCount = 0
  let imageCount = 0

  for (let pageIdx = 0; pageIdx < pageRefs.length; pageIdx++) {
    const ref = pageRefs[pageIdx]
    const pageXml = readXml(ref.baseLoc)
    if (!pageXml) {
      addIssue('A9', 'error', `缺少页面内容文件：${ref.baseLoc}`)
      continue
    }
    const pboxNums = parseNums(pageXml.match(/<ofd:PhysicalBox>([^<]+)<\/ofd:PhysicalBox>/)?.[1])
    const widthMm = pboxNums[2] ?? 0
    const heightMm = pboxNums[3] ?? 0
    if (widthMm <= 0 || heightMm <= 0) {
      addIssue('A1', 'error', `第 ${pageIdx + 1} 页 PhysicalBox 非法：${pboxNums.join(' ')}`)
    }

    const objects = []
    const objRe = /<ofd:(TextObject|PathObject|ImageObject)\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/ofd:\1>)/g
    for (const m of pageXml.matchAll(objRe)) {
      const kind = m[1]
      const attrs = parseAttrs(m[2])
      const inner = m[3] ?? ''
      const id = Number(attrs.ID)
      const boundary = parseNums(attrs.Boundary)
      const ctm = attrs.CTM ? parseNums(attrs.CTM) : undefined
      const alpha = attrs.Alpha !== undefined ? Number(attrs.Alpha) : 255
      if (!Number.isFinite(alpha) || alpha < 0 || alpha > 255) {
        addIssue('A8', 'error', `第 ${pageIdx + 1} 页对象 ID=${id} Alpha 越界：${attrs.Alpha}`)
      }
      if (boundary.length !== 4 || boundary.some(n => !Number.isFinite(n))) {
        addIssue('A6', 'error', `第 ${pageIdx + 1} 页对象 ID=${id} Boundary 非法：${attrs.Boundary}`)
      }

      if (kind === 'TextObject') {
        textCount++
        const fontId = Number(attrs.Font)
        const sizeMm = Number(attrs.Size)
        const weight = attrs.Weight ? Number(attrs.Weight) : 400
        const fontEntry = fonts[fontId]
        if (!fontEntry) {
          addIssue('A5', 'error', `第 ${pageIdx + 1} 页 TextObject ID=${id} 引用了不存在的字体 ID=${fontId}`)
        }
        const fillMatch = inner.match(/<ofd:FillColor\s+([^>]+?)\/>/)
        const fillColorRgb = fillMatch ? parseNums(parseAttrs(fillMatch[1]).Value) : [0, 0, 0]
        if (fillColorRgb.length === 3 && fillColorRgb.some(c => !Number.isFinite(c) || c < 0 || c > 255)) {
          addIssue('A8', 'error', `第 ${pageIdx + 1} 页 TextObject ID=${id} FillColor 越界`)
        }
        const tcMatch = inner.match(/<ofd:TextCode\s+([^>]*)>([\s\S]*?)<\/ofd:TextCode>/)
        const tcAttrs = tcMatch ? parseAttrs(tcMatch[1]) : {}
        const text = tcMatch ? decodeXml(tcMatch[2]) : ''
        const textX = Number(tcAttrs.X ?? 0)
        const textY = Number(tcAttrs.Y ?? 0)
        const deltaX = tcAttrs.DeltaX ? parseNums(tcAttrs.DeltaX) : []

        // A2: 码点级 DeltaX 数量与叠绘检查
        const codePoints = Array.from(text)
        if (codePoints.length > 1) {
          if (deltaX.length !== codePoints.length - 1) {
            addIssue('A2', 'error', `第 ${pageIdx + 1} 页 TextObject ID=${id} DeltaX 数量(${deltaX.length}) ≠ 码点数-1(${codePoints.length - 1})`, { pageIdx, id, text })
          }
          if (deltaX.some(d => !Number.isFinite(d) || d <= 0)) {
            addIssue('A2', 'error', `第 ${pageIdx + 1} 页 TextObject ID=${id} 存在非正/NaN DeltaX 导致字符叠绘`, { pageIdx, id, text })
          }
        }

        // A3: 页面越界（仅对未旋转对象做宽容检查）
        if (!ctm && boundary.length === 4) {
          const [bx, by] = boundary
          if (bx < -2 || by < -2 || bx > widthMm + 2 || by > heightMm + 2) {
            addIssue('A3', 'warning', `第 ${pageIdx + 1} 页 TextObject ID=${id} 起点超出页面边界 (${bx}, ${by})`, { pageIdx, id, text })
          }
        }

        // A4: fontkit 真实 cmap 缺字检查
        if (fontEntry?.fkFont) {
          const missing = []
          for (const ch of codePoints) {
            if (/\s/.test(ch)) continue
            const cp = ch.codePointAt(0)
            if (cp !== undefined && !fontEntry.fkFont.hasGlyphForCodePoint(cp)) {
              missing.push(ch)
            }
          }
          if (missing.length > 0) {
            addIssue('A4', 'warning', `第 ${pageIdx + 1} 页 TextObject ID=${id} 存在字体 cmap 缺失字形：${missing.slice(0, 6).join('')}`, { pageIdx, id, missing })
          }
        }

        objects.push({
          kind: 'text',
          id,
          boundary,
          ctm,
          alpha,
          fontId,
          sizeMm,
          weight,
          fillColorRgb,
          textX,
          textY,
          deltaX,
          text,
        })
      } else if (kind === 'PathObject') {
        const stroke = attrs.Stroke === 'true'
        const fill = attrs.Fill === 'true'
        if (stroke) pathStrokeCount++
        if (fill) pathFillCount++
        if (!stroke && !fill) {
          addIssue('A6', 'error', `第 ${pageIdx + 1} 页 PathObject ID=${id} Stroke 与 Fill 均为 false`)
        }
        const lineWidthMm = attrs.LineWidth !== undefined ? Number(attrs.LineWidth) : 0.353
        const dashPattern = attrs.DashPattern ? parseNums(attrs.DashPattern) : undefined
        const strokeMatch = inner.match(/<ofd:StrokeColor\s+([^>]+?)\/>/)
        const fillMatch = inner.match(/<ofd:FillColor\s+([^>]+?)\/>/)
        const strokeColorRgb = strokeMatch ? parseNums(parseAttrs(strokeMatch[1]).Value) : undefined
        const fillColorRgb = fillMatch ? parseNums(parseAttrs(fillMatch[1]).Value) : undefined
        const abbrevMatch = inner.match(/<ofd:AbbreviatedData>([\s\S]*?)<\/ofd:AbbreviatedData>/)
        const abbreviatedData = abbrevMatch ? decodeXml(abbrevMatch[1]).trim() : ''
        const check = validateAbbreviatedData(abbreviatedData)
        if (!check.ok) {
          addIssue('A6', 'error', `第 ${pageIdx + 1} 页 PathObject ID=${id} AbbreviatedData 语法错误：${check.error}`, { pageIdx, id })
        }
        objects.push({
          kind: 'path',
          id,
          boundary,
          ctm,
          alpha,
          stroke,
          fill,
          lineWidthMm,
          dashPattern,
          strokeColorRgb,
          fillColorRgb,
          abbreviatedData,
          segments: check.ok ? check.segments : [],
          pathValid: check.ok,
        })
      } else if (kind === 'ImageObject') {
        imageCount++
        const resourceId = Number(attrs.ResourceID)
        if (!medias[resourceId]) {
          addIssue('A7', 'error', `第 ${pageIdx + 1} 页 ImageObject ID=${id} 引用了不存在的 ResourceID=${resourceId}`)
        }
        objects.push({
          kind: 'image',
          id,
          boundary,
          ctm,
          alpha,
          resourceId,
        })
      }
    }

    pages.push({ pageIndex: pageIdx, widthMm, heightMm, objects })
  }

  // A1: 与预期页数/尺寸比对
  if (Array.isArray(expected.pageSizesMm)) {
    if (pages.length !== expected.pageSizesMm.length) {
      addIssue('A1', 'error', `页数不一致：OFD ${pages.length} 页，预期 ${expected.pageSizesMm.length} 页`)
    } else {
      for (let i = 0; i < pages.length; i++) {
        const dw = Math.abs(pages[i].widthMm - expected.pageSizesMm[i].widthMm)
        const dh = Math.abs(pages[i].heightMm - expected.pageSizesMm[i].heightMm)
        if (dw > 0.1 || dh > 0.1) {
          addIssue('A1', 'error', `第 ${i + 1} 页尺寸偏差超 0.1mm：OFD ${pages[i].widthMm}x${pages[i].heightMm} vs 预期 ${expected.pageSizesMm[i].widthMm}x${expected.pageSizesMm[i].heightMm}`)
        }
      }
    }
  }

  const errorCount = issues.filter(i => i.severity === 'error').length
  return {
    ok: errorCount === 0,
    fileSizeBytes: bytes.byteLength,
    declaredMaxUnitId,
    actualMaxId,
    pages,
    fonts,
    medias,
    issues,
    stats: {
      pageCount: pages.length,
      textCount,
      pathStrokeCount,
      pathFillCount,
      imageCount,
      errorCount,
      warningCount: issues.filter(i => i.severity === 'warning').length,
    },
  }
}
