#!/usr/bin/env node
// 表格兼容验收 harness 入口。
// 规范：testing/plans/table-compat.md  用法：node testing/harnesses/table-compat/src/cli.mjs [--update-baseline] [--keep-artifacts] [--core-module=<dist/index.js>]
// 退出码：0 全部通过（允许显式 SKIP）；1 断言失败；2 环境错误。
import { loadCore, loadContract, EnvironmentError } from './harness.mjs'
import { buildCases } from './corpus.mjs'
import { assertA1, assertA2, assertA3, assertA4, assertA5, assertA6, assertA7 } from './assert.mjs'
import { writeReport } from './report.mjs'

const ASSERTIONS = { A1: assertA1, A2: assertA2, A3: assertA3, A4: assertA4, A5: assertA5, A6: assertA6, A7: assertA7 }

export function parseCliArgs(argv) {
  const out = { updateBaseline: false, keepArtifacts: false, coreModule: undefined, suite: 'table' }
  for (const arg of argv) {
    if (arg === '--update-baseline') out.updateBaseline = true
    else if (arg === '--keep-artifacts') out.keepArtifacts = true
    else if (arg.startsWith('--core-module=')) out.coreModule = arg.slice('--core-module='.length)
    else if (arg.startsWith('--suite=')) {
      const suite = arg.slice('--suite='.length)
      if (!['table', 'designer', 'all'].includes(suite)) throw new EnvironmentError(`未知 suite：${suite}`)
      out.suite = suite
    }
    else if (arg === '-h' || arg === '--help') out.help = true
    else throw new EnvironmentError(`未知参数：${arg}`)
  }
  return out
}

const HELP = `用法：node testing/harnesses/table-compat/src/cli.mjs [选项]
  --update-baseline        用当前 core 模块重写 A1 基线（必须与 --core-module 指旧构建同时使用）
  --keep-artifacts         保留 out/ 中间产物
  --core-module=<path>     指定 core 的 dist/index.js（默认仓库内构建产物）
  --suite=<table|designer|all>  选择用例面（默认 table）
  -h, --help               显示帮助`

async function main(argv) {
  const args = parseCliArgs(argv)
  if (args.help) {
    console.log(HELP)
    return 0
  }
  if (args.updateBaseline && !args.coreModule) {
    throw new EnvironmentError('--update-baseline 必须配合 --core-module=<旧构建的 dist/index.js>，否则会用当前实现自证。')
  }
  const started = Date.now()
  const entries = []
  if (args.suite === 'designer' || args.suite === 'all') {
    const { runDesignerSuite, runDesignerExamplesSuite } = await import('./designer.mjs')
    const { chromium } = await import('playwright')
    const outcome = await runDesignerSuite({ chromium })
    entries.push({ group: 'D1', id: 'designer-nested', ...outcome })
    console.log(`${outcome.status.padEnd(4)} D1 designer-nested — ${outcome.detail}`)
    const examples = await runDesignerExamplesSuite({ chromium })
    for (const entry of examples) {
      entries.push(entry)
      console.log(`${entry.status.padEnd(4)} ${entry.group} ${entry.id} — ${entry.detail}`)
    }
  }
  if (args.suite === 'designer') {
    return finish(entries, args, argv, started)
  }
  const core = await loadCore(args.coreModule)
  const contract = await loadContract()
  const { cases } = buildCases()
  for (const c of cases) {
    const assertion = ASSERTIONS[c.group]
    if (!assertion) throw new EnvironmentError(`样例 ${c.id} 的判据 ${c.group} 未实现`)
    const context = { core, contract }
    const outcome = await assertion({ ...context, c, updateBaseline: args.updateBaseline && c.group === 'A1' })
    entries.push({ group: c.group, id: c.id, ...outcome })
    console.log(`${outcome.status.padEnd(4)} ${c.group} ${c.id} — ${outcome.detail}`)
  }
  return finish(entries, args, argv, started)
}

function finish(entries, args, argv, started) {
  const report = writeReport(entries, {
    command: `node testing/harnesses/table-compat/src/cli.mjs ${argv.join(' ')}`.trim(),
    coreModule: args.coreModule,
    durationMs: Date.now() - started,
  })
  console.log(`\n报告：${report.mdPath}`)
  return report.summary.fail > 0 ? 1 : 0
}

main(process.argv.slice(2))
  .then(code => process.exit(code))
  .catch(error => {
    console.error(error instanceof EnvironmentError ? `环境错误：${error.message}` : error)
    process.exit(2)
  })
