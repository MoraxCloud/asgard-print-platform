// 设计令牌契约：theme.css 为唯一真源；锁定齐备性、分层与浅/暗取值快照。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRINT_DESIGNER_THEME_TOKENS } from '../host-contract'
import { CANVAS_UNCHANGED_TOKENS } from '../theme-tokens'

const CSS = readFileSync(resolve(process.cwd(), '../core/src/styles/theme.css'), 'utf8')

function bodyOf(css: string, selector: string): string {
  const spaced = css.indexOf(`${selector} {`)
  const at = spaced >= 0 ? spaced : css.indexOf(`${selector}{`)
  if (at < 0) throw new Error(`缺少 ${selector} 块`)
  const open = css.indexOf('{', at)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

function selectorBody(selector: string): string {
  return bodyOf(CSS, selector)
}

function declarations(body: string): Map<string, string> {
  return new Map([...body.matchAll(/(--pd-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))
}

const light = declarations(selectorBody(':root'))
const dark = declarations(selectorBody('.pd-theme-dark'))

function resolveVar(name: string, seen: Set<string> = new Set()): string {
  if (seen.has(name)) throw new Error(`令牌循环引用：${name}`)
  seen.add(name)
  const value = light.get(name)
  if (value === undefined) throw new Error(`${name} 未在 theme.css 的 :root 定义`)
  return value.replace(/var\((--pd-[a-z0-9-]+)\)/g, (_, ref: string) => resolveVar(ref, seen))
}

const norm = (value: string) => value.replace(/\s+/g, '').toLowerCase()

// 迁移前浅色取值快照：重构 token 结构不得改变任何一项的最终取值。
const LIGHT_SNAPSHOT: Record<string, string> = {
  '--pd-bg': '#f3f5f9',
  '--pd-surface': '#ffffff',
  '--pd-field-bg': '#f4f6fa',
  '--pd-sidebar': '#ffffff',
  '--pd-sidebar-hover': '#f0f3f9',
  '--pd-canvas-bg': '#e6e9f0',
  '--pd-paper': '#ffffff',
  '--pd-accent': '#165dff',
  '--pd-accent-2': '#3d7bff',
  '--pd-accent-soft': 'rgba(22,93,255,.09)',
  '--pd-accent-secondary': '#f56c6c',
  '--pd-danger-soft': 'rgba(245,108,108,.1)',
  '--pd-ink-green': '#67c23a',
  '--pd-text': '#2a2e37',
  '--pd-text-muted': '#8b909c',
  '--pd-text-faint': '#b4b9c4',
  '--pd-border': '#d9dde6',
  '--pd-border-soft': '#e9ecf2',
  '--pd-input-bg': '#ffffff',
  '--pd-hover-tint': '#ecf5ff',
  '--pd-danger': '#e53e3e',
  '--pd-danger-bg': '#fef2f2',
  '--pd-danger-border': '#fecaca',
  '--pd-menu-text': '#333',
  '--pd-menu-hover': '#f5f7fa',
  '--pd-menu-border': '#dcdfe6',
  '--pd-menu-divider': '#ebeef5',
  '--pd-menu-muted': '#909399',
  '--pd-menu-disabled': '#c0c4cc',
  '--pd-scrollbar': 'rgba(23,32,60,.18)',
  '--pd-scrollbar-thumb': 'rgba(23,32,60,.16)',
  '--pd-scrollbar-thumb-hover': 'rgba(23,32,60,.3)',
  '--pd-help-field-bg': '#f0f9ff',
  '--pd-help-field-line': '#bae6fd',
  '--pd-help-field-ink': '#0369a1',
  '--pd-help-function-bg': '#f0fdf4',
  '--pd-help-function-line': '#bbf7d0',
  '--pd-help-function-ink': '#166534',
  '--pd-help-variable-bg': '#fefce8',
  '--pd-help-variable-line': '#fde68a',
  '--pd-help-variable-ink': '#854d0e',
  '--pd-help-conditional-bg': '#fdf2f8',
  '--pd-help-conditional-line': '#fbcfe8',
  '--pd-help-conditional-ink': '#9d174d',
  '--pd-handle': '#165dff',
  '--pd-ruler': '#9aa1af',
  '--pd-ruler-bg': '#f8f9fc',
  '--pd-ruler-cursor': '#165dff',
  '--pd-radius': '6px',
  '--pd-shadow-sm': '01px2pxrgba(23,32,60,.05)',
  '--pd-shadow-md': '02px8pxrgba(23,32,60,.06),010px28pxrgba(23,32,60,.07)',
  '--pd-shadow-paper': '0001pxrgba(23,32,60,.05),01px2pxrgba(23,32,60,.06),08px20pxrgba(23,32,60,.08),026px60pxrgba(23,32,60,.15)',
  '--pd-success': '#16a34a',
  '--pd-text-regular': '#606266',
  '--pd-fill-light': '#f5f7fa',
}

// 迁移前暗色预设快照：值必须逐项搬移，不允许顺手调色。
const DARK_SNAPSHOT: Record<string, string> = {
  '--pd-bg': '#181a20',
  '--pd-surface': '#1f2229',
  '--pd-field-bg': '#252830',
  '--pd-sidebar': '#1f2229',
  '--pd-sidebar-hover': '#2b2f39',
  '--pd-accent': '#4c8dff',
  '--pd-accent-2': '#6c9dff',
  '--pd-accent-soft': 'rgba(76,141,255,.16)',
  '--pd-accent-secondary': '#ff7a7a',
  '--pd-danger-soft': 'rgba(255,122,122,.14)',
  '--pd-ink-green': '#6cce5a',
  '--pd-text': '#e6e8ee',
  '--pd-text-muted': '#9aa0ad',
  '--pd-text-faint': '#6f7683',
  '--pd-text-regular': '#c9cdd8',
  '--pd-border': '#3a3f4b',
  '--pd-border-soft': '#2d323c',
  '--pd-input-bg': '#262a33',
  '--pd-hover-tint': 'rgba(76,141,255,.12)',
  '--pd-fill-light': '#2b2f39',
  '--pd-danger': '#ff6b6b',
  '--pd-danger-bg': '#3a2226',
  '--pd-danger-border': '#6b3535',
  '--pd-success': '#4ade80',
  '--pd-menu-text': '#d6d9e0',
  '--pd-menu-hover': '#2b2f39',
  '--pd-menu-border': '#3a3f4b',
  '--pd-menu-divider': '#2d323c',
  '--pd-menu-muted': '#8b91a0',
  '--pd-menu-disabled': '#555b68',
  '--pd-scrollbar': 'rgba(255,255,255,.18)',
  '--pd-scrollbar-thumb': 'rgba(255,255,255,.16)',
  '--pd-scrollbar-thumb-hover': 'rgba(255,255,255,.3)',
  '--pd-help-field-bg': '#16283a',
  '--pd-help-field-line': '#2c5870',
  '--pd-help-field-ink': '#7cc4f5',
  '--pd-help-function-bg': '#162e22',
  '--pd-help-function-line': '#2c5b3c',
  '--pd-help-function-ink': '#79d69a',
  '--pd-help-variable-bg': '#302c16',
  '--pd-help-variable-line': '#6b5d24',
  '--pd-help-variable-ink': '#d6b25e',
  '--pd-help-conditional-bg': '#301a28',
  '--pd-help-conditional-line': '#6b3454',
  '--pd-help-conditional-ink': '#e58ab5',
  '--pd-shadow-sm': '01px2pxrgba(0,0,0,.3)',
  '--pd-shadow-md': '02px8pxrgba(0,0,0,.4),010px28pxrgba(0,0,0,.5)',
}

const SPACING = ['--pd-space-0', '--pd-space-2', '--pd-space-4', '--pd-space-6', '--pd-space-8', '--pd-space-10', '--pd-space-12', '--pd-space-16', '--pd-space-20', '--pd-space-24']
const TYPE = [
  '--pd-font-size-caption', '--pd-font-size-hint', '--pd-font-size-body', '--pd-font-size-body-lg',
  '--pd-font-size-subhead', '--pd-font-size-title', '--pd-font-size-headline', '--pd-font-size-display',
  '--pd-line-height-none', '--pd-line-height-tight', '--pd-line-height-snug', '--pd-line-height-normal', '--pd-line-height-relaxed',
  '--pd-font-weight-regular', '--pd-font-weight-medium', '--pd-font-weight-semibold', '--pd-font-weight-bold',
]
const RADIUS = ['--pd-radius-sm', '--pd-radius-md', '--pd-radius-lg', '--pd-radius-pill', '--pd-radius-inset']
const MOTION = ['--pd-duration-fast', '--pd-duration-base', '--pd-duration-slow', '--pd-ease-standard', '--pd-ease-out']
const Z = ['--pd-z-base', '--pd-z-sticky', '--pd-z-dropdown', '--pd-z-popover', '--pd-z-overlay', '--pd-z-dialog', '--pd-z-toast', '--pd-z-tooltip']

describe('theme.css 单一真源', () => {
  it('55 项宿主契约令牌齐备，取值与迁移前快照一致', () => {
    for (const token of PRINT_DESIGNER_THEME_TOKENS) {
      expect(light.has(token), `${token} 未定义`).toBe(true)
      expect(norm(resolveVar(token)), `${token} 取值漂移`).toBe(LIGHT_SNAPSHOT[token])
    }
  })

  it('语义令牌只引用 primitive / 内部刻度，不再内联色值', () => {
    for (const token of PRINT_DESIGNER_THEME_TOKENS) {
      expect(light.get(token), token).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(|hsla?\(/i)
    }
  })

  it('暗色块 = 55 项 − 8 项画布保真令牌，取值与迁移前一致', () => {
    const keys = [...dark.keys()].sort()
    expect(keys).toHaveLength(PRINT_DESIGNER_THEME_TOKENS.length - CANVAS_UNCHANGED_TOKENS.length)
    expect(new Set([...keys, ...CANVAS_UNCHANGED_TOKENS])).toEqual(new Set(PRINT_DESIGNER_THEME_TOKENS))
    for (const token of keys) expect(norm(dark.get(token)!), token).toBe(DARK_SNAPSHOT[token])
  })

  it('七类内部刻度令牌齐备，旧间距索引已移除', () => {
    for (const token of [...SPACING, ...TYPE, ...RADIUS, ...MOTION, ...Z]) {
      expect(light.has(token), `${token} 未定义`).toBe(true)
    }
    expect(light.has('--pd-space-1')).toBe(false)
    expect(light.has('--pd-space-3')).toBe(false)
    expect(light.get('--pd-space-2')).toBe('2px')
  })
})

it('canvas 派生样式从 theme.css 同步 :host 与 .designer-container', () => {
  const derived = readFileSync(resolve(process.cwd(), 'src/styles/designer.css'), 'utf8')
  const merged = (pattern: RegExp) => new Map(
    [...derived.matchAll(pattern)].flatMap(m => [...declarations(m[1])]),
  )
  const host = merged(/:host\s*\{([\s\S]*?)\}/g)
  const container = merged(/\.designer-container\s*\{([\s\S]*?)\}/g)
  for (const [token, value] of light) {
    expect(host.get(token), `:host 缺少 ${token}`).toBe(value)
    expect(container.get(token), `.designer-container 缺少 ${token}`).toBe(value)
  }
  expect(derived).not.toMatch(/--pd-space-1\s*:/)
})
