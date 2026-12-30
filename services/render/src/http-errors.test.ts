import { describe, expect, it } from 'vitest'
import { PrintFailure } from '@worm-print-platform/core'
import { mapRenderError } from './http-errors.js'

describe('渲染服务 HTTP 错误映射', () => {
  it('页面全部隐藏的 NO_PRINTABLE_PAGE 映射为 422 业务错误', () => {
    expect(mapRenderError(new PrintFailure('NO_PRINTABLE_PAGE', '没有可打印的页面'))).toEqual({
      status: 422,
      body: { code: 'NO_PRINTABLE_PAGE', message: '没有可打印的页面' },
    })
  })

  it('其他 PrintFailure、普通错误与非 Error 保持 500 RENDER_FAILED', () => {
    expect(mapRenderError(new PrintFailure('INTERNAL', '内部错误'))).toEqual({
      status: 500,
      body: { code: 'RENDER_FAILED', message: '内部错误' },
    })
    expect(mapRenderError(new Error('boom'))).toEqual({
      status: 500,
      body: { code: 'RENDER_FAILED', message: 'boom' },
    })
    expect(mapRenderError('oops')).toEqual({
      status: 500,
      body: { code: 'RENDER_FAILED', message: 'Unknown error' },
    })
  })
})
