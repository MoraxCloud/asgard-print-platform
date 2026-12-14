// 复选框（checkboxLabel，单类型兼容纯方框与带标签）的纯逻辑单点：判真、几何、OFD 安全 SVG 与标签排版。
// 出纸（html-generator）与画布（canvas shell）共用本文件，禁止任何一端再写一份坐标或线宽公式。

import { contentBoxSize, resolveContentPadding } from './element-padding.js'
import { elementBorderSideMm } from './element-border.js'
import { estimateTextWidthMm, settleAutoWidthMm } from './text-width.js'
import { normalizeFontWeight } from '../print/fonts.js'
import type { ElementOptions } from '../designer/types.js'
import { pointsToMm } from '../unit-system.js'

export type CheckboxCheckedStyle = 'check' | 'cross' | 'fill'
export type CheckboxLabelPosition = 'left' | 'right'
/**
 * 方框边长来源：
 * - height：旧口径，复合模式取元素高度、纯方框模式取元素盒短边
 * - fontSize：与标签字号等大（pt 换算 mm）
 * checkboxSize（mm）一旦出现即优先于本模式；两档都再按容器高度夹取，边长不超过高度。
 */
export type CheckboxSizeMode = 'height' | 'fontSize'

/** 出纸/画布/OFD 共用的字号缺省：未声明 fontSize 时按 12pt 走（与 html-generator 同口径）。 */
export const CHECKBOX_DEFAULT_FONT_SIZE_PT = 12

/** 勾选点集（viewBox 0 0 100 100）：只用 path/rect，OFD 的 SVG 子集才认。 */
export const CHECKBOX_PATHS = {
  check: 'M 20 55 L 42 76 L 80 26',
  cross: 'M 25 25 L 75 75 M 75 25 L 25 75',
} as const

/** checked 的真值字符集；其余值（含缺字段、求值失败）一律判假。 */
export const CHECKBOX_TRUTHY_VALUES: ReadonlySet<unknown> = new Set([true, 'true', 1, '1', 'Y', '是'])

export const CHECKBOX_DEFAULT_COLOR = '#333333'
export const CHECKBOX_DEFAULT_BORDER_COLOR = '#333'

export function isCheckedValue(value: unknown): boolean {
  return CHECKBOX_TRUTHY_VALUES.has(value)
}

export interface CheckboxSizeInput {
  readonly variant: 'box' | 'label'
  /** mm */
  readonly width: number
  /** mm */
  readonly height: number
  /** pt */
  readonly fontSizePt?: number
  readonly checkboxSizeMode?: CheckboxSizeMode
  /** mm，显式边长 */
  readonly checkboxSize?: number
}

export interface CheckboxBoxSize {
  /** mm，方框边长（正方形，已按容器高度夹取）；居中落位由各端承担：HTML 走 flex，OFD 用 (容器-边长)/2 */
  readonly edgeMm: number
}

/**
 * 方框边长单点：显式 mm > 模式（fontSize / height 旧口径），再按容器高度夹取，
 * 边长绝不允许超过容器高度。三端只认这里的结果，禁止各自再算一份。
 */
export function resolveCheckboxBoxSize(input: CheckboxSizeInput): CheckboxBoxSize {
  const explicit = input.checkboxSize
  let edge =
    typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0
      ? explicit
      : resolveModeEdge(input)
  if (input.height > 0) edge = Math.min(edge, input.height)
  return { edgeMm: edge }
}

function resolveModeEdge(input: CheckboxSizeInput): number {
  // 缺省走旧口径（存量模板无该字段 → 纸面版式不变），新模板由 defaultOptions 显式写 fontSize
  if (input.checkboxSizeMode !== 'fontSize') {
    return input.variant === 'label' ? input.height : Math.min(input.width, input.height)
  }
  const fontSizePt = input.fontSizePt ?? CHECKBOX_DEFAULT_FONT_SIZE_PT
  if (!(fontSizePt > 0)) return Math.min(input.width, input.height)
  return pointsToMm(fontSizePt)
}

/** 尺寸解析只读这几个字段，故取结构下界：ElementOptions 与出纸侧的宽松 opts 记录都能直接传入。 */
export interface CheckboxSizingFields {
  readonly width?: number
  readonly height?: number
  readonly fontSize?: number
  readonly checkboxSizeMode?: CheckboxSizeMode
  readonly checkboxSize?: number
  /** 内容内边距（mm）：方框夹取容器是扣减后的内容盒 */
  readonly contentPaddingTop?: number
  readonly contentPaddingRight?: number
  readonly contentPaddingBottom?: number
  readonly contentPaddingLeft?: number
}

/** 作者是否显式改过方框尺寸（true → 画布/OFD 要下沉一层正方形，false → 沿用旧的"铺满元素盒"画法）。 */
export function isCheckboxSizeOverridden(o: CheckboxSizingFields): boolean {
  return (typeof o.checkboxSize === 'number' && Number.isFinite(o.checkboxSize) && o.checkboxSize > 0)
    || o.checkboxSizeMode === 'fontSize'
}

/**
 * 三端从元素 options 直接取尺寸，避免各自复制一份 mode/fontSize 读取逻辑。
 * 夹取容器是内容盒：先扣 contentPadding*，方框绝不会超出内边距后的可用区域。
 */
export function resolveCheckboxBoxSizeFromOptions(
  variant: 'box' | 'label',
  o: CheckboxSizingFields,
): CheckboxBoxSize {
  const content = contentBoxSize(
    typeof o.width === 'number' ? o.width : 0,
    typeof o.height === 'number' ? o.height : 0,
    resolveContentPadding(o),
  )
  return resolveCheckboxBoxSize({
    variant,
    width: content.width,
    height: content.height,
    fontSizePt: typeof o.fontSize === 'number' ? o.fontSize : undefined,
    checkboxSizeMode: o.checkboxSizeMode === 'fontSize' ? 'fontSize' : undefined,
    checkboxSize: typeof o.checkboxSize === 'number' ? o.checkboxSize : undefined,
  })
}

/** 复合模式方框边长（mm）：排版与勾选几何共用这一个值。 */
export function resolveLabelCheckboxEdgeMm(o: CheckboxSizingFields): number {
  return resolveCheckboxBoxSizeFromOptions('label', o).edgeMm
}

export interface CheckboxGeometryInput {
  /** box：元素盒就是方框；label：方框按 resolveCheckboxBoxSize 取正方形 */
  readonly variant?: 'box' | 'label'
  readonly width: number
  readonly height: number
  /** mm */
  readonly checkedPadding: number
  /** pt */
  readonly checkedLineWidth: number
  /** 传入时替代 variant 推导出的边长（尺寸策略已在调用方解析完） */
  readonly boxEdgeMm?: number
}

export type CheckboxGeometry =
  | {
      readonly ok: true
      readonly boxWidthMm: number
      readonly boxHeightMm: number
      readonly sizeMm: number
      /** viewBox 100 口径的描边宽度 */
      readonly strokeWidth: number
    }
  | {
      readonly ok: false
      readonly code: 'checkbox.degenerate-box'
      readonly message: string
    }

/**
 * 勾选区 S = 短边 - 2×内边距；线宽换算只依赖 mm/pt，不读字体度量。
 * S <= 0 时返回退化结果，调用方只画框、不画勾。
 */
export function resolveCheckboxGeometry(input: CheckboxGeometryInput): CheckboxGeometry {
  const explicit = input.boxEdgeMm !== undefined && input.boxEdgeMm > 0
  const boxWidthMm = explicit ? input.boxEdgeMm! : (input.variant === 'label' ? input.height : input.width)
  const boxHeightMm = explicit ? input.boxEdgeMm! : input.height
  const sizeMm = Math.min(boxWidthMm, boxHeightMm) - 2 * input.checkedPadding
  if (!(sizeMm > 0)) {
    return {
      ok: false,
      code: 'checkbox.degenerate-box',
      message: `内边距 ${input.checkedPadding}mm 已吃掉整个方框（短边 ${Math.min(boxWidthMm, boxHeightMm)}mm），无法绘制勾选图形`,
    }
  }
  return {
    ok: true,
    boxWidthMm,
    boxHeightMm,
    sizeMm,
    strokeWidth: (pointsToMm(input.checkedLineWidth) / sizeMm) * 100,
  }
}

export type CheckboxSvgSpec =
  | {
      readonly kind: 'path'
      readonly d: string
      readonly fill: 'none'
      readonly stroke: string
      readonly strokeWidth: number
      readonly strokeLinecap: 'round'
    }
  | {
      readonly kind: 'rect'
      readonly x: 0
      readonly y: 0
      readonly width: 100
      readonly height: 100
      readonly fill: string
    }

export interface CheckboxSvgInput {
  readonly checkedStyle?: CheckboxCheckedStyle
  readonly checkedColor?: string
  readonly strokeWidth?: number
}

/** SVG 子集规格：check/cross 用 path，fill 用 rect；描边一律走标签属性供 OFD 解析。 */
export function resolveCheckboxSvgSpec(input: CheckboxSvgInput): CheckboxSvgSpec {
  const color = input.checkedColor || CHECKBOX_DEFAULT_COLOR
  if (input.checkedStyle === 'fill') {
    return { kind: 'rect', x: 0, y: 0, width: 100, height: 100, fill: color }
  }
  const d = input.checkedStyle === 'cross' ? CHECKBOX_PATHS.cross : CHECKBOX_PATHS.check
  return {
    kind: 'path',
    d,
    fill: 'none',
    stroke: color,
    strokeWidth: input.strokeWidth ?? 0,
    strokeLinecap: 'round',
  }
}

export interface CheckboxBorderInput {
  /** pt；缺省 0.75（存量模板未写边框字段时方框仍画默认边） */
  readonly boxBorderWidth?: number
  readonly boxBorderStyle?: string
  readonly boxBorderColor?: string
}

const VALID_BORDER_STYLES: ReadonlySet<string> = new Set(['solid', 'dashed', 'dotted', 'double'])

/** 方框边框（boxBorder* 专属字段）：宽度有效且线型非 none 才画；元素边框走 resolveElementBorder，互不混用。 */
export function resolveCheckboxBorder(input: CheckboxBorderInput): string | undefined {
  const width = input.boxBorderWidth ?? 0.75
  if (!Number.isFinite(width) || width <= 0) return undefined
  if (input.boxBorderStyle === 'none') return undefined
  const style = typeof input.boxBorderStyle === 'string' && VALID_BORDER_STYLES.has(input.boxBorderStyle)
    ? input.boxBorderStyle
    : 'solid'
  return `${width}pt ${style} ${input.boxBorderColor || CHECKBOX_DEFAULT_BORDER_COLOR}`
}

export interface CheckboxBoxStyleInput extends CheckboxBorderInput {
  readonly boxBackgroundColor?: string
  /** mm */
  readonly checkboxRadius?: number
}

export interface CheckboxBoxStyle {
  readonly border?: string
  readonly borderRadius: string
  readonly backgroundColor?: string
}

/** 方框样式：边框、圆角、背景各自独立；boxBorderStyle:'none' 只清边框，不清背景。 */
export function resolveCheckboxBoxStyle(input: CheckboxBoxStyleInput): CheckboxBoxStyle {
  return {
    border: resolveCheckboxBorder(input),
    borderRadius: `${input.checkboxRadius ?? 0}mm`,
    backgroundColor: input.boxBackgroundColor,
  }
}

/** 标签垂直对齐缺省：存量模板标签恒垂直居中，未显式配置时两端都按「中」落样式。 */
export const CHECKBOX_LABEL_DEFAULT_VERTICAL_ALIGN = 'middle'

/** 迁移只读这几个边框键，取结构下界：ElementOptions 与出纸侧的宽松 opts 记录都能直接传入 */
export interface CheckboxLegacyBorderFields {
  borderWidth?: number
  borderStyle?: string
  borderColor?: string
  boxBorderWidth?: number
  boxBorderStyle?: string
  boxBorderColor?: string
}

/**
 * 存量边框语义一次性迁移：旧模板 borderWidth/borderStyle/borderColor 画的是方框边框，
 * 新口径这组字段归元素边框（同文本）。未写 boxBorderWidth 且带旧边框字段时搬到 boxBorder*，
 * 并清空元素边框三键，出纸外观不变；已写 boxBorderWidth 的新模板原样返回（幂等）。
 * 出纸管线（data-binder）与设计器装载（normalizeTemplateUnits）共用本单点。
 */
export function migrateCheckboxLegacyOptions<T extends CheckboxLegacyBorderFields>(options: T): T {
  if (options.boxBorderWidth !== undefined) return options
  if (options.borderWidth === undefined && options.borderStyle === undefined && options.borderColor === undefined) {
    return options
  }
  const next = { ...options }
  next.boxBorderWidth = typeof options.borderWidth === 'number' ? options.borderWidth : 0.75
  if (options.borderStyle !== undefined) next.boxBorderStyle = options.borderStyle
  if (options.borderColor !== undefined) next.boxBorderColor = options.borderColor
  delete next.borderWidth
  delete next.borderStyle
  delete next.borderColor
  return next
}

export interface CheckboxLabelLayoutInput {
  readonly width: number
  readonly height: number
  readonly label: string
  /** mm */
  readonly labelGap?: number
  readonly labelPosition?: CheckboxLabelPosition
  /** 方框边长（mm），由 resolveCheckboxBoxSize 给出；缺省回落旧的 height×height */
  readonly boxEdgeMm?: number
}

export interface CheckboxLabelLayout {
  /** mm */
  readonly boxSize: number
  /** mm；标签为空时强制 0 */
  readonly gap: number
  /** mm */
  readonly labelWidth: number
  readonly order: readonly ['box', 'label'] | readonly ['label', 'box']
}

/** 标签排版：方框为 boxEdgeMm 的正方形（缺省旧口径 height），标签占剩余宽度；空标签不占间距。 */
export function resolveCheckboxLabelLayout(input: CheckboxLabelLayoutInput): CheckboxLabelLayout {
  const gap = input.label.trim().length === 0 ? 0 : (input.labelGap ?? 1.5)
  const boxSize = input.boxEdgeMm !== undefined && input.boxEdgeMm > 0 ? input.boxEdgeMm : input.height
  return {
    boxSize,
    gap,
    labelWidth: Math.max(0, input.width - boxSize - gap),
    order: input.labelPosition === 'right' ? ['label', 'box'] : ['box', 'label'],
  }
}

/**
 * 设计态是否显示勾选：字面布尔直接显示；表达式一律空框；其它字面值按真值表。
 * 与出纸不同，画布不做数据求值，避免作者看到假的勾选结果。
 */
export function resolveDesignChecked(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string' && value.includes('{')) return false
  return isCheckedValue(value)
}

// ─── 自动宽度（§4.1，checkboxLabel）：固定构件与宽度结算 ────────────────────

export interface CheckboxAutoWidthInput extends CheckboxSizingFields {
  readonly fontWeight?: string
  readonly letterSpacing?: number
  readonly labelGap?: number
  readonly labelPosition?: CheckboxLabelPosition
  readonly borderWidth?: number
  readonly borderStyle?: string
  readonly borderColor?: string
  readonly borders?: ElementOptions['borders']
  readonly maxWidth?: number
}

/**
 * checkboxLabel 自动宽度固定构件（mm）：左右元素边框 + 左右内边距 + 方框边长 + 标签间距。
 * 空标签间距 0。方框用临时 width 提升避免读到投影宽形成自反馈（§4.3）。
 */
export function resolveCheckboxAutoWidthFixedMm(o: CheckboxAutoWidthInput, label: string): number {
  const pad = resolveContentPadding(o)
  const border = elementBorderSideMm(o, 'left') + elementBorderSideMm(o, 'right')
  const tempWidth = Math.max(o.width ?? 0, (o.height ?? 0) + pad.left + pad.right)
  const box = resolveCheckboxBoxSizeFromOptions('label', { ...o, width: tempWidth }).edgeMm
  const gap = label.trim().length === 0 ? 0 : (Number.isFinite(o.labelGap) ? o.labelGap! : 1.5)
  return border + pad.left + pad.right + box + gap
}

/**
 * checkboxLabel 自动宽度（mm）：固定构件 + 文本宽，按 §4.5 结算。
 * 空标签不再跳过：固定构件里 gap=0、文本宽 0，宽度收敛到方框 + 内边距 + 元素边框，
 * 即「没有文字也只显示方框」（§4.5/§8 空标签口径修订）。
 */
export function resolveCheckboxAutoWidthMm(o: CheckboxAutoWidthInput, label: string): number {
  const normalized = String(label ?? '').replace(/\s+/g, ' ').trim()
  const fixed = resolveCheckboxAutoWidthFixedMm(o, normalized)
  const weight = normalizeFontWeight(o.fontWeight)
  const textWidth = estimateTextWidthMm(normalized, o.fontSize ?? CHECKBOX_DEFAULT_FONT_SIZE_PT, {
    bold: weight >= 600,
    letterSpacingPt: Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0,
  })
  return settleAutoWidthMm(fixed, textWidth, o.maxWidth)
}
