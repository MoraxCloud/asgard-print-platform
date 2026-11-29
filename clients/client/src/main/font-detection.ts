// 桌面端本机字体探测：Electron 隐藏窗口 + core 的浏览器探测 IIFE，跨平台可用（不依赖 fc-list）。
import { BrowserWindow } from 'electron'
import { normalizeFontQuery } from '@worm-print-platform/core'
import { loadFontDetectionBundle } from '@worm-print-platform/core/node'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from './template-window.js'

/** 桌面端 opt-in 开关：缺省关闭，存量渲染行为不变 */
export function isPreferInstalledFontsEnabled(): boolean {
  return process.env.WORM_PREFER_INSTALLED_FONTS === '1'
}

/** 从模板（单页或多页）收集字体族名，按 normalizeFontQuery 口径去重、保留首次写法 */
export function collectTemplateFontFamilies(template: Record<string, unknown>): string[] {
  const families: string[] = []
  const seen = new Set<string>()
  const add = (fonts: unknown): void => {
    if (!Array.isArray(fonts)) return
    for (const font of fonts) {
      const family = (font as { family?: unknown } | null)?.family
      if (typeof family !== 'string' || !family.trim()) continue
      const key = normalizeFontQuery(family)
      if (!key || seen.has(key)) continue
      seen.add(key)
      families.push(family.trim())
    }
  }
  add(template.fonts)
  if (Array.isArray(template.pages)) {
    for (const page of template.pages) add((page as Record<string, unknown> | null)?.fonts)
  }
  return families
}

/**
 * 探测候选族名中哪些在本机可用；无候选或任何异常都返回空数组（保留全部 URL 字体）。
 */
export async function detectInstalledFontFamiliesForTemplate(families: readonly string[]): Promise<readonly string[]> {
  if (!families.length) return []
  let win: BrowserWindow | undefined
  try {
    win = new BrowserWindow({
      show: false,
      webPreferences: TEMPLATE_WINDOW_WEB_PREFERENCES,
    })
    await win.loadURL('data:text/html,<html><body></body></html>')
    const bundle = loadFontDetectionBundle()
    await win.webContents.executeJavaScript(bundle.source, true)
    const detected = await win.webContents.executeJavaScript(
      `__wormFontDetection.detectInstalledFontFamilies(document, ${JSON.stringify([...families])})`,
      true,
    )
    return Array.isArray(detected) ? detected.filter((name): name is string => typeof name === 'string') : []
  } catch {
    return []
  } finally {
    try { win?.destroy() } catch { /* 窗口已销毁时忽略 */ }
  }
}
