// 报告输出：JSON（机器读）+ Markdown（人读）。
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT } from './harness.mjs'

const REPORTS_DIR = resolve(ROOT, 'testing/harnesses/table-compat/reports')

function stamp() {
  const d = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

export function writeReport(entries, { command, coreModule, durationMs }) {
  mkdirSync(REPORTS_DIR, { recursive: true })
  const ts = stamp()
  const summary = {
    pass: entries.filter(e => e.status === 'PASS').length,
    fail: entries.filter(e => e.status === 'FAIL').length,
    skip: entries.filter(e => e.status === 'SKIP').length,
  }
  const payload = { generatedAt: new Date().toISOString(), command, coreModule, durationMs, summary, entries }
  const jsonPath = resolve(REPORTS_DIR, `table-compat-${ts}.json`)
  writeFileSync(jsonPath, `${JSON.stringify(payload, null, 2)}\n`)

  const lines = [
    '# table-compat 验收报告',
    '',
    `- 命令：\`${command}\``,
    `- core 模块：\`${coreModule ?? '默认构建产物'}\``,
    `- 耗时：${durationMs}ms`,
    `- 汇总：PASS ${summary.pass} / FAIL ${summary.fail} / SKIP ${summary.skip}`,
    '',
    '| 判据 | 样例 | 状态 | 指标 |',
    '| --- | --- | --- | --- |',
    ...entries.map(e => `| ${e.group} | ${e.id} | ${e.status} | ${e.detail.replace(/\|/g, '\\|')} |`),
    '',
  ]
  const mdPath = resolve(REPORTS_DIR, `table-compat-${ts}.md`)
  writeFileSync(mdPath, lines.join('\n'))
  return { jsonPath, mdPath, summary }
}
