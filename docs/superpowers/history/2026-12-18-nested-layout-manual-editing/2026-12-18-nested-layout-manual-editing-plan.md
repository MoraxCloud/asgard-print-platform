# 嵌套布局人工编辑交互（就地放大 + 作用域下钻）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让人工能正确、精确地选中、移动、缩放、增删改查嵌套布局元素，不丢上下文、不误选祖先或动态实例；统一双入口、收敛三个状态、补齐容器级精确操作与 MCP 路径寻址。

**Architecture:** 沿用现有三条编辑通路：`print-designer.ts` 私有的 `drillPath`（就地放大作用域）、`cellCanvasPath` / `cellPickerPath`（表格单元格浮层例外），以及 `DesignerStore.nestedSelection`（当前选中）。不新增状态层，不重写已实现能力；以需求 R1–R10 为验收口径，先补回归测试锁定行为，再对缺口做外科手术式补齐。所有路径运算复用 `@worm-print-platform/core` 的 `element-path.ts`。

**Tech Stack:** TypeScript strict、原生 Custom Elements + Shadow DOM、happy-dom + Vitest、core 单位系统（mm/pt）、Zod 契约校验、MCP tool schema。

**Spec:** `docs/superpowers/history/2026-12-18-nested-layout-manual-editing/2026-12-18-nested-layout-manual-editing-requirements.md`

---

## 前置确认（阻塞 Task 1 开工）

需求文档 §7 有三项待 owner 确认，计划按「采纳」编写；若 owner 裁定不同，对应任务需返工：

1. R1：图层面板接受「树形导航但只渲染当前层可交互子元素」。
2. R5：表格单元格为唯一保留浮层的例外。
3. 本需求作为 `2026-12-17-layer-dblclick-sub-layout-design.md` 交互章节的替代规范登记进 `tasks.md`（本计划不改 tasks.md，由 owner 单独登记）。

---

## Global Constraints

- 回复、提交信息、代码注释一律简体中文；提问用纯文本、逐个、编号选项，不用结构化提问工具。
- 单位铁律：模板数据与输出纸面禁止 `px`；位置/尺寸用 `mm`，字号/边框用 `pt`。放大只改视图倍率，几何真源始终为 mm，禁止 px↔mm 二次换算作为几何来源（R4）。设计器交互层的 DOM 量测值须经 `packages/core/src/unit-system.ts` 换算回 mm 才可写回。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主。`core` 不引入 Vue/React；跨包引用走 `package.json` exports 子路径，禁止相对路径穿透。本计划改动限于 `packages/core`、`packages/canvas`、`packages/contract`、`packages/mcp`。
- 单一真源：样式只改 `packages/core/src/styles/designer.css` 后跑派生脚本，禁止手改 `packages/canvas/src/styles/designer.css`；界面文案走 `core/i18n`，新增键同时补 `shell-zh.ts` / `shell-en.ts` / `shell-th.ts` / `locale-keys.json`。
- 命中与写回铁律（R7）：事件沿 DOM 向上查最近 `[data-element-path-key]` 并解码核对作用域；禁止按元素 ID 全局查询或拼接 ID 选择器；预览克隆与动态循环实例不带路径标记，写回一律按路径落到规范模板节点。
- 最小实现与外科手术式修改：只写需求必需代码；本次触碰到的无用 import/变量/过期命名清理，无关存量问题先提示不默默重构。
- 分支：直接在 `master` 开发。
- **基线注意**：开工时 `git status` 显示以下文件已有未提交改动，属用户在途工作，不得回退、覆盖或混入本计划提交：`packages/canvas/src/shell/elements.ts`、`packages/canvas/src/shell/__tests__/nested-elements.spec.ts`、`tasks.md`，以及新需求文档本身。每个任务提交前精确 `git add` 本任务文件；开工前与用户确认这些改动的归属。
- 行号以 HEAD `d6e0b5d` 为准；编辑时以内容定位。
- 验收前加载 `.agents/skills/worm-print-acceptance/SKILL.md`；涉及表格单元格容器/嵌套渲染的改动，按验收清单强制跑 `npm run test:table-compat` 并全绿。

---

## Review Focus（评审先行）

以下裁定最容易有分歧，执行前先评审确认：

1. **`itemTemplate` 冲突（需求 §4 过时）**：需求 §4 写「ElementPath 缺少 itemTemplate 步骤，需扩展」，但当前 `packages/contract/src/validate.ts:304` 明确将 `itemTemplate` 判为 error（已移除，循环改为 div 的 `dataSource`）。裁定：**不扩展 `itemTemplate` 步骤**，按当前数据模型执行；Task 1 补测试锁定此结论。若 owner 坚持扩展，须先改数据模型与契约，单独立项。
2. **属性台越界语义（R6）**：现有 `stepper`（`controls.ts:157`）对 min/max 的钳制行为需确认是否在 commit 时改写模板。R6 要求「标红 + warning + 渲染按裁切处理，不自动改写模板数值」。裁定：新增独立的越界显示态，**不写回**模板；若现有 stepper 钳制会写回，只在几何字段关闭钳制并加 warning，其他字段保持原行为。
3. **图层树深层可交互（R1）**：现有 `layersPane`（`panels.ts:224`）把所有展开节点渲染为可点击 `layer-item`。裁定：保留树形导航与单击选中 `nestedSelection`，但单击不进入作用域、不触发深层编辑；进入只走双击（已由 `layer-mousedown` 的 `isDoubleTap` 实现），Task 1 用测试锁定，不改渲染结构。
4. **一次手势一条撤销（R6）**：现有 `beginDrag` / `beginNestedResize` 走 live 覆盖不落历史，提交点需确认只记一次。裁定：手势开始记录一条历史，mousemove 只更新 live，mouseup 提交；300ms 内连续键盘微调合并为一条（复用 `moveTimer` / `resizeTimer` 口径）。
5. **MCP 同 ID 误报（R10）**：`findUnique`（`template-operations.ts:85`）按全局 ID 唯一性定位，多单元格同 ID 时会拒绝。裁定：新增按路径寻址的操作类型，路径存在时优先按路径定位；未给路径时保留现有唯一性检查与错误提示。
6. **已实现能力不重写**：基线已具备 `openContainerScope` 统一入口、`openDrillPath` / `goUpDrill` / `applyDrillZoom`、`openCellCanvas` / `openCellPicker` / `goUpScope`、路径读取与部分写入原语、图层树。各任务以「先补失败测试 → 若测试已通过则跳过实现」为原则，禁止为改写而改写。

---

## 文件结构总览

| 文件 | 责任 |
| --- | --- |
| `packages/core/src/designer/element-path.ts` | 路径键/解析/地址/前缀/遍历/图层树（已实现，本计划复核并锁定口径） |
| `packages/core/src/designer/element-path.test.ts` | 路径工具回归（含 itemTemplate 裁定） |
| `packages/contract/src/validate.ts`、`schema/element.ts` | 嵌套子元素递归校验、结构字段与越界 warn/error 分级 |
| `packages/contract/src/__tests__/nested-elements.test.ts` | 契约校验回归 |
| `packages/canvas/src/core/store.ts` | 路径写入四原语、结构字段守卫、失效路径清理、容器级夹紧/吸附、历史合并 |
| `packages/canvas/src/core/__tests__/*.spec.ts` | store 层回归（新建 `nested-write.spec.ts`） |
| `packages/canvas/src/shell/elements.ts` | 路径标记渲染、深层静态预览、动态实例去标记（用户在途改动，谨慎合并） |
| `packages/canvas/src/shell/__tests__/*.spec.ts` | 视图/命中/浮层回归 |
| `packages/canvas/src/print-designer.ts` | 双入口分流、命中作用域钳制、缩放快照、浮层尺寸、键盘微调 |
| `packages/canvas/src/shell/cell-canvas.ts` | 单元格浮层与选择面板、面包屑 |
| `packages/canvas/src/shell/property-panel.ts`、`controls.ts` | 作用域横幅、mm 越界显示 |
| `packages/mcp/src/template-operations.ts`、`tools.ts` | 按路径寻址、结构字段写入守卫 |
| `packages/mcp/src/__tests__/template-operations.test.ts` | MCP 路径寻址回归 |
| `packages/core/src/i18n/messages/shell-*.ts`、`locale-keys.json` | 新增文案键 |
| `packages/core/src/styles/designer.css` | 越界 warning 与作用域边界样式（源文件） |

---

## Task 1: 双入口与作用域语义锁定（R1）

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`layer-mousedown` 约 1462–1477 行、`dblEditElement` 约 924–945 行、`dblEditElementAtPath` 约 948–969 行、`openContainerScope` 约 1565–1572 行）
- Test: `packages/canvas/src/shell/__tests__/drill-down.spec.ts`（已有，补用例）
- Test: `packages/canvas/src/shell/__tests__/layer-tree.spec.ts`（已有，补用例）

**Interfaces:**
- Consumes: `isDoubleTap(key, ev): boolean`（print-designer.ts:2063）、`openContainerScope(path): void`、`store.setNestedSelection(path)`、`store.selectElement(id, multiple)`
- Produces: 无新签名；本任务锁定「单击只选中、双击才进入、锁定不进入、表格先选格」四条语义。

**Steps:**
- [ ] **Step 1: 写失败测试** —— 在 `drill-down.spec.ts` 增加：① 挂载设计器，`div` 根 + `text` 子；对图层行派发一次 mousedown，断言 `store.nestedSelection` 被设置但 `canvasUi().drillPath` 为空、无 `.cell-canvas-overlay`；② 300ms 内二次 mousedown 同一图层行，断言进入作用域（drillPath 指向该 div 或浮层打开）；③ 锁定图层（`options.locked = true`）双击后断言未进入作用域；④ 表格图层双击断言先出现 `.cell-picker-overlay` 而非直接浮层。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- drill-down` 与 `-- layer-tree`，确认新增用例失败（若全部已通过，记录「基线已满足」并直接进 Step 5，不重写实现）。
- [ ] **Step 3: 最小修正** —— 仅当测试暴露偏差时改 `layer-mousedown` / `dblEditElement*`：统一走 `openContainerScope`；锁定判断提前到双击判定之前；表格保持 `openCellPicker` 两阶段；不新增第四个状态。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- drill-down layer-tree`，确认全绿。
- [ ] **Step 5: Commit** —— `git add packages/canvas/src/shell/__tests__/drill-down.spec.ts packages/canvas/src/shell/__tests__/layer-tree.spec.ts packages/canvas/src/print-designer.ts`（若 Step 3 未改则不带 print-designer.ts），提交信息 `test(canvas): 锁定嵌套编辑双入口与作用域语义`。

---

## Task 2: 当前层视图与命中隔离（R2 + R7）

**Files:**
- Modify: `packages/canvas/src/shell/elements.ts`（用户在途改动，先确认归属再改）
- Modify: `packages/canvas/src/print-designer.ts`（命中相关约 1369–1420、1509–1516、1557–1563 行）
- Test: `packages/canvas/src/shell/__tests__/nested-elements.spec.ts`（用户在途改动，谨慎追加）
- Test: 新建 `packages/canvas/src/shell/__tests__/scope-hit.spec.ts`

**Interfaces:**
- Consumes: `elementPathKey` / `parseElementPathKey` / `isElementPathPrefix`（core）、`clampToDrillLevel(path): ElementPath | null`、`store.setNestedSelection(path)`
- Produces: `scopeHitPathFromEvent(ev: MouseEvent): ElementPath | null`（print-designer 私有方法）——沿 `ev.target` 向上查最近 `[data-element-path-key]`，解码后钳到 `drillPath ?? cellCanvasPath` 作用域；不在作用域内返回 null。

**Steps:**
- [ ] **Step 1: 写失败测试** —— 新建 `scope-hit.spec.ts`：① 渲染 div→cell→leaf 三层，进入 div 作用域后断言 cell 与其子 leaf 节点带 `[data-element-path-key]`、更深层节点只有静态标记 `data-static-preview` 且无路径键；② 命中 leaf（当前层）写入 `nestedSelection`；③ 命中 div 边界（祖先）不改 `nestedSelection`、不可拖；④ 带动态 `dataSource` 的容器预览副本断言无路径键；⑤ 直接构造一个作用域外的路径键 DOM，调用 `scopeHitPathFromEvent` 返回 null。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- scope-hit nested-elements`，确认失败。
- [ ] **Step 3: 实现 `scopeHitPathFromEvent`**，替换 `element-mousedown` 与 `onDrop` 中「全量 querySelectorAll 找路径键」的定位逻辑为 `closest` 向上查找 + 作用域校验；渲染侧对 Scope 外深层加 `data-static-preview`、动态实例去路径键（仅改 `elements.ts` 中路径标记分支，不触碰用户其他在途改动）。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- scope-hit nested-elements`，确认全绿；跑 `npm run test:table-compat` 确认表格嵌套兼容未回归。
- [ ] **Step 5: Commit** —— 精确 `git add` 本任务文件（含用户确认归属后的 elements.ts 改动），提交 `feat(canvas): 命中限定当前作用域并隔离动态预览实例`。

---

## Task 3: 逐层下钻与就地放大收敛（R3 + R4）

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`openDrillPath` 约 1680–1691、`goUpDrill` 约 1712–1735、`applyDrillZoom` 约 1741–1774、键盘约 2874–2930 行）
- Modify: `packages/canvas/src/shell/canvas.ts`（`renderDrillBar`，面包屑约 334 行）
- Test: `packages/canvas/src/shell/__tests__/drill-down.spec.ts`（补用例）

**Interfaces:**
- Consumes: `drillZoomStack: Array<{ applied: boolean; scale: number; scroll: {x,y} }>`、`pendingDrillZoom`、`store.setScale(n)`、`applyZoom(target, anchorX, anchorY, min)`
- Produces: 无新签名；锁定「Enter 下钻一层、Esc/Backspace 逐级返回、面包屑跳任意祖先、退出还原缩放与滚动、几何仍为 mm」。

**Steps:**
- [ ] **Step 1: 写失败测试** —— 在 `drill-down.spec.ts` 增加：① div→cell 两层，进入 div 后记录 `store.scale` 与 `.canvas-area.scrollLeft/Top`，Enter 进入 cell 层，断言缩放变化且几何 `store.resolvePath(path).element.options.left` 仍为 mm 数值（无 px 字符串）；② Esc 返回断言 scale 与 scroll 还原到进入前；③ 面包屑点击 div 层级断言直接回到该层且跳过中间层编辑不可达（孙节点仍静态）；④ `drillZoomMode='off'` 时 Enter 不下钻放大但作用域仍切换。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- drill-down`，确认失败。
- [ ] **Step 3: 最小修正** —— 若测试失败，调整 `goUpDrill` 快照弹出与 `applyDrillZoom` 的 `applied` 标记时机（保证进/出对称）、`renderDrillBar` 面包屑 action 走 `openDrillPath` 指定祖先层；不改 `store.scale` 以外的几何字段。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- drill-down`，确认全绿。
- [ ] **Step 5: Commit** —— `git commit -m "feat(canvas): 收敛就地放大与逐层下钻的缩放快照"`。

---

## Task 4: 表格单元格浮层收敛（R5）

**Files:**
- Modify: `packages/canvas/src/shell/cell-canvas.ts`（`buildBreadcrumbs` 约 190–220、`renderCellCanvasOverlay` 约 320–350、`renderCellPickerOverlay` 约 400–430 行）
- Modify: `packages/canvas/src/print-designer.ts`（`openCellCanvas` 约 1777、`goUpScope` 约 1795、`onCellCanvasDrop` 约 1891 行）
- Test: `packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`（已有，补用例）

**Interfaces:**
- Consumes: `ctx.canvasAreaRect(): {left,top,width,height} | null`、`cellCanvasPath`、`cellPickerPath`、`store.containerChildrenAt(path)`
- Produces: 无新签名；锁定「浮层铺满 `.canvas-area` 且随窗口重算、单元格选择面板含空单元格、合并从属格不可点、面包屑可回选择面板与上层」。

**Steps:**
- [ ] **Step 1: 写失败测试** —— 在 `cell-canvas.spec.ts` 增加：① 改变 `canvasAreaRect` 的 width/height 后重绘，断言 `.cell-canvas-overlay` 的 `is-area-fit` 与内部 `[data-cell-canvas-surface]` 的 `cellCanvasScale` 重算（沿用上限 3、下限 0.05）；② 单元格含空 cell 时选择面板列出该项且可点；③ 合并单元格的从属格渲染为 disabled/不可点；④ 浮层面包屑点击「选择单元格」回到 `.cell-picker-overlay`，点击上层容器回 `cellCanvasPath` 上一层。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- cell-canvas`，确认失败。
- [ ] **Step 3: 最小修正** —— 若失败，修 `renderCellCanvasOverlay` 的 `.canvas-area` 尺寸计算与 resize 重算路径、`renderCellPickerOverlay` 的空 cell 与合并从属格判定（`findMainCell` 复用），面包屑 action 对接 `goUpScope` / `openCellPicker`。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- cell-canvas`，确认全绿。
- [ ] **Step 5: Commit** —— `git commit -m "feat(canvas): 收敛表格单元格浮层尺寸与选择面板"`。

---

## Task 5: 精确操作（R6）

**Files:**
- Modify: `packages/canvas/src/core/store.ts`（`updateElementAtPath` 约 355–367、`updateElement` 约 1200+、历史合并约 1155–1185 行）
- Modify: `packages/canvas/src/print-designer.ts`（`beginDrag` 约 2072、`beginNestedResize` 约 2201、键盘微调约 2910–2925 行）
- Modify: `packages/canvas/src/shell/property-panel.ts`（`numField` 调用处约 235–241 行）、`controls.ts`（`stepper` 约 157–207 行）
- Modify: `packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`locale-keys.json`
- Modify: `packages/core/src/styles/designer.css`（越界 warning 样式）
- Test: 新建 `packages/canvas/src/core/__tests__/nested-precision.spec.ts`
- Test: `packages/canvas/src/shell/__tests__/property-panel.spec.ts`（若存在则补，否则新建）

**Interfaces:**
- Consumes: `containerChildrenAt(path)`、`resolveElementPathAddress`、`store.recordHistory()`、`moveTimer` / `resizeTimer`
- Produces: `clampToParentContentBox(opts, parentOpts): {left,top,width,height}`（store 私有）——按父容器 padding/border 扣除后夹紧；`snapToSiblingsWithinParent(path, box): AlignLine[]`——仅用当前容器兄弟作参照。

**Steps:**
- [ ] **Step 1: 写失败测试** —— `nested-precision.spec.ts`：① 嵌套子元素拖到父容器边界外，`updateElementAtPath` 后几何被钳进父内容盒（扣除 `contentPadding*` 与 border），且吸附线只含兄弟元素；② 属性台输入越界 mm 时节点标红 + `aria-live` warning 文本，且 `store.resolvePath(path).element.options` 未被改写；③ 键盘方向键按 1 / 0.5 / 10 mm 步长（对应 Ctrl+Shift / Ctrl / 默认组合，以现有 2913/2919 行口径为准），300ms 内多次微调只产生一条 undo 记录；④ 一次拖拽手势（mousedown→多次 mousemove→mouseup）只产生一条 undo。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- nested-precision property-panel`，确认失败。
- [ ] **Step 3: 实现** —— store 增 `clampToParentContentBox` / `snapToSiblingsWithinParent` 并在 `beginDrag` / `beginNestedResize` 的提交点调用；属性台几何字段关闭越界写回、加 warning 态与三语文案；键盘微调复用 `moveTimer` 合并历史。样式只改 `core/src/styles/designer.css` 后跑 `npm run styles -w @worm-print-platform/canvas`。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- nested-precision property-panel`，确认全绿。
- [ ] **Step 5: Commit** —— 精确 `git add`（尤其 i18n 四个文件与 designer.css 源文件），提交 `feat(canvas): 容器级夹紧吸附与 mm 越界校验`。

---

## Task 6: 状态收敛与增删改查闭环（R8 + R9）

**Files:**
- Modify: `packages/canvas/src/core/store.ts`（`updateElementAtPath`、`addNestedElement`、`deleteSelected`、`removeElementAtPath`、`moveElementAtPath`、复制/粘贴约 984–1140 行、`recordHistory` 约 1155 行）
- Test: 新建 `packages/canvas/src/core/__tests__/nested-write.spec.ts`

**Interfaces:**
- Consumes: `isStructureOptionField`（core）、`resolveElementPathAddress`、`sameElementPath` / `isElementPathPrefix`
- Produces: 统一写入口 `writeAtPath(path: ElementPath, op: WriteOp): boolean`，其中 `WriteOp` 为 `{ kind: 'patch'; patch: Partial<Options> } | { kind: 'insert'; element: RuntimeElement; index: number } | { kind: 'remove' } | { kind: 'move'; direction: 1|-1 }`；四原语内部复用它，带结构字段守卫与「先校验后一次提交」。

**Steps:**
- [ ] **Step 1: 写失败测试** —— `nested-write.spec.ts`：① 四类 op 各一例成功与一例失败，失败时模板树与历史栈完全不变（先校验后提交）；② `patch` 含 `tableRows` / `children` 被拒绝且不记历史；③ `deleteSelected` 只删当前路径节点、兄弟与父保留，删空后保留空容器且 `nestedSelection` 仍指向该容器；④ 复制/粘贴子树递归生成新 ID，粘贴到单元格末段成功（不被路径长度限制挡掉）；⑤ 插入行/合并/撤销后旧路径 `resolvePath` 返回 null 或原子替换为新路径，不命中新目标。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/canvas -- nested-write`，确认失败。
- [ ] **Step 3: 实现 `writeAtPath`** 并让 `updateElementAtPath` / `addNestedElement` / `removeElementAtPath` / `moveElementAtPath` / `deleteSelected` 复用；结构操作（插删行列/合并/拆分）后调用路径失效清理：遍历 `nestedSelection` / `drillPath` / `cellCanvasPath`，用 `isElementPathPrefix` 判定失效并清除或原子替换。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/canvas -- nested-write`，确认全绿；跑 `npm run test:table-compat` 全绿。
- [ ] **Step 5: Commit** —— `git commit -m "feat(canvas): 收敛路径写入四原语与失效路径清理"`。

---

## Task 7: 契约与 MCP 工具边界（R10）

**Files:**
- Modify: `packages/contract/src/validate.ts`（`validateContainerSemantics` 约 295–364 行）、`schema/element.ts`（`nestedChildrenSchema` 约 55 行）
- Modify: `packages/contract/src/__tests__/nested-elements.test.ts`
- Modify: `packages/mcp/src/template-operations.ts`（`findUnique` 约 85、`assertSafeChanges` 约 94、`applyTemplateOperations` 约 107 行）、`tools.ts`（工具定义约 78–182 行）
- Test: `packages/mcp/src/__tests__/template-operations.test.ts`

**Interfaces:**
- Consumes: `isStructureOptionField`、`forEachNestedElement`、`ElementPath`
- Produces: MCP 新操作类型 `{ op: 'updateElementAtPath' | 'moveElementAtPath'; path: string; changes?: Record<string,unknown>; x?: number; y?: number }`（path 为 `elementPathKey` 编码串，由 `parseElementPathKey` 解码）；结构字段守卫复用 `assertSafeChanges`。

**Steps:**
- [ ] **Step 1: 写失败测试** —— contract：① 同父重复 ID 报 error；② 非白名单类型作为 children 报 error；③ 超过深度上限报 error；④ 越界几何只报 warning 不改模板；⑤ `itemTemplate` 仍报 error（锁定 Review Focus 第 1 条）。MCP：⑥ 按路径读写嵌套节点成功且多单元格同 ID 不误报；⑦ 路径工具写 `tableRows` / `children` 被拒；⑧ 现有逐元素工具不写嵌套节点（无路径时仅顶层）。
- [ ] **Step 2: 运行** `npm test -w @worm-print-platform/contract -- nested-elements` 与 `npm test -w @worm-print-platform/mcp -- template-operations`，确认失败。
- [ ] **Step 3: 实现** —— contract 增递归同父 ID 唯一/类型白名单/深度校验并分级 warn/error；MCP 增路径寻址分支（有 path 先按 `resolveElementPath` 定位，无 path 保留 `findUnique`），`assertSafeChanges` 对路径工具同样生效。
- [ ] **Step 4: 运行** `npm test -w @worm-print-platform/contract -- nested-elements` 与 `npm test -w @worm-print-platform/mcp -- template-operations`，确认全绿。
- [ ] **Step 5: Commit** —— `git commit -m "feat(contract+mcp): 嵌套契约递归校验与 MCP 路径寻址"`。

---

## Task 8: 集成验收与回归

**Files:**
- 无代码改动；产出验收记录到本次会话输出，不新建文档。

**Interfaces:**
- Consumes: 前面七个任务的可执行产物。

**Steps:**
- [ ] **Step 1: 代码检查** —— `git diff` 审查命名、包边界、类型约定、是否外科手术式；确认用户未提交改动未被混入。
- [ ] **Step 2: 构建验证** —— `npm run build`，必要时按改动范围运行对应 workspace 构建。
- [ ] **Step 3: 运行验证** —— 按验收清单加载 `.agents/skills/worm-print-acceptance/SKILL.md`，执行对应矩阵；跑全量 `npm test`。
- [ ] **Step 4: 强制回归** —— `npm run test:table-compat`（Task 2/4/6 涉及表格嵌套）、`npm run test:pagination`（若任一改动影响分页则必跑并确认 `packages/core/src/render/pagination-engine.ts` 未被破坏）；本需求不碰 PDF/OFD 导出链路，不跑 `export:lab`。
- [ ] **Step 5: 验收标准逐条核对** —— 对照需求 §5 的 1–8 条，逐条给出证据（测试名/命令输出）；第 9 条（真机打印与真实 MCP 会话）明确列入发布验收缺口，不作为本次自动证据。

---

## Self-Review（执行前由 owner 复核）

- **Spec 覆盖**：R1→Task1，R2/R7→Task2，R3/R4→Task3，R5→Task4，R6→Task5，R8/R9→Task6，R10→Task7；需求 §7 三项确认列在「前置确认」。无孤儿需求。
- **类型一致**：`ElementPath` / `elementPathKey` / `nestedSelection` / `drillPath` / `cellCanvasPath` 名称全计划统一；`WriteOp` 仅在 Task6 定义与使用。
- **比例**：计划以测试断言与签名为骨架，未转录函数体；代码体仅出现在算法不确定的 `writeAtPath` 分支约定。
- **缺口**：真机打印、真实 MCP 会话、owner 三项确认未纳入自动任务，按需求 §5 第 9 条归入发布验收缺口。
