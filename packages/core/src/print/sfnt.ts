// SFNT（TTF/OTF）与字体集合（TTC/OTC）的最小解析工具：名称、字重、字型与嵌入许可。
// 纯逻辑、零依赖，供 Node 系统字体探测与导出插件共用。

export interface SfntFaceInfo {
  /** 字体集合中的字面索引；单字体文件恒为 0 */
  index: number
  family: string
  subfamily: string
  weight: number
  style: 'normal' | 'italic'
  /** OS/2 表的 fsType 嵌入许可位；缺表时为 0（按可嵌入处理） */
  fsType: number
}

interface TableRecord {
  tag: string
  offset: number
  length: number
}

const TTC_TAG = 0x74746366 // 'ttcf'

function dataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/** 返回字体集合中每个字面的 sfnt 目录偏移；单字体文件返回 [0] */
function faceOffsets(bytes: Uint8Array): number[] {
  if (bytes.byteLength < 12) return []
  const dv = dataView(bytes)
  if (dv.getUint32(0) === TTC_TAG) {
    const count = dv.getUint32(8)
    const out: number[] = []
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 4
      if (at + 4 > bytes.byteLength) break
      const offset = dv.getUint32(at)
      if (offset + 12 <= bytes.byteLength) out.push(offset)
    }
    return out
  }
  return [0]
}

function readTableRecords(bytes: Uint8Array, faceOffset: number): TableRecord[] {
  const dv = dataView(bytes)
  if (faceOffset + 12 > bytes.byteLength) return []
  const numTables = dv.getUint16(faceOffset + 4)
  const out: TableRecord[] = []
  for (let i = 0; i < numTables; i++) {
    const at = faceOffset + 12 + i * 16
    if (at + 16 > bytes.byteLength) break
    const tag = String.fromCharCode(
      dv.getUint8(at),
      dv.getUint8(at + 1),
      dv.getUint8(at + 2),
      dv.getUint8(at + 3),
    )
    const offset = dv.getUint32(at + 8)
    const length = dv.getUint32(at + 12)
    if (offset + length <= bytes.byteLength) out.push({ tag, offset, length })
  }
  return out
}

function decodeName(bytes: Uint8Array, platformID: number): string {
  const dv = dataView(bytes)
  let text = ''
  if (platformID === 0 || platformID === 3) {
    for (let i = 0; i + 1 < bytes.byteLength; i += 2) {
      const code = dv.getUint16(i)
      if (code === 0) continue
      text += String.fromCharCode(code)
    }
  } else {
    for (const byte of bytes) text += String.fromCharCode(byte)
  }
  return text.replace(/\u0000/g, '').trim()
}

interface NameStrings {
  family?: string
  subfamily?: string
  typoFamily?: string
  typoSubfamily?: string
}

function readNameTable(bytes: Uint8Array, record: TableRecord): NameStrings {
  const dv = dataView(bytes)
  const base = record.offset
  if (base + 6 > bytes.byteLength) return {}
  const count = dv.getUint16(base + 2)
  const stringOffset = dv.getUint16(base + 4)
  const out: NameStrings = {}
  const rank = new Map<string, number>()

  const consider = (nameID: number, platformID: number, languageID: number, raw: Uint8Array): void => {
    const value = decodeName(raw, platformID)
    if (!value) return
    // 优先级：Windows 英文 > 其他平台；同一 nameID 只保留优先级最高者
    const priority = (platformID === 3 && languageID === 0x409 ? 0 : platformID === 3 ? 1 : platformID === 0 ? 2 : 3)
    const key = `n${nameID}`
    if ((rank.get(key) ?? Infinity) <= priority) return
    rank.set(key, priority)
    if (nameID === 1) out.family = value
    else if (nameID === 2) out.subfamily = value
    else if (nameID === 16) out.typoFamily = value
    else if (nameID === 17) out.typoSubfamily = value
  }

  for (let i = 0; i < count; i++) {
    const at = base + 6 + i * 12
    if (at + 12 > bytes.byteLength) break
    const platformID = dv.getUint16(at)
    const languageID = dv.getUint16(at + 4)
    const nameID = dv.getUint16(at + 6)
    if (![1, 2, 16, 17].includes(nameID)) continue
    const length = dv.getUint16(at + 8)
    const offset = base + stringOffset + dv.getUint16(at + 10)
    if (offset + length > bytes.byteLength) continue
    consider(nameID, platformID, languageID, bytes.subarray(offset, offset + length))
  }
  return out
}

function readOs2(bytes: Uint8Array, record: TableRecord): { weight: number; fsType: number; italic: boolean } {
  const dv = dataView(bytes)
  const base = record.offset
  const weight = record.length >= 6 ? dv.getUint16(base + 4) : 400
  const fsType = record.length >= 10 ? dv.getUint16(base + 8) : 0
  const fsSelection = record.length >= 64 ? dv.getUint16(base + 62) : 0
  return { weight: weight || 400, fsType, italic: (fsSelection & 0x01) !== 0 }
}

/**
 * 列出字体文件（TTF/OTF/TTC/OTC）中的全部字面信息。
 * 仅解析 name / OS/2 两张表；损坏或被裁剪的文件返回空数组而不是抛错。
 */
export function listSfntFaces(bytes: Uint8Array): SfntFaceInfo[] {
  const out: SfntFaceInfo[] = []
  const offsets = faceOffsets(bytes)
  for (let index = 0; index < offsets.length; index++) {
    const faceOffset = offsets[index]!
    const records = readTableRecords(bytes, faceOffset)
    if (records.length === 0) continue
    const nameRecord = records.find(r => r.tag === 'name')
    const os2Record = records.find(r => r.tag === 'OS/2')
    const names = nameRecord ? readNameTable(bytes, nameRecord) : {}
    const os2 = os2Record ? readOs2(bytes, os2Record) : { weight: 400, fsType: 0, italic: false }
    const family = names.typoFamily ?? names.family ?? ''
    const subfamily = names.typoSubfamily ?? names.subfamily ?? ''
    const italic = os2.italic || /italic|oblique/i.test(subfamily)
    out.push({
      index,
      family,
      subfamily,
      weight: os2.weight,
      style: italic ? 'italic' : 'normal',
      fsType: os2.fsType,
    })
  }
  return out
}

/**
 * 从字体集合中抽取指定字面为独立 SFNT（重写表目录与偏移）。
 * 单字体文件且 index 为 0 时原样返回；越界索引抛错。
 */
export function extractSfntFace(bytes: Uint8Array, index: number): Uint8Array {
  const offsets = faceOffsets(bytes)
  if (index < 0 || index >= offsets.length) {
    throw new Error(`字体集合中没有索引为 ${index} 的字面（共 ${offsets.length} 个）`)
  }
  if (offsets.length === 1 && index === 0) return bytes

  const faceOffset = offsets[index]!
  const dv = dataView(bytes)
  const numTables = dv.getUint16(faceOffset + 4)
  const records = readTableRecords(bytes, faceOffset)
  const dirSize = 12 + numTables * 16

  const planned = records.map(record => ({ record, newOffset: 0 }))
  let cursor = dirSize
  for (const item of planned) {
    cursor = (cursor + 3) & ~3
    item.newOffset = cursor
    cursor += item.record.length
  }

  const out = new Uint8Array(cursor)
  const odv = dataView(out)
  out.set(bytes.subarray(faceOffset, faceOffset + 12), 0)
  odv.setUint16(4, numTables)
  for (let i = 0; i < planned.length; i++) {
    const { record, newOffset } = planned[i]!
    const at = 12 + i * 16
    for (let c = 0; c < 4; c++) odv.setUint8(at + c, record.tag.charCodeAt(c))
    // 校验和取自原表目录（表数据未变，校验和仍成立）
    const originalRecordAt = faceOffset + 12 + i * 16
    odv.setUint32(at + 4, dv.getUint32(originalRecordAt + 4))
    odv.setUint32(at + 8, newOffset)
    odv.setUint32(at + 12, record.length)
    out.set(bytes.subarray(record.offset, record.offset + record.length), newOffset)
  }
  return out
}

/**
 * OS/2 fsType 嵌入许可判定（保守口径）：
 * 禁止 restricted（0x0002）、仅预览打印（0x0004）与纯位图（0x0200）；
 * 允许安装级（0）、可编辑（0x0008）与 no-subsetting（0x0100，由调用方决定是否全量嵌入）。
 */
export function isSfntEmbeddingAllowed(fsType: number): boolean {
  if (fsType & 0x0002) return false
  if (fsType & 0x0004) return false
  if (fsType & 0x0200) return false
  return true
}
