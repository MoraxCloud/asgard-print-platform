// 元素渲染：与 print-Vue 3 轨的 elements/*.vue 同名结构、同口径样式。
// 元素层样式（.print-element / .print-text / .print-line / .print-shape / .print-image …）
// 来自派生 CSS，因此这里的类名与内联样式必须与 Vue 版一致才能出同样的纸面效果。
import { CONTAINER_PREVIEW_TEMPLATE, trG } from './controls.js'
import DOMPurify from 'dompurify'
import {
  resolveElementLogic,
  cropStyleDeclarations,
  DEFAULT_DEMO_DATA,
  ELEMENT_BORDER_SIDES,
  RESIZE_POINTS,
  evaluateTemplate,
  mmToPx,
  resolveElementBorder,
  resolveElementRotation,
  resolveElementMargins,
  resolveElementTextFit,
  resolveElementWhiteSpace,
  resolveElementNowrap,
  resolveShrinkMinFontSize,
  resolveCheckboxBoxSizeFromOptions,
  isCheckboxSizeOverridden,
  resolveCheckboxBoxStyle,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
  resolveCheckboxSvgSpec,
  resolveContainerScope,
  resolveTableRowDataRoot,
  resolveListSource,
  buildLoopItemContext,
  resolveDesignChecked,
  CHECKBOX_LABEL_DEFAULT_VERTICAL_ALIGN,
} from '@worm-print-platform/core/designer'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import {
  AUTO_FIXED_Z_INDEX,
  acceptsContentPadding,
  contentPaddingCss,
  hasContentPadding,
  resolveCanvasFontFamily,
  resolveContentPadding,
  safeEval,
  normalizeAutoWidthLabel,
  normalizeFontWeight,
  truncateTextToWidthMm,
  resolveCheckboxAutoWidthFixedMm,
  resolveTextAutoWidthFixedMm,
  resolveElementAutoWidthMm,
  elementPathKey,
  isElementPathPrefix,
  resolveTableWidthMm,
} from '@worm-print-platform/core'
import type { ElementPath, ElementPathStep, PrintFontDeclaration } from '@worm-print-platform/core'
import { h } from '../core/h'
import { computeDesignSlotsFor, type DesignBox } from '../core/nested-box'
import { getCanvasElementUI } from '../core/plugin'
import {
  getElementDefinition, registerElementRenderers,
} from '../core/element-definitions'
import type { ElementContentHost, ElementContentRenderer } from '../core/element-definitions'
import { renderBarcode, renderQrcode } from './code'
import type { ShellCtx } from './controls'
import type { DesignerStore } from '../core/store'
import { mountElementUIResult } from './plugin-ui'
import { renderTable } from './table'
import { renderFlowListElement } from './flow-list'

const V_ALIGN_FLEX: Record<string, string> = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }
const H_ALIGN_FLEX: Record<string, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }

/** 内容内边距只服务「框内有内容」的文本类与复选框；二维码用它缩小码面露背景色；与出纸端同一类型白名单 */
function elementContentPadding(el: RuntimeElement) {
  if (!acceptsContentPadding(el.printElementType.type)) return undefined
  return resolveContentPadding(el.options)
}

/** 元素几何与边框（对齐 BaseElement.elementStyle） */
export function elementStyle(el: RuntimeElement): Record<string, string> {
  const o = el.options
  const margin = resolveElementMargins(o)
  const borders = resolveElementBorder(el.printElementType.type, o)
  const contentPadding = elementContentPadding(el)
  const borderStyles: Record<string, string> = {}
  if (borders?.all) {
    borderStyles.border = `${borders.all.borderWidth} ${borders.all.borderStyle} ${borders.all.borderColor}`
  }
  if (borders) {
    for (const side of ELEMENT_BORDER_SIDES) {
      const e = borders.edges[side]
      if (e) {
        borderStyles[`border${side.charAt(0).toUpperCase()}${side.slice(1)}`] =
          `${e.borderWidth} ${e.borderStyle} ${e.borderColor}`
      }
    }
  }
  return {
    position: 'absolute',
    left: `${o.left}mm`,
    top: `${o.top}mm`,
    width: `${o.width}mm`,
    height: `${o.height}mm`,
    ...(margin.top !== 0 ? { marginTop: `${margin.top}mm` } : {}),
    ...(margin.right !== 0 ? { marginRight: `${margin.right}mm` } : {}),
    ...(margin.bottom !== 0 ? { marginBottom: `${margin.bottom}mm` } : {}),
    ...(margin.left !== 0 ? { marginLeft: `${margin.left}mm` } : {}),
    // 每页固定且未设层级时用 core 同一高位常量浮于正文之上；显式值（含 0）保持既有口径
    zIndex: String(o.fixed === true && o.zIndex === undefined ? AUTO_FIXED_Z_INDEX : (o.zIndex || 'auto')),
    ...(typeof o.opacity === 'number' && Number.isFinite(o.opacity) ? { opacity: String(o.opacity) } : {}),
    ...(typeof o.borderRadius === 'number' && o.borderRadius > 0 && el.printElementType.type !== 'oval'
      ? { borderRadius: `${o.borderRadius}mm` }
      : {}),
    ...borderStyles,
    // 内边距统一落外层框：内容层 100% 填充内容盒，与出纸端逐字同口径
    ...(contentPadding && hasContentPadding(contentPadding)
      ? { padding: contentPaddingCss(contentPadding), boxSizing: 'border-box' }
      : {}),
    // 元素级旋转：与 BaseElement/出纸端同一 CSS 独立属性 rotate（排除类型、码类低档吸附直角）
    ...rotateStyleRecord(el),
    // 二维码背景色必须落外层盒（与出纸端同层）：背景画满含内边距区，码面靠内容内边距缩小露边
    // （落在码区内层时内边距区无色透底，与出纸不一致）；其余类型维持既有落点不在这里加
    ...(el.printElementType.type === 'qrcode' && o.backgroundColor
      ? { backgroundColor: o.backgroundColor }
      : {}),
  }
}

/** 画布旋转声明：与出纸端同一判据（core 单点），0/不适用不出键 */
function rotateStyleRecord(el: RuntimeElement): Record<string, string> {
  const angle = resolveElementRotation(el.printElementType.type, el.options)
  return angle === undefined ? {} : { rotate: `${angle}deg` }
}

/** 文本与长文本共用的行内样式：与 Vue 3 轨的 TextElement / LongTextElement 逐项一致（差异按类型分支） */
export function textLikeStyle(el: RuntimeElement, fonts?: readonly PrintFontDeclaration[]) {
  const o = el.options
  const isLong = el.printElementType.type === 'longText'
  const fit = resolveElementTextFit(el.printElementType.type, o)
  const base = (o.fontSize || 12)
  const autoHeight = fit === 'autoHeight'
  const style: Record<string, string> = {
    fontSize: `${base}pt`,
    fontWeight: o.fontWeight || 'normal',
    ...(o.fontStyle ? { fontStyle: o.fontStyle } : {}),
    fontFamily: resolveCanvasFontFamily(o.fontFamily, fonts),
    color: o.color || '#333',
    backgroundColor: o.backgroundColor || 'transparent',
    textAlign: o.textAlign || 'left',
    // justify 不拉伸段落末行，单行文本需显式声明才撑满行宽（与画布/出纸同策）
    ...(o.textAlign === 'justify' ? { textAlignLast: 'justify' } : {}),
    // 长文本默认 1.5 倍行高（Vue 3 轨 同口径），普通文本走浏览器 normal
    lineHeight: o.lineHeight ? `${o.lineHeight}pt` : isLong ? '1.5' : 'normal',
    letterSpacing: o.letterSpacing ? `${o.letterSpacing}pt` : 'normal',
    width: '100%',
    height: autoHeight ? 'auto' : '100%',
    boxSizing: 'border-box',
    overflow: autoHeight ? 'visible' : 'hidden',
    ...(isLong
      ? { wordBreak: 'break-all', textIndent: o.longTextIndent ? `${o.longTextIndent}em` : '0' }
      : { textDecoration: o.textDecoration || 'none' }),
  }
  if (resolveElementNowrap(o)) {
    style.whiteSpace = 'nowrap'
    style.textOverflow = 'ellipsis'
  }
  // 「保留换行符」档与画布/出纸共用 core 判据；关掉自动换行时它返回 undefined，单行优先
  const keepWs = resolveElementWhiteSpace(o)
  if (keepWs) style.whiteSpace = keepWs
  if (o.verticalAlign) {
    // justify 要行盒满宽：横向 flex 的匿名文本项拉不伸，改纵向主轴（垂直交给 justify-content，交叉轴 stretch 占满宽）
    style.display = 'flex'
    if (o.textAlign === 'justify') {
      style.flexDirection = 'column'
      style.justifyContent = V_ALIGN_FLEX[o.verticalAlign] ?? 'flex-start'
    } else {
      style.alignItems = V_ALIGN_FLEX[o.verticalAlign] ?? 'flex-start'
      style.justifyContent = H_ALIGN_FLEX[o.textAlign || 'left'] ?? 'flex-start'
    }
  }
  return { style, fit }
}

function lineStyle(el: RuntimeElement): Record<string, string> {
  const o = el.options
  const bw = `${o.borderWidth || 0.75}pt`
  const bs = o.borderStyle || 'solid'
  const bc = o.borderColor || '#333'
  if (el.printElementType.type === 'hline') {
    return { width: '100%', height: '0', borderTop: `${bw} ${bs} ${bc}`, boxSizing: 'border-box' }
  }
  return { width: '0', height: '100%', borderLeft: `${bw} ${bs} ${bc}`, boxSizing: 'border-box' }
}

function shapeStyle(el: RuntimeElement): Record<string, string> {
  const o = el.options
  return {
    width: '100%',
    height: '100%',
    borderWidth: `${o.borderWidth || 1}pt`,
    borderStyle: o.borderStyle || 'solid',
    borderColor: o.borderColor || '#333',
    backgroundColor: o.backgroundColor || 'transparent',
    borderRadius: el.printElementType.type === 'oval' ? '50%' : '0',
    boxSizing: 'border-box',
  }
}

/** 复选框方框样式（画布与出纸共用 core 判据）：boxBorder* 边框/圆角/boxBackgroundColor，none 与 0 宽不画边 */
function checkboxBoxStyle(el: RuntimeElement, withBackground: boolean): Record<string, string> {
  const o = el.options
  const box = resolveCheckboxBoxStyle(o)
  return {
    boxSizing: 'border-box',
    borderRadius: box.borderRadius,
    ...(box.border ? { border: box.border } : {}),
    ...(withBackground && box.backgroundColor ? { backgroundColor: box.backgroundColor } : {}),
  }
}

/** OFD 安全的勾选 SVG：path/rect + 标签属性描边，边长与几何一律取 core 单点 */
function checkboxSvg(el: RuntimeElement, variant: 'box' | 'label') {
  const o = el.options
  const edgeMm = resolveCheckboxBoxSizeFromOptions(variant, o).edgeMm
  const geometry = resolveCheckboxGeometry({
    variant,
    width: edgeMm,
    height: edgeMm,
    boxEdgeMm: edgeMm,
    checkedPadding: typeof o.checkedPadding === 'number' ? o.checkedPadding : 0.6,
    checkedLineWidth: typeof o.checkedLineWidth === 'number' ? o.checkedLineWidth : 0.6,
  })
  if (!geometry.ok || !resolveDesignChecked(o.checked)) return undefined
  const spec = resolveCheckboxSvgSpec({
    checkedStyle: o.checkedStyle,
    checkedColor: o.checkedColor,
    strokeWidth: geometry.strokeWidth,
  })
  const size = `${geometry.sizeMm}mm`
  return h('svg', {
    viewBox: '0 0 100 100', preserveAspectRatio: 'none', width: size, height: size,
    style: { display: 'block', flex: 'none' },
  }, spec.kind === 'rect'
    ? [h('rect', { x: 0, y: 0, width: 100, height: 100, fill: spec.fill })]
    : [h('path', {
      d: spec.d, fill: 'none', stroke: spec.stroke,
      'stroke-width': spec.strokeWidth, 'stroke-linecap': 'round',
    })])
}

function checkboxLabelContent(el: RuntimeElement, host?: ContentHost) {
  const o = el.options
  const autoWidth = o.autoWidth === true
  const labelRaw = String(o.formatter ?? o.testData ?? '')
  const label = autoWidth ? normalizeAutoWidthLabel(labelRaw) : labelRaw
  const widthMm = o.width ?? 0
  const heightMm = o.height ?? 0
  // 纯方框模式：标签为空（含纯空白）时元素盒就是方框；
  // 显式尺寸或有元素边框时下沉一层，外层承载元素边框/背景，方框边框/圆角/背景画在正方形上
  if (label.trim() === '') {
    const edgeMm = resolveCheckboxBoxSizeFromOptions('box', o).edgeMm
    const padding = elementContentPadding(el)
    // 有元素边框或内边距时方框必须下沉内层：外层承载元素边框/背景/内边距（与出纸端同一判据）
    const sink = isCheckboxSizeOverridden(o) || resolveElementBorder(el.printElementType.type, o) !== null
      || (padding !== undefined && hasContentPadding(padding))
    const svg = checkboxSvg(el, 'box')
    const shell = { display: 'flex', alignItems: 'center', justifyContent: 'center' }
    if (!sink) {
      return h('div', {
        class: 'print-checkbox',
        style: {
          width: '100%', height: '100%', ...shell,
          ...checkboxBoxStyle(el, false),
          backgroundColor: o.boxBackgroundColor || o.backgroundColor || 'transparent',
        },
      }, svg ? [svg] : [])
    }
    return h('div', {
      class: 'print-checkbox',
      style: { width: '100%', height: '100%', ...shell, backgroundColor: o.backgroundColor || 'transparent' },
    }, [h('div', {
      style: { width: `${edgeMm}mm`, height: `${edgeMm}mm`, ...shell, ...checkboxBoxStyle(el, true) },
    }, svg ? [svg] : [])])
  }
  const layout = resolveCheckboxLabelLayout({
    width: widthMm,
    height: heightMm,
    label,
    labelGap: o.labelGap,
    labelPosition: o.labelPosition,
    boxEdgeMm: resolveCheckboxBoxSizeFromOptions('label', o).edgeMm,
  })
  const svg = checkboxSvg(el, 'label')
  const box = h('div', {
    class: 'print-checkbox-box',
    style: {
      width: `${layout.boxSize}mm`, height: `${layout.boxSize}mm`, flex: 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      ...checkboxBoxStyle(el, true),
    },
  }, svg ? [svg] : [])
  // 标签与文本同口径：垂直对齐缺省「中」保持存量居中外观；撑满盒高让 shrink 探针能判溢出
  const { style: textStyle } = textLikeStyle(
    { ...el, options: { ...o, verticalAlign: o.verticalAlign ?? CHECKBOX_LABEL_DEFAULT_VERTICAL_ALIGN } },
    host?.fonts,
  )
  // 自动模式：可见文本由 Core 按内容盒宽截断；样式强制单行、去 data-fit（§6.2）
  let visibleLabel = label
  let autoTextStyle: Record<string, string> = {}
  if (autoWidth) {
    const fixedMm = resolveCheckboxAutoWidthFixedMm(o, label)
    const labelWidthMm = Math.max(0, widthMm - fixedMm)
    const weight = normalizeFontWeight(o.fontWeight)
    visibleLabel = truncateTextToWidthMm(label, labelWidthMm, o.fontSize ?? 12, {
      bold: weight >= 600,
      letterSpacingPt: typeof o.letterSpacing === 'number' && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
    }).text
    autoTextStyle = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  }
  const labelNode = h('div', {
    class: 'print-checkbox-label-text',
    style: {
      ...textStyle,
      ...(autoWidth ? autoTextStyle : {}),
      width: 'auto', flex: '1 1 0', minWidth: '0',
      backgroundColor: 'transparent',
      ...(layout.order[0] === 'box'
        ? { marginLeft: `${layout.gap}mm` }
        : { marginRight: `${layout.gap}mm` }),
    },
    dataset: autoWidth ? undefined : fitDataset(el),
    text: visibleLabel,
  })
  return h('div', {
    class: 'print-checkbox-label',
    style: {
      width: '100%', height: '100%', boxSizing: 'border-box',
      display: 'flex', alignItems: 'center',
      backgroundColor: o.backgroundColor || 'transparent',
    },
  }, layout.order[0] === 'box' ? [box, labelNode] : [labelNode, box])
}

export function imageStyle(el: RuntimeElement): Record<string, string> {
  const o = el.options
  return {
    objectFit: o.fit || 'contain',
    // 取位与放大的判据与出纸同源（core crop-style）：锚点即放大不动点，两端不许各拼一遍
    ...cropStyleDeclarations(o.fit, o.fitScale, o.objectPosition),
    maxWidth: o.maxWidth ? `${o.maxWidth}mm` : '100%',
    maxHeight: o.maxHeight ? `${o.maxHeight}mm` : '100%',
  }
}

/**
 * 自动缩小探针属性：与 Vue 3 轨 TextElement / LongTextElement 的 data-fit-* 集合一致，
 * 供 print-designer 的实测遍（core/browser fitTextNode）读取基准字号与下限。
 */
function fitDataset(el: RuntimeElement): Record<string, string> {
  const o = el.options
  const ds: Record<string, string> = {
    fitBase: String(o.fontSize || 12),
    fitMin: String(resolveShrinkMinFontSize(o.shrinkMinFontSize)),
  }
  if (resolveElementTextFit(el.printElementType.type, o) === 'shrink') ds.fit = 'shrink'
  return ds
}

/** 元素内容宿主上下文：与统一注册表的契约同形 */
export type ContentHost = ElementContentHost

/**
 * 内置元素的内容渲染器表：每项即原先 switch 的一个 case，逐字保留实现。
 * 注册进统一注册表后，内置与插件走同一条 `getElementDefinition(type).renderContent`
 * 分派路径；第三方可覆盖同 type 的渲染器，注销后自动回落到本表。
 */
const BUILTIN_CONTENT_RENDERERS: Readonly<Record<string, ElementContentRenderer>> = {
  text: (el, _designMode, host) => {
    const { style } = textLikeStyle(el, host?.fonts)
    const o = el.options
    // 设计态显示原始表达式（与 Vue 3 轨的 displayText 口径一致），不做数据求值
    const raw = String(o.testData || o.formatter || '')
    let visible = raw || trG('elements.k41')
    let autoStyle: Record<string, string> = {}
    let autoDataset: Record<string, string> | undefined = fitDataset(el)
    if (o.autoWidth === true) {
      const label = normalizeAutoWidthLabel(raw)
      if (label) {
        // text 固定构件仅左右边框 + 内边距，与出纸同口径
        const widthMm = (o.width ?? 0)
        const labelWidthMm = Math.max(0, widthMm - resolveTextAutoWidthFixedMm(o))
        const weight = normalizeFontWeight(o.fontWeight)
        visible = truncateTextToWidthMm(label, labelWidthMm, o.fontSize ?? 12, {
          bold: weight >= 600,
          letterSpacingPt: typeof o.letterSpacing === 'number' && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
        }).text
        autoStyle = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
        autoDataset = undefined
      }
    }
    return h('div', {
      class: 'print-text', style: { ...style, ...autoStyle }, dataset: autoDataset,
      text: visible,
    })
  },
  longText: (el, _designMode, host) => {
    const { style } = textLikeStyle(el, host?.fonts)
    const o = el.options
    return h('div', {
      class: 'print-longtext', style, dataset: fitDataset(el),
      // Vue 3 轨的长文本设计态只看 formatter，占位文案是「长文本内容」
      text: String(o.formatter || '') || trG( 'elements.k42'),
    })
  },
  hline: (el) => h('div', { class: 'print-line', style: lineStyle(el) }),
  vline: (el) => h('div', { class: 'print-line', style: lineStyle(el) }),
  rect: (el) => h('div', { class: 'print-shape', style: shapeStyle(el) }),
  oval: (el) => h('div', { class: 'print-shape', style: shapeStyle(el) }),
  checkboxLabel: (el, _designMode, host) => checkboxLabelContent(el, host),
  image: (el, _designMode, host) => {
    const o = el.options
    const raw = String(o.src ?? '')
    // 与插件/表格同源：宿主注入 designData 时按其数据根求值，未注入回落内置 demo 数据。
    // 否则表达式 src（如动态 base64 的 {logo}）在设计态永远求值为空，画布看不到图。
    const demoData = host?.designData?.length ? host.designData[0] : DEFAULT_DEMO_DATA
    const src = raw.includes('{') ? evaluateTemplate(raw, demoData) : raw
    return h('div', { class: 'print-image' }, [
      src
        ? h('img', { src, style: imageStyle(el), draggable: 'false' })
        : h('div', { class: 'image-placeholder', text: trG( 'elements.k43') }),
    ])
  },
  qrcode: (el) => renderQrcode(el),
  barcode: (el) => renderBarcode(el),
  html: (el) => {
    // 与 Vue 3 轨 HtmlElement 同口径：先表达式求值，再 DOMPurify 消毒后注入
    const o = el.options
    const raw = String(o.formatter ?? '')
    const html = raw
      ? DOMPurify.sanitize(evaluateTemplate(raw, {}))
      : '<div style="background:#e0e0e0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:10pt;color:#999">HTML</div>'
    return h('div', { class: 'print-html', html })
  },
  pageNumber: (el, designMode, host) => {
    const o = el.options
    return h('div', {
      class: 'page-number-element',
      style: {
        fontSize: `${o.fontSize || 12}pt`,
        fontWeight: o.fontWeight || 'normal',
        fontFamily: resolveCanvasFontFamily(o.fontFamily, host?.fonts),
        color: o.color || '#333',
        textAlign: o.textAlign || 'left',
        ...(o.textAlign === 'justify' ? { textAlignLast: 'justify' } : {}),
      },
      text: designMode ? (o.title || '{pageIndex}/{totalPages}') : String(o.title || ''),
    })
  },
  table: (el, _designMode, host) =>
    host
      ? renderTable(el, host.store, host.fire, host.designData, host.fonts, host.path, host.renderNested, host.drillPath, host.staticPreview === true)
      : h('div', { class: 'print-table' }),
  flowList: (el, _designMode, host) => renderFlowListElement(el, undefined, host?.store, host?.fonts),
  div: () => h('div', { class: 'pd-container-canvas', dataset: { containerType: 'div' } }),
  cell: () => h('div', { class: 'pd-container-canvas', dataset: { containerType: 'cell' } }),
}

// 模块加载即注入内置渲染器；重复加载（多打包副本）按 type 幂等覆盖，结果一致。
registerElementRenderers(BUILTIN_CONTENT_RENDERERS)

function content(el: RuntimeElement, designMode: boolean, host?: ContentHost) {
  const type = el.printElementType.type
  const renderer = getElementDefinition(type)?.renderContent
  if (renderer) return renderer(el, designMode, host)
  // 插件元素：优先消费 plugin-kit 的框架无关画布渲染；未注册 UI 仍按类型名占位
  const ui = getCanvasElementUI(type)
  if (!ui) return h('div', { text: type })
  const box = document.createElement('div')
  box.className = 'plugin-kit-canvas'
  box.style.width = '100%'
  box.style.height = '100%'
  try {
    mountElementUIResult(`canvas:${el.id}`, ui.renderCanvas({
      element: el,
      // 宿主注入真实业务数据时优先用之，未注入维持历史口径（内置 demo 数据）
      data: host?.designData?.length ? host.designData : [DEFAULT_DEMO_DATA],
      designMode: true,
    }), box)
  } catch {
    box.textContent = String(type)
  }
  return box
}

/** 选中角标文本：与 Vue 3 轨 BaseElement 的 posLabel 逐字一致（四舍五入到整数 mm） */
export function positionLabel(o: { left: number; top: number; width: number; height: number }) {
  return `x:${Math.round(o.left)} y:${Math.round(o.top)} ${Math.round(o.width)}×${Math.round(o.height)}mm`
}

export function resolveDynamicDesignElement(el: RuntimeElement, data: Record<string, any>) {
  const nonFlow = el.zone === 'header' || el.zone === 'footer' || !!el.options.fixed || !!el.options.repeatOnEveryPage
  const { options, hidden, errors } = resolveElementLogic(el.options, el.printElementType?.type || 'text', data, nonFlow)
  return { el: hidden || options === el.options ? el : { ...el, options }, hidden, errors }
}

/** 显示路径追加一步：与 elementPathKey 的机器格式分离，保持 elements[i].children[id] 可读形态 */
function appendDisplayStep(display: string, step: ElementPathStep): string {
  return step.relation === 'cell'
    ? `${display}.cell[${step.row},${step.column}]`
    : `${display}.${step.relation}[${step.id}]`
}

/** 嵌套容器的子元素分组：仅读区块 options.children */
function nestedChildGroups(el: RuntimeElement): Array<{ relation: 'children'; list: RuntimeElement[] }> {
  const list = (el.options as unknown as Record<string, unknown>).children
  return Array.isArray(list) ? [{ relation: 'children', list: list as RuntimeElement[] }] : []
}

/** 动态预览实例的内部标记字段：仅存在于渲染用克隆，不写回 store。 */
const PREVIEW_INSTANCE_FLAG = '__previewInstance' as const
const PREVIEW_INSTANCE_KEY = '__previewInstanceKey' as const

function isPreviewInstance(el: RuntimeElement): boolean {
  return (el as unknown as Record<string, unknown>)[PREVIEW_INSTANCE_FLAG] === true
}

function previewInstanceKeyOf(el: RuntimeElement): string | undefined {
  return (el as unknown as Record<string, unknown>)[PREVIEW_INSTANCE_KEY] as string | undefined
}

/** 循环预览实例键：容器 ElementPath + 原始循环项下标，稳定且不写回模板 */
export function previewInstanceKey(path: ElementPath, index: number): string {
  return `${elementPathKey(path)}#${index}`
}

/** 循环预览的浅绑定：只求值展示类字段，克隆渲染，不写回 store。 */
function bindPreviewSubtree(
  el: RuntimeElement,
  data: Record<string, unknown>,
  instanceKey?: string,
  active = false,
): RuntimeElement {
  const clone = JSON.parse(JSON.stringify(el)) as RuntimeElement
  const walk = (node: RuntimeElement, scopeData: Record<string, unknown>) => {
    const marker = node as unknown as Record<string, unknown>
    // 非活动实例整棵子树标记静态预览，避免命中落到动态实例（R7）；活动实例保留模板路径键交互
    marker[PREVIEW_INSTANCE_FLAG] = !active
    if (instanceKey !== undefined) marker[PREVIEW_INSTANCE_KEY] = instanceKey
    const o = node.options as unknown as Record<string, unknown>
    for (const key of ['formatter', 'src'] as const) {
      const raw = o[key]
      if (typeof raw === 'string' && raw.includes('{')) o[key] = evaluateTemplate(raw, scopeData)
    }
    if (typeof o.checked === 'string') {
      try { o.checked = Boolean(safeEval(o.checked, scopeData)) } catch { /* 预览求值失败保留原文 */ }
    }
    const children = o.children
    if (Array.isArray(children)) for (const child of children) if (child && typeof child === 'object') walk(child as RuntimeElement, scopeData)
    const rows = o.tableRows as Array<{ type?: string; cells?: Array<Record<string, unknown>> }> | undefined
    if (!Array.isArray(rows) || rows.length === 0) return
    // 与出纸 bindTableData 同口径：明细 data 行切到表格自身 dataSource 首条样例上下文，小计/汇总带 rows 聚合源
    const mode = rows.some(r => r.type === 'grid') ? 'dynamic' : String(o.tableMode ?? 'dynamic')
    const source = resolveListSource(o, scopeData)
    const ctxSource = source.rawSource ?? source.key
    const summaryRows = ctxSource
      ? source.list.map(item => buildLoopItemContext({}, ctxSource, item))
      : source.list
    for (const row of rows) {
      let rowScope = scopeData
      if (mode === 'dynamic' && row.type === 'data' && source.list.length > 0) {
        const item = source.list[0]!
        rowScope = {
          ...(ctxSource ? buildLoopItemContext(scopeData, ctxSource, item) : { ...scopeData, ...item }),
          $rowIndex: 0, $rowCount: source.list.length, $isFirst: true, $isLast: source.list.length === 1,
        }
      } else if (mode === 'dynamic' && (row.type === 'subtotal' || row.type === 'summary')) {
        rowScope = { ...scopeData, rows: summaryRows }
      }
      // 显式声明的明细列表为空时保留原占位表达式，避免被外层同名字段污染；未声明数据源时维持外层作用域兼容
      const hasExplicitSource = typeof o.dataSource === 'string' && o.dataSource.trim().length > 0
      const keepDataTemplate = mode === 'dynamic' && row.type === 'data' && hasExplicitSource && source.list.length === 0
      for (const cell of row.cells ?? []) {
        if (!keepDataTemplate) {
          for (const key of ['formatter', 'src'] as const) {
            const raw = cell[key]
            if (typeof raw === 'string' && raw.includes('{')) cell[key] = evaluateTemplate(raw, rowScope)
          }
        }
        const nested = cell.children
        if (Array.isArray(nested)) for (const child of nested) if (child && typeof child === 'object') walk(child as RuntimeElement, rowScope)
      }
    }
  }
  walk(clone, data)
  return clone
}

/** 当前 div 的循环预览子元素：显式模板模式返回模板，否则按预览项绑定（缺省第 1 条）。 */
function previewLoopChildren(ctx: ShellCtx, el: RuntimeElement, path: ElementPath, list: RuntimeElement[]): RuntimeElement[] {
  if (String(el.printElementType?.type ?? '') !== 'div') return list
  if (ctx.state.containerPreviewIndex?.get(el.id) === CONTAINER_PREVIEW_TEMPLATE) return list
  const designRoot = ctx.host.designData?.[0] ?? DEFAULT_DEMO_DATA
  const rootEl = (ctx.store.templateData.elements as RuntimeElement[]).find(e => e.id === path.rootId)
  const firstStep = path.steps[0]
  const rootData = rootEl && firstStep?.relation === 'cell'
    && String(rootEl.printElementType?.type ?? '') === 'table'
    ? resolveTableRowDataRoot(rootEl, firstStep.row, designRoot)
    : designRoot
  const resolution = resolveContainerScope(
    { elements: ctx.store.templateData.elements as RuntimeElement[] },
    path,
    rootData,
    id => ctx.state.containerPreviewIndex?.get(id) ?? 0,
  )
  const array = resolution.ownSource?.value
  if (!Array.isArray(array) || array.length === 0) return list
  // 循环项含嵌套表格时只渲染当前预览组的一张表格：画布展示一个样例即可，组数多时不铺满多张
  if (list.some(child => String(child.printElementType?.type ?? '') === 'table')) {
    const requested = ctx.state.containerPreviewIndex?.get(el.id) ?? 0
    const index = Math.min(Math.max(0, Number.isFinite(requested) ? Math.trunc(requested) : 0), array.length - 1)
    const template = { elements: ctx.store.templateData.elements as RuntimeElement[] }
    const scoped = resolveContainerScope(
      template,
      path,
      designRoot,
      id => id === el.id ? index : (ctx.state.containerPreviewIndex?.get(id) ?? 0),
    )
    const key = previewInstanceKey(path, index)
    return list.map(child => bindPreviewSubtree(child, scoped.scope, key, true))
  }
  return list.map(child => bindPreviewSubtree(child, resolution.scope))
}

export function renderDesignElement(
  ctx: ShellCtx,
  el: RuntimeElement,
  hideHandles = false,
  path?: ElementPath,
  display?: string,
  hideSelection = false,
  slot?: DesignBox,
  staticPreview = false,
) {
  const s = ctx.store
  // 单元格或单元格内更深层子元素被选中时根元素仍在 selectedIds 里维持上下文，但画布不展示父级表格的选中外观。
  const nestedInRoot = s.nestedSelection !== null && s.nestedSelection.rootId === el.id && s.nestedSelection.steps.length > 0
  const nestedTableSelected = nestedInRoot && s.resolveSelection()?.element.printElementType?.type === 'table'
  const rootSuppressed = path?.steps.length === 0 && nestedInRoot
    && (!!s.selectedTableCell || nestedTableSelected || el.printElementType?.type === 'table')
  const selected = !staticPreview && !hideSelection && s.selectedIds.has(el.id) && !rootSuppressed
  const previewed = s.previewIds.has(el.id)
  const designData = ctx.host.designData?.[0] ?? DEFAULT_DEMO_DATA
  const resolved = resolveDynamicDesignElement(el, designData)
  let previewEl = resolved.el
  // 自动宽度 + dynamic：在克隆的预览副本上按求值内容重算 width，不写回 store（§6.2）。
  // 无 dynamic 时 resolveDynamicDesignElement 返回 store 元素本身，必须克隆后再改。
  const previewType = previewEl.printElementType?.type
  if (
    previewEl.options.autoWidth === true
    && (previewType === 'checkboxLabel' || previewType === 'text')
  ) {
    previewEl = { ...previewEl, options: { ...previewEl.options } }
    const label = normalizeAutoWidthLabel(previewEl.options.formatter ?? previewEl.options.testData ?? '')
    const width = resolveElementAutoWidthMm(previewEl, label)
    if (width !== null) previewEl.options.width = width
  }
  const o = previewEl.options
  const zone = el.zone || 'content'
  const pathKey = path ? elementPathKey(path) : undefined
  // 就地下钻：作用域容器描边、当前层子元素正常、更深层淡化（仍可点击，由选择规则钳到当前层）
  const drill = ctx.drillPath ?? null
  const drillKey = drill ? elementPathKey(drill) : null
  const isDrillScope = drillKey !== null && pathKey === drillKey
  const inDrillScope = drill !== null && path !== undefined && drillKey !== null
    && isElementPathPrefix(drill, path)
  const isDrillDimmed = inDrillScope && path !== undefined && path.steps.length - drill!.steps.length > 1
  // R2/R7：作用域边界与更深层只做静态预览，不接交互（mousedown 不带 pathKey），
  // 但保留 data 路径键供 DOM 落点定位（拖拽/跨容器判定遍历此属性）。
  // 非活动循环预览实例例外：它是规范节点的克隆，保留路径键会误命中，故完全去掉。
  // 浮层场景没有 drillPath，浮层内编辑能力保持不变。
  const isDynamicPreview = isPreviewInstance(el)
  const previewKey = previewInstanceKeyOf(el)
  const isStaticPreview = staticPreview || isDrillScope || isDrillDimmed || isDynamicPreview
  const pathSelected = !isStaticPreview && !hideSelection && pathKey !== undefined && s.nestedSelection !== null
    && elementPathKey(s.nestedSelection) === pathKey
  const interactivePathKey = isStaticPreview ? undefined : pathKey
  const domPathKey = isDynamicPreview || staticPreview ? undefined : pathKey
  // 非活动实例的表格只读渲染：隔离 store 选区，禁止显示活动实例的单元格高亮
  const renderStore = isDynamicPreview
    ? Object.assign(Object.create(s), { tableSelection: null }) as DesignerStore
    : s
  const renderNested = path && display !== undefined
    ? (element: RuntimeElement, childPath: ElementPath, childSlot?: DesignBox) => {
      const steps = childPath.steps.slice(path.steps.length)
      const childDisplay = steps.reduce(appendDisplayStep, display)
      return renderDesignElement(ctx, element, true, childPath, childDisplay, hideSelection, childSlot, staticPreview)
    }
    : undefined
  const children: unknown[] = [content(previewEl, true, {
    store: renderStore,
    fire: ctx.fire,
    designData: ctx.host.designData,
    fonts: ctx.host.fonts,
    path,
    drillPath: ctx.drillPath ?? null,
    staticPreview: staticPreview || isDynamicPreview,
    renderNested,
  })]
  if (resolved.errors.length > 0) {
    children.push(h('div', {
      class: 'dynamic-error-badge',
      title: resolved.errors.join('\n'),
      style: {
        position: 'absolute', top: '-7px', right: '-7px', width: '14px', height: '14px',
        borderRadius: '50%', background: '#dc2626', color: '#fff', fontSize: '10px',
        lineHeight: '14px', textAlign: 'center', fontWeight: '700', pointerEvents: 'auto', zIndex: '5',
      },
      text: '!',
    }))
  }
  // 嵌套容器子元素：div / cell(flow) 用 core 排布算法算本地槽位，cell(absolute) 保留作者坐标
  if (renderNested && path) {
    for (const { relation, list } of nestedChildGroups(previewEl)) {
      const rendered = previewLoopChildren(ctx, previewEl, path, list)
      const containerType = String(previewEl.printElementType?.type ?? '')
      const isStream = containerType === 'div' || (containerType === 'cell' && previewEl.options?.childLayout === 'flow')
      const containerBox = isStream && path ? s.resolveNestedDisplayBox(path) : null
      const slots = isStream
        ? computeDesignSlotsFor(previewEl, rendered, containerBox?.width ?? 0, containerBox?.height ?? 0)
        : []
      const slotMap = new Map(slots.map(s => [s.element, s]))
      for (const child of rendered) {
        children.push(renderNested(child, {
          rootId: path.rootId,
          steps: [...path.steps, { relation, id: child.id }],
        }, slotMap.get(child)))
      }
    }
  }
  // Vue 3 轨 BaseElement：拖拽中元素变淡（.drag-ghost）并叠加虚线副本框（.drag-preview）
  if (s.draggingIds.has(el.id)) children.push(h('div', { class: 'drag-preview' }))
  // 嵌套选中的子元素同样出缩放手柄（小画布/主画布按路径拖拽缩放）
  const nestedSelected = pathSelected && !!path && path.steps.length > 0
    && el.printElementType?.type !== 'table'
  if (!staticPreview && ((selected && !hideHandles) || nestedSelected)) {
    children.push(h('div', { class: 'resize-handles' }, RESIZE_POINTS.map((p: string) => h('div', {
      class: `resize-handle handle-${p}`,
      dataset: { point: p, elId: el.id },
      onMousedown: (ev: Event) => nestedSelected && path
        ? ctx.fire('nested-resize-start', { event: ev as MouseEvent, id: el.id, point: p, path, pathKey })
        : ctx.fire('resize-start', { event: ev as MouseEvent, id: el.id, point: p }),
    }))))
    if (selected && !hideHandles) {
      children.push(h('div', { class: 'selected-indicator' }, [
        h('div', { class: 'position-label', text: positionLabel(o) }),
      ]))
    }
  }
  const elStyle = elementStyle(previewEl)
  // 嵌套表格保持自身列宽之和，不随父容器流式槽位（如 column 方向）拉伸
  const effectiveSlot = slot && el.printElementType?.type === 'table'
    ? { ...slot, width: resolveTableWidthMm(previewEl.options) }
    : slot
  if (resolved.hidden) {
    elStyle.opacity = '0.35'
    elStyle.outline = '1px dashed #64748b'
  }
  return h('div', {
    class: [
      'print-element',
      `type-${el.printElementType.type}`,
      `zone-${zone}`,
      selected || pathSelected ? 'selected' : '',
      isDrillScope ? 'is-drill-scope' : '',
      isDrillDimmed ? 'is-drill-dimmed' : '',
      isStaticPreview && path !== undefined ? 'is-static-preview' : '',
      previewed ? 'previewed' : '',
      s.draggingIds.has(el.id) ? 'drag-ghost' : '',
      'design-mode',
      o.locked ? 'locked' : '',
      o.visible === false ? 'hidden' : '',
      resolved.hidden ? 'dynamic-hidden' : '',
    ].filter(Boolean).join(' '),
    style: effectiveSlot
      ? {
        ...elStyle,
        left: `${effectiveSlot.left}mm`,
        top: `${effectiveSlot.top}mm`,
        width: `${effectiveSlot.width}mm`,
        height: `${effectiveSlot.height}mm`,
      }
      : elStyle,
    dataset: {
      elId: el.id,
      ...(path && display !== undefined ? { elementPath: display } : {}),
      ...(domPathKey !== undefined ? { elementPathKey: domPathKey } : {}),
      ...(isStaticPreview && path !== undefined ? { staticPreview: '' } : {}),
      ...(staticPreview ? { scopePreview: 'true' } : {}),
    },
    // 静态预览节点不接交互：点击冒泡到最近的可交互祖先，由 clampToDrillLevel 钳到当前层（R2/R7）
    // 非活动循环实例点击切换活动键，不选中模板路径
    onMousedown: staticPreview
      ? undefined
      : isDynamicPreview && previewKey !== undefined
        ? (ev: Event) => {
          ev.stopPropagation()
          ctx.fire('preview-instance-select', { key: previewKey })
        }
        : (isStaticPreview && path !== undefined)
          ? undefined
          : (ev: Event) => ctx.fire('element-mousedown', {
            event: ev as MouseEvent,
            id: el.id,
            ...(interactivePathKey !== undefined ? { pathKey: interactivePathKey } : {}),
          }),
    // 双击判定在 print-designer 的 element-mousedown 分支（paint 全量重建会断掉原生 dblclick）
    onContextmenu: staticPreview || isStaticPreview
      ? undefined
      : (ev: Event) => {
        ev.preventDefault()
        ev.stopPropagation()
        ctx.fire('contextmenu', { event: ev as MouseEvent, id: el.id })
      },
  }, children as never)
}

/** mm → px（供画布几何换算复用同一口径） */
export { mmToPx }
