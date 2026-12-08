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
}

export interface OfdImageObject {
  kind: 'image'
  id: number
  boundary: [number, number, number, number]
  resourceId: number
  ctm?: [number, number, number, number, number, number]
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
    return `    <ofd:Font ID="${f.id}" FontName="${escapeXml(f.fontName)}" FamilyName="${escapeXml(f.familyName)}">${fileTag}</ofd:Font>`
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
  if (obj.kind === 'text') {
    const weightAttr = obj.weight && obj.weight !== 400 ? ` Weight="${obj.weight}"` : ''
    const fillTag = obj.fillColorRgb
      ? `\n        <ofd:FillColor Value="${obj.fillColorRgb.join(' ')}"/>`
      : ''
    return `      <ofd:TextObject ID="${obj.id}" Boundary="${boundary}" Font="${obj.fontId}" Size="${fmtMm(obj.sizeMm)}"${weightAttr}>${fillTag}
        <ofd:TextCode X="${fmtMm(obj.textX)}" Y="${fmtMm(obj.textY)}">${escapeXml(obj.text)}</ofd:TextCode>
      </ofd:TextObject>`
  }
  if (obj.kind === 'path') {
    const strokeAttr = obj.stroke !== undefined ? ` Stroke="${obj.stroke ? 'true' : 'false'}"` : ''
    const fillAttr = obj.fill !== undefined ? ` Fill="${obj.fill ? 'true' : 'false'}"` : ''
    const lwAttr = obj.lineWidthMm !== undefined ? ` LineWidth="${fmtMm(obj.lineWidthMm)}"` : ''
    const strokeTag = obj.strokeColorRgb
      ? `\n        <ofd:StrokeColor Value="${obj.strokeColorRgb.join(' ')}"/>`
      : ''
    const fillTag = obj.fillColorRgb
      ? `\n        <ofd:FillColor Value="${obj.fillColorRgb.join(' ')}"/>`
      : ''
    return `      <ofd:PathObject ID="${obj.id}" Boundary="${boundary}"${strokeAttr}${fillAttr}${lwAttr}>${strokeTag}${fillTag}
        <ofd:AbbreviatedData>${escapeXml(obj.abbreviatedData)}</ofd:AbbreviatedData>
      </ofd:PathObject>`
  }
  const ctmAttr = obj.ctm ? ` CTM="${obj.ctm.map(fmtMm).join(' ')}"` : ''
  return `      <ofd:ImageObject ID="${obj.id}" Boundary="${boundary}" ResourceID="${obj.resourceId}"${ctmAttr}/>`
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
