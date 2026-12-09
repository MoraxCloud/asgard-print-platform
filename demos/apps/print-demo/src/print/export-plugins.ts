/**
 * 导出插件接入示例：演示宿主如何接入 Excel / PDF / OFD 三款官方导出插件。
 *
 * 三款插件都是「import 即注册」：模块导入时调用 registerExportPlugin，宿主只需按格式取用。
 * 导出的 pages 由插件内部依据 template + printData 重新解析分页，宿主按浏览器链路渲染出
 * 纸面尺寸即可；这里复用与 PrintHtmlPreview 相同的 renderHtmlPages 链路取纸面尺寸。
 */
import { getExportPluginByFormat } from '@worm-print-platform/core'
import type { PrintExportPlugin, PrintTemplateData, RenderedPage } from '@worm-print-platform/core'
import { browserCodeRenderer, renderHtmlPages } from '@worm-print-platform/core/browser'
import '@worm-print-platform/plugin-export-xlsx'
import '@worm-print-platform/plugin-export-pdf'
import '@worm-print-platform/plugin-export-ofd'

/** 本示例支持的导出格式 */
export type ExportFormat = 'xlsx' | 'pdf' | 'ofd'

/** 导出选项：各格式专属参数按需透传，未声明的键由插件自行取默认值 */
export interface HostExportOptions {
  /** 图片等相对资源基址，与预览链路保持一致 */
  baseUrl?: string
  /** 文件名（不含扩展名由插件补齐） */
  filename?: string
  /** Excel：分 sheet 或连续行 */
  multiPageMode?: 'sheet-per-page' | 'continuous'
  /** Excel：非表格元素策略 */
  nonTableStrategy?: 'embed' | 'warn'
  /** PDF：裁切或按 A4 拼版 */
  layoutMode?: 'crop' | 'a4-tile'
  /** OFD：矢量或位图 */
  renderMode?: 'vector' | 'bitmap'
  /** OFD：复杂 CSS 自动回退为位图 */
  fallbackToBitmap?: boolean
}

/** 导出失败时抛出的统一错误，便于 UI 层集中提示 */
export class ExportPluginError extends Error {
  constructor(readonly format: ExportFormat, override readonly cause?: unknown) {
    super(exportErrorMessage(format, cause))
    this.name = 'ExportPluginError'
  }
}

function exportErrorMessage(format: ExportFormat, cause: unknown): string {
  const reason = cause instanceof Error ? cause.message : String(cause ?? '未知错误')
  return `${format.toUpperCase()} 导出失败：${reason}`
}

/** 取已注册的插件；插件未注册时给出可操作的错误信息而不是 undefined */
export function resolveExportPlugin(format: ExportFormat): PrintExportPlugin {
  const plugin = getExportPluginByFormat(format)
  if (!plugin) {
    throw new ExportPluginError(format, new Error(`导出插件未注册，请确认已安装 @worm-print-platform/plugin-export-${format}`))
  }
  return plugin
}

/** 按浏览器链路渲染一次，拿到完整 HTML 与逐物理页纸面尺寸，供导出插件直接复用（不重复渲染 HTML） */
export async function renderPagesForExport(
  template: PrintTemplateData,
  printData: Record<string, unknown> | Record<string, unknown>[],
  baseUrl?: string,
): Promise<RenderedPage[]> {
  const { html, pageCount, paperMm, pagePaperMm } = await renderHtmlPages(
    template,
    printData,
    baseUrl,
    browserCodeRenderer,
  )
  return Array.from({ length: pageCount }, (_, index) => {
    const paper = pagePaperMm?.[index] ?? paperMm
    return { html: index === 0 ? html : '', widthMm: paper.width, heightMm: paper.height }
  })
}

/**
 * 导出入口：解析插件 → 渲染纸面 → 调插件生成文件。
 * 任一步骤失败统一包成 ExportPluginError，调用方只需处理一种错误。
 */
export async function exportDocument(
  format: ExportFormat,
  template: PrintTemplateData,
  printData: Record<string, unknown> | Record<string, unknown>[],
  options: HostExportOptions = {},
): Promise<{ filename: string; blob: Blob }> {
  try {
    const plugin = resolveExportPlugin(format)
    const pages = await renderPagesForExport(template, printData, options.baseUrl)
    const result = await plugin.export(
      { pages, template, printData: toPrintDataMap(printData) },
      buildPluginOptions(format, options),
    )
    return { filename: result.filename, blob: result.blob }
  } catch (e) {
    if (e instanceof ExportPluginError) throw e
    throw new ExportPluginError(format, e)
  }
}

/** 批量数据按首页份数喂给插件；插件内部按 template 解析，这里只保证类型对齐 */
function toPrintDataMap(
  printData: Record<string, unknown> | Record<string, unknown>[],
): Record<string, unknown> {
  return Array.isArray(printData) ? (printData[0] ?? {}) : printData
}

/** 只透传当前格式关心的选项，避免把无关键塞给插件 */
function buildPluginOptions(
  format: ExportFormat,
  options: HostExportOptions,
): Record<string, unknown> {
  const base = {
    ...(options.filename ? { filename: options.filename } : {}),
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
  }
  if (format === 'xlsx') {
    return {
      ...base,
      ...(options.multiPageMode ? { multiPageMode: options.multiPageMode } : {}),
      ...(options.nonTableStrategy ? { nonTableStrategy: options.nonTableStrategy } : {}),
    }
  }
  if (format === 'pdf') {
    return {
      ...base,
      ...(options.layoutMode ? { layoutMode: options.layoutMode } : {}),
    }
  }
  return {
    ...base,
    ...(options.renderMode ? { renderMode: options.renderMode } : {}),
    ...(options.fallbackToBitmap === undefined ? {} : { fallbackToBitmap: options.fallbackToBitmap }),
  }
}

/** 触发浏览器下载；宿主也可自行处理 blob（如上传到服务端或走 silent print 通道） */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
