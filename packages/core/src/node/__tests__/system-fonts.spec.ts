import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createNodeSystemFontResolver } from '../system-fonts.js'

const DEMO_TTF = resolve(import.meta.dirname, '../../../../../demos/assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf')
const tempDir = mkdtempSync(join(tmpdir(), 'worm-system-fonts-'))
mkdirSync(join(tempDir, 'nested'), { recursive: true })
copyFileSync(DEMO_TTF, join(tempDir, 'nested', 'demo.ttf'))

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true })
})

describe('Node 系统字体解析器', () => {
  it('扫描目录并列出字体族（递归子目录）', async () => {
    const resolver = createNodeSystemFontResolver({ dirs: [tempDir] })
    const families = await resolver.listFamilies()
    expect(families).toContain('ZCOOL QingKe HuangYou')
  })

  it('按族名加载字节，缺失族返回 null', async () => {
    const resolver = createNodeSystemFontResolver({ dirs: [tempDir] })
    const loaded = await resolver.load('ZCOOL QingKe HuangYou')
    expect(loaded?.bytes.byteLength).toBeGreaterThan(1000)
    expect(loaded?.family).toBe('ZCOOL QingKe HuangYou')
    expect(loaded?.fsType).toBe(0)
    expect(await resolver.load('NotInstalledFont')).toBeNull()
  })

  it('目录不存在时安全返回空列表', async () => {
    const resolver = createNodeSystemFontResolver({ dirs: [join(tempDir, 'missing-dir')] })
    expect(await resolver.listFamilies()).toEqual([])
  })
})
