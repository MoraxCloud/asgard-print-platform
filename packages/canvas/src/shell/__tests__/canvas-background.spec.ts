// @vitest-environment happy-dom
// 纸张设计背景图的 img 不能参与原生 HTML5 拖放：
// 拖放期间浏览器不派发 mousemove/mouseup，松手后设计器的拖拽会话会卡在元素上。
import { describe, it, expect } from 'vitest'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { renderCanvasArea } from '../canvas'
import type { CanvasUI } from '../canvas'

const EMPTY_CANVAS_UI: CanvasUI = {
  geom: {} as never,
  marquee: { visible: false, x: 0, y: 0, w: 0, h: 0 },
  contextMenu: { visible: false, x: 0, y: 0, flipX: 0, flipY: 0, targetId: null },
  guidePreview: null,
  zoneResizing: null,
  scrollX: 0,
  scrollY: 0,
}

function makeCtx() {
  const store = new DesignerStore()
  store.updateTemplateData({
    designBackground: { src: 'data:image/png;base64,iVBORw0KGgo=', rotation: 0 },
  } as never)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  return { store, ctx }
}

describe('设计稿背景图', () => {
  it('背景 img 禁用原生拖拽', () => {
    const { ctx } = makeCtx()
    const host = document.createElement('div')
    render(renderCanvasArea(ctx, EMPTY_CANVAS_UI), host)
    const img = host.querySelector<HTMLImageElement>('.design-background img')
    expect(img).not.toBeNull()
    // happy-dom 不反射 draggable，断言 HTML attribute（浏览器按枚举属性解释 'false'）
    expect(img!.getAttribute('draggable')).toBe('false')
  })
})
