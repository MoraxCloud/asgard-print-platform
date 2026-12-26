import { describe, it, expect } from 'vitest'
import { HEALTH_REPORTS } from '../src/print/health-reports'
import { OFFICIAL_SAMPLES } from '../src/print/official-samples'

describe('体检报告模拟数据', () => {
  it('恰好 3 份，姓名统一脱敏且编号各不相同', () => {
    expect(HEALTH_REPORTS).toHaveLength(3)
    const names = HEALTH_REPORTS.map(r => (r.report as Record<string, unknown>).name)
    const nos = HEALTH_REPORTS.map(r => (r.report as Record<string, unknown>).no)
    expect(names).toEqual(['某先生', '某先生', '某先生'])
    expect(new Set(nos).size).toBe(3)
  })

  it('性别、年龄与套餐均为明显虚构值', () => {
    const reports = HEALTH_REPORTS.map(r => r.report as Record<string, unknown>)
    expect(reports.map(r => r.sex)).toEqual(['示例', '示例', '示例'])
    expect(reports.map(r => r.age)).toEqual(['XX 岁', 'XX 岁', 'XX 岁'])
    expect(reports.every(r => String(r.package) === '示例套餐（虚构）')).toBe(true)
  })

  it('每份都保留官方示例的全部顶层字段', () => {
    const officialKeys = Object.keys(OFFICIAL_SAMPLES.healthReport.data).sort()
    for (const report of HEALTH_REPORTS) {
      expect(Object.keys(report).sort()).toEqual(officialKeys)
    }
  })
})
