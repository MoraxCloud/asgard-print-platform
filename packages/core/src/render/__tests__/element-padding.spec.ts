// 元素内容内边距单点：mm 口径、非法值归 0、内容盒夹取与判空
import { describe, it, expect } from 'vitest'
import {
  resolveContentPadding,
  hasContentPadding,
  contentBoxSize,
  contentPaddingCss,
} from '../element-padding.js'

describe('resolveContentPadding：字段解析', () => {
  it('未设 / undefined → 四边 0', () => {
    expect(resolveContentPadding(undefined)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    expect(resolveContentPadding({})).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
  })

  it('四边独立读取，单位 mm', () => {
    expect(resolveContentPadding({
      contentPaddingTop: 1.5, contentPaddingRight: 2, contentPaddingBottom: 3.25, contentPaddingLeft: 4,
    })).toEqual({ top: 1.5, right: 2, bottom: 3.25, left: 4 })
  })

  it('负数 / NaN / Infinity / 非数字 → 按 0 处理', () => {
    expect(resolveContentPadding({
      contentPaddingTop: -1,
      contentPaddingRight: Number.NaN,
      contentPaddingBottom: Number.POSITIVE_INFINITY,
      contentPaddingLeft: '3' as unknown as number,
    })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
  })
})

describe('hasContentPadding：是否有任一非 0 边', () => {
  it('全 0 为 false，单边非 0 为 true', () => {
    expect(hasContentPadding({ top: 0, right: 0, bottom: 0, left: 0 })).toBe(false)
    expect(hasContentPadding({ top: 0, right: 0.5, bottom: 0, left: 0 })).toBe(true)
  })
})

describe('contentBoxSize：内容盒尺寸', () => {
  it('宽高各扣左右 / 上下内边距', () => {
    expect(contentBoxSize(20, 3.5, { top: 0.5, right: 1, bottom: 0.5, left: 2 })).toEqual({ width: 17, height: 2.5 })
  })

  it('内边距超过盒尺寸时夹到 0，不出现负值', () => {
    expect(contentBoxSize(2, 1, { top: 1, right: 2, bottom: 1, left: 2 })).toEqual({ width: 0, height: 0 })
  })
})

describe('contentPaddingCss：CSS 四值简写', () => {
  it('按 top right bottom left（mm）输出', () => {
    expect(contentPaddingCss({ top: 1, right: 2, bottom: 3, left: 4 })).toBe('1mm 2mm 3mm 4mm')
  })
})
