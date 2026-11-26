// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { definePrintDesigner, type PrintDesignerElement } from '../print-designer'

let locallyInstalled: string[] = []

beforeEach(() => {
  locallyInstalled = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const canvas = this
    return {
      set font(v: string) { (this as any)._font = v },
      get font() { return (this as any)._font ?? '' },
      measureText() {
        const f = ((this as any)._font as string).replace(/\s+/g, '')
        // 主文档已被注入 @font-face：那里量到的是 Web 字体，不等于本机安装。
        // 隔离文档里只有真正的本机字体会让宽度不同。
        if (canvas.ownerDocument === document) return { width: /"mashanzheng"/i.test(f) ? 120 : 80 }
        const installed = locallyInstalled.some(name => f.includes(`"${name.replace(/\s+/g, '')}"`))
        return { width: installed ? 120 : 80 }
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
    locallyInstalled = ['Ma Shan Zheng']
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

  it('先设 fonts 再开开关时，不被自身注入的 @font-face 误判为本机已装', () => {
    const el = mount()
    el.fonts = [{ family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] }]
    el.preferInstalledFonts = true
    expect((el as any).fontFaceStyle?.textContent).toContain('/fonts/masz.woff2')
  })

  it('默认关闭，全部 @font-face 都注入', () => {
    const el = mount()
    el.fonts = [{ family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] }]
    expect((el as any).fontFaceStyle?.textContent).toContain('/fonts/masz.woff2')
  })
})
