// 水印配置区段：移植 print-canvas/src/components/WatermarkConfig.vue（无框架版）。
// 类名与 Vue 3 轨 逐字一致（样式由 scripts/gen-styles.mjs 派生，只认类名）。
//
// 落盘口径照抄 Vue 3 轨的 onChange：表达式写 binding、静态文本写 content，两种模式 core 都支持；
// 文本输入用 change（失焦/回车提交）而非 input —— 无框架版每次 store 变更都会整体重绘属性台，
// 边打边提交会把光标顶回输入框开头。
import { tr } from './controls.js'
import { WATERMARK_DEFAULTS, WATERMARK_DENSITY_PRESETS, pixelsToMm } from '@worm-print-platform/core'
import type { WatermarkOptions } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import type { El } from '../core/h'
import { colorTrigger, divider, field, resetButton, stepper } from './controls'
import type { ShellCtx } from './controls'

const PRESETS = WATERMARK_DENSITY_PRESETS

/** 与 Vue 3 轨的 isExpressionText 同判定：花括号 / 函数调用 / 字段路径视为表达式 */
export function isExpressionText(text: string): boolean {
  const t = text.trim()
  if (!t) return false
  if (/[{}]/.test(t)) return true
  if (/^[A-Za-z_$][\w$]*\s*\(/.test(t)) return true
  return /^[A-Za-z_$][\w$]*(\.[\w$]+)+$/.test(t)
}

/** 取模板里的水印文本：binding 模式取 binding，其余取 content */
function readText(wm?: WatermarkOptions): string {
  if (!wm) return ''
  return wm.mode === 'binding' ? (wm.binding ?? '') : (wm.content ?? '')
}

export function watermarkSection(ctx: ShellCtx) {
  const wm = ctx.store.templateData.watermark
  const text = readText(wm)
  const isExpression = wm?.mode === 'binding' || (text !== '' && isExpressionText(text))
  /** 历史模板（tileUnit 缺省）的瓦片仍是 px 语义，面板按 mm 显示时须先换算；
   *  非有限数按缺省处理——NaN 会被 JSON 落成 null，后续读到就是「未配置」。 */
  const tileMm = (v: number | undefined, fallback: number): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
    return wm?.tileUnit === 'mm' ? v : Number(pixelsToMm(v).toFixed(4))
  }
  /** 瓦片输入框落盘：空串 / 非有限数视为「没填」，保留原值不落盘；
   *  有值时按 core 同一下限夹取并保留 4 位小数，避免面板显示合法而渲染偷改。 */
  const commitTile = (key: 'tileWidth' | 'tileHeight', raw: string) => {
    const text = raw.trim()
    if (text === '') return
    const n = Number(text)
    if (!Number.isFinite(n)) return
    const min = key === 'tileWidth' ? WATERMARK_DEFAULTS.minTileWidth : WATERMARK_DEFAULTS.minTileHeight
    const next = Number(Math.max(min, n).toFixed(4))
    if (next === tileMm(wm?.[key], WATERMARK_DEFAULTS[key])) return
    commit({ [key]: next } as Partial<WatermarkOptions>)
  }
  const density = (() => {
    const w = tileMm(wm?.tileWidth, WATERMARK_DEFAULTS.tileWidth)
    const hgt = tileMm(wm?.tileHeight, WATERMARK_DEFAULTS.tileHeight)
    for (const [key, preset] of Object.entries(PRESETS)) {
      if (Math.abs(preset.width - w) < 0.01 && Math.abs(preset.height - hgt) < 0.01) return key
    }
    return 'custom'
  })()

  /** 统一落盘：以内置缺省补齐数值键后整体写回。
   *  注意必须带上当前 wm 的其余键（mode/content/binding/timestamp/format）：
   *  updateTemplateData 是浅合并，watermark 整体被替换，漏掉这些键就会把已配好的表达式清空。 */
  const commit = (patch: Partial<WatermarkOptions>) => {
    const base: WatermarkOptions = {
      ...wm,
      testData: wm?.testData ?? '',
      rotate: wm?.rotate ?? WATERMARK_DEFAULTS.rotate,
      color: wm?.color || WATERMARK_DEFAULTS.color,
      opacity: wm?.opacity ?? WATERMARK_DEFAULTS.opacity,
      fontSize: wm?.fontSize ?? WATERMARK_DEFAULTS.fontSize,
      tileWidth: tileMm(wm?.tileWidth, WATERMARK_DEFAULTS.tileWidth),
      tileHeight: tileMm(wm?.tileHeight, WATERMARK_DEFAULTS.tileHeight),
      tileUnit: 'mm',
    }
    ctx.store.updateTemplateData({ watermark: { ...base, ...patch } })
  }

  const openEditor = () => ctx.fire('open-expression', {
    elementId: '',
    targetPath: 'watermark.content',
    value: text,
  })

  /** 判定基准必须是「已落值视图」而非原始 wm：commit() 会把五个键全部落值，且控件在 wm 缺省时
   *  显示的就是 WATERMARK_DEFAULTS 的值。若拿 wm 当 target，未配置的水印会显示 -30 却判为已偏离——
   *  与 Vue 3 轨的 localConfig 同口径才不会两端不一致。 */
  const view: Record<string, any> = {
    rotate: wm?.rotate ?? WATERMARK_DEFAULTS.rotate,
    color: wm?.color || WATERMARK_DEFAULTS.color,
    opacity: wm?.opacity ?? WATERMARK_DEFAULTS.opacity,
    fontSize: wm?.fontSize ?? WATERMARK_DEFAULTS.fontSize,
    tileWidth: tileMm(wm?.tileWidth, WATERMARK_DEFAULTS.tileWidth),
    tileHeight: tileMm(wm?.tileHeight, WATERMARK_DEFAULTS.tileHeight),
  }
  const wmReset = (key: string): El => resetButton({
    target: view, base: WATERMARK_DEFAULTS as Record<string, any>, propKey: key,
    write: () => commit({ [key]: (WATERMARK_DEFAULTS as Record<string, any>)[key] } as Partial<WatermarkOptions>),
  })

  return h('div', { class: 'watermark-config' }, [
    divider(tr(ctx, 'watermark.k538')),
    h('form', { class: 'pd-form', onSubmit: (ev: Event) => ev.preventDefault() }, [
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'watermark.k539') }),
        h('input', {
          class: 'pd-input', type: 'text', value: text,
          placeholder: tr(ctx, 'watermark.k540'),
          title: tr(ctx, 'watermark.k541'),
          onChange: (ev: Event) => {
            const v = (ev.target as HTMLInputElement).value
            commit(isExpressionText(v)
              ? { mode: 'binding', binding: v, content: '' }
              : { mode: 'fixed', content: v, binding: '' })
          },
          onDblclick: openEditor,
        }),
        h('button', {
          type: 'button', class: 'pd-button small', text: tr(ctx, 'watermark.k542'), onClick: openEditor,
        }),
      ]),
      isExpression ? field(tr(ctx, 'watermark.k543'), h('input', {
        class: 'pd-input', type: 'text', value: wm?.testData ?? '',
        placeholder: tr(ctx, 'watermark.k544'),
        onChange: (ev: Event) => commit({ testData: (ev.target as HTMLInputElement).value }),
      })) : '',
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'watermark.k545') }), wmReset('rotate')]),
        h('input', {
          type: 'range', class: 'pd-range',
          min: -90, max: 90, step: 5, value: String(wm?.rotate ?? WATERMARK_DEFAULTS.rotate),
          onChange: (ev: Event) => commit({ rotate: Number((ev.target as HTMLInputElement).value) }),
        }),
        h('span', { class: 'pd-hint', text: `${wm?.rotate ?? WATERMARK_DEFAULTS.rotate}°` }),
      ]),
      field(tr(ctx, 'watermark.k546'), colorTrigger(wm?.color || WATERMARK_DEFAULTS.color, v => commit({ color: v }), tr(ctx, 'watermark.k547')), undefined, wmReset('color')),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'watermark.k548') }), wmReset('opacity')]),
        h('input', {
          type: 'range', class: 'pd-range',
          min: 0.05, max: 0.5, step: 0.05, value: String(wm?.opacity ?? WATERMARK_DEFAULTS.opacity),
          onChange: (ev: Event) => commit({ opacity: Number((ev.target as HTMLInputElement).value) }),
        }),
        h('span', {
          class: 'pd-hint',
          text: (wm?.opacity ?? WATERMARK_DEFAULTS.opacity).toFixed(2),
        }),
      ]),
      field(tr(ctx, 'watermark.k553'), stepper({
        value: wm?.fontSize ?? WATERMARK_DEFAULTS.fontSize,
        min: WATERMARK_DEFAULTS.minFontSize,
        max: WATERMARK_DEFAULTS.maxFontSize,
        step: 1,
        onCommit: v => commit({ fontSize: v }),
      }), undefined, wmReset('fontSize')),
      h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label', text: tr(ctx, 'watermark.k549') }),
        h('select', {
          class: 'pd-select', style: { width: '100%' },
          onChange: (ev: Event) => {
            const key = (ev.target as HTMLSelectElement).value
            const preset = PRESETS[key]
            if (preset) commit({ tileWidth: preset.width, tileHeight: preset.height })
          },
        }, [
          ...Object.entries(PRESETS).map(([key, p]) => h('option', {
            value: key, text: `${tr(ctx, p.labelKey)}${tr(ctx, 'constants.watermark.density.size', { w: p.width, h: p.height })}`, selected: density === key,
          })),
          h('option', { value: 'custom', text: tr(ctx, 'watermark.k550'), selected: density === 'custom' }),
        ]),
      ]),
      density === 'custom' ? h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'watermark.k551') }), wmReset('tileWidth')]),
        h('input', {
          type: 'number', class: 'pd-input', min: WATERMARK_DEFAULTS.minTileWidth, max: 1000, step: 0.1,
          value: String(tileMm(wm?.tileWidth, WATERMARK_DEFAULTS.tileWidth)),
          onChange: (ev: Event) => commitTile('tileWidth', (ev.target as HTMLInputElement).value),
        }),
      ]) : '',
      density === 'custom' ? h('div', { class: 'pd-field' }, [
        h('span', { class: 'pd-label' }, [h('span', { class: 'pd-label-t', text: tr(ctx, 'watermark.k552') }), wmReset('tileHeight')]),
        h('input', {
          type: 'number', class: 'pd-input', min: WATERMARK_DEFAULTS.minTileHeight, max: 1000, step: 0.1,
          value: String(tileMm(wm?.tileHeight, WATERMARK_DEFAULTS.tileHeight)),
          onChange: (ev: Event) => commitTile('tileHeight', (ev.target as HTMLInputElement).value),
        }),
      ]) : '',
    ].filter(Boolean)),
  ])
}
