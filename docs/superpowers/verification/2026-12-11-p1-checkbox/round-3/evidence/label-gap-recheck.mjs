import { appendFileSync, writeFileSync } from 'node:fs'
import { chromium } from '/Users/worm/worm-print-platform/node_modules/playwright/index.mjs'

// 第 3 轮 A（Act）失败分层复核：browser-verify.mjs 的 labelGap=3 项假红甄别。
// stepper 用 onChange(blur) 提交，原脚本 fill()+Enter 不触发 change → 补 blur 重测。

const OUT = '/Users/worm/worm-print-platform/docs/superpowers/verification/2026-12-11-p1-checkbox/round-3/evidence'
const LOG = `${OUT}/label-gap-recheck.log`
writeFileSync(LOG, '')
const log = (...a) => appendFileSync(LOG, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
page.setDefaultTimeout(8000)
await page.goto('http://127.0.0.1:9331/', { waitUntil: 'networkidle' })
await page.waitForSelector('print-designer', { timeout: 30000 })
await page.waitForTimeout(1000)
const designer = page.locator('print-designer')

await designer.locator('[data-test="material-checkboxLabel"]').scrollIntoViewIfNeeded()
await page.evaluate(() => {
  document.querySelector('print-designer').loadTemplate({
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [
      { id: 'cb-2', type: 'checkboxLabel', printElementType: { type: 'checkboxLabel', title: '复合左' },
        options: { left: 40, top: 20, width: 60, height: 8, checked: true, checkedStyle: 'cross', labelPosition: 'left', labelGap: 1.5, formatter: '左标签', fontSize: 10, borderWidth: 0.75, borderColor: '#333' } },
    ],
  })
})
await page.waitForTimeout(500)
await designer.locator('[data-el-id="cb-2"]').click({ force: true })
await page.waitForTimeout(300)

const gap = designer.locator('[data-prop-key="cb-label-gap"] input')
await gap.fill('3')
await gap.blur()            // 触发原生 change（stepper 的 onChange 提交口径）
await page.waitForTimeout(300)
const o = await page.evaluate(() => JSON.parse(document.querySelector('print-designer').getTemplateJson()).elements.find(e => e.id === 'cb-2').options)
const ok = Number(o.labelGap) === 3
log(ok ? 'PASS' : 'FAIL', `labelGap 经 blur 提交后=${o.labelGap}`)

await browser.close()
process.exit(ok ? 0 : 1)
