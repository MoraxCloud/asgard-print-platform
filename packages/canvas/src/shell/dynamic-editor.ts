import { DYNAMIC_OPTION_KEYS, t, type DynamicOptionKey } from '@worm-print-platform/core/designer'

export type DynamicRules = Partial<Record<DynamicOptionKey, string>>

export function parseDynamicRules(source: string): DynamicRules {
  if (!source.trim()) return {}
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    throw new Error(t('dynamicEditor.invalidJson'))
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(t('dynamicEditor.invalidObject'))
  }
  const allowed = new Set<string>(DYNAMIC_OPTION_KEYS)
  for (const [key, expression] of Object.entries(value)) {
    if (!allowed.has(key)) throw new Error(t('dynamicEditor.unsupportedKey', { key }))
    if (typeof expression !== 'string') throw new Error(t('dynamicEditor.expressionNotString', { key }))
  }
  return value as DynamicRules
}

export function stringifyDynamicRules(rules: DynamicRules | undefined): string {
  return JSON.stringify(rules ?? {}, null, 2)
}
