/**
 * 报告输出：对齐 testing/harnesses/ofd-lab 的 report-<name>.{json,md} 约定。
 */

export function buildJsonReport(summary) {
  return JSON.stringify(summary, null, 2) + '\n'
}

const fmtSizes = pages => pages.map(p => `${p.widthMm}×${p.heightMm}`).join(' / ')

export function buildMarkdownReport(summary) {
  const lines = [
    '# PDF / OFD 导出验收报告（export-lab）',
    '',
    `- 生成时间：${summary.timestamp}`,
    `- 判据规范：testing/plans/pdf-ofd-export.md`,
    `- 用例：${summary.results.length}（门禁档 ${summary.results.filter(r => r.gate).length}）· 异常：${summary.problems.length} 条`,
    `- 结论：**${summary.problems.length === 0 ? 'PASS' : `FAIL（${[...new Set(summary.problems.map(p => p.caseId))].join(', ')}）`}**`,
    '',
    '| 用例 | 说明 | 期望尺寸(mm) | 导出尺寸(mm) | 旋转方向 导出/打印 | 文字条数 导出/打印 | OFD审计 | 结果 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const r of summary.results) {
    const caseProblems = summary.problems.filter(p => p.caseId === r.caseId)
    const dirPair = r.format === 'pdf'
      ? `${r.direct?.texts?.map(t => t.dominantTransform).join('/') ?? '-'} / ${r.print?.texts?.map(t => t.dominantTransform).join('/') ?? '-'}`
      : '-'
    const itemsPair = r.format === 'pdf'
      ? `${r.direct?.texts?.map(t => t.items).join('/') ?? '-'} / ${r.print?.texts?.map(t => t.items).join('/') ?? '-'}`
      : (r.ofdTextObjects ?? '-')
    const ofdOk = r.format === 'ofd' ? (r.ofdAuditOk ? 'ok' : 'FAIL') : '-'
    lines.push([
      r.caseId,
      r.note,
      fmtSizes(r.expectedSizes),
      r.direct ? fmtSizes(r.direct.pages) : '-',
      dirPair,
      itemsPair,
      ofdOk,
      caseProblems.length ? `**FAIL**（${caseProblems.map(p => p.assert).join(',')}）` : 'PASS',
    ].join(' | ').replace(/^/, '| ').replace(/$/, ' |'))
  }
  const a7Results = summary.results.filter(r => r.a7)
  if (a7Results.length) {
    lines.push('', '## A7 像素对照（附录，分阶段接入，不计退出码）', '')
    lines.push('| 用例 | 判定 | 页 | 匹配域 | 最大偏移(mm) | P95偏移(mm) | 偏移超限 | 丢失域/面积(mm²) | 新增域/面积(mm²) |')
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const r of a7Results) {
      if (r.a7.status !== 'appendix') {
        lines.push(`| ${r.caseId} | ${r.a7.status} | - | - | - | - | - | - | - |`)
        continue
      }
      const p = r.a7.pages ?? []
      const sum = k => p.reduce((s, x) => s + (x[k] ?? 0), 0)
      const maxOff = p.reduce((m, x) => Math.max(m, x.maxOffsetMm ?? 0), 0)
      lines.push(`| ${r.caseId} | ${r.a7.verdict} | ${p.length} | ${sum('matched')} | ${maxOff.toFixed(2)} | ${Math.max(0, ...p.map(x => x.p95OffsetMm ?? 0)).toFixed(2)} | ${sum('offsetViolations')} | ${sum('missingRegions')}/${sum('missingAreaMm2').toFixed(2)} | ${sum('addedRegions')}/${sum('addedAreaMm2').toFixed(2)} |`)
    }
  }
  if (summary.problems.length) {
    lines.push('', '## 异常明细', '')
    for (const p of summary.problems) lines.push(`- [${p.assert}] ${p.caseId}：${p.message}`)
  }
  if (summary.uncovered?.length) {
    lines.push('', '## 未覆盖项', '')
    for (const u of summary.uncovered) lines.push(`- ${u}`)
  }
  return lines.join('\n') + '\n'
}
