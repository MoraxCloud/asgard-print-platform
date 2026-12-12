import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// 单位铁律：落到纸面或写进模板数据的尺寸/字号，一律 mm / pt，禁止 px。
// 边界：设计器自身的面板 UI 样式与 DOM 量测值不在纸面上，允许 px；
// 因此本守卫只扫「产出纸面样式或模板字段」的源码，放行纯 UI 文件。
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** 受铁律约束：渲染输出层、设计器数据模型、契约层、插件渲染器 */
const GUARDED_ROOTS = [
  'packages/core/src/render',
  'packages/core/src/designer',
  'packages/contract/src',
  'marketplace/plugins',
]

/** 纯 UI 文件：样式只作用于宿主界面，不产出纸面几何 */
const UI_ONLY = /(?:^|\/)(?:ui|styles?|theme)\.tsx?$|(?:^|\/)[^/]*\.css$/

const SKIP_DIRS = new Set(['dist', 'out', 'node_modules', 'coverage', '__tests__', 'locales', 'messages'])

/**
 * 已审定豁免项：每条都要写清「为何不落纸」，避免把铁律悄悄放宽。
 * 新增豁免必须在此登记，守卫不提供目录级放行。
 */
const REVIEWED_EXEMPTIONS: ReadonlyArray<{ file: string; line: number; reason: string }> = [
  { file: 'packages/core/src/render/css-builder.ts', line: 54, reason: '@media screen 内的预览阴影与页间距，打印时被抵消，不落纸' },
  { file: 'packages/core/src/render/css-builder.ts', line: 378, reason: '@media screen 内的预览阴影与页间距，打印时被抵消，不落纸' },
  { file: 'packages/core/src/designer/utils/clipboard.ts', line: 28, reason: '隐藏 textarea 的屏幕定位，纯 DOM 交互' },
  { file: 'packages/core/src/designer/utils/table-matrix.ts', line: 593, reason: '设计器拖拽时的幽灵边框，只用于界面提示' },
]

function isExempt(file: string, line: number): boolean {
  const rel = relative(REPO_ROOT, file).replaceAll('\\', '/')
  return REVIEWED_EXEMPTIONS.some((e) => e.file === rel && e.line === line)
}

/**
 * 匹配把 px 当单位写进值的写法：`12px`、`1.5px`、`${v}px`、`(px ...)`。
 * 只认出现在代码里的字面 px；注释整行与行尾注释先被剥掉。
 */
const PX_LITERAL = /(?<![\w$])(?:\$\{[^}]*\}|[\d.]+)\s*px(?![A-Za-z])/

/**
 * 逐行剥离注释。块注释跨行，用 inBlock 追踪状态，避免把 `* …260px…` 这类说明文字当成代码。
 * 返回 null 表示整行都是注释或空白。
 */
function stripComments(line: string, state: { inBlock: boolean }): string | null {
  let rest = line
  if (state.inBlock) {
    const end = rest.indexOf('*/')
    if (end === -1) return null
    rest = rest.slice(end + 2)
    state.inBlock = false
  }
  // JSDoc 续行（` * …`）不带 /* 开头，靠行首星号识别
  if (/^\s*\*(?!\/)/.test(rest)) return null
  rest = rest.replace(/\/\/.*$/, '')
  const open = rest.indexOf('/*')
  if (open !== -1) {
    const close = rest.indexOf('*/', open + 2)
    if (close === -1) {
      state.inBlock = true
      rest = rest.slice(0, open)
    } else {
      rest = rest.slice(0, open) + rest.slice(close + 2)
    }
  }
  return rest.trim() ? rest : null
}

function sourceFiles(dir: string, list: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) sourceFiles(join(dir, entry.name), list)
      continue
    }
    const name = entry.name
    if (!/\.(?:ts|js|mjs)$/.test(name)) continue
    if (/\.(?:test|spec)\.(?:ts|js|mjs)$/.test(name)) continue
    list.push(join(dir, name))
  }
  return list
}

describe('px 单位铁律（纸面与模板数据禁止 px）', () => {
  it('渲染/设计器模型/契约/插件源码不出现字面 px 单位', () => {
    const violations: string[] = []
    for (const root of GUARDED_ROOTS) {
      for (const file of sourceFiles(resolve(REPO_ROOT, root))) {
        if (UI_ONLY.test(relative(REPO_ROOT, file).replaceAll('\\', '/'))) continue
        const lines = readFileSync(file, 'utf8').split(/\r?\n/)
        const state = { inBlock: false }
        lines.forEach((line, index) => {
          const code = stripComments(line, state)
          if (!code || !PX_LITERAL.test(code)) return
          if (isExempt(file, index + 1)) return
          const where = `${relative(REPO_ROOT, file)}:${index + 1}`
          violations.push(`${where}  ${line.trim()}`)
        })
      }
    }
    expect(violations).toEqual([])
  })

  // 守卫若写得过宽会永远通过，用反向用例证明它确实能抓到 px
  it('能识别样式值与模板字段里的 px', () => {
    for (const code of [
      "font-size: 12px;",
      "border: 1px solid #ccc;",
      "padding: ${o.pad}px;",
      "width: 1.5px",
      "`left: ${v}px`",
    ]) {
      expect(PX_LITERAL.test(code), code).toBe(true)
    }
  })

  it('不误判 mm / pt 与非单位的 px 前缀词', () => {
    for (const code of [
      'font-size: 12pt;',
      'padding: 2mm 3mm;',
      'width: 37.0417mm;',
      'const tileWidthPx = 260',
      'viewBoxPx(1)',
      'mmToPx(10)',
    ]) {
      expect(PX_LITERAL.test(code), code).toBe(false)
    }
  })

  it('注释里的 px 说明文字不算违规', () => {
    const state = { inBlock: false }
    expect(stripComments('/** 1in = 96px */', state)).toBeNull()
    expect(stripComments(' * 默认 260×180 CSS px', state)).toBeNull()
    expect(stripComments('const a = 1 // 12px 是等价值', state)).toBe('const a = 1 ')
  })
})
