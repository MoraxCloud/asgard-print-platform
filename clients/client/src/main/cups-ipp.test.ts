import { describe, it, expect, vi } from 'vitest'
import {
  encodeCupsGetPrintersRequest,
  parseCupsGetPrintersResponse,
  queryCupsPrinters,
} from './cups-ipp.js'
import type { IppHttpPost } from './cups-ipp.js'

function u16(value: number): Uint8Array {
  return Uint8Array.of((value >> 8) & 0xff, value & 0xff)
}

function u32(value: number): Uint8Array {
  return Uint8Array.of((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff)
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function attr(valueTag: number, name: string, value: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name)
  return concat([Uint8Array.of(valueTag), u16(nameBytes.length), nameBytes, u16(value.length), value])
}

function textAttr(valueTag: number, name: string, value: string): Uint8Array {
  return attr(valueTag, name, new TextEncoder().encode(value))
}

function intAttr(name: string, value: number): Uint8Array {
  return attr(0x21, name, u32(value))
}

function booleanAttr(name: string, value: boolean): Uint8Array {
  return attr(0x22, name, Uint8Array.of(value ? 1 : 0))
}

function buildResponse(statusCode: number, groups: readonly Uint8Array[]): Uint8Array {
  return concat([Uint8Array.of(0x02, 0x00), u16(statusCode), u32(1), ...groups])
}

const CUPS_RESPONSE = buildResponse(0x0000, [
  concat([
    Uint8Array.of(0x01),
    textAttr(0x47, 'attributes-charset', 'utf-8'),
    textAttr(0x48, 'attributes-natural-language', 'en-us'),
  ]),
  concat([
    Uint8Array.of(0x04),
    textAttr(0x45, 'printer-name', 'HP_OfficeJet_Pro_8020_series'),
    textAttr(0x42, 'printer-info', 'HP OfficeJet Pro 8020 series'),
    intAttr('printer-state', 3),
    textAttr(0x44, 'printer-state-reasons', 'none'),
    booleanAttr('printer-is-accepting-jobs', true),
    textAttr(0x45, 'device-uri', 'dnssd://HP%20OfficeJet..._ipps._tcp.local./?uuid=1'),
  ]),
  concat([
    Uint8Array.of(0x04),
    textAttr(0x45, 'printer-name', 'PDFwriter'),
    intAttr('printer-state', 5),
    textAttr(0x44, 'printer-state-reasons', 'paused'),
    attr(0x44, '', new TextEncoder().encode('media-empty')),
    booleanAttr('printer-is-accepting-jobs', false),
    textAttr(0x45, 'device-uri', 'pdfwriter:/'),
  ]),
])

describe('encodeCupsGetPrintersRequest', () => {
  it('编码 IPP/2.0 CUPS-Get-Printers 请求头与请求属性', () => {
    const request = encodeCupsGetPrintersRequest()
    expect(Array.from(request.slice(0, 8))).toEqual([0x02, 0x00, 0x40, 0x02, 0x00, 0x00, 0x00, 0x01])
    const body = new TextDecoder().decode(request)
    for (const key of [
      'attributes-charset',
      'attributes-natural-language',
      'requested-attributes',
      'printer-name',
      'printer-info',
      'printer-state',
      'printer-state-reasons',
      'printer-is-accepting-jobs',
      'device-uri',
    ]) {
      expect(body).toContain(key)
    }
  })
})

describe('parseCupsGetPrintersResponse', () => {
  it('解析两个打印机属性组并保留 1setOf 多值', () => {
    const printers = parseCupsGetPrintersResponse(CUPS_RESPONSE)
    expect(printers).toHaveLength(2)
    expect(printers[0]).toEqual({
      name: 'HP_OfficeJet_Pro_8020_series',
      info: 'HP OfficeJet Pro 8020 series',
      state: 3,
      stateReasons: ['none'],
      acceptingJobs: true,
      deviceUri: 'dnssd://HP%20OfficeJet..._ipps._tcp.local./?uuid=1',
    })
    expect(printers[1]).toEqual({
      name: 'PDFwriter',
      info: undefined,
      state: 5,
      stateReasons: ['paused', 'media-empty'],
      acceptingJobs: false,
      deviceUri: 'pdfwriter:/',
    })
  })

  it('非成功状态码抛出含 IPP 的错误', () => {
    expect(() => parseCupsGetPrintersResponse(buildResponse(0x0400, []))).toThrow(/IPP/)
  })

  it('响应过短抛出含 IPP 的错误', () => {
    expect(() => parseCupsGetPrintersResponse(Uint8Array.of(0x02, 0x00))).toThrow(/IPP/)
  })
})

describe('queryCupsPrinters', () => {
  it('通过本机 631 端口 POST application/ipp 并返回解析结果', async () => {
    let captured: Parameters<IppHttpPost>[0] | undefined
    const post: IppHttpPost = async options => {
      captured = options
      return CUPS_RESPONSE
    }
    const printers = await queryCupsPrinters({ post })
    expect(captured).toBeDefined()
    expect(captured?.host).toBe('localhost')
    expect(captured?.port).toBe(631)
    expect(captured?.path).toBe('/')
    expect(captured?.headers['Content-Type']).toBe('application/ipp')
    expect(captured?.timeoutMs).toBe(1500)
    expect(printers).toHaveLength(2)
  })

  it('post 抛错时向上传递', async () => {
    const post: IppHttpPost = async () => {
      throw new Error('ECONNREFUSED')
    }
    await expect(queryCupsPrinters({ post })).rejects.toThrow('ECONNREFUSED')
  })
})
