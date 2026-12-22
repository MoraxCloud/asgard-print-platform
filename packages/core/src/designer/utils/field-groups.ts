import type { PrintBusinessField } from '../types.js'

export interface FieldGroup {
  /** 分组键（路径前缀，如 supplier / departments.orders）；空串表示无分组的顶层字段 */
  key: string
  /** 分组显示名：取 exact 容器字段的 fieldLabel，缺省回退为完整前缀 key */
  label: string
  /** 是否明细列表分组（exact 容器字段 fieldType === 'list'） */
  isList: boolean
  /** 分组下的直接叶子字段（中间前缀组可以为空） */
  fields: PrintBusinessField[]
}

function isContainerRecord(field: PrintBusinessField, prefixes: ReadonlySet<string>): boolean {
  return prefixes.has(field.fieldKey)
}

/**
 * 将宿主扁平字段按路径前缀分组（扁平多级，不做树形折叠）：
 * - 每个带点叶子的所有实际路径前缀都生成分组；
 * - 叶子归入其直接父路径分组，中间前缀分组允许为空；
 * - 字段 key 本身作为其它字段前缀时视为容器记录，提供分组名与 isList；
 * - 无点且无子字段的记录作为独立顶层字段。
 */
export function groupFields(fields: PrintBusinessField[]): FieldGroup[] {
  const sorted = [...fields].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  const prefixes = new Set<string>()
  for (const f of sorted) {
    const segs = f.fieldKey.split('.')
    for (let i = 1; i < segs.length; i++) prefixes.add(segs.slice(0, i).join('.'))
  }

  const groupMap = new Map<string, FieldGroup>()
  const groupOrder: string[] = []
  const ensureGroup = (key: string): FieldGroup => {
    let g = groupMap.get(key)
    if (!g) {
      g = { key, label: key, isList: false, fields: [] }
      groupMap.set(key, g)
      groupOrder.push(key)
    }
    return g
  }

  for (const f of sorted) {
    if (isContainerRecord(f, prefixes)) continue
    const dot = f.fieldKey.lastIndexOf('.')
    if (dot <= 0) continue
    const segs = f.fieldKey.split('.')
    for (let i = 1; i < segs.length; i++) ensureGroup(segs.slice(0, i).join('.'))
    ensureGroup(stripLastSegment(f.fieldKey)).fields.push(f)
  }

  const standalone: PrintBusinessField[] = []
  for (const f of sorted) {
    if (!isContainerRecord(f, prefixes)) {
      if (!f.fieldKey.includes('.')) standalone.push(f)
      continue
    }
    const g = groupMap.get(f.fieldKey)
    if (g) {
      g.label = f.fieldLabel
      g.isList = f.fieldType === 'list'
    }
  }

  const groups: FieldGroup[] = []
  if (standalone.length) groups.push({ key: '', label: '', isList: false, fields: standalone })
  for (const key of groupOrder) groups.push(groupMap.get(key)!)
  return groups
}

function stripLastSegment(fieldKey: string): string {
  const dot = fieldKey.lastIndexOf('.')
  return dot > 0 ? fieldKey.slice(0, dot) : ''
}

/** 按关键字过滤分组（匹配叶子字段名/字段 key），保留命中叶子的所有祖先标题分组 */
export function filterGroups(groups: FieldGroup[], keyword: string): FieldGroup[] {
  const kw = keyword.trim().toLowerCase()
  if (!kw) return groups
  const filtered = groups.map(g => ({
    ...g,
    fields: g.fields.filter(
      f => f.fieldLabel.toLowerCase().includes(kw) || f.fieldKey.toLowerCase().includes(kw),
    ),
  }))
  const keep = new Set<string>()
  for (const g of filtered) {
    if (g.fields.length === 0) continue
    for (const candidate of groups) {
      if (!candidate.key) continue
      if (g.key === candidate.key || g.key.startsWith(`${candidate.key}.`)) keep.add(candidate.key)
    }
  }
  return filtered.filter(g => g.fields.length > 0 || (g.key !== '' && keep.has(g.key)))
}
