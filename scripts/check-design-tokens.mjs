#!/usr/bin/env node
/**
 * 设计令牌守卫：共享样式里新增裸色、或令牌化属性上新增裸尺寸即失败。
 * 存量由 scripts/design-tokens.baseline.json 计数白名单冻结，只允许在迁移批次用 --update 收紧。
 * 用法：node scripts/check-design-tokens.mjs [--update]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const SCAN_FILES = ['packages/core/src/styles/designer.css']
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BASELINE = fileURLToPath(new URL('./design-tokens.baseline.json', import.meta.url))

const TOKENIZED_PROPS = new Set([
  'gap', 'row-gap', 'column-gap',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-radius', 'font-size', 'line-height', 'letter-spacing',
  'box-shadow', 'text-shadow', 'transition', 'transition-duration', 'transition-delay',
  'font', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'outline', 'z-index',
])

// 长度/时长单位；`s` 需排在 `ms` 之后，且排除单位后紧跟字母的情况（如 `solid`）。
const SIZE = /\d+(?:\.\d+)?(?:px|ms|s|rem|em|%|vw|vh|vmin|vmax)(?![a-zA-Z])/

const norm = (value) => value.replace(/\s+/g, '').toLowerCase()

export function analyzeCss(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const counts = new Map()
  const add = (key) => counts.set(key, (counts.get(key) ?? 0) + 1)
  // 含嵌套括号（如 hsl(var(--picker-hue) 100% 50%)）的动态色由令牌驱动，不计入裸色。
  for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|hsla?\([^()]*\)/g)) {
    add(`color:${norm(m[0])}`)
  }
  for (const m of css.matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1]
    if (!TOKENIZED_PROPS.has(prop)) continue
    if (prop === 'z-index') {
      if (/^\s*-?\d+\s*$/.test(m[2])) add(`size:z-index:${norm(m[2])}`)
      continue
    }
    if (!SIZE.test(m[2])) continue
    add(`size:${prop}:${norm(m[2])}`)
  }
  return counts
}

export function diffCounts(actual, baseline) {
  const violations = []
  for (const [key, count] of actual) {
    const allowed = baseline[key] ?? 0
    if (count > allowed) violations.push({ key, count, allowed })
  }
  return violations.sort((a, b) => a.key.localeCompare(b.key))
}

function main() {
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {}
  const update = process.argv.includes('--update')
  const next = {}
  let total = 0
  for (const file of SCAN_FILES) {
    const counts = analyzeCss(readFileSync(`${ROOT}${file}`, 'utf8'))
    if (!update) {
      const violations = diffCounts(counts, baseline[file] ?? {})
      total += violations.length
      if (violations.length) {
        console.error(`[design-tokens] ${file} 新增 ${violations.length} 处裸值：`)
        for (const v of violations.slice(0, 20)) console.error(`  ${v.key}（基线 ${v.allowed}，当前 ${v.count}）`)
        if (violations.length > 20) console.error(`  …其余 ${violations.length - 20} 处省略`)
      }
    }
    next[file] = Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)))
  }
  if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    console.log(`[design-tokens] 基线已更新：${SCAN_FILES.join(', ')}`)
    return
  }
  if (total) {
    console.error('[design-tokens] 失败：新样式请使用 theme.css 中的令牌；确属例外请评审后更新基线。')
    process.exit(1)
  }
  console.log('[design-tokens] 通过：无新增裸色/裸尺寸')
}

if (process.argv[1]?.endsWith('check-design-tokens.mjs')) main()
