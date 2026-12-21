import { t } from '@worm-print-platform/core/i18n'
import { parseTransformScale, unscaleTransformedRect } from '@worm-print-platform/core'

import { mmToPx, pxToMm, pxToPt, ptToMm } from './units.js'
import type { PdfExportWarning } from './types.js'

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
      opacity: number
      rotationDeg?: number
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
      fontStyle: 'normal' | 'italic'
      color: RgbaColor
      letterSpacingPt?: number
      textDecoration?: string
      textAlign?: string
      opacity: number
      rotationDeg?: number
      elementId?: string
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
      opacity: number
      rotationDeg?: number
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
      rotationDeg?: number
      elementId?: string
    }

export interface ProbedPage {
  pageIndex: number
  widthMm: number
  heightMm: number
  commands: DrawCommand[]
  /**
   * 出纸转子：整页内容旋转角度与设计稿尺寸（mm）。
   * 存在时，commands 已按设计稿坐标系探测，绘制端需用 `rotorCtm` 再施加整页旋转。
   */
  rotor?: { angle: 90 | 180 | 270; designWidthMm: number; designHeightMm: number }
}

export interface ProbeDocumentOptions {
  /** 每页物理尺寸（mm），由宿主或 core 分页结果给出；缺省从 DOM 实测 */
  pagePaperMm?: ReadonlyArray<{ widthMm: number; heightMm: number }>
  emitWarning?: (w: PdfExportWarning) => void
}

/** 解析 CSS 颜色字符串（rgb/rgba/#hex/关键字）为 0..1 的 RGBA；透明或无效返回 undefined */
export function parseCssColor(raw?: string | null): RgbaColor | undefined {
  if (!raw) return undefined
  const c = raw.trim().toLowerCase()
  if (!c || c === 'transparent' || c === 'none') return undefined
  if (c === 'black') return { r: 0, g: 0, b: 0, a: 1 }
  if (c === 'white') return { r: 1, g: 1, b: 1, a: 1 }

  const rgbaMatch = c.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  )
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Number(rgbaMatch[1]))) / 255
    const g = Math.min(255, Math.max(0, Number(rgbaMatch[2]))) / 255
    const b = Math.min(255, Math.max(0, Number(rgbaMatch[3]))) / 255
    let a = 1
    if (rgbaMatch[4] !== undefined) {
      a = rgbaMatch[4].endsWith('%')
        ? Number(rgbaMatch[4].slice(0, -1)) / 100
        : Number(rgbaMatch[4])
    }
    if (!Number.isFinite(a) || a <= 0.001) return undefined
    return { r, g, b, a: Math.min(1, a) }
  }

  if (c.startsWith('#')) {
    const hex = c.slice(1)
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return {
        r: parseInt(hex[0]! + hex[0]!, 16) / 255,
        g: parseInt(hex[1]! + hex[1]!, 16) / 255,
        b: parseInt(hex[2]! + hex[2]!, 16) / 255,
        a: 1,
      }
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        a: 1,
      }
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      const a = parseInt(hex.slice(6, 8), 16) / 255
      if (a <= 0.001) return undefined
      return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        a,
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
  if (lower === 'normal') return 400
  const n = Number(lower)
  return Number.isFinite(n) && n > 0 ? n : 400
}

function parseRotationDeg(transform?: string | null, rotateProp?: string | null): number | undefined {
  if (rotateProp && rotateProp !== 'none') {
    const m = rotateProp.trim().match(/^(-?[\d.]+)deg$/i)
    if (m) {
      const deg = Number(m[1])
      if (Number.isFinite(deg) && Math.abs(deg) > 0.01) return deg
    }
  }
  if (!transform || transform === 'none') return undefined
  const rot = transform.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/i)
  if (rot) {
    const deg = Number(rot[1])
    if (Number.isFinite(deg) && Math.abs(deg) > 0.01) return deg
  }
  const mat = transform.match(/matrix\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/i)
  if (mat) {
    const a = Number(mat[1])
    const b = Number(mat[2])
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const deg = (Math.atan2(b, a) * 180) / Math.PI
      if (Math.abs(deg) > 0.01) return deg
    }
  }
  return undefined
}

/** 转子层的整页旋转角度：优先读 `.print-page-rotor-N` 类，缺省解析 computed transform */
function rotorAngleOf(el: Element, cs: CSSStyleDeclaration): 90 | 180 | 270 | undefined {
  for (const angle of [90, 180, 270] as const) {
    if (el.classList?.contains(`print-page-rotor-${angle}`)) return angle
  }
  const deg = parseRotationDeg(cs.transform, (cs as unknown as { rotate?: string }).rotate)
  if (deg === undefined) return undefined
  const normalized = ((Math.round(deg / 90) * 90) % 360 + 360) % 360
  return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : undefined
}

interface TextLineBox {
  text: string
  leftPx: number
  topPx: number
  widthPx: number
  heightPx: number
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
  for (let i = start + 1; i < end; i++) {
    const prev = charRectAt(prevIdx)
    const cur = charRectAt(i)
    if (cur.height > 0 && prev.height > 0 && cur.left < prev.left - tolLeft) return i
    prevIdx = i
  }
  return undefined
}

/**
 * 通过 Range.getBoundingClientRect() 逐行切分文本节点（支持软换行与硬换行）。
 * 长文本（> 64 字符）使用二分查找行尾偏移，将探测复杂度控制在 O(L log N)；
 * 在无真实排版引擎的测试环境（如 happy-dom）中自动回退到父元素矩形。
 */
export function extractTextLineBoxes(
  textNode: Text,
  doc: Document,
  parentRect: { left: number; top: number; width: number; height: number },
): TextLineBox[] {
  const raw = textNode.nodeValue ?? ''
  if (!raw.trim()) return []

  const canRange = typeof doc.createRange === 'function'
  if (canRange) {
    try {
      const fullRange = doc.createRange()
      fullRange.selectNodeContents(textNode)
      const fullRect = fullRange.getBoundingClientRect()
      if (fullRect && fullRect.width > 0 && fullRect.height > 0) {
        const lines: TextLineBox[] = []
        const len = raw.length

        const charRectAt = (idx: number) => {
          const r = doc.createRange()
          r.setStart(textNode, idx)
          r.setEnd(textNode, Math.min(len, idx + 1))
          return r.getBoundingClientRect()
        }

        const spanRect = (start: number, end: number) => {
          const r = doc.createRange()
          r.setStart(textNode, start)
          r.setEnd(textNode, end)
          return r.getBoundingClientRect()
        }

        let pos = 0
        while (pos < len) {
          if (raw[pos] === '\n' || raw[pos] === '\r') {
            pos++
            continue
          }
          const startRect = charRectAt(pos)
          const lineTop = startRect.top
          const tol = Math.max(2, startRect.height * 0.45)

          let end = pos + 1
          // 遇到硬换行截断到该行末
          const nextNl = raw.indexOf('\n', pos)
          const segmentLimit = nextNl >= 0 ? nextNl : len

          if (segmentLimit - pos > 64) {
            // 二分找同行的最大结束索引
            let lo = pos + 1
            let hi = segmentLimit
            while (lo < hi) {
              const mid = (lo + hi + 1) >> 1
              const cr = charRectAt(mid - 1)
              if (cr.height === 0 || Math.abs(cr.top - lineTop) <= tol) {
                lo = mid
              } else {
                hi = mid - 1
              }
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
              lines.push({
                text: lineText,
                leftPx: box.left,
                topPx: box.top,
                widthPx: box.width,
                heightPx: box.height,
              })
            }
          }
          pos = Math.max(end, pos + 1)
        }

        if (lines.length > 0) return lines
      }
    } catch {
      // 无完整 Range 布局能力时走下方父盒回退
    }
  }

  // 回退路径（如 happy-dom 无真实字形排版）：按显式换行拆行，垂直均分父容器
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

function getElementRectPx(
  el: Element,
  pageOrigin: { left: number; top: number },
): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect()
  if (r && (r.width > 0 || r.height > 0)) {
    return { left: r.left, top: r.top, width: r.width, height: r.height }
  }
  // happy-dom 等无真实渲染树环境：从 inline style 的 left/top/width/height 推导
  const hEl = el as HTMLElement
  const st = hEl.style
  const leftMm = parseCssMm(st?.left) ?? 0
  const topMm = parseCssMm(st?.top) ?? 0
  const widthMm = parseCssMm(st?.width) ?? 0
  const heightMm = parseCssMm(st?.height) ?? 0
  return {
    left: pageOrigin.left + mmToPx(leftMm),
    top: pageOrigin.top + mmToPx(topMm),
    width: mmToPx(widthMm),
    height: mmToPx(heightMm),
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
 * 探测已排版完成的 HTML Document，提取逐页矢量绘制指令（DrawCommand[]）。
 * - 拼版优先识别 `.print-sheet`，否则识别 `.print-page`。
 * - 遇到 box-shadow / filter / backdrop-filter / 渐变背景时发出 UNSUPPORTED_STYLE 告警。
 */
export function probeDocument(
  doc: Document,
  options?: ProbeDocumentOptions,
): ProbedPage[] {
  const win = doc.defaultView
  const getStyle = (el: Element): CSSStyleDeclaration => {
    if (win && typeof win.getComputedStyle === 'function') {
      return win.getComputedStyle(el)
    }
    return (el as HTMLElement).style
  }

  const sheets = Array.from(doc.querySelectorAll('.print-sheet'))
  const roots = sheets.length > 0 ? sheets : Array.from(doc.querySelectorAll('.print-page'))
  const pages: ProbedPage[] = []
  const warnedStyleKeys = new Set<string>()
  const warnedChartIds = new Set<string>()

  // 图表插件的 DOM 渲染容器；矢量导出暂不能完整还原图表，先明确告警但不中断探测。
  const warnChart = (pageIndex: number, elementId: string | undefined) => {
    const key = elementId ?? `page:${pageIndex}`
    if (warnedChartIds.has(key)) return
    warnedChartIds.add(key)
    options?.emitWarning?.({
      code: 'CHART_UNSUPPORTED',
      pageIndex,
      elementId,
      message: t('export-pdf.warning.chartUnsupported', { id: elementId ?? '-' }),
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

    const walk = (node: Node, inheritedElementId: string | undefined, inheritedOpacity: number) => {
      if (node.nodeType === 1 /* ELEMENT_NODE */) {
        const el = node as Element
        const tag = el.tagName.toLowerCase()
        if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') return

        const cs = getStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden') return
        const localOpacity = cs.opacity === '' || cs.opacity === undefined ? 1 : Number(cs.opacity)
        const opacity = Number.isFinite(localOpacity) ? inheritedOpacity * localOpacity : inheritedOpacity
        if (opacity <= 0.001) return

        const elementId = el.getAttribute('data-element-id') || inheritedElementId

        if (el.classList?.contains('echarts-canvas-element')) warnChart(pageIndex, elementId)

        // 不支持的视觉样式告警
        const isPageRoot = el === root
        if (!isPageRoot) {
          if (cs.boxShadow && cs.boxShadow !== 'none') warnStyle(pageIndex, elementId, 'box-shadow')
          if (cs.filter && cs.filter !== 'none') warnStyle(pageIndex, elementId, 'filter')
          const backdrop = (cs as unknown as { backdropFilter?: string }).backdropFilter
          if (backdrop && backdrop !== 'none') warnStyle(pageIndex, elementId, 'backdrop-filter')
          if (cs.backgroundImage && /gradient\(/i.test(cs.backgroundImage)) {
            warnStyle(pageIndex, elementId, 'gradient')
          }
        }

        const rect = getElementRectPx(el, pageOrigin)
        const xMm = pxToMm(rect.left - pageOrigin.left)
        const yMm = pxToMm(rect.top - pageOrigin.top)
        const wMm = pxToMm(rect.width)
        const hMm = pxToMm(rect.height)
        const rotationDeg = parseRotationDeg(
          cs.transform,
          (cs as unknown as { rotate?: string }).rotate,
        )

        if (tag === 'svg') {
          if (wMm > 0 && hMm > 0) {
            commands.push({
              kind: 'svg',
              svgHtml: el.outerHTML,
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fontFamily: cs.fontFamily || undefined,
              opacity,
              rotationDeg,
              elementId,
            })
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
            commands.push({
              kind: 'image',
              src,
              xMm: layout.x,
              yMm: layout.y,
              widthMm: layout.width,
              heightMm: layout.height,
              objectFit: cs.objectFit || 'contain',
              objectPosition,
              fitScale,
              fontFamily: cs.fontFamily || undefined,
              opacity,
              rotationDeg,
              elementId,
            })
          }
          return
        }

        // 背景与边框（跳过 page root 的默认白底，避免多余整页矩形）
        if (!isPageRoot && (wMm > 0 || hMm > 0)) {
          const fillColor = parseCssColor(cs.backgroundColor)
          const borders = extractBorders(cs)
          const radiusPx = parseCssPx(cs.borderTopLeftRadius)
          if (fillColor || borders) {
            commands.push({
              kind: 'rect',
              xMm,
              yMm,
              widthMm: wMm,
              heightMm: hMm,
              fillColor,
              borders,
              borderRadiusMm: radiusPx > 0 ? pxToMm(radiusPx) : undefined,
              opacity,
              rotationDeg,
              elementId,
            })
          }
        }

        // 遍历子节点：元素节点递归，文本节点探测逐行盒
        for (const child of Array.from(el.childNodes)) {
          if (child.nodeType === 3 /* TEXT_NODE */) {
            const textNode = child as Text
            if (!(textNode.nodeValue ?? '').trim()) continue
            const lines = extractTextLineBoxes(textNode, doc, rect)
            const fontSizePx = parseCssPx(cs.fontSize) || 16
            const fontSizePt = pxToPt(fontSizePx)
            const fontWeight = parseFontWeight(cs.fontWeight)
            const fontStyle: 'normal' | 'italic' =
              cs.fontStyle === 'italic' || cs.fontStyle === 'oblique' ? 'italic' : 'normal'
            const color = parseCssColor(cs.color) ?? { r: 0.2, g: 0.2, b: 0.2, a: 1 }
            const letterSpacingPx = parseCssPx(cs.letterSpacing)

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
                fontStyle,
                color,
                letterSpacingPt: letterSpacingPx !== 0 ? pxToPt(letterSpacingPx) : undefined,
                textDecoration: cs.textDecorationLine || cs.textDecoration || undefined,
                textAlign: cs.textAlign || undefined,
                opacity,
                rotationDeg,
                elementId,
              })
            }
          } else {
            walk(child, elementId, opacity)
          }
        }
      }
    }

    // 出纸转子：暂时去掉整页 transform，让所有量测（元素盒、Range 行盒）落在设计稿坐标系；
    // 旋转在绘制端用 rotorCtm 统一施加，避免"坐标已旋转、字形未旋转"的错位。
    const rotorEl = root.querySelector('.print-page-rotor')
    let rotor: ProbedPage['rotor']
    let restoreRotorTransform: (() => void) | undefined
    if (rotorEl) {
      const angle = rotorAngleOf(rotorEl, getStyle(rotorEl))
      if (angle) {
        const rotorHost = rotorEl as HTMLElement
        const previousTransform = rotorHost.style.transform
        rotorHost.style.transform = 'none'
        restoreRotorTransform = () => {
          rotorHost.style.transform = previousTransform
        }
        const rotorRect = rotorEl.getBoundingClientRect()
        const designWidthMm =
          rotorRect.width > 0 ? pxToMm(rotorRect.width) : (parseCssMm(rotorHost.style.width) ?? 0)
        const designHeightMm =
          rotorRect.height > 0 ? pxToMm(rotorRect.height) : (parseCssMm(rotorHost.style.height) ?? 0)
        if (designWidthMm > 0 && designHeightMm > 0) {
          rotor = { angle, designWidthMm, designHeightMm }
        }
      }
    }

    try {
      walk(root, undefined, 1)
    } finally {
      restoreRotorTransform?.()
    }
    pages.push({ pageIndex, widthMm, heightMm, commands, ...(rotor ? { rotor } : {}) })
  }

  return pages
}

/**
 * 在浏览器环境挂载离屏隐藏 iframe，将已加载的同一份字体字节以 @font-face 注入后等待排版与字体就绪。
 *
 * 注意：必须先写 `srcdoc` 再插入 DOM。若先 append，iframe 会先触发一次 about:blank 的 load，
 * 异步拿到的那次 load 可能对应空白文档，导致探测结果为 0 页、导出空白 PDF。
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
  // 离屏定位：用 mm 表达，避免纸面/插件源码出现 px 单位
  iframe.style.left = '-10000mm'
  iframe.style.top = '0'
  iframe.style.width = `${Math.max(viewportWidthMm, 50)}mm`
  iframe.style.height = '1000mm'
  iframe.style.visibility = 'hidden'
  iframe.style.pointerEvents = 'none'
  iframe.style.border = '0'

  // 将同源字节的 @font-face 注入到 </head> 之前，确保覆盖原样式并强制浏览器按同一字节排版
  const injectedStyle = fontFaceCss ? `<style data-worm-pdf-fonts="1">${fontFaceCss}</style>` : ''
  const patchedHtml = injectedStyle
    ? html.includes('</head>')
      ? html.replace('</head>', `${injectedStyle}</head>`)
      : `${injectedStyle}${html}`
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
    iframe.onerror = () => {
      clearTimeout(timer)
      reject(new Error('隐藏 iframe 载入失败'))
    }
  })

  iframe.srcdoc = patchedHtml
  document.body.appendChild(iframe)
  await loaded

  const doc = iframe.contentDocument
  if (!doc) {
    iframe.remove()
    throw new Error('无法读取隐藏 iframe 的 contentDocument')
  }

  // 等待字体与图片就绪
  try {
    if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
      await Promise.race([
        doc.fonts.ready,
        new Promise<void>(resolve => setTimeout(resolve, 5_000)),
      ])
    }
  } catch {
    // 忽略字体 API 异常
  }

  const imgs = Array.from(doc.querySelectorAll('img'))
  if (imgs.length > 0) {
    await Promise.all(
      imgs.map(
        img =>
          new Promise<void>(resolve => {
            if (img.complete) return resolve()
            const done = () => resolve()
            img.addEventListener('load', done, { once: true })
            img.addEventListener('error', done, { once: true })
            setTimeout(done, 3_000)
          }),
      ),
    )
  }

  return {
    doc,
    cleanup: () => {
      iframe.remove()
    },
  }
}
