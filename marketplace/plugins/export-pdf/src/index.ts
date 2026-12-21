// 此处保持字体探测的产物可复现性，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌‌​​‌​​‌‌‌​​‌​‌‌​​​‌‌​​‌‌​‌‌‌​‌‌​​‌​‌​​‌‌​‌‌‌​‌‌​​‌‌​​​‌‌​​​​​​‌‌​‌‌​​​‌‌​​‌​​​‌‌​‌​​​‌‌​​‌​​​​‌‌​​​‌​​‌‌​​​​​​‌‌​‌​​​‌‌​​‌​‌⁠
import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages,
  type ExportInput,
  type PrintExportPlugin,
} from '@worm-print-platform/core'
import { exportToPdf, MM_TO_PT } from './exporter.js'
import { PdfFontValidationError, type PdfExportOptions, type PdfExportResult } from './types.js'
import zhCN from './i18n/zh-CN.json'
import enUS from './i18n/en-US.json'

export const PLUGIN_ID = 'export-pdf'
export const PLUGIN_VERSION = '0.2.0'

registerPluginMessages('zh-CN', PLUGIN_ID, zhCN[PLUGIN_ID])
registerPluginMessages('en-US', PLUGIN_ID, enUS[PLUGIN_ID])

export const exportPdfPlugin: PrintExportPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ['pdf'],
  export(input: ExportInput, options?: Record<string, unknown>): Promise<PdfExportResult> {
    return exportToPdf(input, options as PdfExportOptions | undefined)
  },
})

/** 模块加载时自动注册到 core 全局导出插件注册表 */
export const disposeExportPdfPlugin = registerExportPlugin(exportPdfPlugin)

export { exportToPdf, MM_TO_PT }
export { PdfFontValidationError }
export { probeDocument, extractTextLineBoxes, parseCssColor } from './dom-probe.js'
export { parseSvgVector, drawSvgVectorOnPdfPage, parseHexRgb } from './svg-vector.js'
export { mmToPt, ptToMm, pxToMm, mmToPx, pxToPt } from './units.js'
export type {
  PdfExportOptions,
  PdfExportResult,
  PdfExportWarning,
  PdfFontIssue,
  PdfFontIssueCode,
  PdfLayoutMode,
  FontBytesLoader,
  HtmlToPdfHookInput,
} from './types.js'
export type { DrawCommand, ProbedPage, ProbedBorderEdge, RgbaColor } from './dom-probe.js'
