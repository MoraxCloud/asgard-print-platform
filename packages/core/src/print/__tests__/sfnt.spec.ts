import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractSfntFace, isSfntEmbeddingAllowed, listSfntFaces } from '../sfnt.js'

const DEMO_TTF = new Uint8Array(
  readFileSync(resolve(import.meta.dirname, '../../../../../demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')),
)

/** 把单字体的 TTF 包装成含 count 个相同字面的 TTC，用于验证集合解析与抽面 */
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
  odv.setUint32(0, 0x74746366) // 'ttcf'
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

describe('sfnt 字体集解析', () => {
  it('解析单个 TTF 的族名、字重与字型', () => {
    const faces = listSfntFaces(DEMO_TTF)
    expect(faces).toHaveLength(1)
    expect(faces[0]!.family).toBe('ZCOOL QingKe HuangYou')
    expect(faces[0]!.weight).toBe(400)
    expect(faces[0]!.style).toBe('normal')
  })

  it('解析 TTC 集合并按索引抽取独立字体', () => {
    const ttc = buildTtc(DEMO_TTF, 2)
    const faces = listSfntFaces(ttc)
    expect(faces).toHaveLength(2)
    expect(faces.every(f => f.family === 'ZCOOL QingKe HuangYou')).toBe(true)

    const extracted = extractSfntFace(ttc, 1)
    expect(extracted.byteLength).toBeGreaterThan(1000)
    const extractedFaces = listSfntFaces(extracted)
    expect(extractedFaces).toHaveLength(1)
    expect(extractedFaces[0]!.family).toBe('ZCOOL QingKe HuangYou')
  })

  it('按 fsType 判定可嵌入性', () => {
    expect(isSfntEmbeddingAllowed(0)).toBe(true)
    expect(isSfntEmbeddingAllowed(8)).toBe(true)
    expect(isSfntEmbeddingAllowed(0x0100)).toBe(true)
    expect(isSfntEmbeddingAllowed(0x0002)).toBe(false)
    expect(isSfntEmbeddingAllowed(0x0004)).toBe(false)
  })
})
