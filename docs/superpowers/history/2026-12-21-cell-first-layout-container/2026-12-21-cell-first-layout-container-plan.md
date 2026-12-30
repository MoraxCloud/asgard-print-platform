# 单元格首个布局容器：方案 1 主入口与方案 2 次级入口实施计划

> **执行方式：** Task 1–9 按顺序逐项执行，每个任务先写失败测试、确认失败、再实现、最后跑通；Task 10–11 是只读验收，不写失败测试。

**Goal:** 让表格单元格的第一个 `div` 布局容器可以从属性台、右键菜单和素材台一步创建（`left/top/width/height = 0` 继承内容盒），并让空单元格也能从属性台/右键菜单进入“嵌套容器编辑区域”先添加再编辑。

**Architecture:** 复用既有独立作用域舞台（`drillPath` + `scopePath`）、`ElementPath`、`scopeContentBox`、`resolveInheritedNestedBox` 与 `recordHistory`。`packages/core` 只补容器放置拒绝原因这一条纯规则；`packages/canvas` 的 `DesignerStore` 负责首层 `div` 创建、守卫、单元格路径推导与单条历史；`shell/scope-stage.ts` 补空态快捷添加；`shell/table-props.ts`、`shell/table.ts` 与 `shell/panels.ts` 提供入口；新 `shell/scope-steps.ts` 提供步骤条与“下一步”。不新增第二套作用域系统。

**Tech Stack:** TypeScript strict、纯 TS core、原生 Custom Elements + Shadow DOM、Vitest + happy-dom、Playwright（真实 Chromium）、npm workspaces。

**Spec:** `docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container-requirements.md`（关联 `docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md`）

## Global Constraints

- 全程简体中文；实施时只改各任务 **Files** 列出的文件，禁止改原型、需求文档与 `.memory/`。
- 工作区已有未提交文件 `.memory/INDEX.md`、原型 HTML 与需求文档，禁止改动或覆盖。
- 单位铁律：模板几何只用 `mm`，字号/边框只用 `pt`；CSS px 只用于设计器 DOM 量测与面板样式，写回前必须经 `packages/core/src/unit-system.ts` 换算。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主；跨包引用只走 `package.json` 的 `exports` 子路径；`canvas` 仅 `src/vue3/*` 可 import `vue`。
- 单一真源：样式只改 `packages/core/src/styles/designer.css`（必要时 `theme.css`）后运行 `npm run styles -w @worm-print-platform/canvas`；不手改 `packages/canvas/src/styles/designer.css`、主题派生文件或 `dist/`。文案走 `packages/core/src/i18n`，同步 zh/en/th 与 `locale-keys.json`。
- 安全与同构：禁止 `eval`、`new Function` 与未净化 HTML 注入；不改模板 JSON schema、渲染/分页/导出算法；不新增依赖。
- 实施阶段默认保留未提交改动，不执行 `git commit` / `git add` / `git push` / `git reset`，提交由用户另行决定。

## Review Focus

1. **锁定表格双击语义变化**：现有 `expression-dblclick.spec.ts` 断言锁定表格双击派发 `dblclick-cell` 宿主事件；本需求要求“只选中、不打开表达式编辑器”，该断言必须按新语义更新，属于对外事件行为变化，评审时需确认。
2. **拖放失败不得回落到整页**：`onDrop` 当前在嵌套创建返回 `null` 时继续走页面顶层 `addElement`；首层 `div` 被拒绝（上限/锁定/合并）时若回落，会把容器加到纸张顶层，必须提前 return。
3. **空单元格与图层树**：`collectLayerTree` 继续跳过空单元格；不得为了入口而让空单元格出现在图层树。
4. **历史条数**：首层 `div` 创建必须只记一条历史；不能复用一个内部也会 `recordHistory` 的路径造成两条。
5. **选中来源与多选**：`setTableSelection` 会清空 `nestedSelection`；`selectedTableCellPath()` 必须优先读 `tableSelection`，且 `r1 !== r2 || c1 !== c2` 时返回 `null`，不能把多选当单格。
6. **步骤条是新产品组件**：仓库当前没有步骤条，落点、状态模型、根/非根判断与窄屏换行都在本计划内定义；不能只在原型里存在。
7. **继承几何**：`0` 是语义哨兵，不是 0 尺寸；显示层必须继续经 `resolveInheritedNestedBox`，不能把 0 当缺失值改写出厂宽高。

---

## 原型对照与评审专用元素

原型：`docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container.html`。

以下元素判定为**评审专用，不进入产品**，理由是它们只改变原型演示说明，不改变任何产品数据或入口：

| 原型元素 | 判定 | 证据与理由 |
| --- | --- | --- |
| 顶部“方案 1 · 主入口 / 方案 2 · 次级 / 对照”切换 | 评审控件 | 原型 L301–305 的 `role="tablist"`；L1351 `case 'scheme'` 只改 `state.scheme`，进而只影响 L1161–1177 说明横幅与 L1196–1245 步骤演示分支。需求 §0.1 已固定主次，§14 明确该切换“仅改变说明横幅与步骤条演示路径，不反转主次”。 |
| “重置原型”按钮 | 评审控件 | 只恢复内存演示数据（L1408–1420）；2026-12-20 设计文档 §7 第 5 条明确产品没有默认布局快照，用撤销/重做代替。 |
| 表达式编辑器弹层与 toast | 原型替身 | 产品已有真实表达式编辑器与 `scopeNotice`/宿主提示；只对照语义，不照搬 DOM。 |
| 表格/纸张/示意数据 | 原型替身 | 产品使用真实 `<print-designer>`、表格与模板数据。 |

其余交互均属产品范围并逐项落任务：步骤条与“下一步”、属性台空态主次按钮、右键菜单、状态提示、作用域舞台、锁定/合并禁用解释、键盘与 700×600 响应式。原型中“进入作用域”菜单项由本计划的次级“进入格内布局编辑”统一承担（空/非空同一能力），不另设重复项；原型“下一步：选中空单元格”在产品中没有确定目标，改为无选中时第 1 步为当前步、下一步 `aria-disabled` 并解释。

---

## 现有能力复用与文件结构

| 能力 | 现有位置 | 本计划用法 |
| --- | --- | --- |
| 作用域路径与直接子节点 | `packages/core/src/designer/element-path.ts` | `resolveScopeTarget`、`resolveScopeDirectChildren`、`appendChildElementPath`、`isDirectChildElementPath` 原样复用 |
| 容器规则 | `packages/core/src/designer/container-rules.ts` | 新增拒绝原因查询，`canPlaceContainerChild` 委托它 |
| 0 哨兵显示 | `packages/canvas/src/core/nested-box.ts` | `resolveInheritedNestedBox` 原样复用 |
| 内容盒 | `packages/canvas/src/core/store.ts` | `scopeContentBox` 原样复用 |
| 作用域进入 | `packages/canvas/src/print-designer.ts` | `openDrillPath`、`canEnterScope` 原样复用；空单元格已允许 |
| 作用域舞台 | `packages/canvas/src/shell/scope-stage.ts` | 只补空态、快捷添加与区域标题 |
| 属性台单元格组 | `packages/canvas/src/shell/table-props.ts` | 替换现有 `nestedCellEnter` 条件 |
| 单元格右键菜单 | `packages/canvas/src/shell/table.ts` | 在 `renderTableContextMenu` 顶部加两项 |
| 图层行 | `packages/canvas/src/shell/panels.ts` | 单元格行加行内“编辑”按钮 |
| 状态栏 | `packages/canvas/src/shell/panels.ts` | 作用域时显示区域名与路径 |

新增文件：

- `packages/canvas/src/shell/scope-steps.ts`：步骤条状态模型与渲染（Task 6）。
- `packages/canvas/src/shell/scope-reasons.ts`：拒绝原因枚举 → i18n key 的唯一映射（Task 3）。
- `packages/canvas/src/shell/menu-nav.ts`：右键菜单键盘焦点计算的纯函数（Task 5）。
- 测试：`packages/canvas/src/core/__tests__/cell-layout-container.spec.ts`、`packages/canvas/src/__tests__/cell-layout-entry.spec.ts`、`packages/canvas/src/shell/__tests__/cell-layout-props.spec.ts`、`packages/canvas/src/shell/__tests__/scope-steps.spec.ts`、`packages/canvas/src/shell/__tests__/menu-nav.spec.ts`、`packages/canvas/src/shell/__tests__/scope-reasons.spec.ts`。

**统一原因事件契约（采用方案 A）：** shell 渲染模块（`table-props.ts`、`table.ts`、`panels.ts`、`scope-steps.ts`）不得调用 `print-designer.ts` 的私有 `showScopeNotice`。新增 call site 一律派发 `scope-notice`，载荷为 `ReasonMessage = { key: string; params?: Record<string, string | number> }`（`table.ts` 使用注入的 `fire`，其余用 `ctx.fire`）；`print-designer.ts` 的 `case 'scope-notice'` 为兼容既有字符串调用，接受 `string | ReasonMessage`，内部归一化为 `{ key, params }` 后调用 `showScopeNotice(scopeMessage(key, params))`，禁止 `String(reason)` 产生 `[object Object]`。禁用控件保持可聚焦，点击、Enter 或 Space 都派发该事件；测试必须同时断言事件载荷与最终 `.scope-stage-notice` 文本。

---

### Task 1: Core 容器放置拒绝原因

**Files:**
- Modify: `packages/core/src/designer/container-rules.ts`
- Modify: `packages/core/src/designer/container-rules.test.ts`

**Interfaces:**
- Consumes: 现有 `getAllowedChildTypes`、`tableCellDivDepthExceeded`、`divDepthExceeded`、`cellDepthExceeded`。
- Produces:
  ```ts
  export type ContainerChildRejection =
    | 'type-not-allowed'
    | 'table-cell-div-limit'
    | 'div-depth-limit'
    | 'cell-depth-limit'

  export function containerChildRejection(
    host: ContainerHost,
    childType: string,
    ancestorContainerTypes: readonly string[],
  ): ContainerChildRejection | null
  ```
  判定顺序：类型白名单 → `div` 的表格单元格上限 → `div` 通用上限 → `cell` 上限。`canPlaceContainerChild` 改为 `return containerChildRejection(...) === null`，行为与现状逐项一致。

- [ ] **Step 1: 写失败测试**：在 `container-rules.test.ts` 增加断言：`('tableCell','div',['table'])` 为 `null`；`('tableCell','div',['table','div'])` 为 `'table-cell-div-limit'`；`('div','div',['div'])` 为 `null`；`('div','div',['div','div'])` 为 `'div-depth-limit'`；`('div','text',['div'])` 为 `'type-not-allowed'`；`('cell','div',['cell'])` 与 `('cell','cell',['cell'])` 均为 `'type-not-allowed'`；对现有 `canPlaceContainerChild` 用例逐条断言 `=== (containerChildRejection(...) === null)`。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-rules`，确认因 `containerChildRejection` 未定义失败。
- [ ] **Step 3: 实现并导出**：按上述顺序实现；`packages/core/src/designer/index.ts` 若为显式导出则补上类型与函数（当前 `container-rules` 为通配导出时无需改）。
- [ ] **Step 4: 运行验证**：同一命令全绿；再跑 `npm test -w @worm-print-platform/core` 确认无回归。

---

### Task 2: Store 单元格首层布局容器创建

**Files:**
- Modify: `packages/canvas/src/core/store.ts`（`addNestedElement` 之后新增方法；导入 `appendChildElementPath`）
- Create: `packages/canvas/src/core/__tests__/cell-layout-container.spec.ts`

**Interfaces:**
- Consumes: `resolveTableCellPath`、`createRuntimeElement('div')`、`recordHistory`、`setNestedSelection`、`emit`。
- Produces:
  ```ts
  export type CellLayoutRejection = 'invalid-path' | 'locked' | 'merged' | 'has-div'

  cellLayoutAddRejection(cellPath: ElementPath): CellLayoutRejection | null
  addLayoutContainerToCell(cellPath: ElementPath): { element: RuntimeElement; path: ElementPath } | null
  ```
- `cellLayoutAddRejection` 顺序：路径解析失败 → `'invalid-path'`；`table.options.locked === true` → `'locked'`（产品只有表格级锁定，不引入 `cell.locked`）；`cell.merged === true` → `'merged'`；`children` 中已有类型为 `div` 的子元素 → `'has-div'`；否则 `null`。
- `addLayoutContainerToCell`：先调用上面的守卫；通过后 `const el = createRuntimeElement('div')`，覆盖 `el.options.left/top/width/height = 0`（不覆盖 `padding`，保持出厂 `0`），把 `children` 追加进该单元格；只调用一次 `recordHistory()`，再 `setNestedSelection(appendChildElementPath(cellPath, el.id))` 并 `emit()`。失败返回 `null`，不改模板、不记历史。

- [ ] **Step 1: 写失败测试**：新建 `cell-layout-container.spec.ts`，直接构造 `DesignerStore`（沿用 `store.spec.ts` 的夹具方式）。断言：① 空单元格创建后 `children` 长度 1，`left/top/width/height === 0`，`padding === 0`，`direction === 'row'`、`columns === 0`、`gapX === 1`、`wrap === true`、`overflow === 'hidden'`、`children` 为 `[]`；② 已有 1 个文本时仍创建，文本仍在 `children[0]`；③ 历史长度只 +1，撤销后 `children` 回到创建前；④ 第二次调用返回 `null` 且历史长度不变，原因为 `'has-div'`；⑤ 锁定表格返回 `'locked'`、合并从属格返回 `'merged'`、无效路径返回 `'invalid-path'`，三者都不写历史；⑥ `nestedSelection` 等于新子节点路径；⑦ 所有写回的几何值是数字且无 `px` 字符串。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- cell-layout-container`，确认方法不存在。
- [ ] **Step 3: 实现两个方法**：复用 `resolveTableCellPath` 定位单元格；`children` 不存在时创建数组；历史在插入前记录一次。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 3: 作用域新增能力、共享路径推导、三语文案与空态舞台

**Files:**
- Modify: `packages/canvas/src/core/store.ts`
- Modify: `packages/canvas/src/shell/scope-stage.ts`
- Modify: `packages/canvas/src/shell/panels.ts`（新增 `elementTypeLabel`，`renderStatusBar` 增加作用域项）
- Modify: `packages/canvas/src/print-designer.ts`（处理 `scope-quick-add`）
- Create: `packages/canvas/src/shell/scope-reasons.ts`
- Create: `packages/canvas/src/shell/__tests__/scope-reasons.spec.ts`
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`
- Regenerate: `packages/core/src/i18n/locale-keys.json`（`npm run i18n:keys -w @worm-print-platform/core`）
- Modify: `packages/canvas/src/shell/__tests__/scope-stage.spec.ts`
- Modify: `packages/canvas/src/core/__tests__/nested-selection.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `containerChildRejection`、Task 2 的 `addLayoutContainerToCell`、现有 `resolveScopeTarget`、`getAncestorContainerTypes`。
- Produces（`DesignerStore` 方法）:
  ```ts
  nearestTableCellPath(path: ElementPath): ElementPath | null
  selectedTableCellPath(): ElementPath | null
  scopeAddRejection(scope: ElementPath, type: string): ScopeAddRejection | null
  scopeHostType(scope: ElementPath): ContainerHost | null
  ```
  - `nearestTableCellPath`：从末步向前找最近 `relation: 'cell'`，返回其前缀路径；没有返回 `null`。
  - `selectedTableCellPath`：若 `tableSelection` 存在，`r1 !== r2 || c1 !== c2` 直接返回 `null`，否则返回该单格路径；否则对 `nestedSelection` 调 `nearestTableCellPath`；都没有返回 `null`。
  - `ScopeAddRejection = 'invalid-scope' | 'locked' | 'merged' | 'has-div' | ContainerChildRejection`；`scopeAddRejection` 复用 `addNestedElement` 的上下文算法：单元格作用域先经 `resolveTableCellPath` 取所属表格与单元格，`table.options.locked === true` → `'locked'`、`cell.merged === true` → `'merged'`；元素作用域取 `div`/`cell`，`options.locked === true` → `'locked'`。无锁定/合并时，若宿主为 `tableCell` 且 `type === 'div'`，先调用 `cellLayoutAddRejection(scope)`，其 `'has-div'` 直接返回（`containerChildRejection` 只看祖先链，看不到同级已有 `div`）；随后按 `getAncestorContainerTypes(template, scope)` 组装祖先类型（作用域元素类型等于宿主类型时追加宿主类型），调用 `containerChildRejection`。
- `scope-reasons.ts` 无翻译依赖的纯映射（消费方 Task 4/5/6/8；shell 用 `tr(ctx, key, params)`，`print-designer` 用 `scopeMessage(key, params)`）:
  ```ts
  export interface ReasonMessage { key: string; params?: Record<string, string | number> }
  export function cellLayoutRejectionReason(rejection: CellLayoutRejection): ReasonMessage
  export function scopeAddRejectionReason(
    rejection: ScopeAddRejection,
    host: ContainerHost | null,
  ): ReasonMessage
  ```
  - `cellLayoutRejectionReason`：`invalid-path` → `canvas.scopeInvalidTarget`；`locked` → `canvas.scopeLockedCell`；`merged` → `canvas.scopeMergedCell`；`has-div` → `canvas.scopeMaxTableCellDiv`。
  - `scopeAddRejectionReason`：`invalid-scope` → `canvas.scopeInvalidTarget`；`locked` → `canvas.scopeLockedCell`；`merged` → `canvas.scopeMergedCell`；`has-div` / `table-cell-div-limit` → `canvas.scopeMaxTableCellDiv`；`div-depth-limit` → `canvas.scopeMaxDivDepth`；`cell-depth-limit` → `canvas.scopeCellOnlyLeaves`；`type-not-allowed` 按 `host`：`div` → `canvas.scopeDivOnlyAccepts`、`cell` → `canvas.scopeCellOnlyLeaves`、其余 → `canvas.scopeInvalidTarget`。
- `scope-stage.ts`：`children.length === 0` 时渲染 `.scope-empty`（`data-scope-empty`）：
  - 标题按 `scopeHostType`：单元格 `canvas.scopeEmptyCellTitle`、`div` `canvas.scopeEmptyDivTitle`、`cell` `canvas.scopeEmptyBlockTitle`。
  - 说明按宿主：`canvas.scopeEmptyCellHint` / `canvas.scopeEmptyDivHint` / `canvas.scopeEmptyBlockHint`。
  - 快捷按钮 `['div','cell','text']`：`class="pd-button small"`、`data-scope-quick-add="<type>"`、只用 `aria-disabled="true|false"`（**不加原生 `disabled`**，保持可聚焦），`title` 为原因；点击时无论是否禁用都走 `ctx.fire('scope-quick-add', { type })`，由 `print-designer` 决定执行或提示原因。
- `print-designer.ts` `case 'scope-quick-add'`：必须有 `drillPath`；先查 `scopeAddRejection`，失败时 `const msg = scopeAddRejectionReason(rejection, this.store.scopeHostType(drillPath)); this.showScopeNotice(this.scopeMessage(msg.key, msg.params))` 并 return；成功时若当前作用域末步为 `cell` 且 `type === 'div'` 调 `addLayoutContainerToCell`，返回 `null` 则重算原因并提示（不得提示成功），否则调 `addNestedElement(drillPath, { type })`，同样在 `null` 时提示原因；只有真实创建成功才提示 `canvas.scopeAddedChild`。
- 舞台顶部编辑栏增加 `.scope-region-label`（`data-scope-region`），文本 `canvas.scopeEditingRegion`；`canvas.scopeLabel` 继续只表示“当前作用域”。
- 状态栏作用域时增加 `.status-scope`（`data-status-scope`），文本 `canvas.scopeStatus`，参数 `path: scopePathLabel(ctx, scope)`。

**三语文案（Task 3 一次性补齐全部新增 key，后续任务只引用）**

| key | zh | en | th |
| --- | --- | --- | --- |
| `canvas.scopeEditingRegion` | 嵌套容器编辑区域 | Nested container editing | พื้นที่แก้ไขคอนเทนเนอร์ซ้อน |
| `canvas.scopeStatus` | 编辑区域：嵌套容器编辑区域 · {path} | Editing: nested container · {path} | พื้นที่แก้ไข: คอนเทนเนอร์ซ้อน · {path} |
| `canvas.scopeEmptyCellTitle` | 当前单元格暂无子元素 | This cell has no children yet | เซลล์นี้ยังไม่มีรายการย่อย |
| `canvas.scopeEmptyDivTitle` | 当前布局容器暂无子元素 | This layout container is empty | คอนเทนเนอร์เลย์เอาต์นี้ยังว่าง |
| `canvas.scopeEmptyBlockTitle` | 当前区块暂无子元素 | This block is empty | บล็อกนี้ยังว่าง |
| `canvas.scopeEmptyCellHint` | 可从素材台拖入布局容器/元素，或使用下方快捷添加。添加后仍留在当前作用域继续编辑。 | Drag from the palette or use quick add. You stay in this scope. | ลากจากแฟ้มวัสดุหรือใช้การเพิ่มด่วน หลังเพิ่มแล้วจะยังอยู่ในขอบเขตนี้ |
| `canvas.scopeEmptyDivHint` | 布局容器只接受区块或子布局容器。 | A layout container accepts blocks or nested containers only. | คอนเทนเนอร์เลย์เอาต์รับเฉพาะบล็อกหรือคอนเทนเนอร์ย่อย |
| `canvas.scopeEmptyBlockHint` | 区块内只允许叶子元素（文本、字段、条码等）。 | A block accepts leaf elements only. | บล็อกรับได้เฉพาะองค์ประกอบปลายทาง |
| `canvas.scopeQuickAdd` | ＋ {type} | ＋ {type} | ＋ {type} |
| `canvas.scopeAddedChild` | 已添加「{type}」到当前作用域。 | Added {type} to this scope. | เพิ่ม {type} ในขอบเขตนี้แล้ว |
| `canvas.scopeAddedLayout` | 已添加布局容器（left/top/width/height = 0，继承内容盒），可双击进入编辑。 | Layout container added with inherited box. Double-click to edit. | เพิ่มคอนเทนเนอร์เลย์เอาต์แล้ว (สืบทอดกล่องเนื้อหา) ดับเบิลคลิกเพื่อแก้ไข |
| `canvas.scopeKeepSiblings` | 原有 {count} 个直接子元素保留在单元格层。 | {count} existing direct children stay at cell level. | รายการย่อยเดิม {count} รายการยังคงอยู่ที่ระดับเซลล์ |
| `canvas.scopeMaxTableCellDiv` | 单元格内最多 1 层布局容器。 | At most one layout container per cell. | คอนเทนเนอร์เลย์เอาต์ได้สูงสุด 1 ชั้นต่อเซลล์ |
| `canvas.scopeMaxDivDepth` | 布局容器最多嵌套 2 层。 | Layout containers nest at most two levels. | คอนเทนเนอร์เลย์เอาต์ซ้อนได้สูงสุด 2 ชั้น |
| `canvas.scopeDivOnlyAccepts` | 布局容器只接受区块或子布局容器。 | A layout container only accepts blocks or nested containers. | คอนเทนเนอร์เลย์เอาต์รับเฉพาะบล็อกหรือคอนเทนเนอร์ย่อย |
| `canvas.scopeCellOnlyLeaves` | 区块内只允许叶子元素。 | A block only accepts leaf elements. | บล็อกรับได้เฉพาะองค์ประกอบปลายทาง |
| `canvas.scopeLockedCell` | 单元格已锁定，仅可选中查看。 | The cell is locked and can only be selected. | เซลล์ถูกล็อก เลือกดูได้เท่านั้น |
| `canvas.scopeMergedCell` | 合并从属单元格不支持，请编辑主单元格。 | The merged cell cannot be edited; use the main cell. | เซลล์รวมไม่รองรับ กรุณาแก้ไขเซลล์หลัก |
| `canvas.scopeInvalidTarget` | 目标不存在或已被删除。 | The target no longer exists. | เป้าหมายไม่มีอยู่แล้ว |
| `canvas.scopeMultiCell` | 请只选择一个单元格。 | Select a single cell. | กรุณาเลือกเซลล์เดียว |
| `propertyPanel.addFirstLayoutContainer` | 添加布局容器 | Add layout container | เพิ่มคอนเทนเนอร์เลย์เอาต์ |
| `propertyPanel.scopeEnterCell` | 进入格内布局编辑 | Edit layout inside cell | แก้ไขเลย์เอาต์ในเซลล์ |
| `propertyPanel.menuPrimaryTag` | 主入口 | Primary | หลัก |
| `propertyPanel.menuSecondaryTag` | 次级 | Secondary | รอง |
| `panels.editCellLayout` | 编辑 | Edit | แก้ไข |
| `panels.editCellLayoutAria` | 编辑单元格（第 {row} 行、第 {col} 列）的格内布局 | Edit layout in cell row {row}, column {col} | แก้ไขเลย์เอาต์ในเซลล์แถว {row} คอลัมน์ {col} |
| `canvas.stepsSelectCell` | 选中单元格 | Select cell | เลือกเซลล์ |
| `canvas.stepsAddDiv` | 添加布局容器 | Add layout container | เพิ่มคอนเทนเนอร์เลย์เอาต์ |
| `canvas.stepsEnterScope` | 进入格内布局编辑 | Enter cell layout | เข้าสู่เลย์เอาต์ในเซลล์ |
| `canvas.stepsEditInScope` | 逐层进入或返回退出 | Drill in or exit | เข้าทีละชั้นหรือออก |
| `canvas.stepsNext` | 下一步：{action} | Next: {action} | ถัดไป: {action} |
| `canvas.stepsSelectFirst` | 请先在画布中选择一个单元格。 | Select a cell on the canvas first. | กรุณาเลือกเซลล์บนผืนผ้าใบก่อน |

- [ ] **Step 1: 写失败测试**：
  - `scope-stage.spec.ts`：① 空单元格作用域渲染 `.scope-empty`、正确标题/说明与 3 个快捷按钮；② 已存在 1 个 `div` 时 `div` 按钮 `aria-disabled="true"`、无 `disabled` 属性、可聚焦、`title` 为上限原因，点击出现原因提示且模板与历史不变；③ `div` 作用域中文本按钮同上并提示 `divOnlyAccepts`，区块可执行；④ `cell` 作用域中 `div`/`cell` 同上并提示 `cellOnlyLeaves`，文本可执行；⑤ 连续添加两个区块得到两个同级直接子节点；⑥ 在单元格作用域点 `＋ 布局容器` 后新 `div` 的四个几何字段为 0、历史 +1；⑦ 编辑栏存在 `[data-scope-region]` 且文本为“嵌套容器编辑区域”，状态栏存在 `[data-status-scope]`。
  - `nested-selection.spec.ts`：⑧ 单格 `tableSelection` 返回对应 `cell` 路径；⑨ 多选（r1≠r2 或 c1≠c2）返回 `null`；⑩ 无 `tableSelection` 时从深层 `nestedSelection` 取最近 `cell` 前缀；⑪ 两者都无返回 `null`。
  - `scope-reasons.spec.ts`：每个枚举值映射到预期 key；`type-not-allowed` 在宿主 `div` 下为 `canvas.scopeDivOnlyAccepts`、在宿主 `cell` 下为 `canvas.scopeCellOnlyLeaves`；未知值回落 `canvas.scopeInvalidTarget`。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- scope-stage nested-selection scope-reasons`，确认新断言失败。
- [ ] **Step 3: 实现 store 查询、共享路径推导、原因映射、空态、快捷添加、区域标题与状态栏**；在三个语言文件补齐上表并运行 `npm run i18n:keys -w @worm-print-platform/core`。
- [ ] **Step 4: 运行验证**：上述命令全绿；`npm run i18n:check -w @worm-print-platform/core` 通过。

---

### Task 4: 属性台主次入口

**Files:**
- Modify: `packages/canvas/src/shell/table-props.ts`
- Modify: `packages/canvas/src/print-designer.ts`（新增 `cell-add-layout-container` / `cell-enter-layout` 分支与原因提示）
- Modify: `packages/canvas/src/shell/__tests__/scope-panel.spec.ts`

**Interfaces:**
- Consumes: Task 2 `cellLayoutAddRejection` / `addLayoutContainerToCell`，Task 3 `selectedTableCellPath` / `scope-reasons`，现有 `ctx.store.canEnterScope`。
- Produces：属性台“表格单元格”组内 `.cell-layout-actions`：
  - 主按钮 `data-add-cell-layout`、`class="pd-button small primary"`、文案 `propertyPanel.addFirstLayoutContainer`；先取 `cellPath = selectedTableCellPath()`：为 `null` 时禁用，原因多选取 `canvas.scopeMultiCell`、其余取 `canvas.scopeInvalidTarget`；非 `null` 时再看 `cellLayoutAddRejection(cellPath)`。使用 `aria-disabled`（不加原生 `disabled`），`title` 写原因。
  - 次按钮保留 `data-scope-enter-cell`、`class="pd-button small scope-enter-btn"`、文案 `propertyPanel.scopeEnterCell`；仅当 `!ctx.scopePath && cellPath && store.canEnterScope(cellPath)` 可执行，同样只用 `aria-disabled`；`cellPath` 为 `null` 或不可进入时 title 写原因（多选 `canvas.scopeMultiCell`、锁定/合并取对应原因）。
  - `cellPath = store.selectedTableCellPath()`；多选时为 `null`，两个按钮 `aria-disabled="true"` 且原因为 `canvas.scopeMultiCell`；`sel.r1/c1` 是实际单元格（合并从属格因此得到 `merged` 原因），不用 `findMainCell` 后的主格。
  - 点击处理：`aria-disabled` 时 `ctx.fire('scope-notice', reason)`，否则派发对应事件。
- `print-designer.ts`：
  - `cell-add-layout-container`：接收 `ElementPath`；成功时提示 `canvas.scopeAddedLayout`，若创建前该格已有 `n` 个直接子元素再追加 `canvas.scopeKeepSiblings`；`addLayoutContainerToCell` 返回 `null` 时重算 `cellLayoutAddRejection` 并提示原因，绝不提示成功。
  - `cell-enter-layout`：接收 `ElementPath`；`canEnterScope` 通过则直接 `openDrillPath(path)`（不派发 `dblclick-cell`，不记历史），否则提示原因。

- [ ] **Step 1: 写失败测试**：扩展 `scope-panel.spec.ts`：① 选中空单元格（设置 `tableSelection`）后同时出现主/次按钮；② 点主按钮后单元格多 1 个 `div` 且几何全 0；③ 点次按钮进入空作用域，模板与历史不变；④ 已有 `div` 时主按钮 `aria-disabled="true"` 并带上限 title，次按钮仍可用；⑤ 锁定表格与合并从属格两个按钮都 `aria-disabled="true"` 且 title 为对应原因，点击收到 `scope-notice` 载荷 `{ key: 'canvas.scopeLockedCell' | 'canvas.scopeMergedCell' }`，最终提示文本为对应译文且不含 `[object Object]`；⑥ 多选时两个按钮 `aria-disabled="true"`、原因 `scopeMultiCell`；⑦ 已有文本的单元格点主按钮后文本保留且出现“保留”提示；⑧ 现有“非空单元格属性台按钮可进入作用域”用例保持通过。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- scope-panel`，确认失败。
- [ ] **Step 3: 实现属性台按钮与事件分支**；复用 Task 3 已补齐的 `propertyPanel.addFirstLayoutContainer` 与 `propertyPanel.scopeEnterCell` 文案，不重复改 i18n。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 5: 右键菜单、图层行内编辑与菜单键盘

**Files:**
- Modify: `packages/canvas/src/shell/table.ts`（`menuItem` 支持 `badge`/`tabindex`/`role`/`aria-describedby`；`renderTableContextMenu` 顶部加两项并挂键盘处理）
- Modify: `packages/canvas/src/shell/panels.ts`（单元格图层行加行内“编辑”）
- Modify: `packages/canvas/src/shell/canvas.ts`（通用右键菜单项补 `role`/`tabindex`）
- Create: `packages/canvas/src/shell/menu-nav.ts`
- Modify: `packages/canvas/src/print-designer.ts`（`layer-mousedown` 锁定/合并原因；菜单打开后聚焦首项）
- Create: `packages/canvas/src/shell/__tests__/menu-nav.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/layer-tree.spec.ts`

**Interfaces:**
- Consumes: Task 2/3 守卫、`selectedTableCellPath`、`scope-reasons`，现有 `renderTableContextMenu`、`TableFire`、`layer-mousedown`。
- Produces:
  ```ts
  nextMenuFocusIndex(count: number, current: number, key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'): number
  ```
  循环规则：Down/Up 在 `[0, count)` 内回绕，Home = 0，End = `count - 1`。
- 表格右键菜单顶部（结构操作之前）：
  - 主项 `data-cell-menu="add-layout"`，`badge` 为 `propertyPanel.menuPrimaryTag`（“主入口”），禁用条件同属性台主按钮，点击可用项 `fire('cell-add-layout-container', cellPath)`，禁用项 `fire('scope-notice', reason)`。
  - 次项 `data-cell-menu="enter-layout"`，`badge` 为 `propertyPanel.menuSecondaryTag`（“次级”），禁用条件同属性台次按钮，点击可用项 `fire('cell-enter-layout', cellPath)`，禁用项 `fire('scope-notice', reason)`。
  - 两项均 `aria-disabled`、可聚焦、带可见 `.menu-item-reason` 文本，并通过 `aria-describedby` 指向该原因节点；不能只靠 `title`。
- 菜单容器 `.table-ctx-menu` 与 `.context-menu` 增加 `role="menu"`；菜单项 `role="menuitem"`、`tabindex="-1"`；打开后 `requestAnimationFrame` 聚焦第一个菜单项。`onKeydown`：ArrowDown/Up/Home/End 移动焦点，Enter/Space 触发当前项（禁用项改派 `scope-notice`），Escape 关闭。
- 图层行：仅 `!scope && isCellNode` 时追加 `.layer-edit-cell` 按钮（`data-layer-edit-cell`，`aria-label` 为 `panels.editCellLayoutAria`，文案 `panels.editCellLayout`）；锁定表格/合并时 `aria-disabled="true"`（不加原生 `disabled`）并带可见 title 原因，保持可聚焦；点击时禁用则 `ctx.fire('scope-notice', reason)`，否则 `ctx.fire('cell-enter-layout', node.path)`。
- `layer-mousedown` 双击可进入容器但 `canEnterScope` 为 false 时，由 `print-designer` 按末步/元素状态 `showScopeNotice` `canvas.scopeLockedCell`、`canvas.scopeMergedCell` 或 `canvas.scopeInvalidTarget`，不改作用域与选中。

- [ ] **Step 1: 写失败测试**：`menu-nav.spec.ts` 覆盖回绕/边界；`layer-tree.spec.ts` 覆盖：① 空单元格不出现图层节点；② 非空单元格行有“编辑”按钮，点击进入作用域；③ 锁定表格/合并单元格按钮 `aria-disabled="true"`、可聚焦、点击收到 `scope-notice` 载荷 `{ key }` 且最终提示文本为对应译文；④ 菜单包含主项在次项之前、badge 正确，点主项创建 `div`，点次项进入作用域；⑤ 菜单 ArrowDown/End/Home/Enter/Escape 的焦点与动作，禁用项 Enter 收到 `scope-notice`；⑥ 双击锁定表格/合并图层节点不进入并出现提示。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- menu-nav layer-tree`，确认失败。
- [ ] **Step 3: 实现菜单项、键盘、图层按钮与提示**；复用 Task 3 已补齐文案。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 6: 步骤条与“下一步”

**Files:**
- Create: `packages/canvas/src/shell/scope-steps.ts`
- Modify: `packages/canvas/src/shell/canvas.ts`（整页分支与舞台分支都挂步骤条）
- Modify: `packages/canvas/src/print-designer.ts`（处理 `cell-add-layout-container` / `cell-enter-layout` / `drill-up` / `drill-close` 的按钮分发，复用 Task 4 分支）
- Create: `packages/canvas/src/shell/__tests__/scope-steps.spec.ts`

**Interfaces:**
- Consumes: `ctx.scopePath`、`ctx.scopeRootPath`、`ctx.store.selectedTableCellPath()`、Task 2/3 守卫与原因、`elementPathKey`/`sameElementPath`。
- Produces:
  ```ts
  export interface ScopeStepState {
    steps: { id: 'select' | 'add-div' | 'enter' | 'edit'; labelKey: string; status: 'done' | 'current' | 'todo' }[]
    next: { action: string; arg?: unknown; labelKey: string; disabled: boolean; reasonKey?: string }
  }
  export function scopeStepModel(
    store: DesignerStore,
    input: { scope: ElementPath | null; scopeRootPath: ElementPath | null },
  ): ScopeStepState
  export function renderScopeSteps(ctx: ShellCtx): El
  ```
- `scopeStepModel`：
  - 作用域激活时前三步 `done`、最后一步（`edit`）`current`；`input.scopeRootPath` 为空或与 `scope` 相等（`sameElementPath`）时 `next = { action: 'drill-close', labelKey: 'canvas.scopeExit' }`，否则 `next = { action: 'drill-up', labelKey: 'canvas.drillUp' }`。
  - 整页且 `selectedTableCellPath()` 非空：无 `div` → 第 2 步 current，next = `cell-add-layout-container`；有 `div` → 第 3 步 current，next = `cell-enter-layout`；两者都只因锁定/合并而禁用，已有 `div` 绝不禁用进入。
  - 整页且无选中单元格：第 1 步 current，next 的 `action` 为 `'noop'`、`disabled: true`、`reasonKey: 'canvas.stepsSelectFirst'`。
- `renderScopeSteps`：始终返回 `.scope-stepbar`（`data-scope-stepbar`），非作用域也渲染；内含 `.scope-steps`（每个 `.scope-step` 带 `data-scope-step="<id>"`、仅当前项 `aria-current="step"`）与 `.scope-step-next` 按钮（`data-scope-step-next="<action>"`、只用 `aria-disabled`、`title` 原因、文案 `canvas.stepsNext` 参数为当前步动作名）。点击 `aria-disabled` 时 `ctx.fire('scope-notice', reason)`，否则 `ctx.fire(action, arg)`。
- `canvas.ts`：舞台分支返回 `[renderScopeSteps(ctx), stage]`；整页分支在子节点列表最前面插入步骤条。`.canvas-area` 已是纵向 flex，步骤条 `flex: none`。
- 文案复用 Task 3 已补齐的 `canvas.steps*`，本任务不重复改 i18n。

- [ ] **Step 1: 写失败测试**：`scope-steps.spec.ts`：① 无选中无作用域仍渲染步骤条，第 1 步 current、next `aria-disabled="true"`、可聚焦、点击收到 `scope-notice` 载荷 `{ key: 'canvas.stepsSelectFirst' }` 且最终提示文本为对应译文、不含 `[object Object]`；② 选中空单元格渲染 4 步、第 2 步 current、“下一步：添加布局容器”；③ 点击 next 后出现 `div` 且第 3 步 current、“下一步：进入格内布局编辑”；④ 点击 next 后进入作用域、前三步 `done`、第 4 步 `current`、根作用域 next 为 `drill-close`；⑤ 已有 `div` 的单元格第 3 步 current 且 next 可用；⑥ 锁定/合并时 next `aria-disabled="true"` 且 title 为原因；⑦ 嵌套作用域（`scopeRootPath` 为祖先）时同样前三步 done、最后一步 current，next 为 `drill-up`；⑧ 作用域中点击 next 派发对应动作。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- scope-steps`，确认失败。
- [ ] **Step 3: 实现状态模型、渲染与挂载**；根/非根判断只依赖传入的 `scopeRootPath`。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 7: 双击、锁定与合并语义

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`enterTableCellScope` 锁定分支）
- Modify: `packages/canvas/src/__tests__/expression-dblclick.spec.ts`
- Modify: `packages/canvas/src/__tests__/scope-cell-entry.spec.ts`

**Interfaces:**
- Consumes: 现有 `enterTableCellScope`、`dblEditCell`、`dispatchCellDblclick`、`showScopeNotice`。
- Produces：锁定表格双击只 `selectOne` 并提示 `canvas.scopeLockedCell`，**不再** `dispatchCellDblclick`、不 `dblEditCell`、不进入作用域。合并从属格保持“派发既有双击事件并打开顶层表达式编辑器”，但格内布局入口不可用并解释原因。普通空单元格双击保持表达式编辑器。**保留**嵌套表格中普通单元格因表达式回写只认顶层 id 而进入作用域的特殊分支（`hit.path.steps.length !== 0`），只改锁定分支，不动 `plain` 分支。

- [ ] **Step 1: 写失败测试**：更新 `expression-dblclick.spec.ts` 的锁定用例：`events` 期望从 `['dblclick-cell']` 改为 `[]`，仍断言无弹窗、无作用域、表格被选中；新增空单元格双击打开表达式编辑器且不进入作用域；合并从属格双击打开表达式编辑器；嵌套表格普通单元格双击仍进入作用域。`scope-cell-entry.spec.ts` 增加锁定表格/合并的显式入口不可用断言。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- expression-dblclick scope-cell-entry`，确认锁定事件断言失败。
- [ ] **Step 3: 修改锁定分支**：只保留 `selectOne` 与提示；不改 `plain` 分支与嵌套表格分支。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 8: 素材台拖入/点击路由

**Files:**
- Modify: `packages/canvas/src/print-designer.ts`（`onDrop` 与新增 `material-activate` 分支）
- Modify: `packages/canvas/src/shell/panels.ts`（素材卡保留 `div[draggable=true]` 但补 `role="button"`、`tabindex="0"`、`onKeydown` Enter/Space 派发 `material-activate`，不改变拖拽载荷）
- Create: `packages/canvas/src/__tests__/cell-layout-entry.spec.ts`

**Interfaces:**
- Consumes: Task 2 `addLayoutContainerToCell`、Task 3 `scopeAddRejection` / `nearestTableCellPath` / `selectedTableCellPath`、现有 `addNestedElement`、`pointToPaperMm`。
- Produces：
  - `onDrop`：若 `this.drillPath` 存在：`nestedPath` 存在且**不在当前作用域前缀内**（`!isElementPathPrefix(scope, nestedPath)`，即作用域外或祖先目标）→ 提示 `canvas.scopeNoticeCrossLayer` 并 return；`nestedPath` 等于当前作用域、是直接子节点或更深层预览时，目标一律固定为当前作用域。`type === 'div'` 且当前作用域末步为 `cell` → `addLayoutContainerToCell`，失败提示原因，**无论成败都 return**；其余类型 → `addNestedElement(scope, { type, insertIndex })`，失败提示原因并 return，绝不回落到页面顶层。
  - `onDrop` 整页：命中路径先经 `nearestTableCellPath(nestedPath)` 求最近单元格祖先（因此拖到单元格内已有文本/区块上仍定位到该单元格），若存在且 `type === 'div'` → `addLayoutContainerToCell(cellPath)`，忽略落点与 `localDropPoint`，失败提示原因并 return；其他类型保持现有 `addNestedElement` 落点逻辑。
  - `material-activate`：作用域激活时按同一路由添加（`type === 'div'` 且末步为 `cell` → `addLayoutContainerToCell`，其余 → `addNestedElement`，失败 `scope-notice`）；整页选中单元格时只对 `div` 调 `addLayoutContainerToCell`；无目标（未选中单元格且未进入作用域）时 `ctx.fire('scope-notice', { key: 'canvas.stepsSelectFirst' })` 并 return，不改变模板与历史，不得静默无动作。

- [ ] **Step 1: 写失败测试**：`cell-layout-entry.spec.ts`：① 向空单元格拖入 `div` 后几何全 0、忽略 clientX/clientY；② 向已有 `div` 的单元格拖入 `div` 后不新增页面顶层元素、历史不变；③ 向锁定表格/合并格拖入不写模板；④ 在空作用域拖入 `div` 写 0 几何并留在作用域；⑤ 在 `div` 作用域拖入 `text` 被拒绝且不落到页面顶层；⑥ 拖到单元格内已有文本子元素上仍在该单元格创建首层 `div`，文本保留；⑦ 点击素材台 `div`（`[data-test="material-div"]`）在选中单元格时创建首层容器；⑧ 点击 `text`（`[data-test="material-text"]`）且无单元格目标时收到 `scope-notice` 载荷 `{ key: 'canvas.stepsSelectFirst' }`，模板与历史不变；⑨ 舞台内把 `div` 拖到已有直接子节点上仍在当前层添加，不提示跨层；⑩ 素材卡聚焦后按 Enter 与 Space 都派发 `material-activate`，行为与点击一致。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- cell-layout-entry`，确认失败。
- [ ] **Step 3: 实现 `onDrop` 路由与 `material-activate`**；保持流式插入 `insertIndex` 对其余类型不变。
- [ ] **Step 4: 运行验证**：同一命令全绿。

---

### Task 9: 样式令牌与派生

**Files:**
- Modify: `packages/core/src/styles/designer.css`
- Regenerate: `packages/canvas/src/styles/designer.css`（`npm run styles -w @worm-print-platform/canvas`）
- Modify: `packages/canvas/src/shell/__tests__/scope-stage.spec.ts`（样式相关断言）
- Modify: `packages/canvas/src/__tests__/design-tokens.spec.ts`（若新增类名断言）

**Interfaces:**
- Consumes: 现有 `--pd-*` 令牌。
- Produces：只新增以下选择器，全部用既有令牌，不改 `theme.css`（没有新语义令牌）：
  - `.scope-stepbar`（`flex:none`、`display:flex`、`flex-wrap:wrap`、`gap:var(--pd-space-4) var(--pd-space-10)`、`padding:var(--pd-space-4) var(--pd-space-12)`、`background:var(--pd-surface)`、`border-bottom:var(--pd-border-width) solid var(--pd-border-soft)`、`min-width:0`）
  - `.scope-steps`、`.scope-step`、`.scope-step-no`、`.scope-step.is-done`、`.scope-step.is-current`、`.scope-step-arrow`、`.scope-step-next`
  - `.scope-region-label`、`.scope-empty`、`.scope-empty-actions`、`.cell-layout-actions`、`.menu-item-badge`、`.menu-item-reason`、`.layer-edit-cell`、`.status-scope`
  - `[aria-disabled="true"]` 的视觉降级（透明度/光标）只作用于上述新类，不覆盖既有原生 disabled 样式。
  - 窄屏 `@media (max-width: 980px)` 与 `@media (max-width: 640px)`：步骤条换行、`.scope-step-next` 占满整行且按钮 `max-width:100%`、`.scope-empty` 内边距收窄、`.scope-step` 文本允许 `overflow-wrap:anywhere`。
  - `@media (prefers-reduced-motion: reduce)` 已全局覆盖，不新增动画依赖。

- [ ] **Step 1: 写失败测试**：断言关键元素带预期类名、步骤条与空态按钮在窄屏结构下仍存在（具体像素由 Task 11 真实浏览器验收）。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- scope-stage design-tokens`，确认失败。
- [ ] **Step 3: 写 `designer.css` 并运行 `npm run styles -w @worm-print-platform/canvas`**；检查 `git diff -- packages/canvas/src/styles/designer.css` 只有派生结果，无手改。
- [ ] **Step 4: 运行验证**：`npm run test:tokens` 与上述测试命令全绿。

---

### Task 10: 自动化验收矩阵

**Files:**
- 只读运行，不新增文件；结果记录到执行报告。

**验收矩阵（按改动面取并集，按下列顺序执行，确保 `test:table-compat` 读到新构建）：**

- [ ] `npm test -w @worm-print-platform/core`（源码单测，含 `i18n:check`）
- [ ] `npm run i18n:check -w @worm-print-platform/core`
- [ ] `npm test -w @worm-print-platform/canvas`（源码单测，含 `pretest` 的 `typecheck`）
- [ ] `npm run typecheck -w @worm-print-platform/canvas`
- [ ] `npm run build -w @worm-print-platform/core`
- [ ] `npm run build -w @worm-print-platform/contract`
- [ ] `npm run test:table-compat`（使用上一步新生成的 `core/dist` 与 `contract/dist`）
- [ ] `npm run test:tokens`
- [ ] `npm run styles -w @worm-print-platform/canvas` 后再跑一次 `npm run test:tokens`
- [ ] `npm run build`（根全量构建）
- [ ] `npm run verify:i18n`（依赖上一步构建产物；失败时先区分是语言键缺失、三语不一致，还是构建产物过期）
- [ ] `git diff --check`

**预期结果：** 全部退出码 0。任一失败按“单元 → 类型 → 兼容 → 令牌 → 构建 → i18n 产物”的顺序定位，不得用局部用例替代整条命令结案。

---

### Task 11: 真实 Chromium 对照原型验收

**Files:**
- Create: `docs/superpowers/history/2026-12-21-cell-first-layout-container/REPORT.md`（结论表、命令、退出码、逐项结果、模板 JSON、截图文件名、未覆盖项）
- Create: `docs/superpowers/history/2026-12-21-cell-first-layout-container/`（CFL-1–CFL-9 截图，与 REPORT 同目录）
- Temporary only: `$TMPDIR/cell-first-layout-acceptance.mjs`（Playwright 脚本，验收后删除，不入库）
- No permanent harness, no `package.json` / `.gitignore` / `AGENTS.md` / 技能 / `tasks.md` 改动。

**Interfaces:**
- Consumes: `npm run build` 后的 `packages/canvas/dist/canvas.js` 浏览器包与 `demos/apps/vue3` 现有宿主；Playwright 取自根 `node_modules`（已安装），临时脚本直接 `import { chromium } from 'playwright'`。
- Produces：一次性验收，不新增永久测试能力。启动 `npm run dev:demos:vue3`（记录实际端口），临时脚本在 1280×800 与 700×600 下执行以下清单并把截图写到上述目录：
  - `CFL-1` 空单元格属性台显示主/次按钮，点主按钮后 `cell.children` 长度 1、`div` 四个几何为 0、`padding` 为 0、内容盒显示为 `44.0 × 22.0 mm`、撤销一次即整体移除。
  - `CFL-2` 点次按钮进入空作用域：`.scope-stage` 出现、`[data-scope-region]` 文本为“嵌套容器编辑区域”、无历史变化、空态与 3 个快捷按钮可见。
  - `CFL-3` 步骤条：无选中时第 1 步 current 且 next `aria-disabled`；选中空单元格第 2 步；创建后第 3 步；“下一步”依次完成添加与进入；进入后第 4 步；嵌套层 next 为返回上级。
  - `CFL-4` 右键菜单主项在次项之前、badge 正确；锁定表格/合并/已有 `div` 时禁用并带可见原因；Escape 关闭。
  - `CFL-5` 空单元格不出现在图层树；整页双击空单元格打开表达式编辑器；锁定表格双击只选中、无表达式弹层；合并从属格双击打开表达式编辑器。
  - `CFL-6` 多层进入/返回/退出：单元格 → `div` → 区块，返回到父级选中刚离开节点，退出恢复整页与选中。
  - `CFL-7` 同级多区块：在 `div` 作用域连续添加两个 `cell`，两者是同级直接子节点，不互相嵌套；再加 `div` 被拒绝并解释。
  - `CFL-8` 键盘：舞台直接子节点 Tab 轮换、Enter 进入容器、Esc 先清选中再逐级返回；菜单 ArrowDown/ArrowUp/Home/End/Enter/Esc；禁用控件可聚焦并读出原因。
  - `CFL-9` 响应式：`1280×800` 与 `700×600` 下 `.designer-container`、`.canvas-area`、`.scope-stage` 均满足 `scrollWidth - clientWidth <= 0`，并各留一张截图。
- **固定测试模板注入**：临时脚本通过 `print-designer.template = fixture` 注入（现有公开 setter，等价于评审所说的 `loadTemplate` 入口），不依赖 demo 默认模板。模板为手工构造的最小等价类，完整 JSON 抄录在 `REPORT.md` 的“模板真源”小节；其结构为：普通表格 A（未锁定，2×2）的 `(0,0)` 空单元格、`(0,1)` 含 1 个文本直接子元素、`(1,0)` 含 1 个 `div` 直接子元素（`div` 内 1 个可进入 `cell` 与 1 个锁定 `cell`）、`(1,1)` 合并从属格（`merged: true`）；另有独立表格 B 设 `options.locked = true` 覆盖锁定场景，不写 `cell.locked`。模板来源为临时等价类模板，不写入 `demos/templates/`；`REPORT.md` 记录完整 JSON、构造理由与每个场景覆盖的 CFL 编号，保证可复现。

- [ ] **Step 1: 准备产物**：完成 Task 10 的根构建并启动 `npm run dev:demos:vue3`，记下访问地址；把固定测试模板 JSON 写入临时脚本。
- [ ] **Step 2: 写一次性脚本**：在 `$TMPDIR` 创建 Playwright 脚本，注入模板并先只实现 `CFL-1` 与截图基础设施，运行并记录真实结果；此时功能已实现，失败即真实缺陷，不得为变绿放宽判据。
- [ ] **Step 3: 补齐 `CFL-2`–`CFL-9`**：每次失败登记缺陷并在修复后重跑；不得把未覆盖项默认算通过。
- [ ] **Step 4: 留证与清理**：把命令、退出码、逐项结论、模板 JSON、截图文件名与未覆盖原因写入 `docs/superpowers/history/2026-12-21-cell-first-layout-container/REPORT.md`；删除 `$TMPDIR` 脚本并确认仓库无新增临时文件。

---

## Self-Review

### 1. Spec 覆盖检查

- **方案 1 主入口（属性台/右键/素材台）**：Task 4、5、8。
- **0 继承几何、忽略落点、单条历史、已有叶子保留、最多 1 个 `div`**：Task 2、4、8。
- **方案 2 次级入口（空单元格、非空图层双击 + 行内编辑）**：Task 3、4、5。
- **锁定/合并/上限/区块/布局容器失败原因且不写模板不记历史**：Task 1、2、3、4、5、6、8。
- **整体状态名“嵌套容器编辑区域”与作用域规则**：Task 3、6。
- **原型交互逐项（步骤条、下一步、空态、菜单、提示、舞台、锁定/合并、键盘、700×600）**：Task 3–9、11；评审专用控件已在“原型对照”中逐条给证据。
- **i18n 三语 + locale-keys、样式真源与派生、分层/单位/安全/同构**：Global Constraints、Task 3、9。
- **验收矩阵与真实浏览器**：Task 10、11。

### 2. Step 扫描

Task 1–9 均按“失败测试 → 运行失败 → 实现 → 运行通过”排列，测试文件、命令、断言具体；没有 TBD、占位实现或空泛步骤。Task 10–11 是只读验收，不含任何倒置的失败步骤。所有新增接口都在对应任务的 Interfaces 中给出名称与类型，后续任务只引用不重复定义。

### 3. 类型/接口一致性

- 路径统一为 `ElementPath`；单元格作用域末步 `relation: 'cell'`，直接子节点末步 `relation: 'children'`。
- `ContainerChildRejection`（core）被 `ScopeAddRejection`（store）联合；`CellLayoutRejection` 只用于首层 `div` 创建；两者都由 `scope-reasons.ts` 映射到文案。
- `scopeHostType` 返回 `ContainerHost`；`scopeStepModel` 的 action 字符串与 `print-designer` 的 case 名称一致：`cell-add-layout-container`、`cell-enter-layout`、`drill-up`、`drill-close`、`noop`。
- `selectedTableCellPath` 与 `nearestTableCellPath` 都是 Task 3 定义的 `DesignerStore` 方法，属性台、步骤条、右键菜单、图层、素材台路由共同消费，不再各自推导。

### 4. Review Focus 检查

Review Focus 的 7 条均在任务中有对应测试：锁定表格双击语义（Task 7）、拖放不回落（Task 8）、空单元格不进图层树（Task 5、7）、历史条数（Task 2）、选中来源与多选（Task 3、4、6）、步骤条落点（Task 6）、0 哨兵（Task 2、3）。

### 5. 计划规模

11 个任务覆盖 core 规则、store、舞台、属性台、菜单/图层、步骤条、双击语义、素材台、样式、自动化验收与真实浏览器验收；每个任务可独立测试，依赖顺序为 1 → 2 → 3 → 4/5/6/7/8 → 9 → 10 → 11。
