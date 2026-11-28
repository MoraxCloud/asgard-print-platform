import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { DEFAULTS, loadConfig } from './config.mjs'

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
  const upstreamBaseUrl = options.upstreamBaseUrl ?? DEFAULTS.baseUrl
  const apiKey = options.apiKey ?? ''
  const model = options.model
  const allowedOrigins = options.allowedOrigins ?? DEFAULTS.allowedOrigins
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULTS.maxBodyBytes
  const streamTimeoutMs = options.streamTimeoutMs ?? DEFAULTS.streamTimeoutMs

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
    if (isChat && model) {
      try {
        const payload = JSON.parse(body.toString('utf8'))
        payload.model = model
        body = Buffer.from(JSON.stringify(payload))
      } catch {
        sendJson(res, 400, { error: { message: '请求体不是合法 JSON', type: 'invalid_request' } })
        return
      }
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
  let config
  try {
    config = await loadConfig()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  const server = createProxyServer({
    apiKey: config.apiKey,
    upstreamBaseUrl: config.baseUrl,
    model: config.model,
    allowedOrigins: config.allowedOrigins,
    maxBodyBytes: config.maxBodyBytes,
    streamTimeoutMs: config.streamTimeoutMs,
  })
  server.listen(config.port, config.host, () => {
    console.log(`DeepSeek 兼容代理已启动：http://${config.host}:${config.port}/v1（模型 ${config.model}）`)
  })
}
