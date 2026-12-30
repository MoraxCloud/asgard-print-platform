// 视觉回读 bridge（TemplateRenderBridge 实现端）：模板 → core 完整管线（测量/分页/条码 SVG 回填）
// → 固定小尺寸离屏隐藏窗口（禁用后台节流并保持产帧）载入最终 HTML → CDP 模拟 print 媒体/隐藏滚动条/覆盖视口与缩放
// → 删除非目标页并同步重排 + 双 rAF 短超时兜底 → readElementRects → Page.captureScreenshot 整页截图。
// 渲染规格与静默打印同源（prepareDocument），窗口每请求一个、用完销毁（对齐 html-printer 模式）；
// 预览互不并发（SerialGate），避免隐藏窗口堆积。
import { BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { mmToPx, prepareDocument, pxToMm } from '@worm-print-platform/core'
import { loadExecutorBundle } from '@worm-print-platform/core/node'
import type { PaperMm, PrintRuntime, PrintTemplateData } from '@worm-print-platform/core'
import type { TemplateRenderBridge } from '@worm-print-platform/mcp'
import type { Logger } from './logger.js'
import { SerialGate } from './serial-gate.js'
import { waitResourcesReady } from './html-printer.js'
import { computeMmPerPx, isRenderTimeoutCode } from './preview-geometry.js'
import { readImageDimensions } from './image-header.js'
import { withTimeout } from './with-timeout.js'
import { TEMPLATE_WINDOW_WEB_PREFERENCES } from './template-window.js'
import {
  collectTemplateFontFamilies,
  detectInstalledFontFamiliesForTemplate,
  isPreferInstalledFontsEnabled,
} from './font-detection.js'

/** 预览 HTML 临时目录（与 driver 的 DOM_HOST_DIR、html-printer 的目录分开，互不清理） */
const PREVIEW_HOST_DIR = join(tmpdir(), 'worm-print-client-preview')

/** 单次预览总预算：管线（测量+分页+探针）+ 载入 + 测量 + 截图整段链路共用一个截止时间；超了按 RENDER_TIMEOUT 归类 */
const PREVIEW_TIMEOUT_MS = 20_000

/** 隐藏预览窗口固定初始内容尺寸（CSS px）：仅作承载容器，最终视口与 DPI 由 CDP Emulation 接管，摆脱 OS 屏幕高度钳制 */
const PREVIEW_WINDOW_WIDTH_PX = 800
const PREVIEW_WINDOW_HEIGHT_PX = 600

/** 离屏渲染帧率（Hz）：配合 paint 空监听与 startPainting 维持产帧管线活跃 */
const PREVIEW_FRAME_RATE = 60

/** 删除非目标页后双 rAF 的短超时兜底（ms）：防止隐藏/无 VSync 窗口死等合成帧 */
const RAF_FALLBACK_TIMEOUT_MS = 150

/** 预览渲染阶段标识：用于失败与超时 error 日志定位挂起/失败位点 */
type RenderStage =
  | 'prepare'
  | 'createWindow'
  | 'loadFile'
  | 'cdp.attach'
  | 'cdp.emulatedMedia'
  | 'cdp.scrollbars'
  | 'cdp.deviceMetrics'
  | 'waitResources'
  | 'injectExecutor'
  | 'removeAndRaf'
  | 'readElementRects'
  | 'cdp.captureScreenshot'

function readErrorCode(err: unknown): unknown {
  return err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined
}

/** 安全分离 CDP 调试器：窗口已销毁或未挂载时跳过，忽略关闭竞态导致的 detach 异常，避免覆盖上游错误或 RENDER_TIMEOUT */
function safeDetachDebugger(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  try {
    const dbg = win.webContents.debugger
    if (dbg.isAttached()) dbg.detach()
  } catch {
    // 窗口并发销毁或 Chromium 已主动分离调试会话时 detach 可能抛错；清理路径忽略以保留主错误
  }
}

/** 清理预览资源：先分离调试器再销毁窗口释放文件句柄，最后忽略异常删临时 HTML，避免 Windows EBUSY/EPERM 漏窗或掩盖主错误 */
function cleanupPreviewResources(win: BrowserWindow | undefined, file: string | undefined): void {
  if (win !== undefined) {
    safeDetachDebugger(win)
    try {
      if (!win.isDestroyed()) win.destroy()
    } catch {
      // 并发销毁或退出竞态时忽略，继续清理临时文件并保留主错误
    }
  }
  if (file !== undefined) {
    try {
      rmSync(file, { force: true })
    } catch {
      // Windows 下 Chromium 释放文件句柄前 rmSync({ force: true }) 仍可能抛 EBUSY/EPERM，避免阻塞销毁或覆盖主错误
    }
  }
}

/** bridge 进程内错误码：不进 WS 协议帧，只供 print_preview_template 层映射可行动文案 */
type RenderBridgeErrorCode = 'RENDER_TIMEOUT' | 'RENDER_FAILED' | 'PAGE_OUT_OF_RANGE' | 'NO_PRINTABLE_PAGE'

function bridgeError(code: RenderBridgeErrorCode, message: string): Error {
  const err = new Error(message)
  ;(err as Error & { code: string }).code = code
  return err
}

/**
 * core 管线超时/失败 → bridge 约定的错误码。
 * core 的测量/码值/连续纸探针超时抛 RENDER_TIMEOUT，客户端 WS 传输超时抛 CLIENT_TIMEOUT，
 * 两者都必须归类为 RENDER_TIMEOUT，否则会被降级成 RENDER_FAILED。
 */
export function classifyRenderError(err: unknown): never {
  const code = readErrorCode(err)
  const message = err instanceof Error ? err.message : String(err)
  if (isRenderTimeoutCode(code)) {
    throw bridgeError('RENDER_TIMEOUT', `渲染超过 ${PREVIEW_TIMEOUT_MS / 1000}s 未完成（模板可能过于复杂）`)
  }
  if (code === 'NO_PRINTABLE_PAGE') {
    throw bridgeError('NO_PRINTABLE_PAGE', message)
  }
  throw bridgeError('RENDER_FAILED', message)
}

export interface TemplateRendererDeps {
  runtime: PrintRuntime
  logger?: Pick<Logger, 'info' | 'warn' | 'error' | 'debug'>
}

export function createTemplateRenderer(deps: TemplateRendererDeps): TemplateRenderBridge {
  const gate = new SerialGate()

  return {
    renderTemplatePage: (input) => gate.run(async () => {
      const startedAt = Date.now()
      // 整段共用一个 20s 截止时间：prepare 之后只给剩余预算，截图段不再额外给 20s
      const deadline = startedAt + PREVIEW_TIMEOUT_MS
      const { templateJson, printData, page, scale } = input
      let stage: RenderStage = 'prepare'
      let failureLogged = false

      const logFailure = (err: unknown, rawCode?: unknown): void => {
        if (failureLogged) return
        failureLogged = true
        const code = readErrorCode(err)
        const message = err instanceof Error ? err.message : String(err)
        try {
          deps.logger?.error(code === 'RENDER_TIMEOUT' ? '模板预览渲染超时' : '模板预览渲染失败', {
            stage,
            code,
            ...(rawCode !== undefined && rawCode !== code ? { rawCode } : {}),
            message,
            page,
            scale,
            ms: Date.now() - startedAt,
          })
        } catch {
          // 日志回调异常不能覆盖原始渲染错误或超时结果
        }
      }

      const handleError = (err: unknown): never => {
        const rawCode = readErrorCode(err)
        try {
          classifyRenderError(err)
        } catch (classified) {
          logFailure(classified, rawCode)
          throw classified
        }
      }

      // 1. core 完整管线：两遍式测量 → 分页 → 连续纸探针 → 条码 SVG 回填的最终 HTML
      // timeoutMs 传给 core 是它自身各阶段的预算；handleError 恒抛出（never），失败时不进入后续流程
      const preferInstalledFonts = isPreferInstalledFontsEnabled()
      const installedFontFamilies = preferInstalledFonts
        ? await detectInstalledFontFamiliesForTemplate(collectTemplateFontFamilies(templateJson as Record<string, unknown>))
        : []
      const prepared = await prepareDocument(
        {
          templateJson: templateJson as PrintTemplateData,
          ...(printData && typeof printData === 'object' ? { printData: printData as Record<string, unknown> } : {}),
          preferInstalledFonts,
          installedFontFamilies,
          timeoutMs: PREVIEW_TIMEOUT_MS,
        },
        deps.runtime,
      ).catch(handleError)

      const pageCount = prepared.pageCount
      if (page < 1 || page > pageCount) {
        throw bridgeError('PAGE_OUT_OF_RANGE', `模板共 ${pageCount} 页，没有第 ${page} 页`)
      }

      // 2. 固定小尺寸离屏隐藏窗口载入完整 HTML，最终视口尺寸与倍率由 CDP Emulation 接管（脱离 OS 屏幕高度与系统 DPI）。
      // 多页横纵混排（rotatedSize 放行）时各页纸张不同，CDP 视口与裁剪框必须与目标页一致；
      // 单页/批量/拼版路径无 pagePaperMm，回退首页纸（原行为）
      const pagePaperMm = prepared.pagePaperMm?.[page - 1] ?? prepared.paperMm
      const baseWidthPx = Math.max(1, Math.round(mmToPx(pagePaperMm.width)))
      const baseHeightPx = Math.max(1, Math.round(mmToPx(pagePaperMm.height)))
      stage = 'createWindow'
      let file: string | undefined
      let win: BrowserWindow | undefined
      try {
        let html: string
        let created: BrowserWindow
        try {
          mkdirSync(PREVIEW_HOST_DIR, { recursive: true })
          html = join(PREVIEW_HOST_DIR, `${randomUUID()}.html`)
          file = html
          writeFileSync(html, prepared.html, 'utf8')
          created = new BrowserWindow({
            show: false,
            useContentSize: true,
            width: PREVIEW_WINDOW_WIDTH_PX,
            height: PREVIEW_WINDOW_HEIGHT_PX,
            webPreferences: {
              ...TEMPLATE_WINDOW_WEB_PREFERENCES,
              offscreen: true,
              backgroundThrottling: false,
            },
          })
          // 立即登记窗口引用：后续 paint/setFrameRate/startPainting 若抛错，finally 仍能销毁窗口防泄漏
          win = created
          // 离屏隐藏窗口无宿主消费帧，挂空 paint 监听并拉起产帧管线，防止 Windows 下停帧导致 rAF/截图挂死
          created.webContents.on('paint', () => {})
          created.webContents.setFrameRate(PREVIEW_FRAME_RATE)
          created.webContents.startPainting()
        } catch (err) {
          logFailure(err)
          throw err
        }
        return await withTimeout(() => captureIntoWindow(created, html, {
          page,
          scale,
          pageCount,
          pagePaperMm,
          baseWidthPx,
          baseHeightPx,
          startedAt,
          onStage: (next) => { stage = next },
        }), {
          // 剩余预算：prepare 已耗时接近 20s 时，截图段立即超时
          timeoutMs: Math.max(1, deadline - Date.now()),
          code: 'RENDER_TIMEOUT',
          message: `渲染超过 ${PREVIEW_TIMEOUT_MS / 1000}s 未完成（模板可能过于复杂）`,
          // 超时必须回收资源：先写 error 日志定位阶段，再分离调试器、销毁窗口并删除临时 HTML（SerialGate 由 gate.run 的 finally 释放）
          onTimeout: () => {
            logFailure(
              bridgeError('RENDER_TIMEOUT', `渲染超过 ${PREVIEW_TIMEOUT_MS / 1000}s 未完成（模板可能过于复杂）`),
            )
            cleanupPreviewResources(created, html)
          },
        }).catch(handleError)
      } finally {
        // 目录创建 / 写文件 / 构造窗口 / 离屏配置 / 加载 / CDP 任一环节失败也要按安全顺序回收资源
        cleanupPreviewResources(win, file)
      }
    }),
  }

  /** 载入 → attach CDP → print 媒体/隐藏滚动条/覆盖视口与缩放 → 等资源 → 注入执行器 → 删除非目标页 → 测量 → 截图 */
  async function captureIntoWindow(
    win: BrowserWindow,
    file: string,
    ctx: {
      page: number
      scale: number
      pageCount: number
      pagePaperMm: PaperMm
      baseWidthPx: number
      baseHeightPx: number
      startedAt: number
      onStage: (stage: RenderStage) => void
    },
  ): Promise<Awaited<ReturnType<TemplateRenderBridge['renderTemplatePage']>>> {
    const { page, scale, baseWidthPx, baseHeightPx, onStage } = ctx
    onStage('loadFile')
    await win.loadFile(file)
    const dbg = win.webContents.debugger
    const send = (method: string, params?: Record<string, unknown>): Promise<unknown> =>
      dbg.sendCommand(method, params)
    onStage('cdp.attach')
    dbg.attach('1.3')
    try {
      // 复用 css-builder 既有 @media print 规则（白底、margin: 0、无阴影），消除顶部 12px 灰条与 24px 溢出
      onStage('cdp.emulatedMedia')
      await send('Emulation.setEmulatedMedia', { media: 'print' })
      onStage('cdp.scrollbars')
      await send('Emulation.setScrollbarsHidden', { hidden: true })
      onStage('cdp.deviceMetrics')
      await send('Emulation.setDeviceMetricsOverride', {
        width: baseWidthPx,
        height: baseHeightPx,
        deviceScaleFactor: scale,
        mobile: false,
      })
      onStage('waitResources')
      await waitResourcesReady(win.webContents)
      // 注入 core 的 DOM 执行器：元素几何测量只能走它，客户端不自行写测量逻辑
      onStage('injectExecutor')
      await win.webContents.executeJavaScript(loadExecutorBundle().source, true)
      // 只保留目标页（.print-page 纵向堆叠）：混合方向下各页 DOM 尺寸互不相同，
      // 滚动 + 截视口依赖「各页纸张一致」假设，且隐藏窗口截图可能拿到滚动前的帧，
      // 导致 page=N 截到第 1 页内容。删除其他页后目标页成为首屏唯一页，与单页路径一致；
      // 同步重排 + 双 rAF 短超时兜底确保合成帧推进且隐藏窗不会死等 VSync
      onStage('removeAndRaf')
      const pageCountInDoc = await win.webContents.executeJavaScript(
        `(async () => {
        const pages = document.querySelectorAll('.print-page')
        const total = pages.length
        const target = pages[${page - 1}]
        if (!target) throw new Error('页面元素缺失：.print-page 第 ${page - 1} 项')
        pages.forEach(p => { if (p !== target) p.remove() })
        void document.body?.offsetHeight
        await new Promise(r => {
          let done = false
          const finish = () => {
            if (done) return
            done = true
            clearTimeout(timer)
            r(undefined)
          }
          const timer = setTimeout(finish, ${RAF_FALLBACK_TIMEOUT_MS})
          requestAnimationFrame(() => requestAnimationFrame(finish))
        })
        return total
      })()`,
        true,
      ) as number
      // 执行器签名带 pageIndex：文档只剩目标页，恒取第 0 页
      onStage('readElementRects')
      const measured = await win.webContents.executeJavaScript(
        `globalThis.__wormDom.readElementRects(document, 0)`,
        true,
      ) as Array<{
        id: string
        left: number
        top: number
        width: number
        height: number
        zone?: 'content' | 'header' | 'footer'
      }>
      if (pageCountInDoc !== ctx.pageCount) {
        deps.logger?.warn('预览页面数与分页结果不一致', { expect: ctx.pageCount, found: pageCountInDoc })
      }
      // CSS px → mm（96dpi 口径；DOM 测量值不受 deviceScaleFactor 放大影响）
      const roundedPxToMm = (px: number): number => Math.round(pxToMm(px) * 100) / 100
      const elementBoxes = measured.map(b => ({
        id: b.id,
        leftMm: roundedPxToMm(b.left),
        topMm: roundedPxToMm(b.top),
        widthMm: roundedPxToMm(b.width),
        heightMm: roundedPxToMm(b.height),
        zone: b.zone ?? 'content',
      }))
      // deviceScaleFactor 已设为 scale，clip.scale 必须固定为 1，严防按 scale² 叠乘
      onStage('cdp.captureScreenshot')
      const rawCapture = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        fromSurface: true,
        clip: { x: 0, y: 0, width: baseWidthPx, height: baseHeightPx, scale: 1 },
      })
      const data = rawCapture && typeof rawCapture === 'object'
        ? (rawCapture as { data?: unknown }).data
        : undefined
      if (typeof data !== 'string' || data.length === 0) {
        throw bridgeError('RENDER_FAILED', 'CDP 截图返回空数据')
      }
      const pngBuf = Buffer.from(data, 'base64')
      const dims = readImageDimensions(pngBuf)
      if (!dims || dims.format !== 'png' || dims.width <= 0 || dims.height <= 0) {
        throw bridgeError('RENDER_FAILED', 'CDP 截图返回的 PNG 数据无效或已损坏')
      }
      // mmPerPx 按实际截图像素反推，与 deviceScaleFactor 对齐
      const mmPerPx = computeMmPerPx(ctx.pagePaperMm.width, dims.width)
      deps.logger?.info('模板预览渲染完成', {
        page,
        pageCount: ctx.pageCount,
        paperMm: ctx.pagePaperMm,
        widthPx: dims.width,
        heightPx: dims.height,
        mmPerPx,
        elements: elementBoxes.length,
        ms: Date.now() - ctx.startedAt,
      })
      return {
        pageCount: ctx.pageCount,
        pageSizeMm: ctx.pagePaperMm,
        pngBase64: pngBuf.toString('base64'),
        widthPx: dims.width,
        heightPx: dims.height,
        mmPerPx,
        elementBoxes,
      }
    } finally {
      safeDetachDebugger(win)
    }
  }
}
