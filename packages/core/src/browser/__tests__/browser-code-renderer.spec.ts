// @vitest-environment happy-dom
import { describe, it, expect, beforeAll } from 'vitest'
import { browserCodeRenderer } from '../browser-code-renderer.js'
import { MM_PER_INCH } from '../../unit-system.js'

// happy-dom 不实现 canvas 2d 上下文；jsbarcode 文本测量需要 getContext('2d')，
// 真实浏览器原生支持，此处补最小桩以覆盖渲染路径。
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as any
  proto.getContext = function () {
    return {
      font: '',
      measureText: (text: string) => ({ width: String(text).length * 8 }),
    }
  }
})

describe('browserCodeRenderer 二维码', () => {
  it('合法码值输出 SVG rect 矩阵', () => {
    const svg = browserCodeRenderer.render('https://example.com/order/123', 'qrcode', {
      qrCodeLevel: 'M',
    })
    expect(svg).toContain('<svg')
    expect(svg).toContain('viewBox="0 0')
    expect(svg).toContain('<rect')
    expect(svg).toContain('shape-rendering="crispEdges"')
  })

  it('纠错级别 H 与 L 均正常输出', () => {
    expect(browserCodeRenderer.render('A', 'qrcode', { qrCodeLevel: 'H' })).toContain('<svg')
    expect(browserCodeRenderer.render('A', 'qrcode', { qrCodeLevel: 'L' })).toContain('<svg')
  })

  it('非法纠错级别回退 M 不抛错', () => {
    expect(browserCodeRenderer.render('test', 'qrcode', { qrCodeLevel: 'X' })).toContain('<svg')
  })

  it('静区按 qrQuietZone 出图：缺省 0 模块（码面铺满），2 / 4 各自改变 viewBox 边长', () => {
    // 码值 'qrcode' 在 M 级下为 21 模块，每模块 4 用户单位
    const dim = (opts: Parameters<typeof browserCodeRenderer.render>[2]) => {
      const m = /viewBox="0 0 (\d+) \1"/.exec(browserCodeRenderer.render('qrcode', 'qrcode', opts))
      if (!m) throw new Error('viewBox 未按预期输出')
      return Number(m[1])
    }
    const face = 21 * 4
    expect(dim(undefined)).toBe(face)
    expect(dim({ qrQuietZone: 0 })).toBe(face)
    expect(dim({ qrQuietZone: 4 })).toBe(face + 2 * 4 * 4)
    // 负数按 0 处理（静区不可能为负），非法值回退默认 0
    expect(dim({ qrQuietZone: -3 })).toBe(face)
    expect(dim({ qrQuietZone: Number.NaN })).toBe(face)
  })

  it('前景色写入模块 fill：未设置与非法值都回退缺省黑（存量逐字节一致）', () => {
    const d1 = browserCodeRenderer.render('qrcode', 'qrcode', {})
    expect(d1).toContain('fill="#000"')
    // 非法值不得进入 SVG 属性（防 data URI 属性逃逸）
    const bad = browserCodeRenderer.render('qrcode', 'qrcode', { qrForegroundColor: 'red;"><svg/onload=' })
    expect(bad).toBe(d1)
    expect(bad).not.toContain('onload')
  })

  it('合法前景色写入全部模块 fill', () => {
    const svg = browserCodeRenderer.render('qrcode', 'qrcode', { qrForegroundColor: '#fff' })
    expect(svg).toContain('fill="#fff"')
    expect(svg).not.toContain('fill="#000"')
  })
})

describe('browserCodeRenderer 条形码', () => {
  it('CODE128 合法码值输出 SVG', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', { barcodeType: 'CODE128' })
    expect(svg).toContain('<svg')
    // jsbarcode SVG 渲染产物包含 rect（条）或 path
    expect(/<(rect|path)/.test(svg)).toBe(true)
  })

  it('默认码制 CODE128 兜底', () => {
    expect(browserCodeRenderer.render('ABC-123', 'barcode', {})).toContain('<svg')
  })
})

describe('browserCodeRenderer 条形码打印质量（热敏出纸清晰度）', () => {
  it('关闭条边缘抗锯齿（crispEdges），与二维码一致', () => {
    // 灰边像素会被热敏头阈值化，导致条宽进一步失真
    expect(browserCodeRenderer.render('12345678', 'barcode', {})).toContain('shape-rendering="crispEdges"')
  })

  it('左右静区各 10 模块（79 模块码值 → 图形宽度 99 模块）', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {})
    expect(svg).toMatch(/viewBox="0 0 99 /)
  })

  it('静区按 barQuietZone 出图：缺省 10 模块，填 0 即把这 20 模块全部换成条宽', () => {
    // '12345678' 走 CODE128C → 码值 79 模块；barWidth 缺省 2 → 每模块 1 用户单位
    const widthOf = (opts: Parameters<typeof browserCodeRenderer.render>[2]) => {
      const m = /viewBox="0 0 (\d+) /.exec(browserCodeRenderer.render('12345678', 'barcode', opts))
      if (!m) throw new Error('viewBox 未按预期输出')
      return Number(m[1])
    }
    expect(widthOf(undefined)).toBe(99)
    expect(widthOf({ barQuietZone: 10 })).toBe(99)
    expect(widthOf({ barQuietZone: 0 })).toBe(79)
    expect(widthOf({ barQuietZone: 4 })).toBe(87)
    // 负数按 0（0 是合法档）；小数向下取整；非法值回退缺省 10
    expect(widthOf({ barQuietZone: -5 })).toBe(79)
    expect(widthOf({ barQuietZone: 3.7 })).toBe(85)
    expect(widthOf({ barQuietZone: Number.NaN })).toBe(99)
  })

  it('条宽倍率上限抬到 8：每模块 1mm，静区照旧 10 模块 → 99 模块宽即 99mm', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', { barWidth: 8 })
    expect(svg).toMatch(/width="99mm"/)
  })

  it('提供 printerDpi 时尺寸写成恰好整数个打印点（mm）', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {
      printerDpi: 203, targetWidthMm: 56.4, targetHeightMm: 14.1,
    })
    const widthMm = Number(/width="([\d.]+)mm"/.exec(svg)?.[1])
    const heightMm = Number(/height="([\d.]+)mm"/.exec(svg)?.[1])
    expect(widthMm).toBeGreaterThan(0)
    expect(heightMm).toBeGreaterThan(0)
    // 折算回打印点必须是整数，否则打印机仍会各自取整
    expect((widthMm * 203) / MM_PER_INCH).toBeCloseTo(Math.round((widthMm * 203) / MM_PER_INCH), 6)
    expect((heightMm * 203) / MM_PER_INCH).toBeCloseTo(Math.round((heightMm * 203) / MM_PER_INCH), 6)
    // 不得超出可用框
    expect(widthMm).toBeLessThanOrEqual(56.4)
    expect(heightMm).toBeLessThanOrEqual(14.1)
  })

  it('未设 printerDpi 时按条宽折算 mm 尺寸（99×44 模块 × 0.25mm）', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {})
    expect(svg).toMatch(/width="24.75mm"/)
    expect(svg).toMatch(/height="11mm"/)
  })

  it('条宽加倍 → 尺寸同比加倍（barWidth 是尺寸的第一来源）', () => {
    const thin = browserCodeRenderer.render('12345678', 'barcode', {})
    const thick = browserCodeRenderer.render('12345678', 'barcode', { barWidth: 4 })
    const w = (s: string) => Number(/width="([\d.]+)mm"/.exec(s)?.[1])
    expect(w(thick)).toBeCloseTo(w(thin) * 2, 9)
  })

  it('可用框放不下首选尺寸时等比缩小到框内（宁可缩小，也不让条码溢出元素框）', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {
      printerDpi: 203, targetWidthMm: 56.4, targetHeightMm: 0.5,
    })
    const widthMm = Number(/width="([\d.]+)mm"/.exec(svg)?.[1])
    const heightMm = Number(/height="([\d.]+)mm"/.exec(svg)?.[1])
    expect(heightMm).toBeCloseTo(0.5, 6)
    // 等比：宽高比保持 99:44
    expect(widthMm / heightMm).toBeCloseTo(99 / 44, 6)
  })

  it('打印机分辨率下可用宽度不足：按整数点逐级缩小，始终保持点对齐', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {
      printerDpi: 203, targetWidthMm: 15, targetHeightMm: 14.1,
    })
    const widthMm = Number(/width="([\d.]+)mm"/.exec(svg)?.[1])
    const heightMm = Number(/height="([\d.]+)mm"/.exec(svg)?.[1])
    expect(widthMm).toBeLessThanOrEqual(15)
    expect((widthMm * 203) / MM_PER_INCH).toBeCloseTo(Math.round((widthMm * 203) / MM_PER_INCH), 6)
    expect((heightMm * 203) / MM_PER_INCH).toBeCloseTo(Math.round((heightMm * 203) / MM_PER_INCH), 6)
  })
})

describe('browserCodeRenderer 降级契约', () => {
  it('空码值抛错（由渲染管线捕获后降级文本占位）', () => {
    expect(() => browserCodeRenderer.render('', 'barcode')).toThrow()
    expect(() => browserCodeRenderer.render('', 'qrcode')).toThrow()
  })
})

describe('browserCodeRenderer 条形码条高（barHeightMm，只算条区不含文字）', () => {
  const sizeOf = (opts: Parameters<typeof browserCodeRenderer.render>[2]) => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', opts)
    return {
      widthMm: Number(/width="([\d.]+)mm"/.exec(svg)?.[1]),
      heightMm: Number(/height="([\d.]+)mm"/.exec(svg)?.[1]),
    }
  }

  it('未填条高逐毫米不变（99×44 模块 × 0.25mm）', () => {
    expect(sizeOf({})).toEqual({ widthMm: 24.75, heightMm: 11 })
  })

  it('填 20mm：条区按期望兑现成 80 模块（整图 94 模块 × 0.25 = 23.5mm），条宽一分不损', () => {
    const size = sizeOf({ barHeightMm: 20 })
    expect(size.heightMm).toBeCloseTo(23.5, 6)
    expect(size.widthMm).toBeCloseTo(24.75, 6)
  })

  it('框高 14.1mm 装不下期望 20mm：条高让位到 42 模块，条宽仍是 0.25mm/模块', () => {
    const size = sizeOf({ barHeightMm: 20, targetWidthMm: 56.4, targetHeightMm: 14.1 })
    expect(size.heightMm).toBeCloseTo(14, 6)
    expect(size.heightMm).toBeLessThanOrEqual(14.1)
    expect(size.widthMm).toBeCloseTo(24.75, 6)
  })

  it('粒度跟着条宽走：barWidth=4（0.5mm/模块）填 10mm → 条区 20 模块', () => {
    const size = sizeOf({ barWidth: 4, barHeightMm: 10 })
    expect(size.heightMm).toBeCloseTo(16.5, 6)
    expect(size.widthMm).toBeCloseTo(49.5, 6)
  })

  it('填 0 与非法值回退缺省档，不改变出纸', () => {
    for (const barHeightMm of [0, -5, Number.NaN]) {
      expect(sizeOf({ barHeightMm })).toEqual({ widthMm: 24.75, heightMm: 11 })
    }
  })

  it('设了 printerDpi 时条高同样落在整数打印点上', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', { barHeightMm: 20, printerDpi: 203 })
    const heightMm = Number(/height="([\d.]+)mm"/.exec(svg)?.[1])
    // 0.25mm 在 203dpi 下吸附到 2 点 = 0.25025mm/模块，20mm ÷ 该粒度 = 80 模块 → 整图 94 模块
    expect(heightMm).toBeCloseTo(94 * (2 * MM_PER_INCH / 203), 6)
    expect((heightMm * 203) / MM_PER_INCH).toBeCloseTo(Math.round((heightMm * 203) / MM_PER_INCH), 6)
  })
})

describe('browserCodeRenderer SVG 子集契约（供 export-pdf 矢量解析锁定）', () => {
  const ALLOWED_TAGS = new Set(['svg', 'rect', 'path', 'g', 'text'])
  const ALLOWED_G_ATTRS = new Set(['transform', 'fill', 'style'])

  function assertSvgSubsetContract(svg: string): void {
    const parser = new DOMParser()
    const doc = parser.parseFromString(svg, 'image/svg+xml')
    const all = Array.from(doc.querySelectorAll('*'))
    expect(all.length).toBeGreaterThan(0)
    for (const el of all) {
      const tag = el.tagName.toLowerCase()
      expect(ALLOWED_TAGS.has(tag), `意外的 SVG 标签 <${tag}> 超出 export-pdf 子集契约`).toBe(true)
      if (tag === 'g') {
        for (const attr of Array.from(el.attributes)) {
          expect(ALLOWED_G_ATTRS.has(attr.name.toLowerCase()), `<g> 出现未约定属性 ${attr.name}`).toBe(true)
          if (attr.name.toLowerCase() === 'transform') {
            // transform 仅允许 translate(...)，防止引入 scale/rotate/matrix 静默错位
            const stripped = attr.value.replace(/translate\s*\([^)]*\)/gi, '').trim()
            expect(stripped, `<g transform="${attr.value}"> 含 translate 以外的变换`).toBe('')
          }
        }
      }
    }
  }

  it('条码（含/不含下方文本）与二维码产物均严格落在约定 SVG 子集内', () => {
    const samples = [
      browserCodeRenderer.render('221005-0007-0012', 'barcode', { showText: true, barWidth: 2 }),
      browserCodeRenderer.render('221005-0007-0012', 'barcode', { showText: false, barWidth: 2 }),
      browserCodeRenderer.render('https://example.com/item/1', 'qrcode', { qrQuietZone: 0 }),
      browserCodeRenderer.render('https://example.com/item/1', 'qrcode', { qrQuietZone: 4 }),
    ]
    for (const svg of samples) {
      assertSvgSubsetContract(svg)
    }
  })

  it('传入 fontFamily 时透传给 jsbarcode <text>，保证三端条码数字字形同源', () => {
    const svg = browserCodeRenderer.render('12345678', 'barcode', {
      showText: true,
      fontFamily: 'Noto Sans SC',
    })
    assertSvgSubsetContract(svg)
    expect(svg).toContain('<text')
    expect(svg).toContain('Noto Sans SC')
  })
})
