# 嵌套图层编辑 P1：交互收敛实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在已交付的子布局浮层（P0）之上，把「作用域」做成一套可感知、可操作的交互：属性台作用域横幅、图层树自动展开/定位、Esc 层序、Enter 下钻、Tab 同层轮换、焦点管理与关闭恢复。

**Architecture:** 作用域的唯一真源仍是 `print-designer` 私有的 `cellCanvasPath: ElementPath`，选中态仍是 `DesignerStore.nestedSelection: ElementPath`。本阶段不引入新状态层，只补齐两者与三块视图（图层树 / 浮层 / 属性台）之间的同步和键盘/焦点语义。属性台通过 `ShellCtx.scopePath` 只读感知浮层作用域；所有路径运算复用 `@worm-print-platform/core` 的 `element-path.ts` 工具。

**Tech Stack:** TypeScript strict、原生 Custom Elements + Shadow DOM、happy-dom + Vitest、core 单位系统（mm/pt）。

---

## Review focus（评审先行）

以下裁定是本计划里最容易有分歧的地方，执行前先评审：

1. **Backspace 双语义**：设计表同时有「Esc / Backspace 上行」与「Delete / Backspace 删除」。裁定为：当前选中就是作用域自身（或无选中）时 Backspace 上行/关闭；选中了作用域内更深的对象时 Backspace 删除该对象（可撤销）。Delete 永远删除。
2. **Tab 双语义**：有嵌套选中时 Tab/Shift+Tab 在同层兄弟间轮换并回绕；没有选中时 Tab 只做浮层内焦点循环，不选中任何对象。
3. **Esc 层序**：浮层打开时 Esc 先被浮层消费（上行一层），根层才关闭；关闭后不再触发主画布的全局 Esc。
4. **焦点恢复**：关闭浮层后优先把焦点还给打开前的触发元素；触发元素不可聚焦（普通 div）时还给 `<print-designer>` 宿主。
5. **关闭恢复选中**：打开浮层前的 `selectedIds` / `nestedSelection` / `tableSelection` 在关闭时原样恢复。
6. **基线未提交改动**：当前工作区已有 P0 子布局浮层的未提交改动（见下方 Global Constraints），P1 的每个提交必须只包含本任务文件。

---

## Global Constraints

- 回复、提交信息、代码注释一律简体中文。
- 单位铁律：模板数据与输出纸面禁止 `px`；位置/尺寸用 `mm`，字号/边框用 `pt`。本阶段只做交互，不改模板几何。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主；本计划只在 `packages/canvas` 与 `packages/core`（样式/语言包）内改动。
- 禁止手改派生产物：样式只改 `packages/core/src/styles/designer.css`，然后跑 `npm run styles -w @worm-print-platform/canvas`；不得直接编辑 `packages/canvas/src/styles/designer.css`。
- 界面文案必须走 `@worm-print-platform/core/i18n`：新增键同时补 `shell-zh.ts`、`shell-en.ts`、`shell-th.ts` 与 `locale-keys.json`。
- 分支：直接在 `master` 上开发（AGENTS.md 默认策略）。
- **基线注意**：执行开始时 `git status` 显示以下文件已有未提交的 P0 改动，属于用户在途工作，不得回退、覆盖或混入 P1 提交：
  `packages/canvas/src/print-designer.ts`、`packages/canvas/src/shell/cell-canvas.ts`、`packages/canvas/src/shell/controls.ts`、`packages/canvas/src/shell/panels.ts`、`packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`、`packages/core/src/i18n/{locale-keys.json,messages/shell-{zh,en,th}.ts}`、`packages/core/src/styles/designer.css`。
  开工前先与用户确认：先提交 P0 基线，还是在同一工作区继续叠加（提交时按文件精确 `git add`）。
- 验收前加载 `.agents/skills/worm-print-acceptance/SKILL.md`，按其矩阵执行。
- 行号以当前基线为准，编辑时以内容定位；P0 未提交改动会让行号漂移。

---

## 文件结构总览

| 文件 | 责任 |
| --- | --- |
| `packages/canvas/src/shell/property-panel.ts` | 属性台顶部作用域横幅 |
| `packages/canvas/src/shell/cell-canvas.ts` | 作用域路径可读标签 `scopePathLabel` |
| `packages/canvas/src/shell/panels.ts` | 导出 `layerLabel`；图层行当前项标记 `data-layer-current` |
| `packages/canvas/src/shell/controls.ts` | `ShellCtx.scopePath` 只读字段 |
| `packages/canvas/src/print-designer.ts` | ctx 注入、Esc/Backspace/Enter/Tab、焦点与选中快照、图层树同步 |
| `packages/canvas/src/core/store.ts` | 选中态快照/恢复 |
| `packages/core/src/i18n/messages/shell-*.ts`、`locale-keys.json` | 新增文案键 |
| `packages/core/src/styles/designer.css` | `.prop-scope*` 样式（源文件） |
| `packages/canvas/src/shell/__tests__/nested-scope.spec.ts` | 本阶段全部回归用例 |

---

## Task 1: 属性台作用域横幅（含返回上一层）

**Files:**
- Modify: `packages/canvas/src/shell/controls.ts`（`ShellCtx`，约 47–75 行）
- Modify: `packages/canvas/src/print-designer.ts`（`private get ctx()`，约 952–987 行；动作分发约 1396–1399 行；新增 `goUpScope` 靠近 `openCellCanvas` 约 1456 行）
- Modify: `packages/canvas/src/shell/panels.ts`（约 216 行，`layerLabel` 加 `export`）
- Modify: `packages/canvas/src/shell/cell-canvas.ts`（`buildBreadcrumbs` 之后，约 190 行）
- Modify: `packages/canvas/src/shell/property-panel.ts`（`renderPropertyPanel`，约 907–970 行）
- Modify: `packages/core/src/i18n/messages/shell-zh.ts` / `shell-en.ts` / `shell-th.ts` / `locale-keys.json`
- Modify: `packages/core/src/styles/designer.css`（`.prop-head` 规则附近）
- Test: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`（新建）

**Interfaces:**
- `ShellCtx.scopePath?: ElementPath | null`：浮层当前作用域，由 `print-designer` 注入，缺省未打开。
- `export function layerLabel(layer: RuntimeElement, ctx: ShellCtx): string`（panels.ts）
- `export function scopePathLabel(ctx: ShellCtx, path: ElementPath): string`（cell-canvas.ts）
- 新动作 `cell-canvas-up`：`fire('cell-canvas-up')` → `goUpScope()`。
- `private goUpScope(): boolean`：上行了返回 `true`；已在根层返回 `false`。

**Steps:**
- [ ] 写失败测试：挂载设计器，创建区块 `cell` + 子元素 `text`，双击区块打开浮层；用 `store.setNestedSelection({ rootId: cell.id, steps: [{ relation: 'children', id: child.id }] })` 选中子元素并等一帧；断言 `.prop-scope` 存在、`aria-live="polite"`、`.prop-scope-path` 文本同时包含单元格文案与子元素文案；断言 `.prop-scope-up` 存在。
- [ ] 运行 `npm test -w @worm-print-platform/canvas -- nested-scope` 确认失败。
- [ ] `panels.ts` 把 `function layerLabel` 改为 `export function layerLabel`。
- [ ] `cell-canvas.ts` 新增：
  ```ts
  /** 作用域路径的可读标签：面包屑覆盖容器/表格/单元格，末级叶子再补元素名 */
  export function scopePathLabel(ctx: ShellCtx, path: ElementPath): string {
    const target = ctx.store.resolvePath(path)?.element
    const last = path.steps[path.steps.length - 1]
    if (path.steps.length === 0) {
      const type = elementTypeOf(target)
      return isContainerType(type)
        ? tr(ctx, type === 'div' ? 'elementDefinitions.k569' : 'elementDefinitions.k570')
        : tableLabel(ctx, target)
    }
    const labels = buildBreadcrumbs(ctx, path, false).map((item) => item.label)
    if (target && last?.relation === 'children' && !isContainerType(elementTypeOf(target))) {
      labels.push(layerLabel(target, ctx))
    }
    return labels.join(' › ')
  }
  ```
  同时在文件头补 `import { layerLabel } from './panels.js'`（`panels.ts` 不反向依赖 `cell-canvas.ts`，无循环）。
- [ ] `controls.ts` 的 `ShellCtx` 增加 `scopePath?: ElementPath | null`（已 import 的类型复用）；`print-designer.ts` 的 ctx getter 增加 `scopePath: this.cellCanvasPath`。
- [ ] `property-panel.ts` 在 `.prop-head` 之后、`.prop-tabs` 之前插入横幅（折叠态不渲染）：
  ```ts
  const scopePath = s.nestedSelection ?? ctx.scopePath ?? null
  const scopeLabel = scopePath ? scopePathLabel(ctx, scopePath) : ''
  ...
  scopePath && !st.propCollapsed
    ? h('div', { class: 'prop-scope', dataset: { propScope: '' }, 'aria-live': 'polite' }, [
        h('span', { class: 'prop-scope-tag', text: tr(ctx, 'propertyPanel.k362') }),
        h('span', { class: 'prop-scope-path', title: scopeLabel, text: scopeLabel }),
        ctx.scopePath
          ? h('button', {
              type: 'button', class: 'prop-scope-up',
              title: tr(ctx, 'propertyPanel.k363'), 'aria-label': tr(ctx, 'propertyPanel.k363'),
              text: '↑', onClick: () => ctx.fire('cell-canvas-up'),
            })
          : '',
      ].filter(Boolean))
    : ''
  ```
- [ ] `print-designer.ts` 新增并接线：
  ```ts
  /** 浮层作用域上行一层：先收回到作用域自身，再逐级弹出末步；根层返回 false 交给关闭逻辑 */
  private goUpScope(): boolean {
    const path = this.cellCanvasPath
    if (!path) return false
    if (path.steps.length === 0) return false
    const next: ElementPath = { rootId: path.rootId, steps: path.steps.slice(0, -1) }
    this.cellCanvasPath = next
    this.store.setNestedSelection(next)
    this.repaint()
    return true
  }
  ```
  动作分发增加 `case 'cell-canvas-up': if (!this.goUpScope()) this.closeCellCanvas(); break`。
- [ ] i18n 新增（zh / en / th 同步，`locale-keys.json` 同步）：
  - `propertyPanel.k362`：作用域 / Scope / ขอบเขต
  - `propertyPanel.k363`：返回上一层 / Go up one level / ขึ้นหนึ่งระดับ
- [ ] `packages/core/src/styles/designer.css` 在 `.prop-head` 规则后追加：
  ```css
  .prop-scope{display:flex;align-items:center;gap:6px;padding:6px 12px;border-bottom:1px solid var(--pd-border-soft,#e9ecf2);background:var(--pd-accent-soft,rgba(22,93,255,.06));font-size:11px;color:var(--pd-text-muted,#8b909c);flex-shrink:0}
  .prop-scope-tag{flex:none;padding:1px 6px;border-radius:999px;background:var(--pd-accent,#165DFF);color:#fff;font-size:10px;line-height:16px}
  .prop-scope-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--pd-text,#2a2e37)}
  .prop-scope-up{flex:none;width:20px;height:20px;padding:0;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--pd-text-muted,#8b909c);cursor:pointer;line-height:1}
  .prop-scope-up:hover{color:var(--pd-accent,#165DFF);background:var(--pd-accent-soft,rgba(22,93,255,.09))}
  ```
- [ ] 追加测试：点击 `.prop-scope-up` 后等一帧，断言 `.prop-scope-path` 文本不再包含子元素文案（已回到单元格/表格层）。
- [ ] `npm test -w @worm-print-platform/canvas -- nested-scope` 全绿；`npm run typecheck -w @worm-print-platform/canvas` 通过。
- [ ] 提交（只 add 本任务文件）：`feat(canvas): 属性台增加嵌套作用域横幅`

---

## Task 2: 图层树自动展开并定位当前嵌套层

**Files:**
- Modify: `packages/canvas/src/shell/panels.ts`（`layersPane` 的 `renderNode`，约 250–285 行）
- Modify: `packages/canvas/src/print-designer.ts`（`paintInternal` 渲染左栏前后，约 1020–1045 行；新增私有方法）
- Test: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`

**Interfaces:**
- `private expandLayerAncestors(path: ElementPath): void`：把路径上每一级前缀的 `elementPathKey` 加入 `this.state.expandedLayerPaths`。
- 图层行：当前项（有嵌套选中时为嵌套路径行，否则根选中行）带 `data-layer-current=""`。
- `private lastLayerScrollKey: string | null`：同一路径只滚动一次，避免拖拽时反复抢滚动。

**Steps:**
- [ ] 写失败测试：打开区块浮层后断言 `state.expandedLayerPaths` 含根与单元格前缀键，且图层面板存在 `[data-layer-current]`；切换嵌套选中到另一个子元素后再断言标记移动到对应行。
- [ ] 运行测试确认失败。
- [ ] `panels.ts` `renderNode` 中，在 `const isActive = ...` 之后：
  ```ts
  // 当前项标记：有嵌套选中时只看嵌套路径，否则看根选中；供滚动定位与测试使用
  const isCurrent = nestedKey ? nestedKey === key : depth === 0 && s.selectedIds.has(node.path.rootId)
  ...
  if (isCurrent) dataset.layerCurrent = ''
  ```
- [ ] `print-designer.ts` `paintInternal` 中，渲染左栏之前：
  ```ts
  const scope = this.store.nestedSelection ?? this.cellCanvasPath
  if (scope) this.expandLayerAncestors(scope)
  ```
  渲染完成之后（`renderStatusBar` 之后即可）：
  ```ts
  if (scope) {
    const key = elementPathKey(scope)
    if (key !== this.lastLayerScrollKey) {
      this.lastLayerScrollKey = key
      const row = shell.querySelector<HTMLElement>('[data-layer-current]')
      if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
    }
  } else this.lastLayerScrollKey = null
  ```
- [ ] 新增方法：
  ```ts
  /** 把作用域路径的每一级前缀都展开到图层面板（缺省展开集为全部折叠） */
  private expandLayerAncestors(path: ElementPath): void {
    const expanded = this.state.expandedLayerPaths ?? (this.state.expandedLayerPaths = new Set())
    for (let i = 0; i <= path.steps.length; i++) {
      expanded.add(elementPathKey({ rootId: path.rootId, steps: path.steps.slice(0, i) }))
    }
  }
  ```
- [ ] 测试全绿。
- [ ] 提交：`feat(canvas): 图层树同步展开并定位当前嵌套层`

---

## Task 3: 键盘层序与同层轮换（Esc / Backspace / Enter / Tab）

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`onGlobalKeydown`，约 2439–2475 行；`openCellCanvas`，约 1456 行）
- Test: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`

**Interfaces:**
- `private enterScope(path: ElementPath): void`：下钻到指定容器，不做选中重置、不覆盖关闭快照。
- `private cycleNestedSibling(direction: 1 | -1): void`：同层兄弟轮换，边界回绕。
- `sameElementPath(a, b)`、`resolveElementPathAddress(template, path)` 从 `@worm-print-platform/core` 导入。

**Steps:**
- [ ] 写失败测试（打开浮层后向 document 派发 `new KeyboardEvent('keydown', { key, bubbles: true })`）：
  - Esc 从单元格作用域上行到表格根（横幅变化、浮层仍在），再按 Esc 关闭浮层。
  - Enter：嵌套选中一个容器子元素后按下，断言 `store.nestedSelection` 等于该容器路径，且横幅路径以其为末段。
  - Tab / Shift+Tab：单元格内两个子元素，选中第一个后 Tab → 第二个，再 Tab → 回绕第一个，Shift+Tab → 回第二个。
  - Backspace：选中作用域自身时上行；选中子元素时删除该子元素（子元素数组长度减少 1）。
- [ ] 运行测试确认失败。
- [ ] `print-designer.ts` 顶部 import 增加 `resolveElementPathAddress`、`sameElementPath`。
- [ ] Esc 分支替换为：
  ```ts
  if (e.key === 'Escape' && (this.cellCanvasPath || this.cellPickerPath)) {
    e.preventDefault()
    if (!this.goUpScope()) this.closeCellCanvas()
    return
  }
  ```
- [ ] 在 Delete/Backspace 删除块之前插入：
  ```ts
  // 浮层内 Backspace 双语义：选中就是作用域自身（或无选中）时上行；选中更深对象时走删除
  if (e.key === 'Backspace' && this.cellCanvasPath
    && (!s.nestedSelection || sameElementPath(s.nestedSelection, this.cellCanvasPath))) {
    e.preventDefault()
    if (!this.goUpScope()) this.closeCellCanvas()
    return
  }
  ```
- [ ] 在方向键块之前插入 Enter / Tab：
  ```ts
  if (this.cellCanvasPath && e.key === 'Enter' && s.nestedSelection) {
    const el = s.resolveSelection()?.element
    const type = String(el?.printElementType?.type ?? '')
    if (el && !el.options.locked && (type === 'div' || type === 'cell')) {
      e.preventDefault()
      this.enterScope(s.nestedSelection)
      return
    }
  }
  if (this.cellCanvasPath && e.key === 'Tab') {
    e.preventDefault()
    if (s.nestedSelection) this.cycleNestedSibling(e.shiftKey ? -1 : 1)
    else this.trapOverlayTab(e.shiftKey ? -1 : 1)
    return
  }
  ```
- [ ] 新增方法：
  ```ts
  /** 浮层内下钻：作用域换成容器路径，选中同步到该容器（不重置关闭快照） */
  private enterScope(path: ElementPath): void {
    this.cellCanvasPath = path
    this.store.setNestedSelection(path)
    this.repaint()
  }

  /** Tab 同层轮换：以 core 的路径地址工具找兄弟列表，首尾回绕 */
  private cycleNestedSibling(direction: 1 | -1): void {
    const path = this.store.nestedSelection
    if (!path) return
    const address = resolveElementPathAddress({ elements: this.store.elements }, path)
    if (!address || address.siblings.length === 0) return
    const next = address.siblings[(address.index + direction + address.siblings.length) % address.siblings.length]!
    this.store.setNestedSelection({
      rootId: path.rootId,
      steps: [...path.steps.slice(0, -1), { relation: 'children', id: next.id }],
    })
    this.repaint()
  }
  ```
- [ ] 同文件新增焦点循环骨架（Task 4 完善）：
  ```ts
  /** 无嵌套选中时 Tab 只在浮层内循环：焦点保持在浮层可聚焦控件之间 */
  private trapOverlayTab(direction: 1 | -1): void {
    const overlay = this.root.querySelector<HTMLElement>('.cell-canvas-overlay')
    if (!overlay) return
    const focusables = [...overlay.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    if (focusables.length === 0) return
    const inside = this.root.activeElement
    const index = focusables.indexOf(inside as HTMLElement)
    const next = index < 0 ? 0 : (index + direction + focusables.length) % focusables.length
    focusables[next]!.focus()
  }
  ```
- [ ] 测试全绿。
- [ ] 提交：`feat(canvas): 小画布键盘层序与同层轮换`

---

## Task 4: 焦点管理与关闭恢复（选中 + 焦点）

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`openCellCanvas` / `openCellPicker` / `closeCellCanvas` 约 1456–1476 行；`paintInternal` 浮层渲染之后约 1044–1052 行；字段区约 244 行）
- Modify: `packages/canvas/src/core/store.ts`（`resetSelection` 附近，约 313 行）
- Modify: `packages/canvas/src/shell/cell-canvas.ts`（对话框 section 增加 `tabIndex: -1`，约 312 / 394 行两处）
- Test: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`

**Interfaces:**
- `store.captureSelectionState(): SelectionSnapshot`，`store.restoreSelectionState(snap: SelectionSnapshot): void`
  ```ts
  export interface SelectionSnapshot {
    ids: Set<string>
    nested: ElementPath | null
    table: TableSelection | null
  }
  ```
- `private scopeReturnFocus: HTMLElement | null`
- `private scopeFocusPending: boolean`

**Steps:**
- [ ] 写失败测试：
  - 先 `store.selectOne(另一个顶层元素)`，双击区块打开浮层，根层 Esc 关闭后断言该元素仍选中（`selectedIds`）。
  - 打开后断言浮层对话框（`[role="dialog"]`）获得焦点（`root.activeElement` 是该 section）；关闭后断言 `document.activeElement` 回到 `<print-designer>` 宿主（触发元素是普通 div 时的回落）。
- [ ] 运行测试确认失败。
- [ ] `store.ts`：
  ```ts
  /** 浮层打开前的选中快照：关闭浮层时原样恢复（含嵌套路径与表格块选） */
  captureSelectionState(): SelectionSnapshot {
    return { ids: new Set(this.selectedIds), nested: this.nestedSelection, table: this.tableSelection }
  }
  restoreSelectionState(snap: SelectionSnapshot): void {
    this.selectedIds = new Set(snap.ids)
    this.nestedSelection = snap.nested
    this.tableSelection = snap.table
    this.onSelectionChanged?.()
    this.emit(false)
  }
  ```
  （`SelectionSnapshot` 与 `TableSelection` 同处导出，或复用已有类型定义位置。）
- [ ] `print-designer.ts` 字段：
  ```ts
  private scopeReturnFocus: HTMLElement | null = null
  private scopeFocusPending = false
  private scopeSelectionReturn: SelectionSnapshot | null = null
  ```
- [ ] `openCellCanvas` / `openCellPicker` 在 `resetSelection()` 之前快照，并记录焦点：
  ```ts
  this.scopeSelectionReturn = this.store.captureSelectionState()
  this.scopeReturnFocus = (this.root.activeElement as HTMLElement | null) ?? null
  ...
  this.scopeFocusPending = true
  ```
- [ ] `closeCellCanvas`：
  ```ts
  if (!this.cellCanvasPath && !this.cellPickerPath) return
  this.cellCanvasPath = null
  this.cellPickerPath = null
  const snap = this.scopeSelectionReturn
  this.scopeSelectionReturn = null
  if (snap) this.store.restoreSelectionState(snap)
  const target = this.scopeReturnFocus
  this.scopeReturnFocus = null
  this.repaint()
  if (target && target.isConnected) target.focus()
  else this.focus()
  ```
- [ ] `paintInternal` 渲染浮层之后：
  ```ts
  if (this.scopeFocusPending) {
    this.scopeFocusPending = false
    shell.querySelector<HTMLElement>('.cell-canvas-overlay [role="dialog"]')?.focus()
  }
  ```
- [ ] `cell-canvas.ts` 两处 `h('section', { class: 'pd-dialog cell-canvas-dialog', role: 'dialog', ... })` 增加 `tabIndex: -1`。
- [ ] 测试全绿。
- [ ] 提交：`feat(canvas): 小画布焦点管理与关闭恢复`

---

## Task 5: 验收、回归与记录

**Files:**
- Verify only；必要时小修上四个任务的遗漏。
- Modify: `.memory/`（按 AGENTS.md 第八节追加 decisions 并重建索引）

**Steps:**
- [ ] 加载 `.agents/skills/worm-print-acceptance/SKILL.md`，按变更面（设计器交互 + i18n + 样式派生）执行。
- [ ] `npm test -w @worm-print-platform/canvas`（脚本会先跑 `styles` 派生，确保没有手改派生产物）。
- [ ] `npm run typecheck -w @worm-print-platform/canvas`。
- [ ] `npm test -w @worm-print-platform/core`（含 i18n 键位校验）。
- [ ] 真实浏览器人工验收（happy-dom 之外）：打开区块浮层 → 点选子元素 → 属性台横幅 → Esc 逐级上行 → 关闭后选中与焦点恢复 → 图层树自动展开定位。
- [ ] `git diff --stat` 复核：提交中不含 P0 基线与无关文件。
- [ ] 记忆：追加 P1 的关键裁定（Backspace/Tab 双语义、Esc 层序、快照恢复），运行 `npm run memory:index`，会话结束前 `npm run memory:check`。
- [ ] 提交：`docs(memory): 记录嵌套作用域 P1 交互裁定`

---

## Self-Review

- 覆盖设计文档 P1 验收项：作用域同步（Task 1/2）、Esc 层序（Task 3）、锁定（Enter 下钻与删除沿用既有 locked 检查）、失效关闭（P0 已有，Task 4 恢复逻辑对路径失效做了 `resolvePath` 前置判断）、焦点管理（Task 4）。
- 无占位符：每个任务都有可运行命令、精确文件与断言。
- 类型一致：`ElementPath`、`SelectionSnapshot`、`ShellCtx.scopePath` 在任务间一致引用。
- 不引入新依赖；不修改渲染/分页/PDF 链路，无需 `test:pagination` / `export:lab`。
