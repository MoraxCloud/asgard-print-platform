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

const TEMPLATE_DIR = resolve(ROOT, 'demos/templates')

async function readTemplate(name) {
  return JSON.parse(await readFile(resolve(TEMPLATE_DIR, name), 'utf8'))
}

/** D2–D4：真实 Chromium 中加载 demos/templates 的容器示例，验证页数、嵌套路径与插值。 */
export async function runDesignerExamplesSuite({ chromium }) {
  if (!existsSync(resolve(DIST, 'canvas.js'))) {
    throw new EnvironmentError('缺少 packages/canvas/dist/canvas.js，请先运行 npm run build -w @worm-print-platform/canvas。')
  }
  const [onePageMulti, pagination, multipage] = await Promise.all([
    readTemplate('template-loop-page-multi.json'),
    readTemplate('template-container-pagination.json'),
    readTemplate('template-container-multipage.json'),
  ])
  const designData = [{
    title: '容器分页示例',
    subtitle: '容器嵌套演示',
    date: '2026-12-15',
    signer: '张三',
    company: '示例公司',
    items: ['甲', '乙', '丙', '丁', '戊', '己'].map((name, i) => ({ name, price: (i + 1) * 10 })),
    rows: Array.from({ length: 60 }, (_, i) => ({ seq: i + 1, name: `行${i + 1}`, count: i + 1, note: i % 2 ? '偶数行' : '奇数行' })),
    total: 60,
  }]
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

    const load = (template) => page.evaluate(async ({ template, designData }) => {
      const el = document.querySelector('print-designer')
      const frame = () => new Promise(r => requestAnimationFrame(() => r()))
      el.designData = designData
      el.loadTemplate(template)
      await frame(); await frame()
      const sr = el.shadowRoot
      const paths = [...sr.querySelectorAll('[data-element-path]')].map(n => n.getAttribute('data-element-path'))
      return {
        pages: el.store.pages.length,
        paths,
        text: sr.textContent ?? '',
        ids: [...sr.querySelectorAll('[data-el-id]')].map(n => n.getAttribute('data-el-id')),
      }
    }, { template, designData })

    const entries = []

    const multi = await load(onePageMulti)
    const multiLoop = multi.paths.filter(p => p.includes('.itemTemplate[')).length
    const multiLayout = multi.paths.filter(p => p.includes('.children[')).length
    const multiMetrics = { pages: multi.pages, itemTemplateChildren: multiLoop, layoutChildren: multiLayout }
    if (multi.pages !== 1) entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', `应只有 1 页，实际 ${multi.pages}`, multiMetrics) })
    else if (multiLoop !== 2 || multiLayout !== 6) entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', `嵌套路径数不符：itemTemplate ${multiLoop}/2，children ${multiLayout}/6`, multiMetrics) })
    else if (!multi.text.includes('{title}')) entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', '文本表达式未显示', multiMetrics) })
    else entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('PASS', '1 页内渲染循环项模板 2 个子元素与布局容器 6 个子元素，文本按设计态显示表达式', multiMetrics) })

    const paging = await load(pagination)
    const pagingMetrics = { pages: paging.pages, headerChild: paging.ids.includes('ex-hdr-title'), footerChild: paging.ids.includes('ex-ftr-company'), table: paging.ids.includes('ex-rows-table') }
    if (paging.pages !== 1) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', `单页模板设计器页数 ${paging.pages} ≠ 1`, pagingMetrics) })
    else if (!pagingMetrics.headerChild || !pagingMetrics.footerChild) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '页眉/页脚容器子元素未渲染', pagingMetrics) })
    else if (!pagingMetrics.table) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '表格元素未渲染', pagingMetrics) })
    else if (!paging.text.includes('{company}')) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '页脚文本表达式未显示', pagingMetrics) })
    else entries.push({ group: 'D3', id: 'designer-pagination', ...result('PASS', '页眉/页脚容器子元素与表格均渲染，页脚文本按设计态显示表达式', pagingMetrics) })

    const mp = await load(multipage)
    const perPage = []
    const roots = ['mp-cover-box', 'mp-list-loop', 'mp-grid-box']
    const expectedNested = [3, 2, 6]
    for (let i = 0; i < 3; i++) {
      const seen = await page.evaluate(async (index) => {
        const el = document.querySelector('print-designer')
        const frame = () => new Promise(r => requestAnimationFrame(() => r()))
        el.store.switchPage(index)
        await frame(); await frame()
        const sr = el.shadowRoot
        const paths = [...sr.querySelectorAll('[data-element-path]')].map(n => n.getAttribute('data-element-path'))
        const ids = [...sr.querySelectorAll('[data-el-id]')].map(n => n.getAttribute('data-el-id'))
        return { paths, ids, text: sr.textContent ?? '' }
      }, i)
      perPage.push({ page: i + 1, nested: seen.paths.filter(p => p.includes('.children[') || p.includes('.itemTemplate[')).length, hasRoot: seen.ids.includes(roots[i]) })
    }
    const mpMetrics = { pages: mp.pages, perPage }
    if (mp.pages !== 3) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', `多页模板页数 ${mp.pages} ≠ 3`, mpMetrics) })
    else if (perPage.some(p => !p.hasRoot)) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', '某页容器未渲染', mpMetrics) })
    else if (perPage.some((p, i) => p.nested !== expectedNested[i])) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', `各页嵌套子元素数不符：${perPage.map(p => p.nested).join('/')} ≠ ${expectedNested.join('/')}`, mpMetrics) })
    else entries.push({ group: 'D4', id: 'designer-multipage', ...result('PASS', '3 页均可切换，各页容器与 3/2/6 个嵌套子元素正确渲染', mpMetrics) })

    if (errors.length) {
      for (const entry of entries) if (entry.status === 'PASS') { entry.status = 'FAIL'; entry.detail = `页面错误：${errors.join('; ')}` }
    }
    return entries
  } finally {
    await browser.close()
    server.close()
  }
}
