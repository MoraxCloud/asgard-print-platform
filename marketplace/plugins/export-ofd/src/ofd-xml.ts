/**
 * GB/T 33190-2016 OFD XML 构建器。
 * OFD 天然以毫米（mm）为坐标与尺寸单位，与设计器纸型/元素坐标 1:1 映射。
 */

export const OFD_NS = 'http://www.ofdspec.org/2016'

export interface OfdFontDef {
  id: number
  fontName: string
  familyName: string
  fontFile?: string
}

export interface OfdMediaDef {
  id: number
  format: 'PNG' | 'JPG'
  mediaFile: string
  /** 图片像素尺寸（读不出时为 undefined，绘制时退化为铺满）。 */
  widthPx?: number
  heightPx?: number
}

export interface OfdTextObject {
  kind: 'text'
  id: number
  boundary: [number, number, number, number]
  fontId: number
  sizeMm: number
  weight?: number
  fillColorRgb?: [number, number, number]
  textX: number
  textY: number
  text: string
  /** 相邻码点的横向步进（mm，长度 = 码点数 - 1）；缺省时阅读器按零步进绘制会字符重叠 */
  deltaX?: number[]
  /** 2D 仿射变换矩阵 [a, b, c, d, e, f]（支持旋转） */
  ctm?: [number, number, number, number, number, number]
  /** 不透明度 0~255（缺省 255） */
  alpha?: number
}

export interface OfdPathObject {
  kind: 'path'
  id: number
  boundary: [number, number, number, number]
  abbreviatedData: string
  lineWidthMm?: number
  stroke?: boolean
  fill?: boolean
  strokeColorRgb?: [number, number, number]
  fillColorRgb?: [number, number, number]
  /** 虚线模式（mm） */
  dashPatternMm?: number[]
  /** 2D 仿射变换矩阵 [a, b, c, d, e, f] */
  ctm?: [number, number, number, number, number, number]
  /** 不透明度 0~255（缺省 255） */
  alpha?: number
}

export interface OfdImageObject {
  kind: 'image'
  id: number
  boundary: [number, number, number, number]
  resourceId: number
  ctm?: [number, number, number, number, number, number]
  /** 不透明度 0~255（缺省 255） */
  alpha?: number
}

export type OfdPageObject = OfdTextObject | OfdPathObject | OfdImageObject

export interface OfdPageModel {
  id: number
  index: number
  widthMm: number
  heightMm: number
  layerId: number
  objects: OfdPageObject[]
}

export function fmtMm(v: number): string {
  const rounded = Math.round(v * 1000) / 1000
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 全角字符判定：CJK 文字、假名、全角标点与全角形式 */
function isFullWidthCharCode(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  )
}

/**
 * 没有字符级布局测量时的步进估算：按 Unicode 码点切分，全角按 1 em、半角按 0.5 em。
 * 浏览器路径始终使用 Range 实测步进，这里的近似只为避免 OFD 阅读器把多字符按零步进叠在一起。
 */
export function estimateCharAdvancesMm(text: string, sizeMm: number): number[] | undefined {
  const codePoints = Array.from(text)
  if (codePoints.length < 2) return undefined
  const advances: number[] = []
  for (let i = 0; i < codePoints.length - 1; i++) {
    const cp = codePoints[i]!.codePointAt(0) ?? 0
    advances.push(isFullWidthCharCode(cp) || cp > 0xffff ? sizeMm : sizeMm * 0.5)
  }
  return advances
}

/** 生成圆角矩形的 GB/T 33190 AbbreviatedData（三次贝塞尔 B + 闭合 C） */
export function buildRoundedRectAbbreviatedData(w: number, h: number, radiusMm: number): string {
  const r = Math.min(Math.max(0, radiusMm), w / 2, h / 2)
  if (r <= 0.05) {
    return `M 0 0 L ${fmtMm(w)} 0 L ${fmtMm(w)} ${fmtMm(h)} L 0 ${fmtMm(h)} C`
  }
  // 标准圆弧三次贝塞尔控制点系数 k = 4*(sqrt(2)-1)/3 ≈ 0.55228475
  const k = r * 0.55228475
  return [
    `M ${fmtMm(r)} 0`,
    `L ${fmtMm(w - r)} 0`,
    `B ${fmtMm(w - r + k)} 0 ${fmtMm(w)} ${fmtMm(r - k)} ${fmtMm(w)} ${fmtMm(r)}`,
    `L ${fmtMm(w)} ${fmtMm(h - r)}`,
    `B ${fmtMm(w)} ${fmtMm(h - r + k)} ${fmtMm(w - r + k)} ${fmtMm(h)} ${fmtMm(w - r)} ${fmtMm(h)}`,
    `L ${fmtMm(r)} ${fmtMm(h)}`,
    `B ${fmtMm(r - k)} ${fmtMm(h)} 0 ${fmtMm(h - r + k)} 0 ${fmtMm(h - r)}`,
    `L 0 ${fmtMm(r)}`,
    `B 0 ${fmtMm(r - k)} ${fmtMm(r - k)} 0 ${fmtMm(r)} 0`,
    'C',
  ].join(' ')
}

/** 构造绕局部盒子中心顺时针旋转 angleDeg 的 OFD 2D 仿射 CTM [a, b, c, d, e, f] */
export function buildCenterRotationCtm(
  angleDeg: number,
  widthMm: number,
  heightMm: number,
): [number, number, number, number, number, number] | undefined {
  const norm = ((angleDeg % 360) + 360) % 360
  if (norm < 0.01 || Math.abs(norm - 360) < 0.01) return undefined
  const rad = (norm * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = widthMm / 2
  const cy = heightMm / 2
  const e = cx - cos * cx + sin * cy
  const f = cy - sin * cx - cos * cy
  return [cos, sin, -sin, cos, e, f]
}

/**
 * 出纸转子：把设计稿坐标系中的对象外接框旋到出纸页面。
 * 设计稿 (x,y) → 出纸：90° (Hd-y, x)、180° (Wd-x, Hd-y)、270° (y, Wd-x)。
 * 返回值的外接框为旋转后的轴对齐盒，CTM 把对象局部坐标映射到该盒（相对盒原点）。
 */
export function buildRotorObjectTransform(
  boundary: readonly [number, number, number, number],
  angle: 90 | 180 | 270,
  designWidthMm: number,
  designHeightMm: number,
): { boundary: [number, number, number, number]; ctm: [number, number, number, number, number, number] } {
  const [x, y, w, h] = boundary
  if (angle === 90) {
    return { boundary: [designHeightMm - y - h, x, h, w], ctm: [0, 1, -1, 0, h, 0] }
  }
  if (angle === 180) {
    return { boundary: [designWidthMm - x - w, designHeightMm - y - h, w, h], ctm: [-1, 0, 0, -1, w, h] }
  }
  return { boundary: [y, designWidthMm - x - w, h, w], ctm: [0, -1, 1, 0, 0, w] }
}

/** 复合两个 OFD CTM：先应用 inner，再应用 outer。 */
export function composeOfdCtm(
  outer: readonly [number, number, number, number, number, number],
  inner: readonly [number, number, number, number, number, number],
): [number, number, number, number, number, number] {
  const [a1, b1, c1, d1, e1, f1] = outer
  const [a2, b2, c2, d2, e2, f2] = inner
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ]
}

export function parseCssColorToRgb(color?: string): [number, number, number] | undefined {
  if (!color) return undefined
  const c = color.trim().toLowerCase()
  if (c === 'none' || c === 'transparent') return undefined
  if (c === 'black') return [0, 0, 0]
  if (c === 'white') return [255, 255, 255]
  const hex = c.startsWith('#') ? c.slice(1) : ''
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return [
      parseInt(hex[0]! + hex[0]!, 16),
      parseInt(hex[1]! + hex[1]!, 16),
      parseInt(hex[2]! + hex[2]!, 16),
    ]
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ]
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])]
  }
  return undefined
}

export function buildOfdRootXml(meta: {
  docId: string
  title?: string
  author?: string
  creator: string
  creationDate: string
  hasSignatures: boolean
}): string {
  const sigLine = meta.hasSignatures
    ? `\n    <ofd:Signatures>Doc_0/Signs/Signatures.xml</ofd:Signatures>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:OFD xmlns:ofd="${OFD_NS}" Version="1.1" DocType="OFD">
  <ofd:DocBody>
    <ofd:DocInfo>
      <ofd:DocID>${escapeXml(meta.docId)}</ofd:DocID>
      <ofd:Title>${escapeXml(meta.title || 'OFD Document')}</ofd:Title>
      <ofd:Author>${escapeXml(meta.author || 'worm-print-platform')}</ofd:Author>
      <ofd:Creator>${escapeXml(meta.creator)}</ofd:Creator>
      <ofd:CreationDate>${escapeXml(meta.creationDate)}</ofd:CreationDate>
    </ofd:DocInfo>
    <ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot>${sigLine}
  </ofd:DocBody>
</ofd:OFD>
`
}

export function buildDocumentXml(
  maxUnitId: number,
  defaultWidthMm: number,
  defaultHeightMm: number,
  pages: readonly OfdPageModel[],
): string {
  // CommonData.PageArea 是文档公共页面区域；混纸型时取最大宽高，确保能容纳所有逐页 PhysicalBox。
  const pageAreaWidthMm = pages.reduce((max, page) => Math.max(max, page.widthMm), defaultWidthMm)
  const pageAreaHeightMm = pages.reduce((max, page) => Math.max(max, page.heightMm), defaultHeightMm)
  const pageLines = pages
    .map(p => `    <ofd:Page ID="${p.id}" BaseLoc="Pages/Page_${p.index}/Content.xml"/>`)
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Document xmlns:ofd="${OFD_NS}">
  <ofd:CommonData>
    <ofd:MaxUnitID>${maxUnitId}</ofd:MaxUnitID>
    <ofd:PageArea>
      <ofd:PhysicalBox>0 0 ${fmtMm(pageAreaWidthMm)} ${fmtMm(pageAreaHeightMm)}</ofd:PhysicalBox>
    </ofd:PageArea>
    <ofd:PublicRes>PublicRes.xml</ofd:PublicRes>
    <ofd:DocumentRes>DocumentRes.xml</ofd:DocumentRes>
  </ofd:CommonData>
  <ofd:Pages>
${pageLines}
  </ofd:Pages>
</ofd:Document>
`
}

export function buildPublicResXml(fonts: readonly OfdFontDef[]): string {
  const fontLines = fonts.map(f => {
    const fileTag = f.fontFile ? `\n      <ofd:FontFile>${escapeXml(f.fontFile)}</ofd:FontFile>\n    ` : ''
    return `    <ofd:Font ID="${f.id}" FontName="${escapeXml(f.fontName)}" FamilyName="${escapeXml(f.familyName)}" Charset="unicode">${fileTag}</ofd:Font>`
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="${OFD_NS}" BaseLoc="Res">
  <ofd:Fonts>
${fontLines}
  </ofd:Fonts>
</ofd:Res>
`
}

export function buildDocumentResXml(medias: readonly OfdMediaDef[]): string {
  const mediaLines = medias.map(m =>
    `    <ofd:MultiMedia ID="${m.id}" Type="Image" Format="${m.format}">\n      <ofd:MediaFile>${escapeXml(m.mediaFile)}</ofd:MediaFile>\n    </ofd:MultiMedia>`,
  ).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="${OFD_NS}" BaseLoc="Res">
  <ofd:MultiMedias>
${mediaLines}
  </ofd:MultiMedias>
</ofd:Res>
`
}

export function buildSignaturesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Signatures xmlns:ofd="${OFD_NS}">
  <ofd:MaxSignId>0</ofd:MaxSignId>
</ofd:Signatures>
`
}

function serializePageObject(obj: OfdPageObject): string {
  const boundary = obj.boundary.map(fmtMm).join(' ')
  const alphaAttr = obj.alpha !== undefined && obj.alpha >= 0 && obj.alpha < 255
    ? ` Alpha="${Math.round(obj.alpha)}"`
    : ''
  const ctmAttr = obj.ctm ? ` CTM="${obj.ctm.map(fmtMm).join(' ')}"` : ''

  if (obj.kind === 'text') {
    const weightAttr = obj.weight && obj.weight !== 400 ? ` Weight="${obj.weight}"` : ''
    const fillTag = obj.fillColorRgb
      ? `\n        <ofd:FillColor Value="${obj.fillColorRgb.join(' ')}"/>`
      : ''
    const deltaAttr = obj.deltaX && obj.deltaX.length > 0
      ? ` DeltaX="${obj.deltaX.map(fmtMm).join(' ')}"`
      : ''
    return `      <ofd:TextObject ID="${obj.id}" Boundary="${boundary}" Font="${obj.fontId}" Size="${fmtMm(obj.sizeMm)}"${weightAttr}${ctmAttr}${alphaAttr}>${fillTag}
        <ofd:TextCode X="${fmtMm(obj.textX)}" Y="${fmtMm(obj.textY)}"${deltaAttr}>${escapeXml(obj.text)}</ofd:TextCode>
      </ofd:TextObject>`
  }
  if (obj.kind === 'path') {
    const strokeAttr = obj.stroke !== undefined ? ` Stroke="${obj.stroke ? 'true' : 'false'}"` : ''
    const fillAttr = obj.fill !== undefined ? ` Fill="${obj.fill ? 'true' : 'false'}"` : ''
    const lwAttr = obj.lineWidthMm !== undefined ? ` LineWidth="${fmtMm(obj.lineWidthMm)}"` : ''
    const dashAttr = obj.dashPatternMm && obj.dashPatternMm.length > 0
      ? ` DashPattern="${obj.dashPatternMm.map(fmtMm).join(' ')}"`
      : ''
    const strokeTag = obj.strokeColorRgb
      ? `\n        <ofd:StrokeColor Value="${obj.strokeColorRgb.join(' ')}"/>`
      : ''
    const fillTag = obj.fillColorRgb
      ? `\n        <ofd:FillColor Value="${obj.fillColorRgb.join(' ')}"/>`
      : ''
    return `      <ofd:PathObject ID="${obj.id}" Boundary="${boundary}"${strokeAttr}${fillAttr}${lwAttr}${dashAttr}${ctmAttr}${alphaAttr}>${strokeTag}${fillTag}
        <ofd:AbbreviatedData>${escapeXml(obj.abbreviatedData)}</ofd:AbbreviatedData>
      </ofd:PathObject>`
  }
  return `      <ofd:ImageObject ID="${obj.id}" Boundary="${boundary}" ResourceID="${obj.resourceId}"${ctmAttr}${alphaAttr}/>`
}

export function buildPageContentXml(page: OfdPageModel): string {
  const objectLines = page.objects.map(serializePageObject).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Page xmlns:ofd="${OFD_NS}">
  <ofd:Area>
    <ofd:PhysicalBox>0 0 ${fmtMm(page.widthMm)} ${fmtMm(page.heightMm)}</ofd:PhysicalBox>
  </ofd:Area>
  <ofd:Content>
    <ofd:Layer ID="${page.layerId}" Type="Body">
${objectLines}
    </ofd:Layer>
  </ofd:Content>
</ofd:Page>
`
}
