import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages,
  type ExportInput,
  type PrintExportPlugin,
} from '@worm-print-platform/core'
import { exportToXlsx } from './exporter.js'
import { extractDocumentData, groupTextItemsToRows, parseExcelCellValue } from './extract.js'
import { buildXlsxArchive, colIndexToLetter, sanitizeSheetName } from './xlsx-builder.js'
import type { XlsxExportOptions, XlsxExportResult } from './types.js'
import zhCN from './i18n/zh-CN.json'
import enUS from './i18n/en-US.json'

export const PLUGIN_ID = 'export-xlsx'
export const PLUGIN_VERSION = '0.1.0'

registerPluginMessages('zh-CN', PLUGIN_ID, zhCN[PLUGIN_ID])
registerPluginMessages('en-US', PLUGIN_ID, enUS[PLUGIN_ID])

export const exportXlsxPlugin: PrintExportPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ['xlsx'],
  export(input: ExportInput, options?: Record<string, unknown>): Promise<XlsxExportResult> {
    return exportToXlsx(input, options as XlsxExportOptions | undefined)
  },
})

/** 模块加载时自动注册到 core 全局导出插件注册表 */
export const disposeExportXlsxPlugin = registerExportPlugin(exportXlsxPlugin)

export {
  exportToXlsx,
  extractDocumentData,
  groupTextItemsToRows,
  parseExcelCellValue,
  buildXlsxArchive,
  colIndexToLetter,
  sanitizeSheetName,
}
export type {
  XlsxExportOptions,
  XlsxExportResult,
  XlsxExportWarning,
  XlsxWarningCode,
  XlsxSheetMode,
  XlsxCell,
  XlsxRow,
  XlsxSheetModel,
} from './types.js'
export type { ExtractedTextItem, ExtractedTable, ExtractedDocumentData } from './extract.js'
