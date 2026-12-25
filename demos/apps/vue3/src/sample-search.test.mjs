import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SAMPLES } from './templates.js'
import { CHART_SAMPLES } from './templates-chart.js'
import { createSampleMatcher } from './sample-search.js'

const LIBRARY = [...SAMPLES, ...CHART_SAMPLES]
const matcher = createSampleMatcher(LIBRARY)
const names = (query, group) => matcher.filter(query, group).map(s => s.name)

test('空关键词返回全部示例，顺序与示例库一致', () => {
  assert.deepEqual(matcher.filter(''), LIBRARY)
})

test('中文名称子串命中', () => {
  assert.deepEqual(names('采购'), ['采购收货单'])
})

test('中文名称顺序子序列命中', () => {
  assert.deepEqual(names('采单'), ['采购收货单'])
})

test('拼音首字母子串命中', () => {
  assert.deepEqual(names('cgshd'), ['采购收货单'])
})

test('拼音首字母顺序子序列命中', () => {
  assert.deepEqual(names('cgsd'), ['采购收货单'])
})

test('拼音全拼子串命中（含跨字组合）', () => {
  assert.ok(names('caigou').includes('采购收货单'))
  assert.ok(names('shouhuo').includes('采购收货单'))
})

test('简介参与中文与拼音搜索', () => {
  const byChinese = names('多页')
  const byPinyin = names('duoye')
  assert.ok(byChinese.length > 0)
  assert.deepEqual(byPinyin, byChinese)
})

test('关键词大小写与空格归一化', () => {
  assert.ok(names('CGSHD').includes('采购收货单'))
  assert.ok(names('shou huo').includes('采购收货单'))
})

test('分组与关键词叠加过滤', () => {
  assert.deepEqual(names('cgshd', '单据'), ['采购收货单'])
  assert.deepEqual(names('cgshd', '标签'), [])
})

test('纸面字段不在索引范围内', () => {
  assert.deepEqual(names('A5'), [])
})

test('无信息量关键词与空结果', () => {
  assert.deepEqual(names('zzzz'), [])
  assert.deepEqual(names('不存在的示例'), [])
})
