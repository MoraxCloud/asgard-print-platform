// 导出插件接入：import 即注册三款官方导出插件，宿主按格式取用即可。
// pages 由插件内部依据 template + printData 重新解析分页；这里复用与预览同一条
// renderInBrowser 链路，取逐物理页纸面尺寸交给插件。
import { getExportPluginByFormat } from '@worm-print-platform/core'
import { renderHtmlPages, browserCodeRenderer } from '@worm-print-platform/core/browser'
import '@worm-print-platform/plugin-export-xlsx'
import '@worm-print-platform/plugin-export-pdf'
import '@worm-print-platform/plugin-export-ofd'

/** 本示例支持的导出格式 */
export const EXPORT_FORMATS = [
  { format: 'xlsx', label: '导出 Excel（.xlsx）' },
  { format: 'pdf', label: '导出 PDF' },
  { format: 'ofd', label: '导出 OFD' },
]

/**
 * 渲染一次拿到完整 HTML 与逐物理页纸面尺寸，作为导出插件的 pages 输入；
 * PDF 插件直接复用该 HTML 实测排版，避免二次渲染导致与预览不一致。
 */
async function resolveExportPages(templateJson, printData, baseUrl) {
  const { html, pageCount, paperMm, pagePaperMm } = await renderHtmlPages(
    templateJson, printData, baseUrl, browserCodeRenderer,
  )
  return Array.from({ length: pageCount }, (_, index) => {
    const paper = pagePaperMm?.[index] ?? paperMm
    return { html: index === 0 ? html : '', widthMm: paper.width, heightMm: paper.height }
  })
}

/** 只透传当前格式关心的选项，避免把无关键塞给插件 */
function buildPluginOptions(format, filename, baseUrl) {
  const options = {}
  if (filename) options.filename = filename
  if (format === 'xlsx') options.nonTableStrategy = 'warn'
  if (format === 'pdf' && baseUrl) options.baseUrl = baseUrl
  return options
}

/**
 * 导出入口：解析插件 → 渲染纸面 → 调插件生成文件，最后触发浏览器下载。
 * 任一步骤失败都抛出带格式前缀的错误，调用方只需集中提示。
 * @returns {Promise<{ filename: string, blob: Blob }>}
 */
export async function exportDocument(format, templateJson, printData, baseUrl) {
  const plugin = getExportPluginByFormat(format)
  if (!plugin) {
    throw new Error(`${format.toUpperCase()} 导出插件未注册，请确认已安装 @worm-print-platform/plugin-export-${format}`)
  }
  try {
    const pages = await resolveExportPages(templateJson, printData, baseUrl)
    const data = Array.isArray(printData) ? (printData[0] ?? {}) : printData
    const result = await plugin.export(
      { pages, template: templateJson, printData: data },
      buildPluginOptions(format, undefined, baseUrl),
    )
    downloadBlob(result.filename, result.blob)
    return result
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`${format.toUpperCase()} 导出失败：${reason}`)
  }
}

/** 触发浏览器下载；宿主也可自行处理 blob（如上传服务端） */
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
