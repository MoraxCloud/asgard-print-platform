import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from './template-window.js'

const env = vi.hoisted(() => ({ options: [] as unknown[] }))

vi.mock('electron', () => ({
  BrowserWindow: class {
    webContents = {
      executeJavaScript: vi.fn(async () => undefined),
      print: vi.fn((_options: unknown, callback: (success: boolean) => void) => callback(true)),
    }
    loadFile = vi.fn(async () => undefined)
    loadURL = vi.fn(async () => undefined)
    isDestroyed = (): boolean => false
    destroy = vi.fn()

    constructor(options: unknown) {
      env.options.push(options)
    }
  },
}))

vi.mock('node:fs', () => ({
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  writeFileSync: vi.fn(),
}))

afterEach(() => {
  vi.useRealTimers()
  env.options.length = 0
})

describe('模板窗口配置消费者', () => {
  it('打印宿主窗口使用统一安全配置', async () => {
    const { getPrintHostWindow, destroyPrintHostWindow } = await import('./print-host.js')
    getPrintHostWindow()
    expect(env.options.at(-1)).toEqual({
      show: false,
      webPreferences: TEMPLATE_WINDOW_WEB_PREFERENCES,
    })
    destroyPrintHostWindow()
  })

  it('HTML 直打印窗口使用统一安全配置', async () => {
    vi.useFakeTimers()
    const { printHtmlDocument } = await import('./html-printer.js')
    await printHtmlDocument('<html></html>', {
      silent: true,
      printBackground: true,
      copies: 1,
      pageSize: { width: 60000, height: 40000 },
      margins: { marginType: 'none' },
    })
    expect(env.options.at(-1)).toEqual({
      show: false,
      webPreferences: TEMPLATE_WINDOW_WEB_PREFERENCES,
    })
    const written = String(vi.mocked(writeFileSync).mock.calls[0]?.[1] ?? '')
    expect(written).toContain('data-worm-print-csp="true"')
    expect(written).toContain("script-src 'none'")
  })
})
