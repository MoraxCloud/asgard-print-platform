import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/**
 * 从 core 的共享样式源派生本包（canvas）的 Shadow DOM 样式表。
 *
 * 唯一真源：packages/core/src/styles/theme.css（:root 令牌）与 designer.css（规则）。
 * 本脚本补两层：:host 块级基线；把 :root 令牌同时写到 :host 与 .designer-container，
 * 保证浮层（挂 shadow root）与容器子树解析到同一批变量。
 */
const THEME_CSS = fileURLToPath(new URL('../../../packages/core/src/styles/theme.css', import.meta.url))
const SHARED_CSS = fileURLToPath(new URL('../../../packages/core/src/styles/designer.css', import.meta.url))
const CANVAS_CSS = fileURLToPath(new URL('../../../packages/print-canvas/dist/canvas.css', import.meta.url))
const OUT_DIR = fileURLToPath(new URL('../src/styles/', import.meta.url))
const OUT = `${OUT_DIR}designer.css`

const shared = readFileSync(SHARED_CSS, 'utf8')
const theme = readFileSync(THEME_CSS, 'utf8')
const rootBlock = theme.match(/:root\s*\{([\s\S]*?)\}/)
if (!rootBlock) {
  console.error('[gen-styles] theme.css 缺少 :root 令牌块')
  process.exit(1)
}

/** 自定义元素默认 display:inline，宿主不给块级+高度的话设计器 flex 布局整体塌陷。 */
const hostBaseline = `/* 由 scripts/gen-styles.mjs 从 core 共享样式源派生，请勿手改；改样式请改 core/src/styles/designer.css */
/* 只补自定义元素必需的块级基线，其余一概不加：
   · 排版（字体/字号/行高/颜色）不声明——Vue 3 轨侧同样从宿主页继承，写在这里会穿透到 .print-element 改变行高度量；
   · box-sizing 不 blanket 继承——Vue 3 轨各控件按需自带 box-sizing，全局 border-box 会让 padding/border 少算一圈（右键菜单曾差 12px）。 */
:host {
  display: block;
  width: 100%;
  height: 100%;
}
`

const tokenBody = rootBlock[1].trim()
const tokenBlocks = `
/* 由 scripts/gen-styles.mjs 从 core/src/styles/theme.css 派生，请勿手改 */
:host {
${tokenBody}
}

.designer-container {
${tokenBody}
}
`

/** 漂移检测：Vue 3 轨已构建时，检查其规则选择器是否仍被共享源覆盖（只报告，不阻断） */
if (process.argv.includes('--check')) {
  if (!existsSync(CANVAS_CSS)) {
    console.log('[gen-styles] 漂移检测：canvas 未构建，跳过（共享源不依赖它）')
  } else {
    const unscoped = readFileSync(CANVAS_CSS, 'utf8').replace(/\[data-v-[0-9a-f]{6,10}\]/g, '')
    const keys = [...unscoped.matchAll(/(?:^|\})\s*([^{}]+)\{/g)]
      .map(m => m[1].trim().split(',')[0].trim())
      .filter(s => s && !s.startsWith('@') && !s.startsWith(':root'))
    const missed = [...new Set(keys)].filter(s => !shared.includes(s))
    console.log(`[gen-styles] 漂移检测：canvas ${keys.length} 个选择器，共享源未覆盖 ${missed.length} 个`)
    if (missed.length) console.warn('[gen-styles] 可能漂移的选择器：', missed.slice(0, 12).join(' | '))
  }
}

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(OUT, `${hostBaseline}${tokenBlocks}${shared}`, 'utf8')

const bytes = Buffer.byteLength(`${hostBaseline}${tokenBlocks}${shared}`, 'utf8')
const rules = (shared.match(/\{/g) || []).length
console.log(`[gen-styles] 已派生 src/styles/designer.css：${rules} 条规则 / ${(bytes / 1024).toFixed(1)} kB`)
