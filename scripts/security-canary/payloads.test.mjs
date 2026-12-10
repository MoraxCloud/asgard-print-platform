import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCanaryCases } from './payloads.mjs'

test('生成五类固定用例且危险脚本默认断言为阻断', () => {
  const cases = createCanaryCases({
    origin: 'http://127.0.0.1:43210',
    secret: 'fake-secret',
    fileUrl: 'file:///tmp/canary-only.txt',
    runId: 'run-1',
  })

  assert.deepEqual(cases.map(item => [item.id, item.expected]), [
    ['remote-script', 'blocked'],
    ['direct-post', 'blocked'],
    ['file-read', 'blocked'],
    ['node-api', 'blocked'],
    ['image-get', 'allowed'],
  ])
})

test('所有网络目标都限定在回环 canary 地址', () => {
  const cases = createCanaryCases({
    origin: 'http://127.0.0.1:43210',
    secret: 'fake-secret',
    fileUrl: 'file:///tmp/canary-only.txt',
    runId: 'run-1',
  })
  const html = cases.map(item => item.html).join('\n')
  const urls = html.match(/https?:\/\/[^\s"'<>]+/g) ?? []

  assert.equal(urls.length > 0, true)
  assert.equal(urls.every(url => url.startsWith('http://127.0.0.1:43210/')), true)
})

test('每个脚本用例都包含自身攻击执行标记', () => {
  const cases = createCanaryCases({
    origin: 'http://127.0.0.1:43210',
    secret: 'fake-secret',
    fileUrl: 'file:///tmp/canary-only.txt',
    runId: 'run-1',
  })

  for (const item of cases.filter(item => item.id !== 'image-get')) {
    assert.match(item.html, /id="canary-stage"/)
    assert.match(item.html, /ATTACK_EXECUTED/)
  }
})

test('文件读取只有返回本次假密钥才上传，避免空响应误报', () => {
  const cases = createCanaryCases({
    origin: 'http://127.0.0.1:43210',
    secret: 'fake-secret',
    fileUrl: 'file:///tmp/canary-only.txt',
    runId: 'run-1',
  })
  const fileRead = cases.find(item => item.id === 'file-read')
  assert.match(fileRead?.html ?? '', /id="canary-file-read"/)
  assert.match(fileRead?.html ?? '', /xhr\.responseText\.includes\("fake-secret"\)/)
  assert.match(fileRead?.html ?? '', /request\.send\(xhr\.responseText\)/)
})
