// 字体下拉：移植 print-canvas/src/components/property/FontSelect.vue（无框架版）。
// 类名与 Vue 3 轨 逐字一致（.font-select / .font-select-input / .font-select-list /
// .font-select-option.is-active / .is-muted），combobox 的 aria 关联同口径。
//
// 与 Vue 3 轨的实现差异（行为等价）：
// · canvas 用组件内 ref + 父级响应式；本包外壳是整体重绘模型，展开态（哪个实例开着、
//   过滤词、高亮行）持久化在 ShellState.fontOpen 上，repaint() 后仍能原样恢复，不闪断。
// · 输入与过滤只重写本控件的 <ul> 子树，不触发外壳重绘（Vue 3 轨 同理：状态在组件内部），
//   因此连续输入与中文输入法组合不会被整体重绘打断。
// · 候选整理与模糊匹配都直接调 core 的 print/fonts.ts 导出，canvas 与本包同一份实现（不再有第二套目录算法）。
// · catalog-only：只允许选择已声明字体（随模板/宿主分发的离线字体白名单）。清单外字符串
//   永远不会成为可提交行；空清单、无匹配、未知旧值只出不可提交提示，不改写 options.fontFamily。
import { trG } from './controls.js'
import {
  filterFontOptions, findFontOption, fontOptionLabel, normalizeFontCatalog, resolveFontDeclaration,
} from '@worm-print-platform/core'
import type { FontCatalogOption, PrintFontDeclaration } from '@worm-print-platform/core'
import { resolveOverlayPlacement } from '@worm-print-platform/core/designer'
import type { ShellState } from './controls'

/** clear/font 可提交；notDeclared/emptyCatalog/noMatch 是提示行，点击与 Enter 都不提交 */
type FontRowKind = 'clear' | 'font' | 'notDeclared' | 'emptyCatalog' | 'noMatch'

interface FontRow {
  key: string
  kind: FontRowKind
  label: string
  /** 提交值；clear 行为 undefined，提示行恒为 undefined */
  value?: string
  selected: boolean
}

const isCommittable = (row: FontRow): boolean => row.kind === 'clear' || row.kind === 'font'

export interface FontSelectOptions {
  /** 实例标识：同一时刻只允许一个字体下拉处于展开态 */
  id: string
  /** 外壳状态：展开态落在这里，跨重绘保持 */
  state: ShellState
  /** 宿主注入的字体清单：条目须是字体声明（family/label，`files` 由宿主侧携带），裸字符串不进候选——与画布同一判据 */
  fonts?: readonly (FontCatalogOption | PrintFontDeclaration | null | undefined)[]
  /** 当前族名；undefined 表示未设置，走全局兜底字体栈 */
  value?: string
  /** 空值行文案（同时用作输入框 placeholder） */
  placeholder?: string
  /** 禁用（如格式工具栏无可用目标时置灰） */
  disabled?: boolean
  onChange: (value: string | undefined) => void
}

/**
 * 可用区：最近一个真会裁剪的祖先（overflow-y 显式为 auto/scroll/hidden/clip）与视口的交集。
 * 判定算法在 core 的 resolveOverlayPlacement，取哪层祖先属宿主测量，与 Vue 3 轨 各自实现同一口径。
 */
function measureBoundary(el: HTMLElement): { top: number; bottom: number } {
  const bottom = window.innerHeight
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const oy = getComputedStyle(node).overflowY
    if (oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'clip') {
      const r = node.getBoundingClientRect()
      return { top: Math.max(0, r.top), bottom: Math.min(bottom, r.bottom) }
    }
  }
  return { top: 0, bottom }
}

export function renderFontSelect(opts: FontSelectOptions): HTMLElement {
  // 候选只来自宿主声明的模板字体（随模板分发、三端一致）；设计器不内置字体名档位。
  // 整理与匹配算法全在 core 的 print/fonts.ts，与 Vue 3 轨的 useFontCatalog 同一份实现。
  const catalog = normalizeFontCatalog(opts.fonts)
  const placeholder = opts.placeholder ?? trG( 'fontSelect.k51')
  const listId = `font-select-list-${opts.id}`

  /** 若当前值是某声明字体的别名，归一化到主 family（下拉仍只列主 family，回写始终用主 family） */
  const canonicalOf = (family?: string): string => {
    const key = family?.trim()
    if (!key) return ''
    const decls = (opts.fonts ?? []).filter(
      (f): f is PrintFontDeclaration => Boolean(f && typeof f === 'object' && 'files' in f),
    )
    return resolveFontDeclaration(key, decls)?.family ?? key
  }

  /** 展示名：宿主声明了 label 的字体在输入框里显示 label，写入模板的始终是族名 */
  const toDisplayName = (family?: string): string => {
    const key = canonicalOf(family)
    if (!key) return ''
    return findFontOption(catalog, key)?.label ?? key
  }
  /** 当前值不在声明字体内时（如导入旧模板）保留一行提示，避免误以为被清掉 */
  const unknownFamily = (): string => {
    const raw = opts.value?.trim()
    if (!raw) return ''
    const key = canonicalOf(raw)
    return findFontOption(catalog, key) ? '' : raw
  }

  const rows = (query: string): FontRow[] => {
    const current = canonicalOf(opts.value)
    const make = (kind: FontRowKind, key: string, label: string, value?: string): FontRow => ({
      kind, key, label, value,
      // 提示行不参与选中态：它们不可提交，标成 selected 会误导读屏
      selected: (kind === 'clear' || kind === 'font') && (value ?? '') === current,
    })
    const typed = query.trim()
    // 展开后未输入：清除行 + 空清单/未知旧值提示 + 全部已声明字体
    if (!typed) {
      const out: FontRow[] = [make('clear', '__clear__', placeholder)]
      // 空清单：模板与宿主都没给字体，只剩清除行与不可提交空态；不阻断旧模板编辑
      if (!catalog.length) {
        out.push(make('emptyCatalog', '__empty__', trG( 'fontSelect.emptyCatalog')))
        return out
      }
      const unknown = unknownFamily()
      if (unknown) out.push(make('notDeclared', '__unknown__', trG( 'fontSelect.notDeclared', { v0: unknown })))
      for (const font of catalog) out.push(make('font', font.family, fontOptionLabel(font), font.family))
      return out
    }
    // 过滤时不展示清除行与未知行：候选只有已声明字体，清单外字符串永不成为可提交行
    if (!catalog.length) return [make('emptyCatalog', '__empty__', trG( 'fontSelect.emptyCatalog'))]
    const matched = filterFontOptions(catalog, typed)
      .map(font => make('font', font.family, fontOptionLabel(font), font.family))
    // 一条都没命中：只给不可提交提示，不再提供「使用「xxx」」的自由录入
    if (!matched.length) return [make('noMatch', '__noMatch__', trG( 'fontSelect.noMatch'))]
    return matched
  }

  const wrap = document.createElement('div')
  wrap.className = 'font-select'
  const input = document.createElement('input')
  input.className = 'pd-input font-select-input'
  input.dataset.focusKey = `font-select:${opts.id}`
  input.type = 'text'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-controls', listId)
  input.autocomplete = 'off'
  input.placeholder = placeholder
  input.disabled = !!opts.disabled
  input.value = toDisplayName(opts.value)

  const list = document.createElement('ul')
  list.id = listId
  list.className = 'font-select-list'
  list.setAttribute('role', 'listbox')

  // 展开态：优先从 ShellState 恢复（外壳整体重绘后不闪断）
  const saved = opts.state.fontOpen?.id === opts.id ? opts.state.fontOpen : null
  const st = {
    open: !!saved && !opts.disabled,
    query: saved?.query ?? '',
    highlighted: saved?.highlighted ?? -1,
  }
  if (st.open) input.value = st.query

  const persist = () => {
    opts.state.fontOpen = st.open ? { id: opts.id, query: st.query, highlighted: st.highlighted } : null
  }
  persist()

  const currentRowIndex = (): number => {
    const current = (opts.value ?? '').trim()
    return rows(st.query).findIndex(row => isCommittable(row) && (row.value ?? '') === current)
  }

  /** 列表已脱离文档流，这里只判「朝上还是朝下」，避免长清单贴底被截断 */
  const applyPlacement = () => {
    const trigger = input.getBoundingClientRect()
    const boundary = measureBoundary(input)
    list.classList.toggle('is-up', resolveOverlayPlacement({
      triggerTop: trigger.top,
      triggerBottom: trigger.bottom,
      overlayHeight: list.getBoundingClientRect().height,
      boundaryTop: boundary.top,
      boundaryBottom: boundary.bottom,
    }) === 'up')
  }

  const paintList = () => {
    // Vue 3 轨的 `v-if="open"`：收起时列表节点整体不存在（不只是 hidden），DOM 签名才对得上
    if (!st.open) {
      if (list.isConnected) list.remove()
      input.setAttribute('aria-expanded', 'false')
      input.setAttribute('aria-activedescendant', '')
      return
    }
    if (!list.isConnected) wrap.appendChild(list)
    const items = rows(st.query)
    list.replaceChildren(...items.map((row, index) => {
      const committable = isCommittable(row)
      const li = document.createElement('li')
      li.id = `${listId}-${index}`
      li.className = 'font-select-option'
        + (index === st.highlighted && committable ? ' is-active' : '')
        + (committable ? '' : ' is-muted')
      li.setAttribute('role', 'option')
      li.setAttribute('aria-selected', String(row.selected))
      // 提示行：标记不可选中，点击只拦默认行为、不提交，避免清单外值或误清空
      if (!committable) li.setAttribute('aria-disabled', 'true')
      li.textContent = row.label
      // mousedown + preventDefault：先于 blur 触发，避免收起动作吃掉点击
      li.addEventListener('mousedown', (ev) => {
        ev.preventDefault()
        if (committable) pick(row)
      })
      return li
    }))
    input.setAttribute('aria-expanded', 'true')
    const activeRow = st.highlighted >= 0 ? items[st.highlighted] : undefined
    input.setAttribute('aria-activedescendant',
      activeRow && isCommittable(activeRow) ? `${listId}-${st.highlighted}` : '')
    applyPlacement()
  }

  const onOpen = () => {
    // 禁用态（格式栏无可用目标）不展开：canvas 由 :disabled 天然挡住 focus，这里显式兜住
    if (st.open || opts.disabled) return
    st.open = true
    st.query = ''
    st.highlighted = currentRowIndex()
    persist()
    paintList()
  }
  /** 点击输入框只负责重新展开（Esc 收起后再次点开），不改动已输入内容 */
  const onClick = () => {
    if (st.open) return
    onOpen()
  }
  const onInput = () => {
    st.open = true
    st.query = input.value
    // 高亮只落在可提交行：无命中/空清单时停在 -1，Enter 不会有任何提交
    st.highlighted = rows(st.query).findIndex(isCommittable)
    persist()
    paintList()
  }
  const move = (delta: number) => {
    if (!st.open) {
      onOpen()
      return
    }
    const items = rows(st.query)
    if (!items.length) return
    // 跳过不可提交提示行；到边界停在原地（与既有 clamp 行为一致，不回绕）
    for (let i = st.highlighted + delta; i >= 0 && i < items.length; i += delta) {
      if (!isCommittable(items[i]!)) continue
      st.highlighted = i
      persist()
      paintList()
      const el = list.children[i] as HTMLElement | undefined
      el?.scrollIntoView?.({ block: 'nearest' })
      return
    }
  }
  const onEnter = () => {
    if (!st.open) return
    const row = rows(st.query)[st.highlighted]
    // 只在可提交行（已声明字体 / 清除行）上生效；提示行不提交、不改写值
    if (row && isCommittable(row)) pick(row)
  }
  const pick = (row: FontRow) => {
    st.open = false
    st.query = ''
    st.highlighted = -1
    persist()
    input.value = toDisplayName(row.value)
    paintList()
    opts.onChange(row.value)
  }
  const onCancel = () => {
    if (!st.open) return
    st.open = false
    st.query = ''
    st.highlighted = -1
    persist()
    input.value = toDisplayName(opts.value)
    paintList()
  }

  input.addEventListener('focus', onOpen)
  input.addEventListener('click', onClick)
  input.addEventListener('input', onInput)
  input.addEventListener('blur', onCancel)
  input.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    else if (e.key === 'Enter') { e.preventDefault(); onEnter() }
    else if (e.key === 'Escape') { e.preventDefault(); onCancel() }
  })

  wrap.append(input)
  paintList()
  // 重绘后处于展开态：把焦点与光标交还给输入框（输入内容即过滤词）
  if (st.open) {
    input.focus()
    input.setSelectionRange(st.query.length, st.query.length)
  }
  return wrap
}
