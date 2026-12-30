// 渲染服务 HTTP 错误映射：把 core 业务异常与未知异常统一映射为状态码 + 协议错误体。
import { PrintFailure } from '@worm-print-platform/core'

export interface MappedRenderError {
  status: number
  body: { code: string; message: string }
}

export function mapRenderError(error: unknown): MappedRenderError {
  const message = error instanceof Error ? error.message : 'Unknown error'
  if (error instanceof PrintFailure && error.code === 'NO_PRINTABLE_PAGE') {
    return { status: 422, body: { code: 'NO_PRINTABLE_PAGE', message } }
  }
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
  if (code === 'NO_PRINTABLE_PAGE') {
    return { status: 422, body: { code: 'NO_PRINTABLE_PAGE', message } }
  }
  return { status: 500, body: { code: 'RENDER_FAILED', message } }
}
