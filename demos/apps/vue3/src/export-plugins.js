// 导出插件接入：import 即注册两款官方导出插件，宿主按格式取用即可。
// pages 由插件内部依据 template + printData 重新解析分页；这里复用与预览同一条
// renderInBrowser 链路，取逐物理页纸面尺寸交给插件。
import { getExportPluginByFormat } from '@worm-print-platform/core'
import { renderHtmlPages, browserCodeRenderer, createBrowserSystemFontProvider, isLocalFontAccessSupported } from '@worm-print-platform/core/browser'
import '@worm-print-platform/plugin-export-pdf'
import '@worm-print-platform/plugin-export-ofd'
import { DEMO_FONT_FAMILY, DEMO_FONT_PATH, buildHostFontMap, hasTemplateFonts, isTrueTypeFont } from './demo-fonts.js'

/** 本示例支持的导出格式 */
export const EXPORT_FORMATS = [
  { format: 'pdf', label: '导出 PDF' },
  { format: 'ofd', label: '导出 OFD' },
]

let demoFontBytesPromise
/** 懒加载并缓存示例字体字节，多个族名共享同一份 ArrayBuffer */
function loadDemoFontBytes(baseUrl) {
  if (!demoFontBytesPromise) {
    // baseUrl 可能不带结尾斜杠（子路径部署），补齐后再拼字体路径
    const root = `${(baseUrl || window.location.href).replace(/\/+$/, '')}/`
    const url = new URL(DEMO_FONT_PATH, root)
    demoFontBytesPromise = fetch(url).then(async response => {
      if (!response.ok) throw new Error(`示例字体加载失败：${response.status} ${url}`)
      const bytes = await response.arrayBuffer()
      if (!isTrueTypeFont(bytes)) {
        throw new Error(`示例字体加载失败：${url} 返回的不是有效 TrueType 字体`)
      }
      return bytes
    }).catch(error => {
      demoFontBytesPromise = undefined
      throw error
    })
  }
  return demoFontBytesPromise
}

/**
 * 渲染一次拿到完整 HTML 与逐物理页纸面尺寸，作为导出插件的 pages 输入；
 * PDF 插件直接复用该 HTML 实测排版，避免二次渲染导致与预览不一致。
 */
async function resolveExportPages(templateJson, printData, baseUrl) {
  // 导出页解析与导出插件同用系统字体回退口径，缺失字体不再作为阻断级告警输出。
  const { html, pageCount, paperMm, pagePaperMm } = await renderHtmlPages(
    templateJson, printData, baseUrl, browserCodeRenderer, { fontPolicy: 'system-fallback' },
  )
  return Array.from({ length: pageCount }, (_, index) => {
    const paper = pagePaperMm?.[index] ?? paperMm
    return { html: index === 0 ? html : '', widthMm: paper.width, heightMm: paper.height }
  })
}

/** 组装插件公共选项，避免把无关键塞给插件 */
async function buildPluginOptions(baseUrl, templateJson) {
  // 导出与预览同用系统字体回退口径：模板未声明在线字体时回落本机/宿主字体并告警，不阻断导出。
  const options = { fontPolicy: 'system-fallback', ...(baseUrl ? { baseUrl } : {}) }
  // 宿主字体：族名 → 字节，插件按族名合并模板声明；只注入模板真正引用的族名，
  // 避免 OFD 这类按声明全量嵌入字体的格式把未使用字体也打进产物。
  const fontBytes = await loadDemoFontBytes(baseUrl)
  options.fonts = buildHostFontMap(templateJson, fontBytes)
  // 模板自带 fonts 声明时，默认字体交给插件按首个声明推导；否则兜底示例字体
  if (!hasTemplateFonts(templateJson)) options.defaultFontFamily = DEMO_FONT_FAMILY
  // system-fallback 策略下，浏览器可用 Local Font Access API 读取本机字体字节；
  // 不支持的环境不注入，插件会按原有校验给出明确错误。
  if (isLocalFontAccessSupported()) options.systemFontProvider = createBrowserSystemFontProvider()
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
      await buildPluginOptions(baseUrl, templateJson),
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
