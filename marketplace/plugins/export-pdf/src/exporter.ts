import { PDFDocument, rgb, type PDFPage } from 'pdf-lib'
import {
  bindData,
  composeContinuousHeight,
  evaluateTemplate,
  getPaperDimensions,
  isContinuousPaper,
  isMultiPageTemplate,
  mmToPoints,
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
import { prepareFontBank, resolveFontForText, type ResolvedFontBank } from './fonts.js'
import { drawSvgVectorOnPdfPage, parseHexRgb } from './svg-vector.js'
import type { PdfExportOptions, PdfExportResult, PdfExportWarning } from './types.js'

export { PT_PER_MM as MM_TO_PT } from '@worm-print-platform/core'
const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297
const PDF_MIME = 'application/pdf'
const TEMPLATE_EVAL_FAILED_MARKER = '\u0000worm-template-eval-failed\u0000'

/** 时间片让出控制：保证大模板（数百行表格）导出不阻塞主线程超过 100ms */
class ChunkYielder {
  private lastYield = Date.now()
  constructor(private readonly budgetMs: number) {}

  async maybeYield(): Promise<void> {
    if (this.budgetMs <= 0) return
    const now = Date.now()
    if (now - this.lastYield >= this.budgetMs) {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      this.lastYield = Date.now()
    }
  }
}

const mmToPt = mmToPoints

function evaluatePdfTemplate(
  rawFormatter: string,
  variables: Record<string, unknown>,
  context: { elementId?: string; elementType?: string; pageIndex: number },
  emitWarning: (w: PdfExportWarning) => void,
): string {
  let errorMessage = '表达式求值失败（字段缺失或语法错误）'
  let result: string
  try {
    result = evaluateTemplate(rawFormatter, variables, TEMPLATE_EVAL_FAILED_MARKER)
  } catch (error) {
    result = TEMPLATE_EVAL_FAILED_MARKER
    errorMessage = error instanceof Error ? error.message : String(error)
  }
  if (result !== TEMPLATE_EVAL_FAILED_MARKER) return result

  emitWarning({
    code: 'TEMPLATE_EVAL_FAILED',
    elementId: context.elementId,
    elementType: context.elementType,
    pageIndex: context.pageIndex,
    rawFormatter,
    error: errorMessage,
    message: `元素（${context.elementType ?? 'element'}#${context.elementId ?? 'unknown'}）表达式「${rawFormatter}」求值失败：${errorMessage}；已输出空文本`,
  })
  return ''
}

/** 检测元素是否包含当前矢量引擎不支持的复杂 CSS 特性（渐变、滤镜等） */
export function detectUnsupportedCssReason(el: PrintTemplateElement): string | null {
  const opts = el.options ?? {}
  const bg = String(opts.backgroundColor ?? opts.background ?? '')
  if (/gradient\(/i.test(bg)) return 'CSS gradient'
  if (opts.filter && String(opts.filter).trim() !== 'none') return 'CSS filter'
  if (opts.backdropFilter && String(opts.backdropFilter).trim() !== 'none') return 'CSS backdrop-filter'
  if (opts.boxShadow && String(opts.boxShadow).trim() !== 'none') return 'CSS box-shadow'
  return null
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

function drawTextInBox(
  page: PDFPage,
  bank: ResolvedFontBank,
  text: string,
  box: { xMm: number; topMm: number; widthMm: number; heightMm: number },
  style: {
    fontSizePt?: number
    fontFamily?: string
    fontWeight?: string
    color?: string
    align?: string
    valign?: string
    paddingMm?: number
  },
  pageHeightMm: number,
  context: { elementId?: string; pageIndex: number },
  emitWarning: (w: PdfExportWarning) => void,
  warnedFonts: Set<string>,
): void {
  const content = String(text ?? '')
  if (!content) return
  const fontSize = Math.max(4, Number(style.fontSizePt ?? 10))
  const isBold = style.fontWeight === 'bold' || Number(style.fontWeight) >= 600
  const { font, safeText } = resolveFontForText(bank, content, style.fontFamily, isBold, context, emitWarning, warnedFonts)
  const colorVal = parseHexRgb(style.color ?? '#000000') ?? { r: 0, g: 0, b: 0 }
  const padPt = mmToPt(style.paddingMm ?? 0)
  const lines = safeText.split(/\r?\n/)
  const lineHeightPt = fontSize * 1.25
  const totalTextHeightPt = lines.length * lineHeightPt
  const boxHeightPt = mmToPt(box.heightMm)
  const boxWidthPt = mmToPt(box.widthMm)
  const boxXPt = mmToPt(box.xMm)
  const boxTopFromBottomPt = mmToPt(pageHeightMm - box.topMm)

  let startYOffsetPt = padPt + fontSize
  if (style.valign === 'middle') {
    startYOffsetPt = Math.max(fontSize, (boxHeightPt - totalTextHeightPt) / 2 + fontSize * 0.85)
  } else if (style.valign === 'bottom') {
    startYOffsetPt = Math.max(fontSize, boxHeightPt - totalTextHeightPt - padPt + fontSize * 0.85)
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line) continue
    let textWidthPt = 0
    try {
      textWidthPt = font.widthOfTextAtSize(line, fontSize)
    } catch {
      textWidthPt = line.length * fontSize * 0.55
    }
    let drawX = boxXPt + padPt
    if (style.align === 'center') {
      drawX = boxXPt + Math.max(padPt, (boxWidthPt - textWidthPt) / 2)
    } else if (style.align === 'right') {
      drawX = boxXPt + Math.max(padPt, boxWidthPt - textWidthPt - padPt)
    }
    const drawY = boxTopFromBottomPt - startYOffsetPt - i * lineHeightPt
    page.drawText(line, {
      x: drawX,
      y: drawY,
      size: fontSize,
      font,
      color: rgb(colorVal.r, colorVal.g, colorVal.b),
    })
  }
}

async function drawElement(
  pdfDoc: PDFDocument,
  page: PDFPage,
  bank: ResolvedFontBank,
  el: PrintTemplateElement,
  originXMm: number,
  originYMm: number,
  pageHeightMm: number,
  pageVars: { pageIndex: number; totalPages: number; printData: Record<string, unknown> },
  options: PdfExportOptions,
  emitWarning: (w: PdfExportWarning) => void,
  warnedFonts: Set<string>,
): Promise<void> {
  const opts = el.options ?? {}
  const elType = el.type || el.printElementType?.type || 'text'
  const xMm = originXMm + Number(opts.left ?? 0)
  const topMm = originYMm + Number(opts.top ?? 0)
  const widthMm = Number(opts.width ?? 40)
  const heightMm = Number(opts.height ?? 10)

  const xPt = mmToPt(xMm)
  const wPt = mmToPt(widthMm)
  const hPt = mmToPt(heightMm)
  const yBottomPt = mmToPt(pageHeightMm - topMm - heightMm)
  const yTopPt = mmToPt(pageHeightMm - topMm)

  // 局部栅格化：检测不支持的 CSS 特性
  const unsupportedReason = detectUnsupportedCssReason(el)
  if (unsupportedReason) {
    emitWarning({
      code: 'RASTERIZED_ELEMENT',
      elementId: el.id,
      elementType: elType,
      pageIndex: pageVars.pageIndex,
      message: `元素（${elType}#${el.id}）包含不支持的矢量 CSS 特性（${unsupportedReason}），触发局部栅格化`,
    })
    if (options.rasterizeElement) {
      const raster = await options.rasterizeElement(el, {
        pageIndex: pageVars.pageIndex,
        reason: unsupportedReason,
        widthMm,
        heightMm,
      })
      if (raster) {
        const img = raster.format === 'jpeg'
          ? await pdfDoc.embedJpg(raster.bytes)
          : await pdfDoc.embedPng(raster.bytes)
        page.drawImage(img, { x: xPt, y: yBottomPt, width: wPt, height: hPt })
        return
      }
    }
  }

  // 背景色与边框（矢量矩形；元素 borderWidth 与 html-generator 一致为 pt 单位）
  const bg = parseHexRgb(opts.backgroundColor)
  const borderWidthPt = Number(opts.borderWidth ?? 0)
  const borderColor = parseHexRgb(opts.borderColor ?? '#333333')
  if (bg || borderWidthPt > 0) {
    page.drawRectangle({
      x: xPt,
      y: yBottomPt,
      width: wPt,
      height: hPt,
      color: bg ? rgb(bg.r, bg.g, bg.b) : undefined,
      borderColor: borderWidthPt > 0 && borderColor ? rgb(borderColor.r, borderColor.g, borderColor.b) : undefined,
      borderWidth: borderWidthPt > 0 ? borderWidthPt : undefined,
    })
  }

  if (elType === 'hline' || elType === 'line') {
    const stroke = parseHexRgb(opts.borderColor ?? opts.color ?? '#000000') ?? { r: 0, g: 0, b: 0 }
    const midY = yBottomPt + hPt / 2
    page.drawLine({
      start: { x: xPt, y: midY },
      end: { x: xPt + wPt, y: midY },
      thickness: Math.max(0.5, mmToPt(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
      color: rgb(stroke.r, stroke.g, stroke.b),
    })
    return
  }

  if (elType === 'vline') {
    const stroke = parseHexRgb(opts.borderColor ?? opts.color ?? '#000000') ?? { r: 0, g: 0, b: 0 }
    const midX = xPt + wPt / 2
    page.drawLine({
      start: { x: midX, y: yBottomPt },
      end: { x: midX, y: yTopPt },
      thickness: Math.max(0.5, mmToPt(Number(opts.lineWidth ?? opts.borderWidth ?? 0.3))),
      color: rgb(stroke.r, stroke.g, stroke.b),
    })
    return
  }

  if (elType === 'rect') {
    return
  }

  if (elType === 'barcode' || elType === 'qrcode') {
    const rawVal = String(opts._renderedValue ?? opts.value ?? opts.formatter ?? '')
    const codeVal = rawVal.includes('{')
      ? evaluatePdfTemplate(
          rawVal,
          { ...pageVars.printData, pageIndex: pageVars.pageIndex, totalPages: pageVars.totalPages },
          { elementId: el.id, elementType: elType, pageIndex: pageVars.pageIndex },
          emitWarning,
        )
      : rawVal
    if (options.codeRenderer && codeVal) {
      try {
        const svg = options.codeRenderer.render(codeVal, elType, {
          barcodeType: opts.barcodeType,
          qrCodeLevel: opts.qrCodeLevel,
          targetWidthMm: widthMm,
          targetHeightMm: heightMm,
        })
        if (drawSvgVectorOnPdfPage(page, svg, xPt, yTopPt, wPt, hPt)) {
          return
        }
      } catch {
        // 降级到文本占位
      }
    }
    drawTextInBox(
      page,
      bank,
      codeVal,
      { xMm, topMm, widthMm, heightMm },
      { fontSizePt: 8, align: 'center', valign: 'middle', color: '#000000' },
      pageHeightMm,
      { elementId: el.id, pageIndex: pageVars.pageIndex },
      emitWarning,
      warnedFonts,
    )
    return
  }

  if (elType === 'image') {
    const decoded = decodeDataUrlImage(opts.src)
    if (decoded) {
      const img = decoded.format === 'jpeg'
        ? await pdfDoc.embedJpg(decoded.bytes)
        : await pdfDoc.embedPng(decoded.bytes)
      page.drawImage(img, { x: xPt, y: yBottomPt, width: wPt, height: hPt })
    } else if (opts.src) {
      emitWarning({
        code: 'IMAGE_UNSUPPORTED',
        elementId: el.id,
        elementType: elType,
        pageIndex: pageVars.pageIndex,
        message: `图片元素（${el.id}）非内联 PNG/JPEG dataURL，已跳过绘制`,
      })
    }
    return
  }

  // 默认文本/字段类元素
  let text = String(opts._renderedText ?? opts.formatter ?? opts.text ?? opts.title ?? '')
  if (text.includes('{')) {
    text = evaluatePdfTemplate(
      text,
      {
        ...pageVars.printData,
        pageIndex: pageVars.pageIndex,
        totalPages: pageVars.totalPages,
      },
      { elementId: el.id, elementType: elType, pageIndex: pageVars.pageIndex },
      emitWarning,
    )
  }
  drawTextInBox(
    page,
    bank,
    text,
    { xMm, topMm, widthMm, heightMm },
    {
      fontSizePt: opts.fontSize,
      fontFamily: opts.fontFamily,
      fontWeight: opts.fontWeight,
      color: opts.color,
      align: opts.textAlign ?? opts.align,
      valign: opts.verticalAlign ?? opts.valign,
    },
    pageHeightMm,
    { elementId: el.id, pageIndex: pageVars.pageIndex },
    emitWarning,
    warnedFonts,
  )
}

function resolveTableRowsForSection(
  el: PrintTemplateElement,
  section: PageSection,
  pageIndex: number,
  totalPages: number,
  printData: Record<string, unknown>,
  emitWarning: (w: PdfExportWarning) => void,
): RenderRow[] {
  const allRows: RenderRow[] = Array.isArray(el.options?._renderRows)
    ? (el.options._renderRows as RenderRow[])
    : []
  const repeatHeaderCount: number = Number(el.options?._repeatHeaderCount ?? 0)
  const subtotalRows: RenderRow[] = Array.isArray(el.options?._subtotalTemplates)
    ? (el.options._subtotalTemplates as RenderRow[])
    : []
  const footerRows: RenderRow[] = Array.isArray(el.options?._footerRows)
    ? (el.options._footerRows as RenderRow[])
    : []
  const summaryRows: RenderRow[] = Array.isArray(el.options?._summaryRows)
    ? (el.options._summaryRows as RenderRow[])
    : []

  const start = section.startRow ?? 0
  const end = section.endRow ?? allRows.length
  const out: RenderRow[] = []

  if (section.repeatHeader && repeatHeaderCount > 0) {
    out.push(...allRows.slice(0, repeatHeaderCount))
  }
  out.push(...allRows.slice(start, end))
  if (section.subtotal) out.push(...subtotalRows)
  if (section.footer) out.push(...footerRows)
  if (section.summary) out.push(...summaryRows)

  const ctx = { ...printData, pageIndex, totalPages }
  return out.map(row => ({
    ...row,
    cells: row.cells.map((c): RenderCell => {
      if (!c.rawFormatter) return c
      return {
        ...c,
        content: evaluatePdfTemplate(
          c.rawFormatter,
          ctx,
          { elementId: el.id, elementType: el.type || el.printElementType?.type, pageIndex },
          emitWarning,
        ),
      }
    }),
  }))
}

async function drawTableSlice(
  page: PDFPage,
  bank: ResolvedFontBank,
  el: PrintTemplateElement,
  section: PageSection,
  originXMm: number,
  originYMm: number,
  pageHeightMm: number,
  pageVars: { pageIndex: number; totalPages: number; printData: Record<string, unknown> },
  yielder: ChunkYielder,
  emitWarning: (w: PdfExportWarning) => void,
  warnedFonts: Set<string>,
): Promise<void> {
  const rows = resolveTableRowsForSection(
    el,
    section,
    pageVars.pageIndex,
    pageVars.totalPages,
    pageVars.printData,
    emitWarning,
  )
  if (rows.length === 0) return

  const colWidthsMm: number[] = Array.isArray(el.options?.tableColWidths) && el.options.tableColWidths.length > 0
    ? (el.options.tableColWidths as number[])
    : Array.from({ length: rows[0]!.cells.length }, () => Number(el.options?.width ?? 180) / Math.max(1, rows[0]!.cells.length))

  const tableLeftMm = originXMm + Number(el.options?.left ?? 0)
  let currentTopMm = originYMm + (section.renderTop ?? Number(el.options?.top ?? 0))

  // 预计算每行起始 top（支持跨行合并单元格高度累加）
  const rowTopsMm: number[] = []
  let accTop = currentTopMm
  for (const r of rows) {
    rowTopsMm.push(accTop)
    accTop += Math.max(4, Number(r.height ?? 8))
  }

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    await yielder.maybeYield()
    const row = rows[rIdx]!
    const rowTopMm = rowTopsMm[rIdx]!
    let cellLeftMm = tableLeftMm

    for (let cIdx = 0; cIdx < row.cells.length; cIdx++) {
      const cell = row.cells[cIdx]!
      const colW = colWidthsMm[cIdx] ?? 20
      if (cell.merged) {
        cellLeftMm += colW
        continue
      }

      const colspan = Math.max(1, cell.colspan || 1)
      const rowspan = Math.max(1, cell.rowspan || 1)
      let spanWidthMm = 0
      for (let k = 0; k < colspan; k++) spanWidthMm += colWidthsMm[cIdx + k] ?? 20
      let spanHeightMm = 0
      for (let k = 0; k < rowspan && rIdx + k < rows.length; k++) {
        spanHeightMm += Math.max(4, Number(rows[rIdx + k]!.height ?? 8))
      }

      const xPt = mmToPt(cellLeftMm)
      const wPt = mmToPt(spanWidthMm)
      const hPt = mmToPt(spanHeightMm)
      const yBottomPt = mmToPt(pageHeightMm - rowTopMm - spanHeightMm)

      const bg = parseHexRgb(cell.backgroundColor)
      if (bg) {
        page.drawRectangle({
          x: xPt,
          y: yBottomPt,
          width: wPt,
          height: hPt,
          color: rgb(bg.r, bg.g, bg.b),
        })
      }

      // 按单元格实际声明的边框逐边矢量绘制，未声明边框时不强加默认黑框
      const drawBorderSide = (
        side: { width: number; style: string; color: string } | undefined,
        start: { x: number; y: number },
        end: { x: number; y: number },
      ): void => {
        if (!side || side.style === 'none' || !(side.width > 0)) return
        const col = parseHexRgb(side.color ?? '#333333') ?? { r: 0.2, g: 0.2, b: 0.2 }
        page.drawLine({
          start,
          end,
          thickness: side.width,
          color: rgb(col.r, col.g, col.b),
        })
      }
      if (cell.borders) {
        const yTopPt = yBottomPt + hPt
        drawBorderSide(cell.borders.top, { x: xPt, y: yTopPt }, { x: xPt + wPt, y: yTopPt })
        drawBorderSide(cell.borders.right, { x: xPt + wPt, y: yBottomPt }, { x: xPt + wPt, y: yTopPt })
        drawBorderSide(cell.borders.bottom, { x: xPt, y: yBottomPt }, { x: xPt + wPt, y: yBottomPt })
        drawBorderSide(cell.borders.left, { x: xPt, y: yBottomPt }, { x: xPt, y: yTopPt })
      }

      if (cell.content) {
        drawTextInBox(
          page,
          bank,
          cell.content,
          { xMm: cellLeftMm, topMm: rowTopMm, widthMm: spanWidthMm, heightMm: spanHeightMm },
          {
            fontSizePt: cell.fontSize ?? 9,
            fontFamily: cell.fontFamily,
            fontWeight: cell.fontWeight ?? (row.type === 'header' ? 'bold' : 'normal'),
            color: cell.color ?? '#000000',
            align: cell.align ?? 'left',
            valign: cell.valign ?? 'middle',
            paddingMm: cell.padding ?? 1,
          },
          pageHeightMm,
          { elementId: el.id, pageIndex: pageVars.pageIndex },
          emitWarning,
          warnedFonts,
        )
      }

      cellLeftMm += colW
    }
  }
}

/** 将已生成的裁切页矢量拼版到 A4 纸张（210×297mm） */
async function composeA4TiledDocument(
  sourceDoc: PDFDocument,
  pageSizesMm: ReadonlyArray<{ widthMm: number; heightMm: number }>,
  gapMm: number,
  showCropMarks: boolean,
): Promise<{ doc: PDFDocument; finalSizesMm: Array<{ widthMm: number; heightMm: number }> }> {
  const tiledDoc = await PDFDocument.create()
  const a4WPt = mmToPt(A4_WIDTH_MM)
  const a4HPt = mmToPt(A4_HEIGHT_MM)
  const marginMm = 8
  const embeddedPages = await tiledDoc.embedPages(sourceDoc.getPages())
  const finalSizesMm: Array<{ widthMm: number; heightMm: number }> = []

  const firstSize = pageSizesMm[0] ?? { widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM }
  const gridWidthMm = pageSizesMm.reduce((max, size) => Math.max(max, size.widthMm), firstSize.widthMm)
  const gridHeightMm = pageSizesMm.reduce((max, size) => Math.max(max, size.heightMm), firstSize.heightMm)
  const originXMm = Math.min(marginMm, Math.max(0, A4_WIDTH_MM - gridWidthMm))
  const originYMm = Math.min(marginMm, Math.max(0, A4_HEIGHT_MM - gridHeightMm))
  const cols = Math.max(1, Math.floor((A4_WIDTH_MM - originXMm * 2 + gapMm) / (gridWidthMm + gapMm)))
  const rows = Math.max(1, Math.floor((A4_HEIGHT_MM - originYMm * 2 + gapMm) / (gridHeightMm + gapMm)))
  const perSheet = cols * rows

  for (let i = 0; i < embeddedPages.length; i += perSheet) {
    const sheet = tiledDoc.addPage([a4WPt, a4HPt])
    finalSizesMm.push({ widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM })
    const batch = embeddedPages.slice(i, i + perSheet)

    batch.forEach((emb, idx) => {
      const size = pageSizesMm[i + idx] ?? firstSize
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const xMm = originXMm + col * (gridWidthMm + gapMm)
      const topMm = originYMm + row * (gridHeightMm + gapMm)
      const xPt = mmToPt(xMm)
      const yBottomPt = mmToPt(A4_HEIGHT_MM - topMm - size.heightMm)
      const wPt = mmToPt(size.widthMm)
      const hPt = mmToPt(size.heightMm)

      sheet.drawPage(emb, { x: xPt, y: yBottomPt, width: wPt, height: hPt })

      if (showCropMarks) {
        const markLen = mmToPt(3)
        const markColor = rgb(0.55, 0.55, 0.55)
        // 四角裁切线
        sheet.drawLine({ start: { x: xPt - markLen, y: yBottomPt }, end: { x: xPt, y: yBottomPt }, thickness: 0.4, color: markColor })
        sheet.drawLine({ start: { x: xPt, y: yBottomPt - markLen }, end: { x: xPt, y: yBottomPt }, thickness: 0.4, color: markColor })
        sheet.drawLine({ start: { x: xPt + wPt, y: yBottomPt + hPt }, end: { x: xPt + wPt + markLen, y: yBottomPt + hPt }, thickness: 0.4, color: markColor })
        sheet.drawLine({ start: { x: xPt + wPt, y: yBottomPt + hPt }, end: { x: xPt + wPt, y: yBottomPt + hPt + markLen }, thickness: 0.4, color: markColor })
      }
    })
  }

  return { doc: tiledDoc, finalSizesMm }
}

function getTemplatesList(template: PrintTemplateData | MultiPageTemplateData): PrintTemplateData[] {
  if (isMultiPageTemplate(template as unknown as MultiPageTemplateData)) {
    return (template as unknown as MultiPageTemplateData).pages
  }
  return [template as PrintTemplateData]
}

function resolveFilename(options: PdfExportOptions, template: PrintTemplateData): string {
  const base = options.filename?.trim() || template.name?.trim() || 'export'
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`
}

export async function exportToPdf(
  input: ExportInput,
  options: PdfExportOptions = {},
): Promise<PdfExportResult> {
  const warnings: PdfExportWarning[] = []
  const warnedFonts = new Set<string>()
  const emitWarning = (w: PdfExportWarning): void => {
    warnings.push(w)
    options.onWarning?.(w)
  }

  const yielder = new ChunkYielder(options.chunkBudgetMs ?? 16)
  const pdfDoc = await PDFDocument.create()
  if (options.title) pdfDoc.setTitle(options.title)
  pdfDoc.setCreator(options.author ?? 'worm-print-platform')

  const templates = getTemplatesList(input.template)
  const printData = input.printData ?? {}
  const providedLayouts = (input.pages ?? [])
    .map(p => p.pageLayout as PageLayout | undefined)
    .filter((l): l is PageLayout => Boolean(l && Array.isArray(l.sections)))

  const bank = await prepareFontBank(pdfDoc, templates[0]!, options, emitWarning)

  // 先汇总每份模板的分页计划，拿到准确总页数
  const plannedPages: Array<{
    bound: PrintTemplateData
    layout: PageLayout
    widthMm: number
    heightMm: number
  }> = []

  let pageCursor = 0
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
      const sourcePage = input.pages?.[pageCursor]
      const widthMm = typeof sourcePage?.widthMm === 'number' && sourcePage.widthMm > 0
        ? sourcePage.widthMm
        : dim.width
      let heightMm = typeof sourcePage?.heightMm === 'number' && sourcePage.heightMm > 0
        ? sourcePage.heightMm
        : dim.height

      if (isContinuousPaper(bound) && !(typeof sourcePage?.heightMm === 'number' && sourcePage.heightMm > 0)) {
        const contentBottom = bound.elements.reduce((max, el) => {
          const top = Number(el.options?.top ?? 0)
          const h = Number(el.options?.height ?? 10)
          return Math.max(max, top + h)
        }, 20)
        heightMm = composeContinuousHeight(bound, contentBottom)
      }

      plannedPages.push({ bound, layout, widthMm, heightMm })
      pageCursor++
    }
  }

  const totalPages = plannedPages.length
  const pageSizesMm: Array<{ widthMm: number; heightMm: number }> = []

  for (let idx = 0; idx < plannedPages.length; idx++) {
    await yielder.maybeYield()
    const { bound, layout, widthMm, heightMm } = plannedPages[idx]!
    const pageIndex = idx + 1
    const page = pdfDoc.addPage([mmToPt(widthMm), mmToPt(heightMm)])
    pageSizesMm.push({ widthMm, heightMm })

    // 页面背景色
    const pageBg = parseHexRgb(bound.pageBackground)
    if (pageBg) {
      page.drawRectangle({
        x: 0,
        y: 0,
        width: mmToPt(widthMm),
        height: mmToPt(heightMm),
        color: rgb(pageBg.r, pageBg.g, pageBg.b),
      })
    }

    const margins = bound.margins ?? { top: 10, right: 10, bottom: 10, left: 10 }
    const headerHeightMm = Number(bound.header?.height ?? 0)
    const footerHeightMm = Number(bound.footer?.height ?? 0)
    const bodyOriginYMm = margins.top + headerHeightMm
    const footerOriginYMm = heightMm - margins.bottom - footerHeightMm
    const pageVars = { pageIndex, totalPages, printData }

    // 1. 页眉元素
    for (const hEl of bound.header?.elements ?? []) {
      await drawElement(pdfDoc, page, bank, hEl, margins.left, margins.top, heightMm, pageVars, options, emitWarning, warnedFonts)
    }

    // 2. 正文切片与元素
    const elMap = new Map<string, PrintTemplateElement>()
    for (const el of bound.elements) elMap.set(el.id, el)

    for (const section of layout.sections) {
      await yielder.maybeYield()
      const el = elMap.get(section.elementId)
      if (!el) continue
      const isTable = el.type === 'table' || el.printElementType?.type === 'table'
      if (isTable) {
        await drawTableSlice(page, bank, el, section, margins.left, bodyOriginYMm, heightMm, pageVars, yielder, emitWarning, warnedFonts)
      } else {
        const renderTopOverride = section.renderTop !== undefined
          ? { ...el, options: { ...el.options, top: section.renderTop } }
          : el
        await drawElement(pdfDoc, page, bank, renderTopOverride, margins.left, bodyOriginYMm, heightMm, pageVars, options, emitWarning, warnedFonts)
      }
    }

    // 3. 页脚元素
    for (const fEl of bound.footer?.elements ?? []) {
      await drawElement(pdfDoc, page, bank, fEl, margins.left, footerOriginYMm, heightMm, pageVars, options, emitWarning, warnedFonts)
    }
  }

  let finalDoc = pdfDoc
  let finalSizesMm = pageSizesMm

  if (options.layoutMode === 'a4-tile' && pdfDoc.getPageCount() > 0) {
    const tiled = await composeA4TiledDocument(
      pdfDoc,
      pageSizesMm,
      options.tileGapMm ?? 4,
      options.showCropMarks !== false,
    )
    finalDoc = tiled.doc
    finalSizesMm = tiled.finalSizesMm
  }

  const pdfBytes = await finalDoc.save()
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: PDF_MIME })
  const filename = resolveFilename(options, templates[0]!)

  return {
    filename,
    blob,
    pageCount: finalDoc.getPageCount(),
    pageSizesMm: finalSizesMm,
    warnings,
  }
}
