const { app, BrowserWindow } = require('electron')
const { writeFileSync, mkdirSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { loadExecutorBundle } = require('@worm-print-platform/core/node')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const html = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'"></head><body></body></html>`
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await win.webContents.executeJavaScript(loadExecutorBundle().source, true)
  const result = await win.webContents.executeJavaScript(`globalThis.__wormDom.runElementScript(document, {
    elementId: 'badge',
    source: "return { visible: data.urgent, props: { color: '#d0021b', fontSize: 18 } }",
    data: { urgent: false },
    options: {}
  }, 2000)`)
  const resolvedHtml = join(process.cwd(), 'demos/dynamic-rules/test-results/browser-hidden.html')
  if (existsSync(resolvedHtml)) await win.loadFile(resolvedHtml)
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
  const output = join(process.cwd(), 'demos/dynamic-rules/test-results/electron.pdf')
  mkdirSync(join(process.cwd(), 'demos/dynamic-rules/test-results'), { recursive: true })
  writeFileSync(output, pdf)
  const ok = result?.visible === false && result?.props?.color === '#d0021b' && pdf.subarray(0, 5).toString() === '%PDF-'
  console.log(JSON.stringify({ status: ok ? 'PASS' : 'FAIL', result, pdfBytes: pdf.length, output }))
  win.destroy()
  app.exit(ok ? 0 : 1)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
