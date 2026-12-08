import type { CodeRenderer, ExportResult, PrintTemplateElement } from '@worm-print-platform/core'

/** 输出纸张模式：按模板纸张裁切 / 按 A4 拼版 */
export type PdfLayoutMode = 'crop' | 'a4-tile'

export interface PdfExportWarning {
  code:
    | 'MISSING_FONT_GLYPHS'
    | 'RASTERIZED_ELEMENT'
    | 'IMAGE_UNSUPPORTED'
    | 'FONT_LOAD_FAILED'
    | 'TEMPLATE_EVAL_FAILED'
  elementId?: string
  elementType?: string
  fontFamily?: string
  pageIndex?: number
  rawFormatter?: string
  error?: string
  message: string
}

export interface RasterizedPayload {
  bytes: Uint8Array
  format: 'png' | 'jpeg'
}

export type FontBytesLoader = (url: string, family: string) => Promise<Uint8Array | ArrayBuffer | null>

export type ElementRasterizer = (
  element: PrintTemplateElement,
  context: { pageIndex: number; reason: string; widthMm: number; heightMm: number },
) => Promise<RasterizedPayload | null | undefined>

export interface PdfExportOptions {
  /** 输出文件名；缺省按模板名生成，自动补齐 .pdf */
  filename?: string
  /** 输出模式：'crop'（按模板纸张裁切，默认）或 'a4-tile'（按 A4 210×297mm 拼版） */
  layoutMode?: PdfLayoutMode
  /** A4 拼版时的网格间距（mm），默认 4mm */
  tileGapMm?: number
  /** A4 拼版时是否绘制裁切角标，默认 true */
  showCropMarks?: boolean
  /** 直接注入字体二进制（键为 fontFamily 名），用于中文字体子集嵌入 */
  fonts?: Record<string, Uint8Array | ArrayBuffer>
  /** 自定义字体 URL 加载器（缺省使用 fetch） */
  fontLoader?: FontBytesLoader
  /** 条码/二维码 SVG 渲染器；提供后以矢量路径写入 PDF */
  codeRenderer?: CodeRenderer
  /** 不支持 CSS 特性（渐变/滤镜等）时的局部栅格化回调 */
  rasterizeElement?: ElementRasterizer
  /** 连续计算的时间片预算（ms），超过即让出主线程，默认 16ms（确保不阻塞 > 100ms） */
  chunkBudgetMs?: number
  /** 告警回调 */
  onWarning?: (warning: PdfExportWarning) => void
  /** 是否在 PDF 文档信息中写入标题与创建者 */
  title?: string
  author?: string
}

export interface PdfExportResult extends ExportResult {
  pageCount: number
  /** 每页物理尺寸（mm），供与 Render 服务做一致性校验 */
  pageSizesMm: Array<{ widthMm: number; heightMm: number }>
  warnings: PdfExportWarning[]
}
