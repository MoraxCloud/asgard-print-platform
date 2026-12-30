// 最小 IPP/2.0 编解码：向本机 CUPS 发送 CUPS-Get-Printers，不依赖本地化文本。
import http from 'node:http'

export interface CupsPrinterAttributes {
  name: string
  info?: string
  state: number
  stateReasons: string[]
  acceptingJobs: boolean
  deviceUri?: string
}

export interface IppHttpPostOptions {
  host: string
  port: number
  path: string
  headers: Record<string, string>
  body: Uint8Array
  timeoutMs: number
}

export type IppHttpPost = (options: IppHttpPostOptions) => Promise<Uint8Array>

const OPERATION_CUPS_GET_PRINTERS = 0x4002
const TAG_OPERATION_ATTRIBUTES = 0x01
const TAG_PRINTER_ATTRIBUTES = 0x04
const TAG_INTEGER = 0x21
const TAG_BOOLEAN = 0x22
const TAG_KEYWORD = 0x44
const TAG_URI = 0x45
const TAG_CHARSET = 0x47
const TAG_NATURAL_LANGUAGE = 0x48

const REQUESTED_ATTRIBUTES = [
  'printer-name',
  'printer-info',
  'printer-state',
  'printer-state-reasons',
  'printer-is-accepting-jobs',
  'device-uri',
] as const

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 1500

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

function encodeAttribute(valueTag: number, name: string, value: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name)
  return concat([Uint8Array.of(valueTag), u16(nameBytes.length), nameBytes, u16(value.length), value])
}

function encodeStringAttribute(valueTag: number, name: string, value: string): Uint8Array {
  return encodeAttribute(valueTag, name, new TextEncoder().encode(value))
}

export function encodeCupsGetPrintersRequest(requestId = 1): Uint8Array {
  const encoder = new TextEncoder()
  const operationAttributes = concat([
    Uint8Array.of(TAG_OPERATION_ATTRIBUTES),
    encodeStringAttribute(TAG_CHARSET, 'attributes-charset', 'utf-8'),
    encodeStringAttribute(TAG_NATURAL_LANGUAGE, 'attributes-natural-language', 'en-us'),
    encodeAttribute(TAG_KEYWORD, 'requested-attributes', encoder.encode(REQUESTED_ATTRIBUTES[0]!)),
    ...REQUESTED_ATTRIBUTES.slice(1).map(name => encodeAttribute(TAG_KEYWORD, '', encoder.encode(name))),
  ])
  return concat([
    Uint8Array.of(0x02, 0x00),
    u16(OPERATION_CUPS_GET_PRINTERS),
    u32(requestId),
    operationAttributes,
  ])
}

interface IppAttribute {
  valueTag: number
  name: string
  value: Uint8Array
}

function readAttributes(bytes: Uint8Array, offset: number): { attributes: IppAttribute[]; offset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const attributes: IppAttribute[] = []
  let lastName = ''
  let pos = offset
  while (pos < bytes.length) {
    const valueTag = bytes[pos]
    if (valueTag === undefined) throw new Error('IPP 响应属性标签缺失')
    pos += 1
    if (valueTag === TAG_OPERATION_ATTRIBUTES || valueTag === TAG_PRINTER_ATTRIBUTES) {
      return { attributes, offset: pos - 1 }
    }
    if (valueTag === 0x03) {
      // end-of-attributes-tag
      return { attributes, offset: pos }
    }
    if (pos + 2 > bytes.length) throw new Error('IPP 响应属性名长度截断')
    const nameLength = view.getUint16(pos)
    pos += 2
    if (pos + nameLength + 2 > bytes.length) throw new Error('IPP 响应属性值长度截断')
    const rawName = new TextDecoder().decode(bytes.subarray(pos, pos + nameLength))
    pos += nameLength
    const valueLength = view.getUint16(pos)
    pos += 2
    if (pos + valueLength > bytes.length) throw new Error('IPP 响应属性值截断')
    const value = bytes.slice(pos, pos + valueLength)
    pos += valueLength
    // 空名称表示续接上一条 1setOf 属性的下一个值
    const name = rawName || lastName
    if (rawName) lastName = rawName
    attributes.push({ valueTag, name, value })
  }
  return { attributes, offset: pos }
}

function decodeAttributeValue(attribute: IppAttribute): string | number | boolean {
  const { valueTag, value } = attribute
  const view = new DataView(value.buffer, value.byteOffset, value.byteLength)
  if (valueTag === TAG_INTEGER || valueTag === 0x23) {
    if (value.length !== 4) throw new Error('IPP 整数属性值长度非法')
    return view.getInt32(0)
  }
  if (valueTag === TAG_BOOLEAN) {
    if (value.length !== 1) throw new Error('IPP 布尔属性值长度非法')
    return value[0] !== 0
  }
  return new TextDecoder().decode(value)
}

function isStringValue(value: string | number | boolean): value is string {
  return typeof value === 'string'
}

function applyAttribute(printer: CupsPrinterAttributes, attribute: IppAttribute): void {
  const name = attribute.name
  if (!name) return
  const decoded = decodeAttributeValue(attribute)
  if (name === 'printer-name' && isStringValue(decoded)) printer.name = decoded
  else if (name === 'printer-info' && isStringValue(decoded)) printer.info = decoded
  else if (name === 'printer-state' && typeof decoded === 'number') printer.state = decoded
  else if (name === 'printer-state-reasons' && isStringValue(decoded)) printer.stateReasons.push(decoded)
  else if (name === 'printer-is-accepting-jobs' && typeof decoded === 'boolean') printer.acceptingJobs = decoded
  else if (name === 'device-uri' && isStringValue(decoded)) printer.deviceUri = decoded
}

export function parseCupsGetPrintersResponse(bytes: Uint8Array): CupsPrinterAttributes[] {
  if (bytes.length < 8) throw new Error('IPP 响应长度不足')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const statusCode = view.getUint16(2)
  if (statusCode !== 0x0000 && statusCode !== 0x0001) {
    throw new Error(`IPP 错误：状态码 0x${statusCode.toString(16).padStart(4, '0')}`)
  }
  const printers: CupsPrinterAttributes[] = []
  let current: CupsPrinterAttributes | undefined
  let offset = 8
  while (offset < bytes.length) {
    const groupTag = bytes[offset]
    if (groupTag === undefined) break
    offset += 1
    if (groupTag === TAG_PRINTER_ATTRIBUTES) {
      current = { name: '', state: 0, stateReasons: [], acceptingJobs: true }
    }
    const result = readAttributes(bytes, offset)
    offset = result.offset
    if (groupTag === TAG_PRINTER_ATTRIBUTES && current) {
      for (const attribute of result.attributes) {
        applyAttribute(current, attribute)
      }
      if (current.name) printers.push(current)
      current = undefined
    }
    if (groupTag === 0x03) break
  }
  return printers
}

async function defaultPost(options: IppHttpPostOptions): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    const request = http.request(
      {
        host: options.host,
        port: options.port,
        path: options.path,
        method: 'POST',
        headers: {
          ...options.headers,
          'Content-Length': String(options.body.length),
        },
        timeout: options.timeoutMs,
      },
      response => {
        const chunks: Buffer[] = []
        let total = 0
        response.on('data', (chunk: Buffer) => {
          total += chunk.length
          if (total > MAX_RESPONSE_BYTES) {
            request.destroy(new Error('IPP 响应超过大小上限'))
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => {
          if (response.statusCode !== 200) {
            reject(new Error(`IPP HTTP 错误：${response.statusCode ?? '未知状态码'}`))
            return
          }
          resolve(new Uint8Array(Buffer.concat(chunks)))
        })
        response.on('error', reject)
      },
    )
    request.on('timeout', () => request.destroy(new Error('IPP 请求超时')))
    request.on('error', reject)
    request.end(options.body)
  })
}

export async function queryCupsPrinters(options?: {
  post?: IppHttpPost
  timeoutMs?: number
}): Promise<CupsPrinterAttributes[]> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const body = encodeCupsGetPrintersRequest()
  const post = options?.post ?? defaultPost
  const bytes = await post({
    host: 'localhost',
    port: 631,
    path: '/',
    headers: { 'Content-Type': 'application/ipp' },
    body,
    timeoutMs,
  })
  return parseCupsGetPrintersResponse(bytes)
}
