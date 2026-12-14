// 浏览器侧系统字体提供者：基于 Local Font Access API（queryLocalFonts）读取本机字体字节。
// 与 Node 端 createNodeSystemFontProvider 对称，供导出插件在 system-fallback 策略下嵌入本机字体。
// 权限由浏览器弹窗授予；未授权/不支持时优雅降级为空字体表，由调用方给出明确错误提示。

import {
  normalizeFontQuery,
  type SystemFontMatch,
  type SystemFontProvider,
  type SystemFontQuery,
} from '../print/fonts.js'
import { extractSfntFace, listSfntFaces, type SfntFaceInfo } from '../print/sfnt.js'

/** Local Font Access API 返回的单个字体面元数据（浏览器实现为 FontData） */
export interface BrowserLocalFontData {
  family: string
  fullName?: string
  postscriptName?: string
  style?: string
  weight?: string
  blob: () => Promise<Blob>
}

export interface BrowserSystemFontProviderOptions {
  /** 字体枚举实现；缺省使用 globalThis.queryLocalFonts（需用户授权） */
  query?: () => Promise<readonly BrowserLocalFontData[]>
}

interface LocalFontAccessGlobal {
  queryLocalFonts?: () => Promise<readonly BrowserLocalFontData[]>
}

/** 当前环境是否支持 Local Font Access API */
export function isLocalFontAccessSupported(): boolean {
  return typeof (globalThis as LocalFontAccessGlobal).queryLocalFonts === 'function'
}

const ITALIC_RE = /italic|oblique/i
const REGULAR_RE = /regular|normal|book|roman/i

function numericWeight(font: BrowserLocalFontData): number {
  const match = /(\d{2,3})/.exec(font.weight ?? '')
  if (match) return Number(match[1])
  const style = `${font.style ?? ''} ${font.fullName ?? ''}`
  if (/black|heavy/i.test(style)) return 900
  if (/extrabold|ultrabold/i.test(style)) return 800
  if (/bold/i.test(style)) return 700
  if (/semibold|demibold/i.test(style)) return 600
  if (/medium/i.test(style)) return 500
  if (/light/i.test(style)) return 300
  if (/thin|hairline/i.test(style)) return 100
  return 400
}

/** 字体面排序分：字型匹配优先，其次字重最接近，常规体加分 */
function scoreFont(font: BrowserLocalFontData, weight: number, style: 'normal' | 'italic'): number {
  let score = 0
  const italic = ITALIC_RE.test(`${font.style ?? ''} ${font.fullName ?? ''}`)
  if (style === 'italic') score += italic ? 10 : -5
  else score += italic ? -5 : 5
  score -= Math.abs(numericWeight(font) - weight) / 100
  if (REGULAR_RE.test(`${font.style ?? ''} ${font.fullName ?? ''}`)) score += 2
  return score
}

/** 在字体集合中挑选与查询最接近的字面：族名匹配优先，再看字型与字重 */
function pickFace(
  faces: readonly SfntFaceInfo[],
  familyKey: string,
  weight: number,
  style: 'normal' | 'italic',
): SfntFaceInfo | undefined {
  let best: SfntFaceInfo | undefined
  let bestScore = Number.NEGATIVE_INFINITY
  for (const face of faces) {
    let score = -Math.abs(face.weight - weight) / 100
    if (face.style === style) score += 10
    if (normalizeFontQuery(face.family) === familyKey) score += 5
    if (score > bestScore) {
      bestScore = score
      best = face
    }
  }
  return best
}

/**
 * 创建浏览器系统字体提供者。
 * `listFamilies` 只返回字体族元数据（不读取字节）；`load` 按需读取匹配字体的 Blob。
 */
export function createBrowserSystemFontProvider(
  options: BrowserSystemFontProviderOptions = {},
): SystemFontProvider {
  let indexPromise: Promise<Map<string, BrowserLocalFontData[]>> | undefined
  let familiesPromise: Promise<readonly string[]> | undefined
  const matchCache = new Map<string, Promise<SystemFontMatch | null>>()

  const query = (): Promise<readonly BrowserLocalFontData[]> => {
    if (options.query) return options.query()
    const access = (globalThis as LocalFontAccessGlobal).queryLocalFonts
    if (typeof access !== 'function') {
      return Promise.reject(new Error('当前浏览器不支持 Local Font Access API（queryLocalFonts）'))
    }
    return access.call(globalThis)
  }

  const getIndex = (): Promise<Map<string, BrowserLocalFontData[]>> => {
    if (!indexPromise) {
      indexPromise = query()
        .then((fonts) => {
          const index = new Map<string, BrowserLocalFontData[]>()
          for (const font of fonts ?? []) {
            const key = normalizeFontQuery(font?.family ?? '')
            if (!key) continue
            const list = index.get(key)
            if (list) list.push(font)
            else index.set(key, [font])
          }
          return index
        })
        .catch((error: unknown) => {
          // 授权被拒或接口异常：本次失败不缓存，下一次调用可重新触发授权
          indexPromise = undefined
          throw error
        })
    }
    return indexPromise
  }

  return {
    async listFamilies(): Promise<readonly string[]> {
      if (!familiesPromise) {
        familiesPromise = getIndex()
          .then((index) => {
            const families: string[] = []
            for (const list of index.values()) {
              const family = list[0]?.family
              if (family) families.push(family)
            }
            return families.sort((a, b) => a.localeCompare(b))
          })
          .catch(() => {
            familiesPromise = undefined
            return [] as readonly string[]
          })
      }
      return familiesPromise
    },

    async load(request: SystemFontQuery): Promise<SystemFontMatch | null> {
      const family = request.family?.trim()
      if (!family) return null
      const familyKey = normalizeFontQuery(family)
      if (!familyKey) return null
      const weight = request.weight ?? 400
      const style = request.style ?? 'normal'
      const cacheKey = `${familyKey}|${weight}|${style}`
      const cached = matchCache.get(cacheKey)
      if (cached) return cached
      const task = loadMatch(family, familyKey, weight, style)
      matchCache.set(cacheKey, task)
      // 未命中不缓存：授权或环境变化后可重试
      task.then((match) => {
        if (!match) matchCache.delete(cacheKey)
      })
      return task
    },
  }

  async function loadMatch(
    family: string,
    familyKey: string,
    weight: number,
    style: 'normal' | 'italic',
  ): Promise<SystemFontMatch | null> {
    let index: Map<string, BrowserLocalFontData[]>
    try {
      index = await getIndex()
    } catch {
      return null
    }
    const candidates = [...(index.get(familyKey) ?? [])].sort(
      (a, b) => scoreFont(b, weight, style) - scoreFont(a, weight, style),
    )

    for (const font of candidates) {
      try {
        const blob = await font.blob()
        const whole = new Uint8Array(await blob.arrayBuffer())
        const faces = listSfntFaces(whole)
        if (!faces.length) continue
        const face = pickFace(faces, familyKey, weight, style) ?? faces[0]!
        const bytes = faces.length === 1 && face.index === 0 ? whole : extractSfntFace(whole, face.index)
        return {
          family: font.family,
          weight: face.weight,
          style: face.style,
          bytes,
          fsType: face.fsType,
          source: font.fullName ?? font.family,
        }
      } catch {
        // 单个字体读取失败不影响其他候选
      }
    }
    return null
  }
}
