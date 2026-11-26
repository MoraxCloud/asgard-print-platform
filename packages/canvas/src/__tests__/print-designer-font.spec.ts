// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { definePrintDesigner, type PrintDesignerElement } from '../print-designer'

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
    return {
      set font(v: string) { (this as any)._font = v },
      get font() { return (this as any)._font ?? '' },
      measureText() {
        const f = ((this as any)._font as string).replace(/\s+/g, '')
        return { width: /"mashanzheng"/i.test(f) ? 120 : 80 }
      },
      // 设计器挂载时会绘制标尺：补齐 2d 上下文的空方法，避免测试桩破坏无关绘制
      setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fillText() {}, save() {}, translate() {}, rotate() {}, restore() {},
    } as any
  })
})

function mount() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  return el
}

describe('print-designer 本机字体优先', () => {
  it('开启 preferInstalledFonts 时本机已装族名不再注入 @font-face', () => {
    const el = mount()
    el.fonts = [
      { family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] },
      { family: 'Demo', files: [{ url: '/fonts/demo.woff2' }] },
    ]
    el.preferInstalledFonts = true
    const css = (el as any).fontFaceStyle?.textContent ?? ''
    expect(css).not.toContain('/fonts/masz.woff2')
    expect(css).toContain('/fonts/demo.woff2')
  })

  it('默认关闭，全部 @font-face 都注入', () => {
    const el = mount()
    el.fonts = [{ family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] }]
    expect((el as any).fontFaceStyle?.textContent).toContain('/fonts/masz.woff2')
  })
})
