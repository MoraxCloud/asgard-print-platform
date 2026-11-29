import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const port = 4317
const baseURL = `http://127.0.0.1:${port}`
const server = spawn('npm', ['run', 'dev', '-w', '@worm-print-platform/render'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    RENDER_API_KEY: 'dynamic-rules-test',
    WORM_ALLOW_ELEMENT_SCRIPT: '1',
    PLAYWRIGHT_CHROME_PATH: process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : process.env.PLAYWRIGHT_CHROME_PATH,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
server.stdout.on('data', chunk => { log = (log + chunk).slice(-6000) })
server.stderr.on('data', chunk => { log = (log + chunk).slice(-6000) })

async function waitHealthy() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseURL}/health`)
      if (response.ok) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`render 服务未就绪\n${log}`)
}

const items = Array.from({ length: 60 }, (_, index) => ({
  name: index === 6 ? '隐藏行条目07' : `明细 ${index + 1}`,
  amount: index % 2 === 0 ? 10 : -5,
  qty: index + 1,
}))
const templateJson = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [
    { id: 'badge', type: 'text', options: {
      left: 10, top: 10, width: 60, height: 12, formatter: 'DYNBADGE',
      script: "return { visible: data.urgent, props: { color: '#d0021b', fontSize: 18 } }",
    } },
    { id: 'probe', type: 'text', options: {
      left: 10, top: 30, width: 60, height: 4, formatter: '占位探针', dynamic: {},
    } },
    { id: 'tbl', type: 'table', options: {
      left: 10, top: 40, width: 190, height: 488,
      dataSource: 'items', tableColWidths: [90, 50, 50], dynamic: {},
      script: "return { rows: [{ index: 6, visible: false }] }",
      tableRows: [
        { type: 'header', height: 8, cells: [{ formatter: '品名' }, { formatter: '金额' }, { formatter: '数量' }] },
        { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }, { formatter: '{items.amount}' }, { formatter: '{items.qty}' }] },
      ],
    } },
  ],
}

try {
  await waitHealthy()
  const response = await fetch(`${baseURL}/render/pdf`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-render-key': 'dynamic-rules-test' },
    body: JSON.stringify({ templateJson, printData: { urgent: false, items } }),
  })
  if (response.status !== 200) throw new Error(`render HTTP ${response.status}: ${await response.text()}`)
  assert.match(response.headers.get('content-type') ?? '', /application\/pdf/)
  const pdf = Buffer.from(await response.arrayBuffer())
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  assert.ok(pdf.length > 1000)
  mkdirSync('demos/dynamic-rules/test-results', { recursive: true })
  writeFileSync('demos/dynamic-rules/test-results/service.pdf', pdf)
  writeFileSync('demos/dynamic-rules/test-results/service.json', JSON.stringify({
    generatedAt: new Date().toISOString(), status: 'PASS', httpStatus: response.status, pdfBytes: pdf.length,
  }, null, 2))
  console.log(`render HTTP PDF 实测：PASS，${pdf.length} 字节`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  server.kill('SIGINT')
}
