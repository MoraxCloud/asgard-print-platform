// 设计器吸附算法（框架无关纯函数）：元素拖动时计算吸附坐标与对齐引导线。
// Vue 适配层（响应式引导线状态）由各宿主 UI 包自行实现。
import type { ElementRect, AlignLine, AdsorbResult, ResizePoint } from '../types.js'

export interface AdsorbConfig {
  adsorbMin?: number
  adsorbLineMin?: number
  showAdsorbLine?: boolean
}

export interface ResizeAdsorbConfig extends AdsorbConfig {
  minWidth?: number
  minHeight?: number
}

export interface ResizeAdsorbResult {
  left: number
  top: number
  width: number
  height: number
  lines: AlignLine[]
}

/** 手动参考线（mm） */
export interface ManualGuides {
  vertical: number[]
  horizontal: number[]
}

/** 计算多个矩形的联合包围盒（用于多选拖拽吸附与多选缩放） */
export function computeUnionRect(
  rects: readonly { left: number; top: number; width: number; height: number }[],
): { left: number; top: number; width: number; height: number } | null {
  if (!rects.length) return null
  let minLeft = Infinity
  let minTop = Infinity
  let maxRight = -Infinity
  let maxBottom = -Infinity
  for (const r of rects) {
    if (r.left < minLeft) minLeft = r.left
    if (r.top < minTop) minTop = r.top
    if (r.left + r.width > maxRight) maxRight = r.left + r.width
    if (r.top + r.height > maxBottom) maxBottom = r.top + r.height
  }
  return {
    left: minLeft,
    top: minTop,
    width: Math.max(0, maxRight - minLeft),
    height: Math.max(0, maxBottom - minTop),
  }
}

/** 对齐类型颜色：左/顶端蓝，居中绿，右/底橘 */
const SNAP_COLORS: Record<'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom', string> = {
  left: '#3b82f6',
  center: '#10b981',
  right: '#f59e0b',
  top: '#3b82f6',
  middle: '#10b981',
  bottom: '#f59e0b',
}

/** 根据移动元素对齐点(mk)返回引导线颜色 */
function snapColor(mk: string): string {
  if (mk === 'vCenter') return SNAP_COLORS.center
  if (mk === 'hCenter') return SNAP_COLORS.middle
  return SNAP_COLORS[mk as keyof typeof SNAP_COLORS] ?? SNAP_COLORS.left
}

/**
 * 计算拖动元素的吸附结果（新坐标 + 引导线）。
 * @param movingRect 拖动元素矩形
 * @param others 其他参与吸附的元素矩形
 * @param manualGuides 手动参考线（可选）
 * @param config 吸附阈值配置
 */
export function computeAdsorb(
  movingRect: ElementRect,
  others: ElementRect[],
  manualGuides?: ManualGuides,
  config: AdsorbConfig = {},
): AdsorbResult {
  const adsorbMin = config.adsorbMin ?? 1
  const adsorbLineMin = config.adsorbLineMin ?? 2
  const showAdsorbLine = config.showAdsorbLine ?? true

  let left = movingRect.left
  let top = movingRect.top
  const lines: AlignLine[] = []

  const m = {
    left: movingRect.left,
    right: movingRect.left + movingRect.width,
    vCenter: movingRect.left + movingRect.width / 2,
    top: movingRect.top,
    bottom: movingRect.top + movingRect.height,
    hCenter: movingRect.top + movingRect.height / 2,
  }

  let minDistX = Infinity
  let minDistY = Infinity

  for (const other of others) {
    if (other.id === movingRect.id) continue
    const o = {
      left: other.left,
      right: other.left + other.width,
      vCenter: other.left + other.width / 2,
      top: other.top,
      bottom: other.top + other.height,
      hCenter: other.top + other.height / 2,
    }

    const hPairs: [keyof typeof m, keyof typeof o][] = [
      ['left', 'left'], ['left', 'vCenter'], ['left', 'right'],
      ['vCenter', 'left'], ['vCenter', 'vCenter'], ['vCenter', 'right'],
      ['right', 'left'], ['right', 'vCenter'], ['right', 'right'],
    ]
    const vPairs: [keyof typeof m, keyof typeof o][] = [
      ['top', 'top'], ['top', 'hCenter'], ['top', 'bottom'],
      ['hCenter', 'top'], ['hCenter', 'hCenter'], ['hCenter', 'bottom'],
      ['bottom', 'top'], ['bottom', 'hCenter'], ['bottom', 'bottom'],
    ]

    for (const [mk, ok] of hPairs) {
      const dist = Math.abs(m[mk] - o[ok])
      if (dist <= adsorbMin && dist < minDistX) {
        minDistX = dist
        left = movingRect.left + (o[ok] - m[mk])
      }
    }
    for (const [mk, ok] of vPairs) {
      const dist = Math.abs(m[mk] - o[ok])
      if (dist <= adsorbMin && dist < minDistY) {
        minDistY = dist
        top = movingRect.top + (o[ok] - m[mk])
      }
    }
  }

  // 手动参考线吸附:垂直参考线(position=X)参与水平方向,水平参考线参与垂直方向（X/Y 独立测距）
  if (manualGuides) {
    const hKeys: (keyof typeof m)[] = ['left', 'vCenter', 'right']
    for (const pos of manualGuides.vertical) {
      for (const k of hKeys) {
        const d = Math.abs(m[k] - pos)
        if (d <= adsorbMin && d < minDistX) { minDistX = d; left = movingRect.left + (pos - m[k]) }
      }
    }
    const vKeys: (keyof typeof m)[] = ['top', 'hCenter', 'bottom']
    for (const pos of manualGuides.horizontal) {
      for (const k of vKeys) {
        const d = Math.abs(m[k] - pos)
        if (d <= adsorbMin && d < minDistY) { minDistY = d; top = movingRect.top + (pos - m[k]) }
      }
    }
  }

  const adjustedM = {
    left, right: left + movingRect.width,
    vCenter: left + movingRect.width / 2,
    top, bottom: top + movingRect.height,
    hCenter: top + movingRect.height / 2,
  }

  if (showAdsorbLine) {
    const seen = new Set<string>()
    for (const other of others) {
      if (other.id === movingRect.id) continue
      const o = {
        left: other.left,
        right: other.left + other.width,
        vCenter: other.left + other.width / 2,
        top: other.top,
        bottom: other.top + other.height,
        hCenter: other.top + other.height / 2,
      }

      const hPairs: [keyof typeof adjustedM, keyof typeof o][] = [
        ['left', 'left'], ['left', 'vCenter'], ['left', 'right'],
        ['vCenter', 'left'], ['vCenter', 'vCenter'], ['vCenter', 'right'],
        ['right', 'left'], ['right', 'vCenter'], ['right', 'right'],
      ]
      const vPairs: [keyof typeof adjustedM, keyof typeof o][] = [
        ['top', 'top'], ['top', 'hCenter'], ['top', 'bottom'],
        ['hCenter', 'top'], ['hCenter', 'hCenter'], ['hCenter', 'bottom'],
        ['bottom', 'top'], ['bottom', 'hCenter'], ['bottom', 'bottom'],
      ]

      for (const [mk, ok] of hPairs) {
        const dist = Math.abs(adjustedM[mk] - o[ok])
        // 吸附（dist <= adsorbMin）或近距（adsorbMin < dist <= adsorbLineMin）均绘制竖直引导线
        if (dist <= adsorbLineMin) {
          const key = `v:${o[ok]}`
          if (!seen.has(key)) {
            seen.add(key)
            lines.push({ type: 'vertical', position: o[ok], id: other.id, color: snapColor(mk) })
          }
        }
      }
      for (const [mk, ok] of vPairs) {
        const dist = Math.abs(adjustedM[mk] - o[ok])
        if (dist <= adsorbLineMin) {
          const key = `h:${o[ok]}`
          if (!seen.has(key)) {
            seen.add(key)
            lines.push({ type: 'horizontal', position: o[ok], id: other.id, color: snapColor(mk) })
          }
        }
      }
    }
  }

  if (manualGuides) {
    for (const pos of manualGuides.vertical) {
      if (!lines.some(l => l.type === 'vertical' && l.position === pos)) {
        lines.push({ type: 'vertical', position: pos })
      }
    }
    for (const pos of manualGuides.horizontal) {
      if (!lines.some(l => l.type === 'horizontal' && l.position === pos)) {
        lines.push({ type: 'horizontal', position: pos })
      }
    }
  }

  return { left, top, lines }
}

/**
 * 缩放方向吸附算法（纯函数）：
 * 仅对当前缩放手柄（point）实际移动的边计算吸附与对齐辅助线，保持对边锚定且满足 minWidth / minHeight。
 * - w / nw / sw：吸附左缘，保持右缘不动
 * - e / ne / se：吸附右缘，保持左缘不动
 * - n / nw / ne：吸附上缘，保持下缘不动
 * - s / sw / se：吸附下缘，保持上缘不动
 */
export function computeResizeAdsorb(
  point: ResizePoint,
  rect: ElementRect,
  others: ElementRect[],
  manualGuides?: ManualGuides,
  config: ResizeAdsorbConfig = {},
): ResizeAdsorbResult {
  const adsorbMin = config.adsorbMin ?? 1
  const adsorbLineMin = config.adsorbLineMin ?? 2
  const showAdsorbLine = config.showAdsorbLine ?? true
  const minWidth = config.minWidth ?? 3.5
  const minHeight = config.minHeight ?? 3.5

  const moveLeft = point === 'w' || point === 'nw' || point === 'sw'
  const moveRight = point === 'e' || point === 'ne' || point === 'se'
  const moveTop = point === 'n' || point === 'nw' || point === 'ne'
  const moveBottom = point === 's' || point === 'sw' || point === 'se'

  let left = rect.left
  let top = rect.top
  let width = rect.width
  let height = rect.height
  const anchorRight = rect.left + rect.width
  const anchorBottom = rect.top + rect.height

  const xTargets: { pos: number; id?: string }[] = []
  const yTargets: { pos: number; id?: string }[] = []

  for (const other of others) {
    if (other.id === rect.id) continue
    if (moveLeft || moveRight) {
      xTargets.push(
        { pos: other.left, id: other.id },
        { pos: other.left + other.width / 2, id: other.id },
        { pos: other.left + other.width, id: other.id },
      )
    }
    if (moveTop || moveBottom) {
      yTargets.push(
        { pos: other.top, id: other.id },
        { pos: other.top + other.height / 2, id: other.id },
        { pos: other.top + other.height, id: other.id },
      )
    }
  }

  if (manualGuides) {
    if (moveLeft || moveRight) {
      for (const pos of manualGuides.vertical) xTargets.push({ pos })
    }
    if (moveTop || moveBottom) {
      for (const pos of manualGuides.horizontal) yTargets.push({ pos })
    }
  }

  if (moveRight) {
    const curRight = rect.left + rect.width
    let minDistX = Infinity
    for (const t of xTargets) {
      if (t.pos - rect.left < minWidth) continue
      const dist = Math.abs(curRight - t.pos)
      if (dist <= adsorbMin && dist < minDistX) {
        minDistX = dist
        width = t.pos - rect.left
      }
    }
  } else if (moveLeft) {
    const curLeft = rect.left
    let minDistX = Infinity
    for (const t of xTargets) {
      if (anchorRight - t.pos < minWidth) continue
      const dist = Math.abs(curLeft - t.pos)
      if (dist <= adsorbMin && dist < minDistX) {
        minDistX = dist
        left = t.pos
        width = anchorRight - t.pos
      }
    }
  }

  if (moveBottom) {
    const curBottom = rect.top + rect.height
    let minDistY = Infinity
    for (const t of yTargets) {
      if (t.pos - rect.top < minHeight) continue
      const dist = Math.abs(curBottom - t.pos)
      if (dist <= adsorbMin && dist < minDistY) {
        minDistY = dist
        height = t.pos - rect.top
      }
    }
  } else if (moveTop) {
    const curTop = rect.top
    let minDistY = Infinity
    for (const t of yTargets) {
      if (anchorBottom - t.pos < minHeight) continue
      const dist = Math.abs(curTop - t.pos)
      if (dist <= adsorbMin && dist < minDistY) {
        minDistY = dist
        top = t.pos
        height = anchorBottom - t.pos
      }
    }
  }

  const lines: AlignLine[] = []
  if (showAdsorbLine) {
    const seen = new Set<string>()
    if (moveRight || moveLeft) {
      const edgeX = moveRight ? left + width : left
      const edgeKey = moveRight ? 'right' : 'left'
      for (const t of xTargets) {
        if (Math.abs(edgeX - t.pos) <= adsorbLineMin) {
          const key = `v:${t.pos}`
          if (!seen.has(key)) {
            seen.add(key)
            lines.push({
              type: 'vertical',
              position: t.pos,
              ...(t.id ? { id: t.id, color: snapColor(edgeKey) } : {}),
            })
          }
        }
      }
    }
    if (moveBottom || moveTop) {
      const edgeY = moveBottom ? top + height : top
      const edgeKey = moveBottom ? 'bottom' : 'top'
      for (const t of yTargets) {
        if (Math.abs(edgeY - t.pos) <= adsorbLineMin) {
          const key = `h:${t.pos}`
          if (!seen.has(key)) {
            seen.add(key)
            lines.push({
              type: 'horizontal',
              position: t.pos,
              ...(t.id ? { id: t.id, color: snapColor(edgeKey) } : {}),
            })
          }
        }
      }
    }
  }

  return { left, top, width, height, lines }
}
