// print-core/src/print/apply-text-fit.ts
// 自动缩小结果回写：测量趟的缩写在页面内完成（改的是 DOM 字号），无法自己带出文档，
// 因此把 DOM 执行器返回的字号清单写回绑定后的模板，最终趟才能产出与测量同口径的 HTML。
// 回写的都是绑定产物上的内部字段（元素 _fitFontSize、单元格 fittedFontSize），不污染设计态数据。

import {
  parseCellFitKey,
  roundFontSize,
  type CellFitRowKind,
  type FitFontSize,
} from '../render/text-fit.js'
import { getRuntimeBlockInstance, type RuntimeBlockRegistry } from '../render/block-registry.js'
import type { TemplateData, TemplateElement } from '../render/types.js'

/** 单元格行类别 → 绑定后模板上的渲染行集合（由 data-binder 写入） */
const CELL_ROW_SOURCES: Record<CellFitRowKind, string> = {
  b: '_renderRows',
  st: '_subtotalTemplates',
  ft: '_footerRows',
  sm: '_summaryRows',
}

function writeCellFit(
  el: TemplateElement | undefined,
  kind: CellFitRowKind,
  rowIndex: number,
  colIndex: number,
  fontSizePt: number,
): void {
  const rows = el?.options?.[CELL_ROW_SOURCES[kind]] as
    | Array<{ cells?: Array<Record<string, any>> }>
    | undefined
  const cell = rows?.[rowIndex]?.cells?.[colIndex]
  if (cell) cell.fittedFontSize = roundFontSize(fontSizePt)
}

/**
 * 把自动缩小结果写回模板（原地修改）。
 * 元素级 key 命中元素 options._fitFontSize；单元格 key 命中渲染行单元格 fittedFontSize。
 * 带块前缀的单元格 key 先查顶层元素 ID，再经运行期块注册表定位嵌套表格绑定实例。
 * 未命中的 key 静默跳过：元素可能属于未参与测量的区域，不影响其余结果。
 */
export function applyTextFitSizes(
  template: TemplateData,
  fits: FitFontSize[] | undefined,
  registry?: RuntimeBlockRegistry,
): void {
  if (!fits || fits.length === 0) return
  const index = new Map<string, TemplateElement>()
  const collect = (elements?: TemplateElement[]): void => {
    for (const el of elements ?? []) index.set(el.id, el)
  }
  collect(template.elements)
  collect(template.header?.elements)
  collect(template.footer?.elements)
  const blocks = registry ?? (template as TemplateData & { _runtimeBlocks?: RuntimeBlockRegistry })._runtimeBlocks

  for (const fit of fits) {
    const parsed = parseCellFitKey(fit.key)
    if (!parsed) {
      const el = index.get(fit.key)
      if (el) el.options._fitFontSize = roundFontSize(fit.fontSizePt)
      continue
    }
    const el = index.get(parsed.elementId)
    if (el) {
      writeCellFit(el, parsed.kind, parsed.rowIndex, parsed.colIndex, fit.fontSizePt)
      continue
    }
    const info = blocks?.byKey.get(parsed.blockKey ?? parsed.elementId)
    const instance = info ? getRuntimeBlockInstance(info) : undefined
    writeCellFit(instance, parsed.kind, parsed.rowIndex, parsed.colIndex, fit.fontSizePt)
  }
}
