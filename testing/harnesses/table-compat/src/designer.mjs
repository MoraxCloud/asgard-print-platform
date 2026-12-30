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

    // D1：就地层级模型的真实交互路径——未进入作用域时深层点击钳制到顶层容器，
    // 逐层双击进入作用域后单击才选中目标子元素，再验证 mm 写回与撤销。
    const setup = await page.evaluate(async () => {
      const el = document.querySelector('print-designer')
      const store = el.store
      const frame = () => new Promise(r => requestAnimationFrame(() => r()))
      const l1 = store.addElement('cell', { left: 10, top: 10, width: 100, height: 50 })
      const l2 = store.addElement('cell', { left: 12, top: 12, width: 90, height: 40 })
      const t1 = store.addElement('text', { left: 0, top: 0, width: 40, height: 8, formatter: 'x' })
      l1.options.children = [l2]
      l2.options.children = [t1]
      store.templateData = { ...store.templateData, elements: [l1] }
      store.emit()
      await frame(); await frame()

      const deep = el.shadowRoot.querySelector(`[data-el-id="${t1.id}"]`)
      const nestedPath = deep?.getAttribute('data-element-path') ?? null
      deep?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
      await frame(); await frame()
      const clamped = {
        nestedSelection: store.nestedSelection,
        selectedIds: [...store.selectedIds],
      }

      // 逐层双击进入容器作用域：每次 mousedown + mouseup，等待重绘后再点下一层
      const drillInto = async (id) => {
        const node = el.shadowRoot.querySelector(`[data-el-id="${id}"]`)
        if (!node) return false
        for (let i = 0; i < 2; i++) {
          node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
          window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
          await frame(); await frame()
        }
        return true
      }
      const enteredL1 = await drillInto(l1.id)
      const enteredL2 = enteredL1 && await drillInto(l2.id)
      const leaf = el.shadowRoot.querySelector(`[data-el-id="${t1.id}"]`)
      leaf?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 5, clientY: 5 }))
      await frame(); await frame()
      return {
        ids: { l1: l1.id, l2: l2.id, t1: t1.id },
        nestedPath,
        clamped,
        enteredL1,
        enteredL2,
        nestedSelection: store.nestedSelection,
        selectedIds: [...store.selectedIds],
      }
    })

    const metrics = { ...setup.ids, nestedPath: setup.nestedPath, clamped: setup.clamped, selectedIds: setup.selectedIds }

    if (!setup.nestedPath) {
      return result('FAIL', '嵌套子元素未渲染出 [data-element-path]', metrics)
    }
    if (setup.clamped.nestedSelection !== null || !setup.clamped.selectedIds.includes(setup.ids.l1)) {
      return result('FAIL', '未进入作用域时深层点击未钳制到顶层容器', metrics)
    }
    if (!setup.enteredL1 || !setup.enteredL2) {
      return result('FAIL', '逐层双击未能进入嵌套容器作用域', metrics)
    }
    const lastStep = setup.nestedSelection?.steps?.at(-1)
    if (setup.nestedSelection?.rootId !== setup.ids.l1 || lastStep?.relation !== 'children' || lastStep?.id !== setup.ids.t1) {
      return result('FAIL', '进入作用域后单击深层节点未写入 nestedSelection', metrics)
    }
    if (!setup.selectedIds.includes(setup.ids.l1)) {
      return result('FAIL', '根祖先不在 selectedIds', metrics)
    }

    const edit = await page.evaluate(async (path) => {
      const el = document.querySelector('print-designer')
      const store = el.store
      const beforeLeft = store.resolvePath(path)?.element?.options?.left
      const ok = store.updateElementAtPath(path, { left: 25 })
      const movedLeft = store.resolvePath(path)?.element?.options?.left
      store.undo()
      await new Promise(r => requestAnimationFrame(() => r()))
      const undoneLeft = store.resolvePath(path)?.element?.options?.left
      return { beforeLeft, ok, movedLeft, undoneLeft }
    }, setup.nestedSelection)

    metrics.edit = edit
    if (!edit.ok || edit.beforeLeft !== 0 || edit.movedLeft !== 25) {
      return result('FAIL', 'updateElementAtPath 未按 mm 写回 left', metrics)
    }
    if (edit.undoneLeft !== 0) return result('FAIL', '撤销后 left 未恢复', metrics)
    if (errors.length) return result('FAIL', `页面错误：${errors.join('; ')}`, metrics)
    return result('PASS', '深层点击钳制/逐层下钻命中/根祖先保持选中/mm 写回/撤销均通过', metrics)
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
    date: 'XXXX-XX-XX',
    signer: '某先生',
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
    // 真源：template-loop-page-multi.json 的 ex-loop-grid -> ex-loop-cell -> 2 个子元素
    // 叠加 ex-layout-tags 的 6 个子元素，共 9 条 .children[ 路径。
    const multiNested = multi.paths.filter(p => p.includes('.children['))
    const expectedMultiNested = [
      'elements[1].children[ex-loop-cell]',
      'elements[1].children[ex-loop-cell].children[ex-loop-name]',
      'elements[1].children[ex-loop-cell].children[ex-loop-price]',
      ...Array.from({ length: 6 }, (_, i) => `elements[2].children[ex-tag-${i + 1}]`),
    ]
    const multiMetrics = { pages: multi.pages, cellChildren: multiNested.length, nestedPaths: multiNested }
    if (multi.pages !== 1) entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', `应只有 1 页，实际 ${multi.pages}`, multiMetrics) })
    else if (expectedMultiNested.some(p => !multiNested.includes(p)) || multiNested.length !== expectedMultiNested.length) {
      entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', `嵌套路径与模板真源不符：${multiNested.length}/${expectedMultiNested.length}`, multiMetrics) })
    }
    else if (!multi.text.includes('{title}')) entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('FAIL', '文本表达式未显示', multiMetrics) })
    else entries.push({ group: 'D2', id: 'designer-one-page-multi', ...result('PASS', '1 页内渲染 ex-loop-grid → ex-loop-cell 的 2 个子元素与 ex-layout-tags 的 6 个子元素（共 9 条嵌套路径），文本按设计态显示表达式', multiMetrics) })

    const paging = await load(pagination)
    const pagingMetrics = { pages: paging.pages, headerChild: paging.ids.includes('ex-hdr-title'), footerChild: paging.ids.includes('ex-ftr-company'), table: paging.ids.includes('ex-rows-table') }
    if (paging.pages !== 1) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', `单页模板设计器页数 ${paging.pages} ≠ 1`, pagingMetrics) })
    else if (!pagingMetrics.headerChild || !pagingMetrics.footerChild) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '页眉/页脚容器子元素未渲染', pagingMetrics) })
    else if (!pagingMetrics.table) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '表格元素未渲染', pagingMetrics) })
    else if (!paging.text.includes('{company}')) entries.push({ group: 'D3', id: 'designer-pagination', ...result('FAIL', '页脚文本表达式未显示', pagingMetrics) })
    else entries.push({ group: 'D3', id: 'designer-pagination', ...result('PASS', '页眉/页脚容器子元素与表格均渲染，页脚文本按设计态显示表达式', pagingMetrics) })

    const mp = await load(multipage)
    // 真源：template-container-multipage.json 第 2 页为 mp-list-loop -> mp-list-cell -> 2 个子元素
    const roots = ['mp-cover-box', 'mp-list-loop', 'mp-grid-box']
    const expectedNestedPaths = [
      [
        'elements[0].children[mp-cover-title]',
        'elements[0].children[mp-cover-sub]',
        'elements[0].children[mp-cover-date]',
      ],
      [
        'elements[0].children[mp-list-cell]',
        'elements[0].children[mp-list-cell].children[mp-list-name]',
        'elements[0].children[mp-list-cell].children[mp-list-price]',
      ],
      Array.from({ length: 6 }, (_, i) => `elements[0].children[mp-grid-${i + 1}]`),
    ]
    const perPage = []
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
      const nestedPaths = seen.paths.filter(p => p.includes('.children['))
      perPage.push({
        page: i + 1, nested: nestedPaths.length, nestedPaths,
        hasRoot: seen.ids.includes(roots[i]),
        matchesTemplate: expectedNestedPaths[i].every(p => nestedPaths.includes(p)) && nestedPaths.length === expectedNestedPaths[i].length,
      })
    }
    const mpMetrics = { pages: mp.pages, perPage }
    if (mp.pages !== 3) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', `多页模板页数 ${mp.pages} ≠ 3`, mpMetrics) })
    else if (perPage.some(p => !p.hasRoot)) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', '某页容器未渲染', mpMetrics) })
    else if (perPage.some(p => !p.matchesTemplate)) entries.push({ group: 'D4', id: 'designer-multipage', ...result('FAIL', `各页嵌套路径与模板真源不符：${perPage.map(p => p.nested).join('/')} ≠ 3/3/6`, mpMetrics) })
    else entries.push({ group: 'D4', id: 'designer-multipage', ...result('PASS', '3 页均可切换，各页容器与 3/3/6 条嵌套路径（含第 2 页 mp-list-cell 的 2 个子元素）按模板真源正确渲染', mpMetrics) })

    if (errors.length) {
      for (const entry of entries) if (entry.status === 'PASS') { entry.status = 'FAIL'; entry.detail = `页面错误：${errors.join('; ')}` }
    }
    return entries
  } finally {
    await browser.close()
    server.close()
  }
}
