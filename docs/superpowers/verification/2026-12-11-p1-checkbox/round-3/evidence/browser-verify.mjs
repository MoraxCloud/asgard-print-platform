import { appendFileSync, writeFileSync } from 'node:fs'
import { chromium } from '/Users/worm/worm-print-platform/node_modules/playwright/index.mjs'

const OUT = '/Users/worm/worm-print-platform/docs/superpowers/verification/2026-12-11-p1-checkbox/round-3/evidence'
const LOG = `${OUT}/run-single.log`
writeFileSync(LOG, '')
const log = (...a) => appendFileSync(LOG, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n')
const results = []
const step = async (name, fn) => {
  try { const detail = await fn(); results.push({ name, ok: true }); log('PASS', name, detail ?? '') }
  catch (e) { results.push({ name, ok: false }); log('FAIL', name, e.message.split('\n')[0]) }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
page.setDefaultTimeout(8000)
await page.goto('http://127.0.0.1:9331/', { waitUntil: 'networkidle' })
await page.waitForSelector('print-designer', { timeout: 30000 })
await page.waitForTimeout(1200)
const designer = page.locator('print-designer')

await step('拖入 checkboxLabel', async () => {
  const before = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.length)
  const card = designer.locator('[data-test="material-checkboxLabel"]')
  await card.scrollIntoViewIfNeeded()
  await card.dragTo(designer.locator('.hiprint-printPaper').first(), { targetPosition: { x: 150, y: 130 }, timeout: 8000 })
  const after = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements)
  return `elements ${before} → ${after.length}：${after.at(-1)?.type}`
})

await step('载入受控模板（纯方框 + 复合 + 表达式）', async () => {
  await page.evaluate(() => {
    document.querySelector('print-designer').loadTemplate({
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [
        { id: 'cb-1', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '纯方框' },
          options: { left: 20, top: 20, width: 8, height: 8, checked: false, checkedStyle: 'check', borderWidth: 0.75, borderColor: '#333', checkedLineWidth: 0.8, checkedPadding: 1 } },
        { id: 'cb-2', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '复合左' },
          options: { left: 40, top: 20, width: 60, height: 8, checked: true, checkedStyle: 'cross', labelPosition: 'left', labelGap: 1.5, formatter: '左标签', fontSize: 10, borderWidth: 0.75, borderColor: '#333' } },
        { id: 'cb-3', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '复合右' },
          options: { left: 40, top: 40, width: 60, height: 8, checked: '{1}', checkedStyle: 'fill', labelPosition: 'right', labelGap: 2, formatter: '右标签', fontSize: 10, borderWidth: 0.75, borderColor: '#333', backgroundColor: '#fff7e6' } },
        { id: 'cb-4', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '表达式空框' },
          options: { left: 20, top: 45, width: 8, height: 8, checked: '{isVaccinated}', borderWidth: 0.75, borderColor: '#333' } },
        { id: 'cb-5', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '无边框' },
          options: { left: 20, top: 60, width: 8, height: 8, checked: true, borderStyle: 'none', borderWidth: 0.75, backgroundColor: '#fde68a' } },
      ],
    })
  })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/canvas-before-single.png` })
  const structure = await page.evaluate(() => {
    const root = document.querySelector('print-designer').shadowRoot
    const el = id => root.querySelector(`[data-el-id="${id}"]`)
    return {
      pureBox: el('cb-1')?.querySelector('.print-checkbox')?.getAttribute('style') ?? '',
      pureHasInnerBox: !!el('cb-1')?.querySelector('.print-checkbox-box'),
      labeledHasInnerBox: !!el('cb-2')?.querySelector('.print-checkbox-box'),
    }
  })
  if (!structure.pureBox.includes('border')) throw new Error(`纯方框外层无边框：${structure.pureBox}`)
  if (structure.pureHasInnerBox) throw new Error('纯方框不应有内层方框')
  if (!structure.labeledHasInnerBox) throw new Error('复合模式应有内层方框')
  return '空标签外层带边框且无内层；非空标签有内层方框'
})

await step('选中纯方框并看到勾选分组', async () => {
  await designer.locator('[data-el-id="cb-1"]').click({ force: true })
  await page.waitForTimeout(300)
  const n = await designer.locator('[data-prop-group="checkbox"]').count()
  if (!n) throw new Error('未出现勾选属性分组')
  return `分组数 ${n}`
})

await step('属性台改 checked 字面布尔', async () => {
  await designer.locator('[data-prop-key="cb-checked"] input').check()
  const v = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-1').options.checked)
  if (v !== true) throw new Error(`checked=${JSON.stringify(v)}`)
  return 'checked=true'
})

await step('属性台改 checkedStyle=cross', async () => {
  await designer.locator('[data-prop-key="cb-checked-style"] select').selectOption('cross')
  const v = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-1').options.checkedStyle)
  if (v !== 'cross') throw new Error(`checkedStyle=${v}`)
  return v
})

await step('属性台写 checked 表达式', async () => {
  const input = designer.locator('[data-prop-key="cb-checked-expression"] input')
  await input.fill('{isVaccinated}')
  await input.press('Enter')
  const v = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-1').options.checked)
  if (v !== '{isVaccinated}') throw new Error(`checked=${JSON.stringify(v)}`)
  return v
})

await step('属性台改 borderStyle=none', async () => {
  const select = designer.locator('[data-prop-key="bb-border-style"] select')
  if (!(await select.isVisible())) {
    await designer.locator('[data-prop-group="border-bg"] .group-header').click()
    await page.waitForTimeout(200)
  }
  await select.selectOption('none')
  const v = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-1').options.borderStyle)
  if (v !== 'none') throw new Error(`borderStyle=${v}`)
  return v
})

await step('属性台改 labelPosition=right / labelGap=3', async () => {
  await designer.locator('[data-el-id="cb-2"]').click({ force: true })
  await page.waitForTimeout(300)
  await designer.locator('[data-prop-key="cb-label-position"] input[value="right"]').click()
  const gap = designer.locator('[data-prop-key="cb-label-gap"] input')
  await gap.fill('3')
  await gap.blur()  // stepper 用 onChange(blur) 提交，Enter 不触发 change
  await page.waitForTimeout(300)
  const o = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-2').options)
  if (o.labelPosition !== 'right' || Number(o.labelGap) !== 3) throw new Error(`labelPosition=${o.labelPosition} labelGap=${o.labelGap}`)
  return 'right / 3'
})

await step('属性改动后截图', async () => {
  await page.screenshot({ path: `${OUT}/canvas-after-single.png` })
  return 'canvas-after-single.png'
})

await step('打开打印预览', async () => {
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

await step('打印预览截图', async () => {
  await page.locator('.preview-panel').screenshot({ path: `${OUT}/print-preview-single.png` })
  return 'print-preview-single.png'
})

await step('预览 iframe 内含勾选 SVG', async () => {
  const frame = page.frameLocator('.print-html-preview-iframe')
  const paths = await frame.locator('svg path').count()
  const rects = await frame.locator('svg rect').count()
  if (paths + rects === 0) throw new Error('iframe 内没有 svg path/rect')
  return `path=${paths} rect=${rects}`
})

await browser.close()
const failed = results.filter(r => !r.ok)
log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
