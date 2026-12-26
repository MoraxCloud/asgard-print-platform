import { OFFICIAL_SAMPLES } from './official-samples'

type ReportData = Record<string, unknown>

const OVERRIDES = [
  {
    name: '某先生', no: '示例报告号-0001', date: 'XXXX-XX-XX', examDate: 'XXXX-XX-XX',
    sex: '示例', age: 'XX 岁', package: '示例套餐（虚构）',
  },
  {
    name: '某先生', no: '示例报告号-0002', date: 'XXXX-XX-XX', examDate: 'XXXX-XX-XX',
    sex: '示例', age: 'XX 岁', package: '示例套餐（虚构）',
  },
  {
    name: '某先生', no: '示例报告号-0003', date: 'XXXX-XX-XX', examDate: 'XXXX-XX-XX',
    sex: '示例', age: 'XX 岁', package: '示例套餐（虚构）',
  },
]

function createReport(overrides: (typeof OVERRIDES)[number]): ReportData {
  const data = JSON.parse(JSON.stringify(OFFICIAL_SAMPLES.healthReport.data)) as ReportData
  const report = data.report as ReportData
  Object.assign(report, overrides)
  return data
}

/** 3 份体检报告模拟数据，字段树与官方 health-report 示例一致 */
export const HEALTH_REPORTS: ReportData[] = OVERRIDES.map(createReport)
