/**
 * 把共享样式源随 core 一起发布：tsup 只产 JS/声明，designer.css / theme.css /
 * icon-manifest.json 需要单独复制进 dist，供 exports 子路径消费。
 * 另把 theme.css 的 :root / .pd-theme-dark 注入 dist designer.css，
 * 保证只引 designer.css 的存量宿主仍能拿到同名令牌。
 */
import { mkdirSync, readdirSync, copyFileSync, readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../src/styles', import.meta.url))
const OUT = fileURLToPath(new URL('../dist/styles', import.meta.url))

mkdirSync(OUT, { recursive: true })
const files = readdirSync(SRC)
for (const name of files) copyFileSync(join(SRC, name), join(OUT, name))

const theme = readFileSync(join(SRC, 'theme.css'), 'utf8')
const root = theme.match(/:root\s*\{([\s\S]*?)\}/)
if (!root) {
  console.error('[copy-styles] theme.css 缺少 :root 令牌块')
  process.exit(1)
}
const dark = theme.match(/\.pd-theme-dark\s*\{([\s\S]*?)\}/)
const blocks = `
/* 由 scripts/copy-styles.mjs 从 theme.css 注入，请勿手改 */
.designer-container {
${root[1].trim()}
}
${dark ? `
.pd-theme-dark {
${dark[1].trim()}
}
` : ''}`
appendFileSync(join(OUT, 'designer.css'), blocks)
console.log(`[copy-styles] 已随 core 发布共享样式源：${files.join(', ')}（并注入令牌块）`)
