// 画布区：DOM 结构逐层对齐 Vue 3 轨的 CanvasArea.vue + CanvasPaper.vue
// .canvas-area > .canvas-scroll > .paper-wrapper > .hiprint-printPaper > .hiprint-printPaper-content
//   > .design-background? / .grid-bg? / .watermark-layer? / .zone-layer×3 / .adsorb-guide×n / .manual-guide×n
// 缩放口径：wrapper 用缩放后像素尺寸占位，纸张本体 width/height 用 mm + transform: scale(s)。
import { tr, trG } from './controls.js'
import { getPaperDimensions, mmToPx, parseElementPathKey, resolveWatermarkLayout } from '@worm-print-platform/core'
import type { ElementPath } from '@worm-print-platform/core'
import { computeUnionRect, RESIZE_POINTS } from '@worm-print-platform/core/designer'
import type { AlignLine, RuntimeElement, TemplateData } from '@worm-print-platform/core/designer'
import { h } from '../core/h'
import { positionLabel, renderDesignElement } from './elements'
import type { ShellCtx } from './controls'
import type { RulerGeom } from './ruler'
import { renderScopeStage } from './scope-stage'
import { nextMenuFocusIndex } from './menu-nav'

export interface CanvasUI {
  geom: RulerGeom
  marquee: { visible: boolean; x: number; y: number; w: number; h: number }
  contextMenu: { visible: boolean; x: number; y: number; flipX: number; flipY: number; targetId: string | null }
  guidePreview: { type: 'vertical' | 'horizontal'; position: number } | null
  zoneResizing: 'header' | 'footer' | null
  scrollX: number
  scrollY: number
  /** 小画布浮层打开时隐藏主画布选中态（选中项只在浮层内高亮） */
  hideSelection?: boolean
  /** 就地层级下钻的当前作用域；null = 页面层级 */
  scopePath?: ElementPath | null
  drillPath?: ElementPath | null
  /** 作用域舞台当前自适应比例（百分比） */
  scopeScale?: number
  /** 作用域编辑态的短暂操作提示 */
  scopeNotice?: string | null
  /** 提示条内联动作（非首次添加内容后的「编辑内容」） */
  scopeNoticeAction?: import('./controls').ScopeNoticeAction | null
  /** 作用域本层右键菜单（点选直接子节点后打开） */
  scopeMenu?: { visible: boolean; x: number; y: number; flipX: number; flipY: number; path: ElementPath | null } | null
}

/** 三区矩形（mm，纸面坐标系）：上边距→页眉→内容→页脚→下边距（同 CanvasPaper.zoneRectsMM） */
export function zoneRectsMM(t: TemplateData, paper: { width: number; height: number }) {
  const m = t.margins
  const headerH = t.header?.height ?? 10
  const footerH = t.footer?.height ?? 10
  const contentW = paper.width - m.left - m.right
  return {
    header: { left: m.left, top: m.top, width: contentW, height: headerH },
    content: {
      left: m.left,
      top: m.top + headerH,
      width: contentW,
      height: paper.height - m.top - m.bottom - headerH - footerH,
    },
    footer: {
      left: m.left,
      top: paper.height - m.bottom - footerH,
      width: contentW,
      height: footerH,
    },
  }
}

const GRID_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><path d="M0 .5H20M.5 0V20" fill="none" stroke="rgba(0,0,0,0.08)" stroke-width="1" stroke-dasharray="4 4"/></svg>'

function guideStyle(line: AlignLine, paper: { width: number; height: number }): Record<string, string> {
  return line.type === 'vertical'
    ? {
      left: `${line.position}mm`,
      top: '0',
      height: `${paper.height}mm`,
      borderLeftColor: line.color || 'var(--pd-accent-secondary, #f56c6c)',
    }
    : {
      top: `${line.position}mm`,
      left: '0',
      width: `${paper.width}mm`,
      borderTopColor: line.color || 'var(--pd-accent-secondary, #f56c6c)',
    }
}

function watermarkLayer(t: TemplateData, paper: { width: number; height: number }) {
  const layout = resolveWatermarkLayout(t.watermark, [], paper)
  if (!layout) return ''
  return h('div', { class: 'watermark-layer', style: { opacity: String(layout.opacity) } },
    layout.tiles.map(tile => h('svg', {
      class: 'watermark-tile',
      width: `${tile.widthMm}mm`,
      height: `${tile.heightMm}mm`,
      viewBox: `0 0 ${layout.tileWidthMm} ${layout.tileHeightMm}`,
      style: { left: `${tile.leftMm}mm`, top: `${tile.topMm}mm` },
    }, [h('text', {
      x: String(layout.tileWidthMm / 2),
      y: String(layout.tileHeightMm / 2),
      'font-size': `${layout.fontSizePt}pt`,
      fill: layout.color,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      transform: `rotate(${layout.rotate},${layout.tileWidthMm / 2},${layout.tileHeightMm / 2})`,
      text: layout.text,
    })])))
}

function zoneLayer(ctx: ShellCtx, ui: CanvasUI, zone: 'header' | 'content' | 'footer',
  rect: { left: number; top: number; width: number; height: number }, els: RuntimeElement[],
  paper: { width: number; height: number }) {
  const s = ctx.store
  const children: unknown[] = []
  const hideSelection = ui.hideSelection === true
  if (zone !== 'content') children.push(h('span', { class: 'zone-label', text: zone === 'header' ? tr(ctx, 'canvas.k11') : tr(ctx, 'canvas.k12') }))
  const selectedInZone = hideSelection ? [] : els.filter(el => s.selectedIds.has(el.id) && !el.options.locked)
  const selectedInZoneIds = new Set(selectedInZone.map(e => e.id))
  const hasMultiBox = selectedInZone.length >= 2
  children.push(...els.map((el, i) => renderDesignElement(
    ctx, el, hasMultiBox && selectedInZoneIds.has(el.id),
    { rootId: el.id, steps: [] },
    zone === 'content' ? `elements[${i}]` : `${zone}.elements[${i}]`,
    hideSelection,
  )))
  if (hasMultiBox) {
    const unionBox = computeUnionRect(selectedInZone.map(e => e.options))
    if (unionBox) {
      children.push(h('div', {
        class: 'multi-select-box',
        dataset: { multiSelectZone: zone },
        style: {
          position: 'absolute',
          left: `${unionBox.left}mm`,
          top: `${unionBox.top}mm`,
          width: `${unionBox.width}mm`,
          height: `${unionBox.height}mm`,
          border: '1px dashed var(--pd-accent, #165DFF)',
          boxSizing: 'border-box',
          pointerEvents: 'none',
          zIndex: '999',
        },
      }, [
        h('div', { class: 'resize-handles' }, RESIZE_POINTS.map((p: string) => h('div', {
          class: `resize-handle handle-${p}`,
          style: { pointerEvents: 'auto' },
          dataset: { point: p, multiResize: zone },
          onMousedown: (ev: Event) => ctx.fire('multi-resize-start', { event: ev as MouseEvent, zone, point: p }),
        }))),
        h('div', { class: 'selected-indicator' }, [
          h('div', { class: 'position-label multi-position-label', text: positionLabel(unionBox) }),
        ]),
      ]))
    }
  }
  if (zone !== 'content') {
    const dir = zone === 'header' ? 'bottom' : 'top'
    children.push(h('div', {
      class: `zone-resize-handle handle-${dir}`,
      dataset: { zone },
      onMousedown: (ev: Event) => ctx.fire('zone-resize', { event: ev as MouseEvent, zone }),
    }, [ui.zoneResizing === zone
      ? h('div', {
        class: 'zone-height-tip',
        text: `${(zone === 'header' ? s.templateData.header.height : s.templateData.footer.height).toFixed(1)}mm`,
      })
      : '']))
  }
  return h('div', {
    class: `zone-layer zone-${zone} design-mode`,
    style: {
      position: 'absolute',
      left: `${rect.left}mm`,
      top: `${rect.top}mm`,
      width: `${rect.width}mm`,
      height: `${rect.height}mm`,
    },
    dataset: { zone, paperWidth: String(paper.width), paperHeight: String(paper.height) },
  }, children.filter(Boolean) as never)
}

/**
 * 拖放落点自绘徽标：与 Vue 3 轨的 .drop-hint 同文案同口径。imperative 维护、不走 repaint
 * （本包渲染器整树重建，dragover 频率重绘会销毁拖起件、打断原生拖拽会话）。
 * 静态文本意图锁存同理：macOS 按住 ⌘ 松鼠标时原生会话直接拒绝、drop 不派发，
 * 用户被迫先松 ⌘ 再松鼠标——拖拽中任一 dragover 看到过 ⌘/Ctrl 即锁存（存本会话
 * area 的 dataset），松手按锁存落；徽标显示同一锁存值，所见即所得。
 */
function syncDropHint(e: DragEvent) {
  const area = e.currentTarget as HTMLElement
  const types = e.dataTransfer?.types ?? []
  const hasField = types.includes('fieldkey')
  const hasElement = types.includes('elementtype')
  if (!hasField && !hasElement) { area.querySelector('.drop-hint')?.remove(); return }
  // 元素类拖起件不读修饰键（Ctrl 不改变其语义），仅字段区分取值绑定 vs 静态文本
  if (hasField && (e.ctrlKey || e.metaKey)) area.dataset.dropLabelIntent = '1'
  const text = hasElement ? trG( 'canvas.k13') : area.dataset.dropLabelIntent ? trG( 'canvas.k14') : trG( 'canvas.k15')
  let badge = area.querySelector<HTMLElement>('.drop-hint')
  if (!badge) {
    badge = document.createElement('div')
    badge.className = 'drop-hint'
    area.appendChild(badge)
  }
  badge.textContent = text
  badge.style.left = `${e.clientX + 14}px`
  badge.style.top = `${e.clientY + 18}px`
}

/** 清徽标与锁存意图（drop 与拖拽会话结束时各调一次） */
export function clearDropDrag(area: HTMLElement | null | undefined) {
  if (!area) return
  area.querySelector('.drop-hint')?.remove()
  delete area.dataset.dropLabelIntent
}

/** 清掉容器落点高亮与插入线 */
function clearDropIndicator(area: HTMLElement | null | undefined): void {
  if (!area) return
  for (const node of area.querySelectorAll<HTMLElement>('.drop-target')) {
    node.classList.remove('drop-target')
    delete node.dataset.dropIndex
    node.querySelectorAll(':scope > .drop-insert-line').forEach(line => line.remove())
  }
}

/**
 * 流式容器落点指示：高亮目标容器并在主轴插入位置画线。
 * 只对 div 与 flow 模式的 cell 生效；容器节点上的 dropIndex 供 drop 读取。
 */
function syncDropIndicator(e: DragEvent, ctx: ShellCtx): void {
  const area = e.currentTarget as HTMLElement
  clearDropIndicator(area)
  const types = e.dataTransfer?.types ?? []
  if (!types.includes('elementtype') && !types.includes('fieldkey')) return
  const hit = (e.target as HTMLElement | null)?.closest?.('[data-element-path-key]') as HTMLElement | null
  const pathKey = hit?.dataset.elementPathKey
  const path = pathKey ? parseElementPathKey(pathKey) : undefined
  const el = path ? ctx.store.resolvePath(path)?.element : undefined
  const type = String(el?.printElementType?.type ?? '')
  const isFlow = type === 'div' || (type === 'cell' && el?.options.childLayout === 'flow')
  if (!hit || !el || !isFlow) return
  const children = [...hit.querySelectorAll<HTMLElement>(':scope > [data-element-path-key]')]
  const vertical = el.options.direction === 'column'
  const pointer = vertical ? e.clientY : e.clientX
  let index = 0
  for (const child of children) {
    const rect = child.getBoundingClientRect()
    const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2
    if (pointer > center) index++
  }
  hit.classList.add('drop-target')
  hit.dataset.dropIndex = String(index)
  const nodeRect = hit.getBoundingClientRect()
  const ref = children[index] ?? children[children.length - 1]
  const line = document.createElement('div')
  line.className = `drop-insert-line${vertical ? ' is-vertical' : ''}`
  if (vertical) {
    const y = ref
      ? (index < children.length ? ref.getBoundingClientRect().top : ref.getBoundingClientRect().bottom) - nodeRect.top
      : 0
    line.style.top = `${y}px`
    line.style.left = '0'
    line.style.right = '0'
    line.style.height = '2px'
  } else {
    const x = ref
      ? (index < children.length ? ref.getBoundingClientRect().left : ref.getBoundingClientRect().right) - nodeRect.left
      : 0
    line.style.left = `${x}px`
    line.style.top = '0'
    line.style.bottom = '0'
    line.style.width = '2px'
  }
  hit.appendChild(line)
}

export function renderCanvasArea(ctx: ShellCtx, ui: CanvasUI) {
  const stage = renderScopeStage(ctx, ui)
  if (stage) {
    return h('div', {
      class: 'canvas-area is-scope-stage',
      dataset: { test: 'canvas-area' },
      onDragover: (ev: Event) => {
        const e = ev as DragEvent
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      },
      onDrop: (ev: Event) => {
        const e = ev as DragEvent
        e.preventDefault()
        ctx.fire('drop', e)
      },
    }, [stage as never])
  }
  const s = ctx.store
  const t = s.templateData
  const paper = getPaperDimensions(t)
  const scale = (s.scale || 100) / 100
  const zones = zoneRectsMM(t, paper)
  const byZone = (zone: string) => (s.elements as RuntimeElement[]).filter(e => (e.zone || 'content') === zone)

  const content = h('div', {
    class: 'hiprint-printPaper-content',
    dataset: { content: '' },
    style: {
      padding: `${t.margins.top}mm ${t.margins.right}mm ${t.margins.bottom}mm ${t.margins.left}mm`,
      position: 'relative',
      boxSizing: 'border-box',
      minHeight: `${paper.height}mm`,
    },
  }, [
    s.showGrid ? h('div', {
      class: 'grid-bg',
      style: {
        backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(GRID_SVG)}")`,
        backgroundSize: '5mm 5mm',
        backgroundPosition: '0 0',
      },
    }) : '',
    ...((t.watermark && Object.keys(t.watermark).length) ? [watermarkLayer(t, paper)] : []),
    zoneLayer(ctx, ui, 'header', zones.header, byZone('header'), paper),
    zoneLayer(ctx, ui, 'content', zones.content, byZone('content'), paper),
    zoneLayer(ctx, ui, 'footer', zones.footer, byZone('footer'), paper),
    ...(s.adsorbGuides.map(line => h('div', {
      class: `adsorb-guide guide-${line.type}`,
      style: guideStyle(line, paper),
    }))),
    ...((t.guides ?? []).map(g => h('div', {
      class: `manual-guide guide-${g.type}`,
      style: { ...guideStyle(g, paper), '--guide-hit': `${8 / scale}px` },
      dataset: { guideId: String(g.id ?? '') },
      onMousedown: (ev: Event) => ctx.fire('guide-mousedown', { event: ev as MouseEvent, id: g.id }),
      onDblclick: (ev: Event) => { ev.preventDefault(); ctx.fire('guide-remove', g.id) },
    }))),
  ].filter(Boolean))

  const paperEl = h('div', {
    class: 'hiprint-printPaper',
    dataset: { test: 'paper' },
    style: {
      width: `${paper.width}mm`,
      minHeight: `${paper.height}mm`,
      background: t.pageBackground || 'var(--pd-paper, #fff)',
      boxShadow: 'var(--pd-shadow-paper, 0 1px 2px rgba(0,0,0,.12), 0 8px 24px rgba(0,0,0,.08))',
      overflow: 'hidden',
      position: 'relative',
      transform: `scale(${scale})`,
      transformOrigin: '0 0',
    },
  }, [
    ...(t.designBackground?.src ? [h('div', {
      class: 'design-background',
      style: {
        width: `${paper.width}mm`,
        height: `${paper.height}mm`,
        left: '0',
        top: '0',
        transform: t.designBackground.rotation ? `rotate(${t.designBackground.rotation}deg)` : '',
      },
    }, [h('img', { src: t.designBackground.src, draggable: 'false', alt: '' })])] : []),
    content,
  ])

  const nodes: unknown[] = [
    h('div', { class: 'canvas-scroll' }, [
      h('div', {
        class: 'paper-wrapper',
        style: {
          width: `${mmToPx(paper.width) * scale}px`,
          height: `${mmToPx(paper.height) * scale}px`,
          position: 'relative',
        },
      }, [paperEl]),
    ]),
  ]

  if (s.showRuler) {
    nodes.push(h('div', { class: 'ruler-overlay', style: { transform: `translate(${ui.scrollX}px, ${ui.scrollY}px)` } }, [
      h('div', { class: 'ruler-corner' }),
      h('canvas', {
        class: 'pd-ruler is-horizontal',
        dataset: { ruler: 'horizontal' },
        style: { width: `${ui.geom.viewW}px`, height: '20px' },
        onMousedown: (ev: Event) => ctx.fire('ruler-mousedown', { event: ev as MouseEvent, orientation: 'horizontal' }),
      }),
      h('canvas', {
        class: 'pd-ruler is-vertical',
        dataset: { ruler: 'vertical' },
        style: { width: '20px', height: `${ui.geom.viewH}px` },
        onMousedown: (ev: Event) => ctx.fire('ruler-mousedown', { event: ev as MouseEvent, orientation: 'vertical' }),
      }),
    ]))
  }

  if (ui.guidePreview) {
    nodes.push(h('div', {
      class: `ruler-guide-preview guide-${ui.guidePreview.type}`,
      style: ui.guidePreview.type === 'vertical'
        ? { left: `${ui.guidePreview.position}px`, top: '0', height: '100%' }
        : { top: `${ui.guidePreview.position}px`, left: '0', width: '100%' },
    }))
  }

  if (ui.marquee.visible) {
    nodes.push(h('div', {
      class: 'marquee-selection',
      style: { left: `${ui.marquee.x}px`, top: `${ui.marquee.y}px`, width: `${ui.marquee.w}px`, height: `${ui.marquee.h}px` },
    }))
  }

  if (ui.contextMenu.visible) {
    const menu = ui.contextMenu
    const menuNode = h('div', {
      class: 'context-menu',
      role: 'menu',
      style: { left: `${ui.contextMenu.x + ui.contextMenu.flipX}px`, top: `${ui.contextMenu.y + ui.contextMenu.flipY}px` },
      onKeydown: (ev: Event) => {
        const e = ev as KeyboardEvent
        const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="menuitem"]')]
        if (!items.length) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
          e.preventDefault()
          const rootNode = (e.currentTarget as HTMLElement).getRootNode()
          const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
          const current = items.indexOf(active as HTMLElement)
          items[nextMenuFocusIndex(items.length, current, e.key)]?.focus()
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          const rootNode = (e.currentTarget as HTMLElement).getRootNode()
          const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
          ;(active as HTMLElement | null)?.click()
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          menu.visible = false
          ctx.repaint()
        }
      },
    }, ui.contextMenu.targetId
      ? [
        menuItem(ctx, menu, tr(ctx, 'canvas.k16'), 'copy'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k17'), 'cut'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k18'), 'paste', !s.hasClipboard),
        menuItem(ctx, menu, tr(ctx, 'canvas.k19'), 'delete'),
        h('div', { class: 'context-menu-sep' }),
        menuItem(ctx, menu, tr(ctx, 'canvas.k20'), 'move-layer', false, 'top'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k21'), 'move-layer', false, 'up'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k22'), 'move-layer', false, 'down'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k23'), 'move-layer', false, 'bottom'),
      ]
      : [
        menuItem(ctx, menu, tr(ctx, 'canvas.k24'), 'paste-at', !s.hasClipboard),
        menuItem(ctx, menu, tr(ctx, 'canvas.k25'), 'select-all'),
        menuItem(ctx, menu, tr(ctx, 'canvas.k26'), 'clear-selection'),
      ])
    nodes.push(menuNode)
  }

  return h('div', {
    class: 'canvas-area',
    dataset: { test: 'canvas-area' },    onDragover: (ev: Event) => {
      const e = ev as DragEvent
      e.preventDefault()
      // 显式钉死 copy：不写时 Windows Chromium 会按原生修饰键重算效果，按住 Ctrl 拖动
      // 会被当作「请求另一种默认动作」而落到不允许的档位，复制徽标消失甚至拒收 drop
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      syncDropHint(e)
      syncDropIndicator(e, ctx)
    },
    onDragleave: (ev: Event) => {
      const area = ev.currentTarget as HTMLElement
      const next = (ev as DragEvent).relatedTarget as Node | null
      if (!next || !area.contains(next)) {
        area.querySelector('.drop-hint')?.remove()
        clearDropIndicator(area)
      }
    },
    onDrop: (ev: Event) => {
      const e = ev as DragEvent & { labelIntent?: boolean; dropIndex?: number; dropPathKey?: string }
      const area = ev.currentTarget as HTMLElement
      const intent = area.dataset.dropLabelIntent === '1'
      // 插入线与目标容器只在本次 dragover 期间存在，先读后清
      const indicator = area.querySelector<HTMLElement>('.drop-target[data-drop-index]')
      if (indicator?.dataset.dropIndex !== undefined) {
        e.dropIndex = Number(indicator.dataset.dropIndex)
        if (indicator.dataset.elementPathKey) e.dropPathKey = indicator.dataset.elementPathKey
      }
      clearDropDrag(area)
      clearDropIndicator(area)
      // 锁存意图随事件透传给 print-designer.drop（drop 事件修饰键在 macOS 松键场景不可靠）
      if (intent) e.labelIntent = true
      ctx.fire('drop', e)
    },
    onMousedown: (ev: Event) => ctx.fire('canvas-mousedown', ev as MouseEvent),
    onMousemove: (ev: Event) => ctx.fire('canvas-mousemove', ev as MouseEvent),
    onMouseleave: () => ctx.fire('canvas-mouseleave'),
    onWheel: (ev: Event) => ctx.fire('wheel', ev as WheelEvent),
    onScroll: (ev: Event) => ctx.fire('scroll', ev as Event),
    onContextmenu: (ev: Event) => { ev.preventDefault(); ctx.fire('canvas-contextmenu', ev as MouseEvent) },
  }, nodes.filter(Boolean) as never)
}

function menuItem(ctx: ShellCtx, menu: CanvasUI['contextMenu'], label: string, action: string, disabled = false, arg?: unknown) {
  return h('div', {
    class: `context-menu-item${disabled ? ' disabled' : ''}`,
    text: label,
    role: 'menuitem',
    tabindex: '-1',
    'aria-disabled': disabled ? 'true' : 'false',
    // 与 Vue 3 轨的 emitAction 同口径：点击一律先收起菜单，再按守卫决定是否派发
    // （Vue 3 轨 的置灰「粘贴」也收起，只是 handlePaste 里 if (hasClipboard) 拦住派发）
    onClick: () => {
      menu.visible = false
      if (!disabled) ctx.fire(action, arg)
      ctx.repaint()
    },
  })
}
