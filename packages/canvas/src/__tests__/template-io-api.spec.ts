// @vitest-environment happy-dom
// 模板文件级 API：exportTemplate / importTemplate 的下载、校验、载入、事件与错误提示。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignerStore } from '../core/store'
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
  return el
}

function makeFile(text: string, name = 'template.json'): File {
  return new File([text], name, { type: 'application/json' })
}

const singleTemplate = {
  paperSize: 'A4',
  orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  elements: [{ id: 'el-import-1', type: 'text', left: 10, top: 10, width: 40, height: 10, options: { formatter: '导入成功' } }],
}

const multiTemplate = {
  pages: [
    singleTemplate,
    { ...singleTemplate, elements: [{ id: 'el-import-2', type: 'text', left: 10, top: 10, width: 40, height: 10, options: { formatter: '第二页' } }] },
  ],
}

const alertSpy = vi.fn()
const clickSpy = vi.fn()

beforeEach(() => {
  stubStorage()
  alertSpy.mockClear()
  clickSpy.mockClear()
  vi.stubGlobal('alert', alertSpy)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:template-io')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clickSpy)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('模板文件级 API：exportTemplate', () => {
  it('导出格式化 JSON 并触发默认文件名下载，派发 template-export 事件', async () => {
    const el = await mount()
    const events: Array<{ detail: unknown; bubbles: boolean; composed: boolean }> = []
    el.addEventListener('template-export', ev => {
      const e = ev as CustomEvent<string>
      events.push({ detail: e.detail, bubbles: e.bubbles, composed: e.composed })
    })

    const result = el.exportTemplate()
    await frame()

    expect(typeof result).toBe('string')
    expect(result).toBe(JSON.stringify(JSON.parse(result!), null, 2))
    expect(alertSpy).not.toHaveBeenCalled()
    const anchors = clickSpy.mock.instances as HTMLAnchorElement[]
    expect(anchors).toHaveLength(1)
    expect(anchors[0]!.download).toMatch(/^template-\d+\.json$/)
    expect(anchors[0]!.href).toBe('blob:template-io')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:template-io')
    expect(events).toHaveLength(1)
    expect(events[0]!.detail).toBe(result)
    expect(events[0]!.bubbles).toBe(true)
    expect(events[0]!.composed).toBe(true)
  })

  it('传入 fileName 时覆盖默认下载名', async () => {
    const el = await mount()
    el.exportTemplate('my-template.json')
    await frame()
    expect((clickSpy.mock.instances as HTMLAnchorElement[])[0]?.download).toBe('my-template.json')
  })

  it('拼版非法时提示 issues[0].message、切到页面属性页签，不下载也不派发事件', async () => {
    const el = await mount()
    const store = (el as unknown as { store: DesignerStore }).store
    store.updateTemplateData({
      tiling: { enabled: true, sheetPaperSize: 'CUSTOM' },
    } as never)
    const events: string[] = []
    el.addEventListener('template-export', ev => events.push(String((ev as CustomEvent).detail)))
    const state = (el as unknown as { state: { propTab: string } }).state
    state.propTab = 'element'

    const result = el.exportTemplate()

    expect(result).toBeUndefined()
    expect(alertSpy).toHaveBeenCalledTimes(1)
    expect(String(alertSpy.mock.calls[0]![0])).toBeTruthy()
    expect(state.propTab).toBe('page')
    expect(clickSpy).not.toHaveBeenCalled()
    expect(events).toEqual([])
  })
})

describe('模板文件级 API：importTemplate', () => {
  it('合法单页 JSON 成功载入，返回载入后模板并派发 template-import', async () => {
    const el = await mount()
    const events: Array<{ detail: unknown; bubbles: boolean; composed: boolean }> = []
    el.addEventListener('template-import', ev => {
      const e = ev as CustomEvent<string>
      events.push({ detail: e.detail, bubbles: e.bubbles, composed: e.composed })
    })

    const result = await el.importTemplate(makeFile(JSON.stringify(singleTemplate)))

    expect(result).toBeTruthy()
    expect(JSON.parse(el.getTemplateJson())).toEqual(result)
    expect((result as { elements: unknown[] }).elements).toHaveLength(1)
    expect(alertSpy).not.toHaveBeenCalled()
    expect(events).toHaveLength(1)
    expect(events[0]!.detail).toBe(el.getTemplateJson())
    expect(events[0]!.bubbles).toBe(true)
    expect(events[0]!.composed).toBe(true)
  })

  it('合法多页 JSON 成功载入并返回载入后的模板', async () => {
    const el = await mount()
    const result = await el.importTemplate(makeFile(JSON.stringify(multiTemplate)))

    expect(result).toBeTruthy()
    expect(Array.isArray((result as { pages?: unknown[] }).pages)).toBe(true)
    expect(JSON.parse(el.getTemplateJson())).toEqual(result)
    expect(alertSpy).not.toHaveBeenCalled()
  })

  it('空文件与非 JSON 文件提示 invalidJson，画布零变化', async () => {
    const el = await mount()
    const before = el.getTemplateJson()
    expect(await el.importTemplate(makeFile(''))).toBeUndefined()
    expect(await el.importTemplate(makeFile('not-json'))).toBeUndefined()
    expect(el.getTemplateJson()).toBe(before)
    expect(alertSpy).toHaveBeenCalledTimes(2)
    expect(String(alertSpy.mock.calls[0]![0])).toBe('模板文件不是有效的 JSON 文件')
  })

  it('合法 JSON 但缺 paperSize / margins / elements 时提示 invalidStructure，画布零变化', async () => {
    const el = await mount()
    const before = el.getTemplateJson()
    for (const invalid of [
      { margins: { top: 10 }, elements: [] },
      { paperSize: 'A4', elements: [] },
      { paperSize: 'A4', margins: { top: 10 } },
      { pages: [] },
      { pages: [singleTemplate, { paperSize: 'A4', margins: { top: 10 } }] },
    ]) {
      expect(await el.importTemplate(makeFile(JSON.stringify(invalid)))).toBeUndefined()
      expect(el.getTemplateJson()).toBe(before)
    }
    expect(alertSpy).toHaveBeenCalledTimes(5)
    expect(String(alertSpy.mock.calls[0]![0])).toBe('模板文件结构不合法，需包含纸张尺寸、页边距与元素，或多页 pages 配置')
  })

  it('内置导入按钮通过隐藏文件选择框载入模板并派发 template-import', async () => {
    const el = await mount()
    const root = el.shadowRoot!
    const events: string[] = []
    const imported = new Promise<string>(resolve => {
      el.addEventListener('template-import', ev => {
        const detail = (ev as CustomEvent<string>).detail
        events.push(detail)
        resolve(detail)
      })
    })
    const btn = root.querySelector<HTMLButtonElement>('[data-test="import-template"]')!
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})

    btn.click()
    const input = root.querySelector<HTMLInputElement>('input[data-test="template-file-input"]')
    expect(input).toBeTruthy()
    expect(input!.accept).toBe('application/json,.json')
    expect(clickSpy).toHaveBeenCalledTimes(1)

    Object.defineProperty(input!, 'files', { value: [makeFile(JSON.stringify(singleTemplate))], configurable: true })
    input!.dispatchEvent(new Event('change'))
    await imported

    const loaded = JSON.parse(el.getTemplateJson()) as { elements: Array<{ options?: { formatter?: string } }> }
    expect(loaded.elements[0]?.options?.formatter).toBe('导入成功')
    expect(events).toHaveLength(1)
    expect(JSON.parse(events[0]!)).toEqual(loaded)
    expect(input!.value).toBe('')
  })

  it('FileReader 读取失败时提示 readFailed 并返回 undefined', async () => {
    const el = await mount()
    const before = el.getTemplateJson()
    const readSpy = vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
    })

    expect(await el.importTemplate(makeFile('{}'))).toBeUndefined()
    expect(el.getTemplateJson()).toBe(before)
    expect(alertSpy).toHaveBeenCalledTimes(1)
    expect(String(alertSpy.mock.calls[0]![0])).toBe('读取模板文件失败，请重试')
    expect(readSpy).toHaveBeenCalledTimes(1)
  })
})

describe('模板文件级 API：显隐开关不影响旁路调用', () => {
  it('showImportTemplate/showExportTemplate 为 false 时两 API 仍正常', async () => {
    const el = await mount()
    el.showImportTemplate = false
    el.showExportTemplate = false

    expect(el.exportTemplate('still-works.json')).toBeTruthy()
    expect((clickSpy.mock.instances as HTMLAnchorElement[])[0]?.download).toBe('still-works.json')
    const loaded = await el.importTemplate(makeFile(JSON.stringify(singleTemplate)))
    expect(loaded).toBeTruthy()
    expect(JSON.parse(el.getTemplateJson())).toEqual(loaded)
    expect(alertSpy).not.toHaveBeenCalled()
  })
})
