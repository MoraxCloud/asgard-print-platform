# 独立作用域舞台入口断链修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `sampling-form-nested` 中带嵌套子元素的表格单元格能通过画布双击、属性台按钮和图层树双击稳定进入“方案一”独立作用域舞台，并逐层编辑当前节点的直接子节点。

**Architecture:** 保留 `ElementPath`、`drillPath` 与现有 `scope-stage` 渲染骨架。修复重点是补通真实用户入口：未进入作用域时，从嵌套子元素命中路径反推所属表格单元格并进入；属性台为含嵌套子元素的单元格提供入口；图层树在未进入作用域时支持双击进入。随后修正舞台直接子节点锁定标记、缩放覆盖层尺寸，并将仍断言旧下钻 UI 的测试迁移到新契约。

**Tech Stack:** TypeScript strict、纯 TS core、原生 Custom Elements + Shadow DOM、Vitest + happy-dom、Playwright + 本机 Chrome、npm workspaces。

**Spec:** `docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md`

## Global Constraints

- 全程使用简体中文；代码注释、测试名、文档和最终说明均用中文。
- 当前工作区有大量前序未提交改动，全部视为用户资产，严禁 revert、覆盖或顺手重排；不要提交、不要推送。
- `sampling-form-nested` 的真实场景优先于合成事件单测；不得再通过直接向 `td` 人工派发事件伪装用户命中。
- 单位铁律：模型几何只用 `mm`，字号与边框只用 `pt`；CSS `px` 只能用于设计器 DOM 量测和面板 UI，舞台缩放不得写回模型。
- 分层铁律：保持 `core` → `plugin-kit` → `canvas` → 宿主；本次不需要扩展公共包接口时，不改 core。
- 单一真源：界面文案只改 `packages/core/src/i18n/messages/*` 与 `locale-keys.json`；样式只改 `packages/core/src/styles/designer.css`，需要时运行 canvas 的 `styles` 脚本。不要手改派生产物或 `dist`。
- 普通表格单元格原有语义不变：无 `children` 或合并从属格双击仍打开表达式编辑器，不进入作用域。
- 进入作用域后仍严格遵守：只操作当前节点直接子节点；更深层只做锁定预览；不能通过画布、图层树、属性台或键盘跨层写入。
- 验收必须包含真实 Chrome 操作 `/sampling-form-nested/`；happy-dom 单测不能替代真实命中验收。
- 本次改动涉及表格单元格容器和嵌套渲染，必须运行 `npm run test:table-compat` 与 `npm run build`。

---

### Task 1: 先写真实入口回归测试

**Files:**
- Create: `packages/canvas/src/__tests__/scope-cell-entry.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/scope-stage.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/scope-hit.spec.ts`

**Interfaces:**
- Consumes: `PrintDesignerElement` 的私有运行态 `drillPath`、`DesignerStore.nestedSelection`、`DesignerStore.setNestedSelection(path)`、`elementPathKey(path)`。
- Produces: 覆盖“嵌套子元素命中进入单元格作用域”“属性台入口”“图层树入口”的失败用例，作为后续实现门禁。

**验收用例：**

```ts
it('双击单元格内的嵌套子元素时进入所属单元格作用域', async () => {
  const { root, el, store } = await mountCellFixture()
  const nestedNode = root.querySelector<HTMLElement>('[data-el-id="nested-row"]')!
  await doubleTap(nestedNode, 1000)
  expect(scopeKey(el)).toBe(elementPathKey({ rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 1 }] }))
  expect(root.querySelector('.scope-stage')).not.toBeNull()
  expect(root.querySelector('.canvas-area .hiprint-printPaper')).toBeNull()
})

it('选中含嵌套子元素的单元格后，属性台按钮可进入作用域', async () => {
  const { root, el, store } = await mountCellFixture()
  store.setNestedSelection({ rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 1 }] })
  await settle()
  root.querySelector<HTMLButtonElement>('[data-scope-enter-cell]')!.click()
  await settle()
  expect(scopeKey(el)).toBe(elementPathKey({ rootId: table.id, steps: [{ relation: 'cell', row: 0, column: 1 }] }))
})

it('未进入作用域时双击图层树中的表格单元格行可进入其作用域', async () => {
  const { root, el } = await mountCellFixture()
  await openLayersTab(root)
  await expandLayer(root, table.id)
  const cellRow = root.querySelector<HTMLElement>('[data-layer-type="table-cell"]')!
  await doubleTap(cellRow, 2000)
  expect(root.querySelector('.scope-stage')).not.toBeNull()
  expect(internals(el).drillPath).not.toBeNull()
})
```

- [ ] **Step 1:** 新建 `scope-cell-entry.spec.ts`，夹具使用真实表格单元格 `children: [div, ...]`，并通过 `[data-el-id]` 命中嵌套子元素，禁止把事件直接派发到 `td`。
- [ ] **Step 2:** 在上述夹具中加入断言：进入后 `.scope-child-box` 只包含该单元格的直接子节点；更深层节点没有独立 `data-element-path-key`。
- [ ] **Step 3:** 修改 `scope-hit.spec.ts` 中仍期待作用域节点自身作为 `.print-element` 渲染的旧断言，改为断言：舞台不渲染作用域节点外框，只渲染直接子节点，深层节点为静态预览。
- [ ] **Step 4:** 运行 `npm test -w @worm-print-platform/canvas -- scope-cell-entry scope-hit`，确认新增入口用例先失败。

---

### Task 2: 打通画布、属性台和图层树的初始入口

**Files:**
- Modify: `packages/canvas/src/print-designer.ts:977-1000, 1427-1478, 1660-1678`
- Modify: `packages/canvas/src/shell/panels.ts:352-388`
- Modify: `packages/canvas/src/shell/table-props.ts:350-530`
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`
- Modify: `packages/core/src/i18n/messages/shell-en.ts`
- Modify: `packages/core/src/i18n/messages/shell-th.ts`
- Modify: `packages/core/src/i18n/locale-keys.json`

**Interfaces:**
- 新增或复用私有动作：
  - `enterTableCellScopeAtPath(path: ElementPath): void`：派发既有 `dblclick-cell` 宿主事件，再调用 `openDrillPath(path)`。
  - `owningTableCellScope(path: ElementPath): ElementPath | null`：从嵌套路径向上找到最近的 `relation === 'cell'` 前缀，并调用 `store.canEnterScope(cellPath)` 校验。
- 新 DOM 标记：`[data-scope-enter-cell]`，只用于属性台的表格单元格进入按钮。
- 新 i18n 键：`propertyPanel.scopeEnterCell`，中文为“编辑格内布局”。

**画布命中实现要点：**

```ts
// 未进入作用域时，先按所属单元格累计双击，确保两次点击即使命中不同深层子节点也能进入同一格。
if (!this.drillPath && path.steps.length > 0) {
  const cellPath = this.owningTableCellScope(path)
  if (a.event.button === 0 && cellPath
    && this.isDoubleTap(`cell-scope:${elementPathKey(cellPath)}`, a.event)) {
    this.enterTableCellScopeAtPath(cellPath)
    break
  }
}
```

- [ ] **Step 1:** 在 `print-designer.ts` 增加 `owningTableCellScope()` 与 `enterTableCellScopeAtPath()`。保留现有 `enterTableCellScope()` 对普通单元格的表达式编辑器分支，只把最终进入逻辑收口到 `enterTableCellScopeAtPath()`。
- [ ] **Step 2:** 在 `element-mousedown` 的嵌套路径分支中，先执行“未进入作用域时按所属单元格双击进入”，再走原有 `clampToDrillLevel()` 与“单击只选中根表格”逻辑。禁止删除现有 `stopPropagation()`，避免一次点击同时触发表格拖拽。
- [ ] **Step 3:** 在 `panels.ts` 中把未进入作用域的图层行 `mousedown` 也交给 `layer-mousedown`，携带 `{ id, path, event, elementType, locked }`；`onDblclick` 仍只负责已进入作用域后的逐层进入与锁定提示。
- [ ] **Step 4:** 在 `print-designer.ts` 的 `layer-mousedown` 中按路径处理：普通根元素保持原选区语义；嵌套 `div`/`cell` 与 `table-cell` 在双击且 `canEnterScope()` 为真时调用 `openDrillPath(path)`，否则单次点击只选中当前行，不改变作用域。
- [ ] **Step 5:** 在 `tableCellGroup()` 中增加入口按钮，条件为：`!ctx.scopePath`、单选单元格、`hasNestedChildren` 为真、当前 `store.nestedSelection` 是以 `cell` 结尾的路径。按钮使用 `class="pd-button small scope-enter-btn"`、`dataset.scopeEnterCell=""`，点击后触发 `drill-open`。
- [ ] **Step 6:** 同步补齐 `propertyPanel.scopeEnterCell` 的 zh/en/th 文案与 `locale-keys.json`，禁止在 shell 中硬编码中文字符串。
- [ ] **Step 7:** 运行 `npm test -w @worm-print-platform/canvas -- scope-cell-entry scope-navigation scope-stage expression-dblclick`，确认入口用例与普通单元格回归全部通过。

---

### Task 3: 修正舞台直接子节点语义与缩放覆盖层

**Files:**
- Modify: `packages/canvas/src/shell/scope-stage.ts:118-230`
- Modify: `packages/canvas/src/print-designer.ts:2010-2038`
- Modify: `packages/core/src/styles/designer.css:651-700`
- Regenerate: `packages/canvas/src/styles/designer.css`，仅通过 `npm run styles -w @worm-print-platform/canvas`

**语义与视觉要求：**

- 直接子节点自身是否锁定只看 `element.options.locked`。`hasPreviewLock` 只表示“其内部更深层内容需要进入后编辑”，不能把直接子节点标成 `data-locked="true"`。
- 直接子节点新增 `data-has-descendants="true"`，并继续显示“下一层 N 项 · 进入后编辑”提示。
- `scope-stage` 保存 `--scope-inv-scale`。`.scope-stage-paper` 仍按 `--scope-fit-scale` 放大真实内容；锁定提示按钮和缩放手柄用 `--scope-inv-scale` 抵消父级缩放，保持约 7px 手柄和约 16px 提示高度，不随舞台倍率膨胀。
- `fitScopeStage()` 每次重算适配合适时同步写入 `--scope-inv-scale`，无需为覆盖层额外整树重绘。

- [ ] **Step 1:** 在 `scope-stage.ts` 中拆分 `nodeLocked` 与 `hasPreviewLock`，将 `dataset.locked` 改为只取 `nodeLocked`，新增 `dataset.hasDescendants = String(hasPreviewLock)`。
- [ ] **Step 2:** 给舞台根节点写入初始 `--scope-inv-scale`；给锁定提示按钮设置右上角原点与反向缩放；给八个缩放手柄在既有居中位移后叠加反向缩放。
- [ ] **Step 3:** 在 `fitScopeStage()` 中将 `--scope-inv-scale` 更新为 `1 / next`。不要把反向倍率写入模板或 store 几何。
- [ ] **Step 4:** 运行 `npm run styles -w @worm-print-platform/canvas`，确认只生成派生产物，不手改 `packages/canvas/src/styles/designer.css`。
- [ ] **Step 5:** 更新 `scope-stage.spec.ts`：有子节点的直接子容器应满足 `data-locked="false"`、`data-has-descendants="true"`；真正 `options.locked === true` 的节点才是 `data-locked="true"`。

---

### Task 4: 迁移旧下钻测试并完成全量验证

**Files:**
- Modify: `packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/drill-down.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/nested-elements.spec.ts`
- Modify: `packages/canvas/src/shell/__tests__/nested-scope.spec.ts`
- Modify: `packages/canvas/src/__tests__/scope-navigation.spec.ts`（仅必要修正）

**迁移口径：**

- 删除对 `.canvas-drill-bar`、`.canvas-drill-zoom`、`container-drill-zoom` 的期待，改为断言 `.scope-edit-bar`、`[data-drill-up]`、`[data-drill-exit]`、`.scope-breadcrumbs` 与 `.scope-child-box`。
- 保留行为覆盖，不得简单删测试：普通单元格表达式编辑器、顶层容器双击进入、逐层进入、返回上级、退出恢复、Enter/Esc/Tab/Backspace、直接子节点拖动/缩放、深层锁定、属性台守卫。
- 舞台内拖动/缩放测试按舞台实际倍率计算像素增量，不得继续假设 `pxPerMm === mmToPx(1)`；可从渲染后的 `--scope-fit-scale` 或对应 store 倍率推导。
- `nested-scope.spec.ts` 的路径断言应对齐新规则：作用域横幅展示当前作用域；选中直接子节点后再展示该子节点路径。

**固定命令矩阵：**

```bash
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/canvas
npm run typecheck -w @worm-print-platform/canvas
npm run i18n:check -w @worm-print-platform/core
npm run test:table-compat
npm run build
```

- [ ] **Step 1:** 逐文件迁移上述旧测试到新舞台契约，确保每条被删除的旧断言都有对应新断言覆盖同类行为。
- [ ] **Step 2:** 运行上列六条命令，全部退出码为 0；记录各命令通过数与关键输出。
- [ ] **Step 3:** 检查本次触及文件的 `git diff --check`。工作区已有 `tasks.md:27` 空白行问题，不得为本任务顺手改 `tasks.md`。

**真实 Chrome 验收：**

使用本机 Chrome 与 Playwright，打开 `http://127.0.0.1:9331/sampling-form-nested/`；若端口未运行，先在 `demos/apps/vue3` 启动 dev server。必须验证以下步骤：

1. 初始存在 `.canvas-area .hiprint-printPaper`，不存在 `.scope-stage`。
2. 双击 `category-top-table/cell:0:1` 内的 `animal-groups`/`animal-row-*` 内容，而不是空白 `td`：出现 `.scope-stage`，整页纸张消失，`drillPath` 为该单元格路径，舞台直接子节点为 `animal-groups` 一个盒子。
3. 单击 `animal-groups` 后可选中；右侧属性台显示当前作用域与“进入「…」”，不出现其内部子元素的可写增删列表。
4. 双击 `animal-groups` 后进入下一层，舞台直接子节点变为四个 `animal-row-*` 行容器，面包屑包含“单元格(1,2)”和“布局容器”。
5. 点击“返回上级”回到单元格作用域并选中 `animal-groups`；点击“退出编辑”回到整页，整页纸张恢复，进入前选中状态恢复。
6. 选择该单元格后通过右侧属性台“编辑格内布局”再次进入，证明第二条入口有效。
7. 在图层树展开对应表格与单元格，双击单元格行可进入，证明第三条入口有效。
8. 在 1440×1000 与 1000×700 两个视口截图检查：锁定提示不巨大遮挡内容，直接子容器可选中且可进入，缩放手柄不随舞台倍率膨胀，无横向溢出。

**完成标准：**

- 三条初始入口在 `sampling-form-nested` 真实页面全部可用。
- 舞台只显示当前作用域直接子节点；更深内容锁定预览。
- 逐层进入、返回、退出、拖动、缩放与普通单元格回归全部通过。
- 上列自动化命令全绿，真实 Chrome 八项操作全部通过。
