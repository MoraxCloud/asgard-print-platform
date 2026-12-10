const { app, BrowserWindow } = require('electron')
const { writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const input = join(process.cwd(), 'demos/dynamic-rules/test-results/browser-a-hidden.html')
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  await win.loadFile(input)
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
  const output = join(process.cwd(), 'demos/dynamic-rules/test-results/electron-a.pdf')
  mkdirSync(join(process.cwd(), 'demos/dynamic-rules/test-results'), { recursive: true })
  writeFileSync(output, pdf)
  const ok = pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 1000
  console.log(JSON.stringify({ status: ok ? 'PASS' : 'FAIL', pdfBytes: pdf.length, output }))
  win.destroy()
  app.exit(ok ? 0 : 1)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
