/**
 * 同源 PDF 读取与 144 DPI 渲染器（通过 Playwright Chromium + pdfjs-dist）。
 * 同时返回逐页尺寸（mm）、文本层行几何（供 B1/B2 比对）及逐页 PNG（供 B3 像素比对）。
 */

export async function readAndRenderPdf(browserPage, pdfBytes, baseUrl, dpi = 144) {
  const base64Pdf = Buffer.from(pdfBytes).toString('base64')
  const result = await browserPage.evaluate(async ({ b64, urlBase, targetDpi }) => {
    const pdfjs = await import(`${urlBase}/node_modules/pdfjs-dist/build/pdf.min.mjs`)
    pdfjs.GlobalWorkerOptions.workerSrc = `${urlBase}/node_modules/pdfjs-dist/build/pdf.worker.min.mjs`

    const binStr = atob(b64)
    const data = new Uint8Array(binStr.length)
    for (let i = 0; i < binStr.length; i++) data[i] = binStr.charCodeAt(i)

    const loadingTask = pdfjs.getDocument({ data, disableFontFace: false, useSystemFonts: false })
    const pdf = await loadingTask.promise
    const scale = targetDpi / 72
    const ptToMm = 25.4 / 72
    const pages = []

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p)
      const vp1 = page.getViewport({ scale: 1 })
      const widthMm = vp1.width * ptToMm
      const heightMm = vp1.height * ptToMm

      const textContent = await page.getTextContent()
      const lines = []
      const textParts = []
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str) continue
        textParts.push(item.str)
        const tx = item.transform[4] * ptToMm
        const tyFromBottom = item.transform[5] * ptToMm
        const wMm = (item.width ?? 0) * ptToMm
        const hMm = Math.abs(item.height ?? item.transform[3] ?? 0) * ptToMm
        const yMm = heightMm - tyFromBottom - hMm * 0.5
        lines.push({
          text: item.str,
          cxMm: tx + wMm * 0.5,
          cyMm: yMm,
          widthMm: wMm,
          heightMm: hMm,
        })
      }

      const vp = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(vp.width))
      canvas.height = Math.max(1, Math.round(vp.height))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport: vp }).promise
      const pngBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')

      pages.push({
        pageIndex: p - 1,
        widthMm: Number(widthMm.toFixed(3)),
        heightMm: Number(heightMm.toFixed(3)),
        text: textParts.join(''),
        lines,
        pngBase64,
      })
    }

    if (typeof pdf.destroy === 'function') await pdf.destroy()
    else if (typeof loadingTask.destroy === 'function') await loadingTask.destroy()
    return pages
  }, { b64: base64Pdf, urlBase: baseUrl, targetDpi: dpi })

  return result.map(p => ({
    ...p,
    pngBuffer: Buffer.from(p.pngBase64, 'base64'),
  }))
}
