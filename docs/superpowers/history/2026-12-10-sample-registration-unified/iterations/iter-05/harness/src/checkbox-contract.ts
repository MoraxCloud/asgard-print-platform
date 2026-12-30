// 复选框契约原型：checked 的 boolean|string 联合、枚举白名单与 mm/pt 单位元数据。

export type CheckboxOptionUnit = 'mm' | 'pt'

export interface CheckboxOptionMeta {
  readonly type: 'bool' | 'text' | 'enum' | 'number'
  readonly unit?: CheckboxOptionUnit
  readonly values?: readonly string[]
  readonly union?: readonly ('boolean' | 'string')[]
}

export const CHECKBOX_OPTION_META = {
  checked: { type: 'text', union: ['boolean', 'string'] },
  checkedStyle: { type: 'enum', values: ['check', 'cross', 'fill'] },
  checkedColor: { type: 'text' },
  checkedLineWidth: { type: 'number', unit: 'pt' },
  checkedPadding: { type: 'number', unit: 'mm' },
  checkboxRadius: { type: 'number', unit: 'mm' },
  labelPosition: { type: 'enum', values: ['left', 'right'] },
  labelGap: { type: 'number', unit: 'mm' },
  borderWidth: { type: 'number', unit: 'pt' },
} as const satisfies Record<string, CheckboxOptionMeta>

export interface CheckboxOptionDiagnostic {
  readonly code: string
  readonly path: string
  readonly message: string
}

export type CheckboxOptionsValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly diagnostics: readonly CheckboxOptionDiagnostic[] }

const LABEL_ONLY_KEYS: ReadonlySet<string> = new Set(['labelPosition', 'labelGap'])

export function validateCheckboxOptions(
  input: Readonly<Record<string, unknown>>,
  variant: 'checkbox' | 'checkboxLabel',
): CheckboxOptionsValidation {
  const diagnostics: CheckboxOptionDiagnostic[] = []

  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue

    if (variant === 'checkbox' && LABEL_ONLY_KEYS.has(key)) {
      diagnostics.push({
        code: 'checkbox.label-option-not-allowed',
        path: `options.${key}`,
        message: `${key} 只属于 checkboxLabel`,
      })
      continue
    }

    if (key === 'checked') {
      if (typeof value !== 'boolean' && typeof value !== 'string') {
        diagnostics.push({
          code: 'checkbox.invalid-checked',
          path: 'options.checked',
          message: 'checked 必须是布尔值或表达式字符串',
        })
      }
      continue
    }

    const meta: CheckboxOptionMeta | undefined = CHECKBOX_OPTION_META[key as keyof typeof CHECKBOX_OPTION_META]
    if (meta === undefined) continue

    if (meta.type === 'enum') {
      const values = meta.values ?? []
      if (typeof value !== 'string' || !values.includes(value)) {
        diagnostics.push({
          code: 'checkbox.invalid-enum',
          path: `options.${key}`,
          message: `${key} 只接受 ${values.join(' / ')}`,
        })
      }
    } else if (meta.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        diagnostics.push({
          code: 'checkbox.invalid-number',
          path: `options.${key}`,
          message: `${key} 必须是有限数字`,
        })
      }
    }
  }

  return diagnostics.length > 0 ? { ok: false, diagnostics } : { ok: true }
}
