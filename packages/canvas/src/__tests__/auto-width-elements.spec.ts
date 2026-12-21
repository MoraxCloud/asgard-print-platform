// 画布元素自动宽度可见文本（§6.2）：截断、单行样式、无 data-fit。
import { describe, expect, it } from 'vitest'
import type { RuntimeElement } from '@worm-print-platform/core/designer'
import { DesignerStore } from '../core/store'
import { getElementDefinition } from '../core/element-definitions'
import '../shell/elements'
import { render } from '../core/h'
import type { El } from '../core/h'
import { renderDesignElement } from '../shell/elements'
import type { ShellCtx } from '../shell/controls'

function element(type: string, options: Record<string, unknown> = {}): RuntimeElement {
  return {
    id: 'el-aw',
    printElementType: { type, title: type },
    options: { left: 0, top: 0, width: 20, height: 6, fontSize: 10, ...options },
  } as unknown as RuntimeElement
}
function mount(type: string, options: Record<string, unknown> = {}): HTMLElement {
  const container = document.createElement('div')
  const renderer = getElementDefinition(type)?.renderContent
  expect(renderer).toBeTypeOf('function')
  render(renderer!(element(type, options), true) as El, container)
  return container
}

describe('画布 checkboxLabel 自动宽度', () => {
  it('超限内容截断为 育…，单行样式、无 data-fit', () => {
    const root = mount('checkboxLabel', {
      autoWidth: true, formatter: '育肥猪', maxWidth: 12, width: 12,
      checkboxSizeMode: 'fontSize', labelGap: 1.5,
    })
    const label = root.querySelector('.print-checkbox-label-text') as HTMLElement
    expect(label.textContent).toBe('育…')
    expect(label.style.whiteSpace).toBe('nowrap')
    expect(label.style.textOverflow).toBe('ellipsis')
    expect(label.hasAttribute('data-fit')).toBe(false)
  })

  it('空标签走纯方框，无标签节点', () => {
    const root = mount('checkboxLabel', { autoWidth: true, formatter: '' })
    expect(root.querySelector('.print-checkbox-label-text')).toBeNull()
  })
})

describe('画布 text 自动宽度', () => {
  it('超限内容截断为 育…（maxWidth=9 + 内边距）', () => {
    const root = mount('text', {
      autoWidth: true, formatter: '育肥猪', maxWidth: 9, width: 9,
      contentPaddingLeft: 1, contentPaddingRight: 1,
    })
    const txt = root.querySelector('.print-text') as HTMLElement
    expect(txt.textContent).toBe('育…')
    expect(txt.style.whiteSpace).toBe('nowrap')
    expect(txt.style.textOverflow).toBe('ellipsis')
    expect(txt.hasAttribute('data-fit')).toBe(false)
  })

  it('非自动模式保留原文', () => {
    const root = mount('text', { autoWidth: false, formatter: '育肥猪' })
    expect((root.querySelector('.print-text') as HTMLElement).textContent).toBe('育肥猪')
  })
})

describe('renderDesignElement dynamic 预览宽度', () => {
  function ctxWithDesignData(designData: Record<string, any>[]) {
    const store = new DesignerStore()
    const ctx = {
      store, format: {} as any, state: {} as any, repaint: () => {}, fire: () => {},
      showHelp: false, isEdit: true,
      host: { designData },
    } as unknown as ShellCtx
    return ctx
  }

  it('dynamic 改变 label 时预览按内容重算宽度，且不写回 store', () => {
    const ctx = ctxWithDesignData([{ label: '育肥猪' }])
    const el = {
      id: 'dyn-1', printElementType: { type: 'text' },
      options: {
        left: 0, top: 0, width: 3.53, height: 6, fontSize: 10, autoWidth: true,
        formatter: '种', dynamic: { formatter: 'label' },
      },
    } as unknown as RuntimeElement
    const host = document.createElement('div')
    render(renderDesignElement(ctx, el), host)
    const node = host.querySelector<HTMLElement>('.print-element')!
    // 预览可见文本为 dynamic 求值后的内容，宽度随之变宽（> 初值）
    expect(node.style.width).toBeTruthy()
    expect(parseFloat(node.style.width)).toBeGreaterThan(3.53)
    expect((host.querySelector('.print-text') as HTMLElement).textContent).not.toBe('种')
    // store 中元素宽度未被 dynamic 预览改写
    expect(el.options.width).toBe(3.53)
  })
})
