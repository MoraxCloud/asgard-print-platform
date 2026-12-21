// @vitest-environment happy-dom
// 水印「自定义密度」瓦片宽高输入验收（用户反馈：自定义瓦片设置存在异常）。
// 覆盖三条已复现的缺陷：
// 1) 清空输入框 → Number('') === 0 被落盘，面板回显 0（渲染侧却兜到下限），看起来像设置没生效；
// 2) 负数 / 非有限数被原样落盘，模板里出现负数与 NaN（JSON 化后变 null）脏值；
// 3) 历史模板瓦片值非法（NaN）时求解落到缺省值，不随用户输入变化。
import { describe, it, expect } from 'vitest'
import { WATERMARK_DEFAULTS, resolveWatermarkLayout } from '@worm-print-platform/core'
import { DesignerStore } from '../../core/store'
import { FormatToolbar } from '../../core/format'
import { render } from '../../core/h'
import type { ShellCtx, ShellState } from '../controls'
import { watermarkSection } from '../watermark'

function paint(watermark?: Record<string, unknown>) {
  const store = new DesignerStore()
  if (watermark) store.updateTemplateData({ watermark } as never)
  const state: ShellState = {
    leftTab: 'elements', leftCollapsed: false, propTab: 'page', propCollapsed: false,
    openDd: null, collapsedGroups: new Set(), renamingPage: null,
  }
  const ctx: ShellCtx = {
    store, format: new FormatToolbar(store), state,
    repaint: () => {}, fire: () => {}, showHelp: true, isEdit: false, host: {},
  }
  const host = document.createElement('div')
  render(watermarkSection(ctx), host)
  return { store, host }
}

const wmOf = (store: DesignerStore) => (store.templateData as never as { watermark: Record<string, number> }).watermark

function tileInput(host: HTMLElement, label: string) {
  const row = [...host.querySelectorAll<HTMLElement>('.pd-field')]
    .find(f => (f.querySelector('.pd-label')?.textContent ?? '').includes(label))
  if (!row) throw new Error(`未找到属性行：${label}`)
  return row.querySelector<HTMLInputElement>('input')!
}

/** 渲染侧实际采用的瓦片宽（mm），与画布 watermarkLayer 同一入口 */
const renderedTileWidth = (store: DesignerStore) =>
  resolveWatermarkLayout((store.templateData as never as { watermark: never }).watermark, [], { width: 210, height: 297 })!.tileWidthMm

/** 自定义密度基线：宽高都远离预设，保证渲染出瓦片宽/高两行 */
const CUSTOM = { tileWidth: 80, tileHeight: 60, tileUnit: 'mm', content: '内部资料' }

describe('本包 水印自定义密度：瓦片输入校验', () => {
  it('清空瓦片宽输入框不落盘——保留原值，面板仍显示原值', () => {
    const { store, host } = paint({ ...CUSTOM })
    const input = tileInput(host, '瓦片宽')
    input.value = ''
    input.dispatchEvent(new Event('change'))
    expect(wmOf(store).tileWidth).toBe(80)
  })

  it('低于下限的输入夹到 core 同一下限，面板与渲染不再打架', () => {
    const { store, host } = paint({ ...CUSTOM })
    const input = tileInput(host, '瓦片宽')
    input.value = '-5'
    input.dispatchEvent(new Event('change'))
    expect(wmOf(store).tileWidth).toBe(WATERMARK_DEFAULTS.minTileWidth)
    expect(renderedTileWidth(store)).toBe(WATERMARK_DEFAULTS.minTileWidth)
  })

  it('非有限数不落盘：模板里不会出现 0 / NaN 脏值', () => {
    const { store, host } = paint({ ...CUSTOM })
    const input = tileInput(host, '瓦片高')
    input.value = 'abc'
    input.dispatchEvent(new Event('change'))
    expect(wmOf(store).tileHeight).toBe(60)
    expect(JSON.stringify(wmOf(store))).not.toContain('null')
  })

  it('自定义值落盘后仍判为「自定义」，不被预设吸附', () => {
    const { store, host } = paint({ ...CUSTOM })
    const input = tileInput(host, '瓦片高')
    input.value = '55.5'
    input.dispatchEvent(new Event('change'))
    expect(wmOf(store).tileHeight).toBe(55.5)
    expect(wmOf(store).tileWidth).toBe(80)
  })

  it('历史模板瓦片值为非法数时，自定义输入仍能写入并生效', () => {
    const { store, host } = paint({ ...CUSTOM, tileWidth: Number.NaN })
    const input = tileInput(host, '瓦片宽')
    input.value = '90'
    input.dispatchEvent(new Event('change'))
    expect(wmOf(store).tileWidth).toBe(90)
    expect(renderedTileWidth(store)).toBe(90)
  })
})
