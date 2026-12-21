// dataSource 统一解析：出纸、设计器作用域与画布预览共用同一口径。
// 规则：
// - 完整 {…}：纯路径按 getByPath（扁平含点 key 优先），其余表达式走 safeEval；
// - 裸字符串：按 getByPath 旧 key 语义（扁平 key 优先，兼容非标识符 key）；
// - 循环项上下文：合并父数据与当前项，并对纯路径做不可变深补丁。
import { getByPath } from '../utils.js'
import { safeEval } from './expression-eval.js'

export type DataSourceKind = 'empty' | 'pure-path' | 'legacy-key' | 'expression'

export interface DataSourceTarget {
  raw: string
  kind: DataSourceKind
  /** 规范化纯路径（无花括号）；legacy-key 也保留 trim 后原值 */
  path?: string
  /** 路径段；仅合法纯路径或含点裸 key 具备 */
  segments?: string[]
  /** 复杂表达式正文（已去花括号） */
  expression?: string
}

export interface DataSourceResolution {
  found: boolean
  value: unknown
  target: DataSourceTarget
  via?: 'flat' | 'path' | 'evaluated'
}

const IDENT_SEGMENT = /^[A-Za-z_$一-鿿][A-Za-z0-9_$一-鿿]*$/

/** 合法纯路径：标识符段以点连接（与词法标识符规则一致，含中文与 $）。 */
export function isPureDataSourcePath(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  return trimmed.split('.').every(seg => IDENT_SEGMENT.test(seg))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 拆解 dataSource 原始值，不触碰数据。 */
export function parseDataSource(raw: unknown): DataSourceTarget {
  if (typeof raw !== 'string') return { raw: '', kind: 'empty' }
  const trimmed = raw.trim()
  if (!trimmed) return { raw: '', kind: 'empty' }
  if (trimmed.length >= 2 && trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = trimmed.slice(1, -1).trim()
    if (!inner) return { raw: trimmed, kind: 'empty' }
    if (isPureDataSourcePath(inner)) {
      return { raw: trimmed, kind: 'pure-path', path: inner, segments: inner.split('.') }
    }
    return { raw: trimmed, kind: 'expression', expression: inner }
  }
  if (isPureDataSourcePath(trimmed)) {
    return { raw: trimmed, kind: 'legacy-key', path: trimmed, segments: trimmed.split('.') }
  }
  return { raw: trimmed, kind: 'legacy-key', path: trimmed }
}

function resolvePurePath(scope: Record<string, unknown>, path: string): { value: unknown; via: 'flat' | 'path' } {
  // getByPath 本身扁平 key 优先；这里显式记录来源，供循环上下文保留历史别名。
  if (typeof scope === 'object' && scope !== null && path in scope) {
    return { value: getByPath(scope, path), via: 'flat' }
  }
  return { value: getByPath(scope, path), via: 'path' }
}

/** 解析 dataSource 并返回取值结果；表达式异常按未命中处理。 */
export function resolveDataSource(raw: unknown, scope: Record<string, unknown>): DataSourceResolution {
  const target = parseDataSource(raw)
  if (target.kind === 'empty') return { found: false, value: undefined, target }
  if (target.kind === 'pure-path') {
    const { value, via } = resolvePurePath(scope, target.path!)
    return { found: value !== undefined, value, target, via }
  }
  if (target.kind === 'legacy-key') {
    const key = target.path!
    const via = typeof scope === 'object' && scope !== null && key in scope ? 'flat' : 'path'
    const value = getByPath(scope, key)
    return { found: value !== undefined, value, target, via }
  }
  try {
    const value = safeEval(target.expression!, scope)
    return { found: value !== undefined, value, target, via: 'evaluated' }
  } catch {
    return { found: false, value: undefined, target, via: 'evaluated' }
  }
}

/** 列表数据源的回退别名：纯路径/裸 key 返回路径串，复杂表达式无稳定路径。 */
export function dataSourceAliasPath(raw: unknown): string | undefined {
  const target = parseDataSource(raw)
  if (target.kind === 'pure-path') return target.path
  if (target.kind === 'legacy-key') return target.path
  return undefined
}

/**
 * 供表格单元格 `listField` 等消费方使用：纯路径去花括号；复杂表达式/空值原样返回 undefined。
 * 合法裸 key 返回原值。
 */
export function dataSourceFieldPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const target = parseDataSource(raw)
  if (target.kind === 'pure-path' || target.kind === 'legacy-key') return target.path
  return undefined
}

/** 展示/写回：合法纯路径包裹为 {path}；其余原样（已带花括号的表达式保持）。 */
export function normalizeDataSourceValue(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (trimmed.length >= 2 && trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed
  return isPureDataSourcePath(trimmed) ? `{${trimmed}}` : trimmed
}

/** 输入框/弹窗展示值，与 normalizeDataSourceValue 同规则。 */
export function formatDataSourceDisplay(raw: unknown): string {
  return normalizeDataSourceValue(raw)
}

function deepPatchFromParent(
  parent: Record<string, unknown>,
  segments: readonly string[],
  item: unknown,
): Record<string, unknown> {
  // 只克隆路径上的祖先对象；绝不修改 parent / item 原对象。
  const rootCopy: Record<string, unknown> = { ...parent }
  if (segments.length === 0) return rootCopy
  let source: unknown = parent
  let target: Record<string, unknown> = rootCopy
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!
    const existing: unknown = isRecord(source) ? source[seg] : undefined
    if (i === segments.length - 1) {
      target[seg] = item
      break
    }
    const nextCopy: Record<string, unknown> = isRecord(existing) ? { ...existing } : {}
    target[seg] = nextCopy
    target = nextCopy
    source = existing
  }
  return rootCopy
}

/**
 * 构造循环项上下文：父上下文 + 当前项字段 + 路径深补丁。
 * 示例：路径 departments.orders 会把 parent.departments 克隆后将其 orders 指向当前项，
 * 从而 {departments.name} 与 {departments.orders.no} 同时可取。
 */
export function buildLoopItemContext(
  parentScope: Record<string, unknown>,
  raw: unknown,
  item: unknown,
): Record<string, unknown> {
  const target = parseDataSource(raw)
  const base: Record<string, unknown> = { ...parentScope }
  const recordItem = isRecord(item)
  if (recordItem) Object.assign(base, item)
  if (!recordItem || target.kind === 'expression') base.$item = item

  const hasSegments = target.segments !== undefined && target.segments.length > 0
  if (hasSegments) {
    const patched = deepPatchFromParent(parentScope, target.segments!, item)
    base[target.segments![0]!] = patched[target.segments![0]!]
  }
  // 历史别名：裸 key 始终写回原 key；花括号纯路径若父上下文存在同名扁平 key，也同步覆盖。
  if (target.kind === 'legacy-key' && target.path) {
    base[target.path] = item
  } else if (target.kind === 'pure-path' && target.path
    && Object.prototype.hasOwnProperty.call(parentScope, target.path)) {
    base[target.path] = item
  }
  return base
}

/** 构造仅含当前项与路径别名的行上下文（用于聚合行等不继承父级的场景）。 */
export function buildLoopItemRow(parentScope: Record<string, unknown>, raw: unknown, item: unknown): Record<string, unknown> {
  return buildLoopItemContext(parentScope, raw, item)
}

export interface TableRowContextTable {
  options?: {
    dataSource?: unknown
    tableRows?: unknown
  }
}

/**
 * 表格数据行/网格行的首条记录作用域：解析表格自身 dataSource 后构造合并上下文。
 * 非数据行或数据源缺失/非数组时退回原数据根。
 */
export function resolveTableRowDataRoot(
  table: TableRowContextTable,
  rowIndex: number,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const opts = table.options ?? {}
  const rows = opts.tableRows
  const rowType = Array.isArray(rows) ? (rows[rowIndex] as { type?: string } | undefined)?.type : undefined
  if (rowType !== 'data' && rowType !== 'grid') return data
  const raw = opts.dataSource
  if (typeof raw !== 'string' || !raw.trim()) return data
  const resolved = resolveDataSource(raw, data)
  if (!Array.isArray(resolved.value) || resolved.value.length === 0) return data
  const first = resolved.value[0]
  if (!isRecord(first)) return data
  return buildLoopItemContext(data, raw, first)
}
