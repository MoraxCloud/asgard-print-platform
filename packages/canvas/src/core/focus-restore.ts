// 外壳「状态变更即整树重建」的焦点/选区接管。
// paintInternal 会在 clear(shell) 后整体重建工具栏/画布/属性台：重建前不保存
// activeElement 与 selectionStart/End，任何一次 store 变更、下拉外点关闭都会把
// 正在编辑的输入框焦点与光标吞掉（表现为首次点击不生效、光标跳末尾）。
// 这里在重建前记录、渲染后按同标识恢复：语义控件用 data-focus-key，
// 其余按「标签 + 同标签兄弟序号」的结构路径找回。
export interface FocusSnapshot {
  /** 显式语义键（data-focus-key）；缺省走结构路径 */
  key: string | null
  path: { tag: string; index: number }[]
  start: number | null
  end: number | null
  direction: 'forward' | 'backward' | 'none' | null
}

/** 重建前调用：shell 内（Shadow DOM）有焦点时记录节点身份与选区 */
export function captureFocus(shell: HTMLElement): FocusSnapshot | null {
  const active = activeIn(shell)
  if (!active) return null
  const selection = readSelection(active)
  return { key: active.dataset.focusKey ?? null, path: pathOf(shell, active), ...selection }
}

/** 重建后调用：按快照找回节点并恢复焦点与选区；节点已消失/隐藏则放弃 */
export function restoreFocus(shell: HTMLElement, snap: FocusSnapshot | null): void {
  if (!snap) return
  const target = snap.key ? findByKey(shell, snap.key) : resolvePath(shell, snap.path)
  if (!target || isHidden(target, shell)) return
  try { target.focus({ preventScroll: true }) } catch { target.focus() }
  applySelection(target, snap)
}

function activeIn(shell: HTMLElement): HTMLElement | null {
  const root = shell.getRootNode()
  const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement
  return active instanceof HTMLElement && shell.contains(active) ? active : null
}

function pathOf(shell: HTMLElement, el: Element): { tag: string; index: number }[] {
  const steps: { tag: string; index: number }[] = []
  let node: Element | null = el
  while (node && node !== shell) {
    const parent: Element | null = node.parentElement
    if (!parent) return []
    const same = Array.from(parent.children).filter(c => c.tagName === node!.tagName)
    steps.unshift({ tag: node.tagName, index: same.indexOf(node) })
    node = parent
  }
  return node === shell ? steps : []
}

function resolvePath(shell: HTMLElement, path: { tag: string; index: number }[]): HTMLElement | null {
  let node: Element = shell
  for (const step of path) {
    const next = Array.from(node.children).filter(c => c.tagName === step.tag)[step.index]
    if (!next) return null
    node = next
  }
  return node instanceof HTMLElement ? node : null
}

function findByKey(shell: HTMLElement, key: string): HTMLElement | null {
  for (const el of Array.from(shell.querySelectorAll<HTMLElement>('[data-focus-key]'))) {
    if (el.dataset.focusKey === key) return el
  }
  return null
}

/** 隐藏页签/收起分组里的旧节点无法承载焦点：内联 display:none 链上直接放弃 */
function isHidden(el: HTMLElement, shell: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node && node !== shell; node = node.parentElement) {
    if (node.style?.display === 'none') return true
  }
  return false
}

function readSelection(el: HTMLElement): Pick<FocusSnapshot, 'start' | 'end' | 'direction'> {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return { start: null, end: null, direction: null }
  }
  // number 等不支持选区的 type 读到 null，恢复时不触碰
  if (el.selectionStart === null || el.selectionEnd === null) {
    return { start: null, end: null, direction: null }
  }
  return { start: el.selectionStart, end: el.selectionEnd, direction: el.selectionDirection }
}

function applySelection(target: HTMLElement, snap: FocusSnapshot): void {
  if (snap.start === null || snap.end === null) return
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
  const value = target.value
  try {
    target.setSelectionRange(
      Math.min(snap.start, value.length),
      Math.min(snap.end, value.length),
      snap.direction ?? undefined,
    )
  } catch {
    // number/range 等 type 不支持 setSelectionRange：焦点已恢复即可
  }
}
