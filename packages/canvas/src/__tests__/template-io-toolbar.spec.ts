// @vitest-environment happy-dom
// 工具栏「导入模板 / 导出模板」低优先级可收纳单元：独立显隐、声明式开关、收纳顺序与点击派发。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOLBAR_UNITS } from '../shell/toolbar-overflow'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'

function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)) },
      removeItem: (key: string) => { map.delete(key) },
      clear: () => map.clear(),
    },
  })
}

function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

async function mount(setup?: (el: PrintDesignerElement) => void) {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  setup?.(el)
  host.appendChild(el)
  await frame()
  return { el, root: el.shadowRoot! }
}

const unit = (root: ShadowRoot) => root.querySelector<HTMLElement>('.tb-ou[data-unit="template-io"]')
const importBtn = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('[data-test="import-template"]')
const exportBtn = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('[data-test="export-template"]')

beforeEach(stubStorage)

describe('工具栏模板导入导出单元', () => {
  it('默认在 .tb-ou[data-unit="template-io"] 内渲染两个次按钮', async () => {
    const { root } = await mount()
    expect(unit(root)).toBeTruthy()
    expect(importBtn(root)?.textContent).toBe('导入模板')
    expect(exportBtn(root)?.textContent).toBe('导出模板')
    expect(importBtn(root)?.classList.contains('btn-secondary')).toBe(true)
    expect(exportBtn(root)?.classList.contains('btn-secondary')).toBe(true)
  })

  it('TOOLBAR_UNITS 以 order: -1、无 pinned 注册且先于 clipboard 收纳', () => {
    const def = TOOLBAR_UNITS.find(u => u.id === 'template-io')
    expect(def).toBeTruthy()
    expect(def!.order).toBe(-1)
    expect(def!.pinned).toBeUndefined()
    expect(def!.labelKey).toBe('toolbarOverflow.templateIo')
    const clipboard = TOOLBAR_UNITS.find(u => u.id === 'clipboard')
    expect(def!.order).toBeLessThan(clipboard!.order)
    const sorted = TOOLBAR_UNITS.filter(u => !u.pinned).slice().sort((a, b) => a.order - b.order)
    expect(sorted[0]!.id).toBe('template-io')
  })

  it('showImportTemplate=false 只隐藏导入按钮', async () => {
    const { el, root } = await mount()
    el.showImportTemplate = false
    await frame()
    expect(importBtn(root)).toBeNull()
    expect(exportBtn(root)).toBeTruthy()
    expect(el.getAttribute('show-import-template')).toBe('false')
  })

  it('showExportTemplate=false 只隐藏导出按钮', async () => {
    const { el, root } = await mount()
    el.showExportTemplate = false
    await frame()
    expect(exportBtn(root)).toBeNull()
    expect(importBtn(root)).toBeTruthy()
    expect(el.getAttribute('show-export-template')).toBe('false')
  })

  it('两者都为 false 时整单元不渲染', async () => {
    const { el, root } = await mount()
    el.showImportTemplate = false
    el.showExportTemplate = false
    await frame()
    expect(unit(root)).toBeNull()
  })

  it('挂载前声明式 attribute 同样生效', async () => {
    const { el, root } = await mount(e => {
      e.setAttribute('show-import-template', 'false')
      e.setAttribute('show-export-template', 'false')
    })
    expect(unit(root)).toBeNull()
    el.showImportTemplate = true
    await frame()
    expect(importBtn(root)).toBeTruthy()
    expect(exportBtn(root)).toBeNull()
  })

  it('点击导出按钮触发 exportTemplate，点击导入按钮打开模板文件选择框并交给 importTemplate', async () => {
    const { el, root } = await mount()
    const exportSpy = vi.spyOn(el, 'exportTemplate').mockReturnValue(undefined)
    const importSpy = vi.spyOn(el, 'importTemplate').mockResolvedValue(undefined)
    const pickerSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})

    exportBtn(root)!.click()
    importBtn(root)!.click()

    expect(exportSpy).toHaveBeenCalledTimes(1)
    const input = root.querySelector<HTMLInputElement>('input[data-test="template-file-input"]')!
    expect(input).toBeTruthy()
    expect(pickerSpy).toHaveBeenCalledTimes(1)
    const file = new File(['{}'], 'template.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change'))
    expect(importSpy).toHaveBeenCalledWith(file)
  })
})
