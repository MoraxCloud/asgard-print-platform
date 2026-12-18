// 条码 / 二维码绘制：与 Vue 3 轨的 BarcodeElement / QrcodeElement 同口径
// （条宽定首选尺寸 → dpi 吸附 → 框不够等比缩小；二维码取 core/browser 同一份 SVG 出 <img> 铺满元素盒）。
// 绘制在 DOM 落位后由 hydrateCodes 补上，避免每次重渲染都同步跑一遍码制计算。
import { trG } from './controls.js'
import JsBarcode from 'jsbarcode'
import { browserCodeRenderer } from '@worm-print-platform/core/browser'
import {
  BARCODE_MARGIN_BOTTOM_MODULES,
  BARCODE_TEXT_FONT_SIZE_MODULES,
  QR_FOREGROUND_COLOR_DEFAULT,
  QR_TEXT_DEFAULT_FONT_SIZE_PT,
  barcodeAvailableBoxMm,
  barcodeQuietZoneModules,
  barcodeUnitsPerModule,
  layoutBarcodeSize,
  resolveBarcodeDesignValue,
  resolveQrForegroundColor,
} from '@worm-print-platform/core/designer'
import { resolveCanvasFontFamily } from '@worm-print-platform/core'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { h } from '../core/h'

const FIT_TO_PAR: Record<string, string> = {
  contain: 'xMidYMid meet',
  cover: 'xMidYMid slice',
  fill: 'none',
  none: 'xMidYMid meet',
  'scale-down': 'xMidYMid meet',
}

function codeText(el: RuntimeElement, listSource?: readonly Record<string, unknown>[]): string {
  const o = el.options
  // 与 Vue 3 轨 元素级、表格单元格同口径：内容先按数据源求值，求不到才拿 testData/title 当示例码值；
  // 兜底必须是一维码可编码的 ASCII 码值（中文占位会让 JsBarcode 抛错、画布空白）
  return resolveBarcodeDesignValue(o.formatter, listSource, String(o.testData || o.title || '')) || '1234567890128'
}

export function renderQrcode(el: RuntimeElement) {
  const o = el.options
  const showText = o.qrShowText === true
  const props: Record<string, unknown> = {
    class: 'print-qrcode',
    dataset: { codeId: el.id, codeKind: 'qrcode' },
  }
  // 背景色落元素外层盒（elementStyle），这里不再重复；开码值文本才改竖排结构（文本行 + 码区），
  // 未开时保持原结构，画布与出纸逐字同口径
  if (showText) props.style = { flexDirection: 'column' }
  if (!showText) return h('div', props)
  // 与出纸端同源：前景色走同一份白名单校验与缺省回退；字体族按画布同口径补兜底栈
  const fg = resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT
  const fontSize = typeof o.fontSize === 'number' ? o.fontSize : QR_TEXT_DEFAULT_FONT_SIZE_PT
  const fontFamily = typeof o.fontFamily === 'string' && o.fontFamily
    ? resolveCanvasFontFamily(o.fontFamily)
    : undefined
  const textRow = h('div', {
    class: 'print-qrcode-text',
    style: {
      width: '100%',
      ...(fontFamily ? { fontFamily } : {}),
      fontSize: `${fontSize}pt`,
      color: fg,
      textAlign: 'center',
      lineHeight: '1.2',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
  })
  const codeBox = h('div', {
    class: 'print-qrcode-code',
    style: { width: '100%', flex: '1 1 0', minHeight: '0' },
  })
  const children = o.qrTextPosition === 'bottom' ? [codeBox, textRow] : [textRow, codeBox]
  return h('div', props, children)
}

export function renderBarcode(el: RuntimeElement) {
  const o = el.options
  return h('div', {
    class: 'print-barcode',
    dataset: { codeId: el.id, codeKind: 'barcode' },
  }, [h('svg', {
    preserveAspectRatio: FIT_TO_PAR[String(o.fit || 'contain')] ?? 'xMidYMid meet',
    style: { maxWidth: '100%', maxHeight: '100%' },
  })])
}

function readViewBox(svg: SVGSVGElement): { width: number; height: number } | null {
  const parts = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  if (parts.length !== 4 || parts.some(v => !Number.isFinite(v))) return null
  return { width: parts[2]!, height: parts[3]! }
}

function drawBarcode(el: RuntimeElement, svg: SVGSVGElement, listSource?: readonly Record<string, unknown>[]) {
  const o = el.options
  const unitPerModule = barcodeUnitsPerModule(o.barWidth)
  const quietModules = barcodeQuietZoneModules(o.barQuietZone)
  /** 生成一趟码面并读回 viewBox：条区模块数由 core 的条高布局给出，未填条高只走一趟 */
  const measure = (barHeightModules: number) => {
    JsBarcode(svg, codeText(el, listSource), {
      format: String(o.barcodeType || 'CODE128'),
      width: unitPerModule,
      height: barHeightModules * unitPerModule,
      displayValue: !o.hideTitle,
      fontSize: ((o.fontSize ?? BARCODE_TEXT_FONT_SIZE_MODULES) as number) * unitPerModule,
      // 静区只留左右（与出图端同参）：上下留白会白白吃掉元素高度
      margin: 0,
      marginLeft: quietModules * unitPerModule,
      marginRight: quietModules * unitPerModule,
      marginTop: 0,
      marginBottom: BARCODE_MARGIN_BOTTOM_MODULES * unitPerModule,
    })
    const viewBox = readViewBox(svg)
    return viewBox ? { widthUnits: viewBox.width, heightUnits: viewBox.height } : null
  }
  try {
    const layout = layoutBarcodeSize({
      barHeightMm: o.barHeight,
      boxWidthMm: barcodeAvailableBoxMm(o.width, o.maxWidth),
      boxHeightMm: barcodeAvailableBoxMm(o.height, o.maxHeight),
      dpi: o.printerDpi,
      barWidth: o.barWidth,
      measure,
    })
    svg.style.width = layout.size ? `${layout.size.widthMm}mm` : ''
    svg.style.height = layout.size ? `${layout.size.heightMm}mm` : ''
  } catch {
    svg.replaceChildren()
    return
  }
  svg.setAttribute('shape-rendering', 'crispEdges')
}

function drawQrcode(el: RuntimeElement, box: HTMLElement, listSource?: readonly Record<string, unknown>[]) {
  const o = el.options
  const text = resolveBarcodeDesignValue(o.formatter, listSource, String(o.testData || o.title || '')) || trG( 'code.k27')
  // 码值文本与码区由 renderQrcode 建好；未开文本时两个查询都落空，码区回落元素盒本身
  const codeBox = box.querySelector<HTMLElement>('.print-qrcode-code') ?? box
  for (const textRow of Array.from(box.querySelectorAll<HTMLElement>('.print-qrcode-text'))) {
    textRow.textContent = text
  }
  codeBox.replaceChildren()
  try {
    // 与出纸同源（core/browser）：同一份 SVG、同一静区/前景色，矢量图形不随元素盒大小重出图
    const svg = browserCodeRenderer.render(text, 'qrcode', {
      qrCodeLevel: String(o.qrCodeLevel ?? 'M'),
      qrQuietZone: typeof o.qrQuietZone === 'number' ? o.qrQuietZone : undefined,
      qrForegroundColor: resolveQrForegroundColor(o.qrForegroundColor) ?? QR_FOREGROUND_COLOR_DEFAULT,
    })
    const img = document.createElement('img')
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    img.alt = 'qrcode'
    // 禁用原生图片拖拽：否则 HTML5 拖放会接管本次拖拽并吞掉 mouseup，松开鼠标后元素仍停在拖拽态
    img.setAttribute('draggable', 'false')
    // 铺满码区（与出图端 codeImgHtml 同口径）：只给 max-* 时 img 停在内在像素尺寸
    img.style.width = '100%'
    img.style.height = '100%'
    img.style.objectFit = String(o.fit || 'contain')
    img.style.maxWidth = o.maxWidth ? `${o.maxWidth}mm` : '100%'
    img.style.maxHeight = o.maxHeight ? `${o.maxHeight}mm` : '100%'
    codeBox.appendChild(img)
  } catch { /* 码值非法：码区留空，与设计态不弹错 */ }
}

/** DOM 落位后绘制所有码类元素；listSource 为宿主注入的设计态数据（画布文本、插件元素同源） */
export function hydrateCodes(
  root: ShadowRoot,
  elements: RuntimeElement[],
  listSource?: readonly Record<string, unknown>[],
) {
  for (const holder of Array.from(root.querySelectorAll<HTMLElement>('[data-code-kind]'))) {
    const id = holder.dataset.codeId
    const el = elements.find(e => e.id === id)
    if (!el) continue
    if (holder.dataset.codeKind === 'barcode') {
      const svg = holder.querySelector('svg')
      if (svg) drawBarcode(el, svg as unknown as SVGSVGElement, listSource)
    } else {
      drawQrcode(el, holder, listSource)
    }
  }
}
