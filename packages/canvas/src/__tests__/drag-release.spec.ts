// @vitest-environment happy-dom
// 拖拽释放兜底：原生 HTML5 拖放（图片）或在窗口外松手会吞掉 mouseup，
// 下一次 mousemove 的 buttons 已为 0；此时必须结束拖拽会话，元素不得继续跟随鼠标。
import { describe, it, expect, beforeEach } from 'vitest'
import { mmToPx } from '@worm-print-platform/core/designer'
import type { RuntimeElement, TableRow } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../core/store'
import { render } from '../core/h'
import type { El } from '../core/h'
import { getElementDefinition } from '../core/element-definitions'
import { renderTable } from '../shell/table'
import { PrintDesignerElement, definePrintDesigner } from '../print-designer'
// 触发内置内容渲染器注册
import '../shell/elements'

/** happy-dom 该版本未实现 Storage：面板折叠态读写需要 localStorage */
function stubStorage() {
  const map = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, String(v)) },
      removeItem: (k: string) => { map.delete(k) },
      clear: () => map.clear(),
    },
  })
}

/** repaint 走 requestAnimationFrame，断言前先等一帧 */
function frame() {
  return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

const PNG = 'data:image/png;base64,iVBORw0KGgo='

async function mountDesigner() {
  definePrintDesigner()
  const host = document.createElement('div')
  document.body.replaceChildren(host)
  const el = document.createElement('print-designer') as PrintDesignerElement
  host.appendChild(el)
  const store = (el as unknown as { store: DesignerStore }).store
  store.addElement('text', { left: 10, top: 10, width: 40, height: 10 })
  await frame()
  return { host, el, root: el.shadowRoot!, store }
}

beforeEach(() => stubStorage())

describe('丢失 mouseup 后的拖拽自愈', () => {
  it('下一次 mousemove 的 buttons 为 0 时结束拖拽，元素停在最后位置不再跟随', async () => {
    const { root, store } = await mountDesigner()
    store.snapToGrid = false
    const id = store.elements[0]!.id
    const node = root.querySelector<HTMLElement>(`.print-element[data-el-id="${id}"]`)!
    const pxPerMm = mmToPx(1)
    const startX = 100
    const startY = 100
    node.dispatchEvent(new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: startX, clientY: startY,
    }))
    // 按住左键拖 10mm：正常跟随
    window.dispatchEvent(new MouseEvent('mousemove', {
      buttons: 1, clientX: startX + 10 * pxPerMm, clientY: startY,
    }))
    expect(store.elements[0]!.options.left).toBeCloseTo(20, 2)
    // 模拟 mouseup 被吞（原生图片拖放 / 在窗口外松手）：左键已不在，但事件继续到达
    window.dispatchEvent(new MouseEvent('mousemove', {
      buttons: 0, clientX: startX + 30 * pxPerMm, clientY: startY,
    }))
    await frame()
    expect(store.draggingIds.size).toBe(0)
    expect(store.elements[0]!.options.left).toBeCloseTo(20, 2)
    // 后续移动不再带动元素
    window.dispatchEvent(new MouseEvent('mousemove', {
      buttons: 0, clientX: startX + 50 * pxPerMm, clientY: startY,
    }))
    expect(store.elements[0]!.options.left).toBeCloseTo(20, 2)
  })
})

function imageEl(): RuntimeElement {
  return {
    id: 'img-1',
    options: { left: 0, top: 0, width: 60, height: 20, src: PNG },
    printElementType: { type: 'image', title: '图片' },
  }
}

/** 构造含图片单元格的表格，走真实 renderTable */
function renderImageTable(): HTMLElement {
  const rows: TableRow[] = [{
    id: 'r1', type: 'data', height: 20,
    cells: [{ id: 'c1', cellType: 'image', formatter: PNG }],
  }]
  const store = new DesignerStore()
  store.addElement('table', {
    left: 0, top: 0, width: 120, height: 20, tableColWidths: [120], tableRows: rows,
  } as never)
  const el = store.elements.find(e => e.printElementType.type === 'table')!
  const host = document.createElement('div')
  render(renderTable(el, store, () => {}), host)
  return host
}

describe('画布图片禁用原生拖拽（HTML5 拖放会吞掉 mouseup）', () => {
  it('图片元素的 img 不可原生拖拽', () => {
    const host = document.createElement('div')
    const vnode = getElementDefinition('image')!.renderContent!(imageEl(), true, undefined as never) as El
    render(vnode, host)
    const img = host.querySelector('img')
    expect(img).not.toBeNull()
    // happy-dom 不反射 draggable 属性，断言 HTML attribute（浏览器按枚举属性解释 'false'）
    expect(img!.getAttribute('draggable')).toBe('false')
  })

  it('表格单元格图片的 img 不可原生拖拽', () => {
    const host = renderImageTable()
    const img = host.querySelector('.cell-image img')
    expect(img).not.toBeNull()
    expect(img!.getAttribute('draggable')).toBe('false')
  })
})
