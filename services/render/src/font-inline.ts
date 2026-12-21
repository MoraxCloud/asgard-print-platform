// 服务端出图前把模板声明的在线字体抓成本地 data: URL。
//
// 为什么必须这么做：Playwright 用 page.setContent 装载模板 HTML，文档 origin 为 `null`（about:blank），
// 此时 @font-face 指向 http(s) 属于跨源请求，字体站不返回 Access-Control-Allow-Origin 就会被 Chromium
// 拦下；core 的 waitReady 对字体加载失败只做兜底，于是静默回退系统字体，出图与设计稿字形不一致。
// 内联成 data: URL 后字体随文档走，不再产生任何跨源请求，也不依赖字体站是否可被浏览器直连。

import type {
  MultiPageTemplateData,
  PrintFontDeclaration,
  PrintFontFile,
  PrintTemplateData,
} from '@worm-print-platform/core'

/** 单个字体请求超时：字体站慢不能拖垮整单出图（core 请求预算 30s） */
const FONT_FETCH_TIMEOUT_MS = 5_000

/** 单个字体文件上限：超过则保留原 URL，避免把几十 MB 的字体塞进 HTML */
const MAX_FONT_BYTES = 32 * 1024 * 1024

/** data: URL 缓存：同一字体在多份/多次出图间复用；按累计字节封顶，避免大字体把进程内存撑爆 */
const CACHE_BUDGET_BYTES = 64 * 1024 * 1024
const cache = new Map<string, { dataUrl: string; bytes: number }>()
let cacheBytes = 0

/** 写入缓存并保证累计字节不超预算（FIFO 淘汰最旧的地址） */
function remember(url: string, dataUrl: string, bytes: number): void {
  const prev = cache.get(url)
  if (prev) {
    cache.delete(url)
    cacheBytes -= prev.bytes
  }
  if (bytes > CACHE_BUDGET_BYTES) return
  while (cacheBytes + bytes > CACHE_BUDGET_BYTES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cacheBytes -= cache.get(oldest)?.bytes ?? 0
    cache.delete(oldest)
  }
  cache.set(url, { dataUrl, bytes })
  cacheBytes += bytes
}

const MIME_BY_EXT: Record<string, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
}

export interface InlineFontsOptions {
  /** 相对路径字体基址；缺省回落图片基址，与 core data-binder 的拼接口径一致 */
  fontBaseUrl?: string
  /** 图片基址 */
  baseUrl?: string
  /** 单字体超时 */
  timeoutMs?: number
  /** 注入 fetch，便于测试 */
  fetchImpl?: typeof fetch
}

export interface InlineFontsResult<T> {
  /** 字体已内联的模板/声明 */
  value: T
  /** 内联成功的字体文件数 */
  inlined: number
  /** 内联失败、仍保留原 URL 的字体地址 */
  failed: string[]
}

function pickMime(url: string, contentType: string | null): string {
  const ext = url.split(/[?#]/)[0]!.toLowerCase().split('.').pop() ?? ''
  const byExt = MIME_BY_EXT[ext]
  if (byExt) return byExt
  const declared = (contentType ?? '').split(';')[0]!.trim().toLowerCase()
  return declared.startsWith('font/') ? declared : 'application/octet-stream'
}

/** 与 core data-binder 同口径：只给根相对路径补基址（// 协议相对与绝对 URL 原样返回） */
function withBase(url: string, fontBase?: string): string {
  if (!url.startsWith('/') || url.startsWith('//')) return url
  if (!fontBase) return url
  return `${fontBase.replace(/\/+$/, '')}${url}`
}

/**
 * 抓取一个字体地址并转成 data: URL。
 * 失败（网络错误、非 2xx、超限）返回 null，由调用方保留原 URL 并告警。
 */
async function toDataUrl(
  url: string,
  opts: InlineFontsOptions,
): Promise<string | null> {
  const cached = cache.get(url)
  if (cached) return cached.dataUrl
  const doFetch = opts.fetchImpl ?? fetch
  try {
    const res = await doFetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? FONT_FETCH_TIMEOUT_MS) })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_FONT_BYTES) return null
    const dataUrl = `data:${pickMime(url, res.headers.get('content-type'))};base64,${Buffer.from(bytes).toString('base64')}`
    remember(url, dataUrl, bytes.byteLength)
    return dataUrl
  } catch {
    return null
  }
}

/** 内联一份字体声明数组；仅替换 http(s) 字体文件，其余字段原样保留 */
export async function inlineFontDeclarations(
  fonts: readonly PrintFontDeclaration[] | undefined,
  opts: InlineFontsOptions = {},
): Promise<InlineFontsResult<PrintFontDeclaration[] | undefined>> {
  if (!fonts?.length) return { value: fonts as PrintFontDeclaration[] | undefined, inlined: 0, failed: [] }
  const fontBase = opts.fontBaseUrl ?? opts.baseUrl
  const failed: string[] = []
  let inlined = 0

  const next = await Promise.all(fonts.map(async font => {
    if (!font.files?.length) return font
    const files = await Promise.all(font.files.map(async (file): Promise<PrintFontFile> => {
      const target = withBase(file.url?.trim() ?? '', fontBase)
      if (!/^https?:\/\//i.test(target)) return file
      const dataUrl = await toDataUrl(target, opts)
      if (!dataUrl) {
        failed.push(target)
        return file
      }
      inlined += 1
      return { ...file, url: dataUrl }
    }))
    return { ...font, files }
  }))

  return { value: next, inlined, failed }
}

/**
 * 内联请求级模板字体（顶层 fonts 与多页模板逐页 fonts）。
 * 返回新模板对象，不修改入参。
 */
export async function inlineTemplateFonts(
  templateJson: PrintTemplateData | MultiPageTemplateData,
  opts: InlineFontsOptions = {},
): Promise<InlineFontsResult<PrintTemplateData | MultiPageTemplateData>> {
  const failed: string[] = []
  let inlined = 0

  const inlineOne = async <T extends { fonts?: PrintFontDeclaration[] }>(tpl: T): Promise<T> => {
    const r = await inlineFontDeclarations(tpl.fonts, opts)
    inlined += r.inlined
    failed.push(...r.failed)
    return r.value === tpl.fonts ? tpl : { ...tpl, fonts: r.value }
  }

  const pages = (templateJson as MultiPageTemplateData).pages
  if (Array.isArray(pages)) {
    const nextPages = await Promise.all(pages.map(page => inlineOne(page)))
    return { value: { ...(templateJson as MultiPageTemplateData), pages: nextPages }, inlined, failed }
  }
  return { value: await inlineOne(templateJson as PrintTemplateData), inlined, failed }
}

/** 仅测试用：清空跨请求缓存 */
export function clearFontDataUrlCache(): void {
  cache.clear()
  cacheBytes = 0
}
