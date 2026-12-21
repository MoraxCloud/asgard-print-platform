// web/src/components/print/__tests__/table-matrix.spec.ts
import { describe, it, expect } from 'vitest'
import type { TableRow, TableRowType } from '../../types.js'
import {
  createDefaultTable, createCell,
  normalizeSelection, canMergeReason, mergeCells, splitCells,
  insertRow, deleteRow, insertCol, deleteCol, setRowType, setRowTypeRange, applyBorderPreset, setCellBorderEdge, resolveCellBorderDisplay,
  syncTableElementSize, resolveCellBorderCss, GHOST_BORDER_CSS,
  clampResizedColumnWidth, MIN_COL_WIDTH_MM, MIN_ROW_HEIGHT_MM, scaleTableMatrix, setHeaderRepeat, setFooterRepeat,
  collectWritableCells, resolveCellGroupMode, resolveSharedCellType,
} from '../table-matrix.js'
import { bindData } from '../../../render/data-binder.js'
import { paginate } from '../../../render/pagination-engine.js'

/** 构造 rows×cols 全 header 矩阵 */
function makeRows(r: number, c: number): TableRow[] {
  return Array.from({ length: r }, (_, ri) => ({
    id: `row-${ri}`,
    type: 'header' as const,
    height: 8,
    cells: Array.from({ length: c }, () => createCell()),
  }))
}

/** 构造指定类型的行 */
function makeTypedRows(types: TableRowType[], c: number): TableRow[] {
  return types.map((type, ri) => ({
    id: `row-${ri}`,
    type,
    height: 8,
    cells: Array.from({ length: c }, () => createCell()),
  }))
}

describe('createDefaultTable', () => {
  it('默认 3 列 4 行：标题/数据/小计/汇总，标题行 repeatOnPage', () => {
    const { rows, colWidths } = createDefaultTable()
    expect(colWidths).toHaveLength(3)
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'subtotal', 'summary'])
    expect(rows[0]!.repeatOnPage).toBe(true)
    expect(rows[0]!.cells.every(c => c.borders?.top)).toBe(true)
  })
})

describe('合并/拆分', () => {
  it('合并 2x2：主格 span，其余 merged', () => {
    const rows = makeRows(3, 3)
    expect(canMergeReason(rows, { r1: 0, c1: 0, r2: 1, c2: 1 })).toBeNull()
    mergeCells(rows, { r1: 0, c1: 0, r2: 1, c2: 1 })
    expect(rows[0]!.cells[0]!.rowspan).toBe(2)
    expect(rows[0]!.cells[0]!.colspan).toBe(2)
    expect(rows[0]!.cells[1]!.merged).toBe(true)
    expect(rows[1]!.cells[0]!.merged).toBe(true)
    expect(rows[1]!.cells[1]!.merged).toBe(true)
  })

  it('合并时非空内容用空格拼接', () => {
    const rows = makeRows(1, 2)
    rows[0]!.cells[0]!.formatter = 'A'
    rows[0]!.cells[1]!.formatter = 'B'
    mergeCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })
    expect(rows[0]!.cells[0]!.formatter).toBe('A B')
  })

  it('拒绝跨行类型合并', () => {
    const rows = makeTypedRows(['summary', 'header'], 2)
    // 两行类型不同（summary vs header），合并应该被拒绝
    expect(canMergeReason(rows, { r1: 0, c1: 0, r2: 1, c2: 0 })).toContain('类型')
  })

  it('拒绝数据行内跨行合并（动态展开会错位，纵向归并走「按值合并」）', () => {
    const rows = makeTypedRows(['data', 'data'], 2)
    expect(canMergeReason(rows, { r1: 0, c1: 0, r2: 1, c2: 0 })).toContain('按值合并')
  })

  it('数据行单行内横向合并不受限，header 跨行合并不受限', () => {
    const dataRows = makeTypedRows(['data'], 2)
    expect(canMergeReason(dataRows, { r1: 0, c1: 0, r2: 0, c2: 1 })).toBeNull()
    const headerRows = makeTypedRows(['header', 'header'], 2)
    expect(canMergeReason(headerRows, { r1: 0, c1: 0, r2: 1, c2: 0 })).toBeNull()
  })

  it('拒绝与已有合并区部分重叠（normalizeSelection 扩展后等值判断）', () => {
    const rows = makeRows(3, 3)
    mergeCells(rows, { r1: 0, c1: 0, r2: 1, c2: 1 })
    // 选区 (1,1)-(2,2) 与合并区部分重叠，normalize 后应扩展为 (0,0)-(2,2)
    const rect = normalizeSelection(rows, { r: 1, c: 1 }, { r: 2, c: 2 })
    expect(rect).toEqual({ r1: 0, c1: 0, r2: 2, c2: 2 })
  })

  it('拆分恢复所有占位格', () => {
    const rows = makeRows(2, 2)
    mergeCells(rows, { r1: 0, c1: 0, r2: 1, c2: 1 })
    splitCells(rows, { r1: 0, c1: 0, r2: 1, c2: 1 })
    expect(rows.flatMap(r => r.cells).every(c => !c.merged && (c.rowspan ?? 1) === 1)).toBe(true)
  })
})

describe('插入/删除行', () => {
  it('在纵向合并中间插入行：主格 rowspan+1，新行格 merged', () => {
    const rows = makeRows(2, 2)
    mergeCells(rows, { r1: 0, c1: 0, r2: 1, c2: 0 })
    insertRow(rows, 1, 'above') // 在第 1 行上方插入 → 落在合并区内部
    expect(rows).toHaveLength(3)
    expect(rows[0]!.cells[0]!.rowspan).toBe(3)
    expect(rows[1]!.cells[0]!.merged).toBe(true)
    expect(rows[1]!.cells[1]!.merged).toBeFalsy()
  })

  it('删除含主格的行：主格移交下一行', () => {
    const rows = makeRows(3, 2)
    rows[0]!.cells[0]!.formatter = 'X'
    mergeCells(rows, { r1: 0, c1: 0, r2: 1, c2: 0 })
    expect(deleteRow(rows, 0)).toBeNull()
    expect(rows).toHaveLength(2)
    expect(rows[0]!.cells[0]!.formatter).toBe('X')
    expect(rows[0]!.cells[0]!.merged).toBeFalsy()
    expect(rows[0]!.cells[0]!.rowspan ?? 1).toBe(1)
  })

  it('拒绝删除最后一行', () => {
    const rows = makeRows(1, 2)
    expect(deleteRow(rows, 0)).toContain('最后')
  })
})

describe('插入/删除列', () => {
  it('插入列同步 colWidths，横向合并中间插入 → 主格 colspan+1', () => {
    const rows = makeRows(2, 2)
    const colWidths = [30, 30]
    mergeCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })
    insertCol(rows, colWidths, 1, 'left')
    expect(colWidths).toEqual([30, 30, 30])
    expect(rows[0]!.cells[0]!.colspan).toBe(3)
    expect(rows[1]!.cells).toHaveLength(3)
  })

  it('删除含主格的列：主格移交右侧列', () => {
    const rows = makeRows(1, 3)
    const colWidths = [30, 30, 30]
    rows[0]!.cells[0]!.formatter = 'X'
    mergeCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })
    expect(deleteCol(rows, colWidths, 0)).toBeNull()
    expect(colWidths).toEqual([30, 30])
    expect(rows[0]!.cells[0]!.formatter).toBe('X')
  })
})

describe('行类型约束 setRowType', () => {
  it('data 行最多一行', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    // 尝试设置第 2 行为 data 应该失败
    expect(setRowType(rows, 2, 'data')).toContain('数据行')
  })
  it('header 必须从顶部连续', () => {
    const rows = makeTypedRows(['summary', 'summary', 'summary'], 2)
    // 尝试设置第 2 行为 header 应该失败（因为第 0 行不是 header）
    expect(setRowType(rows, 2, 'header')).toContain('连续')
  })
  it('summary 必须在 data 行之后', () => {
    const rows = makeTypedRows(['header', 'header', 'header'], 2)
    // 尝试设置第 2 行为 summary 应该失败（因为没有 data 行）
    expect(setRowType(rows, 2, 'summary')).toContain('数据行')
  })
  it('subtotal 必须在 data 行之后', () => {
    const rows = makeTypedRows(['header', 'header', 'header'], 2)
    expect(setRowType(rows, 2, 'subtotal')).toContain('数据行')
  })
  it('subtotal 位于 data 之后可正常设置', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    expect(setRowType(rows, 2, 'subtotal')).toBeNull()
    expect(rows[2]!.type).toBe('subtotal')
  })
  it('subtotal 上方已有汇总行时拒绝（小计必须在汇总前）', () => {
    const rows = makeTypedRows(['header', 'data', 'summary', 'header'], 2)
    // 把第 3 行（标题）改为小计，其上方（第 2 行）有汇总 → 拒绝
    expect(setRowType(rows, 3, 'subtotal')).toContain('小计行必须位于汇总行之前')
  })
  it('汇总行上方插入行并改为小计：合法（小计前移至汇总上方）', () => {
    // 模拟用户在汇总行上方插入一行（插入行默认继承汇总类型），再把该行改为小计
    const rows = makeTypedRows(['header', 'data', 'summary', 'summary'], 2)
    // 把第 2 行（上方汇总）改为小计 → 目标状态 小计在前、汇总在后，合法
    expect(setRowType(rows, 2, 'subtotal')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'subtotal', 'summary'])
  })
  it('summary 之后已有小计行时拒绝（汇总必须在最后）', () => {
    const rows = makeTypedRows(['header', 'data', 'subtotal', 'subtotal'], 2)
    // 把第 2 行（小计）改为汇总，其后方仍有小计 → 拒绝
    expect(setRowType(rows, 2, 'summary')).toContain('汇总行必须位于小计行之后')
  })
  it('小计与汇总并存：小计在前、汇总在后合法', () => {
    const rows = makeTypedRows(['header', 'data', 'subtotal', 'subtotal'], 2)
    // 最后一个小计改为汇总：小计在前、汇总在后
    expect(setRowType(rows, 3, 'summary')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'subtotal', 'summary'])
  })

  it('footer 必须在 data 之后', () => {
    const rows = makeTypedRows(['header', 'header', 'header'], 2)
    expect(setRowType(rows, 2, 'footer')).toContain('数据行')
  })

  it('footer 位于 data 之后可正常设置', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    expect(setRowType(rows, 2, 'footer')).toBeNull()
    expect(rows[2]!.type).toBe('footer')
  })

  it('footer 行必须连续（中间夹其他类型时拒绝）', () => {
    const rows = makeTypedRows(['header', 'data', 'footer', 'subtotal', 'footer'], 2)
    expect(setRowType(rows, 4, 'footer')).toContain('连续')
  })

  it('subtotal 必须在 footer 之前', () => {
    const rows = makeTypedRows(['header', 'data', 'footer', 'footer'], 2)
    expect(setRowType(rows, 3, 'subtotal')).toContain('表脚之前')
  })

  it('summary 必须在 footer 之前', () => {
    const rows = makeTypedRows(['header', 'data', 'footer', 'footer'], 2)
    expect(setRowType(rows, 3, 'summary')).toContain('表脚之前')
  })

  it('footer 可以位于 summary 之后（表脚是最后一段）', () => {
    const rows = makeTypedRows(['header', 'data', 'summary', 'summary'], 2)
    expect(setRowType(rows, 3, 'footer')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'summary', 'footer'])
  })

  it('footer 之后不能再有其他行', () => {
    const rows = makeTypedRows(['header', 'data', 'summary', 'header'], 2)
    expect(setRowType(rows, 2, 'footer')).toContain('最后一段')
  })

  it('setFooterRepeat 作用于整块 footer 行', () => {
    const rows = makeTypedRows(['header', 'data', 'footer', 'footer'], 2)
    setFooterRepeat(rows, true)
    expect(rows.filter(r => r.type === 'footer').every(r => r.repeatOnPage === true)).toBe(true)
    setFooterRepeat(rows, false)
    expect(rows.filter(r => r.type === 'footer').every(r => r.repeatOnPage === false)).toBe(true)
  })
})

describe('批量行类型 setRowTypeRange', () => {
  it('单行区间委托 setRowType', () => {
    const rows = makeTypedRows(['header', 'data', 'summary'], 2)
    expect(setRowTypeRange(rows, 1, 1, 'subtotal')).toBeNull()
    expect(rows[1]!.type).toBe('subtotal')
  })

  it('多行设为 header：正序应用并继承相邻表头的重复设置', () => {
    const rows = makeTypedRows(['header', 'data', 'summary'], 2)
    rows[0]!.repeatOnPage = true
    expect(setRowTypeRange(rows, 1, 2, 'header')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'header', 'header'])
    expect(rows[1]!.repeatOnPage).toBe(true)
    expect(rows[2]!.repeatOnPage).toBe(true)
  })

  it('多行设为 footer：正序会因后续非表脚行被拒，倒序可整块靠尾', () => {
    const rows = makeTypedRows(['header', 'data', 'summary', 'summary'], 2)
    expect(setRowTypeRange(rows, 2, 3, 'footer')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'footer', 'footer'])
  })

  it('多行设为 summary：倒序先消掉下方小计才能通过', () => {
    const rows = makeTypedRows(['header', 'data', 'subtotal', 'subtotal'], 2)
    expect(setRowTypeRange(rows, 2, 3, 'summary')).toBeNull()
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'summary', 'summary'])
  })

  it('多行设数据行：整表唯一，直接拒绝且不改数据', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    expect(setRowTypeRange(rows, 1, 2, 'data')).toContain('数据行')
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'header'])
  })

  it('整批不合法时原子回滚，不留半截结果', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    // 倒序会先把数据行改成小计，随后第 0 行因缺少数据行被拒
    expect(setRowTypeRange(rows, 0, 1, 'subtotal')).toContain('数据行')
    expect(rows.map(r => r.type)).toEqual(['header', 'data', 'header'])
  })

  it('倒序区间入参按闭区间处理', () => {
    const rows = makeTypedRows(['header', 'data', 'summary'], 2)
    expect(setRowTypeRange(rows, 2, 1, 'subtotal')).toBeNull()
    expect(rows[1]!.type).toBe('subtotal')
    expect(rows[2]!.type).toBe('subtotal')
  })
})

describe('边框预设 applyBorderPreset', () => {
  const border = { width: 0.75, style: 'solid' as const, color: '#333' }
  it('inner 只写内部边', () => {
    const rows = makeRows(2, 2)
    rows.forEach(r => r.cells.forEach(c => { delete c.borders }))
    applyBorderPreset(rows, { r1: 0, c1: 0, r2: 1, c2: 1 }, 'inner', border)
    expect(rows[0]!.cells[0]!.borders?.bottom).toEqual(border)
    expect(rows[0]!.cells[0]!.borders?.right).toEqual(border)
    expect(rows[0]!.cells[0]!.borders?.top).toBeUndefined()
    expect(rows[0]!.cells[0]!.borders?.left).toBeUndefined()
  })
  it('none 清空四边', () => {
    const rows = makeRows(1, 1)
    applyBorderPreset(rows, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'none', border)
    expect(rows[0]!.cells[0]!.borders).toBeUndefined()
  })
})

describe('虚拟边框 resolveCellBorderCss', () => {
  it('有真实边框（style 非 none）返回原始 width/style/color', () => {
    const b = { width: 0.75, style: 'dashed' as const, color: '#333' }
    expect(resolveCellBorderCss(b, { designMode: true })).toBe('0.75pt dashed #333')
  })
  it('style=none 且设计态 → 返回虚拟虚线', () => {
    const b = { width: 0.75, style: 'none' as const, color: '#333' }
    expect(resolveCellBorderCss(b, { designMode: true })).toBe(GHOST_BORDER_CSS)
  })
  it('无边框数据且设计态 → 返回虚拟虚线', () => {
    expect(resolveCellBorderCss(undefined, { designMode: true })).toBe(GHOST_BORDER_CSS)
  })
  it('无边框数据但非设计态（预览/打印）→ none', () => {
    expect(resolveCellBorderCss(undefined, { designMode: false })).toBe('none')
    expect(resolveCellBorderCss(undefined)).toBe('none')
  })
  it('设计态但开关关闭 → none', () => {
    expect(resolveCellBorderCss(undefined, { designMode: true, showGhostBorder: false })).toBe('none')
  })
  it('真实边框在预览态下保持原样', () => {
    const b = { width: 0.75, style: 'solid' as const, color: '#333' }
    expect(resolveCellBorderCss(b, { designMode: false })).toBe('0.75pt solid #333')
  })
})

describe('syncTableElementSize 表格尺寸派生', () => {
  it('width/height 直接取列宽和/行高和（mm），不做 pt 放大', () => {
    const options = {
      left: 0, top: 0, width: 999, height: 999,
      tableColWidths: [40, 60],
      tableRows: [
        { id: 'r1', type: 'header' as const, height: 8, cells: [] },
        { id: 'r2', type: 'data' as const, height: 12, cells: [] },
      ],
    }
    syncTableElementSize(options)
    expect(options.width).toBe(100)
    expect(options.height).toBe(20)
  })

  it('列宽/行高为小数时四舍五入到 0.01', () => {
    const options = {
      left: 0, top: 0, width: 0, height: 0,
      tableColWidths: [33.333, 66.667],
      tableRows: [{ id: 'r1', type: 'data' as const, height: 7.555, cells: [] }],
    }
    syncTableElementSize(options)
    expect(options.width).toBe(100)
    expect(options.height).toBe(7.56)
  })

  it('空表格不报错且尺寸归零', () => {
    const options = { left: 0, top: 0, width: 50, height: 50 }
    syncTableElementSize(options)
    expect(options.width).toBe(0)
    expect(options.height).toBe(0)
  })
})

describe('clampResizedColumnWidth 列宽拖拽钳制', () => {
  it('按增量扩大目标列宽', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 50, 200)).toBe(50)
  })

  it('收缩目标列宽', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 30, 200)).toBe(30)
  })

  it('不低于最小列宽 MIN_COL_WIDTH_MM', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 1, 200)).toBe(MIN_COL_WIDTH_MM)
  })

  it('总宽不超过 maxTableWidth：其余列和 80 时上限为 40', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 80, 120)).toBe(40)
  })

  it('maxTableWidth 为 Infinity 时只受最小列宽约束', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 200, Infinity)).toBe(200)
  })

  it('结果保留 0.1mm 精度', () => {
    expect(clampResizedColumnWidth([40, 40, 40], 1, 47.26, 200)).toBe(47.3)
    expect(clampResizedColumnWidth([40, 40, 40], 1, 47.24, 200)).toBe(47.2)
  })
})

describe('splitCells 保留字体', () => {
  it('拆分合并单元格后，恢复出的占位格继承主格 fontFamily', () => {
    const rows: TableRow[] = [
      { id: 'r1', type: 'data', height: 8, cells: [
        createCell({ id: 'c1', fontFamily: 'SimSun' }),
        createCell({ id: 'c2' }),
      ] },
    ]
    mergeCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })
    splitCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })
    expect(rows[0]!.cells[0]!.fontFamily).toBe('SimSun')
    expect(rows[0]!.cells[1]!.fontFamily).toBe('SimSun')
  })
})

describe('表头区「每页重复」继承与联动', () => {
  it('insertRow 在表头区插入的新行继承相邻表头行的 repeatOnPage', () => {
    const rows = makeTypedRows(['header', 'data'], 2)
    rows[0]!.repeatOnPage = true
    insertRow(rows, 0, 'below')
    expect(rows[1]!.type).toBe('header')
    expect(rows[1]!.repeatOnPage).toBe(true)
  })

  it('insertRow 继承 false 时不因插入而误开启重复', () => {
    const rows = makeTypedRows(['header', 'data'], 2)
    rows[0]!.repeatOnPage = false
    insertRow(rows, 0, 'below')
    expect(rows[1]!.repeatOnPage).toBe(false)
  })

  it('insertRow 插入非 header 行时不写入 repeatOnPage', () => {
    const rows = makeTypedRows(['header', 'data', 'summary'], 2)
    rows[0]!.repeatOnPage = true
    insertRow(rows, 2, 'below')
    expect(rows[3]!.type).toBe('summary')
    expect(rows[3]!.repeatOnPage).toBeUndefined()
  })

  it('insertRow 在表脚区插入的新行继承相邻表脚行的 repeatOnPage', () => {
    const rows = makeTypedRows(['data', 'footer', 'footer'], 2)
    rows[1]!.repeatOnPage = true
    insertRow(rows, 1, 'below')
    expect(rows[2]!.type).toBe('footer')
    expect(rows[2]!.repeatOnPage).toBe(true)
  })

  it('setRowType 改为 header 时继承相邻 header 行的设置', () => {
    const rows = makeTypedRows(['header', 'data', 'summary'], 2)
    rows[0]!.repeatOnPage = true
    expect(setRowType(rows, 1, 'header')).toBeNull()
    expect(rows[1]!.repeatOnPage).toBe(true)
  })

  it('setRowType 改为非 header 时清除 repeatOnPage', () => {
    const rows = makeTypedRows(['header', 'header'], 2)
    rows[0]!.repeatOnPage = true
    rows[1]!.repeatOnPage = true
    expect(setRowType(rows, 1, 'data')).toBeNull()
    expect(rows[1]!.repeatOnPage).toBeUndefined()
  })

  it('setRowType 保留已存在 header 行的显式设置', () => {
    const rows = makeTypedRows(['header', 'header'], 2)
    rows[0]!.repeatOnPage = true
    rows[1]!.repeatOnPage = false
    expect(setRowType(rows, 1, 'header')).toBeNull()
    expect(rows[1]!.repeatOnPage).toBe(false)
  })

  it('setHeaderRepeat 只作用于行 0 起的连续 header 行', () => {
    const rows = makeTypedRows(['header', 'header', 'data'], 2)
    rows[0]!.repeatOnPage = true
    setHeaderRepeat(rows, false)
    expect(rows[0]!.repeatOnPage).toBe(false)
    expect(rows[1]!.repeatOnPage).toBe(false)
    expect(rows[2]!.repeatOnPage).toBeUndefined()
  })

  it('setHeaderRepeat 遇到非 header 行即停止', () => {
    const rows = makeTypedRows(['header', 'data', 'header'], 2)
    setHeaderRepeat(rows, true)
    expect(rows[0]!.repeatOnPage).toBe(true)
    expect(rows[2]!.repeatOnPage).toBeUndefined()
  })
})

describe('setCellBorderEdge：单边写入只动那一条边', () => {
  const b = (w = 2) => ({ width: w, style: 'dashed' as const, color: '#ff0000' })

  it('补齐上边时右/下/左原样留着（属性台勾一条边不得删掉其余三边）', () => {
    const cell = createCell({ borders: { right: b(1), bottom: b(1), left: b(1) } })
    setCellBorderEdge(cell, 'top', b())
    expect(cell.borders!.top).toEqual(b())
    expect(['right', 'bottom', 'left'].map(s => (cell.borders as any)[s].width)).toEqual([1, 1, 1])
  })

  it('撤掉一条边只删那一条，四条边全撤后不留空对象', () => {
    const cell = createCell()
    setCellBorderEdge(cell, 'top', null)
    expect(cell.borders!.top).toBeUndefined()
    expect(Object.keys(cell.borders!)).toHaveLength(3)
    for (const s of ['right', 'bottom', 'left'] as const) setCellBorderEdge(cell, s, null)
    expect(cell.borders).toBeUndefined()
  })

  it('写入的是副本：后续改草稿不会追改已落盘的边', () => {
    const cell = createCell()
    const draft = b()
    setCellBorderEdge(cell, 'top', draft)
    draft.width = 4
    expect(cell.borders!.top!.width).toBe(2)
  })
})

describe('resolveCellBorderDisplay：单元格台三行的待应用规格取自选区（方案 B）', () => {
  const b = (w: number, style: 'solid' | 'dashed' = 'solid', color = '#333333') => ({ width: w, style, color })
  const rect = { r1: 0, c1: 0, r2: 0, c2: 1 }

  it('选区里边的规格全一致 ⇒ 逐字回显该规格', () => {
    const rows = [{ id: 'r', type: 'data', height: 8, cells: [
      createCell({ borders: { top: b(2, 'dashed'), left: b(2, 'dashed') } }),
      createCell({ borders: { top: b(2, 'dashed') } }),
    ] }] as never
    expect(resolveCellBorderDisplay(rows, rect)).toEqual({ width: 2, style: 'dashed', color: '#333333' })
  })

  it('各边规格不一 ⇒ 逐字段 mixed（不许挑一条代表全部）', () => {
    const rows = [{ id: 'r', type: 'data', height: 8, cells: [
      createCell({ borders: { top: b(2, 'dashed', '#ff0000') } }),
      createCell({ borders: { top: b(3, 'dashed', '#00ff00') } }),
    ] }] as never
    expect(resolveCellBorderDisplay(rows, rect)).toEqual({ width: 'mixed', style: 'dashed', color: 'mixed' })
  })

  it('选区一条边都没有 ⇒ 三值 undefined，由界面落回缺省档', () => {
    const rows = [{ id: 'r', type: 'data', height: 8, cells: [
      createCell({ borders: undefined }), createCell({ borders: undefined }),
    ] }] as never
    expect(resolveCellBorderDisplay(rows, rect)).toEqual({ width: undefined, style: undefined, color: undefined })
  })

  it('被合并占位的格子不计入选区', () => {
    const rows = [{ id: 'r', type: 'data', height: 8, cells: [
      createCell({ borders: { top: b(2) } }),
      createCell({ merged: true, borders: { top: b(5, 'dotted', '#123456') } }),
    ] }] as never
    expect(resolveCellBorderDisplay(rows, rect)).toEqual({ width: 2, style: 'solid', color: '#333333' })
  })
})

describe('单元格台单/多选判定：只有单个可写格才回显单格配置', () => {
  const rect1 = { r1: 0, c1: 0, r2: 0, c2: 0 }
  const rect2 = { r1: 0, c1: 0, r2: 0, c2: 1 }

  it('单格 = single；两格 = multi；选区内只有占位格时 count 为 0 而非负数', () => {
    const rows = [{ id: 'r', type: 'data', height: 8, cells: [
      createCell(), createCell(), createCell({ merged: true }),
    ] }] as never
    expect(resolveCellGroupMode(rows, rect1)).toEqual({ mode: 'single', count: 1 })
    expect(resolveCellGroupMode(rows, rect2)).toEqual({ mode: 'multi', count: 2 })
    expect(resolveCellGroupMode(rows, { r1: 0, c1: 2, r2: 0, c2: 2 })).toEqual({ mode: 'single', count: 0 })
  })

  it('跨行合并格虽然 rect 跨两行，但只有一个可写主格 ⇒ 仍是单选', () => {
    const rows = [
      { id: 'r0', type: 'header', height: 8, cells: [createCell({ rowspan: 2 })] },
      { id: 'r1', type: 'header', height: 8, cells: [createCell({ merged: true })] },
    ] as never
    expect(resolveCellGroupMode(rows, { r1: 0, c1: 0, r2: 1, c2: 0 })).toEqual({ mode: 'single', count: 1 })
  })

  it('collectWritableCells 按行列顺序返回非占位格', () => {
    const cells = [createCell({ formatter: 'a' }), createCell({ merged: true })]
    const rows = [{ id: 'r', type: 'data', height: 8, cells }, { id: 'r2', type: 'data', height: 8, cells: [createCell({ formatter: 'b' })] }] as never
    expect(collectWritableCells(rows, { r1: 0, c1: 0, r2: 1, c2: 1 }).map(c => c.formatter))
      .toEqual(['a', 'b'])
  })

  it('共有类型：全同类型返回该类型（未设置按 text），混合返回 null', () => {
    const rows = (types: Array<'text' | 'barcode' | 'qrcode' | 'image' | undefined>) => ([{
      id: 'r', type: 'data', height: 8,
      cells: types.map(cellType => createCell({ cellType })),
    }]) as never
    expect(resolveSharedCellType(rows([undefined, 'text']), rect2)).toBe('text')
    expect(resolveSharedCellType(rows(['barcode', 'barcode']), rect2)).toBe('barcode')
    expect(resolveSharedCellType(rows(['barcode', undefined]), rect2)).toBeNull()
    expect(resolveSharedCellType(rows(['image', 'image']), rect2)).toBe('image')
  })
})

describe('scaleTableMatrix 表格整体缩放', () => {
  it('等比分摊且最大余数法保证总和精确等于量化目标（除不尽小数 3 列分 100 / 101）', () => {
    const src = {
      tableColWidths: [50, 50, 50],
      tableRows: makeRows(3, 3),
    }
    const r100 = scaleTableMatrix(src, 100, 30)
    expect(r100.width).toBe(100)
    expect(Math.round(r100.tableColWidths.reduce((s, w) => s + w, 0) * 10) / 10).toBe(100)
    expect(r100.tableColWidths).toEqual([33.4, 33.3, 33.3])
    expect(r100.height).toBe(30)
    expect(r100.tableRows.map(r => r.height)).toEqual([10, 10, 10])

    const r101 = scaleTableMatrix(src, 101, 25)
    expect(r101.width).toBe(101)
    expect(Math.round(r101.tableColWidths.reduce((s, w) => s + w, 0) * 10) / 10).toBe(101)
    expect(r101.tableColWidths).toEqual([33.7, 33.7, 33.6])
    expect(r101.height).toBe(25)
    expect(r101.tableRows.map(r => r.height)).toEqual([8.4, 8.3, 8.3])
  })

  it('缩小触底：目标低于下限和时返回下限和；部分列触底时未触底列保持原比例', () => {
    const src = {
      tableColWidths: [10, 40, 80],
      tableRows: makeRows(4, 3),
    }
    // 低于 3*5=15 与 4*3=12
    const floorRes = scaleTableMatrix(src, 8, 5)
    expect(floorRes.tableColWidths).toEqual([MIN_COL_WIDTH_MM, MIN_COL_WIDTH_MM, MIN_COL_WIDTH_MM])
    expect(floorRes.width).toBe(15)
    expect(floorRes.tableRows.map(r => r.height)).toEqual([
      MIN_ROW_HEIGHT_MM, MIN_ROW_HEIGHT_MM, MIN_ROW_HEIGHT_MM, MIN_ROW_HEIGHT_MM,
    ])
    expect(floorRes.height).toBe(12)

    // 部分列触底（10mm 列缩到 5mm 后冻结，剩余 30mm 按 40:80 = 1:2 分配 → 10 和 20）
    const partial = scaleTableMatrix(src, 35, 24)
    expect(partial.width).toBe(35)
    expect(partial.tableColWidths).toEqual([5, 10, 20])
  })

  it('存量低于下限的列/行保护为 min(标准下限, 原值)，不强行拉宽', () => {
    const rows = makeRows(2, 2)
    rows[0]!.height = 2
    rows[1]!.height = 8
    const res = scaleTableMatrix({ tableColWidths: [3, 40], tableRows: rows }, 6, 4)
    expect(res.tableColWidths).toEqual([3, 5])
    expect(res.width).toBe(8)
    expect(res.tableRows.map(r => r.height)).toEqual([2, 3])
    expect(res.height).toBe(5)
  })

  it('宽度上限：maxWidth < 当前列宽和时不强制收缩也不再增长；maxWidth >= 当前和时仅封顶增长', () => {
    const src = { tableColWidths: [60, 60], tableRows: makeRows(2, 2) }
    const growBlocked = scaleTableMatrix(src, 150, 16, 100)
    expect(growBlocked.width).toBe(120)
    expect(growBlocked.tableColWidths).toEqual([60, 60])

    const shrinkAllowed = scaleTableMatrix(src, 90, 16, 100)
    expect(shrinkAllowed.width).toBe(90)
    expect(shrinkAllowed.tableColWidths).toEqual([45, 45])

    const capped = scaleTableMatrix(src, 220, 16, 180)
    expect(capped.width).toBe(180)
    expect(capped.tableColWidths).toEqual([90, 90])
  })

  it('单维目标与当前和在 0.1mm 内相等时原样返回，不改写另一维；行浅拷贝且 cells 引用不变', () => {
    const rows = makeRows(2, 2)
    const src = { tableColWidths: [40.25, 59.75], tableRows: rows }
    const heightOnly = scaleTableMatrix(src, 100.04, 30)
    expect(heightOnly.tableColWidths).toEqual([40.25, 59.75])
    expect(heightOnly.width).toBe(100)
    expect(heightOnly.height).toBe(30)
    expect(heightOnly.tableRows[0]).not.toBe(rows[0])
    expect(heightOnly.tableRows[0]!.cells).toBe(rows[0]!.cells)
    // 不修改入参
    expect(rows[0]!.height).toBe(8)
  })

  it('空矩阵不报错；缩放后再调 syncTableElementSize 不改变 width/height', () => {
    expect(scaleTableMatrix({}, 100, 50)).toEqual({ width: 0, height: 0, tableColWidths: [], tableRows: [] })
    const src = { tableColWidths: [30, 40, 50], tableRows: makeRows(3, 3) }
    const scaled = scaleTableMatrix(src, 137, 41)
    const opts = { left: 0, top: 0, ...scaled }
    syncTableElementSize(opts)
    expect(opts.width).toBe(scaled.width)
    expect(opts.height).toBe(scaled.height)
  })

  it('分页回归：行高整体放大后导致跨页续页，尾元素落位跟随变化', () => {
    const baseTable = createDefaultTable()
    // 构造 6 条数据，先按 8mm 行高放得下，再按整体高度放大到 120mm 触发跨页
    const items = Array.from({ length: 6 }, (_, i) => ({ name: `物料${i + 1}` }))
    baseTable.rows[1]!.dataSource = 'items'
    baseTable.rows[1]!.cells[0]!.formatter = '{name}'
    const makeTpl = (rows: TableRow[], colWidths: number[]) => ({
      paperSize: 'CUSTOM' as const,
      customWidth: 160,
      customHeight: 110,
      orientation: 'portrait' as const,
      margins: { top: 5, right: 5, bottom: 5, left: 5 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      elements: [
        {
          id: 'tbl-1',
          type: 'table' as const,
          options: {
            left: 0, top: 0,
            width: colWidths.reduce((s, w) => s + w, 0),
            height: rows.reduce((s, r) => s + r.height, 0),
            tableColWidths: colWidths,
            tableRows: rows,
          },
        },
        {
          id: 'tail-1',
          type: 'text' as const,
          options: { left: 0, top: 45, width: 80, height: 8, formatter: '尾部签字' },
        },
      ],
    })
    const measureFromBound = (bound: ReturnType<typeof bindData>) => {
      const m = new Map<string, { id: string; measuredHeight: number; measuredRowHeights?: number[]; repeatHeaderHeight?: number }>()
      for (const el of bound.elements) {
        const o = el.options as Record<string, unknown>
        const renderRows = Array.isArray(o._renderRows) ? (o._renderRows as Array<{ height?: number }>) : undefined
        if (renderRows?.length) {
          const hs = renderRows.map(r => Number(r.height ?? 8))
          m.set(el.id, { id: el.id, measuredHeight: hs.reduce((s, v) => s + v, 0), measuredRowHeights: hs, repeatHeaderHeight: hs[0] ?? 0 })
        } else {
          m.set(el.id, { id: el.id, measuredHeight: Number(o.height ?? 8) })
        }
      }
      return m
    }

    const boundSmall = bindData(makeTpl(baseTable.rows, baseTable.colWidths), { items })
    const pagesSmall = paginate(boundSmall, measureFromBound(boundSmall))

    const scaled = scaleTableMatrix({ tableColWidths: baseTable.colWidths, tableRows: baseTable.rows }, 150, 96)
    const boundLarge = bindData(makeTpl(scaled.tableRows, scaled.tableColWidths), { items })
    const pagesLarge = paginate(boundLarge, measureFromBound(boundLarge))

    expect(pagesSmall.length).toBe(1)
    expect(pagesLarge.length).toBeGreaterThan(1)
    // 尾元素跟在表格最后一页之后
    const tailOnLast = pagesLarge[pagesLarge.length - 1]!.sections.some(s => s.elementId === 'tail-1')
    expect(tailOnLast).toBe(true)
  })
})

describe('嵌套子元素的结构守卫', () => {
  it('含子元素的单元格禁止合并/拆分', () => {
    const rows = makeRows(1, 2)
    rows[0]!.cells[0]!.children = [{ id: 't', type: 'text', options: {} } as never]
    expect(() => mergeCells(rows, { r1: 0, c1: 0, r2: 0, c2: 1 })).toThrow(/子元素/)
    expect(() => splitCells(rows, { r1: 0, c1: 0, r2: 0, c2: 0 })).toThrow(/子元素/)
  })
})
