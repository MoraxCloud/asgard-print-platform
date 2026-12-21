// checkboxLabel 三端验收 · 浏览器端（真实 Chromium）
// 覆盖：素材拖入、受控模板、画布结构/几何、属性台、打印预览、导出 PDF/OFD、服务端 PDF。
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '/Users/worm/worm-print-platform/node_modules/playwright/index.mjs'

const OUT = '/Users/worm/worm-print-platform/docs/superpowers/verification/2026-12-11-checkbox-three-end/evidence'
mkdirSync(OUT, { recursive: true })
const LOG = `${OUT}/browser-run.log`
writeFileSync(LOG, '')
const log = (...a) => appendFileSync(LOG, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n')
const results = []
const step = async (name, fn) => {
  try { const detail = await fn(); results.push({ name, ok: true }); log('PASS', name, detail ?? '') }
  catch (e) { results.push({ name, ok: false }); log('FAIL', name, e.message.split('\n')[0]) }
}
/** mm（CSS）→ 期望 px 仅用于记录；几何断言一律用元素自身测量值做比例，避免画布缩放影响。 */
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol
const FONT_URL = 'http://127.0.0.1:9331/@fs/Users/worm/worm-print-platform/demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf'
const FONT_DECL = [{ family: 'ZCOOL QingKe HuangYou', label: '站酷庆科黄油体', files: [{ weight: 400, url: FONT_URL }] }]
const tpl = (elements) => ({
  // unit:'mm' 必须显式声明：缺省会被 normalizeTemplateUnits 当存量 pt 模板迁移（20pt→7.06mm）
  unit: 'mm',
  fonts: FONT_DECL,
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] }, elements,
})
const cb = (id, title, options) => ({ id, type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title }, options: { fontFamily: 'ZCOOL QingKe HuangYou', ...options } })

// 受控模板：勾/叉/填/空、纯方框/复合、左右标签、表达式、无边框、退化内边距。
const TEMPLATE = tpl([
  cb('cb-a', '纯方框-勾', { left: 20, top: 20, width: 8, height: 8, checked: true, checkedStyle: 'check', checkedColor: '#e11d48', checkedLineWidth: 0.8, checkedPadding: 1, borderWidth: 0.75, borderColor: '#333' }),
  cb('cb-b', '纯方框-空', { left: 40, top: 20, width: 8, height: 8, checked: false, borderWidth: 0.75, borderColor: '#333' }),
  cb('cb-c', '复合左-叉', { left: 20, top: 40, width: 60, height: 8, checked: true, checkedStyle: 'cross', labelPosition: 'left', labelGap: 1.5, formatter: '左标签', fontSize: 10, borderWidth: 0.75, borderColor: '#333' }),
  cb('cb-d', '复合右-填', { left: 20, top: 60, width: 60, height: 8, checked: '{1}', checkedStyle: 'fill', checkedColor: '#2563eb', labelPosition: 'right', labelGap: 2, formatter: '右标签', fontSize: 10, borderWidth: 0.75, borderColor: '#333', backgroundColor: '#fff7e6' }),
  cb('cb-e', '复合-空表达式', { left: 20, top: 80, width: 60, height: 8, checked: '{0}', labelPosition: 'right', formatter: '空表达式', fontSize: 10, borderWidth: 0.75, borderColor: '#333' }),
  cb('cb-f', '无边框-背景', { left: 20, top: 100, width: 8, height: 8, checked: true, borderStyle: 'none', borderWidth: 0.75, backgroundColor: '#fde68a' }),
  cb('cb-g', '退化内边距', { left: 40, top: 100, width: 8, height: 8, checked: true, checkedPadding: 4, checkedLineWidth: 0.6, borderWidth: 0.75, borderColor: '#333' }),
])

writeFileSync(`${OUT}/template.json`, JSON.stringify(TEMPLATE, null, 2))
const browser = await chromium.launch()
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 1000 } })
const page = await context.newPage()
page.setDefaultTimeout(15000)
await page.goto('http://127.0.0.1:9331/', { waitUntil: 'networkidle' })
await page.waitForSelector('print-designer', { timeout: 30000 })
await page.waitForTimeout(1200)
const designer = page.locator('print-designer')

await step('素材面板拖入 checkboxLabel', async () => {
  const before = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.length)
  const card = designer.locator('[data-test="material-checkboxLabel"]')
  await card.scrollIntoViewIfNeeded()
  await card.dragTo(designer.locator('.hiprint-printPaper').first(), { targetPosition: { x: 150, y: 130 }, timeout: 8000 })
  const after = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements)
  if (after.length !== before + 1) throw new Error(`元素数未增加：${before} → ${after.length}`)
  if (after.at(-1)?.type !== 'checkboxLabel') throw new Error(`新增类型=${after.at(-1)?.type}`)
  return `elements ${before} → ${after.length}：${after.at(-1)?.type}`
})

await step('载入受控模板并检查画布结构', async () => {
  await page.evaluate(t => document.querySelector('print-designer').loadTemplate(t), TEMPLATE)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/canvas.png` })
  const info = await page.evaluate(() => {
    const root = document.querySelector('print-designer').shadowRoot
    const el = id => root.querySelector(`[data-el-id="${id}"]`)
    const probe = id => {
      const host = el(id)
      const box = host?.querySelector('.print-checkbox-box')
      const pure = host?.querySelector('.print-checkbox')
      const label = host?.querySelector('.print-checkbox-label-text')
      const svg = host?.querySelector('svg')
      const svgShape = svg?.querySelector('path, rect')
      const r = n => n ? n.getBoundingClientRect() : null
      return {
        rect: r(host), box: r(box), pure: r(pure), label: r(label), svg: r(svg),
        shapeTag: svgShape?.tagName ?? null,
        shapeFill: svgShape?.getAttribute('fill') ?? null,
        shapeStroke: svgShape?.getAttribute('stroke') ?? null,
        labelText: label?.textContent ?? '',
        firstChild: host?.firstElementChild?.className ?? '',
        innerFirst: host?.querySelector('.print-checkbox-label')?.firstElementChild?.className ?? '',
        inlineStyles: [...(host?.querySelectorAll('.print-checkbox, .print-checkbox-box') ?? [])].map(n => n.getAttribute('style') ?? ''),
        borderStyle: pure ? getComputedStyle(pure).borderTopStyle : (box ? getComputedStyle(box).borderTopStyle : getComputedStyle(host).borderTopStyle),
        marginLeft: label ? parseFloat(getComputedStyle(label).marginLeft) : 0,
        marginRight: label ? parseFloat(getComputedStyle(label).marginRight) : 0,
      }
    }
    return Object.fromEntries(['cb-a', 'cb-b', 'cb-c', 'cb-d', 'cb-e', 'cb-f', 'cb-g'].map(id => [id, probe(id)]))
  })
  const h = info['cb-a'].rect.height
  // 纯方框：元素盒即方框，无内层 box；宽度=元素宽
  if (!info['cb-a'].pure) throw new Error('cb-a 缺 .print-checkbox')
  if (info['cb-a'].box) throw new Error('cb-a 纯方框不应有内层 box')
  if (!near(info['cb-a'].pure.width / info['cb-a'].rect.width, 1, 0.01)) throw new Error('cb-a 外层未铺满元素宽')
  // 勾选 SVG：尺寸 = (短边 - 2×padding)，此处 (8-2)/8 = 0.75
  if (!near(info['cb-a'].svg.width / h, 0.75, 0.02)) throw new Error(`cb-a svg 尺寸比=${(info['cb-a'].svg.width / h).toFixed(3)}`)
  if (info['cb-a'].shapeTag !== 'path' || info['cb-a'].shapeStroke !== '#e11d48') throw new Error(`cb-a shape=${info['cb-a'].shapeTag}/${info['cb-a'].shapeStroke}`)
  // 未勾选：无 svg
  if (info['cb-b'].svg) throw new Error('cb-b 未勾选却有 svg')
  // 复合模式：内层方框恒为 height×height，标签在左/右
  if (!info['cb-c'].box || !near(info['cb-c'].box.width / h, 1, 0.02) || !near(info['cb-c'].box.height / h, 1, 0.02)) throw new Error('cb-c 方框不是 height×height')
  if (!info['cb-c'].innerFirst.includes('print-checkbox-box')) throw new Error(`cb-c 首子=${info['cb-c'].innerFirst}`)
  if (info['cb-c'].labelText !== '左标签') throw new Error(`cb-c 标签=${info['cb-c'].labelText}`)
  if (!near(info['cb-c'].marginLeft / h, 1.5 / 8, 0.02)) throw new Error(`cb-c gap 比=${(info['cb-c'].marginLeft / h).toFixed(3)}`)
  if (!info['cb-d'].innerFirst.includes('print-checkbox-label-text')) throw new Error(`cb-d 首子=${info['cb-d'].innerFirst}`)
  if (!near(info['cb-d'].marginRight / h, 2 / 8, 0.02)) throw new Error(`cb-d gap 比=${(info['cb-d'].marginRight / h).toFixed(3)}`)
  // 设计态：表达式一律空框（不求值）
  if (info['cb-d'].svg || info['cb-e'].svg) throw new Error('设计态表达式不应画勾')
  if (info['cb-f'].borderStyle !== 'none') throw new Error(`cb-f 边框=${info['cb-f'].borderStyle}`)
  // 退化内边距：不画勾、不崩溃，方框仍在
  if (info['cb-g'].svg) throw new Error('cb-g 退化内边距不应画勾')
  if (!info['cb-g'].pure) throw new Error('cb-g 方框缺失')
  // 单位铁律：元素内联 style 不得出现 px
  for (const [id, p] of Object.entries(info)) {
    for (const s of p.inlineStyles) if (/(^|[^a-z])px/.test(s)) throw new Error(`${id} 内联样式含 px：${s}`)
  }
  return `A svg=${(info['cb-a'].svg.width / h).toFixed(3)}h C box=${(info['cb-c'].box.width / h).toFixed(3)}h D 首子=label E 空 G 无勾`
})

await step('属性台：勾选分组 + checked 字面布尔', async () => {
  await designer.locator('[data-el-id="cb-b"]').click({ force: true })
  await page.waitForTimeout(300)
  if (!(await designer.locator('[data-prop-group="checkbox"]').count())) throw new Error('未出现勾选分组')
  await designer.locator('[data-prop-key="cb-checked"] input').check()
  await page.waitForTimeout(300)
  const v = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-b').options.checked)
  if (v !== true) throw new Error(`checked=${JSON.stringify(v)}`)
  const svg = await designer.locator('[data-el-id="cb-b"] svg').count()
  if (svg !== 1) throw new Error(`勾选后 svg 数=${svg}`)
  return 'checked=true 且画布出现勾'
})

await step('属性台：checkedStyle=cross + checked 表达式', async () => {
  await designer.locator('[data-prop-key="cb-checked-style"] select').selectOption('cross')
  const expr = designer.locator('[data-prop-key="cb-checked-expression"] input')
  await expr.fill('{isVaccinated}')
  await expr.blur() // field 用 change（blur）提交，Enter 不触发
  await page.waitForTimeout(300)
  const o = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-b').options)
  if (o.checkedStyle !== 'cross' || o.checked !== '{isVaccinated}') throw new Error(`style=${o.checkedStyle} checked=${o.checked}`)
  // 表达式在设计态不画勾
  if (await designer.locator('[data-el-id="cb-b"] svg').count()) throw new Error('表达式设计态不应画勾')
  return 'cross / {isVaccinated}，设计态空框'
})

await step('属性台：labelPosition=right / labelGap=3（blur 提交）', async () => {
  await designer.locator('[data-el-id="cb-c"]').click({ force: true })
  await page.waitForTimeout(300)
  await designer.locator('[data-prop-key="cb-label-position"] input[value="right"]').click()
  const gap = designer.locator('[data-prop-key="cb-label-gap"] input')
  await gap.fill('3')
  await gap.blur()
  await page.waitForTimeout(300)
  const o = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-c').options)
  if (o.labelPosition !== 'right' || Number(o.labelGap) !== 3) throw new Error(`labelPosition=${o.labelPosition} labelGap=${o.labelGap}`)
  return 'right / 3'
})

await step('属性台：退化内边距提示', async () => {
  await designer.locator('[data-el-id="cb-g"]').click({ force: true })
  await page.waitForTimeout(300)
  const hint = await designer.locator('[data-prop-group="checkbox"] .pd-hint').count()
  if (!hint) throw new Error('未出现退化提示')
  return '出现 pd-hint'
})

await step('打开打印预览', async () => {
  // 属性台步骤已改写 cb-b/cb-c：预览前重载同一份受控模板，保证断言基准不被前序步骤污染
  await page.evaluate(t => document.querySelector('print-designer').loadTemplate(t), TEMPLATE)
  await page.waitForTimeout(500)
  const clicked = await page.evaluate(() => {
    const d = document.querySelector('print-designer')
    const btn = d.shadowRoot.querySelector('button.btn-secondary')
    if (!btn) return false
    btn.click()
    return true
  })
  if (!clicked) throw new Error('未找到预览按钮')
  await page.waitForSelector('.preview-mask', { timeout: 15000 })
  await page.waitForTimeout(2500)
  return '预览面板已出现'
})

await step('预览：表达式求值 + SVG/几何', async () => {
  const frame = page.frameLocator('.print-html-preview-iframe')
  const data = await frame.locator('body').evaluate(() => {
    const hosts = [...document.querySelectorAll('[data-element-id]')]
    const byId = Object.fromEntries(hosts.map(h => [h.getAttribute('data-element-id'), h]))
    const probe = id => {
      const host = byId[id]
      const box = host?.querySelector('.print-checkbox-box')
      const pure = host?.querySelector('.print-checkbox')
      const label = host?.querySelector('.print-checkbox-label-text')
      const svg = host?.querySelector('svg')
      const shape = svg?.querySelector('path, rect')
      const r = n => n ? n.getBoundingClientRect() : null
      return {
        rect: r(host), box: r(box), pure: r(pure), label: r(label), svg: r(svg),
        shapeTag: shape?.tagName ?? null, shapeFill: shape?.getAttribute('fill') ?? null,
        borderStyle: pure ? getComputedStyle(pure).borderTopStyle : (box ? getComputedStyle(box).borderTopStyle : getComputedStyle(host).borderTopStyle),
        labelText: label?.textContent ?? '',
        firstChild: host?.firstElementChild?.className ?? '',
        marginLeft: label ? parseFloat(getComputedStyle(label).marginLeft) : 0,
        marginRight: label ? parseFloat(getComputedStyle(label).marginRight) : 0,
      }
    }
    return {
      count: hosts.length,
      ids: hosts.map(h => h.getAttribute('data-element-id')),
      probes: Object.fromEntries(['cb-a', 'cb-b', 'cb-c', 'cb-d', 'cb-e', 'cb-f', 'cb-g'].map(id => [id, probe(id)])),
      totalPath: document.querySelectorAll('svg path').length,
      totalRect: document.querySelectorAll('svg rect').length,
      pxStyles: [...document.querySelectorAll('[data-element-id] *')]
        .map(n => n.getAttribute('style') ?? '')
        .filter(s => /(^|[^a-z])px/.test(s)),
    }
  })
  if (data.count !== 7) throw new Error(`预览元素数=${data.count}：${data.ids}`)
  if (data.pxStyles.length) throw new Error(`预览纸面内联样式含 px：${data.pxStyles[0].slice(0, 120)}`)
  const h = data.probes['cb-a'].rect.height
  const P = data.probes
  // 表达式在出纸端求值：{1} 勾、{0} 不勾
  if (!P['cb-d'].svg || P['cb-d'].shapeTag !== 'rect' || P['cb-d'].shapeFill !== '#2563eb') throw new Error(`cb-d 应为蓝色填充 rect，实际=${P['cb-d'].shapeTag}/${P['cb-d'].shapeFill}`)
  if (P['cb-e'].svg) throw new Error('cb-e {0} 不应画勾')
  if (!P['cb-a'].svg || P['cb-a'].shapeTag !== 'path') throw new Error('cb-a 应为 path')
  if (P['cb-b'].svg) throw new Error('cb-b 不应画勾')
  if (!near(P['cb-c'].box.width / h, 1, 0.02)) throw new Error(`cb-c 方框比=${(P['cb-c'].box.width / h).toFixed(3)}`)
  if (!near(P['cb-c'].marginLeft / h, 1.5 / 8, 0.02)) throw new Error(`cb-c 预览 gap 比=${(P['cb-c'].marginLeft / h).toFixed(3)}`)
  if (!near(P['cb-d'].marginRight / h, 2 / 8, 0.02)) throw new Error(`cb-d 预览 gap 比=${(P['cb-d'].marginRight / h).toFixed(3)}`)
  if (P['cb-f'].borderStyle !== 'none') throw new Error(`cb-f 预览边框=${P['cb-f'].borderStyle}`)
  await page.locator('.preview-panel').screenshot({ path: `${OUT}/preview.png` })
  await page.locator('.preview-panel .preview-btn.ghost').click()
  await page.waitForTimeout(300)
  return `7 元素，path=${data.totalPath} rect=${data.totalRect}，D 填充/E 空框`
})

const clickTopbar = async (name) => {
  const btn = page.getByRole('button', { name })
  if (!(await btn.isVisible())) {
    await page.locator('[data-test="demo-more"]').click()
    await page.waitForTimeout(300)
  }
  await btn.click()
}

await step('导出 PDF（真实浏览器插件）', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    clickTopbar('导出 PDF'),
  ])
  await download.saveAs(`${OUT}/export.pdf`)
  return `download=${download.suggestedFilename()}`
})

await step('导出 PDF 基线（全部未勾选，用于产物差分）', async () => {
  const unchecked = structuredClone(TEMPLATE)
  for (const el of unchecked.elements) el.options.checked = false
  await page.evaluate(t => document.querySelector('print-designer').loadTemplate(t), unchecked)
  await page.waitForTimeout(500)
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    clickTopbar('导出 PDF'),
  ])
  await download.saveAs(`${OUT}/export-unchecked.pdf`)
  await page.evaluate(t => document.querySelector('print-designer').loadTemplate(t), TEMPLATE)
  await page.waitForTimeout(500)
  return `download=${download.suggestedFilename()}`
})

await step('导出 OFD（真实浏览器插件）', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    clickTopbar('导出 OFD'),
  ])
  await download.saveAs(`${OUT}/export.ofd`)
  return `download=${download.suggestedFilename()}`
})

await step('服务端 PDF（demo → render 微服务）', async () => {
  await page.getByRole('button', { name: '打印输出' }).click()
  await page.waitForSelector('.print-panel')
  await page.waitForFunction(() => document.querySelector('.print-panel')?.textContent?.includes('渲染服务在线'), null, { timeout: 20000 })
  const popupPromise = context.waitForEvent('page', { timeout: 60000 }).catch(() => null)
  const responsePromise = page.waitForResponse(r => r.url().includes('/render-api/render/pdf') && r.request().method() === 'POST', { timeout: 60000 })
  await page.getByRole('button', { name: '服务端 PDF' }).click()
  const response = await responsePromise
  if (response.status() !== 200) throw new Error(`render 状态=${response.status()}`)
  const body = await response.body()
  writeFileSync(`${OUT}/server.pdf`, body)
  const popup = await popupPromise
  if (popup) await popup.close()
  return `HTTP 200，${body.length} 字节`
})

await step('收尾截图', async () => {
  await page.screenshot({ path: `${OUT}/demo-final.png` })
  return 'demo-final.png'
})

await browser.close()
const failed = results.filter(r => !r.ok)
log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
