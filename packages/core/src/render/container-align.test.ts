// 容器内容整体对齐偏移纯函数：出纸与画布设计态共用同一份 mm 口径。
import { describe, it, expect } from 'vitest'
import { resolveContainerAlignOffset } from './container-align.js'

const base = {
  contentBoxWidth: 100,
  contentBoxHeight: 40,
  contentWidth: 60,
  contentHeight: 10,
}

describe('resolveContainerAlignOffset', () => {
  it('居中：水平与垂直各取剩余空间的一半', () => {
    expect(resolveContainerAlignOffset({ ...base, alignX: 'center', alignY: 'middle' }))
      .toEqual({ x: 20, y: 15 })
  })

  it('右对齐 / 底部对齐：取全部剩余空间', () => {
    expect(resolveContainerAlignOffset({ ...base, alignX: 'right', alignY: 'bottom' }))
      .toEqual({ x: 40, y: 30 })
  })

  it('缺省、justify、非法值与 undefined 一律回落 left / top', () => {
    expect(resolveContainerAlignOffset(base)).toEqual({ x: 0, y: 0 })
    expect(resolveContainerAlignOffset({ ...base, alignX: 'justify', alignY: 'bogus' })).toEqual({ x: 0, y: 0 })
    expect(resolveContainerAlignOffset({ ...base, alignX: undefined, alignY: undefined })).toEqual({ x: 0, y: 0 })
    expect(resolveContainerAlignOffset({ ...base, alignX: 'center', alignY: null })).toEqual({ x: 20, y: 0 })
  })

  it('内容超出内容盒时不产生负偏移', () => {
    expect(resolveContainerAlignOffset({
      contentBoxWidth: 100, contentBoxHeight: 40, contentWidth: 120, contentHeight: 50,
      alignX: 'center', alignY: 'middle',
    })).toEqual({ x: 0, y: 0 })
  })

  it('内容盒高为 0（无确定高度）时垂直偏移恒为 0', () => {
    expect(resolveContainerAlignOffset({
      contentBoxWidth: 100, contentBoxHeight: 0, contentWidth: 60, contentHeight: 10,
      alignX: 'center', alignY: 'bottom',
    })).toEqual({ x: 20, y: 0 })
  })

  it('NaN 与负尺寸按 0 处理', () => {
    expect(resolveContainerAlignOffset({
      contentBoxWidth: Number.NaN, contentBoxHeight: -5, contentWidth: -1, contentHeight: Number.NaN,
      alignX: 'center', alignY: 'middle',
    })).toEqual({ x: 0, y: 0 })
  })

  it('结果保留 3 位小数且不输出负 0', () => {
    expect(resolveContainerAlignOffset({
      contentBoxWidth: 10, contentBoxHeight: 10, contentWidth: 1, contentHeight: 10,
      alignX: 'center', alignY: 'middle',
    })).toEqual({ x: 4.5, y: 0 })
    expect(resolveContainerAlignOffset({
      contentBoxWidth: 10, contentBoxHeight: 10, contentWidth: 0.01, contentHeight: 0.01,
      alignX: 'center', alignY: 'middle',
    })).toEqual({ x: 4.995, y: 4.995 })
    expect(Object.is(resolveContainerAlignOffset({
      contentBoxWidth: 10, contentBoxHeight: 10, contentWidth: 10, contentHeight: 10,
      alignX: 'center', alignY: 'middle',
    }).x, 0)).toBe(true)
  })
})
