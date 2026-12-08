import { strToU8, zipSync, type Zippable } from 'fflate'
import {
  bindData,
  composeContinuousHeight,
  evaluateTemplate,
  getPaperDimensions,
  isContinuousPaper,
  isMultiPageTemplate,
  pointsToMm as ptToMm,
  paginate,
  type ExportInput,
  type MultiPageTemplateData,
  type PageLayout,
  type PageSection,
  type PrintTemplateData,
  type PrintTemplateElement,
  type RenderCell,
  type RenderRow,
} from '@worm-print-platform/core'
import {
  buildDocumentResXml,
  buildDocumentXml,
  buildOfdRootXml,
  buildPageContentXml,
  buildPublicResXml,
  buildSignaturesXml,
  fmtMm,
  parseCssColorToRgb,
  type OfdFontDef,
  type OfdMediaDef,
  type OfdPageModel,
  type OfdPageObject,
} from './ofd-xml.js'
import type {
  OfdExportOptions,
  OfdExportResult,
  OfdExportWarning,
  OfdFontAsset,
} from './types.js'

const OFD_MIME = 'application/ofd'

interface FontRegistryEntry {
  def: OfdFontDef
  embedded: boolean
  supportedChars?: ReadonlySet<string>
}

class OfdResourceContext {
  private nextId = 1
  readonly fonts: OfdFontDef[] = []
  readonly medias: OfdMediaDef[] = []
  readonly resFiles: Record<string, Uint8Array> = {}
  private readonly fontMap = new Map<string, FontRegistryEntry>()
  private readonly warnedGlyphKeys = new Set<string>()

  allocId(): number {
    return this.nextId++
  }

  get maxUnitId(): number {
    return this.nextId - 1
  }

  registerFont(family: string, asset?: OfdFontAsset): FontRegistryEntry {
    const clean = family.trim() || 'SimSun'
    const key = clean.toLowerCase()
    const existing = this.fontMap.get(key)
    if (existing) return existing

    const id = this.allocId()
    let fontFile: string | undefined
    if (asset?.bytes && asset.bytes.length > 0) {
      const ext = asset.format ?? 'ttf'
      fontFile = `font_${id}.${ext}`
      this.resFiles[`Doc_0/Res/${fontFile}`] = asset.bytes
    }
    const def: OfdFontDef = {
      id,
      fontName: clean,
      familyName: clean,
      fontFile,
    }
    this.fonts.push(def)
    const entry: FontRegistryEntry = {
      def,
      embedded: Boolean(fontFile),
      supportedChars: asset?.supportedChars,
    }
    this.fontMap.set(key, entry)
    return entry
  }

  addImage(bytes: Uint8Array, format: 'png' | 'jpeg'): OfdMediaDef {
    const id = this.allocId()
    const ext = format === 'jpeg' ? 'jpg' : 'png'
    const mediaFile = `img_${id}.${ext}`
    this.resFiles[`Doc_0/Res/${mediaFile}`] = bytes
    const def: OfdMediaDef = {
      id,
      format: format === 'jpeg' ? 'JPG' : 'PNG',
      mediaFile,
    }
    this.medias.push(def)
    return def
  }

  /**
   * 校验字体嵌入与字形覆盖（与 Render 离线字体策略一致：不静默替换字形，缺字必须明确告警）。
   */
  resolveFontAndCheckGlyphs(
    family: string | undefined,
    text: string,
    context: { elementId?: string; pageIndex: number },
    options: OfdExportOptions,
    emitWarning: (w: OfdExportWarning) => void,
  ): number {
    const targetFamily = family?.trim() || this.fonts[0]?.familyName || 'SimSun'
    const entry = this.registerFont(targetFamily)

    // 1. 若提供了自定义缺字检测器或字体自带 supportedChars 集合，逐字检查
    const missingChars = new Set<string>()
    if (options.fontGlyphChecker) {
      for (const ch of options.fontGlyphChecker(targetFamily, text)) {
        missingChars.add(ch)
      }
    } else if (entry.supportedChars) {
      for (const ch of text) {
        if (!/\s/.test(ch) && !entry.supportedChars.has(ch)) {
          missingChars.add(ch)
        }
      }
    }

    if (missingChars.size > 0) {
      const list = [...missingChars]
      const warnKey = `glyph:${targetFamily}:${context.pageIndex}:${list.join('')}`
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey)
        emitWarning({
          code: 'MISSING_GLYPH',
          fontFamily: targetFamily,
          missingChars: list,
          elementId: context.elementId,
          pageIndex: context.pageIndex,
          message: `字体「${targetFamily}」缺少字形（${list.slice(0, 12).join('')}），未静默替换字形`,
        })
      }
    } else if (!entry.embedded && /[^\x20-\x7E\s]/.test(text)) {
      // 非 ASCII 文本使用了未嵌入的字体文件：发明确告警提醒嵌入离线字体
      const warnKey = `unembedded:${targetFamily}:${context.pageIndex}`
      if (!this.warnedGlyphKeys.has(warnKey)) {
        this.warnedGlyphKeys.add(warnKey)
        emitWarning({
          code: 'FONT_NOT_EMBEDDED',
          fontFamily: targetFamily,
          elementId: context.elementId,
          pageIndex: context.pageIndex,
          message: `字体「${targetFamily}」未嵌入字体文件，跨端 OFD 阅读器可能出现缺字或字形漂移`,
        })
      }
    }

    return entry.def.id
  }
}

function normalizeFontAsset(raw: Uint8Array | OfdFontAsset): OfdFontAsset {
  return raw instanceof Uint8Array ? { bytes: raw, format: 'ttf' } : raw
}

function decodeDataUrlImage(src?: string): { bytes: Uint8Array; format: 'png' | 'jpeg' } | null {
  if (!src || typeof src !== 'string') return null
  const match = src.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i)
  if (!match) return null
  const format = match[1]!.toLowerCase().startsWith('jp') ? 'jpeg' : 'png'
  const b64 = match[2]!.replace(/\s+/g, '')
  const bytes = typeof Buffer !== 'undefined'
    ? new Uint8Array(Buffer.from(b64, 'base64'))
    : Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
  return { bytes, format }
}

/** 将条码/二维码 SVG 内的 <rect> 转为 OFD PathObject 矢量路径 */
function svgRectsToOfdPath(
  svg: string,
  boxW: number,
  boxH: number,
): string | null {
  if (!svg || !svg.includes('<svg')) return null
  const svgTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const vb = svgTag.match(/\bviewBox\s*=\s*["']([^"']*)["']/i)?.[1]
  let vbW = Number(svgTag.match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1] ?? 0)
  let vbH = Number(svgTag.match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1] ?? 0)
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2]! > 0 && parts[3]! > 0) {
      vbW = parts[2]!
      vbH = parts[3]!
    }
  }
  if (vbW <= 0 || vbH <= 0) return null

  const sx = boxW / vbW
  const sy = boxH / vbH
  const cmds: string[] = []
  for (const m of svg.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = m[0]
    const fill = tag.match(/\bfill\s*=\s*["']([^"']*)["']/i)?.[1]?.toLowerCase()
    if (fill === 'none' || fill === 'white' || fill === '#fff' || fill === '#ffffff') continue
    const x = Number(tag.match(/\bx\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sx
    const y = Number(tag.match(/\by\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sy
    const w = Number(tag.match(/\bwidth\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sx
    const h = Number(tag.match(/\bheight\s*=\s*["']([^"']*)["']/i)?.[1] ?? 0) * sy
    if (w <= 0 || h <= 0) continue
    cmds.push(`M ${fmtMm(x)} ${fmtMm(y)} L ${fmtMm(x + w)} ${fmtMm(y)} L ${fmtMm(x + w)} ${fmtMm(y + h)} L ${fmtMm(x)} ${fmtMm(y + h)} C`)
  }
  return cmds.length > 0 ? cmds.join(' ') : null
}

function pushTextObject(
  objects: OfdPageObject[],
  resCtx: OfdResourceContext,
  text: string,
  box: { x: number; y: number; w: number; h: number },
  style: {
    fontSizePt?: number
    fontFamily?: string
    fontWeight?: string
    color?: string
  },
  context: { elementId?: string; pageIndex: number },
  options: OfdExportOptions,
  emitWarning: (w: OfdExportWarning) => void,
): void {
  const clean = String(text ?? '')
  if (!clean) return
  const fontId = resCtx.resolveFontAndCheckGlyphs(style.fontFamily, clean, context, options, emitWarning)
  const sizeMm = Math.max(1.5, ptToMm(Number(style.fontSizePt ?? 10)))
  const weight = style.fontWeight === 'bold' || Number(style.fontWeight) >= 600 ? 700 : 400
  const fillColorRgb = parseCssColorToRgb(style.color ?? '#000000') ?? [0, 0, 0]

  const lines = clean.split(/\r?\n/)
  const lineStepMm = sizeMm * 1.25
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line) continue
    const baselineY = Math.min(box.h, sizeMm + i * lineStepMm)
    objects.push({
      kind: 'text',
      id: resCtx.allocId(),
      boundary: [box.x, box.y, box.w, box.h],
      fontId,
      sizeMm,
      weight,
      fillColorRgb,
      textX: 0.8,
      textY: baselineY,
      text: line,
    })
  }
}

function appendElementObjects(
  objects: OfdPageObject[],
  resCtx: OfdResourceContext,
  el: PrintTemplateElement,
  originXMm: number,
  originYMm: number,
  pageVars: { pageIndex: number; totalPages: number; printData: Record<string, unknown> },
  options: OfdExportOptions,
  emitWarning: (w: OfdExportWarning) => void,
): void {
  const opts = el.options ?? {}
  const elType = el.type || el.printElementType?.type || 'text'
  const x = originXMm + Number(opts.left ?? 0)
  const y = originYMm + Number(opts.top ?? 0)
  const w = Math.max(0.5, Number(opts.width ?? 40))
  const h = Math.max(0.5, Number(opts.height ?? 10))

  // 背景与边框作为矢量 PathObject
  const bg = parseCssColorToRgb(opts.backgroundColor)
  const borderWidthMm = Math.max(0, ptToMm(Number(opts.borderWidth ?? 0)))
  const borderRgb = parseCssColorToRgb(opts.borderColor ?? '#333333')
  if (bg || borderWidthMm > 0) {
    objects.push({
      kind: 'path',
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M 0 0 L ${fmtMm(w)} 0 L ${fmtMm(w)} ${fmtMm(h)} L 0 ${fmtMm(h)} C`,
      fill: Boolean(bg),
      fillColorRgb: bg,
      stroke: borderWidthMm > 0,
      strokeColorRgb: borderWidthMm > 0 ? (borderRgb ?? [51, 51, 51]) : undefined,
      lineWidthMm: borderWidthMm > 0 ? borderWidthMm : undefined,
    })
  }

  if (elType === 'hline' || elType === 'line') {
    const strokeRgb = parseCssColorToRgb(opts.borderColor ?? opts.color ?? '#000000') ?? [0, 0, 0]
    objects.push({
      kind: 'path',
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M 0 ${fmtMm(h / 2)} L ${fmtMm(w)} ${fmtMm(h / 2)}`,
      stroke: true,
      fill: false,
      strokeColorRgb: strokeRgb,
      lineWidthMm: Math.max(0.2, ptToMm(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
    })
    return
  }

  if (elType === 'vline') {
    const strokeRgb = parseCssColorToRgb(opts.borderColor ?? opts.color ?? '#000000') ?? [0, 0, 0]
    objects.push({
      kind: 'path',
      id: resCtx.allocId(),
      boundary: [x, y, w, h],
      abbreviatedData: `M ${fmtMm(w / 2)} 0 L ${fmtMm(w / 2)} ${fmtMm(h)}`,
      stroke: true,
      fill: false,
      strokeColorRgb: strokeRgb,
      lineWidthMm: Math.max(0.2, ptToMm(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
    })
    return
  }

  if (elType === 'rect') return

  if (elType === 'barcode' || elType === 'qrcode') {
    const rawVal = String(opts._renderedValue ?? opts.value ?? opts.formatter ?? '')
    const codeVal = rawVal.includes('{')
      ? evaluateTemplate(rawVal, { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages })
      : rawVal
    if (options.codeRenderer && codeVal) {
      try {
        const svg = options.codeRenderer.render(codeVal, elType, {
          barcodeType: opts.barcodeType,
          qrCodeLevel: opts.qrCodeLevel,
          targetWidthMm: w,
          targetHeightMm: h,
        })
        const pathData = svgRectsToOfdPath(svg, w, h)
        if (pathData) {
          objects.push({
            kind: 'path',
            id: resCtx.allocId(),
            boundary: [x, y, w, h],
            abbreviatedData: pathData,
            fill: true,
            stroke: false,
            fillColorRgb: [0, 0, 0],
          })
          return
        }
      } catch {
        // 降级为文本对象
      }
    }
    pushTextObject(objects, resCtx, codeVal, { x, y, w, h }, { fontSizePt: 8 }, { elementId: el.id, pageIndex: pageVars.pageIndex }, options, emitWarning)
    return
  }

  if (elType === 'image') {
    const decoded = decodeDataUrlImage(opts.src)
    if (decoded) {
      const media = resCtx.addImage(decoded.bytes, decoded.format)
      objects.push({
        kind: 'image',
        id: resCtx.allocId(),
        boundary: [x, y, w, h],
        resourceId: media.id,
        ctm: [w, 0, 0, h, 0, 0],
      })
    } else if (opts.src) {
      emitWarning({
        code: 'IMAGE_SKIPPED',
        elementId: el.id,
        pageIndex: pageVars.pageIndex,
        message: `图片元素（${el.id}）非内联 PNG/JPEG dataURL，已跳过`,
      })
    }
    return
  }

  let text = String(opts._renderedText ?? opts.formatter ?? opts.text ?? opts.title ?? '')
  if (text.includes('{')) {
    try {
      text = evaluateTemplate(text, { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages })
    } catch {
      // 保留原值
    }
  }
  pushTextObject(
    objects,
    resCtx,
    text,
    { x, y, w, h },
    {
      fontSizePt: opts.fontSize,
      fontFamily: opts.fontFamily,
      fontWeight: opts.fontWeight,
      color: opts.color,
    },
    { elementId: el.id, pageIndex: pageVars.pageIndex },
    options,
    emitWarning,
  )
}

function appendTableSliceObjects(
  objects: OfdPageObject[],
  resCtx: OfdResourceContext,
  el: PrintTemplateElement,
  section: PageSection,
  originXMm: number,
  originYMm: number,
  pageVars: { pageIndex: number; totalPages: number; printData: Record<string, unknown> },
  options: OfdExportOptions,
  emitWarning: (w: OfdExportWarning) => void,
): void {
  const allRows: RenderRow[] = Array.isArray(el.options?._renderRows)
    ? (el.options._renderRows as RenderRow[])
    : []
  if (allRows.length === 0) return

  const repeatHeaderCount = Number(el.options?._repeatHeaderCount ?? 0)
  const subtotalRows: RenderRow[] = Array.isArray(el.options?._subtotalTemplates) ? (el.options._subtotalTemplates as RenderRow[]) : []
  const footerRows: RenderRow[] = Array.isArray(el.options?._footerRows) ? (el.options._footerRows as RenderRow[]) : []
  const summaryRows: RenderRow[] = Array.isArray(el.options?._summaryRows) ? (el.options._summaryRows as RenderRow[]) : []

  const start = section.startRow ?? 0
  const end = section.endRow ?? allRows.length
  const rawRows: RenderRow[] = []
  if (section.repeatHeader && repeatHeaderCount > 0) rawRows.push(...allRows.slice(0, repeatHeaderCount))
  rawRows.push(...allRows.slice(start, end))
  if (section.subtotal) rawRows.push(...subtotalRows)
  if (section.footer) rawRows.push(...footerRows)
  if (section.summary) rawRows.push(...summaryRows)

  const ctx = { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages }
  const rows = rawRows.map(r => ({
    ...r,
    cells: r.cells.map((c): RenderCell => {
      if (!c.rawFormatter) return c
      try {
        return { ...c, content: evaluateTemplate(c.rawFormatter, ctx) }
      } catch {
        return c
      }
    }),
  }))
  if (rows.length === 0) return

  const colWidthsMm: number[] = Array.isArray(el.options?.tableColWidths) && el.options.tableColWidths.length > 0
    ? (el.options.tableColWidths as number[])
    : Array.from({ length: rows[0]!.cells.length }, () => Number(el.options?.width ?? 180) / Math.max(1, rows[0]!.cells.length))

  const tableLeftMm = originXMm + Number(el.options?.left ?? 0)
  let accY = originYMm + (section.renderTop ?? Number(el.options?.top ?? 0))
  const rowTops: number[] = []
  for (const r of rows) {
    rowTops.push(accY)
    accY += Math.max(4, Number(r.height ?? 8))
  }

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx]!
    const y = rowTops[rIdx]!
    let cellX = tableLeftMm

    for (let cIdx = 0; cIdx < row.cells.length; cIdx++) {
      const cell = row.cells[cIdx]!
      const colW = colWidthsMm[cIdx] ?? 20
      if (cell.merged) {
        cellX += colW
        continue
      }

      const colspan = Math.max(1, cell.colspan || 1)
      const rowspan = Math.max(1, cell.rowspan || 1)
      let spanW = 0
      for (let k = 0; k < colspan; k++) spanW += colWidthsMm[cIdx + k] ?? 20
      let spanH = 0
      for (let k = 0; k < rowspan && rIdx + k < rows.length; k++) {
        spanH += Math.max(4, Number(rows[rIdx + k]!.height ?? 8))
      }

      const bg = parseCssColorToRgb(cell.backgroundColor)
      const strokeRgb = parseCssColorToRgb(cell.borders?.bottom?.color ?? cell.borders?.top?.color ?? '#333333') ?? [51, 51, 51]
      const lineWidthMm = Math.max(0.18, ptToMm(Number(cell.borders?.bottom?.width ?? 0.5)))

      objects.push({
        kind: 'path',
        id: resCtx.allocId(),
        boundary: [cellX, y, spanW, spanH],
        abbreviatedData: `M 0 0 L ${fmtMm(spanW)} 0 L ${fmtMm(spanW)} ${fmtMm(spanH)} L 0 ${fmtMm(spanH)} C`,
        stroke: true,
        fill: Boolean(bg),
        strokeColorRgb: strokeRgb,
        fillColorRgb: bg,
        lineWidthMm,
      })

      if (cell.content) {
        pushTextObject(
          objects,
          resCtx,
          cell.content,
          { x: cellX, y, w: spanW, h: spanH },
          {
            fontSizePt: cell.fontSize ?? 9,
            fontFamily: cell.fontFamily,
            fontWeight: cell.fontWeight ?? (row.type === 'header' ? 'bold' : 'normal'),
            color: cell.color ?? '#000000',
          },
          { elementId: el.id, pageIndex: pageVars.pageIndex },
          options,
          emitWarning,
        )
      }

      cellX += colW
    }
  }
}

function getTemplatesList(template: PrintTemplateData | MultiPageTemplateData): PrintTemplateData[] {
  if (isMultiPageTemplate(template as unknown as MultiPageTemplateData)) {
    return (template as unknown as MultiPageTemplateData).pages
  }
  return [template as PrintTemplateData]
}

function resolveFilename(options: OfdExportOptions, template: PrintTemplateData): string {
  const base = options.filename?.trim() || template.name?.trim() || 'export'
  return base.toLowerCase().endsWith('.ofd') ? base : `${base}.ofd`
}

export async function exportToOfd(
  input: ExportInput,
  options: OfdExportOptions = {},
): Promise<OfdExportResult> {
  const warnings: OfdExportWarning[] = []
  const emitWarning = (w: OfdExportWarning): void => {
    warnings.push(w)
    options.onWarning?.(w)
  }

  const resCtx = new OfdResourceContext()
  const templates = getTemplatesList(input.template)
  const printData = input.printData ?? {}

  // 1. 预注册 options.fonts 中显式传入的字体
  for (const [family, raw] of Object.entries(options.fonts ?? {})) {
    resCtx.registerFont(family, normalizeFontAsset(raw))
  }

  // 2. 加载模板级 template.fonts 声明
  for (const decl of templates[0]?.fonts ?? []) {
    const family = decl.family?.trim()
    if (!family) continue
    const fileUrl = decl.files?.find(f => f?.url?.trim())?.url
    let bytes: Uint8Array | undefined
    if (fileUrl && options.fontLoader) {
      const loaded = await options.fontLoader(fileUrl, family)
      if (loaded) bytes = loaded
    } else if (fileUrl && typeof fetch === 'function' && /^https?:\/\/|^data:/i.test(fileUrl)) {
      try {
        const resp = await fetch(fileUrl)
        if (resp.ok) bytes = new Uint8Array(await resp.arrayBuffer())
      } catch {
        // 加载失败时由缺字/未嵌入检查分支告警
      }
    }
    resCtx.registerFont(family, bytes ? { bytes, format: fileUrl?.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf' } : undefined)
  }

  // 确保至少注册一个默认字体定义
  if (resCtx.fonts.length === 0) {
    resCtx.registerFont('SimSun')
  }

  const providedLayouts = (input.pages ?? [])
    .map(p => p.pageLayout as PageLayout | undefined)
    .filter((l): l is PageLayout => Boolean(l && Array.isArray(l.sections)))

  const plannedPages: Array<{
    bound: PrintTemplateData
    layout: PageLayout
    widthMm: number
    heightMm: number
    sourcePage?: ExportInput['pages'][number]
  }> = []

  let cursor = 0
  for (const rawTpl of templates) {
    const bound = bindData(rawTpl, printData)
    const dim = getPaperDimensions(bound)
    const measured = new Map<string, { id: string; measuredHeight: number; measuredRowHeights?: number[]; repeatHeaderHeight?: number }>()
    for (const el of bound.elements) {
      const renderRows = Array.isArray(el.options?._renderRows) ? (el.options._renderRows as RenderRow[]) : undefined
      if (renderRows && renderRows.length > 0) {
        const measuredRowHeights = renderRows.map(r => Math.max(4, Number(r.height ?? 8)))
        const repeatCount = Number(el.options?._repeatHeaderCount ?? 0)
        measured.set(el.id, {
          id: el.id,
          measuredHeight: measuredRowHeights.reduce((s, h) => s + h, 0),
          measuredRowHeights,
          repeatHeaderHeight: measuredRowHeights.slice(0, repeatCount).reduce((s, h) => s + h, 0),
        })
      } else {
        measured.set(el.id, { id: el.id, measuredHeight: Math.max(1, Number(el.options?.height ?? 10)) })
      }
    }
    const layouts = templates.length === 1 && providedLayouts.length > 0
      ? providedLayouts
      : paginate(bound, measured)

    for (const layout of layouts) {
      const sourcePage = input.pages?.[cursor]
      const widthMm = typeof sourcePage?.widthMm === 'number' && sourcePage.widthMm > 0
        ? sourcePage.widthMm
        : dim.width
      let heightMm = typeof sourcePage?.heightMm === 'number' && sourcePage.heightMm > 0
        ? sourcePage.heightMm
        : dim.height

      if (isContinuousPaper(bound) && !(typeof sourcePage?.heightMm === 'number' && sourcePage.heightMm > 0)) {
        const contentBottom = bound.elements.reduce((max, el) => {
          return Math.max(max, Number(el.options?.top ?? 0) + Number(el.options?.height ?? 10))
        }, 20)
        heightMm = composeContinuousHeight(bound, contentBottom)
      }

      plannedPages.push({ bound, layout, widthMm, heightMm, sourcePage })
      cursor++
    }
  }

  const totalPages = plannedPages.length
  const useBitmapMode = options.renderMode === 'bitmap' || options.fallbackToBitmap === true
  const ofdPages: OfdPageModel[] = []
  const pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []

  for (let i = 0; i < plannedPages.length; i++) {
    const { bound, layout, widthMm, heightMm, sourcePage } = plannedPages[i]!
    const pageIndex = i + 1
    const pageId = resCtx.allocId()
    const layerId = resCtx.allocId()
    const objects: OfdPageObject[] = []
    pageSizesMm.push({ widthMm, heightMm })

    let renderedAsBitmap = false
    if (useBitmapMode) {
      const bitmap = options.renderPageToBitmap
        ? await options.renderPageToBitmap(
            sourcePage ?? { html: '', widthMm, heightMm },
            { pageIndex, widthMm, heightMm },
          )
        : null

      if (bitmap && bitmap.bytes.length > 0) {
        const media = resCtx.addImage(bitmap.bytes, bitmap.format)
        objects.push({
          kind: 'image',
          id: resCtx.allocId(),
          boundary: [0, 0, widthMm, heightMm],
          resourceId: media.id,
          ctm: [widthMm, 0, 0, heightMm, 0, 0],
        })
        renderedAsBitmap = true
        emitWarning({
          code: 'BITMAP_FALLBACK_USED',
          pageIndex,
          message: `第 ${pageIndex} 页已启用整页位图回退模式输出`,
        })
      } else {
        emitWarning({
          code: 'BITMAP_RENDER_MISSING',
          pageIndex,
          message: `第 ${pageIndex} 页启用了整页位图模式，但未提供有效位图输出，已回退矢量模式`,
        })
      }
    }

    if (!renderedAsBitmap) {
      const margins = bound.margins ?? { top: 10, right: 10, bottom: 10, left: 10 }
      const headerHeightMm = Number(bound.header?.height ?? 0)
      const footerHeightMm = Number(bound.footer?.height ?? 0)
      const bodyOriginYMm = margins.top + headerHeightMm
      const footerOriginYMm = heightMm - margins.bottom - footerHeightMm
      const pageVars = { pageIndex, totalPages, printData }

      for (const hEl of bound.header?.elements ?? []) {
        appendElementObjects(objects, resCtx, hEl, margins.left, margins.top, pageVars, options, emitWarning)
      }

      const elMap = new Map<string, PrintTemplateElement>()
      for (const el of bound.elements) elMap.set(el.id, el)

      for (const section of layout.sections) {
        const el = elMap.get(section.elementId)
        if (!el) continue
        const isTable = el.type === 'table' || el.printElementType?.type === 'table'
        if (isTable) {
          appendTableSliceObjects(objects, resCtx, el, section, margins.left, bodyOriginYMm, pageVars, options, emitWarning)
        } else {
          const override = section.renderTop !== undefined
            ? { ...el, options: { ...el.options, top: section.renderTop } }
            : el
          appendElementObjects(objects, resCtx, override, margins.left, bodyOriginYMm, pageVars, options, emitWarning)
        }
      }

      for (const fEl of bound.footer?.elements ?? []) {
        appendElementObjects(objects, resCtx, fEl, margins.left, footerOriginYMm, pageVars, options, emitWarning)
      }
    }

    ofdPages.push({
      id: pageId,
      index: i,
      widthMm,
      heightMm,
      layerId,
      objects,
    })
  }

  const defaultW = ofdPages[0]?.widthMm ?? 210
  const defaultH = ofdPages[0]?.heightMm ?? 297
  const includeSigns = options.includeSignaturesManifest !== false
  const today = new Date().toISOString().slice(0, 10)
  const docId = `worm-${Date.now().toString(16)}`

  const zipEntries: Zippable = {
    'OFD.xml': strToU8(buildOfdRootXml({
      docId,
      title: options.title ?? templates[0]?.name,
      author: options.author,
      creator: options.creator ?? 'worm-print-platform/plugin-export-ofd',
      creationDate: today,
      hasSignatures: includeSigns,
    })),
    'Doc_0/Document.xml': strToU8(buildDocumentXml(resCtx.maxUnitId, defaultW, defaultH, ofdPages)),
    'Doc_0/PublicRes.xml': strToU8(buildPublicResXml(resCtx.fonts)),
    'Doc_0/DocumentRes.xml': strToU8(buildDocumentResXml(resCtx.medias)),
    ...resCtx.resFiles,
  }

  if (includeSigns) {
    zipEntries['Doc_0/Signs/Signatures.xml'] = strToU8(buildSignaturesXml())
  }

  for (const page of ofdPages) {
    zipEntries[`Doc_0/Pages/Page_${page.index}/Content.xml`] = strToU8(buildPageContentXml(page))
  }

  const zipped = zipSync(zipEntries, { level: 6 })
  const blob = new Blob([new Uint8Array(zipped)], { type: OFD_MIME })
  const filename = resolveFilename(options, templates[0]!)

  return {
    filename,
    blob,
    pageCount: ofdPages.length,
    pageSizesMm,
    warnings,
  }
}
