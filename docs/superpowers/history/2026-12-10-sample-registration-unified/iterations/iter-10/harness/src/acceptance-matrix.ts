export type MatrixSection = '11.2' | '11.3' | '11.4' | '11.5' | '11.6'

export type MatrixStatus = 'covered' | 'unverified' | 'manual'

export interface MatrixEntry {
  readonly section: MatrixSection
  readonly bullet: number
  readonly status: MatrixStatus
  readonly evidence?: string
  readonly reason?: string
}

export const ACCEPTANCE_MATRIX: readonly MatrixEntry[] = [
  { section: '11.2', bullet: 0, status: 'covered', evidence: 'record-grid.test.ts' },
  { section: '11.2', bullet: 1, status: 'covered', evidence: 'record-grid-contract.test.ts' },
  { section: '11.2', bullet: 2, status: 'covered', evidence: 'page-group.test.ts' },
  { section: '11.2', bullet: 3, status: 'covered', evidence: 'record-grid.test.ts' },
  { section: '11.2', bullet: 4, status: 'covered', evidence: 'page-group.test.ts' },
  { section: '11.2', bullet: 5, status: 'unverified', reason: '隔离环境未产出 A4 PDF 做锚点抽查' },
  { section: '11.2', bullet: 6, status: 'unverified', reason: '未同时运行 browser/render/client 三端对比' },
  { section: '11.2', bullet: 7, status: 'manual', reason: '属性 UI 与画布预览需真实设计器人工验收' },

  { section: '11.3', bullet: 0, status: 'covered', evidence: 'checkbox-render.test.ts' },
  { section: '11.3', bullet: 1, status: 'covered', evidence: 'checkbox.test.ts' },
  { section: '11.3', bullet: 2, status: 'covered', evidence: 'checkbox-render.test.ts' },
  { section: '11.3', bullet: 3, status: 'covered', evidence: 'checkbox-contract.test.ts' },
  { section: '11.3', bullet: 4, status: 'covered', evidence: 'checkbox-render.test.ts' },
  { section: '11.3', bullet: 5, status: 'unverified', reason: '未运行 export-ofd 生成 OFD 对象' },

  { section: '11.4', bullet: 0, status: 'covered', evidence: 'cell-migration.test.ts' },
  { section: '11.4', bullet: 1, status: 'covered', evidence: 'cell-contract.test.ts' },
  { section: '11.4', bullet: 2, status: 'unverified', reason: '未运行真实 MCP 工具；只读路径仅由纯函数判定' },
  { section: '11.4', bullet: 3, status: 'manual', reason: '拖入/缩放/撤销/复制粘贴需真实 canvas 交互' },
  { section: '11.4', bullet: 4, status: 'covered', evidence: 'cell-render.test.ts' },

  { section: '11.5', bullet: 0, status: 'covered', evidence: 'flow-layout.test.ts' },
  { section: '11.5', bullet: 1, status: 'covered', evidence: 'flow-binding.test.ts' },
  { section: '11.5', bullet: 2, status: 'covered', evidence: 'flow-render.test.ts' },
  { section: '11.5', bullet: 3, status: 'covered', evidence: 'flow-pagination.test.ts' },
  { section: '11.5', bullet: 4, status: 'unverified', reason: '契约/画布/i18n/MCP 集成未在 harness 覆盖' },
  { section: '11.5', bullet: 5, status: 'unverified', reason: '未与 canvas 原生实现做逐字 PARITY' },

  { section: '11.6', bullet: 0, status: 'unverified', reason: '三端出纸链路未运行' },
  { section: '11.6', bullet: 1, status: 'unverified', reason: '未做 PDF 截图或字节校验' },
  { section: '11.6', bullet: 2, status: 'manual', reason: '手工验收清单需人工执行' },
]

export function findMatrixEntry(section: MatrixSection, bullet: number): MatrixEntry | undefined {
  return ACCEPTANCE_MATRIX.find(entry => entry.section === section && entry.bullet === bullet)
}

export function summarizeMatrix(entries: readonly MatrixEntry[]): Record<MatrixStatus, number> {
  const summary: Record<MatrixStatus, number> = { covered: 0, unverified: 0, manual: 0 }
  for (const entry of entries) summary[entry.status] += 1
  return summary
}
