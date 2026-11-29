import { describe, it, expect, vi, afterEach } from 'vitest'

const { mockExecuteJavaScript, mockWindow, MockBrowserWindow } = vi.hoisted(() => {
  const mockExecuteJavaScript = vi.fn(async (code: string) =>
    code.includes('detectInstalledFontFamilies(document') ? ['Ma Shan Zheng'] : undefined)
  const mockWindow = {
    loadURL: vi.fn(async () => {}),
    webContents: { executeJavaScript: mockExecuteJavaScript },
    destroy: vi.fn(),
  }
  const MockBrowserWindow = vi.fn(function () { return mockWindow })
  return { mockExecuteJavaScript, mockWindow, MockBrowserWindow }
})

vi.mock('electron', () => ({ BrowserWindow: MockBrowserWindow }))
vi.mock('@worm-print-platform/core/node', () => ({
  loadFontDetectionBundle: () => ({ source: '/* iife */ __wormFontDetection', version: '1' }),
}))

import {
  collectTemplateFontFamilies,
  detectInstalledFontFamiliesForTemplate,
  isPreferInstalledFontsEnabled,
} from './font-detection.js'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from './template-window.js'

afterEach(() => {
  delete process.env.WORM_PREFER_INSTALLED_FONTS
  vi.clearAllMocks()
})

describe('client 本机字体探测', () => {
  it('从模板字体族名探测本机已装名单，并在无候选时直接返回空数组', async () => {
    expect(await detectInstalledFontFamiliesForTemplate([])).toEqual([])
    expect(MockBrowserWindow).not.toHaveBeenCalled()
  })

  it('注入探测 IIFE 后按候选执行探测并关闭窗口', async () => {
    const names = await detectInstalledFontFamiliesForTemplate(['Ma Shan Zheng'])
    expect(names).toEqual(['Ma Shan Zheng'])
    expect(mockExecuteJavaScript).toHaveBeenCalledWith(expect.stringContaining('__wormFontDetection'), true)
    expect(mockWindow.destroy).toHaveBeenCalled()
  })

  it('探测窗口使用统一安全配置', async () => {
    await detectInstalledFontFamiliesForTemplate(['Ma Shan Zheng'])
    expect(MockBrowserWindow).toHaveBeenCalledWith({
      show: false,
      webPreferences: TEMPLATE_WINDOW_WEB_PREFERENCES,
    })
  })

  it('收集模板 fonts 与 pages[].fonts 的族名并去重', () => {
    expect(collectTemplateFontFamilies({
      fonts: [{ family: 'Demo' }, { family: 'demo' }],
      pages: [{ fonts: [{ family: 'Ma Shan Zheng' }, { family: '  ' }] }],
    })).toEqual(['Demo', 'Ma Shan Zheng'])
  })

  it('开关缺省为 false，仅环境变量为 1 时开启', () => {
    expect(isPreferInstalledFontsEnabled()).toBe(false)
    process.env.WORM_PREFER_INSTALLED_FONTS = '1'
    expect(isPreferInstalledFontsEnabled()).toBe(true)
  })
})
