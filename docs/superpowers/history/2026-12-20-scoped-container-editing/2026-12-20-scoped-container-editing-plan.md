# 独立作用域舞台：嵌套容器逐层编辑实施计划

> **REQUIRED SUB-SKILL:** Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将嵌套容器编辑从“整页就地下钻”改为“独立作用域舞台、逐层只编辑直接子节点”，同时保留普通单元格双击表达式编辑器与整页既有交互。

**Architecture:** 以 `ElementPath` 与 `drillPath`（当前作用域路径）为唯一状态基础。`packages/core` 提供纯路径/直接子节点/作用域有效性查询；`packages/canvas` 的 `DesignerStore` 提供作用域内容盒与自动高度量测；`shell/scope-stage.ts` 渲染独立舞台与顶部栏；`print-designer.ts` 管理入口快照、作用域栈、导航、键盘、适配缩放与拖拽缩放；属性台与图层树统一使用 `scopePath` + `isDirectChildElementPath` 守卫。

**Tech Stack:** TypeScript strict、纯 TS core、原生 Custom Elements + Shadow DOM、Vitest + happy-dom、Playwright（真实 Chrome 视觉验收）、npm workspaces。

**Spec:** `docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md`

## Global Constraints

- 全程简体中文；禁止使用结构化 `question` 工具，确需向用户确认时用纯文本编号提问。
- 文件 UTF-8 无 BOM，单次写入不超过 500 行；不写 TBD、占位实现或空泛步骤。
- 单位铁律：模板数据与纸面几何只用 `mm`，字号/边框只用 `pt`；CSS px 仅用于设计器 DOM 量测，写回前必须经 `packages/core/src/unit-system.ts` 换算。禁止向 `options` 写 `px` 或百分比。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主；跨包只走 `package.json` 的 `exports` 子路径；`core`（除 `/browser`）与 `plugin-kit` 禁止引入 Vue/React/Lit；`canvas` 仅 `src/vue3/*` 可 import `vue`。
- 单一真源：样式只改 `packages/core/src/styles/designer.css` 后运行 `npm run styles -w @worm-print-platform/canvas`；不手改派生产物 `packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts`、各包 `dist/`。文案走 `packages/core/src/i18n`，同时补齐 zh/en/th 与 `locale-keys.json`，禁止硬编码中英文。
- 安全与同构：禁止 `eval`、`new Function` 与未净化 HTML 注入；不修改模板 JSON 契约、渲染/分页/导出算法。
- 当前 worktree 存在在途未提交改动（含 `print-designer.ts` 普通单元格双击修复 `enterTableCellScope`、`expression-dblclick.spec.ts` 等）。不得回退、覆盖或混入无关改动；每个任务提交前先与用户确认在途改动归属，并对在途文件用 `git add -p` 只暂存本任务 hunk（或等用户提交基线后再执行 commit 步骤）。
- 验收必须运行 `npm run test:table-compat` 与 `npm run build`；不涉及 PDF/OFD/分页引擎，不需要 `export:lab`/`test:pagination`。真实浏览器验收不能由 happy-dom 测试替代。

## Review Focus

1. **普通单元格回归**：无 `children` 的普通单元格与合并从属格双击仍打开表达式编辑器，不进入作用域。
2. **作用域边界**：舞台激活后画布/图层树/属性台/键盘都只允许直接子节点；祖先、作用域自身、兄弟分支、更深层与动态预览副本均不能写入 `nestedSelection` 或改几何。
3. **入口/退出与历史**：根作用域返回直接退出整页，不把表格本体当作用域；退出恢复进入前页面缩放/滚动/选中；撤销、删除、加载模板后失效路径逐级回退，不保留悬空路径。
4. **单位与缩放**：舞台自适应不修改 `store.scale` 与模板几何；拖拽/缩放 px 经换算写回 mm；自动高度作用域按模型最小高度与自然高度的较大值，且手势期间不跳动。
5. **清理完整**：旧 `.tb-drill-zoom`、`drillZoomMode`、`applyDrillZoom`、旧 `.canvas-drill-*` 死代码与旧测试断言同步迁移，不留下可操作但无效果的入口。

---

### Task 1: Core 作用域路径查询与有效性回退

**Files:**
- Modify: `packages/core/src/designer/element-path.ts`
- Create: `packages/core/src/designer/__tests__/element-path-scope.spec.ts`

**Interfaces:**
- `parentElementPath(path: ElementPath): ElementPath | null`：弹出最后一步；根路径（`steps.length === 0`）返回 `null`。
- `isDirectChildElementPath(scope: ElementPath, candidate: ElementPath): boolean`：同 `rootId`、`candidate.steps.length === scope.steps.length + 1`、`isElementPathPrefix(scope, candidate)` 且最后一步 `relation === 'children'`。
- `appendChildElementPath(scope: ElementPath, childId: string): ElementPath`：返回 `{ rootId: scope.rootId, steps: [...scope.steps, { relation: 'children', id: childId }] }`。
- `resolveScopeDirectChildren<E>(template: TemplateInput<E>, scope: ElementPath): { element: E; path: ElementPath }[]`：作用域为元素时取 `options.children`，作用域为表格单元格（末步 `relation: 'cell'`）时取该 cell 的 `children`；忽略非数组与无 id 项；返回带追加路径的子节点列表。
- `resolveScopeTarget<E>(template: TemplateInput<E>, scope: ElementPath): { kind: 'element' | 'cell'; element?: E; cell?: Record<string, unknown> } | undefined`：末步为 `cell` 走 `resolveTableCellPath` 返回 `{ kind: 'cell', cell }`；否则走 `resolveElementPath` 返回 `{ kind: 'element', element }`。
- `resolveValidScopePath<E>(template: TemplateInput<E>, scope: ElementPath): ElementPath | null`：从完整路径开始逐级 `parentElementPath`，返回第一个 `resolveScopeTarget` 成功的路径；全部失效返回 `null`。

- [ ] **Step 1: 写失败测试** —— 新建 `element-path-scope.spec.ts`，覆盖：① 表格单元格作用域的直接子节点路径与 `options.children` 顺序一致；② `isDirectChildElementPath` 对自身、父级、孙级、其他 root、表格 `relation:'cell'` 步骤均返回 `false`；③ `parentElementPath` 对根路径返回 `null`；④ 删除子节点后 `resolveValidScopePath` 从失效路径回退到仍存在的祖先作用域，表格根路径不作为合法作用域目标；⑤ 空 `div`/`cell` 作用域返回空直接子节点数组。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/core -- element-path-scope`，确认新用例失败。
- [ ] **Step 3: 实现接口并导出** —— 在 `packages/core/src/designer/element-path.ts` 实现上述函数（复用现有 `resolveElementPath`、`resolveTableCellPath`、`isElementPathPrefix`，不引入 canvas 依赖）；确认 `packages/core/src/index.ts` 已有 `element-path` 通配导出，必要时补显式导出。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/core -- element-path-scope` 全绿。
- [ ] **Step 5: Commit** —— 仅 `git add packages/core/src/designer/element-path.ts packages/core/src/designer/__tests__/element-path-scope.spec.ts`（若改了 `packages/core/src/index.ts` 一并加入），提交信息 `feat(core): 增加作用域直接子节点与路径回退查询`。

---

### Task 2: Store 作用域内容盒、像素缩放与自动高度口径

**Files:**
- Modify: `packages/canvas/src/core/store.ts`
- Create: `packages/canvas/src/core/__tests__/scope-geometry.spec.ts`

**Interfaces:**
- `scopeDirectChildren(scope: ElementPath): RuntimeElement[]`：调用 core `resolveScopeDirectChildren` 返回当前作用域直接子节点。
- `scopeContentBox(scope: ElementPath): { width: number; height: number; padding: { top: number; right: number; bottom: number; left: number }; autoHeight: boolean } | null`：
  - 固定高度 `div`/`cell`：取元素自身 `width/height` 减 padding；`autoHeight` 为 `false`。
  - 表格单元格作用域：内容宽取 `cellFitWidthMm` 口径、内边距取 `resolveTableCellPadding`、模型高度下限取 `cellFitCapMm`；`autoHeight` 为 `true`。
  - 流式 `cell`（`childLayout === 'flow'` 且未显式固定高度）与 `height <= 0` 的继承哨兵：`autoHeight` 为 `true`，内容高度取 max(模型高度/行高下限, 直接子节点按 `resolveNestedDisplayBox` 的 `top + height` 最大值)。
  - 表格单元格内容高度同理取 max(行高下限, 子节点下边界)；空内容回落模型高度。
- `pxPerMmAtViewScale(scalePercent: number): number`（或等价复用 `unit-system` 的 `mmToPx`）：保持既有换算口径，供舞台拖拽/缩放与 drop 复用。

- [ ] **Step 1: 写失败测试** —— 新建 `scope-geometry.spec.ts`：① 固定 `div` 内容盒扣除四向 padding 且 `autoHeight=false`；② 表格单元格行高 20mm 且子元素下边界 30mm 时 `scopeContentBox.height` 为 30mm；③ 子元素未超出时取模型行高；④ 空容器回落模型高度；⑤ 直接子节点顺序与路径写回使用 `ElementPath` 不修改模板数据；⑥ `scopeContentBox` 不写入任何 `options`。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- scope-geometry`，确认失败。
- [ ] **Step 3: 实现 Store 方法** —— 复用现有 `resolveNestedDisplayBox`、`resolveContainerPadding`、`resolveTableCellPadding`、`cellFitWidthMm`、`cellFitCapMm` 与 `resolveInheritedNestedBox` 口径，避免重复自造公式；自然高度仅基于 mm 数据计算，不读取 DOM px。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- scope-geometry` 全绿。
- [ ] **Step 5: Commit** —— `git add packages/canvas/src/core/store.ts packages/canvas/src/core/__tests__/scope-geometry.spec.ts`，提交信息 `feat(canvas): 增加作用域内容盒与自动高度量测`。

---

### Task 3: 独立作用域舞台、顶部编辑栏与样式令牌

**Files:**
- Create: `packages/canvas/src/shell/scope-stage.ts`
- Delete: `packages/canvas/src/shell/drill-bar.ts`
- Modify: `packages/canvas/src/shell/canvas.ts`
- Modify: `packages/canvas/src/shell/elements.ts`
- Modify: `packages/canvas/src/shell/controls.ts`
- Modify: `packages/canvas/src/shell/toolbar.ts`
- Modify: `packages/canvas/src/shell/panels.ts`（仅页签禁用态/侧栏 scope 通知展示所需部分）
- Modify: `packages/core/src/styles/designer.css`（新增 `.scope-stage*`，移除旧 `.canvas-drill-*`/`.tb-drill-zoom` 样式）
- Regenerate: 运行 `npm run styles -w @worm-print-platform/canvas` 更新派生 `packages/canvas/src/styles/designer.css`
- Create: `packages/canvas/src/shell/__tests__/scope-stage.spec.ts`

**Interfaces:**
- `CanvasUI`：保留 `drillPath?: ElementPath | null` 作为当前作用域路径；新增 `scopeScale?: number`（舞台自适应缩放，0–1+，不写入 `store.scale`）与 `scopeNotice?: string | null`；移除 `drillZoomMode`。
- `ShellCtx`：新增 `scopePath?: ElementPath | null`（当前作用域）与 `scopeNotice?: string | null`；移除 `drillZoomMode`（保留 `fire('drill-open' | 'drill-up' | 'drill-close' | 'scope-notice')` 动作链）。
- `renderScopeStage(ctx: ShellCtx, ui: CanvasUI): El`：输出 `.scope-stage[data-scope-stage]`：
  - `.scope-edit-bar`：非根作用域显示「← 返回上级」按钮（`drill-up`）；任意作用域显示「退出编辑」按钮（`drill-close`）；面包屑按钮逐个 `drill-open` 对应祖先路径（页面项传 `null`）；当前作用域标签与逻辑尺寸摘要（mm，一位小数）。
  - `.scope-stage-note`：当前节点名称、逻辑尺寸 mm、提示文案「仅可调整本层直接子节点」。
  - `.scope-stage-viewport` > `.scope-stage-paper`（mm 尺寸按 `scopeContentBox`，内含点阵背景但不含整页纸张/页眉页脚/水印/标尺/参考线/页面级 guides）> 直接子节点渲染列表。
  - 每个直接子节点外层渲染 `.scope-child-box`（绝对定位，`data-element-path-key`、`data-scope-child`、`data-element-path`、`data-type`、`data-locked`），位置尺寸取 `store.resolveNestedDisplayBox(childPath)`，内部用 `renderDesignElement` 静态渲染（`hideHandles=true`、`hideSelection=true`、禁用内部交互）；直接子节点若含更深的 `children`，显示锁定预览标识与「下一层 N 项 · 进入后编辑」chip；动态/循环预览副本不带任何路径键。
  - 直接子节点选中态由 `.scope-child-box.is-selected` 与内部元素同步；选中直接子容器的拖拽/缩放手柄在舞台覆盖层产生（复用 `nested-resize-start` 动作，不改变 mm 几何口径）。
  - `.scope-notice`（`role="status"`）显示 `scopeNotice`。
- `renderDesignElement` 增加可选静态渲染开关（例如最后一个可选参数或 options 对象）：`staticPreview?: boolean` 时禁止派发 `element-mousedown`/`contextmenu`、不生成 resize handles、不给更深子级派发交互路径键，但保留 `data-element-path` 供调试；不改变现有调用方行为。
- `renderCanvasArea(ctx, ui)`：`ui.drillPath` 存在时直接返回 `renderScopeStage(ctx, ui)`，不渲染 `.hiprint-printPaper`、zones、watermark、ruler guide、manual guides、multi-select box；`drillPath` 为空时保持现有整页渲染分支。
- `renderToolbar`：作用域激活时隐藏或 `disabled` 整页缩放控件（`fit-window`/zoom out/zoom in/zoom 百分比/缩放跟随）与页面设置类入口；彻底移除 `.tb-drill-zoom` 与 `DRILL_ZOOM_MODES` 引用。
- `renderPageTabs`：`ctx.scopePath` 存在时为页签及增删/重命名/移动按钮加 `disabled` 与 `aria-disabled`，点击不触发页面切换。
- `showScopeNotice`（在 `print-designer.ts` 后续任务实现）：设置短时提示并自动清除；本任务先在 `ShellCtx`/`CanvasUI` 预留字段，由测试直接构造 ctx 验证展示。

- [ ] **Step 1: 写失败测试** —— 新建 `scope-stage.spec.ts`：挂载设计器并构造表格含 `children` 的单元格，双击进入作用域后断言：① `.canvas-area` 内无 `.hiprint-printPaper` 且存在 `.scope-stage`/`.scope-edit-bar`/`.scope-stage-note`/`.scope-child-box`；② 直接子节点均有 `data-element-path-key`，更深层节点为静态预览且无交互 pathKey；③ 顶部栏「返回上级」「退出编辑」与面包屑触发正确的 `drill-*` 事件；④ 舞台逻辑尺寸文本为 mm 且不出现 `px`；⑤ `ui.scopeScale` 只影响 `.scope-stage-paper` 的 `--scope-fit-scale`，不改变 `store.scale` 与模板几何；⑥ 工具栏无 `.tb-drill-zoom`，缩放/适应窗口控件在作用域内禁用；⑦ 页签在作用域内点击不切页；⑧ 锁定 chip 与 `scopeNotice` 渲染。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- scope-stage`，确认新用例失败。
- [ ] **Step 3: 实现舞台、静态渲染开关与样式** —— 新建 `scope-stage.ts`；改造 `canvas.ts` 分支；给 `elements.ts` 增加静态渲染开关；在 `packages/core/src/styles/designer.css` 使用既有 `--pd-*` 令牌编写 `.scope-stage*`（明暗主题、窄屏换行、无横向溢出、`prefers-reduced-motion` 不强依赖动画、`aria-live` 用于作用域摘要/通知），随后运行 `npm run styles -w @worm-print-platform/canvas` 生成派生 CSS。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- scope-stage` 全绿；`npm test -w @worm-print-platform/canvas -- i18n` 确认无缺键（旧 drillZoom 引用若导致断言失败，先保留旧键并在 Task 8 清理，或按 Task 8 同步补齐）。
- [ ] **Step 5: Commit** —— 精确暂存本任务文件（注意 `print-designer.ts` 若在途有改动则用 `git add -p` 或暂不提交该文件）：`scope-stage.ts`、`drill-bar.ts` 删除、`canvas.ts`、`elements.ts`、`controls.ts`、`toolbar.ts`、`panels.ts`、`packages/core/src/styles/designer.css`、派生 `packages/canvas/src/styles/designer.css`、`scope-stage.spec.ts`，提交信息 `feat(canvas): 增加独立作用域舞台与顶部编辑栏`。

---

### Task 4: PrintDesigner 作用域入口、退出快照、导航、键盘与适配缩放

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`
- Create: `packages/canvas/src/__tests__/scope-navigation.spec.ts`

**Interfaces / 行为:**
- 状态字段：
  - `private drillPath: ElementPath | null = null` 保持为当前作用域路径。
  - `private scopeRootPath: ElementPath | null = null` 记录本次进入编辑的根作用域（首次进入的路径；表格单元格根作用域即该 cell 路径）。
  - `private scopeEntry: { scale: number; scroll: { x: number; y: number }; selectedIds: string[]; activePageIndex: number } | null = null` 记录进入前整页上下文。
  - `private scopeFitScale = 1`（舞台适配比例）；移除 `drillZoomMode`、`read/writeDrillZoomMode`、`drillZoomStack`、`pendingDrillZoom`、`applyDrillZoom`。
- 入口校验 `canEnterScope(path): boolean`：目标存在且非锁定；末步 `cell` 时按 `isEnterableTableCellScope`（含 `children`，空 cell 也允许）；元素类型为 `div`/`cell`；普通单元格（无 `children`/合并从属）在顶层双击仍走 `dblEditCell`（不得改 `enterTableCellScope` 的普通单元格表达式分支）；表格本体不能作为作用域。失败时保持当前作用域并 `showScopeNotice`。
- `openDrillPath(path: ElementPath | null)`：
  - `path === null`：退出编辑（`closeDrill`）。
  - 首次进入（`drillPath === null`）：保存 `scopeEntry`（`store.scale`、`scrollPos`、`selectedIds`、`activePageIndex`），设 `scopeRootPath = path`。
  - 从整页进入/舞台内进入下一层：`drillPath = path`，`store.setNestedSelection(null)`（进入新作用域不预选节点），清理 marquee/flowDrag/drag，`repaint()`，下帧 `fitScopeStage()`。
  - 面包屑跳到当前作用域祖先（必须是 `isElementPathPrefix(path, drillPath)` 且仍可解析）：`drillPath = path`，清空 `nestedSelection`，不重写 `scopeEntry`；不允许跳到当前作用域之外。
- `closeDrill()`：若 `drillPath` 为空直接返回；恢复 `store.setScale(entry.scale)`、`scrollPos = {...entry.scroll}`，若原选中 id 当前仍存在则恢复选中，否则清空；切回原页 `activePageIndex`（若仍有效）；清空 `drillPath`、`scopeRootPath`、`scopeEntry`、`nestedSelection`、适配状态，`repaint()`。
- `goUpDrill()`：无作用域返回 `false`；若当前路径等于 `scopeRootPath`（`sameElementPath`）则调用 `closeDrill()` 返回 `true`（根作用域返回直接退出，不回到表格本体）；否则 `parent = parentElementPath(current)`，`drillPath = parent`，`store.setNestedSelection(current)`（在父作用域选中刚离开的直接子节点），刷新图层/属性台，`fitScopeStage()` 延后一帧。
- `clampToDrillLevel(path)`：无作用域返回 `null`；不在当前作用域前缀内返回 `null`；`path` 等于作用域自身或祖先返回 `null`；直接子节点（`isDirectChildElementPath`）返回自身；更深节点钳到 `steps.slice(0, scope.steps.length + 1)` 的首个直接子节点。`element-mousedown` 路径命中分支：钳后为 `null` 时清空当前直接子节点选中（视为点空白）；钳后直接子节点锁定只选中不拖拽/不进入/不弹表达式编辑器；舞台外的深层表格单元格命中不得进入表格内部编辑。
- 键盘（`onGlobalKeydown`）在作用域激活时：
  - `Esc`：若存在 `nestedSelection` 则 `setNestedSelection(null)` 并 `repaint()`；否则 `goUpDrill()`（根作用域退出）。
  - `Enter`：仅当选中直接子节点且为未锁定的 `div`/`cell` 时 `openDrillPath(selected)`。
  - `Tab`/`Shift+Tab`：在 `store.scopeDirectChildren(scope)` 的首层子节点间循环选中（无直接子节点时忽略）。
  - 方向键/修饰键微调：仅作用于 `nestedSelection` 直接子节点，沿用既有步长与 300ms 合并；移动/缩放后钳进当前作用域内容盒（或委托 store 既有 clamp 逻辑），锁定跳过。
  - `Delete/Backspace`：无选中且作用域激活时 `Backspace` 执行 `goUpDrill()`；有选中时仅 `store.deleteSelected()` 删除当前直接子节点并清空选中、保留作用域；`Backspace` 在根作用域且无选中时退出。
  - 作用域激活时拦截/忽略 `Ctrl+A`、框选、对齐、分组/取消分组、格式刷、层级排序等基于顶层 `selectedIds` 的命令；`copy/cut/paste/duplicate` 仅在存在 `nestedSelection` 时走 store 既有嵌套路径逻辑，否则忽略，绝不操作舞台背后顶层元素。
- 整页控件门控：
  - `fit-window`/`zoom`/滚轮缩放/`Ctrl+0`/`Ctrl+1` 在作用域激活时忽略，不改 `store.scale`。
  - `set-page`/切页/增删复制页面/页面设置动作在作用域激活时忽略并提示；`toolbar/panels` 的禁用态由 Task 3 负责。
- 适配缩放 `fitScopeStage()`：
  - 读取 `.scope-stage-viewport` 可用宽高与 `.scope-stage-paper` 的 mm 尺寸（通过 `mmToPx` 换算基准像素），计算 `scopeFitScale = min(availW / baseW, availH / baseH, 上限)`，夹在最小可操作比例与 4 之间；写入舞台 CSS 变量并更新 `this.scopeFitScale`、`this.canvasUi().scopeScale`，不调用 `store.setScale`。
  - 拖拽/缩放（`this.drag || this.nestedResize || this.flowDrag`）期间冻结 `scopeFitScale`；手势结束/删除/属性提交/窗口 ResizeObserver 后重新计算并 `repaint()`（重绘不得打断输入焦点）。
- 拖拽/缩放与 drop 换算：
  - 新增 `effectiveScalePercent()`：作用域激活时返回 `scopeFitScale * 100`，否则 `store.scale`；`beginDrag`、`beginNestedResize`、`onDrop`、`patchElementDom` 中所有 px→mm 换算统一使用该值（或 `pxPerMmAtViewScale(effectiveScalePercent())`）。
  - `pointerToPaperMm`/drop 落点在作用域内按舞台 content box 坐标换算；越出内容盒的嵌套放置/拖拽按既有选择规则拒绝或钳制，不落回页面顶层。
- 路径失效回退 `reconcileScope()`：
  - 每次 store 更新/重绘前检查 `drillPath`：用 core `resolveValidScopePath` 逐级回退，且只接受 `canEnterScope` 的路径（跳过表格根作用域）；无合法祖先则 `closeDrill()`；若 `drillPath` 变化则清空或重选 `nestedSelection`（仅保留仍是当前直接子节点的路径，否则清空）。
  - `nestedSelection` 失效或不再是当前直接子节点时清空；属性台与图层树随之刷新。
- `showScopeNotice(text: string)`：写入 `state.scopeNotice` 与 `canvasUi` 透传字段，约 2 秒后清除；连续调用重置计时器；组件卸载清理 timer。

- [ ] **Step 1: 写失败测试** —— 新建 `scope-navigation.spec.ts`：① 双击顶层 `div`/`cell` 与含 `children` 的表格单元格进入独立舞台；普通单元格双击仍打开表达式编辑器且不进入；② 根作用域 `goUpDrill`/`Esc`/`Backspace` 退出整页，不进入表格作用域，并恢复进入前 `store.scale`、滚动位置与选中；③ 逐层双击直接子容器进入下一层，面包屑含完整路径，点击祖先跳转且清空选中，点击页面项退出；④ 返回上级后在父作用域选中刚离开节点；⑤ `Esc` 先清选中再上行；`Enter` 仅对可进入直接子节点生效；`Tab` 只轮换直接子节点；⑥ 作用域内 `store.scale` 保持不变，舞台 `scopeFitScale` 随视口变化，缩放快捷键/工具栏缩放被忽略；⑦ 页面切换在作用域内被阻止；⑧ 删除当前直接子节点保留作用域、撤销后路径有效；删除当前作用域节点后自动回退合法祖先或退出；⑨ 动态/循环直接子节点在舞台中可选中。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- scope-navigation`，确认失败。
- [ ] **Step 3: 实现 PrintDesigner 改造** —— 按上述接口重构 `openDrillPath`/`closeDrill`/`goUpDrill`/`clampToDrillLevel`/`applyZoom` 门控/`onGlobalKeydown`/`set-page` 动作门控/拖拽换算/适配缩放/`reconcileScope`/`showScopeNotice`；移除旧 `drillZoomMode` 持久化与 `localStorage` 读写；保留 `enterTableCellScope` 中普通单元格 `dblEditCell` 分支不变。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- scope-navigation drill-down expression-dblclick nested-scope`，修正受旧语义影响的断言并确认普通单元格回归通过。
- [ ] **Step 5: Commit** —— 仅暂存本任务新增/修改 hunk（`print-designer.ts` 含在途修复时使用 `git add -p` 或先与用户确认基线），提交信息 `feat(canvas): 重构嵌套编辑为作用域栈与独立舞台导航`。

---

### Task 5: 属性台作用域概览、直接子容器锁定与回调守卫

**Files:**
- Modify: `packages/canvas/src/shell/property-panel.ts`
- Modify: `packages/canvas/src/shell/container-props.ts`
- Create: `packages/canvas/src/shell/__tests__/scope-panel.spec.ts`

**Interfaces / 行为:**
- 作用域横幅：`scopePath = ctx.scopePath ?? null`（不再用 `s.nestedSelection` 充当作用域）；存在时显示「作用域」标签、`scopePathLabel`、返回上级按钮（根作用域隐藏返回按钮）；带 `aria-live="polite"` 与 `data-prop-scope`。
- 未选中直接子节点时渲染作用域概览 `renderScopeOverview(ctx)`（可放在 `scope-stage.ts` 导出或 `property-panel.ts`）：
  - 作用域名称/类型、逻辑尺寸（取 `store.scopeContentBox` mm）、直接子节点数量；
  - 直接子节点快捷列表：每项显示类型/名称/锁定标识，点击调用 `store.setNestedSelection(path)`；空容器显示可拖入/新增提示；
  - 「返回上级」「退出编辑」按钮触发 `drill-up`/`drill-close`；
  - 所有操作只使用当前 `scopePath` 的直接子路径，不使用 `selectedIds`。
- 选中直接子节点时继续使用既有 `elementPane`（位置尺寸、外观样式、边框背景、`padding`、数据绑定、插件属性可写）；仅当 `ctx.scopePath` 存在时应用额外守卫：
  - 选中路径必须通过 `isDirectChildElementPath(scopePath, selectedPath)`；否则属性台只显示作用域概览，不渲染可写控件（只读视图不得绑定写回调）。
  - `containerGroups`（`div`/`cell`）：保留 `containerDataGroup`（数据绑定/作用域预览）；用 `lockedContainerChildrenPlaceholder` 替换 `containerChildrenGroup`，显示「内部内容已锁定，进入后可编辑」提示与「进入『名称』」按钮（`fire('drill-open', path)`，空容器同样可进入；锁定容器按钮禁用）；不渲染子元素增删/排序/可见性回调。
  - 隐藏/禁用内部布局分组：`childLayout`、`direction`、`gapX`、`gapY` 等排版字段不渲染可写控件；`padding` 作为该直接子节点自身盒模型样式保留可写。
  - 表格直接子节点：隐藏/禁用表格内部结构编辑分组（单元格点选、合并拆分、行列增删/拖拽、单元格属性等）；保留整表位置尺寸与外观/数据绑定属性。
  - 所有容器回调（`onSelect`/`onMove`/`onRemove`/`onToggleVisible` 等）入口再次调用 `assertDirectChildScope(ctx, path)`：越权路径直接 return，不调用 store、不写历史、不弹错；通过时才写。
- 页面级（`ctx.scopePath == null`）保持现有属性台行为不变。

- [ ] **Step 1: 写失败测试** —— 新建 `scope-panel.spec.ts`：① 进入作用域未选中时显示作用域概览、mm 逻辑尺寸与直接子节点快捷列表，点击列表项更新 `nestedSelection`；② 选中直接子容器时无 `.container-child-list` 与 `childLayout`/`direction`/`gapX`/`gapY` 可写控件，存在「进入」按钮并触发 `drill-open`；`padding` 控件仍存在可写；③ 锁定直接子容器「进入」按钮禁用；④ 表格直接子节点不出现单元格/合并/行列结构可写控件；⑤ 伪造越权路径调用子元素列表回调不改变 store 与历史；⑥ 直接子路径失效时属性台回退作用域概览；⑦ 页面级未进入作用域时既有属性台快照保持。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- scope-panel`，确认失败。
- [ ] **Step 3: 实现属性台守卫与概览** —— 改造 `property-panel.ts` 与 `container-props.ts`，复用既有 `group()`/控件工厂；不新增裸色值或硬编码中英文文案（新键先使用临时英文 key 占位并在 Task 8 统一补齐三语？禁止占位：本任务直接同时添加 zh/en/th 文案键与 `locale-keys.json`）。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- scope-panel property-panel nested-scope` 全绿。
- [ ] **Step 5: Commit** —— 提交信息 `feat(canvas): 属性台作用域概览与跨层写守卫`。

---

### Task 6: 图层树作用域锁定、直接子节点选择与进入

**Files:**
- Modify: `packages/canvas/src/shell/panels.ts`
- Modify: `packages/canvas/src/print-designer.ts`（`expandLayerAncestors`、图层事件分发与提示）
- Modify: `packages/canvas/src/shell/__tests__/layer-tree.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`

**Interfaces / 行为:**
- `layersPane(ctx)` 在 `scopePath = ctx.scopePath` 存在时：
  - 保持整棵层级树可展开/折叠；自动展开当前作用域路径及其全部祖先（`expandLayerAncestors` 同时展开 `scopePath` 与 `nestedSelection` 的祖先链）。
  - 作用域节点行加 `data-layer-scope` 与「当前作用域」徽标，不可作为普通图层选中（点击无选中变化，不派发改选）。
  - 当前层直接子节点（`isDirectChildElementPath(scopePath, node.path)`）：可点击选中（`setNestedSelection`），`data-layer-locked` 不存在；双击可进入容器/区块时触发进入逻辑（未锁定且可进入），锁定直接子节点双击只选中/不改作用域并提示。
  - 其余节点（祖先、兄弟分支、更深层、动态预览节点）：带 `data-layer-locked` 和锁定标识/禁用态；单击/双击不改变 `nestedSelection` 与 `drillPath`，触发 `showScopeNotice` 显示「仅可操作当前作用域的直接子节点，请先返回或进入对应层级」。展开箭头仍可点击查看深层，但不得解锁子行。
  - 当前选中高亮与画布 `.scope-child-box.is-selected` 使用同一 `nestedSelection` 路径键。
- 图层事件（`layer-mousedown` / 双击进入）：作用域激活时先做 `isDirectChildElementPath(scope, path)` 守卫；锁定节点直接 return 并提示；`div`/`cell` 进入调用 `openDrillPath(path)`，表格单元格路径不直接进入普通表格结构；普通元素双击仍走既有表达式编辑器入口（仅直接子节点且未锁定）。
- 未进入作用域时保持现有整页图层树点击/双击行为（含嵌套节点），不施加新守卫。

- [ ] **Step 1: 写失败测试** —— 扩展 `layer-tree.spec.ts` / `nested-scope.spec.ts`：① 进入作用域后整树存在，作用域行有 `data-layer-scope`，深层节点全部 `data-layer-locked`；② 点击直接子节点更新 `nestedSelection` 与画布高亮；③ 点击/双击锁定节点不改变作用域/选中并显示 `scopeNotice`；④ 展开深层节点不解除锁定；⑤ 双击未锁定直接子容器进入下一作用域；⑥ 锁定直接子容器双击不进入；⑦ 退出作用域后整页图层树既有行为恢复。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- layer-tree nested-scope`，确认新增用例失败。
- [ ] **Step 3: 实现图层树作用域态与事件守卫** —— 修改 `panels.ts`、`print-designer.ts`，确保点击行阻止事件冒泡到画布；展开/折叠状态不丢。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- layer-tree nested-scope drill-down` 全绿。
- [ ] **Step 5: Commit** —— 提交信息 `feat(canvas): 图层树支持作用域锁定与逐层进入`。

---

### Task 7: 舞台命中、动态预览、表格直接子节点锁定与历史一致性

**Files:**
- Modify: `packages/canvas/src/shell/scope-stage.ts`
- Modify: `packages/canvas/src/shell/elements.ts`
- Modify: `packages/canvas/src/print-designer.ts`
- Modify: `packages/canvas/src/core/store.ts`（仅必要的直接子节点钳制/复制粘贴路径保护）
- Modify/Create Tests: `packages/canvas/src/shell/__tests__/scope-hit.spec.ts`、`packages/canvas/src/__tests__/scope-interactions.spec.ts`、`packages/canvas/src/__tests__/expression-dblclick.spec.ts`（仅补回归，不改既有普通单元格断言）

**Interfaces / 行为:**
- 舞台命中：
  - `.scope-child-box` 负责直接子节点点击/双击/拖动/缩放手柄；点击空白（`.scope-stage-paper` 或 `.scope-stage-viewport`）清空 `nestedSelection`。
  - 动态绑定/循环直接子节点：外层模板 `.scope-child-box` 始终带模板路径键并可选中/拖动/缩放/进入；内部 `resolveDynamicDesignElement` / `previewLoopChildren` 产生的预览副本不获得交互路径键、不派发事件；循环多实例整体命中外层盒子。
  - 更深层非动态嵌套元素：静态渲染无交互 pathKey；鼠标命中若事件到达舞台容器，按位置解析最近直接子节点（可用 `.scope-child-box` 的 `data-element-path-key` 冒泡/closest），不能解析则视为空白。
- 表格直接子节点：
  - 舞台中直接子节点为 `table` 时整张表作为单个直接子节点盒子选中/移动/缩放；舞台渲染其静态预览，不绑定 `table-cell-mousedown`/表格行列拖拽/合并拆分等内部事件；`print-designer.ts` 的 `table-cell-mousedown`、`table-cell-dblclick`、表格 resize handles 在 `drillPath` 激活且目标不是直接子节点外层时直接 return；不得修改 `store.tableSelection` 或在舞台内打开表格结构编辑器。
  - 属性台对应结构分组已在 Task 5 禁用；拖拽表格作为整体时写回 `options.left/top/width/height`（mm）并钳进当前内容盒；表格内部行列尺寸在舞台内保持不变。
- 拖拽/缩放/流式：
  - `beginDrag`/`beginNestedResize` 校验路径为当前直接子节点、未锁定；`resolveNestedDisplayBox` 计算起点；拖拽/缩放结果 clamp 到 `store.scopeContentBox(scope)`（内容盒边界），写回 `updateElementAtPath`，不得跳出父内容盒；流式 `div`/`cell(flow)` 继续走 `flowDrag` 顺序重排，不自由写坐标。
  - 一次拖拽/缩放手势只调用一次 `recordHistory`；Alt 克隆、吸附线/对齐线仅使用当前层兄弟节点与作用域内容盒边界，不使用整页其他顶层元素；锁定节点可选中属性但不可拖拽/缩放/进入；动态预览不可交互的更深实例不产生选中。
- 复制/粘贴/删除/撤销：
  - 作用域内 `copy`/`cut`/`paste`/`duplicate` 仅对 `nestedSelection` 直接子节点生效，使用 store 既有 `clipboardPath`/嵌套粘贴逻辑；无选中时 no-op 并提示，不落到顶层 `selectedIds`。
  - 删除直接子节点后保留作用域并清空选中；撤销/重做后调用 `reconcileScope()`（Task 4），若恢复的节点不再属于当前直接子节点不得自动选中；删除作用域节点、删除行列、加载/替换模板后逐级回退到最近有效可进入祖先或退出，且不得出现指向不存在节点的路径。
  - 属性台 mm 输入/方向键/拖拽/缩放全部走同一路径写入口；失败操作（越界/非法结构字段/被守卫拒绝）不写历史。

- [ ] **Step 1: 写失败测试** —— 扩展 `scope-hit.spec.ts` 并新建 `scope-interactions.spec.ts`：① 舞台直接子节点命中选中、空白点击清空；② 动态/循环直接子节点可选中，预览副本无路径键，更深深层静态不可选；③ 直接子节点为 table 时点击单元格/拖拽行列/双击单元格不改变 `tableSelection`、不弹表格编辑器、不改变作用域，整表拖动写回 mm；④ 拖拽/缩放直接子节点后 `left/top/width/height` 为 mm 且钳在内容盒内，一次手势一条历史；⑤ 流式 `cell(flow)`/`div` 拖拽重排只改 `children` 顺序不改坐标；⑥ 锁定直接子节点不可拖拽/缩放/进入但可选中；⑦ 删除直接子节点保留作用域，撤销后不悬空；删除当前作用域节点后回退合法祖先/退出；⑧ 复制/粘贴只作用于当前直接子节点；⑨ `expression-dblclick.spec.ts` 既有普通单元格用例保持全绿。
- [ ] **Step 2: 运行失败测试** —— `npm test -w @worm-print-platform/canvas -- scope-hit scope-interactions expression-dblclick`，确认新增用例失败而普通单元格既有用例保持通过。
- [ ] **Step 3: 实现命中/静态预览/表格锁定/路径钳制/历史回退** —— 改造 `scope-stage.ts`、`elements.ts`、`print-designer.ts`、必要的 `store.ts`；确保不引入跨包相对路径穿透与循环依赖。
- [ ] **Step 4: 运行测试** —— `npm test -w @worm-print-platform/canvas -- scope-hit scope-interactions expression-dblclick nested-scope drill-down` 全绿。
- [ ] **Step 5: Commit** —— 提交信息 `feat(canvas): 完成独立舞台命中、直接子节点锁定与历史一致性`。

---

### Task 8: 国际化、清理旧缩放跟随与全量验收

**Files:**
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`
- Modify: `packages/core/src/i18n/messages/shell-en.ts`
- Modify: `packages/core/src/i18n/messages/shell-th.ts`
- Modify: `packages/core/src/i18n/locale-keys.json`
- Clean Modify: `packages/core/src/styles/designer.css`、`packages/canvas/src/print-designer.ts`、`packages/canvas/src/shell/toolbar.ts`、`packages/canvas/src/shell/controls.ts`、受影响的旧测试
- Regenerate: 派生 `packages/canvas/src/styles/designer.css`（`npm run styles -w @worm-print-platform/canvas`）

**Interfaces / 行为:**
- 补齐所有新文案到 `shell-zh.ts`、`shell-en.ts`、`shell-th.ts` 与 `packages/core/src/i18n/locale-keys.json`（三语 key 集合一致、无缺键、无硬编码中文/英文；可按仓库既有 i18n 维护脚本或测试驱动校验）。复用既有 `canvas.drillScope`/`canvas.drillPage`/`canvas.drillUp`/`canvas.drillExit` 的新语义文案；废弃的 `canvas.drillZoom*` 键与引用同步清理（若外部兼容需要保留则确认无 UI 引用并记录）。
- 清理旧下钻缩放：删除 `DrillZoomMode`/`DRILL_ZOOM_MODES`/`normalizeDrillZoomMode`、`readDrillZoomMode`/`writeDrillZoomMode`、`drillZoomMode` 属性与 `localStorage` key `'container-drill-zoom'`、`applyDrillZoom`、`pendingDrillZoom`、`drillZoomStack` 及相关 toolbar/panels/controls 死代码；旧样式 `.tb-drill-zoom`/`.canvas-drill-bar`/`.canvas-drill-zoom*`/旧 `is-drill-*` 若不再使用从 `packages/core/src/styles/designer.css` 删除，保留新 `.scope-stage*` 与仍被引用的 `.is-static-preview` 样式；运行派生脚本并检查无手改派生文件。
- 状态栏/宿主事件：`renderStatusBar` 可选显示 `scopeNotice` 或保留舞台内提示即可；检查 `PrintDesignerElement` 卸载/关闭作用域时清理 notice timer、ResizeObserver、keydown/pointer 监听，避免内存泄漏。
- 文档收尾：更新 `docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md` 状态为「设计已确认」，如有实现期口径调整同步文档；不修改无关历史文档。

- [ ] **Step 1: 写/补失败测试** —— 运行 `npm test -w @worm-print-platform/canvas -- i18n` 与检索测试，确认缺键/旧引用断言失败；补断言覆盖三语同时存在新键、旧 `drillZoom` 不再出现在 shell 渲染 DOM/工具栏。
- [ ] **Step 2: 补三语文案并清理旧代码/样式** —— 更新四个 i18n 文件、`designer.css` 源文件并运行 `npm run styles -w @worm-print-platform/canvas`；清理旧代码与旧测试断言，不留下失效 import/变量。
- [ ] **Step 3: 全量自动化验收** —— 运行并记录结果：
  - `npm test -w @worm-print-platform/core`
  - `npm test -w @worm-print-platform/canvas`
  - `npm run test:table-compat`
  - `npm run build`
  - `git diff --check`
- [ ] **Step 4: 真实 Chrome 视觉与交互验收** —— 用 Playwright（`channel: 'chrome'`）打开设计器或 demo，构造表格含嵌套单元格 + 顶层 div/cell 场景，在 1280×800 与 700×600 下检查：① 双击普通单元格打开表达式编辑器；② 双击含 children 单元格/顶层容器进入独立舞台，无整页纸张，顶部栏/面包屑/说明完整；③ 直接子节点选中/拖动/缩放 mm 写回且一次手势一次撤销；④ 深层锁定预览点击/图层树锁定点击无跨层选中并出现提示；⑤ 逐层进入/返回/退出恢复整页缩放滚动选中；⑥ 明暗主题全部来自令牌、无横向溢出、中英泰文案完整；截图留存验收记录。
- [ ] **Step 5: Commit** —— 精确暂存本任务文件（注意不混入在途改动），提交信息 `chore(canvas): 补齐作用域文案与清理旧下钻缩放`。

---

## Self-Review

### 1. Spec 覆盖检查（R1–R10 + §6 12 场景）

- **R1 入口与普通单元格回归**：Task 4（入口校验/保留 `enterTableCellScope` 普通格分支）+ Task 7（expression-dblclick 回归）→ 场景 1/2/3。
- **R2 独立舞台**：Task 3（舞台/顶部栏/静态预览/令牌样式/无整页纸张标尺）→ 场景 2/3。
- **R3 逐层与禁止跨层**：Task 1（路径守卫）+ Task 4（clamp/enter/guard）+ Task 5/6/7（属性台/图层/命中/表格直接子节点）→ 场景 4/5。
- **R4 导航/键盘/退出恢复**：Task 4（scopeRootPath、scopeEntry、Esc/Enter/Tab、页签门控）+ Task 6（图层双击进入）→ 场景 4/8/9。
- **R5 几何精度与操作**：Task 2（mm 内容盒/自动高度）+ Task 4/7（舞台换算、clamp、一手续一历史、流式规则）→ 场景 6。
- **R6 属性台**：Task 5（横幅、概览、直接子容器锁定、padding/内部布局白名单、回调守卫）→ 场景 5/7。
- **R7 图层树**：Task 6（整树展开、作用域徽标、直接子可选、锁定提示、不解除锁定）→ 场景 5/7。
- **R8 增删改查与历史**：Task 4（reconcileScope）+ Task 7（删除/复制粘贴/撤销失效回退/失败不写历史）→ 场景 10。
- **R9 视觉/响应式/i18n/可访问性**：Task 3（令牌/响应式/aria-live/严格单选用 && 禁用旧控件）+ Task 8（三语、清理、真实浏览器）→ 场景 11。
- **R10 性能/清理**：Task 3/4/7（rAF 合帧、手势冻结适配、路径查询 O(深度)、监听清理）+ Task 8（全量检查）→ 验收总则。
- **§7 13 条默认裁定**：整页边界（Task 4/5/6 保留整页分支）、严格单选（Task 4 键盘/框选门控）、表格直接子节点整体化（Task 7）、自动高度口径（Task 2/4）、独立缩放与页签禁用（Task 3/4）、动态直接子节点命中（Task 3/7）、属性台白名单（Task 5）均落实到具体任务。
- **边界/基线**：Global Constraints 与 Task 4/8 明确不得覆盖 `print-designer.ts` 在途普通单元格修复与 `expression-dblclick.spec.ts`。
- **未覆盖项检查**：无；原型“重置当前层布局”按设计非目标不实现；不涉及 PDF/OFD/分页所以不排 `export:lab`/`test:pagination`。

### 2. Step 扫描

- 每个任务均按「失败测试→运行失败→实现→运行通过→Commit」排列；测试文件、运行命令、提交信息明确；无 TBD、空泛步骤或跳步。
- 所有测试命令可在对应 workspace 直接执行；依赖顺序为 Task 1→2→3→4→5/6→7→8，其中 Task 5 与 Task 6 可在 Task 4 完成后并行，Task 7 依赖 Task 4/5/6。
- 单位、分层、样式/i18n 单一真源、在途改动保护写入 Global Constraints 与对应步骤。

### 3. 类型/接口一致性检查

- 作用域路径统一为 `ElementPath`（cell 作用域末步 `relation:'cell'`，直接子节点末步 `relation:'children'`）；core 新导出均从 `@worm-print-platform/core` 取用，不穿透 `src`。
- `ctx.scopePath` 表示当前作用域，`store.nestedSelection` 只表示选中的当前层直接子节点（允许 `null`），两者在所有面板与画布 DOM 中不混用。
- 舞台缩放用 `scopeFitScale`/`effectiveScalePercent()`，`store.scale` 仅表示整页缩放；`CanvasUI.scopeScale` 与 `ShellCtx.scopePath` 字段在各任务间保持一致。
- 新 store 方法返回 mm 数值，不返回 DOM px；几何写回仍走 `updateElementAtPath`。

### 4. Review Focus 检查

- 普通单元格回归、跨层守卫、入口/退出及失效路径、单位与独立缩放、旧功能清理均已在计划步骤与验收命令中显式检查；subagent 实现时优先复核 `print-designer.ts` 与 `store.ts` 的路径守卫，避免旧 `drillPath` 语义残留（`nestedSelection === scope` 的隐性假设全部改为 `ctx.scopePath`/直接子路径判断）。

### 5. 计划规模

- 8 个任务，覆盖 core/canvas/样式/i18n/真实浏览器验收；单个任务可独立测试与提交，任务顺序与依赖清晰。
