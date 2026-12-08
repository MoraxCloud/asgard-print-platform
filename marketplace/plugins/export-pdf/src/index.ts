import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages,
  type ExportInput,
  type PrintExportPlugin,
} from '@worm-print-platform/core'
import { exportToPdf } from './exporter.js'
import type { PdfExportOptions, PdfExportResult } from './types.js'
import zhCN from './i18n/zh-CN.json'
import enUS from './i18n/en-US.json'

export const PLUGIN_ID = 'export-pdf'
export const PLUGIN_VERSION = '0.1.0'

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

export { exportToPdf, detectUnsupportedCssReason, MM_TO_PT } from './exporter.js'
export { parseSvgVector, drawSvgVectorOnPdfPage, parseHexRgb } from './svg-vector.js'
export { isWinAnsiSafe } from './fonts.js'
export type {
  PdfExportOptions,
  PdfExportResult,
  PdfExportWarning,
  PdfLayoutMode,
  FontBytesLoader,
  ElementRasterizer,
  RasterizedPayload,
} from './types.js'
