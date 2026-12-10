import { describe, it, expect } from 'vitest'
import { buildFontFaceCss, filterFontDeclarations } from '../fonts.js'
import type { PrintFontDeclaration } from '../fonts.js'
import { mergeFontDeclarations } from '../multi-template.js'
import type { TemplateData } from '../../render/types.js'

// 只声明族名、不带 files：离线字体交回渲染机，由 CSS 字体栈落到本机已装的同名体，
// 没装则按兜底栈渲染。files 在类型上已可省略（tsc 不允许对可选属性写 @ts-expect-error）。
const systemOnly: PrintFontDeclaration = { family: 'STHeiti' }
const alsoSystemOnly: PrintFontDeclaration = { family: 'STKaiti', label: '楷体' }

describe('字体声明的缺省 files（本机离线字体）', () => {
  it('只声明族名时不生成任何 @font-face，族名交给 CSS 字体栈', () => {
    expect(buildFontFaceCss([systemOnly, alsoSystemOnly])).toBe('')
  })

  it('无 files 与空 files 行为等价，混写时只输出真正带 URL 的那条', () => {
    const withUrl: PrintFontDeclaration = { family: 'Brand Sans', files: [{ url: '/fonts/brand.woff2' }] }
    const css = buildFontFaceCss([systemOnly, { family: 'STSong', files: [] }, withUrl])
    expect(css).toContain('font-family:"Brand Sans"')
    expect(css).not.toContain('STHeiti')
    expect(css).not.toContain('STSong')
  })

  it('本机字体优先开关可按族名剔除，缺 files 的声明不因过滤报错', () => {
    const kept = filterFontDeclarations([systemOnly, alsoSystemOnly], ['stheiti'])
    expect(kept.map(f => f.family)).toEqual(['STKaiti'])
    expect(filterFontDeclarations([systemOnly], [])).toEqual([systemOnly])
  })

  it('多页合并去重不吃掉缺 files 的声明', () => {
    const page = (fonts: PrintFontDeclaration[]) => ({ fonts } as unknown as TemplateData)
    const merged = mergeFontDeclarations([
      page([systemOnly]),
      page([systemOnly, alsoSystemOnly]),
    ])
    expect(merged.map(f => f.family)).toEqual(['STHeiti', 'STKaiti'])
  })
})
