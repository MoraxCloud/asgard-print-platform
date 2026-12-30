// 复选框落纸计划：区分 checkbox 外层方框与 checkboxLabel 内层方框，并保证背景色由本分支输出。

import {
  renderCheckboxSvg,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
} from './checkbox.js'
import type { CheckedStyle, CheckboxLabelOrder, LabelPosition } from './checkbox.js'

export type BorderStyle = 'solid' | 'dashed' | 'dotted' | 'none'

export interface CheckboxBorderInput {
  readonly borderWidth: number
  readonly borderStyle: BorderStyle
  readonly borderColor: string
}

export function resolveCheckboxBorder(input: CheckboxBorderInput): string | undefined {
  if (input.borderStyle === 'none' || input.borderWidth <= 0) {
    return undefined
  }
  return `${input.borderWidth}pt ${input.borderStyle} ${input.borderColor}`
}

export interface CheckboxBoxStyleInput extends CheckboxBorderInput {
  readonly backgroundColor?: string
  readonly checkboxRadius: number
}

export interface CheckboxBoxStyle {
  readonly border: string | undefined
  readonly borderRadius: string
  readonly backgroundColor: string | undefined
}

export function resolveCheckboxBoxStyle(input: CheckboxBoxStyleInput): CheckboxBoxStyle {
  return {
    border: resolveCheckboxBorder(input),
    borderRadius: `${input.checkboxRadius}mm`,
    backgroundColor: input.backgroundColor,
  }
}

export interface CheckboxRenderPlanInput extends CheckboxBoxStyleInput {
  readonly variant: 'checkbox' | 'checkboxLabel'
  readonly width: number
  readonly height: number
  readonly checkedPadding: number
  readonly checkedLineWidth: number
  readonly checkedStyle?: CheckedStyle
  readonly checkedColor?: string
  readonly label?: string
  readonly labelGap?: number
  readonly labelPosition?: LabelPosition
}

export interface CheckboxOuterStyle extends CheckboxBoxStyle {
  readonly svg: string
}

export interface CheckboxPlan {
  readonly kind: 'checkbox'
  readonly outer: CheckboxOuterStyle
}

export interface CheckboxLabelBox extends CheckboxBoxStyle {
  readonly widthMm: number
  readonly heightMm: number
  readonly svg: string
}

export interface CheckboxLabelPlan {
  readonly kind: 'checkboxLabel'
  readonly outer: { readonly backgroundColor: string | undefined }
  readonly box: CheckboxLabelBox
  readonly label: {
    readonly text: string
    readonly widthMm: number
    readonly gapMm: number
    readonly order: CheckboxLabelOrder
  }
}

export interface CheckboxDegeneratePlan {
  readonly kind: 'degenerate'
  readonly code: 'checkbox.degenerate-box'
  readonly message: string
}

export type CheckboxRenderPlan = CheckboxPlan | CheckboxLabelPlan | CheckboxDegeneratePlan

export function resolveCheckboxRenderPlan(input: CheckboxRenderPlanInput): CheckboxRenderPlan {
  const geometry = resolveCheckboxGeometry({
    variant: input.variant === 'checkboxLabel' ? 'label' : 'box',
    width: input.width,
    height: input.height,
    checkedPadding: input.checkedPadding,
    checkedLineWidth: input.checkedLineWidth,
  })
  if (!geometry.ok) {
    return { kind: 'degenerate', code: geometry.code, message: geometry.message }
  }

  const svg = renderCheckboxSvg({
    style: input.checkedStyle ?? 'check',
    color: input.checkedColor,
    strokeWidth: geometry.strokeWidth,
  })
  const boxStyle = resolveCheckboxBoxStyle(input)

  if (input.variant === 'checkbox') {
    return { kind: 'checkbox', outer: { ...boxStyle, svg } }
  }

  const layout = resolveCheckboxLabelLayout({
    width: input.width,
    height: input.height,
    label: input.label ?? '',
    labelGap: input.labelGap ?? 1.5,
    labelPosition: input.labelPosition,
  })

  return {
    kind: 'checkboxLabel',
    outer: { backgroundColor: input.backgroundColor },
    box: {
      ...boxStyle,
      widthMm: geometry.boxWidth,
      heightMm: geometry.boxHeight,
      svg,
    },
    label: {
      text: input.label ?? '',
      widthMm: layout.labelWidth,
      gapMm: layout.gap,
      order: layout.order,
    },
  }
}
