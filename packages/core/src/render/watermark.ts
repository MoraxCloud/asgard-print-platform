// print-core/src/render/watermark.ts
// 水印公共逻辑（同构：Node 服务端 PDF / 浏览器预览 / 静默打印客户端 / 设计器画布共用），
// 保证「设计模板、预览、打印」三端水印完全一致。
//
// 渲染方式：**显式矢量瓦片**——按纸张尺寸算出瓦片网格，逐块输出内联 <svg> 元素。
// 严禁改回 CSS 平铺背景（background-repeat）：Chromium 打印/PDF 后端会把它编译成
// PDF 平铺图案（tiling pattern, PatternType 1），而出纸链路的 RIP（CUPS 过滤器/驱动
// 光栅化）会忽略图案矩阵，把水印放大约 3.1 倍（300dpi÷96px）、错位、铺乱。
// 根因与实测数据见 docs/superpowers/specs/2026-09-13-watermark-explicit-tiles-design.md。

import type { WatermarkOptions } from '../designer/types.js'
import { MM_PER_PX, PX_PER_MM } from '../unit-system.js'
import { getByPath } from '../utils.js'
import { evaluateTemplate, safeEval } from './expression-eval.js'
import { resolveSystemVariables, type SystemVariableContext } from './data-binder.js'

export { MM_PER_PX, PX_PER_MM } from '../unit-system.js'

/** 历史模板的 px 原值：仅用于按 px 语义解析未迁移的瓦片，新模板一律写 mm */
const WATERMARK_LEGACY_PX = {
  tileWidth: 260,
  tileHeight: 180,
  minTileWidth: 140,
  minTileHeight: 100,
} as const

/** 水印默认值（与设计器 CanvasPaper 历史行为一致；瓦片尺寸为 mm，字号为 pt） */
export const WATERMARK_DEFAULTS = {
  color: '#cccccc',
  opacity: 0.15,
  rotate: -30,
  /** 瓦片默认尺寸（mm）：决定平铺疏密，默认 68.7917×47.625（等价历史 260×180 CSS px） */
  tileWidth: 68.7917,
  tileHeight: 47.625,
  /** 瓦片下限（mm），防止文字裁剪/异常平铺 */
  minTileWidth: 37.0417,
  minTileHeight: 26.4583,
  /** 字号（pt）：缺省 12pt（等价历史 16 CSS px），可在 8–72pt 内配置；密度只改变平铺疏密，不改字号 */
  fontSize: 12,
  /** 字号下限（pt）：过小的水印在纸面不可辨识 */
  minFontSize: 8,
  /** 字号上限（pt）：过大的字会在瓦片内互相裁切 */
  maxFontSize: 72,
} as const

/** 密度预设：调大瓦片 → 更疏；调小 → 更密；显示文案走 constants 命名空间 */
export const WATERMARK_DENSITY_PRESETS: Record<string, { width: number; height: number; labelKey: string }> = {
  dense: { width: 52.9167, height: 31.75, labelKey: 'constants.watermark.density.dense' },
  medium: { width: 68.7917, height: 47.625, labelKey: 'constants.watermark.density.medium' },
  loose: { width: 89.9583, height: 68.7917, labelKey: 'constants.watermark.density.loose' },
}

function clampTile(value: number | undefined, fallback: number, min: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.max(min, round4(n))
}

/** 字号夹取到 [minFontSize, maxFontSize]（pt）；缺省/非法值回退默认字号 */
export function resolveFontSize(wm?: WatermarkOptions): number {
  const raw = wm?.fontSize
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : WATERMARK_DEFAULTS.fontSize
  return round4(Math.min(WATERMARK_DEFAULTS.maxFontSize, Math.max(WATERMARK_DEFAULTS.minFontSize, n)))
}

/**
 * 校验并输出瓦片宽高（mm）。
 * `tileUnit` 缺省视为 px（水印瓦片历史上以 CSS px 配置），因此存量模板尚未迁移时
 * 也按原语义换算，不会把 260px 当成 260mm。
 */
export function resolveTileSize(wm?: WatermarkOptions): { width: number; height: number } {
  const isMm = wm?.tileUnit === 'mm'
  const toMm = (value: number | undefined, legacyPx: number, legacyMinPx: number, minMm: number): number => {
    if (isMm) return clampTile(value, round4(legacyPx * MM_PER_PX), minMm)
    return round4(clampTile(value, legacyPx, legacyMinPx) * MM_PER_PX)
  }
  return {
    width: toMm(wm?.tileWidth, WATERMARK_LEGACY_PX.tileWidth, WATERMARK_LEGACY_PX.minTileWidth, WATERMARK_DEFAULTS.minTileWidth),
    height: toMm(wm?.tileHeight, WATERMARK_LEGACY_PX.tileHeight, WATERMARK_LEGACY_PX.minTileHeight, WATERMARK_DEFAULTS.minTileHeight),
  }
}

/** 水印是否可见（向后兼容：无 mode 时按 fixed，content 非空即显示） */
export function isWatermarkVisible(wm?: WatermarkOptions | null): boolean {
  if (!wm) return false
  if (!wm.mode || wm.mode === 'fixed') {
    return !!wm.content && wm.content.trim().length > 0
  }
  return !!wm.binding && wm.binding.trim().length > 0
}

/**
 * 解析水印文本。
 * - fixed：取 content；
 * - binding：支持字段路径（order.no）、花括号表达式（{order.no}、CONCAT/DATE(...)），
 *   取不到值时依次回退 testData → [binding]；
 * - 表达式可直接使用系统变量（{printDate} 打印日期、{printTime} 打印时间、
 *   {pageIndex} 当前页码、{totalPages} 总页数）——即表达式弹框「变量」里的选项；
 * - timestamp 开启时追加时间（format 指定格式，缺省 YYYY-MM-DD HH:mm），
 *   为存量模板保留，配置面板已不再提供该开关（改用 {printDate}/{printTime}）。
 */
export function resolveWatermarkText(
  wm: WatermarkOptions | undefined,
  printData?: Record<string, any> | Record<string, any>[],
  systemVars?: Partial<SystemVariableContext>,
): string {
  if (!wm) return ''
  let text = ''

  if (!wm.mode || wm.mode === 'fixed') {
    text = wm.content ?? ''
  } else if (typeof wm.binding === 'string' && wm.binding.trim()) {
    const binding = wm.binding.trim()
    const data = Array.isArray(printData) ? (printData[0] ?? {}) : (printData ?? {})
    // 系统变量与业务数据合并（业务数据同名时优先，便于宿主覆盖）
    const ctx: Record<string, any> = { ...resolveSystemVariables(), ...systemVars, ...data }
    let resolved: unknown
    if (binding.includes('{')) {
      resolved = evaluateTemplate(binding, ctx)
    } else {
      try {
        resolved = safeEval(binding, ctx)
      } catch {
        resolved = undefined
      }
      // 纯路径兜底（safeEval 对含点的扁平 key/异常路径取不到时）
      if (resolved == null || typeof resolved === 'object') {
        resolved = getByPath(data, binding)
      }
    }
    if (resolved != null && typeof resolved !== 'object' && String(resolved) !== binding) {
      text = String(resolved)
    } else {
      // testData 被配置面板落成空串时视为「未填」：直接 `??` 会让空串通过，
      // 设计态（无业务数据）水印整层不渲染，只剩预览/打印能看到。
      const fallback = typeof wm.testData === 'string' ? wm.testData.trim() : ''
      text = fallback ? wm.testData! : `[${wm.binding}]`
    }
  }

  if (wm.timestamp && text) {
    text = `${text} ${formatTimestamp(wm.format)}`
  }
  return text
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** 时间格式化：token 支持 YYYY/MM/DD/HH/mm/ss，缺省 YYYY-MM-DD HH:mm */
export function formatTimestamp(format?: string): string {
  const fmt = format && format.trim() ? format : 'YYYY-MM-DD HH:mm'
  const d = new Date()
  const map: Record<string, string> = {
    YYYY: String(d.getFullYear()),
    MM: pad(d.getMonth() + 1),
    DD: pad(d.getDate()),
    HH: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds()),
  }
  return fmt.replace(/YYYY|MM|DD|HH|mm|ss/g, (k) => map[k] ?? k)
}

// ─── 瓦片网格（显式矢量瓦片） ───

/** 纸张尺寸（mm） */
export interface WatermarkPaper {
  width: number
  height: number
}

/** 单块瓦片在纸面坐标系中的位置与尺寸（mm，左上角原点） */
export interface WatermarkTile {
  leftMm: number
  topMm: number
  widthMm: number
  heightMm: number
}

/** 水印解析结果：文本 + 视觉参数 + 完整瓦片网格（HTML 与设计器画布共用同一份几何） */
export interface ResolvedWatermark {
  text: string
  color: string
  rotate: number
  opacity: number
  /** 瓦片内字号（pt；不随密度变化）。同时作为 SVG viewBox 的用户单位 */
  fontSizePt: number
  /** 瓦片尺寸（mm）：布局与落纸的唯一口径 */
  tileWidthMm: number
  tileHeightMm: number
  columns: number
  rows: number
  tiles: WatermarkTile[]
}

/** 保留 4 位小数，避免浮点噪声把 HTML 撑大 */
function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

function escXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * 解析水印并生成瓦片网格。
 * - 不可见（未配置/文本为空）返回 null；
 * - 网格覆盖整张纸：列数 = ceil(纸宽/瓦片宽)，行数 = ceil(纸高/瓦片高)，
 *   末列/末行超出部分由 .watermark-layer 的 overflow:hidden 裁掉（与背景平铺语义一致）。
 *
 * @param paperMm 最终纸张尺寸（mm）；连续纸须传探针推导后的纸高，保证网格与 @page 同源。
 */
export function resolveWatermarkLayout(
  wm: WatermarkOptions | undefined,
  printData: Record<string, any> | Record<string, any>[] | undefined,
  paperMm: WatermarkPaper,
  systemVars?: Partial<SystemVariableContext>,
): ResolvedWatermark | null {
  if (!isWatermarkVisible(wm)) return null
  const text = resolveWatermarkText(wm, printData, systemVars)
  if (!text) return null

  const tile = resolveTileSize(wm)
  const tileWidthMm = tile.width
  const tileHeightMm = tile.height
  const paper = {
    width: Math.max(0, Number.isFinite(paperMm?.width) ? paperMm.width : 0),
    height: Math.max(0, Number.isFinite(paperMm?.height) ? paperMm.height : 0),
  }
  const columns = Math.max(1, Math.ceil(paper.width / tileWidthMm))
  const rows = Math.max(1, Math.ceil(paper.height / tileHeightMm))

  const tiles: WatermarkTile[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      tiles.push({
        leftMm: round4(c * tileWidthMm),
        topMm: round4(r * tileHeightMm),
        widthMm: tileWidthMm,
        heightMm: tileHeightMm,
      })
    }
  }

  return {
    text,
    color: wm?.color || WATERMARK_DEFAULTS.color,
    rotate: wm?.rotate ?? WATERMARK_DEFAULTS.rotate,
    opacity: wm?.opacity ?? WATERMARK_DEFAULTS.opacity,
    fontSizePt: resolveFontSize(wm),
    tileWidthMm,
    tileHeightMm,
    columns,
    rows,
    tiles,
  }
}

/**
 * 生成单块瓦片的 `<svg>` 标记。
 * viewBox 以 mm 为用户单位、字号以 pt 书写，width/height 同样用 mm 落纸，
 * 因此瓦片在纸面上的物理尺寸恰好等于密度配置值，且全程不出现 CSS px。
 */
export function renderWatermarkTileSvg(layout: ResolvedWatermark, tile: WatermarkTile): string {
  const tileWidthMm = layout.tileWidthMm
  const tileHeightMm = layout.tileHeightMm
  const cx = tileWidthMm / 2
  const cy = tileHeightMm / 2
  const style =
    `left:${tile.leftMm}mm;top:${tile.topMm}mm;width:${tile.widthMm}mm;height:${tile.heightMm}mm`
  return `<svg class="watermark-tile" style="${style}" viewBox="0 0 ${tileWidthMm} ${tileHeightMm}" xmlns="http://www.w3.org/2000/svg">`
    + `<text x="${cx}" y="${cy}" font-size="${layout.fontSizePt}pt" fill="${layout.color}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${layout.rotate},${cx},${cy})">${escXml(layout.text)}</text>`
    + '</svg>'
}

/**
 * 生成单页水印层 HTML（放在 .print-page 内、所有内容之下的最底层）。
 * 不可见/文本为空时返回空串。
 */
export function renderWatermarkLayerHtml(
  wm: WatermarkOptions | undefined,
  printData: Record<string, any> | Record<string, any>[] | undefined,
  paperMm: WatermarkPaper,
  systemVars?: Partial<SystemVariableContext>,
): string {
  const layout = resolveWatermarkLayout(wm, printData, paperMm, systemVars)
  if (!layout) return ''
  const tiles = layout.tiles.map((t) => renderWatermarkTileSvg(layout, t)).join('\n')
  return `\n<div class="watermark-layer" style="opacity:${layout.opacity}">\n${tiles}\n</div>`
}
