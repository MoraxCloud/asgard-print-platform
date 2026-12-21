import type { PDFDocument } from 'pdf-lib'
import { create as createFontkitFont } from 'fontkit'

type PdfLibFontkit = Parameters<PDFDocument['registerFontkit']>[0]
type PdfLibSubsetStream = ReturnType<
  ReturnType<ReturnType<PdfLibFontkit['create']>['createSubset']>['encodeStream']
>

/**
 * fontkit 2 的子集接口是同步 `encode()`，而 pdf-lib 仍按 fontkit 1 的
 * `encodeStream()` 事件流消费。这里补一个最小的数据流适配，避免继续使用
 * 带字形错位缺陷的 @pdf-lib/fontkit 1.1.1。
 */
function createSubsetStream(bytes: Uint8Array): PdfLibSubsetStream {
  type Handler = (chunk: Uint8Array) => unknown
  const handlers: { data: Handler[]; end: Handler[]; error: Handler[] } = {
    data: [],
    end: [],
    error: [],
  }

  const stream: PdfLibSubsetStream = {
    on(eventType, callback) {
      const list = handlers[eventType as keyof typeof handlers]
      if (list) list.push(callback as Handler)
      return stream
    },
  }

  queueMicrotask(() => {
    for (const handler of handlers.data) handler(bytes)
    for (const handler of handlers.end) handler(bytes)
  })
  return stream
}

/** 构造与 pdf-lib `registerFontkit` 兼容的 fontkit 2 门面 */
export function createPdfLibFontkit(): PdfLibFontkit {
  return {
    create(buffer, postscriptName) {
      const font = createFontkitFont(buffer, postscriptName)
      const subsetFactory = font.createSubset.bind(font)
      font.createSubset = () => {
        const subset = subsetFactory()
        if (typeof subset.encodeStream !== 'function') {
          subset.encodeStream = () => createSubsetStream(subset.encode())
        }
        return subset
      }
      return font
    },
  }
}
