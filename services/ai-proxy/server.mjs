import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

const DEFAULT_ORIGINS = ['http://localhost:9331', 'http://127.0.0.1:9331']
const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(body)
}

async function readBody(req, maxBodyBytes) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      const error = new Error('请求体超过大小限制')
      error.statusCode = 413
      throw error
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function createProxyServer(options = {}) {
  const upstreamBaseUrl = options.upstreamBaseUrl ?? 'https://api.openai.com/v1'
  const apiKey = options.apiKey ?? ''
  const allowedOrigins = options.allowedOrigins ?? DEFAULT_ORIGINS
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES
  const streamTimeoutMs = options.streamTimeoutMs ?? 120000

  return createServer(async (req, res) => {
    const origin = req.headers.origin
    const originAllowed = !origin || allowedOrigins.includes(origin)
    if (originAllowed && origin) {
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'Origin')
    }

    if (!originAllowed) {
      sendJson(res, 403, { error: { message: '来源不在允许列表中', type: 'proxy_forbidden' } })
      return
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization, OpenAI-Organization, OpenAI-Project',
        'access-control-max-age': '600',
      })
      res.end()
      return
    }
    if (!apiKey) {
      sendJson(res, 500, { error: { message: '代理未配置上游密钥', type: 'proxy_config_error' } })
      return
    }

    const url = new URL(req.url ?? '/', 'http://localhost')
    const isModels = url.pathname === '/v1/models' && req.method === 'GET'
    const isChat = url.pathname === '/v1/chat/completions' && req.method === 'POST'
    if (!isModels && !isChat) {
      sendJson(res, 404, { error: { message: '不存在的 OpenAI 兼容接口', type: 'proxy_not_found' } })
      return
    }

    let body
    try {
      body = isChat ? await readBody(req, maxBodyBytes) : undefined
    } catch (error) {
      sendJson(res, error.statusCode ?? 400, {
        error: { message: error.message, type: error.statusCode === 413 ? 'payload_too_large' : 'invalid_request' },
      })
      return
    }

    const base = `${upstreamBaseUrl.replace(/\/+$/, '')}/`
    const upstreamPath = url.pathname.replace(/^\/v1\/?/, '')
    const upstreamUrl = new URL(`${upstreamPath}${url.search}`, base)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), streamTimeoutMs)
    req.on('aborted', () => controller.abort())
    res.on('close', () => {
      if (!res.writableEnded) controller.abort()
    })

    try {
      const upstream = await fetch(upstreamUrl, {
        method: req.method,
        headers: {
          accept: req.headers.accept ?? '*/*',
          authorization: `Bearer ${apiKey}`,
          ...(req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {}),
          ...(req.headers['openai-organization'] ? { 'openai-organization': req.headers['openai-organization'] } : {}),
          ...(req.headers['openai-project'] ? { 'openai-project': req.headers['openai-project'] } : {}),
        },
        body,
        signal: controller.signal,
      })
      const headers = {}
      for (const name of ['content-type', 'cache-control', 'x-request-id']) {
        const value = upstream.headers.get(name)
        if (value) headers[name] = value
      }
      res.writeHead(upstream.status, headers)
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res)
      else res.end()
    } catch {
      if (res.headersSent) {
        res.destroy()
        return
      }
      sendJson(res, 502, { error: { message: '上游模型服务不可用', type: 'proxy_upstream_error' } })
    } finally {
      clearTimeout(timer)
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    console.error('缺少 OPENAI_API_KEY 环境变量')
    process.exit(1)
  }
  const port = Number(process.env.PORT ?? 8787)
  const host = process.env.HOST ?? '127.0.0.1'
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS.join(','))
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  const server = createProxyServer({
    apiKey,
    upstreamBaseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    allowedOrigins,
  })
  server.listen(port, host, () => {
    console.log(`OpenAI 兼容代理已启动：http://${host}:${port}/v1`)
  })
}
