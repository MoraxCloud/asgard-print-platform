// @vitest-environment happy-dom
// 容器嵌套的属性台作用域与容器插件 UI：
// ① 嵌套选中时属性台按 resolveSelection 的元素出组，而不是恒显示根元素；
// ② 区块 / HTML 盒子的插件自定义属性行（data-plugin-prop）可用。
import { beforeEach, describe, expect, it } from 'vitest'
import type { ElementPath } from '@worm-print-platform/core'
import type { ElementType } from '@worm-print-platform/core/designer'
import { clearElementUIs } from '@worm-print-platform/plugin-kit'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderPropertyPanel } from '../property-panel'
import { installContainerUIs } from '../../plugins/containers/ui'

function ctxOf(store: DesignerStore): ShellCtx {
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'element', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  return {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: { fonts: [] },
  }
}

function paint(ctx: ShellCtx): HTMLElement {
  const host = document.createElement('div')
  render(renderPropertyPanel(ctx), host)
  return host
}

function addCellWithText(store: DesignerStore) {
  const layout = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
  const rootPath: ElementPath = { rootId: layout.id, steps: [] }
  const text = store.addNestedElement(rootPath, { type: 'text', dropPoint: { x: 10, y: 10 } })!
  text.options.formatter = 'NESTED'
  const childPath: ElementPath = { rootId: layout.id, steps: [{ relation: 'children', id: text.id }] }
  store.setNestedSelection(childPath)
  return { layout, text, childPath }
}

describe('容器嵌套属性台', () => {
  beforeEach(() => {
    clearElementUIs()
    installContainerUIs()
  })

  it('嵌套选中：属性台按嵌套元素解析内容绑定', () => {
    const store = new DesignerStore()
    addCellWithText(store)
    const host = paint(ctxOf(store))
    const input = host.querySelector<HTMLInputElement>('[data-focus-key="bind:options.formatter"]')
    expect(input, '嵌套 text 的内容绑定应出现在属性台').not.toBeNull()
    expect(input!.value).toBe('NESTED')
  })

  it('区块：插件自定义属性行齐全', () => {
    const store = new DesignerStore()
    const cell = store.addElement('cell' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(cell.id)
    const ctx = ctxOf(store)
    ctx.state.propTab = 'custom'
    const host = paint(ctx)
    for (const key of [
      'direction', 'columns', 'gapX', 'gapY', 'wrap', 'autoSpan', 'maxSpan',
      'dataSource', 'itemWidth', 'itemHeight', 'fixedColumns', 'fixedRows',
      'autoWidth', 'maxWidth', 'padding',
    ]) {
      expect(host.querySelector(`[data-plugin-prop="${key}"]`), `缺少 ${key} 行`).not.toBeNull()
    }
  })

  it('HTML 盒子：HTML 片段、尺寸与溢出属性行齐全', () => {
    const store = new DesignerStore()
    const html = store.addElement('htmlDiv' as ElementType, { left: 10, top: 10, width: 100, height: 40 })
    store.selectOne(html.id)
    const ctx = ctxOf(store)
    ctx.state.propTab = 'custom'
    const host = paint(ctx)
    for (const key of ['formatter', 'width', 'height', 'padding', 'overflow']) {
      expect(host.querySelector(`[data-plugin-prop="${key}"]`), `缺少 ${key} 行`).not.toBeNull()
    }
  })
})
