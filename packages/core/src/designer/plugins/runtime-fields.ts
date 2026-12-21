// 运行时字段清理：绑定阶段写入 options 的临时产物绝不进入模板序列化。

import { forEachNestedElement } from '../element-path.js'

export const RUNTIME_OPTION_FIELDS = [
  '_cellItems', '_cellChildren', '_cellDiagnostics',
  '_divRows', '_divItems', '_divDiagnostics',
] as const

/** 只复制数组与普通对象；函数、类实例等非 JSON 值按引用保留（structuredClone 遇到函数会抛 DataCloneError）。 */
function cloneTemplateValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map(item => cloneTemplateValue(item)) as T
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) out[key] = cloneTemplateValue(item)
    return out as T
  }
  return value
}

export function stripRuntimeOptionFields<T>(template: T): T {
  const out = cloneTemplateValue(template) as any
  forEachNestedElement(out, (el) => {
    for (const key of RUNTIME_OPTION_FIELDS) delete (el.options as any)[key]
  })
  return out
}
