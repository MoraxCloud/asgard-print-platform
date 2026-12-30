// 记录网格页组（A）：14 行是不可拆页组，首屏不足整组下移、新页仍不足则 overflow，设计底部按展开行数计算，样品格 textFit 约束。
import { describe, expect, it } from 'vitest'
import { layoutPageGroups } from '../src/page-group'
import type { PageGroupConfig } from '../src/page-group'

const ROW_HEIGHT = 8.76
const GROUP_HEIGHT = ROW_HEIGHT * 14

function config(partial: Partial<PageGroupConfig> = {}): PageGroupConfig {
  return {
    rowsPerPage: 14,
    rowHeightMm: ROW_HEIGHT,
    tableTopMm: 20,
    firstPageAvailableMm: 200,
    continuationPageAvailableMm: 200,
    pageGroupCount: 1,
    textFit: 'clip',
    ...partial,
  }
}

describe('layoutPageGroups 分页', () => {
  it('首屏只剩 13 行高度时整组移到下一页，不切成 13+1', () => {
    const result = layoutPageGroups(config({ firstPageAvailableMm: ROW_HEIGHT * 13 }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toEqual([{ pageIndex: 1, rows: 14 }])
  })

  it('新页仍放不下整组时给出 overflow 诊断且不产出半页', () => {
    const result = layoutPageGroups(config({
      firstPageAvailableMm: 100,
      continuationPageAvailableMm: 100,
    }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.page-group-overflow')
    expect(result.diagnostics[0].message).toContain('14')
  })

  it('可用高度恰好等于页组高度时视为放得下', () => {
    const result = layoutPageGroups(config({ firstPageAvailableMm: GROUP_HEIGHT }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toEqual([{ pageIndex: 0, rows: 14 }])
  })

  it('多个页组各占整页并报告末页剩余高度', () => {
    const result = layoutPageGroups(config({
      firstPageAvailableMm: 250,
      continuationPageAvailableMm: 250,
      pageGroupCount: 2,
    }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pages).toEqual([
      { pageIndex: 0, rows: 14 },
      { pageIndex: 1, rows: 14 },
    ])
    expect(result.remainingAfterLastGroupMm).toBeCloseTo(250 - GROUP_HEIGHT, 9)
  })

  it('tableDesignBottom 按 14 行展开而不是单行模板高度', () => {
    const result = layoutPageGroups(config({ tableTopMm: 20 }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.tableDesignBottomMm).toBeCloseTo(20 + GROUP_HEIGHT, 9)
  })

  it('表后元素在同页放不下时顺延到下一页而不是重叠', () => {
    const result = layoutPageGroups(config({
      firstPageAvailableMm: GROUP_HEIGHT + 7,
      continuationPageAvailableMm: GROUP_HEIGHT + 7,
      followingElementHeightMm: 10,
    }))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.followingPageIndex).toBe(1)
  })

  it('表后元素在新页也放不下时给出 following-overflow 诊断', () => {
    const result = layoutPageGroups(config({
      firstPageAvailableMm: GROUP_HEIGHT + 7,
      continuationPageAvailableMm: GROUP_HEIGHT + 7,
      followingElementHeightMm: 200,
    }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.following-overflow')
  })
})

describe('layoutPageGroups 样品格约束', () => {
  it('autoHeight 被拒绝', () => {
    const result = layoutPageGroups(config({ textFit: 'autoHeight' }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.text-fit-invalid')
  })

  it('未显式声明 textFit 被拒绝', () => {
    const result = layoutPageGroups(config({ textFit: undefined }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.text-fit-invalid')
  })

  it('含子元素的样品格使用 shrink 被拒绝', () => {
    const result = layoutPageGroups(config({ hasCellChildren: true, textFit: 'shrink' }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.text-fit-invalid')
  })

  it('含子元素的样品格使用 clip 通过', () => {
    const result = layoutPageGroups(config({ hasCellChildren: true, textFit: 'clip' }))

    expect(result.ok).toBe(true)
  })

  it('行高非正数被拒绝', () => {
    const result = layoutPageGroups(config({ rowHeightMm: 0 }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-config')
  })

  it('页组数不是正整数被拒绝', () => {
    const result = layoutPageGroups(config({ pageGroupCount: 0 }))

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.diagnostics[0].code).toBe('record-grid.invalid-config')
  })
})
