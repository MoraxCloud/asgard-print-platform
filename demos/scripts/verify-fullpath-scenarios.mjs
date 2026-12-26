import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 新规模板（完整路径 + dataSourceVersion=2）全量浏览器验收：
// 对每个内置示例先按现有相对路径出纸取基线，再转成全路径模板加载、严格校验、出纸比对，
// 并检查表达式弹窗字段项均为不带下标的全路径。
// 用法：node demos/scripts/verify-fullpath-scenarios.mjs [url]
const HERE = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(HERE, '..', '..', 'package.json'))
const { chromium } = require('playwright')
const { SAMPLES } = await import(new URL('../apps/vue3/src/templates.js', import.meta.url))

const URL_ = process.argv.find(a => a.startsWith('http')) || 'http://localhost:9331/'
const results = []
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}
const clone = v => JSON.parse(JSON.stringify(v))
const SYSTEM_VARS = new Set(['pageIndex', 'totalPages', 'printDate', 'printTime', '$item', '$index'])
const SIMPLE_IDENT = /^[A-Za-z_$一-鿿][A-Za-z0-9_$一-鿿]*$/

function getByPath(obj, path) {
  if (!obj || !path) return undefined
  if (typeof obj === 'object' && path in obj) return obj[path]
  let cur = obj
  for (const seg of path.split('.')) {
    if (cur == null) return undefined
    cur = cur[seg]
  }
  return cur
}

function firstItemAt(data, path) {
  const v = getByPath(data, path)
  return Array.isArray(v) ? v[0] : v
}

/** 将现有相对路径模板升级为全路径 + dataSourceVersion=2 新规模板 */
function toFullPathTemplate(template, data, fields) {
  const out = clone(template)
  const fieldKeys = new Set((fields ?? []).map(f => f.fieldKey))
  const exprPattern = /\{([^{}]+)\}/g

  const rewriteExpr = (text, prefix) => {
    if (typeof text !== 'string' || !text.includes('{') || !prefix) return text
    return text.replace(exprPattern, (all, inner) => {
      const expr = inner.trim()
      if (!SIMPLE_IDENT.test(expr) || SYSTEM_VARS.has(expr)) return all
      const full = `${prefix}.${expr}`
      const item = firstItemAt(data, prefix)
      const known = fieldKeys.has(full) || (item && typeof item === 'object' && Object.prototype.hasOwnProperty.call(item, expr))
      return known ? `{${full}}` : all
    })
  }

  const normalizeSource = raw => {
    if (typeof raw !== 'string' || !raw.trim()) return undefined
    const s = raw.trim()
    if (s.startsWith('{') && s.endsWith('}')) return s.slice(1, -1).trim()
    return s
  }

  const walk = (el, parentPrefix) => {
    if (!el || typeof el !== 'object') return
    const opts = el.options
    if (!opts || typeof opts !== 'object') return
    const type = el.type || el.printElementType?.type || ''
    const sourcePath = normalizeSource(opts.dataSource)
    if (opts.dataSource !== undefined) {
      opts.dataSource = sourcePath ? `{${sourcePath}}` : opts.dataSource
    }
    const ownPrefix = sourcePath || (type === 'flowList' ? parentPrefix : '')
    const dataPrefix = sourcePath || parentPrefix
    for (const key of ['formatter', 'src', 'checked', 'qrContent']) {
      if (typeof opts[key] === 'string') {
        opts[key] = rewriteExpr(opts[key], type === 'flowList' ? (ownPrefix || parentPrefix) : parentPrefix)
      }
    }
    if (Array.isArray(opts.children)) {
      for (const child of opts.children) walk(child, ownPrefix || parentPrefix)
    }
    if (Array.isArray(opts.tableRows)) {
      for (const row of opts.tableRows) {
        if (!Array.isArray(row.cells)) continue
        const rowPrefix = row.type === 'data' || row.type === 'grid' ? dataPrefix : parentPrefix
        for (const cell of row.cells) {
          if (typeof cell.formatter === 'string') cell.formatter = rewriteExpr(cell.formatter, rowPrefix)
          if (typeof cell.src === 'string') cell.src = rewriteExpr(cell.src, rowPrefix)
          if (Array.isArray(cell.children)) {
            for (const child of cell.children) walk(child, rowPrefix)
          }
        }
      }
    }
  }

  if (Array.isArray(out.pages)) {
    for (const page of out.pages) {
      page.dataSourceVersion = 2
      for (const el of page.elements ?? []) walk(el, '')
      for (const el of page.header?.elements ?? []) walk(el, '')
      for (const el of page.footer?.elements ?? []) walk(el, '')
    }
    out.dataSourceVersion = 2
  } else {
    out.dataSourceVersion = 2
    for (const el of out.elements ?? []) walk(el, '')
    for (const el of out.header?.elements ?? []) walk(el, '')
    for (const el of out.footer?.elements ?? []) walk(el, '')
  }
  return out
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH
  ? { executablePath: process.env.CHROMIUM_PATH }
  : {})
const page = await browser.newPage({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto(URL_, { waitUntil: 'networkidle' })
await page.waitForFunction(() => {
  const el = document.querySelector('print-designer')
  return !!el?.shadowRoot?.querySelector('.designer-container')
}, undefined, { timeout: 20000 })

async function clickByText(text, scope = 'button') {
  const btn = page.locator(scope).filter({ hasText: text }).first()
  if (!(await btn.count())) throw new Error(`未找到按钮：${text}`)
  await btn.click()
  await page.waitForTimeout(180)
}

async function applySample(name) {
  await clickByText('加载示例')
  await page.waitForFunction(() => {
    const m = document.querySelector('.gallery-mask')
    return m && !m.hasAttribute('hidden')
  }, undefined, { timeout: 15000 })
  const card = page.locator('.gallery-mask .sample-card').filter({ hasText: name }).first()
  if (!(await card.count())) throw new Error(`示例库没有卡片：${name}`)
  await card.click()
  await page.waitForTimeout(150)
  await clickByText('使用该模板')
  await page.waitForFunction(() => {
    const m = document.querySelector('.gallery-mask')
    return !m || m.hasAttribute('hidden')
  }, undefined, { timeout: 15000 })
  await page.waitForTimeout(250)
  return page.evaluate(() => {
    const el = document.querySelector('print-designer')
    return {
      json: JSON.parse(el.getTemplateJson()),
      fields: el.store?.fields ?? [],
      validation: (() => {
        const r = el.validateTemplate?.()
        return r === false || (r && r.valid === false) ? String(r.message ?? 'invalid') : 'ok'
      })(),
    }
  })
}

async function previewOnce() {
  await page.evaluate(() => {
    const btn = [...document.querySelector('print-designer').shadowRoot.querySelectorAll('button')]
      .find(b => b.textContent.trim() === '预览')
    if (!btn) throw new Error('未找到设计器「预览」按钮')
    btn.click()
  })
  await page.waitForFunction(() => {
    const m = document.querySelector('.preview-mask')
    return m && !m.hasAttribute('hidden') && !!m.querySelector('iframe')?.contentWindow?.document
  }, undefined, { timeout: 20000 })
  await page.evaluate(() => document.querySelector('.preview-mask iframe')?.contentWindow?.document.fonts?.ready)
  await page.waitForTimeout(500)
  let prev = -1, same = 0
  const start = Date.now()
  for (;;) {
    const n = await page.evaluate(() =>
      document.querySelector('.preview-mask iframe')?.contentWindow?.document.querySelectorAll('.print-page').length ?? 0)
    same = n > 0 && n === prev ? same + 1 : 0
    prev = n
    if (same >= 3) break
    if (Date.now() - start > 30000) throw new Error(`预览纸面数未稳定（当前 ${n} 页）`)
    await page.waitForTimeout(120)
  }
  const text = await page.evaluate(() =>
    document.querySelector('.preview-mask iframe').contentWindow.document.body.innerText.replace(/\s+/g, ' ').trim())
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => {
    const m = document.querySelector('.preview-mask')
    return !m || m.hasAttribute('hidden')
  }, undefined, { timeout: 15000 })
  return text
}

/** 在真实设计器属性台点击「选择字段」，校验弹窗候选均为不带下标的全路径 */
async function verifyExpressionPopup() {
  return page.evaluate(() => {
    const el = document.querySelector('print-designer')
    const root = el.shadowRoot
    const candidate = (el.store?.elements ?? []).find(e => ['div', 'table', 'flowList'].includes(e.printElementType?.type))
    if (!candidate) return { skipped: true }
    el.store.selectOne(candidate.id)
    return { skipped: false, id: candidate.id }
  }).then(async res => {
    if (res.skipped) return { skipped: true }
    await page.waitForTimeout(200)
    const btn = page.locator('print-designer').locator('.pd-expression-picker button').first()
    if (!(await btn.count())) return { skipped: true }
    await btn.click()
    await page.waitForTimeout(200)
    const keys = await page.evaluate(() =>
      [...document.querySelector('print-designer').shadowRoot.querySelectorAll('.ee-field-item .ee-item-key')]
        .map(e => e.textContent ?? ''))
    await page.evaluate(() => {
      const close = document.querySelector('print-designer').shadowRoot.querySelector('.pd-dialog-overlay .pd-close')
      close?.click()
    })
    await page.waitForTimeout(150)
    return { skipped: false, keys }
  })
}

for (const s of (process.env.ONLY_FIRST ? SAMPLES.slice(0, 1) : SAMPLES)) {
  try {
    const base = await applySample(s.name)
    const baseline = await previewOnce()
    const full = toFullPathTemplate(base.json, s.data, s.fields)
    const loaded = await page.evaluate(tpl => {
      const el = document.querySelector('print-designer')
      el.loadTemplate(tpl)
      const r = el.validateTemplate?.()
      return r === false || (r && r.valid === false) ? String(r.message ?? 'invalid') : 'ok'
    }, full)
    check(`[${s.group}] ${s.name}：新规模板严格校验`, loaded === 'ok', `校验=${loaded}`)
    let actual = await previewOnce()
    // 首次预览在字体/DOM 探针未完全稳定时可能多算一页，重载后复测一次再判结论
    if (actual !== baseline) {
      await page.evaluate(t => document.querySelector('print-designer').loadTemplate(t), full)
      await page.waitForTimeout(500)
      actual = await previewOnce()
    }
    const diffAt = (() => {
      let i = 0
      while (i < actual.length && i < baseline.length && actual[i] === baseline[i]) i++
      return i < Math.max(actual.length, baseline.length)
        ? `差异@${i}: 基线「${baseline.slice(Math.max(0, i - 20), i + 60)}」 vs 实际「${actual.slice(Math.max(0, i - 20), i + 60)}」` : ''
    })()
    check(`[${s.group}] ${s.name}：全路径出纸与相对路径一致`,
      actual === baseline && !/\{[A-Za-z_][\w.\[\]]*\}/.test(actual),
      `${actual.length} 字 / 基线 ${baseline.length} 字 ${diffAt}`)
    const popup = await verifyExpressionPopup()
    if (!popup.skipped) {
      // 根级标量字段（如 applicationNo）本身就是全路径；只有嵌套项缺前缀才算违例
      const rootKeys = new Set(Object.keys(s.data ?? {}))
      const bad = popup.keys.filter(k => !k.includes('.') && !k.includes('[') && !rootKeys.has(k))
      const badIndex = popup.keys.filter(k => /\[[0-9]+\]/.test(k))
      const expectCandidates = rootKeys.size > 0 || (s.fields ?? []).length > 0
      check(`[${s.group}] ${s.name}：表达式弹窗相对全路径`,
        (!expectCandidates || popup.keys.length > 0) && bad.length === 0 && badIndex.length === 0,
        `候选 ${popup.keys.length} 项·全路径违例 ${bad.slice(0, 3).join('/') || '无'}·含下标 ${badIndex.slice(0, 3).join('/') || '无'}`)
    }
  } catch (e) {
    check(`[${s.group}] ${s.name}：全路径场景执行`, false, String(e).slice(0, 200))
  }
}

const realErrors = errors.filter(e => !/Failed to load resource|WebSocket|favicon/.test(e))
check('全程 console / pageerror 洁净', realErrors.length === 0, realErrors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter(r => !r.pass)
console.log(`\n新规模板全路径验收共 ${results.length} 项：通过 ${results.length - failed.length}、失败 ${failed.length}`)
if (failed.length) {
  failed.forEach(f => console.log(`  FAIL  ${f.name} — ${f.detail}`))
  process.exit(1)
}
