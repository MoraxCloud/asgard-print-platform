// template-renderer 单元测试：离屏渲染窗口安全配置与产帧管线、CDP 整页截图链路顺序与参数、
// 错误码归类、分阶段 error 日志、双 rAF 短超时兜底、共享 20s 预算、超时安全 detach 与资源清理。
// electron / core 管线全部替身；withTimeout 保留真实实现以验证超时清理与 SerialGate 释放。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { existsSync } from 'node:fs'
import vm from 'node:vm'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from './template-window.js'

interface CdpCall {
  method: string
  params: Record<string, unknown> | undefined
}

interface FakeWindowRecord {
  destroyed: boolean
  destroy: () => void
  size: { width: number; height: number }
  webPreferences: unknown
  events: string[]
  cdpCalls: CdpCall[]
  webContents: {
    on: ReturnType<typeof vi.fn>
    setFrameRate: ReturnType<typeof vi.fn>
    startPainting: ReturnType<typeof vi.fn>
    setZoomFactor: ReturnType<typeof vi.fn>
    capturePage: ReturnType<typeof vi.fn>
    executeJavaScript: ReturnType<typeof vi.fn>
    debugger: {
      attach: ReturnType<typeof vi.fn>
      detach: ReturnType<typeof vi.fn>
      isAttached: () => boolean
      sendCommand: ReturnType<typeof vi.fn>
    }
  }
}

/** 构造合法 24 字节 PNG 头（签名 + IHDR 宽高），供 readImageDimensions 解析 */
function makeFakePngBase64(width: number, height: number): string {
  const buf = Buffer.alloc(24)
  // PNG 签名
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0)
  // IHDR 块长度（13 字节）与类型标记
  buf.writeUInt32BE(13, 8)
  buf.write('IHDR', 12, 'latin1')
  buf.writeUInt32BE(width, 16)
  buf.writeUInt32BE(height, 20)
  return buf.toString('base64')
}

const env = vi.hoisted(() => ({
  failConstruct: false,
  failOffscreenSetup: undefined as 'on' | 'setFrameRate' | 'startPainting' | undefined,
  failLoad: false,
  failAttach: false,
  failDetach: false,
  failCdpMethod: undefined as string | undefined,
  hangCdpMethod: undefined as string | undefined,
  failJsStage: undefined as 'injectExecutor' | 'removeAndRaf' | 'readElementRects' | undefined,
  hangWaitResources: false,
  /** 覆盖 Page.captureScreenshot 返回值；为 'use-default' 时按视口 × dpr × clip.scale 生成合法 PNG */
  captureOverride: 'use-default' as unknown,
  prepareError: undefined as unknown,
  prepareElapsedMs: 0,
  /** 覆盖 prepareDocument 替身的返回值；缺省单页 A4 portrait */
  prepared: undefined as
    | { pageCount: number; paperMm: { width: number; height: number }; pagePaperMm?: Array<{ width: number; height: number }>; html: string }
    | undefined,
  /** 文档里的 .print-page 总数（删除非目标页脚本返回该值） */
  pagesInDoc: 1,
  events: [] as string[],
  windows: [] as FakeWindowRecord[],
}))

const fsEnv = vi.hoisted(() => ({
  written: [] as string[],
  failRmSync: false,
}))

const budget = vi.hoisted(() => ({ timeoutMs: [] as number[] }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    writeFileSync: vi.fn((...args: [string, string, BufferEncoding]) => {
      fsEnv.written.push(args[0])
      return actual.writeFileSync(args[0], args[1], args[2])
    }),
    rmSync: vi.fn((...args: Parameters<typeof actual.rmSync>) => {
      env.events.push('rmSync')
      if (fsEnv.failRmSync) {
        const err = Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
        throw err
      }
      return actual.rmSync(...args)
    }),
  }
})

vi.mock('electron', () => {
  class FakeBrowserWindow {
    size = { width: 0, height: 0 }
    webPreferences: unknown
    destroyed = false
    events: string[] = []
    cdpCalls: CdpCall[] = []
    private attached = false
    private lastMetrics = { width: 0, height: 0, deviceScaleFactor: 1 }

    isDestroyed = (): boolean => this.destroyed

    destroy = (): void => {
      this.events.push('destroy')
      env.events.push('destroy')
      this.destroyed = true
    }

    loadFile = vi.fn(async () => {
      this.events.push('loadFile')
      env.events.push('loadFile')
      if (env.failLoad) throw new Error('加载失败')
    })

    webContents: FakeWindowRecord['webContents']

    constructor(options?: { width?: number; height?: number; webPreferences?: unknown }) {
      this.size = { width: options?.width ?? 0, height: options?.height ?? 0 }
      this.webPreferences = options?.webPreferences

      const dbg = {
        attach: vi.fn((_version?: string) => {
          this.events.push('debugger.attach')
          env.events.push('debugger.attach')
          if (env.failAttach) throw new Error('调试器挂载失败')
          this.attached = true
        }),
        detach: vi.fn(() => {
          this.events.push('debugger.detach')
          env.events.push('debugger.detach')
          if (env.failDetach) throw new Error('调试器分离失败')
          this.attached = false
        }),
        isAttached: (): boolean => this.attached,
        sendCommand: vi.fn(async (method: string, params?: Record<string, unknown>) => {
          this.events.push(method)
          env.events.push(method)
          this.cdpCalls.push({ method, params })
          if (env.hangCdpMethod === method) {
            return new Promise(() => {})
          }
          if (env.failCdpMethod === method) {
            throw new Error(`CDP 命令失败: ${method}`)
          }
          if (method === 'Emulation.setDeviceMetricsOverride' && params) {
            this.lastMetrics = {
              width: Number(params.width ?? 0),
              height: Number(params.height ?? 0),
              deviceScaleFactor: Number(params.deviceScaleFactor ?? 1),
            }
            return {}
          }
          if (method === 'Page.captureScreenshot') {
            if (env.captureOverride !== 'use-default') return env.captureOverride
            const clip = params?.clip as { width?: number; height?: number; scale?: number } | undefined
            const clipScale = clip?.scale ?? 1
            const baseW = clip?.width ?? this.lastMetrics.width
            const baseH = clip?.height ?? this.lastMetrics.height
            const pixelW = Math.round(baseW * this.lastMetrics.deviceScaleFactor * clipScale)
            const pixelH = Math.round(baseH * this.lastMetrics.deviceScaleFactor * clipScale)
            return { data: makeFakePngBase64(pixelW, pixelH) }
          }
          return {}
        }),
      }

      this.webContents = {
        on: vi.fn((event: string) => {
          this.events.push(`webContents.on:${event}`)
          env.events.push(`webContents.on:${event}`)
          if (env.failOffscreenSetup === 'on') throw new Error('绑定 paint 失败')
        }),
        setFrameRate: vi.fn((fps: number) => {
          this.events.push(`setFrameRate:${fps}`)
          env.events.push(`setFrameRate:${fps}`)
          if (env.failOffscreenSetup === 'setFrameRate') throw new Error('设置帧率失败')
        }),
        startPainting: vi.fn(() => {
          this.events.push('startPainting')
          env.events.push('startPainting')
          if (env.failOffscreenSetup === 'startPainting') throw new Error('启动离屏绘制失败')
        }),
        setZoomFactor: vi.fn(),
        capturePage: vi.fn(async () => ({
          toPNG: () => Buffer.from('legacy'),
          getSize: () => ({ width: 794, height: 1123 }),
        })),
        executeJavaScript: vi.fn(async (code: unknown) => {
          const src = String(code)
          if (src.includes('/* executor */')) {
            this.events.push('injectExecutor')
            env.events.push('injectExecutor')
            if (env.failJsStage === 'injectExecutor') throw new Error('注入执行器失败')
            return undefined
          }
          if (src.includes('readElementRects')) {
            this.events.push('readElementRects')
            env.events.push('readElementRects')
            if (env.failJsStage === 'readElementRects') throw new Error('元素测量失败')
            return [{ id: 'e1', left: 0, top: 0, width: 10, height: 5 }]
          }
          if (src.includes('.print-page')) {
            this.events.push('removeNonTargetPages')
            env.events.push('removeNonTargetPages')
            if (env.failJsStage === 'removeAndRaf') throw new Error('移除非目标页失败')
            return env.pagesInDoc
          }
          return undefined
        }),
        debugger: dbg,
      }

      if (env.failConstruct) throw new Error('窗口创建失败')
      env.windows.push(this)
    }
  }
  return { BrowserWindow: FakeBrowserWindow }
})

vi.mock('@worm-print-platform/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@worm-print-platform/core')>()),
  prepareDocument: vi.fn(async () => {
    if (env.prepareElapsedMs > 0) vi.advanceTimersByTime(env.prepareElapsedMs)
    if (env.prepareError !== undefined) throw env.prepareError
    return env.prepared ?? {
      pageCount: 1,
      paperMm: { width: 210, height: 297 },
      html: '<html></html>',
    }
  }),
}))

vi.mock('@worm-print-platform/core/node', () => ({
  loadExecutorBundle: () => ({ source: '/* executor */' }),
}))

vi.mock('./html-printer.js', () => ({
  waitResourcesReady: vi.fn(async () => {
    env.windows.at(-1)?.events.push('waitResourcesReady')
    env.events.push('waitResourcesReady')
    if (env.hangWaitResources) return new Promise(() => {})
  }),
}))

vi.mock('./with-timeout.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./with-timeout.js')>()
  return {
    ...actual,
    withTimeout: vi.fn(async <T>(run: () => Promise<T>, options: Parameters<typeof actual.withTimeout>[1]) => {
      budget.timeoutMs.push(options.timeoutMs)
      return actual.withTimeout(run, options)
    }),
  }
})

function codeOf(err: unknown): string | undefined {
  return err && typeof err === 'object' ? (err as { code?: string }).code : undefined
}

function withCode(code: string): Error {
  return Object.assign(new Error(`原始报错 ${code}`), { code })
}

function findCdpCall(win: FakeWindowRecord, method: string): CdpCall | undefined {
  return win.cdpCalls.find(c => c.method === method)
}

function makeLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }
}

async function render(
  options: { page?: number; scale?: number; logger?: ReturnType<typeof makeLogger> } = {},
): Promise<unknown> {
  const { createTemplateRenderer } = await import('./template-renderer.js')
  const renderer = createTemplateRenderer({
    runtime: {} as never,
    ...(options.logger ? { logger: options.logger } : {}),
  })
  return renderer.renderTemplatePage({
    templateJson: { paperSize: 'A4' },
    page: options.page ?? 1,
    scale: options.scale ?? 1,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  env.failConstruct = false
  env.failOffscreenSetup = undefined
  env.failLoad = false
  env.failAttach = false
  env.failDetach = false
  env.failCdpMethod = undefined
  env.hangCdpMethod = undefined
  env.failJsStage = undefined
  env.hangWaitResources = false
  env.captureOverride = 'use-default'
  env.prepareError = undefined
  env.prepareElapsedMs = 0
  env.prepared = undefined
  env.pagesInDoc = 1
  env.events.length = 0
  env.windows.length = 0
  fsEnv.written.length = 0
  fsEnv.failRmSync = false
  budget.timeoutMs.length = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.resetModules()
})

describe('classifyRenderError', () => {
  it.each(['RENDER_TIMEOUT', 'CLIENT_TIMEOUT'])('%s 归类为 bridge 的 RENDER_TIMEOUT', async (code) => {
    const { classifyRenderError } = await import('./template-renderer.js')
    let caught: unknown
    try {
      classifyRenderError(withCode(code))
    } catch (e) {
      caught = e
    }
    expect(codeOf(caught)).toBe('RENDER_TIMEOUT')
    expect((caught as Error).message).toContain('未完成')
  })

  it('NO_PRINTABLE_PAGE 原样透传为 bridge 的 NO_PRINTABLE_PAGE', async () => {
    const { classifyRenderError } = await import('./template-renderer.js')
    let caught: unknown
    try {
      classifyRenderError(withCode('NO_PRINTABLE_PAGE'))
    } catch (e) {
      caught = e
    }
    expect(codeOf(caught)).toBe('NO_PRINTABLE_PAGE')
    expect((caught as Error).message).toContain('NO_PRINTABLE_PAGE')
  })

  it('非超时错误码保持 RENDER_FAILED', async () => {
    const { classifyRenderError } = await import('./template-renderer.js')
    let caught: unknown
    try {
      classifyRenderError(withCode('BARCODE_FAILED'))
    } catch (e) {
      caught = e
    }
    expect(codeOf(caught)).toBe('RENDER_FAILED')
    expect((caught as Error).message).toContain('BARCODE_FAILED')
  })
})

describe('预览窗口安全配置、离屏产帧与固定小尺寸', () => {
  it('启用 offscreen 与禁用 backgroundThrottling，且完整保留 4 项安全配置并固定 800×600 初始尺寸', async () => {
    await render()
    const win = env.windows[0]!
    expect(win.webPreferences).toEqual({
      ...TEMPLATE_WINDOW_WEB_PREFERENCES,
      offscreen: true,
      backgroundThrottling: false,
    })
    expect(win.webPreferences).toMatchObject({
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    })
    expect(win.size).toEqual({ width: 800, height: 600 })
  })

  it('在 loadFile 前挂载空 paint 监听并设置 60fps、调用 startPainting 保持产帧活跃', async () => {
    await render()
    const win = env.windows[0]!
    expect(win.webContents.on).toHaveBeenCalledTimes(1)
    expect(win.webContents.on).toHaveBeenCalledWith('paint', expect.any(Function))
    const paintListener = win.webContents.on.mock.calls[0]?.[1] as (() => void) | undefined
    expect(() => paintListener?.()).not.toThrow()
    expect(win.webContents.setFrameRate).toHaveBeenCalledWith(60)
    expect(win.webContents.startPainting).toHaveBeenCalledTimes(1)
    const loadIndex = win.events.indexOf('loadFile')
    expect(win.events.indexOf('webContents.on:paint')).toBeGreaterThan(-1)
    expect(win.events.indexOf('webContents.on:paint')).toBeLessThan(loadIndex)
    expect(win.events.indexOf('setFrameRate:60')).toBeLessThan(loadIndex)
    expect(win.events.indexOf('startPainting')).toBeLessThan(loadIndex)
  })
})

describe('预览预算（整段共用 20s 截止时间）', () => {
  it('管线很快时，截图段拿到完整 20s', async () => {
    await expect(render()).resolves.toBeDefined()
    expect(budget.timeoutMs).toHaveLength(1)
    expect(budget.timeoutMs[0]).toBe(20_000)
  })

  it('管线已耗 19.9s 时，截图段只拿剩余 100ms，不再额外给 20s', async () => {
    env.prepareElapsedMs = 19_900
    await expect(render()).resolves.toBeDefined()
    expect(budget.timeoutMs[0]).toBe(100)
  })

  it('管线超时（RENDER_TIMEOUT）向上传播为 RENDER_TIMEOUT', async () => {
    env.prepareError = withCode('RENDER_TIMEOUT')
    await expect(render()).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    expect(budget.timeoutMs).toHaveLength(0)
  })
})

describe('CDP 整页截图参数与防叠乘', () => {
  it('scale=2 时仅由 deviceScaleFactor 放大且 clip.scale 固定为 1（A4 输出 1588×2246）', async () => {
    const result = await render({ scale: 2 }) as { widthPx: number; heightPx: number; mmPerPx: number }
    const win = env.windows[0]!
    expect(findCdpCall(win, 'Emulation.setEmulatedMedia')?.params).toEqual({ media: 'print' })
    expect(findCdpCall(win, 'Emulation.setScrollbarsHidden')?.params).toEqual({ hidden: true })
    expect(findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params).toEqual({
      width: 794,
      height: 1123,
      deviceScaleFactor: 2,
      mobile: false,
    })
    expect(findCdpCall(win, 'Page.captureScreenshot')?.params).toEqual({
      format: 'png',
      captureBeyondViewport: true,
      fromSurface: true,
      clip: { x: 0, y: 0, width: 794, height: 1123, scale: 1 },
    })
    expect(result.widthPx).toBe(1588)
    expect(result.heightPx).toBe(2246)
    expect(result.mmPerPx).toBe(0.1322)
  })

  it('A5 纵向 scale=2 输出精确 1118×1588px', async () => {
    env.prepared = {
      pageCount: 1,
      paperMm: { width: 148, height: 210 },
      html: '<html></html>',
    }
    const result = await render({ scale: 2 }) as { widthPx: number; heightPx: number; mmPerPx: number }
    const win = env.windows[0]!
    expect(findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params).toEqual({
      width: 559,
      height: 794,
      deviceScaleFactor: 2,
      mobile: false,
    })
    expect(findCdpCall(win, 'Page.captureScreenshot')?.params).toEqual({
      format: 'png',
      captureBeyondViewport: true,
      fromSurface: true,
      clip: { x: 0, y: 0, width: 559, height: 794, scale: 1 },
    })
    expect(result.widthPx).toBe(1118)
    expect(result.heightPx).toBe(1588)
    expect(result.mmPerPx).toBe(0.1324)
  })

  it.each([
    { label: 'A5 小数换算', paperMm: { width: 148, height: 210 }, expectW: 559, expectH: 794 },
    { label: 'US Letter 小数 mm', paperMm: { width: 215.9, height: 279.4 }, expectW: 816, expectH: 1056 },
    { label: '极小尺寸兜底为 1', paperMm: { width: 0.1, height: 0.1 }, expectW: 1, expectH: 1 },
  ])('$label 传入 CDP 的宽高均为正整数', async ({ paperMm, expectW, expectH }) => {
    env.prepared = { pageCount: 1, paperMm, html: '<html></html>' }
    await render({ scale: 1 })
    const win = env.windows[0]!
    const metrics = findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params as { width: number; height: number }
    const clip = (findCdpCall(win, 'Page.captureScreenshot')?.params as { clip: { width: number; height: number } }).clip
    expect(Number.isInteger(metrics.width) && metrics.width > 0).toBe(true)
    expect(Number.isInteger(metrics.height) && metrics.height > 0).toBe(true)
    expect(metrics.width).toBe(expectW)
    expect(metrics.height).toBe(expectH)
    expect(clip.width).toBe(expectW)
    expect(clip.height).toBe(expectH)
  })

  it('严格按模拟 print 媒体 → 删非目标页 → 测量 → 截图顺序执行，且不再调用 setZoomFactor / capturePage', async () => {
    await render({ scale: 2 })
    const win = env.windows[0]!
    expect(win.webContents.debugger.attach).toHaveBeenCalledWith('1.3')
    expect(win.webContents.setZoomFactor).not.toHaveBeenCalled()
    expect(win.webContents.capturePage).not.toHaveBeenCalled()
    expect(win.events).toEqual([
      'webContents.on:paint',
      'setFrameRate:60',
      'startPainting',
      'loadFile',
      'debugger.attach',
      'Emulation.setEmulatedMedia',
      'Emulation.setScrollbarsHidden',
      'Emulation.setDeviceMetricsOverride',
      'waitResourcesReady',
      'injectExecutor',
      'removeNonTargetPages',
      'readElementRects',
      'Page.captureScreenshot',
      'debugger.detach',
      'destroy',
    ])
  })
})

describe('调试器清理、错误处理与 PNG 校验', () => {
  it('BrowserWindow 构造抛错时删除已写入的临时 HTML', async () => {
    env.failConstruct = true
    await expect(render()).rejects.toThrow('窗口创建失败')
    expect(fsEnv.written.length).toBe(1)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
  })

  it.each(['on', 'setFrameRate', 'startPainting'] as const)(
    '离屏初始化 %s 抛错时仍销毁已构造窗口、删除临时 HTML 并记录 stage=createWindow',
    async (step) => {
      const logger = makeLogger()
      env.failOffscreenSetup = step
      await expect(render({ page: 1, scale: 1, logger })).rejects.toThrow()
      expect(env.windows).toHaveLength(1)
      expect(env.windows[0]!.destroyed).toBe(true)
      expect(fsEnv.written).toHaveLength(1)
      expect(existsSync(fsEnv.written[0]!)).toBe(false)
      expect(logger.error).toHaveBeenCalledTimes(1)
      expect(logger.error).toHaveBeenCalledWith(
        '模板预览渲染失败',
        expect.objectContaining({ stage: 'createWindow', page: 1, scale: 1 }),
      )
    },
  )

  it('清理顺序为 detach → destroy → rmSync，且 rmSync 抛 EBUSY 不掩盖失败也不漏窗', async () => {
    env.failCdpMethod = 'Page.captureScreenshot'
    await expect(render()).rejects.toMatchObject({ code: 'RENDER_FAILED' })
    const detachIdx = env.events.indexOf('debugger.detach')
    const destroyIdx = env.events.indexOf('destroy')
    const rmIdx = env.events.indexOf('rmSync')
    expect(detachIdx).toBeGreaterThan(-1)
    expect(destroyIdx).toBeGreaterThan(detachIdx)
    expect(rmIdx).toBeGreaterThan(destroyIdx)

    env.events.length = 0
    env.windows.length = 0
    fsEnv.written.length = 0
    fsEnv.failRmSync = true
    await expect(render()).rejects.toMatchObject({
      code: 'RENDER_FAILED',
      message: 'CDP 命令失败: Page.captureScreenshot',
    })
    expect(env.windows[0]!.destroyed).toBe(true)
  })

  it('超时路径 rmSync 抛 EBUSY 不漏窗且不吞掉 RENDER_TIMEOUT', async () => {
    env.hangCdpMethod = 'Page.captureScreenshot'
    fsEnv.failRmSync = true
    const pending = render({ page: 1, scale: 1 })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(20_000)
    await assertion
    const timedOutWin = env.windows[0]!
    expect(timedOutWin.webContents.debugger.detach).toHaveBeenCalledTimes(1)
    expect(timedOutWin.destroyed).toBe(true)
    expect(env.events.indexOf('destroy')).toBeLessThan(env.events.indexOf('rmSync'))
  })

  it('loadFile 抛错时归类 RENDER_FAILED、删除临时 HTML 并销毁窗口且不挂调试器', async () => {
    env.failLoad = true
    await expect(render()).rejects.toMatchObject({ code: 'RENDER_FAILED', message: '加载失败' })
    expect(fsEnv.written.length).toBe(1)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
    expect(env.windows[0]!.webContents.debugger.attach).not.toHaveBeenCalled()
    expect(env.windows.every(w => w.destroyed)).toBe(true)
  })

  it('成功路径必分离调试器、删除临时 HTML 并销毁窗口', async () => {
    await expect(render()).resolves.toBeDefined()
    const win = env.windows[0]!
    expect(win.webContents.debugger.detach).toHaveBeenCalledTimes(1)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
    expect(win.destroyed).toBe(true)
  })

  it.each([
    'Emulation.setDeviceMetricsOverride',
    'Page.captureScreenshot',
  ])('CDP %s 抛错时归类 RENDER_FAILED，仍 detach、删临时 HTML 并销毁窗口', async (method) => {
    env.failCdpMethod = method
    await expect(render()).rejects.toMatchObject({ code: 'RENDER_FAILED' })
    const win = env.windows[0]!
    expect(win.webContents.debugger.detach).toHaveBeenCalledTimes(1)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
    expect(win.destroyed).toBe(true)
  })

  it('截图挂起超时且 detach 抛错时不吞掉 RENDER_TIMEOUT，并在销毁前尝试 detach、释放 SerialGate', async () => {
    env.hangCdpMethod = 'Page.captureScreenshot'
    env.failDetach = true
    const { createTemplateRenderer } = await import('./template-renderer.js')
    const renderer = createTemplateRenderer({ runtime: {} as never })

    const first = renderer.renderTemplatePage({ templateJson: { paperSize: 'A4' }, page: 1, scale: 1 })
    const assertion = expect(first).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(20_000)
    await assertion

    const timedOutWin = env.windows[0]!
    expect(timedOutWin.events.indexOf('debugger.detach')).toBeGreaterThan(-1)
    expect(timedOutWin.events.indexOf('debugger.detach')).toBeLessThan(timedOutWin.events.indexOf('destroy'))
    expect(timedOutWin.destroyed).toBe(true)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)

    // 恢复正常状态后同一 renderer 实例可立即再次渲染，证明 SerialGate 已释放
    env.hangCdpMethod = undefined
    env.failDetach = false
    await expect(
      renderer.renderTemplatePage({ templateJson: { paperSize: 'A4' }, page: 1, scale: 1 }),
    ).resolves.toBeDefined()
  })

  it.each([
    { label: '空字符串', payload: { data: '' } },
    { label: '空对象', payload: {} },
    { label: '非 PNG base64', payload: { data: Buffer.from('not-a-png-payload-at-all').toString('base64') } },
    { label: '截断 PNG', payload: { data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).toString('base64') } },
  ])('captureScreenshot 返回$label 时抛 RENDER_FAILED 并清理资源', async ({ payload }) => {
    env.captureOverride = payload
    await expect(render()).rejects.toMatchObject({ code: 'RENDER_FAILED' })
    const win = env.windows[0]!
    expect(win.webContents.debugger.detach).toHaveBeenCalledTimes(1)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
    expect(win.destroyed).toBe(true)
  })
})

describe('混合方向多页预览按目标页出图（rotatedSize 放行后的回归）', () => {
  /** A5 旋转对：page1 横 210×148 + page2 纵 148×210（mm） */
  function prepareMixedOrientation(): void {
    env.prepared = {
      pageCount: 2,
      paperMm: { width: 210, height: 148 },
      pagePaperMm: [{ width: 210, height: 148 }, { width: 148, height: 210 }],
      html: '<html></html>',
    }
    env.pagesInDoc = 2
  }

  it('page=2（纵向页）：窗口保持固定 800×600，CDP 视口与裁剪框取 559×794，pageSizeMm 返回该页纸张', async () => {
    prepareMixedOrientation()
    const result = await render({ page: 2, scale: 1 }) as {
      pageSizeMm: { width: number; height: number }
      widthPx: number
      heightPx: number
      mmPerPx: number
    }
    const win = env.windows[0]!
    expect(win.size).toEqual({ width: 800, height: 600 })
    expect(findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params).toEqual({
      width: 559,
      height: 794,
      deviceScaleFactor: 1,
      mobile: false,
    })
    expect(findCdpCall(win, 'Page.captureScreenshot')?.params).toEqual({
      format: 'png',
      captureBeyondViewport: true,
      fromSurface: true,
      clip: { x: 0, y: 0, width: 559, height: 794, scale: 1 },
    })
    expect(result.pageSizeMm).toEqual({ width: 148, height: 210 })
    expect(result.widthPx).toBe(559)
    expect(result.heightPx).toBe(794)
    // mmPerPx 按目标页纸宽 148 / 559 反推
    expect(result.mmPerPx).toBe(0.2648)
  })

  it('page=1（横向页）：CDP 视口与 pageSizeMm 取首页纸张 210×148', async () => {
    prepareMixedOrientation()
    const result = await render({ page: 1, scale: 1 }) as { pageSizeMm: { width: number; height: number } }
    const win = env.windows[0]!
    expect(findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params).toEqual({
      width: 794,
      height: 559,
      deviceScaleFactor: 1,
      mobile: false,
    })
    expect(result.pageSizeMm).toEqual({ width: 210, height: 148 })
  })

  it('删除非目标页使目标页成为首屏唯一页：测量恒取第 0 页', async () => {
    prepareMixedOrientation()
    await render({ page: 2, scale: 1 })
    const calls = env.windows[0]!.webContents.executeJavaScript.mock.calls as Array<[string]>
    const removeCall = calls.find(([src]) => src.includes('.print-page') && src.includes('remove()'))
    expect(removeCall?.[0]).toContain('pages[1]')
    const measureCall = calls.find(([src]) => src.includes('readElementRects'))
    expect(measureCall?.[0]).toBe('globalThis.__wormDom.readElementRects(document, 0)')
  })

  it('单页模板无 pagePaperMm 时回退 paperMm（原行为不变）', async () => {
    env.prepared = { pageCount: 1, paperMm: { width: 210, height: 297 }, html: '<html></html>' }
    const result = await render({ page: 1, scale: 1 }) as { pageSizeMm: { width: number; height: number } }
    const win = env.windows[0]!
    expect(findCdpCall(win, 'Emulation.setDeviceMetricsOverride')?.params).toEqual({
      width: 794,
      height: 1123,
      deviceScaleFactor: 1,
      mobile: false,
    })
    expect(result.pageSizeMm).toEqual({ width: 210, height: 297 })
  })
})

describe('removeAndRaf 同步重排与短超时兜底', () => {
  async function extractRemoveScript(): Promise<string> {
    await render({ page: 1, scale: 1 })
    const calls = env.windows[0]!.webContents.executeJavaScript.mock.calls as Array<[string]>
    const script = calls.find(([src]) => src.includes('.print-page') && src.includes('remove()'))?.[0]
    expect(script).toBeDefined()
    return script!
  }

  it('无 VSync（rAF 永不回调）时触发同步重排并在 150ms 后正常完成', async () => {
    const script = await extractRemoveScript()
    let reflowReads = 0
    const removed: number[] = []
    const page0 = { remove: () => removed.push(0) }
    const page1 = { remove: () => removed.push(1) }
    let timeoutDelay: number | undefined
    const cleared: unknown[] = []
    const fakeTimer = { id: 1 }

    const context = {
      document: {
        querySelectorAll: () => [page0, page1],
        body: {
          get offsetHeight() {
            reflowReads += 1
            return 794
          },
        },
      },
      requestAnimationFrame: () => {},
      setTimeout: (fn: () => void, ms: number) => {
        timeoutDelay = ms
        // 记录回调供手动触发
        context.__fireTimer = fn
        return fakeTimer
      },
      clearTimeout: (id: unknown) => cleared.push(id),
      __fireTimer: undefined as (() => void) | undefined,
    }

    const promise = vm.runInNewContext(script, context) as Promise<number>
    expect(removed).toEqual([1])
    expect(reflowReads).toBe(1)
    expect(timeoutDelay).toBe(150)

    context.__fireTimer?.()
    await expect(promise).resolves.toBe(2)
    expect(cleared).toContain(fakeTimer)
  })

  it('双 rAF 正常回调时立即完成并清除兜底定时器', async () => {
    const script = await extractRemoveScript()
    const rafQueue: Array<() => void> = []
    const cleared: unknown[] = []
    const fakeTimer = { id: 2 }

    const context = {
      document: {
        querySelectorAll: () => [{ remove: () => {} }],
        body: { offsetHeight: 794 },
      },
      requestAnimationFrame: (cb: () => void) => {
        rafQueue.push(cb)
      },
      setTimeout: () => fakeTimer,
      clearTimeout: (id: unknown) => cleared.push(id),
    }

    const promise = vm.runInNewContext(script, context) as Promise<number>
    rafQueue.shift()?.()
    rafQueue.shift()?.()
    await expect(promise).resolves.toBe(1)
    expect(cleared).toContain(fakeTimer)
  })
})

describe('分阶段 error 日志（默认 logLevel=info 可定位失败与超时）', () => {
  it('prepareDocument 失败时记录 stage=prepare、归类错误码、rawCode 与入参', async () => {
    const logger = makeLogger()
    env.prepareError = withCode('BARCODE_FAILED')
    await expect(render({ page: 1, scale: 2, logger })).rejects.toMatchObject({ code: 'RENDER_FAILED' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染失败',
      expect.objectContaining({
        stage: 'prepare',
        code: 'RENDER_FAILED',
        rawCode: 'BARCODE_FAILED',
        page: 1,
        scale: 2,
        ms: expect.any(Number),
      }),
    )
  })

  it('prepareDocument 超时时记录 stage=prepare 与 code=RENDER_TIMEOUT', async () => {
    const logger = makeLogger()
    env.prepareError = withCode('CLIENT_TIMEOUT')
    await expect(render({ page: 1, scale: 1, logger })).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染超时',
      expect.objectContaining({
        stage: 'prepare',
        code: 'RENDER_TIMEOUT',
        rawCode: 'CLIENT_TIMEOUT',
        page: 1,
        scale: 1,
      }),
    )
  })

  it('BrowserWindow 构造失败时记录 stage=createWindow', async () => {
    const logger = makeLogger()
    env.failConstruct = true
    await expect(render({ page: 1, scale: 1, logger })).rejects.toThrow('窗口创建失败')
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染失败',
      expect.objectContaining({ stage: 'createWindow', page: 1, scale: 1 }),
    )
  })

  it.each([
    { label: 'loadFile', setup: () => { env.failLoad = true }, stage: 'loadFile' },
    { label: 'cdp.attach', setup: () => { env.failAttach = true }, stage: 'cdp.attach' },
    { label: 'cdp.emulatedMedia', setup: () => { env.failCdpMethod = 'Emulation.setEmulatedMedia' }, stage: 'cdp.emulatedMedia' },
    { label: 'cdp.scrollbars', setup: () => { env.failCdpMethod = 'Emulation.setScrollbarsHidden' }, stage: 'cdp.scrollbars' },
    { label: 'cdp.deviceMetrics', setup: () => { env.failCdpMethod = 'Emulation.setDeviceMetricsOverride' }, stage: 'cdp.deviceMetrics' },
    { label: 'injectExecutor', setup: () => { env.failJsStage = 'injectExecutor' }, stage: 'injectExecutor' },
    { label: 'removeAndRaf', setup: () => { env.failJsStage = 'removeAndRaf' }, stage: 'removeAndRaf' },
    { label: 'readElementRects', setup: () => { env.failJsStage = 'readElementRects' }, stage: 'readElementRects' },
    { label: 'cdp.captureScreenshot', setup: () => { env.failCdpMethod = 'Page.captureScreenshot' }, stage: 'cdp.captureScreenshot' },
  ])('$label 失败时 error 日志携带对应 stage、code=RENDER_FAILED 与耗时', async ({ setup, stage }) => {
    const logger = makeLogger()
    setup()
    await expect(render({ page: 1, scale: 2, logger })).rejects.toMatchObject({ code: 'RENDER_FAILED' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染失败',
      expect.objectContaining({
        stage,
        code: 'RENDER_FAILED',
        page: 1,
        scale: 2,
        ms: expect.any(Number),
      }),
    )
  })

  it('waitResources 挂起超时时仅记录一次 error 日志且 stage=waitResources', async () => {
    const logger = makeLogger()
    env.hangWaitResources = true
    const pending = render({ page: 1, scale: 1, logger })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(20_000)
    await assertion
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染超时',
      expect.objectContaining({
        stage: 'waitResources',
        code: 'RENDER_TIMEOUT',
        page: 1,
        scale: 1,
        ms: expect.any(Number),
      }),
    )
  })

  it('cdp.captureScreenshot 挂起超时时仅记录一次 error 日志，且 logger.error 抛错不吞掉超时', async () => {
    const logger = makeLogger()
    logger.error.mockImplementation(() => {
      throw new Error('日志写入爆炸')
    })
    env.hangCdpMethod = 'Page.captureScreenshot'
    const pending = render({ page: 1, scale: 2, logger })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'RENDER_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(20_000)
    await assertion
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '模板预览渲染超时',
      expect.objectContaining({
        stage: 'cdp.captureScreenshot',
        code: 'RENDER_TIMEOUT',
        page: 1,
        scale: 2,
        ms: expect.any(Number),
      }),
    )
    const timedOutWin = env.windows[0]!
    expect(timedOutWin.webContents.debugger.detach).toHaveBeenCalledTimes(1)
    expect(timedOutWin.destroyed).toBe(true)
    expect(existsSync(fsEnv.written[0]!)).toBe(false)
  })

  it('失败路径中 logger.error 抛错不覆盖原始 RENDER_FAILED', async () => {
    const logger = makeLogger()
    logger.error.mockImplementation(() => {
      throw new Error('日志回调失败')
    })
    env.failCdpMethod = 'Page.captureScreenshot'
    await expect(render({ page: 1, scale: 1, logger })).rejects.toMatchObject({
      code: 'RENDER_FAILED',
      message: 'CDP 命令失败: Page.captureScreenshot',
    })
  })
})
