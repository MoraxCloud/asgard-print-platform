// 示例卡片悬浮提示：hover 整张卡片即时显示完整简介，浮层挂在 .gallery-mask 之下（fixed 全屏、无 overflow），
// 不受 .gallery-panel 的 overflow:hidden 与 .gallery-body 的 overflow-y:auto 裁切。
// 本文件（apps/vue3）是唯一源，改动后运行 npm run samples:demos 同步到其余三宿主。

/**
 * 在弹窗遮罩上安装事件委托式悬浮提示，返回卸载函数。
 * 卡片需带 data-tip 属性（完整简介）；浮层用 pointer-events:none，不干扰卡片点击。
 */
export function initSampleTip(mask) {
  if (!mask) return () => {}
  const tip = document.createElement('div')
  tip.className = 'gallery-tip-float'
  tip.hidden = true
  mask.appendChild(tip)

  function place(card) {
    const r = card.getBoundingClientRect()
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    // 优先放卡片右侧，放不下改左侧；纵向贴卡片顶部，超出视口则上移
    let left = r.right + 8
    if (left + w > window.innerWidth - 8) left = Math.max(8, r.left - w - 8)
    const top = Math.max(8, Math.min(r.top, window.innerHeight - h - 8))
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  }

  function show(card) {
    const text = card.getAttribute('data-tip') || ''
    if (!text) return
    tip.textContent = text
    tip.hidden = false
    place(card)
  }

  const hide = () => { tip.hidden = true }
  const cardOf = target => target?.closest?.('.sample-card[data-tip]')

  const onOver = e => {
    const card = cardOf(e.target)
    if (card && mask.contains(card)) show(card)
  }
  const onOut = e => {
    const card = cardOf(e.target)
    if (!card) return
    const next = cardOf(e.relatedTarget)
    if (next && next !== card) return // 移到另一张卡片时由 onOver 接管
    if (!next) hide()
  }

  mask.addEventListener('mouseover', onOver)
  mask.addEventListener('mouseout', onOut)
  mask.addEventListener('scroll', hide, true)
  return () => {
    mask.removeEventListener('mouseover', onOver)
    mask.removeEventListener('mouseout', onOut)
    mask.removeEventListener('scroll', hide, true)
    tip.remove()
  }
}
