// 表格表头「续页重复」区间解析：设计器与渲染端共用的单一真源。
// 持久化仍复用 TableRow.repeatOnPage；表头区仅支持末尾连续后缀，多级表头按 rowspan 依赖向上闭合。
import type { TableRow } from '../types.js'

export interface HeaderRepeatRange {
  /** 续页重复表头在表头行中的起始索引（0 基） */
  start: number
  /** 续页重复表头行数，0 表示不重复 */
  count: number
}

/** 表头区行数：从第 0 行起的连续 header 行数量 */
function countLeadingHeaderRows(rows: readonly TableRow[]): number {
  let n = 0
  for (const row of rows) {
    if (row?.type !== 'header') break
    n++
  }
  return n
}

/** [0, n) 内的主格是否都没有跨出 n（表头区闭合时 n = max 即完整） */
function isRowspanComplete(rows: readonly TableRow[], n: number): boolean {
  for (let r = 0; r < n; r++) {
    for (const cell of rows[r]?.cells ?? []) {
      if (cell?.merged) continue
      if (r + (cell?.rowspan ?? 1) > n) return false
    }
  }
  return true
}

/**
 * 把重复行数对齐到最近的 rowspan 完整边界（≤ max 向下找）。
 * 历史模板可能存在表头主格 rowspan 跨到数据行的脏数据，此时收缩到能完整闭合的行数，
 * 残余的超界 rowspan 由 html-generator 在续片渲染时裁剪兜底。
 */
function alignToRowspanBoundary(rows: readonly TableRow[], max: number): number {
  for (let n = max; n >= 1; n--) {
    if (isRowspanComplete(rows, n)) return n
  }
  return 1
}

/**
 * 解析续页重复表头区间。
 *
 * 规则：
 * 1. 表头区 = 第 0 行起的连续 header 行；无 repeatOnPage=true 时不重复。
 * 2. 末尾连续 true 且前缀无 true（干净后缀）→ 取后缀起点，并对 rowspan 依赖向上闭合；
 *    闭合到 0 时沿用 alignToRowspanBoundary 兼容脏数据收缩。
 * 3. 旧模板零散标记（如 [true, false]）→ 保持原有「整个表头区重复」语义。
 */
export function resolveHeaderRepeatRange(rows: readonly TableRow[]): HeaderRepeatRange {
  const headerCount = countLeadingHeaderRows(rows)
  if (headerCount === 0) return { start: 0, count: 0 }
  if (!rows.slice(0, headerCount).some(row => row?.repeatOnPage === true)) return { start: 0, count: 0 }

  // 末尾连续 true 后缀起点
  let suffixStart = headerCount
  while (suffixStart > 0 && rows[suffixStart - 1]?.repeatOnPage === true) suffixStart--

  // 非末尾连续后缀（旧模板零散标记）：整块表头重复兼容
  if (suffixStart >= headerCount || rows.slice(0, suffixStart).some(row => row?.repeatOnPage === true)) {
    return { start: 0, count: alignToRowspanBoundary(rows, headerCount) }
  }

  // 向上闭包：后缀行内若有占位格依赖上方主格的 rowspan，必须把主格所在行一并纳入
  let start = suffixStart
  for (;;) {
    let next = start
    for (let r = 0; r < start; r++) {
      for (const cell of rows[r]?.cells ?? []) {
        if (cell?.merged) continue
        if (r + (cell?.rowspan ?? 1) > start) next = Math.min(next, r)
      }
    }
    if (next === start) break
    start = next
  }

  if (start === 0) return { start: 0, count: alignToRowspanBoundary(rows, headerCount) }
  return { start, count: headerCount - start }
}

/**
 * 将续页重复区间设为从 startIndex 开始的后缀并写入 rows；返回归一化后的实际区间。
 * 写入时按归一化区间回写，保证持久化标记保持连续后缀（含 rowspan 依赖闭合与脏数据收缩）。
 */
export function setHeaderRepeatFrom(rows: TableRow[], startIndex: number): HeaderRepeatRange {
  const headerCount = countLeadingHeaderRows(rows)
  if (headerCount === 0) return { start: 0, count: 0 }
  const start = Math.max(0, Math.min(startIndex, headerCount - 1))
  for (let i = 0; i < headerCount; i++) rows[i]!.repeatOnPage = i >= start
  const range = resolveHeaderRepeatRange(rows)
  const end = range.start + range.count
  for (let i = 0; i < headerCount; i++) rows[i]!.repeatOnPage = range.count > 0 && i >= range.start && i < end
  return range
}
