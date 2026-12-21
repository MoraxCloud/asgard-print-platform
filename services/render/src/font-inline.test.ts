import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  clearFontDataUrlCache,
  inlineFontDeclarations,
  inlineTemplateFonts,
} from './font-inline.js'

/** 最小的合法 ttf 头 4 字节即可，内联只关心字节与 MIME，不解析字形 */
const FONT_BYTES = Buffer.from([0x00, 0x01, 0x00, 0x00, 0xde, 0xad, 0xbe, 0xef])
const BASE64_BODY = FONT_BYTES.toString('base64')

let server: Server
let origin = ''
const hits: string[] = []

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.push(req.url ?? '')
    if (req.url === '/fonts/ok.ttf') {
      res.writeHead(200, { 'content-type': 'font/ttf' })
      res.end(FONT_BYTES)
      return
    }
    if (req.url === '/fonts/type-less.ttf') {
      // 不带 content-type：只能靠扩展名判定 MIME
      res.writeHead(200)
      res.end(FONT_BYTES)
      return
    }
    if (req.url === '/fonts/woff2.woff2') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.end(FONT_BYTES)
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
})

beforeEach(() => {
  clearFontDataUrlCache()
  hits.length = 0
})

describe('inlineFontDeclarations', () => {
  it('把 http 字体抓成 data: URL 并保留字重/字型', async () => {
    const res = await inlineFontDeclarations([
      { family: 'ZCOOL KuaiLe', files: [{ url: `${origin}/fonts/ok.ttf`, weight: 400, style: 'normal' }] },
    ])
    expect(res.inlined).toBe(1)
    expect(res.failed).toEqual([])
    expect(res.value?.[0]?.files?.[0]?.url).toBe(`data:font/ttf;base64,${BASE64_BODY}`)
    expect(res.value?.[0]?.files?.[0]?.weight).toBe(400)
    expect(res.value?.[0]?.family).toBe('ZCOOL KuaiLe')
  })

  it('按扩展名兜底 MIME，避免字体站不带 content-type 时整条 src 被拒', async () => {
    const res = await inlineFontDeclarations([
      { family: 'A', files: [{ url: `${origin}/fonts/type-less.ttf` }] },
      { family: 'B', files: [{ url: `${origin}/fonts/woff2.woff2` }] },
    ])
    expect(res.value?.[0]?.files?.[0]?.url).toBe(`data:font/ttf;base64,${BASE64_BODY}`)
    expect(res.value?.[1]?.files?.[0]?.url).toBe(`data:font/woff2;base64,${BASE64_BODY}`)
  })

  it('根相对路径按字体基址拼绝对地址后内联（与 core data-binder 同口径）', async () => {
    const res = await inlineFontDeclarations(
      [{ family: 'A', files: [{ url: '/fonts/ok.ttf' }] }],
      { fontBaseUrl: `${origin}/` },
    )
    expect(res.inlined).toBe(1)
    expect(res.value?.[0]?.files?.[0]?.url).toBe(`data:font/ttf;base64,${BASE64_BODY}`)
  })

  it('抓取失败时保留原 URL 并上报，不阻断出图', async () => {
    const missing = `${origin}/fonts/missing.ttf`
    const res = await inlineFontDeclarations([{ family: 'A', files: [{ url: missing }] }])
    expect(res.inlined).toBe(0)
    expect(res.failed).toEqual([missing])
    expect(res.value?.[0]?.files?.[0]?.url).toBe(missing)
  })

  it('data: 与非 http(s) 地址原样保留，不发起请求', async () => {
    const inline = 'data:font/ttf;base64,AAAA'
    const res = await inlineFontDeclarations([
      { family: 'A', files: [{ url: inline }] },
      { family: 'B', files: [{ url: 'file:///tmp/a.ttf' }] },
    ])
    expect(res.inlined).toBe(0)
    expect(hits).toEqual([])
    expect(res.value?.[0]?.files?.[0]?.url).toBe(inline)
    expect(res.value?.[1]?.files?.[0]?.url).toBe('file:///tmp/a.ttf')
  })

  it('同一地址复用缓存，不重复下载', async () => {
    const url = `${origin}/fonts/ok.ttf`
    await inlineFontDeclarations([{ family: 'A', files: [{ url }] }])
    await inlineFontDeclarations([{ family: 'A', files: [{ url }] }])
    expect(hits.filter(h => h === '/fonts/ok.ttf')).toHaveLength(1)
  })

  it('未声明文件的字体原样返回', async () => {
    const fonts = [{ family: 'A' }]
    const res = await inlineFontDeclarations(fonts)
    expect(res.value).toEqual(fonts)
    expect(hits).toEqual([])
  })
})

describe('inlineTemplateFonts', () => {
  it('内联顶层 fonts 且不修改入参', async () => {
    const tpl = { fonts: [{ family: 'A', files: [{ url: `${origin}/fonts/ok.ttf` }] }] }
    const res = await inlineTemplateFonts(tpl as never)
    expect(res.inlined).toBe(1)
    expect((res.value as typeof tpl).fonts[0]!.files![0]!.url).toBe(`data:font/ttf;base64,${BASE64_BODY}`)
    expect(tpl.fonts[0]!.files[0]!.url).toBe(`${origin}/fonts/ok.ttf`)
  })

  it('多页模板逐页内联 fonts', async () => {
    const tpl = {
      pages: [
        { fonts: [{ family: 'A', files: [{ url: `${origin}/fonts/ok.ttf` }] }] },
        { fonts: [{ family: 'B', files: [{ url: `${origin}/fonts/type-less.ttf` }] }] },
      ],
    }
    const res = await inlineTemplateFonts(tpl as never)
    expect(res.inlined).toBe(2)
    const pages = (res.value as typeof tpl).pages
    expect(pages[0]!.fonts[0]!.files[0]!.url.startsWith('data:font/ttf;base64,')).toBe(true)
    expect(pages[1]!.fonts[0]!.files[0]!.url.startsWith('data:font/ttf;base64,')).toBe(true)
  })

  it('没有字体声明时原样返回同一对象', async () => {
    const tpl = { paperSize: 'A4' }
    const res = await inlineTemplateFonts(tpl as never)
    expect(res.value).toBe(tpl)
    expect(res.inlined).toBe(0)
  })
})
