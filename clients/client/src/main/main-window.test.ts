// 设置窗口 IPC 的路径白名单验证：用轻量 mock 捕获 handler，避免启动 Electron。
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const { handlers, openPath, showItemInFolder } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => unknown>(),
  openPath: vi.fn(async () => ''),
  showItemInFolder: vi.fn(),
}))

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  ipcMain: {
    handle: (channel: string, fn: (...args: any[]) => unknown) => { handlers.set(channel, fn) },
  },
  app: { getVersion: () => 'test' },
  shell: { openPath, showItemInFolder },
  dialog: { showOpenDialog: vi.fn() },
  Menu: { setApplicationMenu: vi.fn() },
}))

import { MainWindowManager } from './main-window.js'
import { SETTINGS_IPC } from '../shared/settings-protocol.js'
import { TEMP_PDF_DIR } from './pdf-output.js'

const PDF_DIR = join(tmpdir(), 'worm-print-ipc-test-pdf')
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

function createManager(): MainWindowManager {
  return new MainWindowManager({
    configStore: { current: {} } as never,
    logger: logger as never,
    history: { list: () => [] } as never,
    printerService: {} as never,
    printEngine: {} as never,
    getPort: () => 17521,
    getPdfDir: () => PDF_DIR,
    templateSessions: { list: () => [] } as never,
  })
}

beforeEach(() => {
  handlers.clear()
  openPath.mockClear()
  showItemInFolder.mockClear()
  createManager().registerIpc()
})

describe('OPEN_PDF_DIR 路径白名单', () => {
  it('传入白名单内的目录时打开该目录', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_DIR)!
    expect(await handler({}, join(PDF_DIR, 'nested'))).toBe(join(PDF_DIR, 'nested'))
    expect(openPath).toHaveBeenCalledWith(join(PDF_DIR, 'nested'))
  })

  it('传入白名单外的目录时回退到当前输出目录', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_DIR)!
    expect(await handler({}, '/etc')).toBe(PDF_DIR)
    expect(openPath).toHaveBeenCalledWith(PDF_DIR)
  })

  it('未传目录时打开当前输出目录', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_DIR)!
    expect(await handler({})).toBe(PDF_DIR)
  })
})

describe('OPEN_PDF_FILE 路径白名单', () => {
  it('白名单外的文件被拒绝，不调用系统定位', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_FILE)!
    await expect(handler({}, '/etc/passwd')).rejects.toThrow('PDF 路径不在允许的目录内')
    expect(showItemInFolder).not.toHaveBeenCalled()
  })

  it('空路径被拒绝', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_FILE)!
    await expect(handler({}, '')).rejects.toThrow('缺少 PDF 文件路径')
  })

  it('相似前缀目录被拒绝', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_FILE)!
    await expect(handler({}, `${PDF_DIR}-evil/job.pdf`)).rejects.toThrow('PDF 路径不在允许的目录内')
  })

  it('临时目录下的文件在白名单内', async () => {
    const handler = handlers.get(SETTINGS_IPC.OPEN_PDF_FILE)!
    const file = join(TEMP_PDF_DIR, 'job.pdf')
    // 文件不存在时应报「已不存在」，而不是「路径不在白名单」
    await expect(handler({}, file)).rejects.toThrow('PDF 文件已不存在')
  })
})
