import { describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ options: [] as unknown[] }))

vi.mock('electron', () => ({
  BrowserWindow: class {
    webContents = {
      executeJavaScript: vi.fn(async () => undefined),
      printToPDF: vi.fn(async () => Buffer.from('pdf')),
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

describe('Electron 模板窗口安全配置', () => {
  it('创建 driver 时关闭 Node 集成并启用上下文隔离与沙箱', async () => {
    const { createElectronDriverFactory } = await import('./driver-electron.js')
    const driver = await createElectronDriverFactory().createDriver()

    expect(env.options.at(-1)).toEqual({
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
      },
    })
    await driver.close()
  })
})
