// 为每个示例生成独立入口，让静态托管上的 `<base>/<示例 id>/` 返回 200 而不是 404。
// 用法：node demos/scripts/gen-sample-entries.mjs <appDir> <srcIndexHtml> <outDir> [--rewrite-relative]
//   vite 宿主（构建后）：node ../../scripts/gen-sample-entries.mjs . dist/index.html dist
//   jQuery（Pages 组装）：node demos/scripts/gen-sample-entries.mjs demos/apps/jquery \
//     demos/apps/jquery/index.html site/canvas/jquery --rewrite-relative
// --rewrite-relative 把入口里的 "./" 相对引用改成 "../"，供入口位于下一级子目录的静态形态使用。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [appDir, srcIndexHtml, outDir, flag] = process.argv.slice(2)
if (!appDir || !srcIndexHtml || !outDir) {
  console.error('用法：node gen-sample-entries.mjs <appDir> <srcIndexHtml> <outDir> [--rewrite-relative]')
  process.exit(1)
}

const rewriteRelative = flag === '--rewrite-relative'
const appRoot = resolve(appDir)

async function loadSamples(rel) {
  const url = pathToFileURL(join(appRoot, rel)).href
  try {
    const mod = await import(url)
    return [...(mod.SAMPLES ?? []), ...(mod.CHART_SAMPLES ?? [])]
  } catch {
    return []
  }
}

const samples = [...await loadSamples('src/templates.js'), ...await loadSamples('src/templates-chart.js')]
const ids = [...new Set(samples.map(sample => sample.id).filter(Boolean))]
if (!ids.length) {
  console.error(`未从 ${appDir}/src/templates.js 读到任何示例 id`)
  process.exit(1)
}

const html = readFileSync(resolve(srcIndexHtml), 'utf8')
const out = resolve(outDir)
for (const id of ids) {
  const dir = join(out, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), rewriteRelative ? html.replaceAll('"./', '"../') : html, 'utf8')
}
console.log(`[gen-sample-entries] ${ids.length} 个入口已写入 ${out}`)
