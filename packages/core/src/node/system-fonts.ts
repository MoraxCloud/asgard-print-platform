// Node 宿主专用的系统字体探测：扫描本机字体目录，解析族名/字重/字型与嵌入许可，
// 并按需读取字节（TTC 集合自动抽取指定字面）。浏览器端不得 import 本文件。
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, extname, join } from 'node:path'
import { normalizeFontQuery, type SystemFontProvider } from '../print/fonts.js'
import { extractSfntFace, listSfntFaces } from '../print/sfnt.js'

const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.ttc', '.otc'])
const DEFAULT_MAX_DEPTH = 4

export interface NodeSystemFontFace {
  family: string
  weight: number
  style: 'normal' | 'italic'
  /** 字体文件绝对路径 */
  path: string
  /** 字体集合中的字面索引 */
  faceIndex: number
  /** OS/2 嵌入许可位 */
  fsType: number
}

export interface NodeSystemFontLoadResult extends NodeSystemFontFace {
  bytes: Uint8Array
}

export interface NodeSystemFontResolverOptions {
  /** 覆盖默认字体目录；缺省按平台常见目录 + WORM_PRINT_SYSTEM_FONT_DIRS 环境变量 */
  dirs?: readonly string[]
  /** 目录递归深度上限，默认 4 */
  maxDepth?: number
}

export interface NodeSystemFontResolver {
  /** 去重后的已装字体族名（保留首次出现顺序） */
  listFamilies(): Promise<string[]>
  /** 按族名/字重/字型挑选最接近的字面并读取字节；未安装返回 null */
  load(family: string, weight?: number, style?: 'normal' | 'italic'): Promise<NodeSystemFontLoadResult | null>
}

/** 平台默认字体目录（含环境变量追加项） */
export function defaultSystemFontDirs(): string[] {
  const fromEnv = (process.env.WORM_PRINT_SYSTEM_FONT_DIRS ?? '')
    .split(delimiter)
    .map(item => item.trim())
    .filter(Boolean)
  const home = homedir()
  let platformDirs: string[]
  if (process.platform === 'darwin') {
    platformDirs = [
      '/System/Library/Fonts',
      '/System/Library/Fonts/Supplemental',
      '/Library/Fonts',
      join(home, 'Library/Fonts'),
    ]
  } else if (process.platform === 'win32') {
    platformDirs = [
      join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts'),
      join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts'),
    ]
  } else {
    platformDirs = [
      '/usr/share/fonts',
      '/usr/local/share/fonts',
      join(home, '.fonts'),
      join(home, '.local/share/fonts'),
    ]
  }
  return [...fromEnv, ...platformDirs]
}

async function collectFontFiles(dir: string, depth: number, maxDepth: number, out: string[]): Promise<void> {
  if (depth > maxDepth) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectFontFiles(path, depth + 1, maxDepth, out)
    } else if (entry.isFile() && FONT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      out.push(path)
    }
  }
}

function scoreFace(face: NodeSystemFontFace, weight: number, style: 'normal' | 'italic'): number {
  const stylePenalty = face.style === style ? 0 : 1000
  return stylePenalty + Math.abs(face.weight - weight)
}

/**
 * 创建系统字体解析器：首次调用时扫描并缓存索引，目录缺失/文件损坏均安全跳过。
 */
export function createNodeSystemFontResolver(
  options: NodeSystemFontResolverOptions = {},
): NodeSystemFontResolver {
  const dirs = options.dirs ? [...options.dirs] : defaultSystemFontDirs()
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH
  let indexPromise: Promise<Map<string, NodeSystemFontFace[]>> | undefined

  const buildIndex = async (): Promise<Map<string, NodeSystemFontFace[]>> => {
    const files: string[] = []
    for (const dir of dirs) await collectFontFiles(dir, 0, maxDepth, files)
    const index = new Map<string, NodeSystemFontFace[]>()
    for (const path of files) {
      let bytes: Uint8Array
      try {
        bytes = new Uint8Array(await readFile(path))
      } catch {
        continue
      }
      for (const face of listSfntFaces(bytes)) {
        if (!face.family) continue
        const key = normalizeFontQuery(face.family)
        if (!key) continue
        const entry: NodeSystemFontFace = {
          family: face.family,
          weight: face.weight,
          style: face.style,
          path,
          faceIndex: face.index,
          fsType: face.fsType,
        }
        const list = index.get(key)
        if (list) list.push(entry)
        else index.set(key, [entry])
      }
    }
    return index
  }

  const getIndex = (): Promise<Map<string, NodeSystemFontFace[]>> => {
    if (!indexPromise) indexPromise = buildIndex()
    return indexPromise
  }

  return {
    async listFamilies(): Promise<string[]> {
      const index = await getIndex()
      const seen = new Set<string>()
      const out: string[] = []
      for (const faces of index.values()) {
        const family = faces[0]?.family
        if (!family || seen.has(family)) continue
        seen.add(family)
        out.push(family)
      }
      return out
    },

    async load(family: string, weight = 400, style: 'normal' | 'italic' = 'normal'): Promise<NodeSystemFontLoadResult | null> {
      const key = normalizeFontQuery(family)
      if (!key) return null
      const index = await getIndex()
      const candidates = index.get(key)
      if (!candidates?.length) return null
      let best = candidates[0]!
      let bestScore = Infinity
      for (const face of candidates) {
        const score = scoreFace(face, weight, style)
        if (score < bestScore) {
          bestScore = score
          best = face
        }
      }
      let bytes: Uint8Array
      try {
        bytes = new Uint8Array(await readFile(best.path))
      } catch {
        return null
      }
      const faces = listSfntFaces(bytes)
      if (faces.length > 1) bytes = extractSfntFace(bytes, best.faceIndex)
      return { ...best, bytes }
    },
  }
}

/** 把 Node 字体解析器适配为导出插件使用的 SystemFontProvider */
export function createNodeSystemFontProvider(
  resolver: NodeSystemFontResolver = createNodeSystemFontResolver(),
): SystemFontProvider {
  return {
    listFamilies: () => resolver.listFamilies(),
    load: async query => {
      const result = await resolver.load(query.family, query.weight, query.style)
      if (!result) return null
      return {
        family: result.family,
        weight: result.weight,
        style: result.style,
        bytes: result.bytes,
        fsType: result.fsType,
        source: result.path,
      }
    },
  }
}
