// print-core/src/print/multi-template.ts
// 多页面模板（固定顺序版式组合）：归一化校验 + 字体合并 + 整份文档组合
// 核心业务逻辑，纯字符串/纯类型，不依赖 DOM——可脱离浏览器单测

import { t as tr } from '../i18n/index.js'
import type {
  TemplateData,
  PageLayout,
  CodeRenderer,
  ElementRenderers,
  MultiPageTemplateData,
} from '../render/types.js'
import { getOutputPaperDimensions, getPaperDimensions, isContinuousPaper } from '../render/types.js'
import { renderFinalPages, wrapHtmlDocument } from '../render/html-generator.js'
import {
  buildBasePageCss,
  buildPageGeometryCss,
  buildPageRuleCss,
  COPY_BREAK_CSS,
} from '../render/css-builder.js'
import { buildFontFaceCss, normalizeFontQuery } from './fonts.js'
import type { PrintFontDeclaration } from './fonts.js'
import { evaluatePageVisibility, type PageVisibilityContext } from './page-visibility.js'
import { PrintFailure } from './errors.js'

/** 页面名用于错误上下文：`第 N 页「封面」` */
function pageLabel(p: TemplateData, index: number): string {
  return p.name ? tr('diagnostic.multiTemplate.pageLabelNamed', { index: index + 1, name: p.name }) : tr('diagnostic.multiTemplate.pageLabelPlain', { index: index + 1 })
}

/**
 * 归一化模板为页面模板数组：
 * - 单模板（TemplateData）→ `[t]`，路径不变；
 * - 多页面模板（{ pages }）→ 展开 pages，执行多模板校验；
 * - `pages` 恰好 1 页时按单模板语义返回（保持一致性）。
 *
 * 校验在 pipeline 入口统一抛出，render 服务与设计器预览共用。
 */
export function normalizeTemplate(
  templateJson: TemplateData | MultiPageTemplateData,
): TemplateData[] {
  const pages = isMultiPageTemplate(templateJson)
    ? templateJson.pages
    : [templateJson]

  if (pages.length === 0) {
    throw new Error(tr('diagnostic.multiTemplate.emptyPages'))
  }
  if (pages.length === 1) return pages

  const firstPaper = getPaperDimensions(pages[0]!)
  pages.forEach((p, i) => {
    if (isContinuousPaper(p)) {
      throw new Error(tr('diagnostic.multiTemplate.continuous', { page: pageLabel(p, i) }))
    }
    if (p.tiling?.enabled === true) {
      throw new Error(tr('diagnostic.multiTemplate.tiling', { page: pageLabel(p, i) }))
    }
    const d = getPaperDimensions(p)
    // 同一纸型允许横纵向互换（A4 纵 210×297 / 横 297×210），逐页方向可在一份文档中混排。
    // 仍拒绝不同纸型（如 A4/A3）——旋转尺寸只是宽高互换，不允许任意尺寸。
    const sameSize = d.width === firstPaper.width && d.height === firstPaper.height
    const rotatedSize = d.width === firstPaper.height && d.height === firstPaper.width
    if (!sameSize && !rotatedSize) {
      throw new Error(
        tr('diagnostic.multiTemplate.paperMismatch', { page: pageLabel(p, i), width: d.width, height: d.height, firstWidth: firstPaper.width, firstHeight: firstPaper.height }),
      )
    }
  })
  return pages
}

/** 是否多页面模板 wrapper（含 pages 数组）；与 normalizeTemplate 的判据一致 */
export function isMultiPageTemplate(
  templateJson: TemplateData | MultiPageTemplateData,
): templateJson is MultiPageTemplateData {
  return Array.isArray((templateJson as MultiPageTemplateData).pages)
}

/** 评估页面模板是否可见（支持静态 visible、page.dynamic.visible 与 page.rules，可选页码上下文） */
export function isPageTemplateVisible(
  page: TemplateData,
  data: Record<string, any> = {},
  ctx?: PageVisibilityContext,
): boolean {
  return evaluatePageVisibility(page, data, ctx).visible
}

/**
 * 合并各页模板的字体声明：按 normalizeFontQuery(family) 去重，保留首个声明的主配置并合并 aliases 并集。
 * 三端据此生成同一份 @font-face，不依赖各端系统字体。
 */
export function mergeFontDeclarations(pages: TemplateData[]): PrintFontDeclaration[] {
  const byKey = new Map<string, PrintFontDeclaration>()
  const order: string[] = []
  for (const p of pages) {
    for (const f of p.fonts ?? []) {
      const key = normalizeFontQuery(f.family)
      if (!key) continue
      const existing = byKey.get(key)
      if (!existing) {
        order.push(key)
        byKey.set(key, f)
      } else if (f.aliases?.length) {
        const union = Array.from(new Set([...(existing.aliases ?? []), ...f.aliases]))
        byKey.set(key, { ...existing, aliases: union })
      }
    }
  }
  return order.map(k => byKey.get(k)!)
}

/** 多页面模板单份产物（对应一份业务数据） */
export interface MultiPageCopyInput {
  /** 该份数据绑定后的页面模板（顺序与模板一致；formatter 已求值） */
  boundPages: TemplateData[]
  /** 各页面模板的分页结果（顺序与模板一致） */
  layoutsPerPage: PageLayout[][]
  /** 该份原始数据（水印层使用） */
  data: Record<string, any>
  /** 各页面模板的码值渲染器（顺序与模板一致）；缺省降级文本占位 */
  codeRenderers?: Array<CodeRenderer | undefined>
  /** 各页面模板的图表渲染器（顺序与模板一致）；缺省降级占位 */
  /** 各页面模板的通用扩展元素渲染器（P2，顺序与模板一致） */
  renderersPerPage?: Array<ElementRenderers | undefined>
  /** 表格图片单元格的站点/相对资源基址 */
  baseUrl?: string
}

export interface MultiPageDocument {
  html: string
  pageCount: number
  /** 按物理页顺序展开的出纸尺寸（含方向与内容旋转）；多页横纵混排时各页尺寸不同 */
  pagePaperMm: Array<{ width: number; height: number }>
  /** 展平的全局页码 PageLayout（调试用；pageIndex 份内全局连续） */
  pageLayouts: PageLayout[]
}

/**
 * 组合多页面模板整份文档（单份或多份批量）。
 *
 * 语义：
 * - 每份数据 = 一份完整多页文档（封面+内容+条款），页码份内全局连续；
 * - 每个页面模板产出整页 .print-page 序列，模板间即整页边界（下一模板必然新开一页）；
 * - 各页模板的字体声明合并、几何 CSS 按 .mt-N 作用域化；
 * - CSS 按模板集合计算一次（各份模板结构相同），份间仅拼接片段。
 */
export function composeMultiPageDocument(
  copies: MultiPageCopyInput[],
): MultiPageDocument {
  if (copies.length === 0) {
    throw new Error(tr('diagnostic.multiTemplate.emptyData'))
  }
  // 无可见物理页的份不输出；全部份都无可见页时按业务错误终止
  const effectiveCopies = copies.filter(copy =>
    copy.layoutsPerPage.some(layouts => layouts.length > 0))
  if (effectiveCopies.length === 0) {
    throw new PrintFailure('NO_PRINTABLE_PAGE', tr('service.noPrintablePage'))
  }
  const templates = effectiveCopies[0]!.boundPages

  // 命名纸张规则按页绑定：同一纸型可在同一份文档内横纵向混排。
  // 每页模板输出一条命名 @page mt-N + 把该页 .print-page 绑定到该命名页。
  // CSS 仍按全部原始页面模板输出，隐藏模板保留绑定信息与空 layouts，保证跨份 mt-i 作用域稳定。
  const css =
    buildFontFaceCss(mergeFontDeclarations(templates)) +
    [
      buildBasePageCss(),
      ...templates.flatMap((t, i) => [
        buildPageRuleCss(t, undefined, `mt-${i}`),
        `.mt-${i}.print-page { page: mt-${i}; }`,
        buildPageGeometryCss(t, `.mt-${i}`),
      ]),
      ...(effectiveCopies.length > 1 ? [COPY_BREAK_CSS] : []),
    ].join('\n\n')

  // 份内全局页码：每份从 0 基页号重新累计，{pageIndex}/{totalPages} 份内生效；隐藏模板不占页号
  const bodyInner = effectiveCopies
    .map((copy) => {
      const totalPages = copy.layoutsPerPage.reduce((s, ls) => s + ls.length, 0)
      let offset = 0
      const fragments = copy.layoutsPerPage.map((layouts, i) => {
        if (layouts.length === 0) return ''
        const html = renderFinalPages(
          copy.boundPages[i]!,
          layouts,
          copy.data,
          { codeRenderer: copy.codeRenderers?.[i], renderers: copy.renderersPerPage?.[i], baseUrl: copy.baseUrl },
          {
            pageOffset: offset,
            totalPages,
            pageClass: `mt-${i}`,
          },
        )
        offset += layouts.length
        return html
      }).filter(Boolean)
      const pages = fragments.join('\n')
      // 批量时份间包 .print-copy 隔离；单份直接作为文档主体
      return effectiveCopies.length > 1 ? `<section class="print-copy">\n${pages}\n</section>` : pages
    })
    .join('\n')

  const pageCount = effectiveCopies.reduce(
    (sum, c) => sum + c.layoutsPerPage.reduce((s, ls) => s + ls.length, 0),
    0,
  )

  // 展平：份内全局 pageIndex + 逐物理页出纸尺寸（顺序与最终 HTML 的物理页一致）
  const pageLayouts: PageLayout[] = []
  const pagePaperMm: MultiPageDocument['pagePaperMm'] = []
  let g = 0
  for (const c of effectiveCopies) {
    for (const [i, ls] of c.layoutsPerPage.entries()) {
      if (ls.length === 0) continue
      const paper = getOutputPaperDimensions(c.boundPages[i]!)
      for (const p of ls) {
        pageLayouts.push({ ...p, pageIndex: g++ })
        pagePaperMm.push({ ...paper })
      }
    }
  }

  return {
    html: wrapHtmlDocument(css, bodyInner),
    pageCount,
    pagePaperMm,
    pageLayouts,
  }
}
