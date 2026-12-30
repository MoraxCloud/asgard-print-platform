// 复选框原型：判真语义、短边内切几何、OFD 安全 SVG 与 checkboxLabel 排版，全部以纯函数表达。

import { pointsToMm } from '@worm-print-platform/core'

export type CheckedStyle = 'check' | 'cross' | 'fill'
export type LabelPosition = 'left' | 'right'

export const CHECKBOX_PATHS = {
  check: 'M 20 55 L 42 76 L 80 26',
  cross: 'M 25 25 L 75 75 M 75 25 L 25 75',
} as const

export const CHECKBOX_TRUTHY_VALUES: ReadonlySet<unknown> = new Set([true, 'true', 1, '1', 'Y', '是'])

export const CHECKBOX_DEFAULTS = {
  checkedStyle: 'check',
  checkedColor: '#333333',
  checkedLineWidth: 0.6,
  checkedPadding: 0.6,
  checkboxRadius: 0,
  borderWidth: 0.75,
  borderColor: '#333',
} as const

export const CHECKBOX_LABEL_DEFAULTS = {
  ...CHECKBOX_DEFAULTS,
  labelPosition: 'left',
  labelGap: 1.5,
  formatter: '',
} as const

export interface CheckedEvaluation {
  readonly checked: boolean
  readonly failed: boolean
}

export function isCheckedValue(value: unknown): boolean {
  return CHECKBOX_TRUTHY_VALUES.has(value)
}

export function evaluateChecked(
  raw: boolean | string | undefined,
  evaluate: (expression: string) => unknown,
): CheckedEvaluation {
  if (raw === undefined || raw === false || raw === '') {
    return { checked: false, failed: false }
  }
  if (raw === true) {
    return { checked: true, failed: false }
  }
  try {
    const value = evaluate(raw)
    if (value === undefined) {
      return { checked: false, failed: true }
    }
    return { checked: isCheckedValue(value), failed: false }
  } catch {
    // 绑定阶段缺字段/表达式非法都按假处理，由 failed 标记交给诊断，不打断整行渲染。
    return { checked: false, failed: true }
  }
}

export interface CheckboxGeometryInput {
  readonly variant?: 'box' | 'label'
  readonly width: number
  readonly height: number
  readonly checkedPadding: number
  readonly checkedLineWidth: number
}

export type CheckboxGeometry =
  | {
      readonly ok: true
      readonly boxWidth: number
      readonly boxHeight: number
      readonly size: number
      readonly strokeWidth: number
      readonly viewBox: '0 0 100 100'
      readonly preserveAspectRatio: 'none'
    }
  | {
      readonly ok: false
      readonly code: 'checkbox.degenerate-box'
      readonly message: string
    }

export function resolveCheckboxGeometry(input: CheckboxGeometryInput): CheckboxGeometry {
  const boxWidth = input.variant === 'label' ? input.height : input.width
  const boxHeight = input.height
  const size = Math.min(boxWidth, boxHeight) - 2 * input.checkedPadding
  if (size <= 0) {
    return {
      ok: false,
      code: 'checkbox.degenerate-box',
      message: `内边距 ${input.checkedPadding}mm 已吃掉整个方框（短边 ${Math.min(boxWidth, boxHeight)}mm），无法绘制勾选图形`,
    }
  }
  return {
    ok: true,
    boxWidth,
    boxHeight,
    size,
    strokeWidth: (pointsToMm(input.checkedLineWidth) / size) * 100,
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
  }
}

export interface CheckboxSvgInput {
  readonly style: CheckedStyle
  readonly color?: string
  readonly strokeWidth?: number
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(3)))
}

export function renderCheckboxSvg(input: CheckboxSvgInput): string {
  const color = input.color ?? CHECKBOX_DEFAULTS.checkedColor
  if (input.style === 'fill') {
    return `<rect x="0" y="0" width="100" height="100" fill="${color}"></rect>`
  }
  const path = input.style === 'cross' ? CHECKBOX_PATHS.cross : CHECKBOX_PATHS.check
  const strokeWidth = formatNumber(input.strokeWidth ?? 0)
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round"></path>`
}

export interface CheckboxLabelLayoutInput {
  readonly width: number
  readonly height: number
  readonly label: string
  readonly labelGap: number
  readonly labelPosition?: LabelPosition
}

export type CheckboxLabelOrder = readonly ['box', 'label'] | readonly ['label', 'box']

export interface CheckboxLabelLayout {
  readonly boxSize: number
  readonly gap: number
  readonly labelWidth: number
  readonly order: CheckboxLabelOrder
}

export function resolveCheckboxLabelLayout(input: CheckboxLabelLayoutInput): CheckboxLabelLayout {
  const gap = input.label.length === 0 ? 0 : input.labelGap
  const position = input.labelPosition ?? 'left'
  const order: CheckboxLabelOrder = position === 'left' ? ['box', 'label'] : ['label', 'box']
  return {
    boxSize: input.height,
    gap,
    labelWidth: Math.max(0, input.width - input.height - gap),
    order,
  }
}
