import { describe, expect, it } from 'vitest'
import { pointsToMm } from '../unit-system.js'
import { createDefaultOptions } from '../designer/utils/element-factory.js'
import {
  CHECKBOX_PATHS,
  isCheckedValue,
  isCheckboxSizeOverridden,
  migrateCheckboxLegacyOptions,
  resolveCheckboxBorder,
  resolveCheckboxBoxSize,
  resolveCheckboxBoxSizeFromOptions,
  resolveCheckboxGeometry,
  resolveCheckboxLabelLayout,
  resolveCheckboxSvgSpec,
  resolveLabelCheckboxEdgeMm,
} from './checkbox.js'

describe('复选框：出厂默认值快照', () => {
  it('checkboxLabel 默认值', () => {
    const defaults = createDefaultOptions('checkboxLabel')
    expect(defaults).toMatchObject({
      width: 20, height: 3.5, boxBorderWidth: 0.75, boxBorderColor: '#333',
      checkedStyle: 'check', checkedLineWidth: 0.6, checkedPadding: 0.6, checkboxRadius: 0,
      labelPosition: 'left', labelGap: 1.5, formatter: '',
      // 新建元素默认与标签字号等大（10pt ≈ 3.53mm，视觉等于旧口径的 3.5mm）
      fontSize: 10, checkboxSizeMode: 'fontSize',
      // 标签缺省垂直居中，保持存量外观；显式配置才覆盖
      verticalAlign: 'middle',
    })
    // 元素边框三键不再进出厂值（与文本一致：默认无边框）
    expect(defaults).not.toHaveProperty('borderWidth')
    expect(defaults).not.toHaveProperty('borderColor')
  })
})

describe('复选框：方框尺寸策略', () => {
  it('缺省（未写字段）沿用旧口径：label 取容器高度，box 取短边', () => {
    expect(resolveCheckboxBoxSize({ variant: 'label', width: 20, height: 8 }).edgeMm).toBe(8)
    expect(resolveCheckboxBoxSize({ variant: 'box', width: 6, height: 3.5 }).edgeMm).toBe(3.5)
  })

  it('fontSize 模式按 pt 换算 mm，与标签字号等大', () => {
    const edge = resolveCheckboxBoxSize({
      variant: 'label', width: 20, height: 8, checkboxSizeMode: 'fontSize', fontSizePt: 12,
    }).edgeMm
    expect(edge).toBeCloseTo(pointsToMm(12), 10)
  })

  it('fontSize 模式未写字号时按 12pt 缺省', () => {
    expect(resolveLabelCheckboxEdgeMm({ width: 20, height: 20, checkboxSizeMode: 'fontSize' }))
      .toBeCloseTo(pointsToMm(12), 10)
  })

  it('显式 mm 优先于模式，两者都再按容器高度夹取', () => {
    expect(resolveCheckboxBoxSize({
      variant: 'label', width: 20, height: 8, checkboxSizeMode: 'fontSize', fontSizePt: 12, checkboxSize: 5,
    }).edgeMm).toBe(5)
    expect(resolveCheckboxBoxSize({
      variant: 'label', width: 20, height: 8, checkboxSize: 30,
    }).edgeMm).toBe(8)
    expect(resolveCheckboxBoxSize({
      variant: 'label', width: 20, height: 8, checkboxSizeMode: 'fontSize', fontSizePt: 40,
    }).edgeMm).toBe(8)
  })

  it('容器高而窄时边长仍可到容器高度（不再被短边卡住）', () => {
    expect(resolveCheckboxBoxSize({ variant: 'label', width: 5, height: 20, checkboxSize: 12 }).edgeMm).toBe(12)
  })

  it('显式边长小于容器高度时原样生效', () => {
    expect(resolveCheckboxBoxSize({ variant: 'label', width: 20, height: 8, checkboxSize: 4 }).edgeMm).toBe(4)
  })

  it('非有限/非正的显式值视为未填，回落模式口径', () => {
    for (const bad of [0, -3, Number.NaN]) {
      expect(resolveCheckboxBoxSize({ variant: 'label', width: 20, height: 8, checkboxSize: bad }).edgeMm)
        .toBe(8)
    }
  })

  it('overridden 只在显式边长或跟随字号时为真', () => {
    expect(isCheckboxSizeOverridden({})).toBe(false)
    expect(isCheckboxSizeOverridden({ checkboxSizeMode: 'height' })).toBe(false)
    expect(isCheckboxSizeOverridden({ checkboxSizeMode: 'fontSize' })).toBe(true)
    expect(isCheckboxSizeOverridden({ checkboxSize: 4 })).toBe(true)
  })

  it('排版与几何共用同一边长，方框为正方形', () => {
    const edge = resolveLabelCheckboxEdgeMm({ width: 20, height: 8, checkboxSize: 4 })
    const layout = resolveCheckboxLabelLayout({ width: 20, height: 8, label: 'A', boxEdgeMm: edge })
    expect(layout.boxSize).toBe(4)
    expect(layout.labelWidth).toBeCloseTo(20 - 4 - 1.5, 10)
    const g = resolveCheckboxGeometry({
      variant: 'label', width: 20, height: 8, boxEdgeMm: edge, checkedPadding: 0.6, checkedLineWidth: 0.6,
    })
    expect(g.ok).toBe(true)
    if (!g.ok) return
    expect(g.boxWidthMm).toBe(4)
    expect(g.boxHeightMm).toBe(4)
    expect(g.sizeMm).toBeCloseTo(4 - 1.2, 10)
  })
})

describe('复选框：内边距夹取内容盒', () => {
  it('label 旧口径取内容盒高度（元素高扣上下内边距）', () => {
    expect(resolveCheckboxBoxSizeFromOptions('label', {
      width: 20, height: 3.5, contentPaddingTop: 1, contentPaddingBottom: 1,
    }).edgeMm).toBe(1.5)
  })

  it('fontSize 模式同样被内容盒高度夹取', () => {
    expect(resolveCheckboxBoxSizeFromOptions('label', {
      width: 20, height: 3.5, checkboxSizeMode: 'fontSize', fontSize: 10,
      contentPaddingTop: 1, contentPaddingBottom: 1,
    }).edgeMm).toBe(1.5)
  })

  it('显式 mm 也按内容盒高度夹取，不突破内容盒', () => {
    expect(resolveCheckboxBoxSizeFromOptions('label', {
      width: 20, height: 3.5, checkboxSize: 5, contentPaddingTop: 1, contentPaddingBottom: 1,
    }).edgeMm).toBe(1.5)
  })

  it('纯方框旧口径取内容盒短边（宽 2、高 2.5 → 2）', () => {
    expect(resolveCheckboxBoxSizeFromOptions('box', {
      width: 6, height: 3.5, contentPaddingLeft: 2, contentPaddingRight: 2,
      contentPaddingTop: 0.5, contentPaddingBottom: 0.5,
    }).edgeMm).toBe(2)
  })

  it('无内边距时与元素盒口径逐字一致（存量零变化）', () => {
    expect(resolveCheckboxBoxSizeFromOptions('label', { width: 20, height: 8 }).edgeMm).toBe(8)
    expect(resolveCheckboxBoxSizeFromOptions('box', { width: 6, height: 3.5 }).edgeMm).toBe(3.5)
  })
})

describe('复选框：checked 真值判定', () => {
  it.each([true, 'true', 1, '1', 'Y', '是'])('真值 %j 判真', value => {
    expect(isCheckedValue(value)).toBe(true)
  })

  it.each([false, 'false', 0, '0', 'N', '否', '', undefined, null, {}, [], '{isVaccinated}', 2])(
    '非真值 %j 判假',
    value => {
      expect(isCheckedValue(value)).toBe(false)
    },
  )
})

describe('复选框：几何与线宽', () => {
  it('方框取元素盒，勾选区为短边扣两倍内边距', () => {
    const g = resolveCheckboxGeometry({
      width: 3.5, height: 3.5, checkedPadding: 0.6, checkedLineWidth: 0.6,
    })
    expect(g.ok).toBe(true)
    if (!g.ok) return
    expect(g.boxWidthMm).toBe(3.5)
    expect(g.boxHeightMm).toBe(3.5)
    expect(g.sizeMm).toBeCloseTo(2.3, 10)
    // viewBox 100 口径：线宽(mm) / S(mm) × 100
    expect(g.strokeWidth).toBeCloseTo((pointsToMm(0.6) / 2.3) * 100, 10)
  })

  it('checkboxLabel 的方框恒为 height×height', () => {
    const g = resolveCheckboxGeometry({
      variant: 'label', width: 20, height: 3.5, checkedPadding: 0.6, checkedLineWidth: 0.6,
    })
    expect(g.ok).toBe(true)
    if (!g.ok) return
    expect(g.boxWidthMm).toBe(3.5)
    expect(g.boxHeightMm).toBe(3.5)
    expect(g.sizeMm).toBeCloseTo(3.5 - 1.2, 10)
  })

  it('内边距吃掉整格时判退化，不再画勾', () => {
    const g = resolveCheckboxGeometry({
      width: 1, height: 1, checkedPadding: 0.6, checkedLineWidth: 0.6,
    })
    expect(g.ok).toBe(false)
    if (g.ok) return
    expect(g.code).toBe('checkbox.degenerate-box')
    expect(g.message).toContain('内边距')
  })
})

describe('复选框：OFD 安全 SVG 规格', () => {
  it('check 只产出 path，坐标来自同一常量且描边是标签属性', () => {
    const spec = resolveCheckboxSvgSpec({ checkedStyle: 'check', strokeWidth: 12 })
    expect(spec).toEqual({
      kind: 'path', d: CHECKBOX_PATHS.check, fill: 'none',
      stroke: '#333333', strokeWidth: 12, strokeLinecap: 'round',
    })
  })

  it('cross 复用 cross 点集', () => {
    const spec = resolveCheckboxSvgSpec({ checkedStyle: 'cross', strokeWidth: 8 })
    expect(spec.kind).toBe('path')
    if (spec.kind !== 'path') return
    expect(spec.d).toBe(CHECKBOX_PATHS.cross)
  })

  it('fill 只产出 rect，颜色进 fill 属性', () => {
    const spec = resolveCheckboxSvgSpec({ checkedStyle: 'fill', checkedColor: '#ff0000' })
    expect(spec).toEqual({ kind: 'rect', x: 0, y: 0, width: 100, height: 100, fill: '#ff0000' })
  })

  it('缺省样式为 check、缺省颜色为 #333333', () => {
    const spec = resolveCheckboxSvgSpec({ strokeWidth: 5 })
    expect(spec.kind).toBe('path')
    if (spec.kind !== 'path') return
    expect(spec.d).toBe(CHECKBOX_PATHS.check)
    expect(spec.stroke).toBe('#333333')
  })
})

describe('复选框：方框边框判据与 parseBorder 同语义', () => {
  it('有效宽度与线型输出 pt 边框', () => {
    expect(resolveCheckboxBorder({ boxBorderWidth: 0.75, boxBorderStyle: 'solid', boxBorderColor: '#333' }))
      .toBe('0.75pt solid #333')
  })

  it('线型 none 或宽度不大于 0 时不输出边框', () => {
    expect(resolveCheckboxBorder({ boxBorderWidth: 0.75, boxBorderStyle: 'none' })).toBeUndefined()
    expect(resolveCheckboxBorder({ boxBorderWidth: 0, boxBorderStyle: 'solid' })).toBeUndefined()
  })

  it('未写宽度时缺省 0.75pt（存量方框默认外观）', () => {
    expect(resolveCheckboxBorder({})).toBe('0.75pt solid #333')
  })

  it('非法线型回落实线，颜色缺省 #333', () => {
    expect(resolveCheckboxBorder({ boxBorderWidth: 1, boxBorderStyle: 'wavy' })).toBe('1pt solid #333')
  })
})

describe('复选框：存量边框语义一次性迁移', () => {
  it('旧 borderWidth/borderStyle/borderColor 搬到 boxBorder* 并清空元素边框', () => {
    const migrated = migrateCheckboxLegacyOptions({
      left: 0, top: 0, width: 20, height: 3.5,
      borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#ff0000',
    })
    expect(migrated).toMatchObject({ boxBorderWidth: 1.5, boxBorderStyle: 'dashed', boxBorderColor: '#ff0000' })
    expect(migrated).not.toHaveProperty('borderWidth')
    expect(migrated).not.toHaveProperty('borderStyle')
    expect(migrated).not.toHaveProperty('borderColor')
  })

  it('只写了 borderWidth:0 的旧模板迁为 boxBorderWidth:0，保持无边框', () => {
    const migrated = migrateCheckboxLegacyOptions({ borderWidth: 0 })
    expect(migrated.boxBorderWidth).toBe(0)
    expect(migrated).not.toHaveProperty('borderWidth')
  })

  it('只写线型或颜色时宽度补 0.75 缺省', () => {
    const migrated = migrateCheckboxLegacyOptions({ borderColor: '#123456' })
    expect(migrated).toMatchObject({ boxBorderWidth: 0.75, boxBorderColor: '#123456' })
  })

  it('已写 boxBorderWidth 的新模板原样返回（幂等），元素边框字段保留', () => {
    const fresh = { boxBorderWidth: 0.5, borderWidth: 2, borderColor: '#0000ff' }
    expect(migrateCheckboxLegacyOptions(fresh)).toBe(fresh)
  })

  it('无任何边框字段的模板原样返回', () => {
    const plain = { left: 0, top: 0, width: 20, height: 3.5 }
    expect(migrateCheckboxLegacyOptions(plain)).toBe(plain)
  })

  it('二次迁移不重复搬运', () => {
    const once = migrateCheckboxLegacyOptions({ borderWidth: 1, borderStyle: 'dotted' })
    expect(migrateCheckboxLegacyOptions(once)).toBe(once)
  })
})

describe('复选框：checkboxLabel 排版', () => {
  it('标签为空（含纯空白）时间距归零', () => {
    for (const label of ['', '   ']) {
      const layout = resolveCheckboxLabelLayout({ width: 20, height: 3.5, label, labelGap: 1.5 })
      expect(layout.gap).toBe(0)
      expect(layout.labelWidth).toBeCloseTo(20 - 3.5, 10)
    }
  })

  it('标签非空时用 labelGap，宽度扣掉方框与间距', () => {
    const layout = resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'A', labelGap: 1.5 })
    expect(layout.gap).toBe(1.5)
    expect(layout.labelWidth).toBeCloseTo(20 - 3.5 - 1.5, 10)
  })

  it('labelPosition 决定框与标签顺序，缺省 left 即框在前', () => {
    expect(resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'A', labelGap: 1.5 }).order)
      .toEqual(['box', 'label'])
    expect(resolveCheckboxLabelLayout({ width: 20, height: 3.5, label: 'A', labelGap: 1.5, labelPosition: 'right' }).order)
      .toEqual(['label', 'box'])
  })
})
