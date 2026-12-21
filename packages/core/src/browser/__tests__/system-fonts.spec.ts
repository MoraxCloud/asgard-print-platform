import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { listSfntFaces } from '../../print/sfnt.js'
import {
  createBrowserSystemFontProvider,
  isLocalFontAccessSupported,
  type BrowserLocalFontData,
} from '../system-fonts.js'

const DEMO_TTF = new Uint8Array(
  readFileSync(resolve(import.meta.dirname, '../../../../../demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

/** 把单字体 TTF 包装成 count 个相同字面的 TTC（与 sfnt 测试同一构造思路） */
function buildTtc(ttf: Uint8Array, count: number): Uint8Array {
  const dv = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength)
  const numTables = dv.getUint16(4)
  const dirSize = 12 + numTables * 16
  const headerSize = 12 + 4 * count
  interface FacePlan { offset: number; records: Array<{ tag: number; checksum: number; newOffset: number; data: Uint8Array }> }
  const faces: FacePlan[] = []
  let cursor = headerSize
  for (let f = 0; f < count; f++) {
    const faceOffset = cursor
    cursor += dirSize
    const records: FacePlan['records'] = []
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16
      const tag = dv.getUint32(rec)
      const checksum = dv.getUint32(rec + 4)
      const off = dv.getUint32(rec + 8)
      const len = dv.getUint32(rec + 12)
      const aligned = (cursor + 3) & ~3
      cursor = aligned + len
      records.push({ tag, checksum, newOffset: aligned, data: ttf.subarray(off, off + len) })
    }
    faces.push({ offset: faceOffset, records })
  }
  const out = new Uint8Array(cursor)
  const odv = new DataView(out.buffer)
  odv.setUint32(0, 0x74746366)
  odv.setUint32(4, 0x00010000)
  odv.setUint32(8, count)
  faces.forEach((face, i) => {
    odv.setUint32(12 + 4 * i, face.offset)
    out.set(ttf.subarray(0, 12), face.offset)
    odv.setUint16(face.offset + 4, numTables)
    face.records.forEach((rec, j) => {
      const at = face.offset + 12 + j * 16
      odv.setUint32(at, rec.tag)
      odv.setUint32(at + 4, rec.checksum)
      odv.setUint32(at + 8, rec.newOffset)
      odv.setUint32(at + 12, rec.data.length)
      out.set(rec.data, rec.newOffset)
    })
  })
  return out
}

function localFont({ blobBytes, ...overrides }: Partial<BrowserLocalFontData> & { blobBytes: Uint8Array }): BrowserLocalFontData {
  const copy = new Uint8Array(blobBytes.byteLength)
  copy.set(blobBytes)
  return {
    family: 'Demo Font',
    fullName: 'Demo Font Regular',
    style: 'Regular',
    weight: '400',
    blob: async () => new Blob([copy.buffer]),
    ...overrides,
  }
}

describe('createBrowserSystemFontProvider', () => {
  it('列出字体族并去重排序，load 返回匹配字体的字节与 fsType', async () => {
    const query = vi.fn(async () => [
      localFont({ family: 'Zeta', blobBytes: DEMO_TTF }),
      localFont({ family: 'Alpha', blobBytes: DEMO_TTF }),
      localFont({ family: 'Alpha', blobBytes: DEMO_TTF, style: 'Bold', weight: '700', fullName: 'Alpha Bold' }),
    ])
    const provider = createBrowserSystemFontProvider({ query })
    expect(await provider.listFamilies?.()).toEqual(['Alpha', 'Zeta'])

    const match = await provider.load({ family: 'Alpha', weight: 400 })
    expect(match).not.toBeNull()
    expect(match!.family).toBe('Alpha')
    expect(match!.bytes.byteLength).toBe(DEMO_TTF.byteLength)
    expect(match!.fsType).toBe(0)
    expect(match!.source).toBe('Demo Font Regular')
    expect(listSfntFaces(match!.bytes)[0]!.family).toBe('ZCOOL QingKe HuangYou')
  })

  it('字体集合按族名/字重抽面后返回独立字体', async () => {
    const ttc = buildTtc(DEMO_TTF, 3)
    const provider = createBrowserSystemFontProvider({
      query: async () => [localFont({ family: 'Demo Font', blobBytes: ttc })],
    })
    const match = await provider.load({ family: 'Demo Font', weight: 400 })
    expect(match).not.toBeNull()
    expect(match!.bytes.byteLength).toBeLessThan(ttc.byteLength)
    const faces = listSfntFaces(match!.bytes)
    expect(faces).toHaveLength(1)
    expect(faces[0]!.family).toBe('ZCOOL QingKe HuangYou')
  })

  it('字重匹配时优先读取最接近的字体面', async () => {
    const readOrder: string[] = []
    const query = async () => [
      localFont({ family: 'Demo Font', style: 'Regular', weight: '400', blobBytes: DEMO_TTF, blob: async () => { readOrder.push('regular'); return new Blob([DEMO_TTF]) } }),
      localFont({ family: 'Demo Font', style: 'Bold', weight: '700', blobBytes: DEMO_TTF, blob: async () => { readOrder.push('bold'); return new Blob([DEMO_TTF]) } }),
    ]
    const provider = createBrowserSystemFontProvider({ query })
    await provider.load({ family: 'Demo Font', weight: 700 })
    expect(readOrder[0]).toBe('bold')
  })

  it('授权失败时降级为空并允许重试', async () => {
    const query = vi.fn()
      .mockRejectedValueOnce(new Error('permission denied'))
      .mockResolvedValueOnce([localFont({ family: 'Demo Font', blobBytes: DEMO_TTF })])
    const provider = createBrowserSystemFontProvider({ query })
    expect(await provider.listFamilies?.()).toEqual([])
    const retried = await provider.load({ family: 'Demo Font' })
    expect(retried?.family).toBe('Demo Font')
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('族名不存在时返回 null 且不读取字体字节', async () => {
    const blob = vi.fn(async () => new Blob([DEMO_TTF]))
    const provider = createBrowserSystemFontProvider({
      query: async () => [localFont({ family: 'Demo Font', blob, blobBytes: DEMO_TTF })],
    })
    expect(await provider.load({ family: 'Missing Font' })).toBeNull()
    expect(blob).not.toHaveBeenCalled()
  })

  it('不支持 Local Font Access API 时优雅降级', async () => {
    expect(isLocalFontAccessSupported()).toBe(false)
    const provider = createBrowserSystemFontProvider()
    expect(await provider.listFamilies?.()).toEqual([])
    expect(await provider.load({ family: 'Demo Font' })).toBeNull()
  })
})
