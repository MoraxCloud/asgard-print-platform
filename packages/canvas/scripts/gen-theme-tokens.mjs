import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/**
 * 从 core 的 theme.css 的 .pd-theme-dark 块抽取暗色令牌表。
 * 暗色值由 <print-designer> 的 theme 参数写成容器行内变量，必须是可直接落地的具体值。
 */
const THEME = fileURLToPath(new URL('../../../packages/core/src/styles/theme.css', import.meta.url))
const OUT = fileURLToPath(new URL('../src/dark-theme-tokens.ts', import.meta.url))

const css = readFileSync(THEME, 'utf8')
const block = css.match(/\.pd-theme-dark\s*\{([\s\S]*?)\}/)
if (!block) {
  console.error('[gen-theme-tokens] theme.css 缺少 .pd-theme-dark 块')
  process.exit(1)
}
const entries = [...block[1].matchAll(/(--pd-[a-z0-9-]+)\s*:\s*([^;]+);/g)]
  .map(m => [m[1], m[2].trim()])
if (!entries.length) {
  console.error('[gen-theme-tokens] .pd-theme-dark 块内没有令牌')
  process.exit(1)
}
const body = entries.map(([key, value]) => `  '${key}': '${value.replace(/'/g, "\\'")}',`).join('\n')
writeFileSync(
  OUT,
  `/* 由 scripts/gen-theme-tokens.mjs 从 core/src/styles/theme.css 的 .pd-theme-dark 抽取，请勿手改。 */\n` +
    `import type { PrintDesignerThemeToken } from './host-contract'\n\n` +
    `export const DARK_THEME_TOKENS: Partial<Record<PrintDesignerThemeToken, string>> = {\n${body}\n}\n`,
  'utf8',
)
console.log(`[gen-theme-tokens] 已生成 src/dark-theme-tokens.ts：${entries.length} 项`)
