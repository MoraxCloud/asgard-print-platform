// A7（designer 档）：真实 Chromium 中挂载 <print-designer>，验证嵌套渲染、命中、mm 写回与撤销。
// 依赖已构建的 packages/canvas/dist（canvas.js + canvas.css）。
import { existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { ROOT, EnvironmentError } from './harness.mjs'

const DIST = resolve(ROOT, 'packages/canvas/dist')

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="/canvas.css">
<script src="/canvas.js"></script>
<script>WormPrintCanvas.registerAll()</script>
<style>html,body{margin:0;height:100%} print-designer{display:block;width:1200px;height:800px}</style>
</head><body><print-designer id="d"></print-designer></body></html>`

function serve() {
  const server = createServer(async (req, res) => {
    try {
      if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(PAGE)
        return
      }
      const file = resolve(DIST, req.url.slice(1))
      if (!file.startsWith(DIST)) {
        res.writeHead(403).end()
        return
      }
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)))
}

const result = (status, detail, metrics = {}) => ({ status, detail, metrics })

/** 复用本机已安装的 Chromium/headless shell，避免强制 npx playwright install 下载。 */
function resolveChromium() {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_PATH ?? process.env.CHROMIUM_PATH
  if (explicit && existsSync(explicit)) return explicit
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? resolve(homedir(), 'Library/Caches/ms-playwright')
  if (existsSync(cache)) {
    const shells = readdirSync(cache).filter(name => name.startsWith('chromium_headless_shell-')).sort().reverse()
    for (const shell of shells) {
      for (const candidate of [
        resolve(cache, shell, 'chrome-headless-shell-mac-x64/chrome-headless-shell'),
        resolve(cache, shell, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'),
        resolve(cache, shell, 'chrome-headless-shell-linux64/chrome-headless-shell'),
      ]) {
        if (existsSync(candidate)) return candidate
      }
    }
  }
  for (const candidate of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

export async function runDesignerSuite({ chromium }) {
  if (!existsSync(resolve(DIST, 'canvas.js'))) {
    throw new EnvironmentError('缺少 packages/canvas/dist/canvas.js，请先运行 npm run build -w @worm-print-platform/canvas。')
  }
  const server = await serve()
  const url = `http://127.0.0.1:${server.address().port}/`
  const executablePath = resolveChromium()
  const browser = await chromium.launch(executablePath ? { executablePath } : {})
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    await page.goto(url)
    await page.evaluate(() => customElements.whenDefined('print-designer'))
    await page.waitForFunction(() => Boolean(document.querySelector('print-designer')?.store))

    const setup = await page.evaluate(async () => {
      const el = document.querySelector('print-designer')
      const store = el.store
      const l1 = store.addElement('layoutContainer', { left: 10, top: 10, width: 100, height: 50 })
      const l2 = store.addElement('loopContainer', { left: 12, top: 12, width: 90, height: 40 })
      const t1 = store.addElement('text', { left: 0, top: 0, width: 40, height: 8, formatter: 'x' })
      l1.options.children = [l2]
      l2.options.itemTemplate = [t1]
      store.templateData = { ...store.templateData, elements: [l1] }
      store.emit()
      await new Promise(r => requestAnimationFrame(() => r()))
      const nested = el.shadowRoot.querySelector(`[data-el-id="${t1.id}"]`)
      nested?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
      await new Promise(r => requestAnimationFrame(() => r()))
      return {
        ids: { l1: l1.id, l2: l2.id, t1: t1.id },
        nestedPath: nested?.getAttribute('data-element-path') ?? null,
        nestedSelection: store.nestedSelection,
        selectedIds: [...store.selectedIds],
      }
    })

    const metrics = { ...setup.ids, nestedPath: setup.nestedPath, selectedIds: setup.selectedIds }

    if (!setup.nestedPath) {
      return result('FAIL', '嵌套子元素未渲染出 [data-element-path]', metrics)
    }
    if (setup.nestedSelection?.steps?.at(-1)?.id !== setup.ids.t1) {
      return result('FAIL', 'mousedown 未写入 nestedSelection', metrics)
    }
    if (!setup.selectedIds.includes(setup.ids.l1)) {
      return result('FAIL', '根祖先不在 selectedIds', metrics)
    }

    const edit = await page.evaluate(async (path) => {
      const el = document.querySelector('print-designer')
      const store = el.store
      const before = JSON.parse(store.getTemplateJson())
      store.updateElementAtPath(path, { left: 25 })
      const moved = JSON.parse(store.getTemplateJson())
      store.undo()
      await new Promise(r => requestAnimationFrame(() => r()))
      const undone = JSON.parse(store.getTemplateJson())
      return {
        movedJsonHasLeft25: JSON.stringify(moved).includes('"left":25'),
        undoneJsonHasLeft25: JSON.stringify(undone).includes('"left":25'),
        beforeExists: Boolean(before),
      }
    }, setup.nestedSelection)

    metrics.edit = edit
    if (!edit.movedJsonHasLeft25) return result('FAIL', 'updateElementAtPath 未按 mm 写回 left', metrics)
    if (edit.undoneJsonHasLeft25) return result('FAIL', '撤销后 left 未恢复', metrics)
    if (errors.length) return result('FAIL', `页面错误：${errors.join('; ')}`, metrics)
    return result('PASS', '嵌套渲染/命中/mm 写回/撤销均通过', metrics)
  } finally {
    await browser.close()
    server.close()
  }
}
