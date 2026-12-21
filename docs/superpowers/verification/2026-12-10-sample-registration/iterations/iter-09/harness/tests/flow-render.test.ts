import { describe, expect, it } from 'vitest'

import {
  applyFlowFitSizes,
  applyTextFitKey,
  buildFlowChildAttributes,
  buildFlowContainerStyle,
  buildFlowFitKey,
  buildFlowItemBoxStyle,
  buildFlowItemGridColumn,
  flowRowGapBefore,
  resolveFlowChildTextFit,
  shouldRenderFlowSlice,
  templateReferencesPageNumbers,
  type FlowRenderItemInstance,
} from '../src/flow-render.js'

describe('流式复合项渲染（§8.6）', () => {
  it('复合键形如 fi|flowId|itemIndex|childId，分隔符不得出现在 id 中', () => {
    expect(buildFlowFitKey({ flowId: 'flow-1', itemIndex: 2, childId: 't1' })).toBe('fi|flow-1|2|t1')
    expect(() => buildFlowFitKey({ flowId: 'a|b', itemIndex: 0, childId: 't' })).toThrow()
    expect(() => buildFlowFitKey({ flowId: 'f', itemIndex: 0, childId: 'a|b' })).toThrow()
  })

  it('textFit 只允许 clip/shrink，autoHeight 兜底 clip 并提示', () => {
    expect(resolveFlowChildTextFit('shrink')).toEqual({ fit: 'shrink' })
    expect(resolveFlowChildTextFit('clip')).toEqual({ fit: 'clip' })
    expect(resolveFlowChildTextFit(undefined)).toEqual({ fit: 'clip' })
    expect(resolveFlowChildTextFit('autoHeight')).toEqual({ fit: 'clip', diagnostic: 'flow-item.text-fit-auto-height-fallback' })
  })

  it('项内子元素只输出 data-fit-key，不输出 measure/element 标识', () => {
    const attributes = buildFlowChildAttributes({ fitKey: 'fi|f|0|t', fit: 'shrink', measureId: 'm1', elementId: 'e1' })
    expect(attributes).toBe('data-fit-key="fi|f|0|t"')
    expect(attributes).not.toContain('data-measure-id')
    expect(attributes).not.toContain('data-element-id')
  })

  it('测量字号按复合键写回对应项实例，同一子 id 互不串值', () => {
    const instances: FlowRenderItemInstance[] = [
      { index: 0, itemCtx: {}, children: [{ id: 't', type: 'text', options: {} }] },
      { index: 1, itemCtx: {}, children: [{ id: 't', type: 'text', options: {} }] },
    ]
    const sizes = new Map([['fi|flow|0|t', 10], ['fi|flow|1|t', 12]])
    const applied = applyFlowFitSizes(instances, 'flow', sizes)

    expect(applied[0].children[0].options._fitFontSize).toBe(10)
    expect(applied[1].children[0].options._fitFontSize).toBe(12)
    expect(instances[0].children[0].options._fitFontSize).toBeUndefined()
  })

  it('applyTextFitSizes 先处理 fi| 复合键，再走元素级逻辑', () => {
    const calls: string[] = []
    applyTextFitKey('fi|f|0|t', { flow: key => calls.push(`flow:${key}`), element: key => calls.push(`element:${key}`) })
    applyTextFitKey('el-1', { flow: key => calls.push(`flow:${key}`), element: key => calls.push(`element:${key}`) })
    expect(calls).toEqual(['flow:fi|f|0|t', 'element:el-1'])
  })

  it('固定模式用网格，动态模式高度自适应且不裁切', () => {
    const fixed = buildFlowContainerStyle({ mode: 'fixed', columns: 4, gapX: 2, gapY: 1, itemHeight: 5 })
    expect(fixed).toContain('display:grid')
    expect(fixed).toContain('grid-template-columns:repeat(4,minmax(0,1fr))')
    expect(fixed).toContain('column-gap:2mm')
    expect(fixed).toContain('row-gap:1mm')
    expect(fixed).toContain('grid-auto-rows:5mm')
    expect(fixed).toContain('overflow:hidden')

    const dynamic = buildFlowContainerStyle({ mode: 'dynamic', columns: 4, gapX: 2, gapY: 1, itemHeight: 5 })
    expect(dynamic).toContain('height:auto')
    expect(dynamic).toContain('overflow:visible')
  })

  it('跨列只改项框网格跨度', () => {
    expect(buildFlowItemGridColumn(3)).toBe('grid-column:span 3')
  })

  it('动态行间距只加在片内非首行之前', () => {
    expect(flowRowGapBefore({ rowIndex: 0, sliceStart: 0, gapY: 2 })).toBe(0)
    expect(flowRowGapBefore({ rowIndex: 2, sliceStart: 0, gapY: 2 })).toBe(2)
    expect(flowRowGapBefore({ rowIndex: 3, sliceStart: 3, gapY: 2 })).toBe(0)
  })

  it('空列表：固定模式保留空容器框，动态模式不产出切片', () => {
    expect(shouldRenderFlowSlice({ mode: 'fixed', itemCount: 0 })).toBe(true)
    expect(shouldRenderFlowSlice({ mode: 'dynamic', itemCount: 0 })).toBe(false)
    expect(shouldRenderFlowSlice({ mode: 'dynamic', itemCount: 1 })).toBe(true)
  })

  it('项框样式相对定位、border-box、固定宽高并裁切', () => {
    const style = buildFlowItemBoxStyle({ width: 20, height: 5, backgroundColor: '#fff', borderWidthPt: 0.75, borderColor: '#000', borderRadiusMm: 1 })
    expect(style).toContain('position:relative')
    expect(style).toContain('box-sizing:border-box')
    expect(style).toContain('width:20mm')
    expect(style).toContain('height:5mm')
    expect(style).toContain('background:#fff')
    expect(style).toContain('border:0.75pt solid #000')
    expect(style).toContain('border-radius:1mm')
    expect(style).toContain('overflow:hidden')
  })

  it('页码引用扫描不递归项模板，只走顶层与普通子元素', () => {
    expect(templateReferencesPageNumbers({ formatter: '{pageIndex}' })).toBe(true)
    expect(templateReferencesPageNumbers({ flowItemTemplate: [{ options: { formatter: '{pageIndex}' } }] })).toBe(false)
    expect(templateReferencesPageNumbers({ children: [{ formatter: '{totalPages}' }] })).toBe(true)
  })
})
