import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleIdFromPath, buildSampleUrl } from './sample-url.js'

const IDS = ['purchase-receipt', 'weight-label']

test('根路径与宿主目录不命中示例 id', () => {
  assert.equal(sampleIdFromPath('/', IDS), null)
  assert.equal(sampleIdFromPath('/worm-print-platform/canvas/vue3/', IDS), null)
  assert.equal(sampleIdFromPath('/canvas/vue3/index.html', IDS), null)
})

test('尾斜杠与不带尾斜杠都命中', () => {
  assert.equal(sampleIdFromPath('/purchase-receipt/', IDS), 'purchase-receipt')
  assert.equal(sampleIdFromPath('/canvas/vue3/weight-label', IDS), 'weight-label')
})

test('入口文件名之后的示例 id 也能命中', () => {
  assert.equal(sampleIdFromPath('/canvas/vue3/purchase-receipt/index.html', IDS), 'purchase-receipt')
})

test('URL 编码的 id 能命中', () => {
  assert.equal(sampleIdFromPath('/%E8%B4%AD%E4%B9%B0/', ['购买']), '购买')
})

test('未命中返回 null', () => {
  assert.equal(sampleIdFromPath('/canvas/vue3/unknown/', IDS), null)
})

test('宿主基址拼出 id 子路径', () => {
  assert.equal(buildSampleUrl('/', 'purchase-receipt'), '/purchase-receipt/')
  assert.equal(buildSampleUrl('/canvas/vue3/', 'weight-label'), '/canvas/vue3/weight-label/')
})

test('基址缺尾斜杠时补齐且不重复斜杠', () => {
  assert.equal(buildSampleUrl('/canvas/vue3', 'purchase-receipt'), '/canvas/vue3/purchase-receipt/')
  assert.equal(buildSampleUrl('', 'purchase-receipt'), '/purchase-receipt/')
})
