import type { ExportInput, MultiPageTemplateData, PrintTemplateData } from '@worm-print-platform/core'
import { extractDocumentData, groupTextItemsToRows } from './extract.js'
import { buildXlsxArchive, sanitizeSheetName } from './xlsx-builder.js'
import type {
  XlsxExportOptions,
  XlsxExportResult,
  XlsxExportWarning,
  XlsxRow,
  XlsxSheetModel,
} from './types.js'

function normalizeFilename(raw?: string, templateName?: string): string {
  const base = (raw?.trim() || templateName?.trim() || 'print-data').replace(/[\\/:*?"<>|]/g, '_')
  return base.toLowerCase().endsWith('.xlsx') ? base : `${base}.xlsx`
}

function resolveTemplateName(template: PrintTemplateData | MultiPageTemplateData): string | undefined {
  if ('pages' in template && Array.isArray(template.pages)) {
    return template.pages[0]?.name
  }
  return (template as PrintTemplateData).name
}

/**
 * 纯数据同源 Excel（.xlsx）导出主入口：
 * - 复用 core.bindData，跳过分页，不插入重复表头与每页小计；
 * - 放弃视觉/尺寸强还原，专注数据完整、零合并冲突、开箱可筛选/排序/求和；
 * - 零 DOM 依赖，浏览器与 Node 环境均可直接运行。
 */
export async function exportToXlsx(
  input: ExportInput,
  options: XlsxExportOptions = {},
): Promise<XlsxExportResult> {
  const warnings: XlsxExportWarning[] = []
  const emitWarning = (w: XlsxExportWarning) => {
    warnings.push(w)
    options.onWarning?.(w)
  }

  const template = input.template
  const printData = (input.printData ?? {}) as Record<string, unknown>
  const templateName = resolveTemplateName(template)
  const filename = normalizeFilename(options.filename, templateName)
  const sheetMode = options.sheetMode ?? 'single-sheet'
  const includeHeaderFields = options.includeHeaderFields !== false

  const extracted = extractDocumentData(template, printData, options)
  const usedNames = new Set<string>()
  const makeSafeName = (raw: string): string => {
    const res = sanitizeSheetName(raw, usedNames)
    if (res.changed) {
      emitWarning({
        code: 'SHEET_NAME_TRUNCATED',
        message: `工作表名称「${raw}」已规范化为「${res.name}」`,
      })
    }
    return res.name
  }

  const sheets: XlsxSheetModel[] = []
  const headerRows = includeHeaderFields ? groupTextItemsToRows(extracted.headerFields) : []
  const footerRows = includeHeaderFields ? groupTextItemsToRows(extracted.footerFields) : []

  if (sheetMode === 'sheet-per-table') {
    const summaryRows: XlsxRow[] = [...headerRows, ...footerRows]
    if (summaryRows.length > 0) {
      sheets.push({ name: makeSafeName('单据信息'), rows: summaryRows })
    }
    for (const table of extracted.tables) {
      sheets.push({ name: makeSafeName(table.title), rows: table.rows })
    }
  } else {
    const rows: XlsxRow[] = []
    if (headerRows.length > 0) {
      rows.push(...headerRows)
    }
    for (const table of extracted.tables) {
      if (rows.length > 0) rows.push({ cells: [] })
      rows.push(...table.rows)
    }
    if (footerRows.length > 0) {
      if (rows.length > 0) rows.push({ cells: [] })
      rows.push(...footerRows)
    }
    if (rows.length > 0) {
      sheets.push({
        name: makeSafeName(options.sheetName?.trim() || templateName?.trim() || '导出数据'),
        rows,
      })
    }
  }

  if (sheets.length === 0) {
    emitWarning({
      code: 'EMPTY_EXPORT',
      message: '模板未包含可导出的文本或表格数据，已生成空白工作表',
    })
    sheets.push({ name: makeSafeName(options.sheetName?.trim() || 'Sheet1'), rows: [] })
  }

  const { blob } = buildXlsxArchive(sheets, { creator: options.creator })
  const rowCount = sheets.reduce((sum, s) => sum + s.rows.filter(r => r.cells.some(c => c !== null)).length, 0)

  return {
    filename,
    blob,
    sheetCount: sheets.length,
    rowCount,
    warnings,
  }
}
