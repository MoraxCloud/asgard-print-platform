import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { analyzeCss, diffCounts, SCAN_FILES } from './check-design-tokens.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const baseline = JSON.parse(readFileSync(new URL('./design-tokens.baseline.json', import.meta.url), 'utf8'))

test('新增裸色被识别', () => {
  const counts = analyzeCss('.a{color:#123456}.b{background:rgba(1, 2, 3, .5)}')
  assert.deepEqual([...counts.keys()].sort(), ['color:#123456', 'color:rgba(1,2,3,.5)'])
})

test('令牌、布局尺寸与媒体查询不误报', () => {
  const counts = analyzeCss('@media (max-width: 1200px){.a{color:var(--pd-text);width:244px;gap:var(--pd-space-8)}.b{min-width:225px}}')
  assert.equal(counts.size, 0)
})

test('令牌化属性上的裸尺寸被识别', () => {
  const counts = analyzeCss('.a{gap:6px;font-size:12px;transition:color .14s ease}')
  assert.deepEqual([...counts.keys()].sort(), ['size:font-size:12px', 'size:gap:6px', 'size:transition:color.14sease'])
})

test('仓库基线内无新增违规', () => {
  for (const file of SCAN_FILES) {
    const path = `${ROOT}${file}`
    assert.ok(existsSync(path), `缺少 ${file}`)
    const violations = diffCounts(analyzeCss(readFileSync(path, 'utf8')), baseline[file] ?? {})
    assert.deepEqual(violations, [], `${file} 出现新增裸值`)
  }
})
