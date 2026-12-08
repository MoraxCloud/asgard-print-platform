import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(import.meta.dirname, '../../..')
const UNIT_SYSTEM = resolve(import.meta.dirname, 'unit-system.ts')
const SOURCE_ROOTS = ['packages', 'services', 'clients', 'marketplace/plugins']
const SKIP_DIRS = new Set(['dist', 'out', 'node_modules', 'coverage', '__tests__'])
const DEFINITION = /(?:const|let|var)\s+(?:PX_PER_MM|MM_PER_PX|PT_PER_MM|MM_PER_PT|MM_PER_INCH|PX_PER_INCH|PT_PER_INCH|MICROMETERS_PER_MM|MICROMETERS_PER_INCH)\s*=/
const DIRECT_FORMULA = /(?:\b96\s*\/\s*25\.4\b|\b25\.4\s*\/\s*96\b|\b72\s*\/\s*25\.4\b|\b25\.4\s*\/\s*72\b|\b1\s*\/\s*25\.4\b)/

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...sourceFiles(join(dir, entry.name)))
      continue
    }
    if (!/\.(?:ts|js|mjs)$/.test(entry.name)) continue
    if (/\.(?:test|spec)\.(?:ts|js|mjs)$/.test(entry.name)) continue
    files.push(join(dir, entry.name))
  }
  return files
}

describe('单位系统使用约束', () => {
  it('生产代码只在 unit-system.ts 定义物理单位常量或直接公式', () => {
    const violations: string[] = []
    for (const root of SOURCE_ROOTS) {
      for (const file of sourceFiles(resolve(REPO_ROOT, root))) {
        if (file === UNIT_SYSTEM) continue
        const lines = readFileSync(file, 'utf8').split(/\r?\n/)
        lines.forEach((line, index) => {
          const code = line.replace(/\/\/.*$/, '').trim()
          if (!code || code.startsWith('*')) return
          if (!DEFINITION.test(code) && !DIRECT_FORMULA.test(code)) return
          violations.push(`${relative(REPO_ROOT, file)}:${index + 1}`)
        })
      }
    }
    expect(violations).toEqual([])
  })
})
