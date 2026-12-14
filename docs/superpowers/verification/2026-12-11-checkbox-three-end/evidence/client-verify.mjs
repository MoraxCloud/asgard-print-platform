// checkboxLabel 三端验收 · 客户端端（真实 Electron 客户端 + MCP 预览渲染，不打印）
// 证据：print_preview_template 走客户端完整渲染管线（测量→分页→出纸 HTML→隐藏窗口截图）返回 PNG；
//       同一模板勾选版 vs 未勾选版做像素差分，勾选图形必须消失而方框边框保留。
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const require = createRequire(import.meta.url)
const { PNG } = require('pngjs')

const OUT = '/Users/worm/worm-print-platform/docs/superpowers/verification/2026-12-11-checkbox-three-end/evidence'
mkdirSync(OUT, { recursive: true })
const results = []
const check = (name, fn) => {
  try { const d = fn(); results.push({ name, ok: true }); console.log('PASS', name, d ?? '') }
  catch (e) { results.push({ name, ok: false }); console.log('FAIL', name, e.message) }
}

const config = JSON.parse(readFileSync(`${process.env.HOME}/Library/Application Support/@worm-print-platform/client/config.json`, 'utf8'))
const token = config.pairingToken
if (!token) throw new Error('客户端 config.json 无 pairingToken')
const template = JSON.parse(readFileSync(`${OUT}/template.json`, 'utf8'))
const unchecked = structuredClone(template)
for (const el of unchecked.elements) el.options.checked = false

const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1:17521/mcp'), {
  requestInit: { headers: { Authorization: `Bearer ${token}` } },
})
const client = new Client({ name: 'checkbox-verify', version: '1.0.0' })
await client.connect(transport)

let tools = []
try {
  const list = await client.listTools()
  tools = list.tools.map(t => t.name)
  check('客户端 MCP 工具清单含 print_preview_template', () => {
    if (!tools.includes('print_preview_template')) throw new Error(`工具=${tools.join(',')}`)
    return `${tools.length} 个工具`
  })

  const preview = async (tpl, tag) => {
    const res = await client.callTool({
      name: 'print_preview_template',
      arguments: { templateJson: tpl, printData: {}, scale: 2 },
    })
    if (res.isError) throw new Error(`MCP 渲染失败：${res.content?.[0]?.text?.slice(0, 800)}`)
    const text = res.content.find(c => c.type === 'text')?.text ?? ''
    const image = res.content.find(c => c.type === 'image')
    if (!image?.data) throw new Error('未返回 PNG')
    writeFileSync(`${OUT}/client-${tag}.png`, Buffer.from(image.data, 'base64'))
    writeFileSync(`${OUT}/client-${tag}.txt`, text)
    return { text, png: PNG.sync.read(Buffer.from(image.data, 'base64')) }
  }
  const mixed = await preview(template, 'checked')
  const base = await preview(unchecked, 'unchecked')

  const mmToPx = png => png.width / 210 // A4 宽 210mm
  const countColor = (png, x0, y0, x1, y1, pred) => {
    const k = mmToPx(png)
    let n = 0
    for (let y = Math.max(0, Math.floor(y0 * k)); y < Math.min(png.height, Math.ceil(y1 * k)); y++) {
      for (let x = Math.max(0, Math.floor(x0 * k)); x < Math.min(png.width, Math.ceil(x1 * k)); x++) {
        const i = (y * png.width + x) * 4
        if (pred(png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3])) n++
      }
    }
    return n
  }
  const reddish = (r, g, b, a) => a > 200 && r > 150 && g < 120 && b < 140
  const bluish = (r, g, b, a) => a > 200 && b > 150 && r < 120
  const dark = (r, g, b, a) => a > 200 && r < 120 && g < 120 && b < 120

  check('客户端 PNG：A4@2x 尺寸', () => {
    const k = mmToPx(mixed.png)
    const wMm = mixed.png.width / k, hMm = mixed.png.height / k
    if (Math.abs(wMm - 210) > 1 || Math.abs(hMm - 297) > 1) throw new Error(`${mixed.png.width}×${mixed.png.height}px = ${wMm.toFixed(1)}×${hMm.toFixed(1)}mm`)
    return `${mixed.png.width}×${mixed.png.height}px`
  })
  check('客户端 PNG：cb-a 红色勾存在，未勾选版消失', () => {
    const on = countColor(mixed.png, 30, 30, 38, 38, reddish)
    const off = countColor(base.png, 30, 30, 38, 38, reddish)
    if (on < 20) throw new Error(`勾选版红色像素=${on}`)
    if (off !== 0) throw new Error(`未勾选版仍有红色像素=${off}`)
    return `勾选 ${on}px → 未勾选 ${off}px`
  })
  check('客户端 PNG：cb-d 蓝色填充存在，未勾选版消失', () => {
    const on = countColor(mixed.png, 82, 70, 90, 78, bluish)
    const off = countColor(base.png, 82, 70, 90, 78, bluish)
    if (on < 100) throw new Error(`勾选版蓝色像素=${on}`)
    if (off !== 0) throw new Error(`未勾选版仍有蓝色像素=${off}`)
    return `勾选 ${on}px → 未勾选 ${off}px`
  })
  check('客户端 PNG：方框边框在未勾选版仍保留（不是整块没渲染）', () => {
    const border = countColor(base.png, 30, 30, 38, 38, dark)
    if (border < 20) throw new Error(`未勾选版 cb-a 边框暗像素=${border}`)
    return `未勾选版边框暗像素=${border}`
  })
  check('客户端 PNG：标签文本渲染（左标签区域有暗像素）', () => {
    const text = countColor(mixed.png, 40, 50, 60, 58, dark)
    if (text < 10) throw new Error(`标签暗像素=${text}`)
    return `暗像素=${text}`
  })
  check('客户端文本回读：elementBoxes 与模板几何一致（cb-a 8×8@20,20；cb-c 60×8@20,40）', () => {
    const info = JSON.parse(mixed.text)
    const boxes = Object.fromEntries((info.elementBoxes ?? []).map(b => [b.id, b]))
    if (Object.keys(boxes).length !== 7) throw new Error(`elementBoxes=${Object.keys(boxes).length}`)
    const expect = { 'cb-a': [20, 20, 8, 8], 'cb-c': [20, 40, 60, 8], 'cb-d': [20, 60, 60, 8] }
    for (const [id, [l, t, w, h]] of Object.entries(expect)) {
      const b = boxes[id]
      if (!b) throw new Error(`缺 ${id}`)
      if (Math.abs(b.leftMm - l) > 0.2 || Math.abs(b.topMm - t) > 0.2 || Math.abs(b.widthMm - w) > 0.2 || Math.abs(b.heightMm - h) > 0.2) {
        throw new Error(`${id}=(${b.leftMm},${b.topMm}) ${b.widthMm}×${b.heightMm}mm`)
      }
    }
    return '7 个元素包围盒与模板一致'
  })
} finally {
  await client.close()
}

const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
