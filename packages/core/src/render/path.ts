// 编译后的数据路径：支持点分 key 与 [n] 数值下标，供全路径取值、循环上下文深补丁与弹窗索引共用。
// 纯逻辑、无 DOM；表达式求值仍走安全引擎，本模块只处理「纯路径」快速通道。
const IDENT_START = /[A-Za-z_$一-鿿]/
const IDENT_CHAR = /[A-Za-z0-9_$一-鿿]/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_CACHE = 2000

export type PathSegment =
  | { kind: 'key'; key: string }
  | { kind: 'index'; index: number }

export interface CompiledPath {
  /** 原始去空格文本 */
  raw: string
  /** 规范化路径（[n] 形式） */
  canonical: string
  segments: PathSegment[]
  hasIndex: boolean
  /** 是否为可安全按段求值的纯路径 */
  pure: boolean
}

export interface PathReadResult {
  found: boolean
  value: unknown
}

const cache = new Map<string, CompiledPath>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePath(raw: string): CompiledPath {
  const invalid: CompiledPath = { raw, canonical: raw, segments: [], hasIndex: false, pure: false }
  if (!raw) return invalid
  let i = 0
  const segments: PathSegment[] = []
  let canonical = ''
  while (i < raw.length) {
    const ch = raw[i]!
    if (segments.length === 0) {
      if (!IDENT_START.test(ch)) return invalid
      let j = i + 1
      while (j < raw.length && IDENT_CHAR.test(raw[j]!)) j++
      const key = raw.slice(i, j)
      if (FORBIDDEN_KEYS.has(key)) return invalid
      segments.push({ kind: 'key', key })
      canonical = key
      i = j
      continue
    }
    if (ch === '.') {
      const next = raw[i + 1]
      if (next === undefined) return invalid
      if (/[0-9]/.test(next)) {
        let j = i + 1
        while (j < raw.length && /[0-9]/.test(raw[j]!)) j++
        const index = Number(raw.slice(i + 1, j))
        if (!Number.isSafeInteger(index)) return invalid
        segments.push({ kind: 'index', index })
        canonical += `[${index}]`
        i = j
        continue
      }
      if (!IDENT_START.test(next)) return invalid
      let j = i + 1
      while (j < raw.length && IDENT_CHAR.test(raw[j]!)) j++
      const key = raw.slice(i + 1, j)
      if (FORBIDDEN_KEYS.has(key)) return invalid
      segments.push({ kind: 'key', key })
      canonical += `.${key}`
      i = j
      continue
    }
    if (ch === '[') {
      let j = i + 1
      while (j < raw.length && /[0-9]/.test(raw[j]!)) j++
      if (j === i + 1 || raw[j] !== ']') return invalid
      const index = Number(raw.slice(i + 1, j))
      if (!Number.isSafeInteger(index)) return invalid
      segments.push({ kind: 'index', index })
      canonical += `[${index}]`
      i = j + 1
      continue
    }
    return invalid
  }
  return { raw, canonical, segments, hasIndex: segments.some(s => s.kind === 'index'), pure: true }
}

/** 编译并缓存路径；缓存有界，避免长会话无界增长。 */
export function compilePath(raw: string): CompiledPath {
  const trimmed = raw.trim()
  const cached = cache.get(trimmed)
  if (cached) return cached
  const compiled = parsePath(trimmed)
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(trimmed, compiled)
  return compiled
}

export function isPurePath(raw: string): boolean {
  return compilePath(raw).pure
}

function ownValue(obj: unknown, key: string): unknown {
  if (Array.isArray(obj)) {
    if (!/^[0-9]+$/.test(key)) return undefined
    const i = Number(key)
    return i < obj.length ? obj[i] : undefined
  }
  if (!isRecord(obj) || FORBIDDEN_KEYS.has(key)) return undefined
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined
}

function readSegments(root: unknown, segments: readonly PathSegment[]): PathReadResult {
  let cur: unknown = root
  for (const seg of segments) {
    cur = seg.kind === 'index' ? ownValue(cur, String(seg.index)) : ownValue(cur, seg.key)
    if (cur === undefined) return { found: false, value: undefined }
  }
  return { found: true, value: cur }
}

/** 按编译段读取；扁平含点 key 优先（历史兼容），仅安全访问自有属性。 */
export function readCompiledPath(root: unknown, path: CompiledPath): PathReadResult {
  if (!path.pure || path.segments.length === 0) return { found: false, value: undefined }
  if (!path.hasIndex && path.canonical.includes('.') && isRecord(root)
    && Object.prototype.hasOwnProperty.call(root, path.canonical)) {
    return { found: true, value: root[path.canonical] }
  }
  return readSegments(root, path.segments)
}

/**
 * 双上下文读取：先在当前循环作用域 scope 按段试取，取不到或段类型不匹配时回退 root。
 * 使 {groups[1].usage} 等精确全路径不受当前组 scope 替换 groups 的影响。
 */
export function readPathWithFallback(
  scope: Record<string, unknown>,
  root: Record<string, unknown>,
  path: CompiledPath,
): PathReadResult {
  const inScope = readCompiledPath(scope, path)
  if (inScope.found) return inScope
  return readCompiledPath(root, path)
}

function patchAt(current: unknown, segments: readonly PathSegment[], pos: number, item: unknown): unknown {
  if (pos === segments.length) return item
  const seg = segments[pos]!
  const key = seg.kind === 'index' ? String(seg.index) : seg.key
  const child = ownValue(current, key)
  const container: Record<string, unknown> | unknown[] = Array.isArray(current)
    ? current.slice()
    : isRecord(current) ? { ...current } : (seg.kind === 'index' ? [] : {})
  ;(container as Record<string | number, unknown>)[seg.kind === 'index' ? seg.index : seg.key] =
    patchAt(child, segments, pos + 1, item)
  return container
}

/** 沿路径做不可变结构共享补丁：只克隆经过的祖先对象/数组，兄弟子树保持原引用。 */
export function patchCompiledPath(
  scope: Record<string, unknown>,
  segments: readonly PathSegment[],
  item: unknown,
): Record<string, unknown> {
  if (segments.length === 0) return { ...scope }
  const key = segments[0]!
  const rootKey = key.kind === 'index' ? String(key.index) : key.key
  const patched = patchAt(scope, segments, 0, item)
  const result: Record<string, unknown> = { ...scope }
  result[rootKey] = (patched as Record<string, unknown>)[rootKey]
  return result
}
