import ExcelJS from 'exceljs'
import {
  mergeFontDeclarations,
  millimetersToInches,
  mmToPoints,
  normalizeTemplate,
  resolveFontDeclaration,
} from '@worm-print-platform/core'
import type {
  ExportInput,
  PaperSize,
  PrintFontDeclaration,
  PrintTemplateData,
  PrintTemplateElement,
  RenderCell,
  RenderRow,
} from '@worm-print-platform/core'

type RenderCellBorder = NonNullable<NonNullable<RenderCell['borders']>['top']>
import { extractPagesFromHostHtml } from './html-extract.js'
import { resolveExportPages, type ResolvedExportPage, type ResolvedTableSlice } from './layout.js'
import type {
  EmbeddedImagePayload,
  XlsxExportOptions,
  XlsxExportResult,
  XlsxExportWarning,
} from './types.js'

const MM_TO_EXCEL_COL_WIDTH = 0.48
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** 模板纸型映射到 ExcelJS PaperSize 枚举 */
function mapPaperSize(paperSize: PaperSize): number {
  switch (paperSize) {
    case 'A3': return 8
    case 'A4': return 9
    case 'A5': return 11
    case 'Letter': return 1
    case 'Legal': return 5
    default: return 9 // 其余自定义/热敏/针式回退 A4，并配合 fitToPage / printArea
  }
}

/** 规范化 Excel 工作表名：剔除非法字符、截断 31 字符并避免重名 */
export function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = (raw || 'Sheet')
    .replace(/[\\/?*[\]:]/g, '_')
    .trim()
    .slice(0, 31) || 'Sheet'

  let candidate = cleaned
  let suffix = 2
  while (usedNames.has(candidate)) {
    const tag = `_${suffix++}`
    candidate = `${cleaned.slice(0, 31 - tag.length)}${tag}`
  }
  usedNames.add(candidate)
  return candidate
}

/** CSS 十六进制颜色转为 Excel ARGB（如 #fb8c00 -> FFFB8C00） */
function toArgb(color?: string): string | undefined {
  if (!color || typeof color !== 'string') return undefined
  const trimmed = color.trim()
  if (trimmed === 'transparent') return undefined
  const hex = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    const expanded = hex.split('').map(c => c + c).join('')
    return `FF${expanded.toUpperCase()}`
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `FF${hex.toUpperCase()}`
  }
  if (/^[0-9a-fA-F]{8}$/.test(hex)) {
    return hex.toUpperCase()
  }
  return undefined
}

function mapBorderStyle(border?: RenderCellBorder): ExcelJS.Border | undefined {
  if (!border || border.style === 'none' || border.width <= 0) return undefined
  const style: ExcelJS.BorderStyle = border.style === 'dashed'
    ? 'dashed'
    : border.style === 'dotted'
      ? 'dotted'
      : border.style === 'double'
        ? 'double'
        : border.width >= 1.5
          ? 'medium'
          : 'thin'
  const argb = toArgb(border.color) ?? 'FF333333'
  return { style, color: { argb } }
}

/**
 * 解析单元格值与数字格式：
 * - 小计/合计行强制输出求值后的数值（绝不写 Excel 公式），并保留原格式串
 * - 含前导零编码（如 00123）或超长数字（≥12 位，如单号/身份证）保持字符串避免精度丢失
 * - 日期/日期时间格式串保持原样文本，确保跨客户端显示一致
 */
export function resolveCellValue(
  rawText: string,
  rowType: RenderRow['type'],
): { value: string | number; numFmt?: string } {
  const text = rawText ?? ''
  const trimmed = text.trim()
  if (!trimmed) return { value: '' }

  // 小计/合计行：提取纯数值，同时保留格式串
  if (rowType === 'subtotal' || rowType === 'summary') {
    const currencyMatch = trimmed.match(/^([¥$€£])?\s*(-?\d{1,3}(?:,\d{3})*(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(%)?$/)
    if (currencyMatch) {
      const [, prefix, numStr, percent] = currencyMatch
      const numeric = Number(numStr!.replace(/,/g, ''))
      if (Number.isFinite(numeric)) {
        const decimals = numStr!.includes('.') ? numStr!.split('.')[1]!.length : 0
        const decFmt = decimals > 0 ? `.${'0'.repeat(decimals)}` : ''
        if (percent) {
          return { value: numeric / 100, numFmt: `0${decFmt}%` }
        }
        const thousand = numStr!.includes(',') ? '#,##0' : '0'
        const fmt = prefix ? `"${prefix}"${thousand}${decFmt}` : `${thousand}${decFmt}`
        return { value: numeric, numFmt: fmt }
      }
    }
    return { value: text }
  }

  // 日期/时间字符串原样保留（带文本格式防止 Excel 自动改写本地格式）
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/.test(trimmed)) {
    return { value: trimmed, numFmt: '@' }
  }

  // 前导零编码或超长数字保持字符串
  if (/^0\d+$/.test(trimmed) || (/^-?\d+$/.test(trimmed) && trimmed.replace('-', '').length >= 12)) {
    return { value: trimmed, numFmt: '@' }
  }

  // 带千分位或小数的普通数值：保留原格式串
  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed.replace(/,/g, ''))
    if (Number.isFinite(numeric)) {
      const decimals = trimmed.includes('.') ? trimmed.split('.')[1]!.length : 0
      return { value: numeric, numFmt: decimals > 0 ? `#,##0.${'0'.repeat(decimals)}` : '#,##0' }
    }
  }

  return { value: text }
}

/** 从 data URL 提取图片载荷 */
function extractDataUrlImage(src?: string): EmbeddedImagePayload | null {
  if (!src || typeof src !== 'string') return null
  const match = src.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i)
  if (!match) return null
  const ext = match[1]!.toLowerCase().startsWith('jp') ? 'jpeg' : 'png'
  return { data: match[2]!.replace(/\s+/g, ''), extension: ext }
}

function toBase64(data: string | Uint8Array): string {
  if (typeof data === 'string') {
    const idx = data.indexOf('base64,')
    return idx >= 0 ? data.slice(idx + 7) : data
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(data).toString('base64')
  }
  let binary = ''
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]!)
  }
  return btoa(binary)
}

function applyCellStyle(excelCell: ExcelJS.Cell, cell: RenderCell, rowType: RenderRow['type']): void {
  const fontColor = toArgb(cell.color)
  excelCell.font = {
    name: cell.fontFamily || undefined,
    size: cell.fontSize ?? 10,
    bold: cell.fontWeight === 'bold' || Number(cell.fontWeight) >= 600 || rowType === 'header' || rowType === 'subtotal' || rowType === 'summary',
    color: fontColor ? { argb: fontColor } : undefined,
  }

  const hAlign = cell.align === 'center' || cell.align === 'right' || cell.align === 'left'
    ? cell.align
    : 'left'
  const vAlign = cell.valign === 'top' || cell.valign === 'bottom' || cell.valign === 'middle'
    ? cell.valign
    : 'middle'

  excelCell.alignment = {
    horizontal: hAlign,
    vertical: vAlign,
    wrapText: cell.wordWrap !== false,
  }

  const bgArgb = toArgb(cell.backgroundColor)
  if (bgArgb) {
    excelCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: bgArgb },
    }
  }

  if (cell.borders) {
    const border: Partial<ExcelJS.Borders> = {}
    const top = mapBorderStyle(cell.borders.top)
    const right = mapBorderStyle(cell.borders.right)
    const bottom = mapBorderStyle(cell.borders.bottom)
    const left = mapBorderStyle(cell.borders.left)
    if (top) border.top = top
    if (right) border.right = right
    if (bottom) border.bottom = bottom
    if (left) border.left = left
    if (Object.keys(border).length > 0) {
      excelCell.border = border
    }
  }
}

/** 把 Excel 1-based 列号转为字母（1 -> A, 27 -> AA） */
function colNumberToLetter(col: number): string {
  let n = Math.max(1, col)
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function applyPageSetup(
  worksheet: ExcelJS.Worksheet,
  template: PrintTemplateData,
  maxRow: number,
  maxCol: number,
): void {
  const margins = template.margins ?? { top: 10, right: 10, bottom: 10, left: 10 }
  worksheet.pageSetup = {
    paperSize: mapPaperSize(template.paperSize) as ExcelJS.PaperSize,
    orientation: template.orientation === 'landscape' ? 'landscape' : 'portrait',
    margins: {
      top: Number(millimetersToInches(margins.top).toFixed(3)),
      right: Number(millimetersToInches(margins.right).toFixed(3)),
      bottom: Number(millimetersToInches(margins.bottom).toFixed(3)),
      left: Number(millimetersToInches(margins.left).toFixed(3)),
      header: Number(millimetersToInches(template.header?.height ?? 0).toFixed(3)),
      footer: Number(millimetersToInches(template.footer?.height ?? 0).toFixed(3)),
    },
    fitToPage: false,
    printArea: maxRow > 0 && maxCol > 0
      ? `A1:${colNumberToLetter(maxCol)}${maxRow}`
      : undefined,
  }
}

interface SheetCursor {
  rowOffset: number
  maxCol: number
  colWidthsMm: number[]
  mergedRanges: Array<{ r1: number; c1: number; r2: number; c2: number }>
}

function overlapsExistingMerge(
  ranges: SheetCursor['mergedRanges'],
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): boolean {
  return ranges.some(m => !(r2 < m.r1 || r1 > m.r2 || c2 < m.c1 || c1 > m.c2))
}

function writeTableSliceToSheet(
  worksheet: ExcelJS.Worksheet,
  slice: ResolvedTableSlice,
  cursor: SheetCursor,
  skipHeaderRows: boolean,
): void {
  const rows = skipHeaderRows
    ? slice.rows.filter(r => r.type !== 'header')
    : slice.rows
  if (rows.length === 0) return

  // 记录列宽（取最宽列配置）
  slice.colWidthsMm.forEach((w, idx) => {
    if (typeof w === 'number' && w > 0) {
      cursor.colWidthsMm[idx] = Math.max(cursor.colWidthsMm[idx] ?? 0, w)
    }
  })

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const renderRow = rows[rIdx]!
    const excelRowNum = cursor.rowOffset + rIdx + 1
    const excelRow = worksheet.getRow(excelRowNum)
    if (renderRow.height > 0) {
      excelRow.height = Number(mmToPoints(renderRow.height).toFixed(2))
    }

    const colCount = renderRow.cells.length
    if (colCount > cursor.maxCol) cursor.maxCol = colCount

    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const cell = renderRow.cells[cIdx]!
      if (cell.merged) continue

      const excelColNum = cIdx + 1
      const excelCell = excelRow.getCell(excelColNum)
      const resolved = resolveCellValue(cell.content, renderRow.type)
      excelCell.value = resolved.value
      if (resolved.numFmt) {
        excelCell.numFmt = resolved.numFmt
      }
      applyCellStyle(excelCell, cell, renderRow.type)

      const rowspan = Math.max(1, cell.rowspan || 1)
      const colspan = Math.max(1, cell.colspan || 1)
      if (rowspan > 1 || colspan > 1) {
        const endRow = Math.min(cursor.rowOffset + rows.length, excelRowNum + rowspan - 1)
        const endCol = excelColNum + colspan - 1
        if (endCol > cursor.maxCol) cursor.maxCol = endCol
        if (!overlapsExistingMerge(cursor.mergedRanges, excelRowNum, excelColNum, endRow, endCol)) {
          worksheet.mergeCells(excelRowNum, excelColNum, endRow, endCol)
          cursor.mergedRanges.push({ r1: excelRowNum, c1: excelColNum, r2: endRow, c2: endCol })
        }
      }
    }
  }

  cursor.rowOffset += rows.length
}

/** 按锚点坐标（mm）估算最接近的 0-based Excel 单元格锚点 */
function estimateAnchorCell(
  el: PrintTemplateElement,
  colWidthsMm: number[],
  fallbackRow: number,
): { col: number; row: number } {
  const leftMm = Number(el.options?.left ?? 0)
  const topMm = Number(el.options?.top ?? 0)
  let col = 0
  let accMm = 0
  for (let i = 0; i < colWidthsMm.length; i++) {
    const w = colWidthsMm[i] || 20
    if (leftMm < accMm + w) {
      col = i
      break
    }
    accMm += w
    col = i + 1
  }
  const row = Math.max(0, Math.min(fallbackRow, Math.floor(topMm / 8)))
  return { col, row }
}

async function handleNonTableElements(
  workbook: ExcelJS.Workbook,
  worksheet: ExcelJS.Worksheet,
  elements: readonly PrintTemplateElement[],
  pageIndex: number,
  printData: Record<string, unknown>,
  cursor: SheetCursor,
  options: XlsxExportOptions,
  emitWarning: (w: XlsxExportWarning) => void,
): Promise<void> {
  const strategy = options.nonTableStrategy ?? 'embed'

  for (const el of elements) {
    const elType = el.type || el.printElementType?.type || 'unknown'
    if (strategy === 'warn') {
      emitWarning({
        code: 'NON_TABLE_IGNORED',
        elementId: el.id,
        elementType: elType,
        pageIndex,
        message: `已忽略非表格元素（${elType}#${el.id}），未写入工作表`,
      })
      continue
    }

    // strategy === 'embed'：优先调用宿主渲染器，其次直取 dataURL 图片
    let payload: EmbeddedImagePayload | null | undefined
    if (options.renderElementToImage) {
      payload = await options.renderElementToImage(el, { pageIndex, printData })
    } else if (elType === 'image') {
      payload = extractDataUrlImage(el.options?.src)
    }

    if (payload) {
      const imageId = workbook.addImage({
        base64: toBase64(payload.data),
        extension: payload.extension,
      })
      const anchor = estimateAnchorCell(el, cursor.colWidthsMm, cursor.rowOffset)
      const widthPx = payload.widthPx ?? Math.max(24, Math.round(Number(el.options?.width ?? 30) * 3.78))
      const heightPx = payload.heightPx ?? Math.max(24, Math.round(Number(el.options?.height ?? 15) * 3.78))
      worksheet.addImage(imageId, {
        tl: { col: anchor.col, row: anchor.row },
        ext: { width: widthPx, height: heightPx },
      })
    } else {
      // 不允许静默丢弃：无法转为图片时必须明确发出告警
      emitWarning({
        code: 'NON_TABLE_EMBED_FALLBACK',
        elementId: el.id,
        elementType: elType,
        pageIndex,
        message: `非表格元素（${elType}#${el.id}）未能生成可嵌入图片，已跳过并记录告警`,
      })
    }
  }
}

function applyColumnWidths(worksheet: ExcelJS.Worksheet, colWidthsMm: number[]): void {
  colWidthsMm.forEach((wMm, idx) => {
    if (wMm > 0) {
      const width = Math.max(4, Math.min(80, Number((wMm * MM_TO_EXCEL_COL_WIDTH).toFixed(2))))
      worksheet.getColumn(idx + 1).width = width
    }
  })
}

function resolveFilename(options: XlsxExportOptions, template: PrintTemplateData): string {
  const base = options.filename?.trim() || template.name?.trim() || 'export'
  return base.toLowerCase().endsWith('.xlsx') ? base : `${base}.xlsx`
}

/** 表格结构签名：用于连续行模式判定相邻页表格是否同构 */
function tableSignature(slice: ResolvedTableSlice): string {
  const cols = slice.colWidthsMm.length || (slice.rows[0]?.cells.length ?? 0)
  return `${slice.element.id}:${cols}`
}

export async function exportToXlsx(
  input: ExportInput,
  options: XlsxExportOptions = {},
): Promise<XlsxExportResult> {
  const warnings: XlsxExportWarning[] = []
  const emitWarning = (w: XlsxExportWarning): void => {
    warnings.push(w)
    options.onWarning?.(w)
  }

  const workbook = new ExcelJS.Workbook()
  workbook.creator = options.creator ?? 'worm-print-platform'
  workbook.created = new Date()

  // 优先直接消费宿主已渲染的 input.pages[].html，避免二次渲染偏差（与 export-pdf 同源）；
  // 浏览器环境且宿主未传 html 时复用 core/browser 的 renderHtmlPages；纯 Node 回退 resolveExportPages。
  const hasHostHtml =
    Array.isArray(input.pages) &&
    input.pages.length > 0 &&
    input.pages.some(p => typeof p.html === 'string' && p.html.trim().length > 0)
  const hasDom = typeof document !== 'undefined' && Boolean(document.body)

  let resolvedPages: ResolvedExportPage[] = []
  if (hasHostHtml && typeof DOMParser !== 'undefined') {
    resolvedPages = extractPagesFromHostHtml(input.pages, input.template)
  } else if (!hasHostHtml && hasDom && typeof DOMParser !== 'undefined') {
    try {
      const browserCore = await import('@worm-print-platform/core/browser')
      const rendered = await browserCore.renderHtmlPages(
        input.template,
        (input.printData ?? {}) as Record<string, unknown>,
        options.baseUrl,
        browserCore.browserCodeRenderer,
      )
      const syntheticPages = Array.from({ length: rendered.pageCount }, (_, idx) => {
        const paper = rendered.pagePaperMm?.[idx] ?? rendered.paperMm
        return { html: idx === 0 ? rendered.html : '', widthMm: paper.width, heightMm: paper.height }
      })
      resolvedPages = extractPagesFromHostHtml(syntheticPages, input.template)
    } catch {
      resolvedPages = resolveExportPages(input.pages ?? [], input.template, input.printData ?? {})
    }
  }
  if (resolvedPages.length === 0) {
    resolvedPages = resolveExportPages(input.pages ?? [], input.template, input.printData ?? {})
  }

  // 归一化单元格字体名（支持 aliases → 主 family）
  const tplPages = normalizeTemplate(input.template)
  const declaredFonts: readonly PrintFontDeclaration[] =
    tplPages.length > 1 ? mergeFontDeclarations(tplPages) : (tplPages[0]?.fonts ?? [])
  if (declaredFonts.length > 0) {
    for (const page of resolvedPages) {
      for (const slice of page.tableSlices) {
        for (const row of slice.rows) {
          for (const cell of row.cells) {
            if (cell.fontFamily) {
              cell.fontFamily = resolveFontDeclaration(cell.fontFamily, declaredFonts)?.family ?? cell.fontFamily
            }
          }
        }
      }
    }
  }
  const usedSheetNames = new Set<string>()
  const mode = options.multiPageMode ?? 'sheet-per-page'

  if (resolvedPages.length === 0) {
    emitWarning({
      code: 'EMPTY_PAGES',
      message: '未检测到可导出的分页内容，已生成空白工作表',
    })
    const sheet = workbook.addWorksheet(sanitizeSheetName('Sheet1', usedSheetNames))
    applyPageSetup(sheet, input.template, 1, 1)
  } else if (mode === 'continuous') {
    const firstPage = resolvedPages[0]!
    const rawName = typeof options.sheetName === 'function'
      ? options.sheetName(1, firstPage.sourcePage ?? { html: '', widthMm: firstPage.widthMm, heightMm: firstPage.heightMm })
      : (options.sheetName || firstPage.template.name || 'Sheet1')
    const sheet = workbook.addWorksheet(sanitizeSheetName(rawName, usedSheetNames))
    const cursor: SheetCursor = { rowOffset: 0, maxCol: 0, colWidthsMm: [], mergedRanges: [] }
    const seenSignatures = new Set<string>()

    for (const page of resolvedPages) {
      for (const slice of page.tableSlices) {
        const sig = tableSignature(slice)
        const isDuplicateHeader = slice.isContinuation || seenSignatures.has(sig)
        writeTableSliceToSheet(sheet, slice, cursor, isDuplicateHeader)
        seenSignatures.add(sig)
      }
      await handleNonTableElements(
        workbook,
        sheet,
        page.nonTableElements,
        page.pageIndex,
        input.printData ?? {},
        cursor,
        options,
        emitWarning,
      )
    }

    applyColumnWidths(sheet, cursor.colWidthsMm)
    applyPageSetup(sheet, firstPage.template, cursor.rowOffset, cursor.maxCol)
  } else {
    // 默认模式：sheet-per-page（每页一个工作表）
    for (const page of resolvedPages) {
      const fallbackName = page.template.name
        ? `${page.template.name}_${page.pageIndex}`
        : `Page_${page.pageIndex}`
      const rawName = typeof options.sheetName === 'function'
        ? options.sheetName(page.pageIndex, page.sourcePage ?? { html: '', widthMm: page.widthMm, heightMm: page.heightMm })
        : options.sheetName
          ? (resolvedPages.length > 1 ? `${options.sheetName}_${page.pageIndex}` : options.sheetName)
          : fallbackName
      const sheet = workbook.addWorksheet(sanitizeSheetName(rawName, usedSheetNames))
      const cursor: SheetCursor = { rowOffset: 0, maxCol: 0, colWidthsMm: [], mergedRanges: [] }

      for (const slice of page.tableSlices) {
        writeTableSliceToSheet(sheet, slice, cursor, false)
        // 同页多张表格间空一行，增强可读性
        if (page.tableSlices.length > 1) cursor.rowOffset += 1
      }

      await handleNonTableElements(
        workbook,
        sheet,
        page.nonTableElements,
        page.pageIndex,
        input.printData ?? {},
        cursor,
        options,
        emitWarning,
      )

      applyColumnWidths(sheet, cursor.colWidthsMm)
      applyPageSetup(sheet, page.template, cursor.rowOffset, cursor.maxCol)
    }
  }

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: XLSX_MIME })
  const filename = resolveFilename(options, input.template)

  return { filename, blob, warnings }
}
