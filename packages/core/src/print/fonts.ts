// packages/print-core/src/print/fonts.ts
// 字体栈与模板字体声明的唯一真实来源：浏览器设计器、服务端 PDF 渲染、桌面客户端打印共用。
// 本模块为纯逻辑，不做任何 IO、不依赖 DOM。

import { t } from '../i18n/index.js'
import { isSfntEmbeddingAllowed } from './sfnt.js'

/** 模板声明的字体文件：`url` 以 '/' 开头时按渲染端 baseUrl 解析，绝对 URL 原样使用 */
export interface PrintFontFile {
  url: string
  /** CSS 字重；缺省 400。必须与模板里元素实际使用的字重一致，否则 Chromium 会合成粗体（度量不同） */
  weight?: number
  /** CSS 字型；缺省 normal */
  style?: 'normal' | 'italic'
}

/**
 * 模板级字体声明：随模板保存，服务端/客户端/浏览器据此生成同一份 @font-face，
 * 从而不依赖各端系统里装了什么字体。
 */
export interface PrintFontDeclaration {
  /** CSS 族名，必须与元素 options.fontFamily 的写法一致 */
  family: string
  /** 设计器下拉里的显示名；缺省用 family */
  label?: string
  /** 旧族名入口：元素 fontFamily 命中其中任一项时，解析到本条声明 */
  aliases?: readonly string[]
  /**
   * 字体文件；缺省或空数组表示「不随模板分发」——直接用渲染机已装的同名离线字体，
   * 本机没有该族名时按全局兜底字体栈渲染（三端字面不保证一致）。
   */
  files?: readonly PrintFontFile[]
}

/** 字体校验问题码：1–3 为阻断级，4–6 默认为告警级（strictWeights 可升级字重缺口） */
export type FontIssueCode =
  | 'FONT_UNDECLARED'
  | 'FONT_NO_ONLINE_URL'
  | 'FONT_STACK_NOT_SUPPORTED'
  | 'FONT_WEIGHT_MISSING'
  | 'FONT_ALIAS_CONFLICT'
  | 'FONT_SYSTEM_FALLBACK'

/**
 * 字体解析策略：
 * - `online-only`：必须随模板提供在线字体文件（三端逐像素一致的严格交付场景）
 * - `system-fallback`：缺少在线文件时使用渲染机已装的同名字体，并给出多端字面可能不一致的告警
 */
export type FontPolicy = 'online-only' | 'system-fallback'

export interface FontIssue {
  code: FontIssueCode
  severity: 'error' | 'warning'
  elementId?: string
  pageIndex?: number
  fontFamily?: string
  message: string
}

export interface CollectFontIssuesOptions {
  /** 是否强制要求声明带在线 URL（默认 true；fontPolicy 为 system-fallback 时自动放宽） */
  requireOnlineUrl?: boolean
  /** 字体相对 URL 的基址；配置后相对路径也视为在线 URL */
  fontBaseUrl?: string
  /** 粗体元素（weight >= 600）缺失粗体字重文件时是否升级为阻断级，默认 false（告警） */
  strictWeights?: boolean
  /** 宿主注入的字体声明（按 family 与模板声明合并，宿主覆盖同 family，aliases 取并集） */
  hostFonts?: readonly PrintFontDeclaration[]
  /** 字体解析策略；缺省 online-only，保持既有严格行为 */
  fontPolicy?: FontPolicy
  /** 渲染机已安装的系统字体族名（fontPolicy 为 system-fallback 时用于降级判定） */
  availableSystemFonts?: readonly string[]
  /** fontFamily 留空时优先尝试的默认族名；缺省按全局兜底字体栈顺序挑选已装字体 */
  defaultFontFamily?: string
}

/**
 * 生成模板声明字体的 @font-face CSS。
 *
 * - `font-display: block`：测量与出图期间绝不能用兜底字体顶上，否则分页按兜底度量算。
 * - 无声明或声明不合法（无族名/无可用 url）时返回空串，调用方可直接拼接。
 */
export function buildFontFaceCss(fonts?: readonly PrintFontDeclaration[]): string {
  const blocks: string[] = []
  for (const font of fonts ?? []) {
    const family = font?.family?.trim()
    if (!family) continue
    const quoted = `"${family.replace(/"/g, '')}"`
    for (const file of font.files ?? []) {
      const url = file?.url?.trim()
      if (!url) continue
      const weight = Number.isFinite(file.weight) ? Number(file.weight) : 400
      const style = file.style === 'italic' ? 'italic' : 'normal'
      blocks.push(
        `@font-face{font-family:${quoted};src:url("${url}")${fontFormatHint(url)};` +
        `font-weight:${weight};font-style:${style};font-display:block;}`,
      )
    }
  }
  return blocks.length ? `${blocks.join('')}\n` : ''
}

/** 按扩展名给出 format 提示；无法判断时不写（让浏览器自行嗅探，避免提示错误导致整条 src 被拒） */
function fontFormatHint(url: string): string {
  const path = url.split(/[?#]/)[0]!.toLowerCase()
  if (path.endsWith('.woff2')) return ' format("woff2")'
  if (path.endsWith('.woff')) return ' format("woff")'
  if (path.endsWith('.ttf')) return ' format("truetype")'
  if (path.endsWith('.otf')) return ' format("opentype")'
  return ''
}

/**
 * 全局兜底字体栈，逐字对齐原 css-builder 中 body 的 font-family 输出。
 * 元素是可直接拼接的合法 CSS 片段：需要引号的族名自带引号，
 * 通用族名（sans-serif）绝不能加引号——加了会被解析为字面字体名而失效。
 */
export const FALLBACK_FONT_STACK: readonly string[] = [
  '"Microsoft YaHei"',
  '"PingFang SC"',
  '"Helvetica Neue"',
  'Arial',
  'sans-serif',
]

/**
 * 把 CSS 值转义为可安全放入双引号包裹的内联样式属性（style="..."）的形式。
 * 属性值中直接出现 `"` 会提前闭合属性，导致其后的声明整条丢失
 * （实测：`style="font-family:"SimSun", Arial"` 解析后 fontFamily 为空串）。
 */
export function escapeInlineStyleValue(cssValue: string): string {
  return cssValue.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

/**
 * 生成 CSS font-family 值：显式族名 + 全局兜底栈。
 * - 未设置/空白 → 纯兜底栈
 * - 值已含逗号 → 视为调用方给出的完整栈，原样前置（不整体加引号，否则整串会变成一个字体名）
 * - 其余 → 作为单个族名加引号后前置
 */
export function toFontFamilyStack(family?: string): string {
  const name = family?.trim()
  if (!name) return FALLBACK_FONT_STACK.join(', ')
  const head = name.includes(',') ? name : `"${name.replace(/"/g, '')}"`
  return [head, ...FALLBACK_FONT_STACK].join(', ')
}

/**
 * 设计器画布用的 font-family：与出图端同一口径补兜底栈。
 * 画布若只写裸族名，本机缺该字体时会退到 UA 默认字体，而出纸走的是兜底栈——两端看到不同的字。
 * 未设置族名时返回 `inherit`，保持「交还 CSS 继承」的既有语义。
 */
export function resolveCanvasFontFamily(
  family?: string,
  fonts?: readonly PrintFontDeclaration[],
): string {
  if (!family) return 'inherit'
  const canonical = resolveFontDeclaration(family, fonts)?.family ?? family
  return toFontFamilyStack(canonical)
}

/** 字体下拉的候选项：`family` 写入模板，`label` 仅供界面展示 */
export interface FontCatalogOption {
  family: string
  label?: string
}

/**
 * 整理字体下拉候选：候选只来自宿主声明的模板字体（随模板分发、三端一致，字体文件授权由使用者自负）。
 * 项目不内置任何字体名档位——替用户预置或陈列第三方授权字体会把版权风险转嫁给设计器与产出物。
 * 去空白、丢空值，族名大小写不敏感去重，保留声明顺序与首次出现的 label。
 */
export function normalizeFontCatalog(
  host?: readonly (FontCatalogOption | null | undefined)[] | null,
): FontCatalogOption[] {
  const out: FontCatalogOption[] = []
  const seen = new Set<string>()
  for (const font of host ?? []) {
    const family = font?.family?.trim()
    if (!family) continue
    const key = family.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const label = font?.label?.trim()
    out.push(label ? { family, label } : { family })
  }
  return out
}

/**
 * 按宿主探测到的本机已装字体名单剔除字体声明：命中者不再生成 @font-face，由 CSS 字体栈落到本机体。
 * 匹配口径与字体下拉一致（normalizeFontQuery），空白族名不参与剔除；不修改入参数组或声明对象。
 */
export function filterFontDeclarations(
  fonts: readonly PrintFontDeclaration[] | undefined,
  installedFamilies: readonly string[] | undefined,
): PrintFontDeclaration[] {
  const installed = new Set((installedFamilies ?? []).map(normalizeFontQuery).filter(Boolean))
  const declarations = fonts ?? []
  if (!installed.size) return [...declarations]
  return declarations.filter(font => {
    const key = normalizeFontQuery(font?.family ?? '')
    return !key || !installed.has(key)
  })
}

/** 在候选中按族名查找（大小写不敏感） */
export function findFontOption(
  fonts: readonly FontCatalogOption[],
  family?: string,
): FontCatalogOption | undefined {
  const key = family?.trim().toLowerCase()
  if (!key) return undefined
  return fonts.find(f => f.family.trim().toLowerCase() === key)
}

/** 下拉选项文案：有展示名时补上真实族名（写入模板的值） */
export function fontOptionLabel(option: FontCatalogOption): string {
  return option.label ? `${option.label}（${option.family}）` : option.family
}

/** 匹配用键：小写并去掉全部空白，使用户输入 `ya hei` 与 `yahei` 等价 */
export function normalizeFontQuery(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '')
}

/**
 * 匹配档位，越小越靠前：
 * 0 完全相等 · 1 前缀 · 2 子串 · 3 子序列（首字母缩写式） · -1 不匹配
 */
function matchRank(nameKey: string, queryKey: string): number {
  if (nameKey === queryKey) return 0
  if (nameKey.startsWith(queryKey)) return 1
  if (nameKey.includes(queryKey)) return 2
  let cursor = 0
  for (const char of nameKey) {
    if (char === queryKey[cursor]) cursor++
    if (cursor === queryKey.length) return 3
  }
  return -1
}

/** 族名与展示名取更优的一档；两者都不命中返回 -1 */
function fontMatchRank(font: FontCatalogOption, queryKey: string): number {
  const byFamily = matchRank(normalizeFontQuery(font.family), queryKey)
  if (!font.label) return byFamily
  const byLabel = matchRank(normalizeFontQuery(font.label), queryKey)
  if (byFamily < 0) return byLabel
  return byLabel < 0 ? byFamily : Math.min(byFamily, byLabel)
}

/**
 * 模糊过滤字体候选：完全相等 > 前缀 > 子串 > 子序列，同档保持候选原有顺序
 * （顺序由宿主声明决定，过滤不应打乱）。族名与展示名（label）都参与匹配，
 * 设计者按业务名搜也能命中。
 */
export function filterFontOptions(
  fonts: readonly FontCatalogOption[],
  query: string,
): FontCatalogOption[] {
  const queryKey = normalizeFontQuery(query.trim())
  if (!queryKey) return [...fonts]
  return fonts
    .map((font, index) => ({ font, index, rank: fontMatchRank(font, queryKey) }))
    .filter(item => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(item => item.font)
}

/** 归一化别名数组：去空白、丢空值、按 normalizeFontQuery 去重并保留声明顺序 */
export function normalizeFontAliases(aliases?: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of aliases ?? []) {
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    if (!trimmed) continue
    const key = normalizeFontQuery(trimmed)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(trimmed)
  }
  return out
}

/**
 * 解析元素 fontFamily 对应的模板字体声明：
 * - 空白或含逗号（多字体栈）返回 undefined
 * - 优先精确匹配 family（按 normalizeFontQuery），其次匹配 aliases（保留声明顺序靠前者）
 */
export function resolveFontDeclaration(
  family: string | undefined,
  fonts: readonly PrintFontDeclaration[] | undefined,
): PrintFontDeclaration | undefined {
  const raw = family?.trim()
  if (!raw || raw.includes(',') || !fonts?.length) return undefined
  const key = normalizeFontQuery(raw)
  if (!key) return undefined
  for (const decl of fonts) {
    if (decl?.family && normalizeFontQuery(decl.family) === key) return decl
  }
  for (const decl of fonts) {
    if (!decl?.aliases?.length) continue
    for (const alias of decl.aliases) {
      if (typeof alias === 'string' && normalizeFontQuery(alias) === key) return decl
    }
  }
  return undefined
}

/**
 * 合并模板字体声明与宿主注入字体声明：
 * 按 normalizeFontQuery(family) 合并——宿主覆盖同 family（files/label），模板独有保留，aliases 取并集。
 */
export function mergeHostAndTemplateFonts(
  templateFonts?: readonly PrintFontDeclaration[],
  hostFonts?: readonly PrintFontDeclaration[],
): PrintFontDeclaration[] {
  const out: PrintFontDeclaration[] = []
  const indexByKey = new Map<string, number>()

  const upsert = (decl: PrintFontDeclaration, preferIncoming: boolean): void => {
    const family = decl?.family?.trim()
    if (!family) return
    const key = normalizeFontQuery(family)
    if (!key) return
    const aliases = normalizeFontAliases(decl.aliases)
    const existingIdx = indexByKey.get(key)
    if (existingIdx === undefined) {
      indexByKey.set(key, out.length)
      out.push({
        family,
        ...(decl.label?.trim() ? { label: decl.label.trim() } : {}),
        ...(aliases.length ? { aliases } : {}),
        ...(decl.files ? { files: [...decl.files] } : {}),
      })
      return
    }
    const prev = out[existingIdx]!
    const mergedAliases = normalizeFontAliases([...(prev.aliases ?? []), ...aliases])
    const base = preferIncoming ? decl : prev
    const fallback = preferIncoming ? prev : decl
    const label = base.label?.trim() || fallback.label?.trim()
    const files = base.files ?? fallback.files
    out[existingIdx] = {
      family: base.family.trim(),
      ...(label ? { label } : {}),
      ...(mergedAliases.length ? { aliases: mergedAliases } : {}),
      ...(files ? { files: [...files] } : {}),
    }
  }

  for (const decl of templateFonts ?? []) upsert(decl, false)
  for (const decl of hostFonts ?? []) upsert(decl, true)
  return out
}

/** 判断字体 URL 是否可视为在线可加载地址（http(s)/data: 或配置了 fontBaseUrl 时的相对路径） */
export function isOnlineFontUrl(url: string, fontBaseUrl?: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  if (/^https?:\/\/|^data:/i.test(trimmed)) return true
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return false
  return Boolean(fontBaseUrl?.trim())
}

/**
 * 按 (weight, style) 选择声明中最接近的字体文件：
 * 精确匹配优先，其次同 style 最近 weight，再次 400/normal，最后首个可用文件。
 */
export function selectNearestFontFile(
  decl: PrintFontDeclaration,
  weight = 400,
  style: 'normal' | 'italic' = 'normal',
  fontBaseUrl?: string,
): PrintFontFile | undefined {
  const candidates = (decl.files ?? []).filter(f => f?.url?.trim() && isOnlineFontUrl(f.url, fontBaseUrl))
  if (!candidates.length) return undefined
  const targetWeight = Number.isFinite(weight) ? weight : 400
  const targetStyle = style === 'italic' ? 'italic' : 'normal'

  let best = candidates[0]!
  let bestScore = Infinity
  for (const file of candidates) {
    const fw = Number.isFinite(file.weight) ? Number(file.weight) : 400
    const fs = file.style === 'italic' ? 'italic' : 'normal'
    const stylePenalty = fs === targetStyle ? 0 : 1000
    const weightDiff = Math.abs(fw - targetWeight)
    const score = stylePenalty + weightDiff
    if (score < bestScore) {
      bestScore = score
      best = file
    }
  }
  return best
}

/** 判定单条 FontIssue 是否属于阻断级（导出前必须拒绝） */
export function isBlockingFontIssue(issue: FontIssue): boolean {
  return issue.severity === 'error'
}

/** 归一化字重：bold/bolder→700、数值原样、字符串数值解析、其余→400。text-width 与 OFD 共用。 */
export function normalizeFontWeight(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase()
    if (lower === 'bold' || lower === 'bolder') return 700
    const n = Number(lower)
    if (Number.isFinite(n)) return n
  }
  return 400
}

// 内部既有调用沿用旧名，避免大范围改名；语义与 normalizeFontWeight 完全一致。
const parseNumericWeight = normalizeFontWeight

const TEXT_BEARING_TYPES = new Set(['text', 'longText', 'pageNumber', 'html', 'barcode', 'qrcode'])

/** 通用族名（浏览器关键字），不是可安装的具体字体，系统字体降级时不参与匹配 */
const GENERIC_FONT_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui',
  'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong',
])

/** 拆分 CSS font-family 值为族名数组：去引号、去空白、丢弃通用族名 */
export function parseFontStack(family: string): string[] {
  return family
    .split(',')
    .map(part => part.trim().replace(/^["']|["']$/g, '').trim())
    .filter(name => name && !GENERIC_FONT_FAMILIES.has(name.toLowerCase()))
}

/** 转义 CSS 字符串内容，覆盖引号、反斜杠、换行与控制字符，避免字体族名破坏样式规则。 */
export function escapeCssString(value: string): string {
  let out = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (char === '\\' || char === '"') {
      out += `\\${char}`
    } else if (code === 0 || (code >= 0x01 && code <= 0x1f) || code === 0x7f) {
      out += `\\${code.toString(16)} `
    } else {
      out += char
    }
  }
  return out
}

/** 系统字体查询：族名 + 期望字重/字型 */
export interface SystemFontQuery {
  family: string
  weight?: number
  style?: 'normal' | 'italic'
}

/** 系统字体命中结果：真实字节与字面元信息（fsType 供调用方做嵌入许可校验） */
export interface SystemFontMatch {
  family: string
  weight?: number
  style?: 'normal' | 'italic'
  bytes: Uint8Array
  /** OS/2 fsType 嵌入许可位；未知时缺省 */
  fsType?: number
  /** 来源标识（文件路径等），仅用于诊断 */
  source?: string
}

/**
 * 系统字体提供者：导出插件通过它读取渲染机已装字体。
 * `listFamilies` 可选，用于把空 fontFamily 解析到默认族；`load` 按族名取字节。
 */
export interface SystemFontProvider {
  listFamilies?: () => Promise<readonly string[]>
  load: (query: SystemFontQuery) => Promise<SystemFontMatch | null>
}

/**
 * 从已装字体中挑选默认族：显式默认 > 全局兜底栈顺序 > 首个已装字体。
 * 无已装字体时回落显式默认（模板声明的默认族可由在线 URL 提供字节）。
 * 通用族名（sans-serif 等）不参与匹配。
 */
export function pickDefaultSystemFontFamily(
  installed: readonly string[],
  preferred?: string,
): string | undefined {
  const available = installed.map(name => name.trim()).filter(Boolean)
  const preferredName = preferred?.trim()
  if (available.length === 0) return preferredName || undefined
  const candidates = [
    ...(preferredName ? [preferredName] : []),
    ...parseFontStack(FALLBACK_FONT_STACK.join(', ')),
  ]
  for (const candidate of candidates) {
    const key = normalizeFontQuery(candidate)
    const hit = available.find(name => normalizeFontQuery(name) === key)
    if (hit) return hit
  }
  return available[0]
}

/** 系统字体回退时的中日韩字体优先序：按平台常见度排列，仅用于挑选可嵌入的默认字体 */
export const CJK_SYSTEM_FONT_PREFERENCE: readonly string[] = [
  'Microsoft YaHei',
  '微软雅黑',
  'Noto Sans SC',
  'Noto Sans CJK SC',
  'Source Han Sans SC',
  '思源黑体',
  'PingFang SC',
  'Hiragino Sans GB',
  'Songti SC',
  'STSong',
  'SimSun',
  '宋体',
  'Heiti SC',
  'Arial Unicode MS',
]

/** 可嵌入的默认系统字体解析结果 */
export interface ResolvedEmbeddableSystemFont {
  family: string
  match: SystemFontMatch
}

/**
 * 解析可嵌入的默认系统字体：按「显式默认 → 中日韩常用族 → 已装族名」顺序逐个尝试，
 * 跳过 OS/2 fsType 禁止嵌入的字体（如 macOS PingFang SC 为 fsType=4），返回首个可嵌入命中。
 * provider 缺失或全部不可嵌入时返回 undefined，由调用方保持原有明确报错。
 */
export async function resolveEmbeddableSystemFontFamily(
  provider: SystemFontProvider | undefined,
  installed: readonly string[] = [],
  preferred?: string,
): Promise<ResolvedEmbeddableSystemFont | undefined> {
  if (!provider) return undefined
  const candidates: string[] = []
  const seen = new Set<string>()
  const push = (name?: string) => {
    const trimmed = name?.trim()
    if (!trimmed) return
    const key = normalizeFontQuery(trimmed)
    if (!key || GENERIC_FONT_FAMILIES.has(key) || seen.has(key)) return
    seen.add(key)
    candidates.push(trimmed)
  }
  push(preferred)
  for (const name of CJK_SYSTEM_FONT_PREFERENCE) push(name)
  for (const name of installed) push(name)

  for (const family of candidates) {
    let match: SystemFontMatch | null = null
    try {
      match = await provider.load({ family, weight: 400, style: 'normal' })
    } catch {
      match = null
    }
    if (!match) continue
    if (match.fsType !== undefined && !isSfntEmbeddingAllowed(match.fsType)) continue
    return { family: match.family, match }
  }
  return undefined
}

interface FontUsageSite {
  family: string | undefined
  weight: number
  elementId?: string
  pageIndex: number
}

function collectElementFontUsages(
  elements: readonly any[] | undefined,
  pageIndex: number,
  out: FontUsageSite[],
): void {
  for (const el of elements ?? []) {
    if (!el || typeof el !== 'object') continue
    const opts = el.options ?? {}
    if (opts.visible === false) continue
    const type = String(el.type ?? el.printElementType?.type ?? '')
    const elId = typeof el.id === 'string' ? el.id : undefined

    if (type === 'table') {
      const defaultFamily: string | undefined = opts.tableDefaultFontFamily ?? opts.fontFamily ?? opts.textStyle?.fontFamily
      const rows = Array.isArray(opts.tableRows) ? opts.tableRows : []
      if (rows.length === 0) {
        out.push({ family: defaultFamily, weight: parseNumericWeight(opts.fontWeight), elementId: elId, pageIndex })
      } else {
        for (const row of rows) {
          for (const cell of row?.cells ?? []) {
            if (!cell || cell.merged) continue
            const cellType = cell.cellType ?? 'text'
            if (cellType === 'image') continue
            const cellFamily: string | undefined = cell.fontFamily ?? cell.textStyle?.fontFamily ?? defaultFamily
            const cellWeight = parseNumericWeight(
              cell.fontWeight ?? cell.textStyle?.fontWeight ?? (row.type === 'header' ? 700 : 400),
            )
            out.push({ family: cellFamily, weight: cellWeight, elementId: elId, pageIndex })
          }
        }
      }
      continue
    }

    if (type === 'flowList') {
      const flowFamily: string | undefined = opts.flowItemFontFamily ?? opts.fontFamily ?? opts.textStyle?.fontFamily
      out.push({ family: flowFamily, weight: parseNumericWeight(opts.fontWeight ?? opts.textStyle?.fontWeight), elementId: elId, pageIndex })
      continue
    }

    const explicitFamily: string | undefined = opts.fontFamily ?? opts.textStyle?.fontFamily
    if (TEXT_BEARING_TYPES.has(type) || explicitFamily !== undefined) {
      out.push({
        family: explicitFamily,
        weight: parseNumericWeight(opts.fontWeight ?? opts.textStyle?.fontWeight),
        elementId: elId,
        pageIndex,
      })
    }
  }
}

/**
 * 扫描单页或多页模板的全部文本样式来源，返回阻断级与告警级字体问题清单；
 * 返回空数组表示所有文本均已显式声明合法字体，可直接导出。
 */
export function collectFontIssues(
  template: { fonts?: readonly PrintFontDeclaration[]; pages?: readonly any[]; header?: { elements?: readonly any[] }; footer?: { elements?: readonly any[] }; elements?: readonly any[] },
  options: CollectFontIssuesOptions = {},
): FontIssue[] {
  const requireOnlineUrl = options.requireOnlineUrl !== false
  const strictWeights = options.strictWeights === true
  const systemFallback = options.fontPolicy === 'system-fallback'
  /**
   * 调用方显式提供清单（含空数组）才认为本机字体可知；
   * 未提供时无法判定兜底是否存在，字体缺失一律不升级为阻断级。
   */
  const systemFontsKnown = options.availableSystemFonts !== undefined
  const installedFonts = new Set(
    (options.availableSystemFonts ?? []).map(normalizeFontQuery).filter(Boolean),
  )
  const isInstalledFamily = (family: string): boolean =>
    installedFonts.has(normalizeFontQuery(family))
  const pickInstalledFamily = (candidates: readonly string[]): string | undefined =>
    candidates.find(candidate => isInstalledFamily(candidate))
  const pickDefaultFamily = (): string | undefined =>
    options.defaultFontFamily?.trim() ||
    pickDefaultSystemFontFamily(options.availableSystemFonts ?? [])
  /** 选择与被查族不同的系统兜底族；显式默认与被查族相同则退回全局兜底栈 */
  const pickFallbackFamily = (exclude: readonly string[]): string | undefined => {
    const isExcluded = (name: string): boolean =>
      exclude.some(item => normalizeFontQuery(item) === normalizeFontQuery(name))
    const explicit = options.defaultFontFamily?.trim()
    if (explicit && !isExcluded(explicit)) return explicit
    const candidate = pickDefaultSystemFontFamily(options.availableSystemFonts ?? [])
    return candidate && !isExcluded(candidate) ? candidate : undefined
  }
  const pages = Array.isArray(template?.pages) && template.pages.length > 0
    ? template.pages
    : [template]

  const allTemplateFonts: PrintFontDeclaration[] = []
  for (const p of pages) {
    if (Array.isArray(p?.fonts)) allTemplateFonts.push(...p.fonts)
  }
  const mergedFonts = mergeHostAndTemplateFonts(allTemplateFonts, options.hostFonts)

  const issues: FontIssue[] = []

  // 1. 别名冲突检查：同一别名同时出现在多条声明中 → FONT_ALIAS_CONFLICT（告警，保留声明顺序靠前者）
  const aliasOwner = new Map<string, string>()
  for (const decl of mergedFonts) {
    for (const alias of normalizeFontAliases(decl.aliases)) {
      const key = normalizeFontQuery(alias)
      const prevOwner = aliasOwner.get(key)
      if (prevOwner && normalizeFontQuery(prevOwner) !== normalizeFontQuery(decl.family)) {
        issues.push({
          code: 'FONT_ALIAS_CONFLICT',
          severity: 'warning',
          fontFamily: alias,
          message: t('font.issue.aliasConflict', {
            alias,
            owner: prevOwner,
            family: decl.family,
          }),
        })
      } else if (!prevOwner) {
        aliasOwner.set(key, decl.family)
      }
    }
  }

  // 2. 遍历所有页面的页眉 / 正文 / 页脚文本样式来源
  const usages: FontUsageSite[] = []
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]
    const pageIndex = i + 1
    collectElementFontUsages(p?.header?.elements, pageIndex, usages)
    collectElementFontUsages(p?.elements, pageIndex, usages)
    collectElementFontUsages(p?.footer?.elements, pageIndex, usages)
  }

  const dedup = new Set<string>()
  const pushUnique = (issue: FontIssue): void => {
    const key = `${issue.code}|${issue.pageIndex ?? ''}|${issue.elementId ?? ''}|${issue.fontFamily ?? ''}`
    if (dedup.has(key)) return
    dedup.add(key)
    issues.push(issue)
  }

  for (const site of usages) {
    const raw = site.family?.trim()
    const pageHint = t('font.issue.pageHint', {
      page: site.pageIndex,
      id: site.elementId ? `（${site.elementId}）` : '',
    })
    const pushSystemFallback = (family: string, reason: string): void => {
      pushUnique({
        code: 'FONT_SYSTEM_FALLBACK',
        severity: 'warning',
        elementId: site.elementId,
        pageIndex: site.pageIndex,
        fontFamily: family,
        message: t('font.issue.systemFallback', { page: pageHint, reason, family }),
      })
    }

    if (!raw) {
      if (systemFallback) {
        const family = pickDefaultFamily()
        if (family) {
          pushSystemFallback(family, t('font.issue.reason.undeclared'))
          continue
        }
        pushUnique({
          code: 'FONT_UNDECLARED',
          severity: systemFontsKnown ? 'error' : 'warning',
          elementId: site.elementId,
          pageIndex: site.pageIndex,
          message: systemFontsKnown
            ? t('font.issue.emptyKnown', { page: pageHint })
            : t('font.issue.emptyUnknown', { page: pageHint }),
        })
        continue
      }
      pushUnique({
        code: 'FONT_UNDECLARED',
        severity: 'error',
        elementId: site.elementId,
        pageIndex: site.pageIndex,
        message: t('font.issue.undeclared', { page: pageHint }),
      })
      continue
    }

    if (raw.includes(',')) {
      if (systemFallback) {
        const parts = parseFontStack(raw)
        const hasOnlinePart = parts.some(part => {
          const decl = resolveFontDeclaration(part, mergedFonts)
          return Boolean(decl?.files?.some(f => f?.url?.trim() && isOnlineFontUrl(f.url, options.fontBaseUrl)))
        })
        if (hasOnlinePart) continue
        const installedPart = pickInstalledFamily(parts)
        if (installedPart) {
          pushSystemFallback(
            installedPart,
            t('font.issue.reason.stackNoOnline', { stack: raw }),
          )
          continue
        }
        const fallbackFamily = pickFallbackFamily(parts)
        if (fallbackFamily) {
          pushSystemFallback(
            fallbackFamily,
            t('font.issue.reason.stackMissing', { stack: raw }),
          )
          continue
        }
      }
      pushUnique({
        code: 'FONT_STACK_NOT_SUPPORTED',
        severity: 'error',
        elementId: site.elementId,
        pageIndex: site.pageIndex,
        fontFamily: raw,
        message: t('font.issue.stackUnsupported', { page: pageHint, stack: raw }),
      })
      continue
    }

    const decl = resolveFontDeclaration(raw, mergedFonts)
    const hasOnline = Boolean(
      decl?.files?.some(f => f?.url?.trim() && isOnlineFontUrl(f.url, options.fontBaseUrl)),
    )

    if (systemFallback && !hasOnline) {
      const family = isInstalledFamily(decl?.family ?? raw) ? (decl?.family ?? raw) : undefined
      if (!family) {
        const fallbackFamily = pickFallbackFamily([raw, ...(decl ? [decl.family] : [])])
        if (fallbackFamily) {
          pushSystemFallback(
            fallbackFamily,
            decl
              ? t('font.issue.reason.fontNoOnline', { family: decl.family })
              : t('font.issue.reason.fontUndeclared', { family: raw }),
          )
          continue
        }
        if (decl) {
          pushUnique({
            code: 'FONT_NO_ONLINE_URL',
            severity: systemFontsKnown ? 'error' : 'warning',
            elementId: site.elementId,
            pageIndex: site.pageIndex,
            fontFamily: decl.family,
            message: systemFontsKnown
              ? t('font.issue.noOnlineKnown', { page: pageHint, family: decl.family })
              : t('font.issue.noOnlineUnknown', { page: pageHint, family: decl.family }),
          })
        } else {
          pushUnique({
            code: 'FONT_UNDECLARED',
            severity: 'error',
            elementId: site.elementId,
            pageIndex: site.pageIndex,
            fontFamily: raw,
            message: t('font.issue.undeclaredNotInstalled', {
              page: pageHint,
              family: raw,
            }),
          })
        }
        continue
      }
      pushSystemFallback(
        family,
        decl
          ? t('font.issue.reason.declaredNoOnline')
          : t('font.issue.reason.undeclared'),
      )
    } else if (!decl) {
      pushUnique({
        code: 'FONT_UNDECLARED',
        severity: 'error',
        elementId: site.elementId,
        pageIndex: site.pageIndex,
        fontFamily: raw,
        message: t('font.issue.undeclaredWithAliases', { page: pageHint, family: raw }),
      })
      continue
    } else if (requireOnlineUrl && !hasOnline) {
      pushUnique({
        code: 'FONT_NO_ONLINE_URL',
        severity: 'error',
        elementId: site.elementId,
        pageIndex: site.pageIndex,
        fontFamily: decl.family,
        message: t('font.issue.noOnlineUrl', { page: pageHint, family: decl.family }),
      })
      continue
    }

    if (decl && site.weight >= 600) {
      const hasBold = Boolean(decl.files?.some(f => (f.weight ?? 400) >= 600))
      if (!hasBold) {
        pushUnique({
          code: 'FONT_WEIGHT_MISSING',
          severity: strictWeights ? 'error' : 'warning',
          elementId: site.elementId,
          pageIndex: site.pageIndex,
          fontFamily: decl.family,
          message: t('font.issue.weightMissing', {
            page: pageHint,
            weight: site.weight,
            family: decl.family,
          }),
        })
      }
    }
  }

  return issues
}
