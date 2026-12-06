import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('electron', () => ({ BrowserWindow: vi.fn() }))

import {
  collectFontFiles,
  dedupeFamilies,
  defaultFontDirs,
  listInstalledFontFamilies,
  parseFontFamilies,
  readFontFamilies,
  resetFontListCache,
} from './font-list.js'

/**
 * 构造最小可解析的 SFNT：n 个 face、每个 face 带 name 表，family 名用 UTF-16BE 写入（platform 3）。
 * 只覆盖解析器真正读取的字段（numTables / name 表记录 / 字符串区）。
 */
function buildFont(families: readonly string[], ttc = false): Buffer {
  // 每个 face 各带一个族名；表偏移按真实字体惯例写「相对整个文件」的绝对偏移
  const NAMES = families.map(family => Buffer.from(family, 'utf16le').swap16())
  const TABLE_LEN = 6 + 12
  const FACE_HEAD = 12 + 16
  const headerSize = ttc ? 12 + 4 * families.length : 0
  const faces = families.map((_, i) => {
    const faceStart = headerSize + families.slice(0, i).reduce((sum, __, j) =>
      sum + FACE_HEAD + TABLE_LEN + NAMES[j]!.length, 0)
    const text = NAMES[i]!
    const header = Buffer.alloc(FACE_HEAD)
    header.writeUInt32BE(0x00010000, 0)
    header.writeUInt16BE(1, 4)
    header.write('name', 12, 'latin1')
    header.writeUInt32BE(faceStart + FACE_HEAD, 20)
    const nameTable = Buffer.alloc(TABLE_LEN)
    nameTable.writeUInt16BE(0, 0)
    nameTable.writeUInt16BE(1, 2)
    nameTable.writeUInt16BE(TABLE_LEN, 4)
    nameTable.writeUInt16BE(3, 6)
    nameTable.writeUInt16BE(1, 12)
    nameTable.writeUInt16BE(text.length, 14)
    nameTable.writeUInt16BE(0, 16)
    return Buffer.concat([header, nameTable, text])
  })
  if (!ttc) return faces[0]!
  const header = Buffer.alloc(headerSize)
  header.write('ttcf', 0, 'latin1')
  header.writeUInt32BE(0x00010000, 4)
  header.writeUInt32BE(faces.length, 8)
  let offset = headerSize
  faces.forEach((face, i) => {
    header.writeUInt32BE(offset, 12 + i * 4)
    offset += face.length
  })
  return Buffer.concat([header, ...faces])
}
let dir: string

beforeEach(() => {
  resetFontListCache()
  dir = mkdtempSync(join(tmpdir(), 'worm-font-list-'))
})

describe('client 全量字体枚举', () => {
  it('解析 TTF/OTF 的 name 表得到族名', () => {
    expect(parseFontFamilies(buildFont(['PingFang SC']))).toEqual(['PingFang SC'])
    expect(readFontFamilies(writeFont('a.otf', buildFont(['Noto Sans SC'])))).toEqual(['Noto Sans SC'])
  })

  it('解析 TTC 集合内的每个 face', () => {
    expect(parseFontFamilies(buildFont(['PingFang SC', 'PingFang TC'], true)))
      .toEqual(['PingFang SC', 'PingFang TC'])
  })

  it('族名去重按 normalizeFontQuery 口径，保留首次写法', () => {
    expect(dedupeFamilies(['PingFang SC', 'pingfang sc', '  ', 'SimSun'])).toEqual(['PingFang SC', 'SimSun'])
  })

  it('递归收集字体文件，跳过非字体文件', () => {
    writeFont('a.ttf', buildFont(['A Family']))
    mkdirSync(join(dir, 'nested', 'deeper'), { recursive: true })
    writeFont(join('nested', 'deeper', 'b.ttc'), buildFont(['B Family'], true))
    writeFileSync(join(dir, 'readme.txt'), 'x')
    const files = collectFontFiles([dir])
    expect(files).toHaveLength(2)
    expect(files.every(f => /\.(ttf|ttc)$/.test(f))).toBe(true)
  })

  it('扫描到字体文件后返回合并去重的族名', async () => {
    writeFont('a.ttf', buildFont(['A Family']))
    writeFont('b.ttf', buildFont(['B Family']))
    await expect(listInstalledFontFamilies({ fontDirs: [dir] })).resolves.toEqual(['A Family', 'B Family'])
  })

  it('目录里没有字体文件时抛 FONT_QUERY_FAILED，不返回空清单', async () => {
    await expect(listInstalledFontFamilies({ fontDirs: [dir] })).rejects.toMatchObject({
      code: 'FONT_QUERY_FAILED',
    })
  })

  it('缓存期内复用结果，超过有效期后重新扫描', async () => {
    writeFont('a.ttf', buildFont(['A Family']))
    let clock = 1_000
    await listInstalledFontFamilies({ fontDirs: [dir], now: () => clock })
    writeFont('b.ttf', buildFont(['B Family']))
    await expect(listInstalledFontFamilies({ fontDirs: [dir], now: () => clock })).resolves.toEqual(['A Family'])
    clock += 5 * 60_000
    await expect(listInstalledFontFamilies({ fontDirs: [dir], now: () => clock })).resolves.toEqual(['A Family', 'B Family'])
  })

  it('各平台默认字体目录包含系统级与用户级', () => {
    expect(defaultFontDirs('darwin')).toContain('/System/Library/Fonts')
    expect(defaultFontDirs('win32').some(p => /Fonts$/i.test(p))).toBe(true)
    expect(defaultFontDirs('linux')).toContain('/usr/share/fonts')
  })
})

function writeFont(name: string, buf: Buffer): string {
  const path = join(dir, name)
  writeFileSync(path, buf)
  return path
}