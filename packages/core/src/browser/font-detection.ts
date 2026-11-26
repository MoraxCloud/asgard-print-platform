// 浏览器侧本机字体探测：canvas 宽度比对，不依赖 document.fonts.check（不存在的字体也返回 true）。
// 仅做「族名是否可渲染」的粗粒度判断；探测失败一律视为未命中，由调用方保留 URL 字体。
import { normalizeFontQuery } from '../print/fonts.js'

export interface FontDetectionOptions {
  /** 探测文本：需同时覆盖中文与拉丁字形 */
  sampleText?: string
  /** 已知系统自带的对照族名 */
  referenceFamily?: string
}

const DEFAULT_SAMPLE_TEXT = '打印字体测试 ABC abc 123'

/**
 * 探测候选族名中哪些在本机可用：用「候选 + 对照族名」与「仅对照族名」的渲染宽度差判断。
 * 结果按候选原写法（去首尾空白）返回，大小写/空白不敏感去重；输入数组不被修改。
 */
export function detectInstalledFontFamilies(
  doc: Document,
  candidates: readonly string[],
  options: FontDetectionOptions = {},
): readonly string[] {
  const sampleText = options.sampleText ?? DEFAULT_SAMPLE_TEXT
  const reference = (options.referenceFamily ?? 'monospace').trim() || 'monospace'
  const ctx = doc.createElement('canvas').getContext('2d')
  if (!ctx) return []

  ctx.font = `16px ${reference}`
  const referenceWidth = ctx.measureText(sampleText).width

  const installed: string[] = []
  const seen = new Set<string>()
  for (const raw of candidates ?? []) {
    const family = raw?.trim()
    if (!family) continue
    const key = normalizeFontQuery(family)
    if (!key || seen.has(key)) continue
    seen.add(key)
    try {
      ctx.font = `16px "${family.replace(/"/g, '')}", ${reference}`
      if (Math.abs(ctx.measureText(sampleText).width - referenceWidth) > 0.5) installed.push(family)
    } catch {
      // 单个候选探测异常 → 未命中，保留 URL 兜底
    }
  }
  return installed
}
