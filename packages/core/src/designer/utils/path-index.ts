import type { PrintBusinessField } from '../types.js'
import { groupFields } from './field-groups.js'
import type { FieldGroup } from './field-groups.js'

export interface PathIndexOptions {
  /** 每层数组用于推导结构的采样元素数（只做结构发现，不生成下标路径） */
  maxIndices?: number
  /** 弹窗候选条目总上限，防止多层嵌套数据生成过多条目 */
  maxEntries?: number
}

export interface PathIndex {
  /** 展平后的相对全路径候选字段（不含 [n] 数值下标） */
  fields: PrintBusinessField[]
  /** 按路径前缀分组后的结果，直接供表达式弹窗使用 */
  groups: FieldGroup[]
  /** 宿主声明的相对全路径字段（循环模板优先插入） */
  relativeFields: PrintBusinessField[]
  /** 是否因上限截断或数组采样不完整 */
  truncated: boolean
}

const DEFAULT_MAX_INDICES = 8
const DEFAULT_MAX_ENTRIES = 400

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fieldTypeOf(value: unknown): PrintBusinessField['fieldType'] {
  if (Array.isArray(value)) return 'list'
  if (isRecord(value)) return 'object'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  return 'string'
}

/** 去掉 [n] 数值下标得到相对全路径（兼容旧宿主声明的带下标字段） */
function normalizeRelativeKey(key: string): string {
  return key.replace(/\[[0-9]+\]/g, '')
}

/**
 * 对一份示例数据快照一次性遍历，生成表达式弹窗的相对全路径候选。
 * 数组只推导不带下标的相对全路径（如 groups.lines.name），不展开 [n] 数值 Key；
 * 固定引用特定分组/行时仍可在输入框手写 [n] 语法。
 */
export function buildPathIndex(
  data: unknown,
  declaredFields: readonly PrintBusinessField[] = [],
  options: PathIndexOptions = {},
): PathIndex {
  const maxSamples = options.maxIndices ?? DEFAULT_MAX_INDICES
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES
  const labelByPath = new Map<string, string>()
  const typeByPath = new Map<string, PrintBusinessField['fieldType']>()
  const orderByPath = new Map<string, number>()
  for (const f of declaredFields) {
    const key = normalizeRelativeKey(f.fieldKey)
    labelByPath.set(key, f.fieldLabel)
    typeByPath.set(key, f.fieldType)
    orderByPath.set(key, f.sortOrder ?? 0)
  }

  const fields: PrintBusinessField[] = []
  const seen = new Set<string>()
  let truncated = false
  let order = declaredFields.length

  const push = (path: string, label: string, fieldType: PrintBusinessField['fieldType'], sortOrder: number) => {
    if (seen.has(path)) return
    if (fields.length >= maxEntries) { truncated = true; return }
    seen.add(path)
    fields.push({
      id: `pi-${fields.length}`,
      fieldKey: path,
      fieldLabel: labelByPath.get(path) ?? label,
      fieldType: typeByPath.get(path) ?? fieldType,
      sortOrder,
    })
  }

  // 宿主声明的相对全路径排在前面，保证循环模板默认可见且优先命中
  for (const f of declaredFields) {
    const key = normalizeRelativeKey(f.fieldKey)
    push(key, f.fieldLabel || key, f.fieldType, f.sortOrder ?? 0)
  }

  const visitRecord = (record: Record<string, unknown>, path: string) => {
    for (const [k, v] of Object.entries(record)) {
      if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      const childPath = !path ? k
        : /^[A-Za-z0-9_$一-鿿]+$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`
      const label = labelByPath.get(childPath) ?? k
      push(childPath, label, fieldTypeOf(v), orderByPath.get(childPath) ?? order++)
      if (fields.length >= maxEntries) { truncated = true; return }
      visit(v, childPath)
    }
  }

  const visit = (value: unknown, path: string) => {
    if (fields.length >= maxEntries) { truncated = true; return }
    if (Array.isArray(value)) {
      // 数组只按相对全路径推导结构：采样前若干元素合并字段，不生成 [n] 下标路径
      if (!path) return
      const sampled = Math.min(value.length, maxSamples)
      if (value.length > sampled) truncated = true
      for (let i = 0; i < sampled; i++) {
        const item = value[i]
        if (isRecord(item)) visitRecord(item, path)
        if (fields.length >= maxEntries) { truncated = true; return }
      }
      return
    }
    if (!isRecord(value)) return
    visitRecord(value, path)
  }

  if (isRecord(data) || Array.isArray(data)) visit(data, '')
  const relativeFields = fields.filter(f => !/\[[0-9]+\]/.test(f.fieldKey))
  const groups = groupFields(fields)
  return { fields, groups, relativeFields, truncated }
}
