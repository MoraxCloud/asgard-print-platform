// 文本类元素自动宽度共用逻辑单测：§4.1/§4.2/§4.4/§4.5/§4.6、§12 第11步。
import { describe, it, expect } from 'vitest'
import {
  normalizeAutoWidthLabel,
  resolveTextAutoWidthFixedMm,
  resolveTextAutoWidthMm,
  resolveElementAutoWidthFixedMm,
  resolveElementAutoWidthMm,
} from './auto-width.js'
import { pointsToMm } from '../unit-system.js'

describe('normalizeAutoWidthLabel', () => {
  it('折叠空白并 trim；非字符串先 String；空值 → 空串', () => {
    expect(normalizeAutoWidthLabel(' 育  肥\n猪 ')).toBe('育 肥 猪')
    expect(normalizeAutoWidthLabel('   \n\t ')).toBe('')
    expect(normalizeAutoWidthLabel(undefined)).toBe('')
    expect(normalizeAutoWidthLabel(123)).toBe('123')
  })
})

describe('resolveTextAutoWidthFixedMm', () => {
  it('无边框/内边距 → 0', () => {
    expect(resolveTextAutoWidthFixedMm({})).toBe(0)
  })

  it('0.75pt 左右边框 → 2×0.2646；左右内边距计入', () => {
    expect(resolveTextAutoWidthFixedMm({ borderWidth: 0.75 })).toBeCloseTo(2 * pointsToMm(0.75), 10)
    expect(resolveTextAutoWidthFixedMm({ contentPaddingLeft: 1, contentPaddingRight: 2 })).toBeCloseTo(3, 10)
  })

  it('上下内边距不计入宽度', () => {
    expect(resolveTextAutoWidthFixedMm({ contentPaddingTop: 5, contentPaddingBottom: 5 })).toBe(0)
  })
})

describe('resolveTextAutoWidthMm', () => {
  const base = { fontSize: 10 }

  it('空文本返回 null', () => {
    expect(resolveTextAutoWidthMm(base, '')).toBeNull()
    expect(resolveTextAutoWidthMm(base, '  ')).toBeNull()
  })

  it('1/2/3 字宽 3.53 / 7.06 / 10.59mm（向上取整 0.01）', () => {
    expect(resolveTextAutoWidthMm(base, '种')).toBeCloseTo(3.53, 2)
    expect(resolveTextAutoWidthMm(base, '种猪')).toBeCloseTo(7.06, 2)
    expect(resolveTextAutoWidthMm(base, '育肥猪')).toBeCloseTo(10.59, 2)
  })

  it('左右内边距各 1mm → 3 字 12.59mm', () => {
    expect(resolveTextAutoWidthMm({ ...base, contentPaddingLeft: 1, contentPaddingRight: 1 }, '育肥猪'))
      .toBeCloseTo(12.59, 2)
  })

  it('maxWidth 封顶；maxWidth < fixed → fixed；12.001 不越界', () => {
    expect(resolveTextAutoWidthMm({ ...base, maxWidth: 5 }, '育肥猪')).toBe(5)
    expect(resolveTextAutoWidthMm({ ...base, contentPaddingLeft: 4, contentPaddingRight: 4, maxWidth: 2 }, '育肥猪'))
      .toBeCloseTo(8, 2)
    // 5 字宽 17.64mm > 12.001，封顶保留原值不取整
    expect(resolveTextAutoWidthMm({ ...base, maxWidth: 12.001 }, '育肥猪商品猪')).toBe(12.001)
  })

  it('bolder / 字符串 700 与 bold 同宽', () => {
    expect(resolveTextAutoWidthMm({ ...base, fontWeight: 'bolder' }, '播'))
      .toBe(resolveTextAutoWidthMm({ ...base, fontWeight: '700' }, '播'))
  })
})

describe('resolveElementAutoWidth 分派', () => {
  const el = (type: string) => ({
    id: 'x',
    type,
    options: { width: 30, height: 6, fontSize: 10, checkboxSizeMode: 'fontSize' as const, labelGap: 1.5 },
  })

  it('checkboxLabel 分派到复选框函数', () => {
    expect(resolveElementAutoWidthMm(el('checkboxLabel'), '种')).toBeCloseTo(8.56, 2)
    expect(resolveElementAutoWidthFixedMm(el('checkboxLabel'), '种')).toBeCloseTo(5.0278, 4)
    // 空标签仍按方框宽投影（只显示方框），不返回 null
    expect(resolveElementAutoWidthMm(el('checkboxLabel'), '')).toBeCloseTo(3.53, 2)
  })

  it('text 分派到文本函数', () => {
    expect(resolveElementAutoWidthMm(el('text'), '育肥猪')).toBeCloseTo(10.59, 2)
    expect(resolveElementAutoWidthFixedMm(el('text'), '种')).toBe(0)
  })

  it('嵌套 printElementType.type 同样分派；其他类型返回 null', () => {
    const nested = { id: 'x', printElementType: { type: 'text' }, options: { width: 30, fontSize: 10 } }
    expect(resolveElementAutoWidthMm(nested, '育肥猪')).toBeCloseTo(10.59, 2)
    expect(resolveElementAutoWidthMm(el('longText'), '育肥猪')).toBeNull()
    expect(resolveElementAutoWidthFixedMm(el('table'), '种')).toBe(0)
  })
})
