import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const port = 4173
const baseURL = `http://127.0.0.1:${port}`
const server = spawn('npm', ['run', 'dev:dynamic-rules', '--', '--host', '127.0.0.1', '--port', String(port)], {
  cwd: process.cwd(),
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLog = ''
server.stdout.on('data', chunk => { serverLog = (serverLog + chunk.toString()).slice(-6000) })
server.stderr.on('data', chunk => { serverLog = (serverLog + chunk.toString()).slice(-6000) })

async function waitForServer() {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseURL}/index.html`)
      if (response.ok) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`Vite 未就绪\n${serverLog}`)
}

async function waitReady(page, expected = 'true') {
  try {
    await page.waitForFunction(value => document.body.dataset.ready === value, expected, { timeout: 15_000 })
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      url: location.href,
      ready: document.body.dataset.ready,
      error: document.querySelector('#error')?.textContent,
    }))
    throw new Error(`${JSON.stringify(diagnostic)}\n${error}`)
  }
}

const pages = {
  a: 'a-declarative.html',
  b: 'b-styler.html',
  c: 'c-page-controller.html',
  d: 'd-script-patch.html',
  e: 'e-host-preprocess.html',
}

const results = []
const assertTop = (actual, expected, label) => {
  assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} ≈ ${expected}`)
}
let browser
try {
  await waitForServer()
  const systemChrome = process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : undefined
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROME_PATH || systemChrome || undefined,
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  for (const [scheme, file] of Object.entries(pages)) {
    await page.goto(`${baseURL}/${file}`)
    await waitReady(page)
    const snapshot = await page.evaluate(() => window.__dynamicDemo.snapshot())
    assert.equal(snapshot.pageCount, 2, `${scheme} 页数`)
    assert.equal(snapshot.badgePresent, true, `${scheme} 徽章显示`)
    assert.equal(snapshot.badgeColor, 'rgb(208, 2, 27)', `${scheme} 徽章颜色 ${JSON.stringify(snapshot)}`)
    assert.equal(snapshot.badgeFontSize, '24px', `${scheme} 徽章字号`)
    if (scheme === 'd') {
      assert.ok(snapshot.probeTop > 20 && snapshot.probeTop < 30, `d 动态字号改变探针占位`)
    } else {
      assertTop(snapshot.probeTop, 30, `${scheme} 默认探针位置`)
    }
    assert.equal(snapshot.visibleRows, scheme === 'a' ? 60 : 59, `${scheme} 可见行数`)
    assert.equal(snapshot.hiddenRowText, scheme === 'a', `${scheme} 隐藏行文本`)
    results.push({ scheme, case: 'default', status: 'PASS', snapshot })
    if (scheme === 'd') {
      const html = await page.evaluate(() => window.__dynamicDemo.getHtml())
      const printPage = await browser.newPage()
      await printPage.setContent(html, { waitUntil: 'load' })
      const pdf = await printPage.pdf({ format: 'A4', printBackground: true })
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
      writeFileSync('demos/dynamic-rules/test-results/browser.pdf', pdf)
      results.push({ scheme, case: 'browser-pdf', status: 'PASS', pdfBytes: pdf.length })
      await printPage.close()
    }
  }
  for (const scheme of ['a', 'd']) {
    await page.goto(`${baseURL}/${pages[scheme]}`)
    await waitReady(page)
    await page.locator('#urgent').uncheck()
    await page.waitForFunction(() => window.__dynamicDemo.snapshot().badgePresent === false, undefined, { timeout: 15_000 })
    await waitReady(page, 'true')
    const snapshot = await page.evaluate(() => window.__dynamicDemo.snapshot())
    assert.equal(snapshot.badgePresent, false, `${scheme} 隐藏徽章`)
    assertTop(snapshot.probeTop, 18, `${scheme} 探针上移 12mm`)
    assert.equal(snapshot.pageCount, 2, `${scheme} 隐藏后页数`)
    results.push({ scheme, case: 'hidden-badge', status: 'PASS', snapshot })
    if (scheme === 'a' || scheme === 'd') {
      const html = await page.evaluate(() => window.__dynamicDemo.getHtml())
      const printPage = await browser.newPage()
      await printPage.setContent(html, { waitUntil: 'load' })
      const pdf = await printPage.pdf({ format: 'A4', printBackground: true })
      writeFileSync(`demos/dynamic-rules/test-results/browser-${scheme}-hidden.pdf`, pdf)
      writeFileSync(`demos/dynamic-rules/test-results/browser-${scheme}-hidden.html`, html)
      results.push({ scheme, case: 'browser-hidden-pdf', status: 'PASS', pdfBytes: pdf.length })
      await printPage.close()
    }
  }
  await page.goto(`${baseURL}/${pages.a}`)
  await waitReady(page)
  await page.locator('#rule-editor').fill(JSON.stringify({
    visible: 'urgent && not blocked',
    color: "negative ? '#d0021b' : '#008000'",
    fontSize: 'urgent ? (negative ? 18 : 14) : 10',
  }))
  await page.locator('#apply-rules').click()
  await page.waitForFunction(() => window.__dynamicDemo.snapshot().badgeFontSize === '24px', undefined, { timeout: 15000 })
  let configured = await page.evaluate(() => window.__dynamicDemo.snapshot())
  assert.equal(configured.badgePresent, true)
  assert.equal(configured.badgeColor, 'rgb(208, 2, 27)')
  assert.equal(configured.diagnostics.length, 0)

  await page.locator('#rule-editor').fill('{bad json')
  await page.locator('#apply-rules').click()
  await page.waitForFunction(() => document.querySelector('#rule-error')?.textContent?.includes('JSON'), undefined, { timeout: 15000 })
  configured = await page.evaluate(() => window.__dynamicDemo.snapshot())
  assert.equal(configured.badgePresent, true)

  await page.locator('[data-example="nullish"]').click()
  assert.ok((await page.locator('#rule-editor').inputValue()).includes('??'))
  await page.locator('#apply-rules').click()
  await page.waitForFunction(() => window.__dynamicDemo.snapshot().badgeColor === 'rgb(0, 128, 0)', undefined, { timeout: 15000 })

  await page.locator('#reset-rules').click()
  await page.waitForFunction(() => window.__dynamicDemo.snapshot().badgeColor === 'rgb(208, 2, 27)', undefined, { timeout: 15000 })
  results.push({ scheme: 'a', case: 'configurable-rules', status: 'PASS' })

  mkdirSync('demos/dynamic-rules/test-results', { recursive: true })
  writeFileSync('demos/dynamic-rules/test-results/results.json', JSON.stringify({
    generatedAt: new Date().toISOString(), status: 'PASS', results,
  }, null, 2))
  console.log(`动态规则 HTML 实测：${results.length}/${results.length} PASS`)
} catch (error) {
  mkdirSync('demos/dynamic-rules/test-results', { recursive: true })
  writeFileSync('demos/dynamic-rules/test-results/results.json', JSON.stringify({
    generatedAt: new Date().toISOString(), status: 'FAIL', error: String(error?.stack ?? error), serverLog, results,
  }, null, 2))
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
