// 桌面端全量字体族名探测。实测结论（Electron 44）：
//  1. 隐藏窗口里没有 window.queryLocalFonts，Local Font Access 不可用；
//  2. macOS 的 system_profiler SPFontsDataType 在本机要 26s，超出任何可接受的交互预算；
//  3. data URL 文档下 FontFace 加载字体文件属于跨源请求，读不到 family；
// 因此主路径是「扫描系统字体目录 + 解析字体文件 name 表」，无需平台特权命令、跨平台一致。
// 与 font-detection.ts（按候选宽度比对）互补：那边回答「模板字体本机有没有」，这边回答「本机有哪些」。
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { normalizeFontQuery } from '@worm-print-platform/core'
import type { Logger } from './logger.js'

/** 结果缓存有效期：全量扫描约 10s，反复开弹框不能每次都付这个代价 */
const CACHE_TTL_MS = 5 * 60_000
/** 单个字体文件上限：中文字体 TTC（如 PingFang.ttc）可达 80MB+，上限须留足；解析只读表头与 name 表 */
const MAX_FONT_FILE_BYTES = 512 * 1024 * 1024
/** 目录递归深度上限：字体子目录通常不超过 3 层 */
const MAX_DIR_DEPTH = 3

export interface FontListDeps {
  logger?: Pick<Logger, 'warn' | 'debug'>
  /** @internal 注入时钟（测试用） */
  now?: () => number
  /** @internal 注入平台（测试用） */
  platform?: NodeJS.Platform
  /** @internal 注入字体目录（测试用） */
  fontDirs?: readonly string[]
}

let cached: { families: readonly string[]; at: number } | undefined

/** 清空进程内缓存（测试用） */
export function resetFontListCache(): void {
  cached = undefined
}

/** 各平台默认字体目录：系统级 + 用户级 */
export function defaultFontDirs(platform: NodeJS.Platform = process.platform): readonly string[] {
  const home = homedir()
  if (platform === 'darwin') {
    return ['/System/Library/Fonts', '/Library/Fonts', join(home, 'Library/Fonts')]
  }
  if (platform === 'win32') {
    const root = process.env.SystemRoot || 'C:\\Windows'
    return [
      join(root, 'Fonts'),
      join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts'),
    ]
  }
  return [
    '/usr/share/fonts',
    '/usr/local/share/fonts',
    join(home, '.fonts'),
    join(home, '.local', 'share', 'fonts'),
  ]
}

/**
 * 取本机全部字体族名（去重、保留首次出现的写法）。
 * 扫描不到任何字体文件时抛 FONT_QUERY_FAILED——「目录不可读」与「本机没有字体」必须区分开。
 */
export async function listInstalledFontFamilies(deps: FontListDeps = {}): Promise<readonly string[]> {
  const now = deps.now ?? Date.now
  if (cached && now() - cached.at < CACHE_TTL_MS) return cached.families

  const platform = deps.platform ?? process.platform
  const dirs = deps.fontDirs ?? defaultFontDirs(platform)
  const files = collectFontFiles(dirs)
  if (!files.length) {
    throw Object.assign(
      new Error(`未在 ${dirs.join('、')} 找到任何字体文件`),
      { code: 'FONT_QUERY_FAILED' },
    )
  }
  const raw: string[] = []
  let failed = 0
  for (const file of files) {
    try {
      raw.push(...readFontFamilies(file))
    } catch (err) {
      failed++
      deps.logger?.debug(`字体文件解析失败：${file}（${(err as Error).message}）`)
    }
  }
  // 全部解析失败才算查询失败；个别文件损坏不该让整列不可用
  if (!raw.length && failed) {
    throw Object.assign(new Error(`${failed} 个字体文件全部解析失败`), { code: 'FONT_QUERY_FAILED' })
  }
  const families = dedupeFamilies(raw)
  cached = { families, at: now() }
  return families
}

/** 族名去重：按 normalizeFontQuery 口径，保留首次出现的大小写与写法 */
export function dedupeFamilies(raw: readonly string[]): readonly string[] {
  const seen = new Set<string>()
  const families: string[] = []
  for (const item of raw) {
    const family = item?.trim()
    if (!family) continue
    const key = normalizeFontQuery(family)
    if (!key || seen.has(key)) continue
    seen.add(key)
    families.push(family)
  }
  return families
}

/** 递归收集字体文件：目录不存在或不可读时跳过，不抛错 */
export function collectFontFiles(dirs: readonly string[]): string[] {
  const out: string[] = []
  for (const dir of dirs) walk(dir, out, 0)
  return out
}

function walk(dir: string, out: string[], depth: number): void {
  if (depth > MAX_DIR_DEPTH) return
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return
  }
  for (const name of entries) {
    const full = join(dir, name)
    let stat
    try {
      stat = statSync(full)
    } catch {
      continue
    }
    if (stat.isDirectory()) {
      walk(full, out, depth + 1)
      continue
    }
    if (!/\.(ttf|otf|ttc)$/i.test(name)) continue
    if (stat.size > MAX_FONT_FILE_BYTES) continue
    out.push(full)
  }
}

/**
 * 解码 name 记录字符串：平台 0/3 为 UTF-16BE。
 * 个别字体的记录长度为奇数（数据损坏或非 UTF-16 记录），swap16 会直接抛错，
 * 这里先截到偶数长度再解码，避免单个坏记录让整个字体文件解析失败。
 */
function decodeName(slice: Buffer, platformID: number): string {
  if (platformID !== 3 && platformID !== 0) return slice.toString('latin1')
  const even = slice.subarray(0, slice.length - (slice.length % 2))
  return Buffer.from(even).swap16().toString('utf16le')
}

/**
 * 解析单个字体文件族的名称：对应多个 face 时逐个返回，同族不同字重只保留一个。
 * 优先英文族名（nameID 16 → 1，platformID 3/0），缺失时退回任意语言，避免只拿到中文名。
 */
export function readFontFamilies(file: string): string[] {
  return parseFontFamilies(readFileSync(file))
}

export function parseFontFamilies(buf: Buffer): string[] {
  const faces: number[] = []
  if (buf.toString('latin1', 0, 4) === 'ttcf') {
    const count = buf.readUInt32BE(8)
    for (let i = 0; i < count; i++) faces.push(buf.readUInt32BE(12 + i * 4))
  } else {
    faces.push(0)
  }
  const families: string[] = []
  for (const base of faces) {
    const family = readFamilyName(buf, base)
    if (family) families.push(family)
  }
  return families
}

interface NameRecord {
  platformID: number
  languageID: number
  nameID: number
  text: string
}

function readFamilyName(buf: Buffer, base: number): string {
  const records = readNameRecords(buf, base)
  // 优先 Windows/Unicode 平台下的 typographic family（16），其次 legacy family（1）
  const prefer = (nameID: number, platformOk: (id: number) => boolean): string => {
    const hit = records.find(r => r.nameID === nameID && platformOk(r.platformID) && r.text)
    return hit ? hit.text : ''
  }
  return prefer(16, id => id === 3 || id === 0)
    || prefer(1, id => id === 3 || id === 0)
    || prefer(16, () => true)
    || prefer(1, () => true)
}

function languageRank(languageID: number): number {
  return languageID === 0x0409 || languageID === 0 ? 0 : 1
}

function readNameRecords(buf: Buffer, base: number): NameRecord[] {
  const numTables = buf.readUInt16BE(base + 4)
  let nameOffset = -1
  for (let i = 0; i < numTables; i++) {
    const record = base + 12 + i * 16
    if (record + 16 > buf.length) return []
    if (buf.toString('latin1', record, record + 4) === 'name') {
      // SFNT 表偏移相对整个文件；TTC 内各 face 共用同一套绝对偏移，不能按 face 起点累加
      nameOffset = buf.readUInt32BE(record + 8)
      break
    }
  }
  if (nameOffset < 0 || nameOffset + 6 > buf.length) return []
  const count = buf.readUInt16BE(nameOffset + 2)
  const stringOffset = nameOffset + buf.readUInt16BE(nameOffset + 4)
  const out: NameRecord[] = []
  for (let i = 0; i < count; i++) {
    const rec = nameOffset + 6 + i * 12
    if (rec + 12 > buf.length) break
    const platformID = buf.readUInt16BE(rec)
    const languageID = buf.readUInt16BE(rec + 4)
    const nameID = buf.readUInt16BE(rec + 6)
    if (nameID !== 1 && nameID !== 16) continue
    const length = buf.readUInt16BE(rec + 8)
    const offset = buf.readUInt16BE(rec + 10)
    const start = stringOffset + offset
    if (start + length > buf.length) continue
    const slice = buf.subarray(start, start + length)
    const text = decodeName(slice, platformID).trim()
    if (text) out.push({ platformID, languageID, nameID, text })
  }
  // 英文语言优先（0x409 美式英语、0 为语言无关），避免把「苹方-简」这类本地化名当成族名
  out.sort((a, b) => languageRank(a.languageID) - languageRank(b.languageID))
  return out
}
