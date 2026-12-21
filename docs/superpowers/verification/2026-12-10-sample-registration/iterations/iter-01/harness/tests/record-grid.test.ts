// 记录网格（A）：扁平样品数组按记录组行优先填充、每页固定行数与组槽、空数组占位页、缺字段不左移、非法输入诊断。
import { describe, expect, it } from 'vitest'
import { buildRecordGrid } from '../src/record-grid'
import type { RecordGridConfig } from '../src/record-grid'

const CONFIG: RecordGridConfig = {
  groupsPerRow: 3,
  cellsPerRecord: 2,
  rowsPerPage: 14,
}

function samples(count: number): Array<Record<string, unknown>> {
  return Array.from({ length: count }, (_, index) => ({
    earTag: `E-${index + 1}`,
    sampleNo: `S-${index + 1}`,
  }))
}

describe('buildRecordGrid 分组与页槽', () => {
  it('40 个样品排成 14 行：前 13 行各 3 组，末行 1 组数据加 2 个空组', () => {
    const result = buildRecordGrid(samples(40), CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.recordCount).toBe(40)
    expect(result.pages).toHaveLength(1)
    expect(result.pages[0].rows).toHaveLength(14)
    expect(result.pages[0].rows.slice(0, 13).every(row => row.slots.every(slot => slot !== null))).toBe(true)
    expect(result.pages[0].rows[13].slots[0]?.recordIndex).toBe(39)
    expect(result.pages[0].rows[13].slots[1]).toBeNull()
    expect(result.pages[0].rows[13].slots[2]).toBeNull()
    expect(result.totalSlots).toBe(42)
    expect(result.emptySlots).toBe(2)
  })

  it('42 个样品正好填满一页 14 行且没有空组', () => {
    const result = buildRecordGrid(samples(42), CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toHaveLength(1)
    expect(result.pages[0].rows.every(row => row.slots.every(slot => slot !== null))).toBe(true)
    expect(result.emptySlots).toBe(0)
  })

  it('43 个样品分两页：第二页首行 1 组，其余 13 行与 2 个组槽为空', () => {
    const result = buildRecordGrid(samples(43), CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toHaveLength(2)
    expect(result.pages[0].rows).toHaveLength(14)
    expect(result.pages[1].rows).toHaveLength(14)
    expect(result.pages[1].rows[0].slots[0]?.recordIndex).toBe(42)
    expect(result.pages[1].rows[0].slots[1]).toBeNull()
    expect(result.pages[1].rows[0].slots[2]).toBeNull()
    expect(result.pages[1].rows.slice(1).every(row => row.slots.every(slot => slot === null))).toBe(true)
    expect(result.totalSlots).toBe(84)
    expect(result.emptySlots).toBe(41)
  })

  it('有效空数组输出一页 14 行空网格，真实记录数为 0', () => {
    const result = buildRecordGrid([], CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toHaveLength(1)
    expect(result.pages[0].rows).toHaveLength(14)
    expect(result.pages[0].rows.every(row => row.slots.every(slot => slot === null))).toBe(true)
    expect(result.recordCount).toBe(0)
    expect(result.emptySlots).toBe(42)
  })

  it('缺字段的记录保留自己的组，后续样品不左移', () => {
    const source = [{ id: 'A' }, { id: 'B', name: '乙' }]
    const result = buildRecordGrid(source, CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    const first = result.pages[0].rows[0].slots[0]
    const second = result.pages[0].rows[0].slots[1]
    expect(first?.record).toEqual({ id: 'A' })
    expect(second?.record).toEqual({ id: 'B', name: '乙' })
    expect(second?.recordIndex).toBe(1)
  })

  it('按行优先填充：第 1 行样品 1-3，第 2 行样品 4-6，第 3 行样品 7', () => {
    const result = buildRecordGrid(samples(7), CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    const rows = result.pages[0].rows
    expect(rows[0].slots.map(slot => slot?.recordIndex)).toEqual([0, 1, 2])
    expect(rows[1].slots.map(slot => slot?.recordIndex)).toEqual([3, 4, 5])
    expect(rows[2].slots.map(slot => (slot === null ? null : slot.recordIndex))).toEqual([6, null, null])
  })

  it('页元数据区分真实组、空组与样品数据格槽', () => {
    const result = buildRecordGrid(samples(40), CONFIG)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages[0].realGroups).toBe(40)
    expect(result.pages[0].emptyGroups).toBe(2)
    expect(result.pages[0].cellSlots).toBe(84)
  })
})

describe('buildRecordGrid 非法输入', () => {
  it('数据源不是数组时给出明确诊断且不产出页面', () => {
    const result = buildRecordGrid('not-an-array', CONFIG)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-source')
    expect(result.diagnostics[0].message).toContain('数组')
  })

  it('数组项不是记录对象时逐个报告下标', () => {
    const result = buildRecordGrid([{ id: 'ok' }, null, 42, ['x']], CONFIG)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics.map(item => item.index)).toEqual([1, 2, 3])
    expect(result.diagnostics.every(item => item.code === 'record-grid.invalid-item')).toBe(true)
  })

  it('每页行数、每行组数或每组字段数不是正整数时拒绝配置', () => {
    const invalidConfigs: RecordGridConfig[] = [
      { ...CONFIG, rowsPerPage: 0 },
      { ...CONFIG, groupsPerRow: 0 },
      { ...CONFIG, cellsPerRecord: 0 },
      { ...CONFIG, rowsPerPage: 2.5 },
    ]

    for (const config of invalidConfigs) {
      const result = buildRecordGrid([], config)
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.diagnostics[0].code).toBe('record-grid.invalid-config')
    }
  })
})
