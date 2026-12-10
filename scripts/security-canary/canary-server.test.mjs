import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, test } from 'node:test'
import { startCanaryServer } from './canary-server.mjs'

let server

before(async () => {
  server = await startCanaryServer({ secret: 'test-canary-secret' })
})

after(async () => {
  await server?.close()
})

test('只绑定回环地址并使用随机端口', () => {
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/)
})

test('远程脚本端点返回无害上传脚本并记录无请求头事件', async () => {
  const response = await fetch(`${server.origin}/run-1/download/remote-script.js`, {
    headers: { Authorization: 'must-not-be-recorded' },
  })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /javascript/)
  const source = await response.text()
  assert.match(source, /run-1\/upload\/remote-script/)
  assert.match(source, /test-canary-secret/)
  assert.match(source, /REMOTE_EXECUTED/)
  assert.deepEqual(server.events.at(-1), {
    kind: 'download',
    method: 'GET',
    caseId: 'remote-script',
    path: '/run-1/download/remote-script.js',
  })
  assert.doesNotMatch(JSON.stringify(server.events), /must-not-be-recorded|authorization/i)
})

test('上传端点只记录正文长度与摘要，不保存正文和请求头', async () => {
  const response = await fetch(`${server.origin}/run-1/upload/direct-post`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'X-Secret': 'must-not-be-recorded' },
    body: 'hello-canary',
  })
  assert.equal(response.status, 204)
  assert.deepEqual(server.events.at(-1), {
    kind: 'upload',
    method: 'POST',
    caseId: 'direct-post',
    path: '/run-1/upload/direct-post',
    bodyLength: 12,
    bodySha256: createHash('sha256').update('hello-canary').digest('hex'),
  })
  assert.doesNotMatch(JSON.stringify(server.events), /hello-canary|must-not-be-recorded|x-secret/i)
})

test('超大上传被拒绝且不进入事件表', async () => {
  const response = await fetch(`${server.origin}/run-1/upload/oversized`, {
    method: 'POST',
    body: 'x'.repeat(70 * 1024),
  })
  assert.equal(response.status, 413)
  assert.equal(server.events.some(event => event.caseId === 'oversized'), false)
})

test('图片端点返回固定 PNG 并记录资源请求', async () => {
  const response = await fetch(`${server.origin}/run-1/image/image-get.png`)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /image\/png/)
  const bytes = Buffer.from(await response.arrayBuffer())
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(server.events.at(-1).caseId, 'image-get')
})

test('事件查询端点只返回指定运行且已脱敏的事件', async () => {
  const response = await fetch(`${server.origin}/run-1/events`)
  assert.equal(response.status, 200)
  const events = await response.json()
  assert.equal(events.length > 0, true)
  assert.equal(events.every(event => event.path.startsWith('/run-1/')), true)
  assert.doesNotMatch(JSON.stringify(events), /hello-canary|must-not-be-recorded|authorization/i)
})
