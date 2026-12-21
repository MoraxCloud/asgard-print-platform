// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrintFontDeclaration } from '@worm-print-platform/core'
import { definePrintDesigner, type PrintDesignerElement } from '../print-designer'
import { createDefaultTemplate } from '../core/default-template'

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

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

/** 字体声明（T2 关注 family/url，weight/style 不影响本组断言） */
function font(family: string, url = `/fonts/${family.toLowerCase().replace(/\s+/g, '-')}.woff2`) {
  return { family, files: [{ url }] }
}

function templateWith(fonts: PrintFontDeclaration[]) {
  return { ...createDefaultTemplate(), fonts }
}

function multiTemplate(pages: PrintFontDeclaration[][]) {
  return { version: 1, pages: pages.map(fonts => ({ ...createDefaultTemplate(), fonts })) }
}

/** 设计期 @font-face（shadow root 内，即画布文档作用域） */
function fontCss(el: PrintDesignerElement): string {
  return (el as any).fontFaceStyle?.textContent ?? ''
}

/** 宿主文档 head 内的同一份 @font-face（shadow 内声明不触发下载） */
function hostCss(el: PrintDesignerElement): string {
  return (el as any).docFontFaceStyle?.textContent ?? ''
}

/** 选中一个文本元素后展开格式栏字体下拉，返回候选文案（首行是清除行） */
async function openFontList(el: PrintDesignerElement): Promise<string[]> {
  const store = (el as unknown as { store: any }).store
  store.addElement('text', { left: 10, top: 10, width: 40, height: 10 })
  store.selectOne(store.elements[0]!.id)
  await frame()
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('.ft-font .font-select-input')!
  input.click()
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.ft-font .font-select-option')]
    .map(li => li.textContent ?? '')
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

describe('print-designer 模板字体回退（effective fonts）', () => {
  it('只设 template 含 fonts[]、不设 fonts：注入模板 @font-face 且下拉候选含声明族名', async () => {
    const el = mount()
    el.template = templateWith([font('Template Serif', '/fonts/tpl-serif.woff2')])
    // 宿主未注入：模板声明即为 effective fonts
    expect(fontCss(el)).toContain('/fonts/tpl-serif.woff2')
    expect(hostCss(el)).toContain('/fonts/tpl-serif.woff2')
    const labels = await openFontList(el)
    expect(labels[0]).toBe('默认')
    expect(labels).toContain('Template Serif')
  })

  it('多页模板按 family 合并各页 fonts（去重），@font-face 与候选同源', async () => {
    const el = mount()
    el.template = multiTemplate([
      [font('Page One', '/fonts/page-one.woff2'), font('Shared', '/fonts/shared.woff2')],
      [font('Shared', '/fonts/shared.woff2'), font('Page Two', '/fonts/page-two.woff2')],
    ])
    const css = fontCss(el)
    expect(css).toContain('/fonts/page-one.woff2')
    expect(css).toContain('/fonts/page-two.woff2')
    expect(css.match(/\/fonts\/shared\.woff2/g)?.length).toBe(1)
    const labels = await openFontList(el)
    expect(labels.filter(label => label === 'Shared')).toHaveLength(1)
    expect(labels).toEqual(expect.arrayContaining(['Page One', 'Page Two', 'Shared']))
  })

  it('显式注入 fonts 时与模板声明按 family 合并：宿主覆盖同 family、保留模板独有、aliases 取并集，且不写回模板 JSON', async () => {
    const el = mount()
    el.template = templateWith([
      font('Template Serif', '/fonts/tpl-serif.woff2'),
      { family: 'Shared', label: '模板共享', aliases: ['OldAlias'], files: [{ url: '/fonts/tpl-shared.woff2' }] },
    ])
    el.fonts = [
      font('Host Sans', '/fonts/host-sans.woff2'),
      { family: 'Shared', label: '宿主共享', aliases: ['HostAlias'], files: [{ url: '/fonts/host-shared.woff2' }] },
    ]
    const css = fontCss(el)
    expect(css).toContain('/fonts/host-sans.woff2')
    expect(css).toContain('/fonts/tpl-serif.woff2')
    expect(css).toContain('/fonts/host-shared.woff2')
    expect(css).not.toContain('/fonts/tpl-shared.woff2')
    const labels = await openFontList(el)
    expect(labels).toContain('Host Sans')
    expect(labels).toContain('Template Serif')
    expect(labels.some(l => l.includes('宿主共享'))).toBe(true)
    // 宿主契约不变：get fonts() 仍返回注入值
    expect(el.fonts?.map(f => f.family)).toEqual(['Host Sans', 'Shared'])
    // §5.7：宿主 fonts 不写回模板 JSON
    const saved = JSON.parse(el.getTemplateJson())
    expect(saved.fonts.map((f: any) => f.family)).toEqual(['Template Serif', 'Shared'])
  })

  it('宿主注入空数组时保留模板字体声明（不再吞并模板字体）', () => {
    const el = mount()
    el.template = templateWith([font('Template Serif', '/fonts/tpl-serif.woff2')])
    el.fonts = []
    expect(fontCss(el)).toContain('/fonts/tpl-serif.woff2')
  })

  it('getFontIssues() 返回字体声明校验结果且不阻断编辑与保存', () => {
    const el = mount()
    el.template = {
      paper: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      fonts: [{ family: 'OnlineFont', aliases: ['微软雅黑'], files: [{ url: 'https://cdn.example.com/a.ttf', weight: 400 }] }],
      elements: [
        { id: 't1', type: 'text', options: { left: 10, top: 10, width: 40, height: 10, fontFamily: '微软雅黑', testData: 'OK' } },
        { id: 't2', type: 'text', options: { left: 10, top: 25, width: 40, height: 10, fontFamily: 'UndeclaredFont', testData: 'Bad' } },
      ],
    }
    const issues = el.getFontIssues()
    expect(issues.some(i => i.code === 'FONT_UNDECLARED' && i.elementId === 't2')).toBe(true)
    expect(issues.some(i => i.elementId === 't1')).toBe(false)
  })

  it('preferInstalledFonts 探测按模板回退字体进行（与 @font-face 同源）', () => {
    locallyInstalled = ['Ma Shan Zheng']
    const el = mount()
    el.template = templateWith([
      font('Ma Shan Zheng', '/fonts/masz.woff2'),
      font('Demo', '/fonts/demo.woff2'),
    ])
    el.preferInstalledFonts = true
    const css = fontCss(el)
    expect(css).not.toContain('/fonts/masz.woff2')
    expect(css).toContain('/fonts/demo.woff2')
  })

  it('未注入 fonts 时 getTemplateJson 保留模板原有 fonts[]（单页与多页）', () => {
    const el = mount()
    const single = templateWith([font('Template Serif', '/fonts/tpl-serif.woff2')])
    el.template = single
    expect(JSON.parse(el.getTemplateJson()).fonts).toEqual(single.fonts)

    const multi = multiTemplate([
      [font('Page One', '/fonts/page-one.woff2')],
      [font('Page Two', '/fonts/page-two.woff2')],
    ])
    el.template = multi
    const saved = JSON.parse(el.getTemplateJson())
    expect(saved.pages.map((p: any) => p.fonts)).toEqual([
      multi.pages[0]!.fonts, multi.pages[1]!.fonts,
    ])
  })
})

describe('print-designer 页面字体同步（R1 BLOCK 1）', () => {
  it('删除唯一声明某字体的页面后重注 @font-face，并从候选移除', async () => {
    const el = mount()
    el.template = multiTemplate([
      [font('Page One', '/fonts/page-one.woff2')],
      [font('Page Two', '/fonts/page-two.woff2')],
    ])
    expect(fontCss(el)).toContain('/fonts/page-two.woff2')
    const store = (el as unknown as { store: any }).store
    // 第 2 页是唯一声明 Page Two 的页面
    store.deletePage(1)
    // 页面字体声明变化后，shadow 与宿主文档的 @font-face 都要重注
    expect(fontCss(el)).not.toContain('/fonts/page-two.woff2')
    expect(hostCss(el)).not.toContain('/fonts/page-two.woff2')
    expect(fontCss(el)).toContain('/fonts/page-one.woff2')
    // 下拉候选与 @font-face 同源：已删页面的字体不再出现
    const labels = await openFontList(el)
    expect(labels).toContain('Page One')
    expect(labels).not.toContain('Page Two')
  })

  it('新增声明新字体的页面后同样重注', () => {
    const el = mount()
    const store = (el as unknown as { store: any }).store
    store.addPage()
    expect(fontCss(el)).toBe('')
    // 直接往新页写字体声明（等价于装载含该字体的页面模板）后走 store 结构变更路径
    store.pages[1]!.fonts = [font('Page Two', '/fonts/page-two.woff2')]
    store.emit(false)
    expect(fontCss(el)).toContain('/fonts/page-two.woff2')
  })

  it('字体未变化的普通 store 变更不重注 @font-face', () => {
    const el = mount()
    el.template = templateWith([font('Template Serif', '/fonts/tpl-serif.woff2')])
    const style = (el as any).fontFaceStyle as HTMLStyleElement
    // 哨兵：若被重注，textContent 会被覆盖回 css 文本
    style.textContent = '/* sentinel */'
    const store = (el as unknown as { store: any }).store
    store.addElement('text', { left: 5, top: 5, width: 20, height: 8 })
    expect(style.textContent).toBe('/* sentinel */')
    // 字体真的变了才重注
    store.pages[0]!.fonts = [font('Another Serif', '/fonts/another.woff2')]
    store.emit(false)
    expect(style.textContent).toContain('/fonts/another.woff2')
  })
})

describe('print-designer 格式刷字体过滤（R1 BLOCK 2）', () => {
  function painterFixture() {
    const el = mount()
    el.template = templateWith([font('Template Serif', '/fonts/tpl-serif.woff2')])
    const store = (el as unknown as { store: any }).store
    const src = store.addElement('text', { left: 10, top: 10, width: 30, height: 8 })
    const dst = store.addElement('text', { left: 50, top: 10, width: 30, height: 8 })
    store.updateElement(dst.id, { fontFamily: 'SimHei' })
    return { el, store, src, dst }
  }

  it('源元素未声明的 fontFamily 不传播，目标保留原字体', () => {
    const { el, store, src, dst } = painterFixture()
    store.updateElement(src.id, { fontFamily: 'Zapfino' })
    store.select(new Set([src.id]))
    expect((el as any).format.pickPainterSource()).toBe(true)
    store.select(new Set([dst.id]))
    expect(dst.options.fontFamily).toBe('SimHei')
  })

  it('源元素已声明的字体正常复制', () => {
    const { el, store, src, dst } = painterFixture()
    store.updateElement(src.id, { fontFamily: 'Template Serif' })
    store.select(new Set([src.id]))
    expect((el as any).format.pickPainterSource()).toBe(true)
    store.select(new Set([dst.id]))
    expect(dst.options.fontFamily).toBe('Template Serif')
  })
})
