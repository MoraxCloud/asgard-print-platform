// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { detectInstalledFontFamilies } from '../font-detection.js'

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
    return {
      set font(v: string) { (this as any)._font = v },
      get font() { return (this as any)._font ?? '' },
      measureText() {
        const f = ((this as any)._font as string).replace(/\s+/g, '')
        return { width: /"mashanzheng"|"simhei"/i.test(f) ? 120 : 80 }
      },
    } as any
  })
})

describe('detectInstalledFontFamilies', () => {
  it('宽度与对照族名不同才算本机已装，大小写与空白不敏感', () => {
    expect(detectInstalledFontFamilies(document, ['ma shanzheng', 'Unknown Font', 'SimHei']))
      .toEqual(['ma shanzheng', 'SimHei'])
  })

  it('返回去重后的候选写法，空白候选被忽略', () => {
    expect(detectInstalledFontFamilies(document, [' SimHei ', 'simhei', '  '])).toEqual(['SimHei'])
  })

  it('无 canvas context 时返回空数组（视为未命中，保留 URL）', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as any)
    expect(detectInstalledFontFamilies(document, ['SimHei'])).toEqual([])
  })
})
