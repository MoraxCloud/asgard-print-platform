/**
 * export-lab 静态服务器：bundle / 字体 / 仓库白名单 + /__print/<name>.html 动态路由。
 * /__print/ 用内存注册回吐，保证浏览器打印轨与直接导出轨吃同一份 HTML 且同源解析 @font-face。
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { FONTS_DIR, REPO_ROOT } from '../../ofd-lab/src/corpus.mjs'

/** 最小合法 1x1 32bpp ICO：避免浏览器自动请求 /favicon.ico 得到 404 而污染 A5 console 判据。 */
const FAVICON_ICO = Buffer.from(
  '00000100010001010000010020003000000016000000280000000100000002000000010020000000000000000000000000000000000000000000000000000000000000000000',
  'hex',
)

const MIME_MAP = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

export function startLabServer({ bundleJs, harnessHtml }) {
  const printPages = new Map()
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0]
      if (urlPath === '/lab.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(harnessHtml)
        return
      }
      if (urlPath === '/lab-bundle.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' })
        res.end(bundleJs)
        return
      }
      if (urlPath === '/favicon.ico') {
        res.writeHead(200, { 'Content-Type': 'image/x-icon', 'Cache-Control': 'public, max-age=86400' })
        res.end(FAVICON_ICO)
        return
      }
      if (urlPath.startsWith('/__print/')) {
        const html = printPages.get(urlPath.slice('/__print/'.length))
        if (html === undefined) {
          res.writeHead(404)
          res.end(`Not Found: ${urlPath}`)
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(html)
        return
      }
      let filePath = ''
      if (urlPath.startsWith('/fonts/')) {
        filePath = resolve(FONTS_DIR, urlPath.slice('/fonts/'.length))
      } else {
        filePath = resolve(REPO_ROOT, urlPath.replace(/^\/+/, ''))
      }
      if (!filePath.startsWith(REPO_ROOT) || !existsSync(filePath)) {
        res.writeHead(404)
        res.end(`Not Found: ${urlPath}`)
        return
      }
      res.writeHead(200, {
        'Content-Type': MIME_MAP[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(readFileSync(filePath))
    })
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolveServer({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        registerPrintPage: (name, html) => printPages.set(name, html),
      })
    })
  })
}
