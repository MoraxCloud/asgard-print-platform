// 此处保持单位换算的跨端一致性，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​‌‌​​​‌‌​​‌‌​​‌‌​‌‌​​‌‌​​​‌‌​​​​​​‌‌​​​‌​​‌‌​​​‌​​‌‌​​‌‌​​‌‌​‌​​​​‌‌​​​‌​​‌‌​‌‌​​‌‌​​​‌‌​‌‌​​‌‌​​​‌‌‌​​​​‌‌​​‌​​​‌‌​​​‌​​‌‌​​​‌​⁠
import {
  defineExportPlugin,
  registerExportPlugin,
  registerPluginMessages,
  type ExportInput,
  type PrintExportPlugin,
} from '@worm-print-platform/core'
import { exportToOfd, resolveFontUrl } from './exporter.js'
import { OfdFontValidationError, type OfdExportOptions, type OfdExportResult } from './types.js'
import zhCN from './i18n/zh-CN.json'
import enUS from './i18n/en-US.json'

export const PLUGIN_ID = 'export-ofd'
export const PLUGIN_VERSION = '0.2.0'

registerPluginMessages('zh-CN', PLUGIN_ID, zhCN[PLUGIN_ID])
registerPluginMessages('en-US', PLUGIN_ID, enUS[PLUGIN_ID])

export const exportOfdPlugin: PrintExportPlugin = defineExportPlugin({
  id: PLUGIN_ID,
  version: PLUGIN_VERSION,
  formats: ['ofd'],
  export(input: ExportInput, options?: Record<string, unknown>): Promise<OfdExportResult> {
    return exportToOfd(input, options as OfdExportOptions | undefined)
  },
})

/** 模块加载时自动注册到 core 全局导出插件注册表 */
export const disposeExportOfdPlugin = registerExportPlugin(exportOfdPlugin)

export { exportToOfd, resolveFontUrl }
export { OfdFontValidationError }
export { probeDocument, parseCssColor, toCharAdvancesMm, extractTextLineBoxes } from './dom-probe.js'
export { parseSvgVector, svgToOfdObjects } from './svg-vector.js'
export {
  OFD_NS,
  fmtMm,
  escapeXml,
  parseCssColorToRgb,
  buildOfdRootXml,
  buildDocumentXml,
  buildPublicResXml,
  buildDocumentResXml,
  buildPageContentXml,
  buildSignaturesXml,
} from './ofd-xml.js'
export type {
  OfdExportOptions,
  OfdExportResult,
  OfdExportWarning,
  OfdRenderMode,
  OfdFontAsset,
  PageBitmapPayload,
  PageBitmapRenderer,
  FontGlyphChecker,
} from './types.js'
export type { DrawCommand, ProbedPage } from './dom-probe.js'
