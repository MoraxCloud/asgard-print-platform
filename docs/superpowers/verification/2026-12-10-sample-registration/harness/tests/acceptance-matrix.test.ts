import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ACCEPTANCE_MATRIX, findMatrixEntry, summarizeMatrix } from '../src/acceptance-matrix.js'

const testsDir = fileURLToPath(new URL('.', import.meta.url))
const designText = readFileSync(fileURLToPath(new URL('../../working/design.md', import.meta.url)), 'utf8')
const sections = ['11.2', '11.3', '11.4', '11.5', '11.6'] as const

function bullets(section: string): string[] {
  const start = designText.indexOf(`### ${section}`)
  expect(start, section).toBeGreaterThanOrEqual(0)
  const next = designText.indexOf('\n### ', start + 4)
  const chunk = designText.slice(start, next === -1 ? undefined : next)
  return chunk.split('\n').filter(line => line.startsWith('- '))
}

describe('验收矩阵交叉检查（§11）', () => {
  it('矩阵逐条覆盖 §11.2–§11.6 的每个验收条目，不重不漏', () => {
    for (const section of sections) {
      const indices = ACCEPTANCE_MATRIX
        .filter(entry => entry.section === section)
        .map(entry => entry.bullet)
        .sort((a, b) => a - b)
      expect(indices, section).toEqual(bullets(section).map((_line, index) => index))
    }
  })

  it('标记 covered 的条目都有真实存在的测试文件', () => {
    const covered = ACCEPTANCE_MATRIX.filter(entry => entry.status === 'covered')
    expect(covered.length).toBeGreaterThan(0)
    for (const entry of covered) {
      expect(entry.evidence, `${entry.section}#${entry.bullet}`).toBeTruthy()
      const file = resolve(testsDir, entry.evidence as string)
      expect(existsSync(file), file).toBe(true)
      expect(readFileSync(file, 'utf8'), file).toContain('it(')
    }
  })

  it('未覆盖与手工条目必须写明原因', () => {
    for (const entry of ACCEPTANCE_MATRIX.filter(item => item.status !== 'covered')) {
      expect(entry.reason, `${entry.section}#${entry.bullet}`).toBeTruthy()
    }
  })

  it('汇总计数与当前验收状态一致', () => {
    expect(summarizeMatrix(ACCEPTANCE_MATRIX)).toEqual({ covered: 17, unverified: 8, manual: 3 })
  })

  it('不虚报未验证面：单元格契约已覆盖，MCP 与流式渲染分别有据', () => {
    expect(findMatrixEntry('11.4', 1)).toMatchObject({ status: 'covered', evidence: 'cell-contract.test.ts' })
    expect(findMatrixEntry('11.4', 2)?.status).toBe('unverified')
    expect(findMatrixEntry('11.5', 2)).toMatchObject({ status: 'covered', evidence: 'flow-render.test.ts' })
  })
})
