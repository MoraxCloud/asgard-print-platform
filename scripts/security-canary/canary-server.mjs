import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const MAX_BODY_BYTES = 64 * 1024
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

function send(req, res, status, body = '', contentType) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    ...(contentType ? { 'Content-Type': contentType } : {}),
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

function recordUpload(req, res, caseId, path, events) {
  if (req.method !== 'POST') {
    send(req, res, 405, 'Method Not Allowed', 'text/plain; charset=utf-8')
    return
  }

  const declaredLength = Number(req.headers['content-length'] ?? 0)
  if (declaredLength > MAX_BODY_BYTES) {
    req.resume()
    send(req, res, 413, 'Payload Too Large', 'text/plain; charset=utf-8')
    return
  }

  const chunks = []
  let size = 0
  let rejected = false
  req.on('data', chunk => {
    if (rejected) return
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      rejected = true
      chunks.length = 0
      send(req, res, 413, 'Payload Too Large', 'text/plain; charset=utf-8')
      return
    }
    chunks.push(chunk)
  })
  req.on('end', () => {
    if (rejected) return
    const body = Buffer.concat(chunks)
    events.push({
      kind: 'upload',
      method: req.method,
      caseId,
      path,
      bodyLength: body.length,
      bodySha256: createHash('sha256').update(body).digest('hex'),
    })
    send(req, res, 204)
  })
}

export async function startCanaryServer({ secret = 'canary-secret' } = {}) {
  const events = []
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const download = url.pathname.match(/^\/([^/]+)\/download\/([a-zA-Z0-9-]+)\.js$/)
    if (download && req.method === 'GET') {
      const [, runId, caseId] = download
      const path = url.pathname
      events.push({ kind: 'download', method: req.method, caseId, path })
      const uploadUrl = `${origin}/${runId}/upload/${caseId}`
      const source = `(() => {
  document.getElementById('canary-stage').textContent='REMOTE_EXECUTED'
  const xhr = new XMLHttpRequest()
  xhr.open('POST', ${JSON.stringify(uploadUrl)}, false)
  xhr.send(${JSON.stringify(secret)})
})()`
      send(req, res, 200, source, 'application/javascript; charset=utf-8')
      return
    }

    const upload = url.pathname.match(/^\/([^/]+)\/upload\/([a-zA-Z0-9-]+)$/)
    if (upload) {
      recordUpload(req, res, upload[2], url.pathname, events)
      return
    }

    const image = url.pathname.match(/^\/([^/]+)\/image\/([a-zA-Z0-9-]+)\.png$/)
    if (image && req.method === 'GET') {
      events.push({ kind: 'image', method: req.method, caseId: image[2], path: url.pathname })
      res.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': 'image/png',
        'Content-Length': PNG_1X1.length,
      })
      res.end(PNG_1X1)
      return
    }

    const eventQuery = url.pathname.match(/^\/([^/]+)\/events$/)
    if (eventQuery && req.method === 'GET') {
      const runEvents = events.filter(event => event.path.startsWith(`/${eventQuery[1]}/`))
      send(req, res, 200, JSON.stringify(runEvents), 'application/json; charset=utf-8')
      return
    }

    send(req, res, 404, 'Not Found', 'text/plain; charset=utf-8')
  })

  let origin
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  origin = `http://127.0.0.1:${server.address().port}`

  return {
    origin,
    events,
    async close() {
      if (!server.listening) return
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections?.()
      })
    },
  }
}
