// 区块（cell）统一容器设计（2026-12-16-cell-unified-container-design.md）的 TDD 可行性尖刺。
//
// 目的：在动手推翻现有容器布局前，用可执行断言验证设计 §5 的核心口径自洽，
// 且能直接复用现有 helper；本文件已改为直接 import cell.ts 的正式生产函数。
//
// 命令：cd packages/core && npx vitest run src/render/cell-feasibility.test.ts

import { describe, it, expect } from 'vitest'
import {
  estimateTextWidthMm,
  settleAutoWidthMm,
} from './text-width.js'
import {
  resolveTextAutoWidthMm,
  resolveTextAutoWidthFixedMm,
} from './auto-width.js'
import {
  resolveFlowColumns,
  flowColumnWidthMm,
  flowSpanWidthMm,
  spanForText,
  layoutFlowList,
} from './flow-list.js'
import { pointsToMm } from '../unit-system.js'
import {
  computeCellCapacity,
  layoutCellChildren,
  MAX_CELL_DEPTH,
} from '../designer/plugins/cell.js'

// ── §5.1 单元自然宽（临时投影） ──────────────────────────────────────────

interface CellOpts {
  fontSize?: number
  maxWidth?: number
  contentPaddingLeft?: number
  contentPaddingRight?: number
}
interface CellChildSpike { text?: string; left: number; width?: number }

function cellStaticWidthSpike(o: CellOpts, children: CellChildSpike[]): number {
  const fixed = (o.contentPaddingLeft ?? 0) + (o.contentPaddingRight ?? 0)
  let content = 0
  for (const c of children) {
    const w = c.text ? estimateTextWidthMm(c.text, o.fontSize ?? 12) : (c.width ?? 0)
    content = Math.max(content, c.left + w)
  }
  return settleAutoWidthMm(fixed, content, o.maxWidth)
}

// ── §5.3 循环（直接复用现有容量/布局 helper） ────────────────────────────

function capacity(direction: 'row' | 'column', wrap: boolean, len = 60, itemW = 20, itemH = 10, gapX = 1, gapY = 0) {
  return computeCellCapacity({
    innerWidth: len, innerHeight: 30,
    itemWidth: itemW, itemHeight: itemH,
    gapX, gapY, wrap, direction,
  })
}

// ── §5.4 嵌套深度守卫（临时投影） ────────────────────────────────────────

function acceptsNest(depth: number): boolean { return depth + 1 <= MAX_CELL_DEPTH }

// ── 验证：动态宽度与文本元素同源 ─────────────────────────────────────────

describe('可行性 §5.1：单元动态宽度与文本元素同一结算口径', () => {
  const o = { fontSize: 10, contentPaddingLeft: 1, contentPaddingRight: 1 }

  it('单个文本子元素：单元静态宽 === resolveTextAutoWidthMm', () => {
    const cell = cellStaticWidthSpike(o, [{ text: '育肥猪', left: 0 }])
    const text = resolveTextAutoWidthMm(o, '育肥猪')
    expect(cell).toBeCloseTo(text!, 10)
  })

  it('固定构件与 text 同源：左右内边距 2mm', () => {
    expect(resolveTextAutoWidthFixedMm(o)).toBeCloseTo(2, 10)
  })

  it('maxWidth 封顶且不被向上取整突破', () => {
    expect(cellStaticWidthSpike({ ...o, maxWidth: 9 }, [{ text: '育肥猪', left: 0 }])).toBe(9)
    expect(cellStaticWidthSpike({ ...o, maxWidth: 9.001 }, [{ text: '育肥猪', left: 0 }])).toBe(9.001)
  })

  it('maxWidth < 固定构件时固定构件优先', () => {
    expect(cellStaticWidthSpike({ ...o, maxWidth: 1 }, [{ text: '育肥猪', left: 0 }])).toBeCloseTo(2, 10)
  })

  it('多子元素：取最大右边界（left + 宽），不与求和混淆', () => {
    const w = cellStaticWidthSpike(o, [
      { text: '种', left: 0 },
      { width: 30, left: 5 },
    ])
    expect(w).toBeCloseTo(2 + 35, 10) // fixed 2 + max(估算('种')≈3.53, 35)
  })

  it('pointsToMm 与 flow-list 估算同源', () => {
    expect(pointsToMm(10)).toBeCloseTo(3.5278, 4)
    expect(estimateTextWidthMm('种', 10)).toBeCloseTo(3.5278, 4)
  })
})

// ── 验证：循环横/纵与容量 ────────────────────────────────────────────────

describe('可行性 §5.3：循环方向、wrap 与容量', () => {
  it('row + 不换行：一行，列数按宽度结算', () => {
    const c = capacity('row', false)
    expect(c.rows).toBe(1)
    expect(c.columns).toBe(2) // floor((60+1)/(20+1)) = 2
  })

  it('row + 换行：可容纳行数 > 1', () => {
    const c = capacity('row', true, 60, 20, 10, 1, 0)
    expect(c.rows).toBe(3)
    expect(c.capacity).toBe(c.columns * c.rows)
  })

  it('column：一项一行，容量按行数计', () => {
    const c = capacity('column', true, 60, 20, 10, 1, 0)
    expect(c.columns).toBe(1)
    expect(c.rows).toBe(3)
    expect(c.capacity).toBe(3)
  })

  it('layoutCellChildren 横/纵坐标无重叠', () => {
    const pos = layoutCellChildren(
      Array.from({ length: 4 }, () => ({ width: 20, height: 10 })),
      { innerWidth: 60, columns: 2, gapX: 1, gapY: 2, autoSpan: false, maxSpan: 1, fontSizePt: 10, itemHeight: 10, direction: 'row' },
    )
    expect(pos[0]).toMatchObject({ left: 0, top: 0, span: 1 })
    expect(pos[1]).toMatchObject({ left: 30.5, top: 0, span: 1 })
    expect(pos[2]).toMatchObject({ left: 0, top: 12, span: 1 })
  })

  it('无数据仍可渲染固定数量空项（O1 口径）', () => {
    const pos = layoutCellChildren(
      Array.from({ length: 2 }, () => ({ width: 20, height: 10 })),
      { innerWidth: 60, columns: 2, gapX: 1, gapY: 0, autoSpan: false, maxSpan: 1, fontSizePt: 10, itemHeight: 10, direction: 'row' },
    )
    expect(pos).toHaveLength(2)
  })
})

// ── 验证：流式排布操作复用 flowList ──────────────────────────────────────

describe('可行性 §5.5：流式排布操作复用 flow-list', () => {
  it('列数解析、单列宽、跨列宽口径可复用', () => {
    const cols = resolveFlowColumns(4)
    const unit = flowColumnWidthMm(60, cols, 1)
    expect(flowSpanWidthMm(unit, 1, 2)).toBeCloseTo(unit * 2 + 1, 10)
  })

  it('跨列判定复用 spanForText', () => {
    const unit = flowColumnWidthMm(60, 4, 1)
    const span = spanForText('育肥猪', { fontSizePt: 10, gapX: 1, maxSpan: 2, columns: 4, autoSpan: true, colUnitMm: unit })
    expect(span).toBeGreaterThanOrEqual(1)
    expect(span).toBeLessThanOrEqual(2)
  })

  it('占位换行：当前行剩余不足时整项下移', () => {
    const rows = layoutFlowList(['a', 'b', 'c'], { width: 60, columns: 2, gapX: 1, fontSizePt: 10, autoSpan: false, maxSpan: 1 })
    expect(rows).toHaveLength(2)
    expect(rows[0]!.cells).toHaveLength(2)
    expect(rows[1]!.cells).toHaveLength(1)
  })
})

// ── 验证：嵌套深度守卫 ────────────────────────────────────────────────────

describe('可行性 §5.4：嵌套深度上限', () => {
  it('深度上限 2：超过上限拒绝', () => {
    expect(MAX_CELL_DEPTH).toBe(2)
    expect(acceptsNest(0)).toBe(true)
    expect(acceptsNest(1)).toBe(true)
    expect(acceptsNest(2)).toBe(false)
  })
})
