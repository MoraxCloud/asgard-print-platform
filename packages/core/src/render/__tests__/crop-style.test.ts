// print-core/src/render/__tests__/crop-style.test.ts
// 剪裁取位与放大的声明单点：画布、预览、出纸三端都从这里取，谁都不再自己拼 CSS。
// 判据要点：只有「剪裁」（cover）消费放大比例；放大用 transform:scale，且 transform-origin
// 必须与 object-position 同一个值——锚点是画面的钉住点，也是放大的不动点，两者错位就会跑偏。
import { describe, it, expect } from 'vitest'
import {
  sanitizeObjectPosition,
  cropScalePct,
  cropStyleDeclarations,
  parseObjectPosition,
  parseTransformScale,
  fitImageRect,
  unscaleTransformedRect,
  CROP_SCALE_MAX,
} from '../crop-style.js'


describe('sanitizeObjectPosition 锚点值净化', () => {
  it('合法两值/关键字原样给出，首尾空白去掉', () => {
    expect(sanitizeObjectPosition('50% 0%')).toBe('50% 0%')
    expect(sanitizeObjectPosition('  top left ')).toBe('top left')
  })
  it('非法字符与超长整条丢弃，缺省给空串', () => {
    expect(sanitizeObjectPosition('50%;color:red')).toBe('')
    expect(sanitizeObjectPosition('url(a.png)')).toBe('')
    expect(sanitizeObjectPosition('x'.repeat(65))).toBe('')
    expect(sanitizeObjectPosition(undefined)).toBe('')
  })
})

describe('cropScalePct 放大比例归一', () => {
  it('只有剪裁档消费，其余档一律不放大', () => {
    expect(cropScalePct('cover', 135)).toBe(135)
    for (const fit of [undefined, 'contain', 'fill', 'none', 'scale-down']) {
      expect(cropScalePct(fit, 135)).toBeUndefined()
    }
  })
  it('100 即现状，不给声明；非法值同样按不放大处理', () => {
    for (const scale of [undefined, 100, 99, 0, -50, NaN, Infinity]) {
      expect(cropScalePct('cover', scale)).toBeUndefined()
    }
  })
  it('超出上限收到上限，小数取整', () => {
    expect(cropScalePct('cover', CROP_SCALE_MAX + 100)).toBe(CROP_SCALE_MAX)
    expect(cropScalePct('cover', 137.4)).toBe(137)
  })
})

describe('cropStyleDeclarations 三端共用声明', () => {
  it('剪裁 + 放大：transform 与 object-position 共用同一个锚点值', () => {
    expect(cropStyleDeclarations('cover', 135, '50% 0%')).toEqual({
      objectPosition: '50% 0%',
      transform: 'scale(1.35)',
      transformOrigin: '50% 0%',
    })
  })
  it('放大但没写锚点：钉住点按缺省居中，两边口径一致', () => {
    expect(cropStyleDeclarations('cover', 400, undefined)).toEqual({
      transform: 'scale(4)',
      transformOrigin: '50% 50%',
    })
  })
  it('锚点非法：整条取位丢弃，放大仍按缺省居中放大（与净化前的存量模板同形）', () => {
    expect(cropStyleDeclarations('cover', 135, '50%;color:red')).toEqual({
      transform: 'scale(1.35)',
      transformOrigin: '50% 50%',
    })
  })
  it('非剪裁档或 100：只保留取位，不出 transform', () => {
    expect(cropStyleDeclarations('contain', 135, '50% 0%')).toEqual({ objectPosition: '50% 0%' })
    expect(cropStyleDeclarations('cover', 100, '50% 0%')).toEqual({ objectPosition: '50% 0%' })
    expect(cropStyleDeclarations('contain', undefined, undefined)).toEqual({})
  })
})

describe('parseObjectPosition 锚点解析', () => {
  it('百分比与关键字，缺省居中', () => {
    expect(parseObjectPosition('50% 0%')).toEqual({ x: 0.5, y: 0 })
    expect(parseObjectPosition('left top')).toEqual({ x: 0, y: 0 })
    expect(parseObjectPosition('right bottom')).toEqual({ x: 1, y: 1 })
    expect(parseObjectPosition(undefined)).toEqual({ x: 0.5, y: 0.5 })
  })
  it('单值：top/bottom 作用于 y 轴，其余作用于 x 轴', () => {
    expect(parseObjectPosition('top')).toEqual({ x: 0.5, y: 0 })
    expect(parseObjectPosition('25%')).toEqual({ x: 0.25, y: 0.5 })
  })
})

describe('parseTransformScale 读取等比缩放', () => {
  it('matrix 取模长，非 matrix 或非法值按 1', () => {
    expect(parseTransformScale('matrix(1.35, 0, 0, 1.35, 0, 0)')).toBeCloseTo(1.35)
    expect(parseTransformScale('none')).toBe(1)
    expect(parseTransformScale(undefined)).toBe(1)
    expect(parseTransformScale('matrix(0, 0, 0, 0, 0, 0)')).toBe(1)
  })
})

describe('fitImageRect object-fit 几何', () => {
  const box = { boxWidth: 22, boxHeight: 10 }
  it('contain：等比缩放居中留白', () => {
    expect(fitImageRect({ ...box, imageWidth: 400, imageHeight: 400, fit: 'contain' })).toEqual({
      x: 6, y: 0, width: 10, height: 10, clip: false,
    })
  })
  it('fill/缺省：铺满盒子', () => {
    expect(fitImageRect({ ...box, imageWidth: 400, imageHeight: 400 })).toEqual({
      x: 0, y: 0, width: 22, height: 10, clip: false,
    })
  })
  it('cover：等比铺满并标记需要裁剪', () => {
    const r = fitImageRect({ ...box, imageWidth: 400, imageHeight: 400, fit: 'cover' })
    expect(r.width).toBe(22)
    expect(r.height).toBe(22)
    expect(r.x).toBe(0)
    expect(r.y).toBe(-6)
    expect(r.clip).toBe(true)
  })
  it('cover + 锚点：按 object-position 取位', () => {
    const r = fitImageRect({ ...box, imageWidth: 400, imageHeight: 400, fit: 'cover', objectPosition: '50% 0%' })
    expect(r.y).toBeCloseTo(0)
  })
  it('none：按内在尺寸居中', () => {
    const r = fitImageRect({ ...box, imageWidth: 10, imageHeight: 10, fit: 'none' })
    expect(r).toEqual({ x: 6, y: 0, width: 10, height: 10, clip: false })
  })
  it('scale-down：小于盒子时保持原尺寸，大于时等同 contain', () => {
    expect(fitImageRect({ ...box, imageWidth: 10, imageHeight: 10, fit: 'scale-down' })).toEqual({
      x: 6, y: 0, width: 10, height: 10, clip: false,
    })
    expect(fitImageRect({ ...box, imageWidth: 400, imageHeight: 200, fit: 'scale-down' })).toEqual({
      x: 1, y: 0, width: 20, height: 10, clip: false,
    })
  })
  it('剪裁放大：以锚点为不动点放大并标记裁剪', () => {
    const r = fitImageRect({
      ...box, imageWidth: 400, imageHeight: 400, fit: 'cover', objectPosition: '50% 0%', scale: 2,
    })
    expect(r.width).toBe(44)
    expect(r.height).toBe(44)
    expect(r.y).toBe(0)
    expect(r.clip).toBe(true)
  })
  it('内在尺寸未知时退化为铺满', () => {
    expect(fitImageRect({ ...box, imageWidth: 0, imageHeight: 0, fit: 'contain' })).toEqual({
      x: 0, y: 0, width: 22, height: 10, clip: false,
    })
  })
})

describe('unscaleTransformedRect 反推布局盒', () => {
  it('scale=1 原样返回', () => {
    const rect = { x: 1, y: 2, width: 3, height: 4 }
    expect(unscaleTransformedRect(rect, 1)).toEqual(rect)
  })
  it('以锚点为中心放大后可反推回原盒', () => {
    // 布局盒 20×10 位于 (5,5)，锚点居中，scale=2 → 变换后包围盒 40×20 位于 (-5,0)
    const transformed = { x: -5, y: 0, width: 40, height: 20 }
    expect(unscaleTransformedRect(transformed, 2, '50% 50%')).toEqual({ x: 5, y: 5, width: 20, height: 10 })
  })
})
