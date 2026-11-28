import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createProxyServer } from './server.mjs'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  return `http://127.0.0.1:${port}`
}

async function close(server) {
  server.closeAllConnections?.()
  await new Promise(resolve => server.close(resolve))
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

describe('OpenAI 兼容代理', () => {
  it('转发 chat completions 并注入上游密钥', async () => {
    let received
    const upstream = createServer(async (req, res) => {
      received = {
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        body: await readBody(req),
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'chatcmpl-test', choices: [{ message: { role: 'assistant', content: '好的' } }] }))
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      allowedOrigins: ['http://localhost:9331'],
    })
    const proxyUrl = await listen(proxy)

    try {
      const payload = { model: 'demo-model', messages: [{ role: 'user', content: '修改标题' }], stream: false }
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:9331' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()

      assert.equal(response.status, 200)
      assert.equal(result.choices[0].message.content, '好的')
      assert.deepEqual(received, {
        method: 'POST',
        url: '/v1/chat/completions',
        authorization: 'Bearer server-secret',
        body: JSON.stringify(payload),
      })
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('GET /v1/models 保持标准路径和响应', async () => {
    const upstream = createServer((req, res) => {
      assert.equal(req.url, '/v1/models')
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'demo-model', object: 'model' }] }))
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({ upstreamBaseUrl: `${upstreamUrl}/v1`, apiKey: 'server-secret' })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/models`)
      const result = await response.json()
      assert.equal(response.status, 200)
      assert.equal(result.data[0].id, 'demo-model')
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('SSE 响应逐块透传且不改写事件内容', async () => {
    const events = [
      'data: {"id":"chatcmpl-test","choices":[{"delta":{"content":"你"}}]}\n\n',
      'data: {"id":"chatcmpl-test","choices":[{"delta":{"content":"好"}}]}\n\n',
      'data: [DONE]\n\n',
    ]
    const upstream = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      for (const event of events) res.write(event)
      res.end()
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({ upstreamBaseUrl: `${upstreamUrl}/v1`, apiKey: 'server-secret' })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'demo-model', messages: [], stream: true }),
      })
      const text = await response.text()
      assert.equal(response.status, 200)
      assert.match(response.headers.get('content-type'), /^text\/event-stream/)
      assert.equal(text, events.join(''))
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('拒绝未授权的浏览器来源且不访问上游', async () => {
    let upstreamCalls = 0
    const upstream = createServer((_req, res) => {
      upstreamCalls += 1
      res.end('{}')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      allowedOrigins: ['http://localhost:9331'],
    })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/models`, { headers: { origin: 'http://evil.example' } })
      assert.equal(response.status, 403)
      assert.equal(upstreamCalls, 0)
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('保留上游错误状态和响应体', async () => {
    const upstream = createServer((_req, res) => {
      res.writeHead(429, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'rate limited', type: 'rate_limit_error' } }))
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({ upstreamBaseUrl: `${upstreamUrl}/v1`, apiKey: 'server-secret' })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/models`)
      assert.equal(response.status, 429)
      assert.deepEqual(await response.json(), { error: { message: 'rate limited', type: 'rate_limit_error' } })
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('超过体积限制的请求返回 413', async () => {
    let upstreamCalls = 0
    const upstream = createServer((_req, res) => {
      upstreamCalls += 1
      res.end('{}')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      maxBodyBytes: 1024,
    })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'x'.repeat(2048) }] }),
      })
      assert.equal(response.status, 413)
      assert.equal(upstreamCalls, 0)
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('上游流中途断开时客户端收到中断错误', async () => {
    const upstream = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'content-length': '1000' })
      res.write('data: {"choices":[]}\n\n')
      setTimeout(() => res.destroy(), 20)
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({ upstreamBaseUrl: `${upstreamUrl}/v1`, apiKey: 'server-secret' })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      })
      await assert.rejects(response.text())
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('SSE 超过总时限后中止上游流', async () => {
    const upstream = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: {"choices":[]}\n\n')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      streamTimeoutMs: 50,
    })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
        signal: AbortSignal.timeout(2000),
      })
      await assert.rejects(response.text())
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('把请求模型改写为配置模型且保留其他字段', async () => {
    let receivedBody
    const upstream = createServer(async (req, res) => {
      receivedBody = await readBody(req)
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      model: 'deepseek-flash',
    })
    const proxyUrl = await listen(proxy)

    try {
      const payload = {
        model: 'gpt-4.1-mini',
        messages: [{ role: 'user', content: '修改标题' }],
        stream: false,
        temperature: 0.2,
      }
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      assert.equal(response.status, 200)
      const got = JSON.parse(receivedBody)
      assert.equal(got.model, 'deepseek-flash')
      assert.deepEqual({ ...got, model: payload.model }, payload)
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('请求体缺少 model 字段时仍改写为配置模型', async () => {
    let receivedBody
    const upstream = createServer(async (req, res) => {
      receivedBody = await readBody(req)
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      model: 'deepseek-flash',
    })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [], stream: false }),
      })
      assert.equal(response.status, 200)
      assert.equal(JSON.parse(receivedBody).model, 'deepseek-flash')
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('非法 JSON 请求体返回 400 且不访问上游', async () => {
    let upstreamCalls = 0
    const upstream = createServer((_req, res) => {
      upstreamCalls += 1
      res.end('{}')
    })
    const upstreamUrl = await listen(upstream)
    const proxy = createProxyServer({
      upstreamBaseUrl: `${upstreamUrl}/v1`,
      apiKey: 'server-secret',
      model: 'deepseek-flash',
    })
    const proxyUrl = await listen(proxy)

    try {
      const response = await fetch(`${proxyUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      })
      assert.equal(response.status, 400)
      assert.equal(upstreamCalls, 0)
    } finally {
      await close(proxy)
      await close(upstream)
    }
  })

  it('读取本地配置并合并默认值', async () => {
    const { loadConfig } = await import('./config.mjs')
    const dir = await mkdtemp(join(tmpdir(), 'ai-proxy-'))
    const configPath = join(dir, 'config.json')
    await writeFile(configPath, JSON.stringify({ apiKey: 'local-key', port: 9999 }))
    try {
      const config = await loadConfig(configPath)
      assert.equal(config.apiKey, 'local-key')
      assert.equal(config.port, 9999)
      assert.equal(config.baseUrl, 'https://api.deepseek.com')
      assert.equal(config.model, 'deepseek-flash')
      assert.deepEqual(config.allowedOrigins, ['http://localhost:9331', 'http://127.0.0.1:9331'])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('配置缺少或占位密钥时报错并提示 config.json', async () => {
    const { loadConfig } = await import('./config.mjs')
    const dir = await mkdtemp(join(tmpdir(), 'ai-proxy-'))
    const configPath = join(dir, 'config.json')
    try {
      await writeFile(configPath, JSON.stringify({ port: 8787 }))
      await assert.rejects(loadConfig(configPath), /config\.json/)
      await writeFile(configPath, JSON.stringify({ apiKey: 'replace-with-your-deepseek-key' }))
      await assert.rejects(loadConfig(configPath), /config\.json/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
