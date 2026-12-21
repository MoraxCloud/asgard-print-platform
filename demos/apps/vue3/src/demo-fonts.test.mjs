import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEMO_FONT_FAMILY,
  buildHostFontMap,
  collectReferencedFamilies,
  hasTemplateFonts,
  isTrueTypeFont,
} from './demo-fonts.js'

const BYTES = new ArrayBuffer(8)

test('未声明字体的模板只映射默认族', () => {
  const template = { elements: [{ id: 'a', options: { formatter: 'hello' } }] }
  assert.deepEqual(Object.keys(buildHostFontMap(template, BYTES)), [DEMO_FONT_FAMILY])
  assert.equal(hasTemplateFonts(template), false)
})

test('字体栈按逗号拆分、去引号后逐段收集', () => {
  const template = {
    elements: [{ options: { fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif" } }],
  }
  assert.deepEqual(
    [...collectReferencedFamilies(template)].sort(),
    ['Microsoft YaHei', 'PingFang SC', 'sans-serif'],
  )
  const host = buildHostFontMap(template, BYTES)
  assert.deepEqual(Object.keys(host).sort(), ['Microsoft YaHei', 'Noto Sans SC', 'PingFang SC'])
})

test('只映射模板引用到的演示族名，未引用不注入', () => {
  const template = { elements: [{ options: { fontFamily: 'SimSun' } }] }
  const host = buildHostFontMap(template, BYTES)
  assert.deepEqual(Object.keys(host).sort(), ['Noto Sans SC', 'SimSun'])
  assert.equal(host.KaiTi, undefined)
})

test('模板自带 fonts 声明时不强制默认字体', () => {
  assert.equal(hasTemplateFonts({ fonts: [{ family: 'X' }], elements: [] }), true)
  assert.equal(hasTemplateFonts({ pages: [{ fonts: [], elements: [] }, { fonts: [{ family: 'X' }] }] }), true)
  assert.equal(hasTemplateFonts({ pages: [{ elements: [] }] }), false)
})

test('TrueType 字体校验会拒绝 SPA HTML 回退页', () => {
  assert.equal(isTrueTypeFont(new TextEncoder().encode('<!doctype html>')), false)
  assert.equal(isTrueTypeFont(Uint8Array.of(0x00, 0x01, 0x00, 0x00)), true)
})
