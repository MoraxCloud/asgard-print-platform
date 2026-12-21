import { t } from '@worm-print-platform/core/i18n'
import { parseTransformScale, unscaleTransformedRect } from '@worm-print-platform/core'

import { mmToPx, pxToMm, pxToPt, ptToMm } from './units.js'
import type { OfdExportWarning } from './types.js'

export interface RgbaColor {
  r: number
  g: number
  b: number
  a: number
}

export interface ProbedBorderEdge {
  widthPt: number
  style: string
  color: RgbaColor
}

export type DrawCommand =
  | {
      kind: 'rect'
      xMm: number
      yMm: number
      widthMm: number
      heightMm: number
      fillColor?: RgbaColor
      borders?: Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>>
      borderRadiusMm?: number
      rotationDeg?: number
      opacity: number
      elementId?: string
    }
  | {
      kind: 'textLine'
      text: string
      xMm: number
      yMm: number
      widthMm: number
      heightMm: number
      fontFamily: string
      fontSizePt: number
      fontWeight: number
      color: RgbaColor
      rotationDeg?: number
      opacity: number
      elementId?: string
      /**
       * 逐码点步进（mm，长度 = 码点数 - 1），写入 OFD TextCode 的 DeltaX。
       * OFD 规范里 DeltaX 可缺省，但主流阅读器（含 ofdrw 2.3.x）缺省时按零步进绘制，
       * 多字符会挤在同一位置糊成黑块，因此必须显式给出。
       */
      charAdvancesMm?: number[]
    }
  | {
      kind: 'image'
      src: string
      xMm: number
      yMm: number
      widthMm: number
      heightMm: number
      objectFit?: string
      objectPosition?: string
      /** 剪裁剪裁档的 transform 放大系数（100% 为 1） */
      fitScale?: number
      fontFamily?: string
      rotationDeg?: number
      opacity: number
      elementId?: string
    }
  | {
      kind: 'svg'
      svgHtml: string
      xMm: number
      yMm: number
      widthMm: number
      heightMm: number
      fontFamily?: string
      opacity: number
      elementId?: string
    }

export interface ProbedPage {
  pageIndex: number
  widthMm: number
  heightMm: number
  commands: DrawCommand[]
  /**
   * 出纸转子：整页内容旋转角度与设计稿尺寸（mm）。
   * 存在时 commands 已按设计稿坐标系探测，绘制端需把对象整体旋到出纸页面。
   */
  rotor?: { angle: 90 | 180 | 270; designWidthMm: number; designHeightMm: number }
}

export interface ProbeDocumentOptions {
  pagePaperMm?: ReadonlyArray<{ widthMm: number; heightMm: number }>
  emitWarning?: (w: OfdExportWarning) => void
}

export function parseCssColor(raw?: string | null): RgbaColor | undefined {
  if (!raw) return undefined
  const c = raw.trim().toLowerCase()
  if (!c || c === 'transparent' || c === 'none') return undefined
  if (c === 'black') return { r: 0, g: 0, b: 0, a: 1 }
  if (c === 'white') return { r: 255, g: 255, b: 255, a: 1 }

  const rgbaMatch = c.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  )
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[1]))))
    const g = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[2]))))
    const b = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[3]))))
    let a = 1
    if (rgbaMatch[4] !== undefined) {
      a = rgbaMatch[4].endsWith('%') ? Number(rgbaMatch[4].slice(0, -1)) / 100 : Number(rgbaMatch[4])
    }
    if (!Number.isFinite(a) || a <= 0.001) return undefined
    return { r, g, b, a: Math.min(1, a) }
  }

  if (c.startsWith('#')) {
    const hex = c.slice(1)
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return {
        r: parseInt(hex[0]! + hex[0]!, 16),
        g: parseInt(hex[1]! + hex[1]!, 16),
        b: parseInt(hex[2]! + hex[2]!, 16),
        a: 1,
      }
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      }
    }
  }
  return undefined
}

function parseCssPx(raw?: string | null): number {
  if (!raw) return 0
  const m = raw.trim().match(/^(-?[\d.]+)(px|pt|mm)?$/i)
  if (!m) return 0
  const val = Number(m[1])
  if (!Number.isFinite(val)) return 0
  const unit = (m[2] ?? 'px').toLowerCase()
  if (unit === 'mm') return mmToPx(val)
  if (unit === 'pt') return val * (96 / 72)
  return val
}

function parseCssMm(raw?: string | null): number | undefined {
  if (!raw) return undefined
  const m = raw.trim().match(/^(-?[\d.]+)(mm|px|pt)$/i)
  if (!m) return undefined
  const val = Number(m[1])
  if (!Number.isFinite(val)) return undefined
  const unit = m[2]!.toLowerCase()
  if (unit === 'mm') return val
  if (unit === 'pt') return ptToMm(val)
  return pxToMm(val)
}

function parseFontWeight(raw?: string | null): number {
  if (!raw) return 400
  const lower = raw.trim().toLowerCase()
  if (lower === 'bold' || lower === 'bolder') return 700
  const n = Number(lower)
  return Number.isFinite(n) && n > 0 ? n : 400
}

function getElementRectPx(
  el: Element,
  pageOrigin: { left: number; top: number },
): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect()
  if (r && (r.width > 0 || r.height > 0)) {
    return { left: r.left, top: r.top, width: r.width, height: r.height }
  }
  const st = (el as HTMLElement).style
  return {
    left: pageOrigin.left + mmToPx(parseCssMm(st?.left) ?? 0),
    top: pageOrigin.top + mmToPx(parseCssMm(st?.top) ?? 0),
    width: mmToPx(parseCssMm(st?.width) ?? 0),
    height: mmToPx(parseCssMm(st?.height) ?? 0),
  }
}

function extractBorders(
  cs: CSSStyleDeclaration,
): Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>> | undefined {
  const out: Partial<Record<'top' | 'right' | 'bottom' | 'left', ProbedBorderEdge>> = {}
  const sides = [
    ['top', cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
    ['right', cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor],
    ['bottom', cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor],
    ['left', cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor],
  ] as const
  let any = false
  for (const [side, wRaw, sRaw, cRaw] of sides) {
    const style = (sRaw ?? '').trim().toLowerCase()
    if (!style || style === 'none' || style === 'hidden') continue
    const widthPx = parseCssPx(wRaw)
    if (widthPx <= 0.05) continue
    const color = parseCssColor(cRaw)
    if (!color) continue
    out[side] = { widthPt: pxToPt(widthPx), style, color }
    any = true
  }
  return any ? out : undefined
}

/**
 * 把字符级横坐标（px）换算为相邻字符步进（mm），供 OFD TextCode 的 DeltaX 使用。
 * Range 量测在极窄行距/特殊字形下仍可能给出非正步，这里兜底为正值，禁止输出 0/负数。
 * @param fontSizePx 当前元素字号（px），所有正步都不可用时按一个码点宽度估计
 * @param onFallback 发生兜底时回调一次，供调用方发告警
 */
export function toCharAdvancesMm(
  charLeftsPx: readonly number[],
  fontSizePx: number,
  onFallback?: () => void,
): number[] | undefined {
  if (charLeftsPx.length < 2) return undefined
  const steps = charLeftsPx.slice(1).map((left, i) => pxToMm(left - charLeftsPx[i]!))
  const isPositive = (v: number) => Number.isFinite(v) && v > 0
  const medianOf = (values: readonly number[]) => {
    if (values.length === 0) return undefined
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]!
  }
  const allPositive = steps.filter(isPositive)
  const fontStep = pxToMm(fontSizePx)
  let repaired = false
  const advances = steps.map((step, i) => {
    if (isPositive(step)) return step
    repaired = true
    const neighbors = [steps[i - 1], steps[i + 1]].filter((v): v is number => v !== undefined && isPositive(v))
    return medianOf(neighbors) ?? medianOf(allPositive) ?? (fontStep > 0 ? fontStep : 1)
  })
  if (repaired) onFallback?.()
  return advances
}

/**
 * 软换行检测：相邻码点的 left 明显回退（行首回到左侧）即断行。
 * line-height 小于字号时两行的 top 只差几像素，单靠 top 容差会误并为一行。
 */
function firstBacktrackingChar(
  raw: string,
  charRectAt: (idx: number) => DOMRect,
  start: number,
  end: number,
  tolLeft: number,
): number | undefined {
  let prevIdx = start
  for (let i = start + 1; i < end;) {
    const prev = charRectAt(prevIdx)
    const cur = charRectAt(i)
    if (cur.height > 0 && prev.height > 0 && cur.left < prev.left - tolLeft) return i
    prevIdx = i
    const code = raw.charCodeAt(i)
    i += code >= 0xd800 && code <= 0xdbff && i + 1 < raw.length ? 2 : 1
  }
  return undefined
}

interface TextLineBox {
  text: string
  leftPx: number
  topPx: number
  widthPx: number
  heightPx: number
  /**
   * 逐字符横坐标（px，含行首字符），用于推导 OFD TextCode 的 DeltaX。
   * 缺省表示当前环境拿不到字符级布局（如无 Range 布局能力），调用方不得虚构步进。
   */
  charLeftsPx?: number[]
}

export function extractTextLineBoxes(
  textNode: Text,
  doc: Document,
  parentRect: { left: number; top: number; width: number; height: number },
): TextLineBox[] {
  const raw = textNode.nodeValue ?? ''
  if (!raw.trim()) return []

  if (typeof doc.createRange === 'function') {
    try {
      const fullRange = doc.createRange()
      fullRange.selectNodeContents(textNode)
      const fullRect = fullRange.getBoundingClientRect()
      if (fullRect && fullRect.width > 0 && fullRect.height > 0) {
        const lines: TextLineBox[] = []
        const len = raw.length
        const rectCache = new Map<number, DOMRect>()
        const charRectAt = (idx: number) => {
          const cached = rectCache.get(idx)
          if (cached) return cached
          const code = raw.charCodeAt(idx)
          const step = code >= 0xd800 && code <= 0xdbff && idx + 1 < len ? 2 : 1
          const r = doc.createRange()
          r.setStart(textNode, idx)
          r.setEnd(textNode, Math.min(len, idx + step))
          const rect = r.getBoundingClientRect()
          rectCache.set(idx, rect)
          return rect
        }
        const spanRect = (start: number, end: number) => {
          const r = doc.createRange()
          r.setStart(textNode, start)
          r.setEnd(textNode, end)
          return r.getBoundingClientRect()
        }
        let pos = 0
        while (pos < len) {
          if (raw[pos] === '\n' || raw[pos] === '\r') { pos++; continue }
          const startRect = charRectAt(pos)
          const lineTop = startRect.top
          const tol = Math.max(2, startRect.height * 0.45)
          const nextNl = raw.indexOf('\n', pos)
          const segmentLimit = nextNl >= 0 ? nextNl : len
          let end = pos + 1
          if (segmentLimit - pos > 64) {
            let lo = pos + 1
            let hi = segmentLimit
            while (lo < hi) {
              const mid = (lo + hi + 1) >> 1
              const cr = charRectAt(mid - 1)
              if (cr.height === 0 || Math.abs(cr.top - lineTop) <= tol) lo = mid
              else hi = mid - 1
            }
            end = lo
          } else {
            while (end < segmentLimit) {
              const cr = charRectAt(end)
              if (cr.height > 0 && Math.abs(cr.top - lineTop) > tol) break
              end++
            }
          }
          // 二分分支与线性分支都要按 left 回退截断：top 只差 2px 的软换行不会被上面的判定捕获
          const backtrack = firstBacktrackingChar(raw, charRectAt, pos, end, Math.max(1, startRect.height * 0.5))
          if (backtrack !== undefined) end = backtrack

          const lineText = raw.slice(pos, end).replace(/\r+$/g, '')
          if (lineText.trim().length > 0) {
            const box = spanRect(pos, end)
            if (box.width > 0 && box.height > 0) {
              const charLeftsPx: number[] = []
              let cpCount = 0
              for (let i = pos; i < end; ) {
                const code = raw.charCodeAt(i)
                const step = code >= 0xd800 && code <= 0xdbff && i + 1 < end ? 2 : 1
                cpCount++
                const cr = charRectAt(i)
                if (cr.width <= 0 && cr.height <= 0) break
                charLeftsPx.push(cr.left)
                i += step
              }
              lines.push({
                text: lineText,
                leftPx: box.left,
                topPx: box.top,
                widthPx: box.width,
                heightPx: box.height,
                charLeftsPx: charLeftsPx.length === cpCount ? charLeftsPx : undefined,
              })
            }
          }
          pos = Math.max(end, pos + 1)
        }
        if (lines.length > 0) return lines
      }
    } catch {
      // 无完整 Range 布局能力时走父盒回退
    }
  }

  const hardLines = raw.split(/\r?\n/).map(s => s.trimEnd()).filter(s => s.trim().length > 0)
  if (hardLines.length === 0) return []
  const lineH = parentRect.height > 0 ? parentRect.height / hardLines.length : 16
  return hardLines.map((text, idx) => ({
    text,
    leftPx: parentRect.left,
    topPx: parentRect.top + idx * lineH,
    widthPx: parentRect.width,
    heightPx: lineH,
  }))
}

/** 探测宿主渲染的 HTML Document，提取逐页 OFD 矢量绘制指令（与 export-pdf 同口径） */
export function probeDocument(doc: Document, options?: ProbeDocumentOptions): ProbedPage[] {
  const win = doc.defaultView
  const getStyle = (el: Element): CSSStyleDeclaration =>
    win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : (el as HTMLElement).style

  const sheets = Array.from(doc.querySelectorAll('.print-sheet'))
  const roots = sheets.length > 0 ? sheets : Array.from(doc.querySelectorAll('.print-page'))
  const pages: ProbedPage[] = []
  const warnedStyleKeys = new Set<string>()
  const warnedChartIds = new Set<string>()
  const warnedDeltaKeys = new Set<string>()
  const warnDeltaFallback = (pageIndex: number, elementId: string | undefined) => {
    const key = `${pageIndex}|${elementId ?? ''}|deltaX`
    if (warnedDeltaKeys.has(key)) return
    warnedDeltaKeys.add(key)
    options?.emitWarning?.({
      code: 'DELTA_X_FALLBACK',
      pageIndex,
      elementId,
      message: t('export-ofd.warning.deltaXFallback', { id: elementId ?? '-' }),
    })
  }

  // 图表插件的 DOM 渲染容器；矢量导出暂不能完整还原图表，先明确告警但不中断探测。
  const warnChart = (pageIndex: number, elementId: string | undefined) => {
    const key = elementId ?? `page:${pageIndex}`
    if (warnedChartIds.has(key)) return
    warnedChartIds.add(key)
    options?.emitWarning?.({
      code: 'CHART_UNSUPPORTED',
      pageIndex,
      elementId,
      message: t('export-ofd.warning.chartUnsupported', { id: elementId ?? '-' }),
    })
  }

  const warnStyle = (pageIndex: number, elementId: string | undefined, prop: string) => {
    const key = `${pageIndex}|${elementId ?? ''}|${prop}`
    if (warnedStyleKeys.has(key)) return
    warnedStyleKeys.add(key)
    options?.emitWarning?.({
      code: 'UNSUPPORTED_STYLE',
      pageIndex,
      elementId,
      message: `元素${elementId ? `「${elementId}」` : ''}包含暂不支持矢量还原的样式「${prop}」，已跳过该效果`,
    })
  }

  for (let pageIndex = 0; pageIndex < roots.length; pageIndex++) {
    const root = roots[pageIndex]!
    const rootRect = root.getBoundingClientRect()
    const rootStyle = getStyle(root)
    const fallbackPaper = options?.pagePaperMm?.[pageIndex]
    const widthMm =
      fallbackPaper?.widthMm ??
      (rootRect.width > 0 ? pxToMm(rootRect.width) : parseCssMm((root as HTMLElement).style?.width) ?? parseCssMm(rootStyle.width) ?? 210)
    const heightMm =
      fallbackPaper?.heightMm ??
      (rootRect.height > 0 ? pxToMm(rootRect.height) : parseCssMm((root as HTMLElement).style?.height) ?? parseCssMm(rootStyle.height) ?? 297)

    const pageOrigin = { left: rootRect.left || 0, top: rootRect.top || 0 }
    const commands: DrawCommand[] = []

    const parseRotationDeg = (transformRaw?: string | null): number => {
      if (!transformRaw || transformRaw === 'none') return 0
      const rotMatch = transformRaw.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/i)
      if (rotMatch) {
        const deg = Number(rotMatch[1])
        return Number.isFinite(deg) ? deg : 0
      }
      const matMatch = transformRaw.match(/matrix\(\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*,/)
      if (matMatch) {
        const a = Number(matMatch[1])
        const b = Number(matMatch[2])
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const deg = (Math.atan2(b, a) * 180) / Math.PI
          return Math.abs(deg) < 0.05 ? 0 : deg
        }
      }
      return 0
    }

    /** 出纸转子层角度：优先读 .print-page-rotor-N 类，缺省解析 computed transform */
    const rotorAngleOf = (el: Element, cs: CSSStyleDeclaration): 90 | 180 | 270 | undefined => {
      for (const angle of [90, 180, 270] as const) {
        if (el.classList?.contains(`print-page-rotor-${angle}`)) return angle
      }
      const deg = parseRotationDeg(cs.transform || (el as HTMLElement).style?.transform)
      const normalized = ((Math.round(deg / 90) * 90) % 360 + 360) % 360
      return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : undefined
    }

    const walk = (
      node: Node,
      inheritedElementId: string | undefined,
      inheritedOpacity: number,
      inheritedRotationDeg: number,
    ) => {
      if (node.nodeType !== 1) return
      const el = node as Element
      const tag = el.tagName.toLowerCase()
      if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') return

      const cs = getStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return
      const localOpacity = cs.opacity === '' || cs.opacity === undefined ? 1 : Number(cs.opacity)
      const opacity = Number.isFinite(localOpacity) ? inheritedOpacity * localOpacity : inheritedOpacity
      if (opacity <= 0.001) return
      const localRot = parseRotationDeg(cs.transform || (el as HTMLElement).style?.transform)
      const rotationDeg = inheritedRotationDeg + localRot
      const normalizedRot = ((rotationDeg % 360) + 360) % 360
      const effectiveRot = normalizedRot < 0.05 || Math.abs(normalizedRot - 360) < 0.05 ? undefined : normalizedRot

      const elementId = el.getAttribute('data-element-id') || inheritedElementId
      if (el.classList?.contains('echarts-canvas-element')) warnChart(pageIndex, elementId)
      const isPageRoot = el === root
      if (!isPageRoot) {
        if (cs.boxShadow && cs.boxShadow !== 'none') warnStyle(pageIndex, elementId, 'box-shadow')
        if (cs.filter && cs.filter !== 'none') warnStyle(pageIndex, elementId, 'filter')
        if (cs.backgroundImage && /gradient\(/i.test(cs.backgroundImage)) warnStyle(pageIndex, elementId, 'gradient')
      }

      const rect = getElementRectPx(el, pageOrigin)
      const xMm = pxToMm(rect.left - pageOrigin.left)
      const yMm = pxToMm(rect.top - pageOrigin.top)
      const wMm = pxToMm(rect.width)
      const hMm = pxToMm(rect.height)

      if (tag === 'svg') {
        if (wMm > 0 && hMm > 0) {
          commands.push({ kind: 'svg', svgHtml: el.outerHTML, xMm, yMm, widthMm: wMm, heightMm: hMm, fontFamily: cs.fontFamily || undefined, opacity, elementId })
        }
        return
      }

      if (tag === 'img') {
        const src = el.getAttribute('src') ?? ''
        // transform:scale 会把包围盒放大；按 object-position 锚点反推回布局盒，绘制时再重新施加
        const fitScale = parseTransformScale(cs.transform)
        const objectPosition = cs.objectPosition || undefined
        const layout = unscaleTransformedRect(
          { x: xMm, y: yMm, width: wMm, height: hMm },
          fitScale,
          objectPosition,
        )
        if (src && layout.width > 0 && layout.height > 0) {
          commands.push({ kind: 'image', src, xMm: layout.x, yMm: layout.y, widthMm: layout.width, heightMm: layout.height, objectFit: cs.objectFit || 'contain', objectPosition, fitScale, fontFamily: cs.fontFamily || undefined, rotationDeg: effectiveRot, opacity, elementId })
        }
        return
      }

      if (!isPageRoot && (wMm > 0 || hMm > 0)) {
        const fillColor = parseCssColor(cs.backgroundColor)
        const borders = extractBorders(cs)
        const radiusPx = parseCssPx(cs.borderTopLeftRadius)
        const borderRadiusMm = radiusPx > 0.5 ? pxToMm(radiusPx) : undefined
        if (fillColor || borders) {
          commands.push({ kind: 'rect', xMm, yMm, widthMm: wMm, heightMm: hMm, fillColor, borders, borderRadiusMm, rotationDeg: effectiveRot, opacity, elementId })
        }
      }

      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === 3) {
          const textNode = child as Text
          if (!(textNode.nodeValue ?? '').trim()) continue
          const lines = extractTextLineBoxes(textNode, doc, rect)
          const fontSizePx = parseCssPx(cs.fontSize) || 16
          const fontSizePt = pxToPt(fontSizePx)
          const fontWeight = parseFontWeight(cs.fontWeight)
          const color = parseCssColor(cs.color) ?? { r: 51, g: 51, b: 51, a: 1 }
          for (const line of lines) {
            commands.push({
              kind: 'textLine',
              text: line.text,
              xMm: pxToMm(line.leftPx - pageOrigin.left),
              yMm: pxToMm(line.topPx - pageOrigin.top),
              widthMm: pxToMm(line.widthPx),
              heightMm: pxToMm(line.heightPx),
              fontFamily: cs.fontFamily || '',
              fontSizePt,
              fontWeight,
              color,
              rotationDeg: effectiveRot,
              opacity,
              elementId,
              charAdvancesMm: line.charLeftsPx
                ? toCharAdvancesMm(line.charLeftsPx, fontSizePx, () => warnDeltaFallback(pageIndex, elementId))
                : undefined,
            })
          }
        } else {
          walk(child, elementId, opacity, rotationDeg)
        }
      }
    }

    // 出纸转子：暂时去掉整页 transform，让元素盒与 Range 行盒都落在设计稿坐标系；
    // 旋转在绘制端用整页 CTM 统一施加，避免「坐标已旋转、字形与填充再旋一次」的错位。
    const rotorEl = root.querySelector('.print-page-rotor')
    let rotor: ProbedPage['rotor']
    let restoreRotorTransform: (() => void) | undefined
    if (rotorEl) {
      const angle = rotorAngleOf(rotorEl, getStyle(rotorEl))
      if (angle) {
        const rotorHost = rotorEl as HTMLElement
        const previousTransform = rotorHost.style.transform
        rotorHost.style.transform = 'none'
        restoreRotorTransform = () => { rotorHost.style.transform = previousTransform }
        const rotorRect = rotorEl.getBoundingClientRect()
        const designWidthMm = rotorRect.width > 0 ? pxToMm(rotorRect.width) : parseCssMm(rotorHost.style.width) ?? 0
        const designHeightMm = rotorRect.height > 0 ? pxToMm(rotorRect.height) : parseCssMm(rotorHost.style.height) ?? 0
        if (designWidthMm > 0 && designHeightMm > 0) {
          rotor = { angle, designWidthMm, designHeightMm }
        }
      }
    }
    try {
      walk(root, undefined, 1, 0)
    } finally {
      restoreRotorTransform?.()
    }
    pages.push({ pageIndex, widthMm, heightMm, commands, ...(rotor ? { rotor } : {}) })
  }

  return pages
}

/**
 * 挂载离屏隐藏 iframe，注入同源 @font-face 字节并等待排版就绪。
 *
 * 注意：必须先写 `srcdoc` 再插入 DOM。若先 append，iframe 会先触发一次 about:blank 的 load，
 * 异步拿到的那次 load 可能对应空白文档，导致探测结果为 0 页、导出空白 OFD。
 */
export async function mountHiddenIframe(
  html: string,
  viewportWidthMm: number,
  fontFaceCss: string,
): Promise<{ doc: Document; cleanup: () => void }> {
  if (typeof document === 'undefined' || !document.body) {
    throw new Error('当前环境不存在浏览器 DOM，无法挂载隐藏 iframe')
  }
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  // 离屏定位：用 mm 表达，避免插件源码出现 px 单位
  iframe.style.left = '-10000mm'
  iframe.style.top = '0'
  iframe.style.width = `${Math.max(viewportWidthMm, 50)}mm`
  iframe.style.height = '1000mm'
  iframe.style.visibility = 'hidden'
  iframe.style.pointerEvents = 'none'
  iframe.style.border = '0'

  const injectedStyle = fontFaceCss ? `<style data-worm-ofd-fonts="1">${fontFaceCss}</style>` : ''
  const patchedHtml = injectedStyle
    ? (html.includes('</head>') ? html.replace('</head>', `${injectedStyle}</head>`) : `${injectedStyle}${html}`)
    : html

  const loaded = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('隐藏 iframe 载入超时')), 15_000)
    iframe.onload = () => {
      // about:blank 也可能触发 load；只有出现打印页面根节点才算真正载入
      if (iframe.contentDocument?.querySelector('.print-page, .print-sheet')) {
        clearTimeout(timer)
        resolve()
      }
    }
    iframe.onerror = () => { clearTimeout(timer); reject(new Error('隐藏 iframe 载入失败')) }
  })

  iframe.srcdoc = patchedHtml
  document.body.appendChild(iframe)
  await loaded

  const doc = iframe.contentDocument
  if (!doc) { iframe.remove(); throw new Error('无法读取隐藏 iframe 的 contentDocument') }
  try {
    if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
      await Promise.race([doc.fonts.ready, new Promise<void>(r => setTimeout(r, 5_000))])
    }
  } catch { /* ignore */ }

  return { doc, cleanup: () => iframe.remove() }
}
