/**
 * 独立的 GB/T 33190-2016 OFD Canvas 渲染器（通过 Playwright Chromium 以 144 DPI 渲染为逐页 PNG）。
 * 严格消费 ofd-reader.mjs 解包后的结构化模型（含内嵌字体字节、路径操作码、CTM、DashPattern、Alpha）。
 */

export async function renderOfdPagesToPng(browserPage, parsedOfd, dpi = 144) {
  const mmToPx = dpi / 25.4
  const fontAssets = Object.values(parsedOfd.fonts).map(f => ({
    id: f.id,
    family: `OFD_Font_${f.id}`,
    base64: f.bytes ? Buffer.from(f.bytes).toString('base64') : '',
  }))
  const mediaAssets = Object.values(parsedOfd.medias).map(m => ({
    id: m.id,
    mime: m.format === 'JPG' ? 'image/jpeg' : 'image/png',
    base64: m.bytes ? Buffer.from(m.bytes).toString('base64') : '',
  }))

  const pngBuffers = []
  for (const page of parsedOfd.pages) {
    const payload = {
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      mmToPx,
      fontAssets,
      mediaAssets,
      objects: page.objects,
    }
    const base64Png = await browserPage.evaluate(async (p) => {
      const styleId = '__ofd_lab_fonts__'
      let styleEl = document.getElementById(styleId)
      if (!styleEl) {
        styleEl = document.createElement('style')
        styleEl.id = styleId
        document.head.appendChild(styleEl)
      }
      styleEl.textContent = p.fontAssets
        .filter(f => f.base64)
        .map(f => `@font-face { font-family: "${f.family}"; src: url("data:font/ttf;base64,${f.base64}") format("truetype"); font-weight: 100 900; }`)
        .join('\n')
      await document.fonts.ready

      const imgCache = new Map()
      for (const m of p.mediaAssets) {
        if (!m.base64) continue
        const img = new Image()
        img.src = `data:${m.mime};base64,${m.base64}`
        await new Promise((res) => { img.onload = res; img.onerror = res })
        imgCache.set(m.id, img)
      }

      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(p.widthMm * p.mmToPx))
      canvas.height = Math.max(1, Math.round(p.heightMm * p.mmToPx))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const s = p.mmToPx

      for (const obj of p.objects) {
        ctx.save()
        const [bx, by, bw, bh] = obj.boundary
        ctx.translate(bx * s, by * s)
        if (obj.alpha !== undefined && obj.alpha < 255) {
          ctx.globalAlpha = Math.max(0, Math.min(1, obj.alpha / 255))
        }

        if (obj.kind === 'path') {
          if (!obj.pathValid || !obj.segments || obj.segments.length === 0) {
            ctx.restore()
            continue
          }
          if (obj.ctm && obj.ctm.length === 6) {
            const [a, b, c, d, e, f] = obj.ctm
            ctx.transform(a, b, c, d, e * s, f * s)
          }
          ctx.beginPath()
          for (const seg of obj.segments) {
            const a = seg.args
            if (seg.op === 'M' || seg.op === 'S') ctx.moveTo(a[0] * s, a[1] * s)
            else if (seg.op === 'L') ctx.lineTo(a[0] * s, a[1] * s)
            else if (seg.op === 'Q') ctx.quadraticCurveTo(a[0] * s, a[1] * s, a[2] * s, a[3] * s)
            else if (seg.op === 'B') ctx.bezierCurveTo(a[0] * s, a[1] * s, a[2] * s, a[3] * s, a[4] * s, a[5] * s)
            else if (seg.op === 'C') ctx.closePath()
          }
          if (obj.fill && obj.fillColorRgb) {
            ctx.fillStyle = `rgb(${obj.fillColorRgb.join(',')})`
            ctx.fill()
          }
          if (obj.stroke && obj.strokeColorRgb) {
            ctx.strokeStyle = `rgb(${obj.strokeColorRgb.join(',')})`
            ctx.lineWidth = Math.max(0.5, (obj.lineWidthMm ?? 0.353) * s)
            if (Array.isArray(obj.dashPattern) && obj.dashPattern.length > 0) {
              ctx.setLineDash(obj.dashPattern.map(v => Math.max(0.5, v * s)))
            }
            ctx.stroke()
          }
        } else if (obj.kind === 'text') {
          if (obj.ctm && obj.ctm.length === 6) {
            const [a, b, c, d, e, f] = obj.ctm
            ctx.transform(a, b, c, d, e * s, f * s)
          }
          const rgb = obj.fillColorRgb ?? [0, 0, 0]
          ctx.fillStyle = `rgb(${rgb.join(',')})`
          const weight = obj.weight && obj.weight >= 600 ? 'bold' : 'normal'
          const fontPx = Math.max(1, obj.sizeMm * s)
          ctx.font = `${weight} ${fontPx}px "OFD_Font_${obj.fontId}", sans-serif`
          ctx.textBaseline = 'alphabetic'
          const chars = Array.from(obj.text ?? '')
          let cx = obj.textX * s
          const cy = obj.textY * s
          for (let idx = 0; idx < chars.length; idx++) {
            ctx.fillText(chars[idx], cx, cy)
            if (idx < (obj.deltaX?.length ?? 0)) {
              cx += obj.deltaX[idx] * s
            }
          }
        } else if (obj.kind === 'image') {
          const img = imgCache.get(obj.resourceId)
          if (img) {
            if (obj.ctm && obj.ctm.length === 6) {
              const [a, b, c, d, e, f] = obj.ctm
              // OFD ImageObject CTM 将 1x1 单位正方形映射到目标矩形
              ctx.transform(a * s, b * s, c * s, d * s, e * s, f * s)
              ctx.drawImage(img, 0, 0, 1, 1)
            } else {
              ctx.drawImage(img, 0, 0, bw * s, bh * s)
            }
          }
        }
        ctx.restore()
      }

      return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
    }, payload)

    pngBuffers.push(Buffer.from(base64Png, 'base64'))
  }
  return pngBuffers
}
