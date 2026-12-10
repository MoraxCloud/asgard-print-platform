import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuiteEnv, selectTargets } from './security-canary.mjs'

test('默认按服务端再到客户端运行', () => {
  assert.deepEqual(selectTargets([]), ['render', 'client'])
})

test('只运行明确选择的端并去重', () => {
  assert.deepEqual(selectTargets(['client', 'client']), ['client'])
  assert.deepEqual(selectTargets(['render']), ['render'])
})

test('拒绝未知测试端', () => {
  assert.throws(() => selectTargets(['external']), /未知 canary 测试端/)
  assert.throws(() => selectTargets(['toString']), /未知 canary 测试端/)
})

test('每个测试端使用独立事件命名空间', () => {
  const base = { WORM_CANARY_ORIGIN: 'http://127.0.0.1:1234' }
  const render = createSuiteEnv(base, 'run-1', 'render')
  const client = createSuiteEnv(base, 'run-1', 'client')
  assert.equal(render.WORM_CANARY_RUN_ID, 'run-1-render')
  assert.equal(client.WORM_CANARY_RUN_ID, 'run-1-client')
  assert.notEqual(render.WORM_CANARY_RUN_ID, client.WORM_CANARY_RUN_ID)
})
