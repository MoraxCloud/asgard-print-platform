import type { ElementScriptRequest, ElementScriptResult } from '../render/dynamic-rules.js'

let sequence = 0

function runInWorker(
  win: Window,
  request: ElementScriptRequest,
  timeoutMs: number,
): Promise<ElementScriptResult> | undefined {
  if (typeof win.Worker !== 'function' || typeof win.Blob !== 'function' || typeof win.URL?.createObjectURL !== 'function') {
    return undefined
  }
  const channel = `worm-element-script-${Date.now()}-${++sequence}`
  const bootstrap = `
self.fetch = undefined
self.XMLHttpRequest = undefined
self.WebSocket = undefined
self.EventSource = undefined
self.importScripts = undefined
self.onmessage = (event) => {
  const message = event.data
  try {
    const fn = new Function('data', 'ctx', message.source)
    self.postMessage({ channel: message.channel, result: fn(message.data, message.ctx) })
  } catch (error) {
    self.postMessage({ channel: message.channel, error: error instanceof Error ? error.message : String(error) })
  }
}`
  const blob = new win.Blob([bootstrap], { type: 'text/javascript' })
  const url = win.URL.createObjectURL(blob)
  return new Promise((resolve, reject) => {
    const worker = new win.Worker(url)
    let settled = false
    const finish = (callback: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.terminate()
      win.URL.revokeObjectURL(url)
      callback()
    }
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as { channel?: string; result?: unknown; error?: string } | null
      if (!message || message.channel !== channel) return
      if (message.error) finish(() => reject(new Error(message.error)))
      else finish(() => resolve(message.result as ElementScriptResult))
    }
    const timer = setTimeout(() => finish(() => reject(new Error('元素脚本执行超时'))), timeoutMs)
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', event => finish(() => reject(new Error(event.message || '元素脚本执行失败'))))
    worker.postMessage({
      channel,
      source: request.source,
      data: request.data,
      ctx: { elementId: request.elementId, options: request.options },
    })
  })
}

function runInIframe(
  doc: Document,
  request: ElementScriptRequest,
  timeoutMs: number,
): Promise<ElementScriptResult> {
  const channel = `worm-element-script-${Date.now()}-${++sequence}`
  const bootstrap = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; img-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'">
<script>
const channel = ${JSON.stringify(channel)}
window.addEventListener('message', (event) => {
  const message = event.data
  if (!message || message.channel !== channel) return
  try {
    const fn = new Function('data', 'ctx', message.source)
    const result = structuredClone(fn(message.data, message.ctx))
    parent.postMessage({ channel, result }, '*')
  } catch (error) {
    parent.postMessage({ channel, error: error instanceof Error ? error.message : String(error) }, '*')
  }
})
</script>`

  return new Promise((resolve, reject) => {
    const frame = doc.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.display = 'none'
    let settled = false
    const finish = (callback: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      doc.defaultView?.removeEventListener('message', onMessage)
      frame.remove()
      callback()
    }
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== frame.contentWindow) return
      const message = event.data as { channel?: string; result?: unknown; error?: string } | null
      if (!message || message.channel !== channel) return
      if (message.error) finish(() => reject(new Error(message.error)))
      else finish(() => resolve(message.result as ElementScriptResult))
    }
    const timer = setTimeout(() => finish(() => reject(new Error('元素脚本执行超时'))), timeoutMs)
    frame.addEventListener('load', () => {
      frame.contentWindow?.postMessage({
        channel,
        source: request.source,
        data: request.data,
        ctx: { elementId: request.elementId, options: request.options },
      }, '*')
    })
    doc.defaultView?.addEventListener('message', onMessage)
    frame.srcdoc = bootstrap
    ;(doc.body ?? doc.documentElement).appendChild(frame)
  })
}

export function runElementScript(
  doc: Document,
  request: ElementScriptRequest,
  timeoutMs: number,
): Promise<ElementScriptResult> {
  if (request.source.length > 64 * 1024) {
    return Promise.reject(new Error('元素脚本超过 64KiB'))
  }
  if (doc.defaultView) {
    const workerResult = runInWorker(doc.defaultView, request, timeoutMs)
    if (workerResult) return workerResult
  }
  return runInIframe(doc, request, timeoutMs)
}
