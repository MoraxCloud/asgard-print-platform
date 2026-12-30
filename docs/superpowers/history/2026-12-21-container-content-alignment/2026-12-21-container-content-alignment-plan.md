# 容器内容整体对齐（垂直 / 水平）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 复用现有 `verticalAlign` 与 `textAlign` 字段，让布局容器（`div`）与区块（`cell`）的排布结果能整块垂直 / 水平对齐，并让单元格内首层布局容器的 `0` 高继承与画布同口径，使采样登记表“动物类别”在出纸与画布中均垂直居中。

**Architecture:** 在 `packages/core/src/render/container-align.ts` 新增唯一的 mm 对齐偏移纯函数，出纸渲染（`html-container.ts`、`html-generator.ts`）与画布设计态（`nested-box.ts`、`store.ts`、`elements.ts`）共同调用；`div` 各行 / 自然换行容器与 `cell flow` 子项按整块包围盒平移。表格单元格首层 `div` 的 `0` 宽高在出纸端按单元格内容区解析（固定行高时）。属性台在容器布局分组与作用域布局编辑器复用现有 radio 控件；单元格对齐控件在单元格有布局容器时提示并在无直接文本时置灰。不新增字段、不改分页算法与 schema。

**Tech Stack:** TypeScript strict、纯 TS core、原生 Custom Elements + Shadow DOM、Vitest + happy-dom、Playwright（真实 Chromium）、npm workspaces。

**Spec:** `docs/superpowers/history/2026-12-21-container-content-alignment/2026-12-21-container-content-alignment-requirements.md`

## Global Constraints

- 全程简体中文回复、注释、提交信息（如需）。
- 只改各任务 **Files** 列出的文件；禁止改其他 `docs/superpowers/` 产物与 `.memory/`。
- 单位铁律：模板与出纸样式只用 `mm`（几何）与 `pt`（字号/边框）；禁止在模板数据与输出纸面写 `px`；画布 DOM 量测 px 写回前必须经 `packages/core/src/unit-system.ts` 换算。
- 分层铁律：`core` → `plugin-kit` → `canvas` → 宿主；跨包引用只走 `package.json` 的 `exports` 子路径；`core` 与 `plugin-kit` 禁 Vue/React/Lit。
- 单一真源：文案只走 `packages/core/src/i18n`（`messages/shell-{zh,en,th}.ts` 的 `containerProps.*` 与 `locales/propertyTips-{zh-CN,en-US,th-TH}.json` 的 `propertyTips.dc-*`，三语同步）；不改派生文件（`packages/canvas/src/styles/*`、`dist/` 等）；本计划预期无需样式改动，如确需改样式只改 `packages/core/src/styles/*` 并运行派生脚本。
- 不改模板 JSON 结构 / 字段名，不新增 `ElementOptions` 字段；`dynamic-rules.ts` 已支持 `verticalAlign` 与 `textAlign`，不要改其值域。
- 安全与同构：禁 `eval` / `new Function` / 未净化 HTML；出纸规则在 core 同构维护，禁止端侧私有补丁。
- 实施阶段保留未提交改动，**不执行** `git commit` / `git add` / `git push` / `git reset`。
- 验收前加载 `.agents/skills/worm-print-acceptance/SKILL.md` 并按其矩阵执行。

## Review Focus

1. **存量逐字兼容**：未配置 `verticalAlign` / `textAlign` 的容器出纸 HTML 必须逐字不变（`html-generator.golden.test.ts`、A1 baseline 不漂移）。
2. **单元格自适应行高循环**：只有固定行高单元格才把首层容器 `height = 0` 解析为内容区高；自适应行高必须退回 `auto`。
3. **偏移只叠一次**：设计态槽位、拖拽提交、缩放起点共用同一偏移口径，不得在槽位与提交两端重复叠加。
4. **继承原点**：`td` 绝对定位包含块是 padding box；`width = 0` 继承时 `left` 要加 `td` 左内边距，`height = 0` 继承时 `top` 要加 `td` 上内边距，与 `resolveInheritedNestedBox` 一致。
5. **模式边界**：`cell childLayout = 'absolute'` 完全不加偏移；`div columns > 0` 不加水平偏移；动态顶层分页每片无剩余高度时偏移为 0，不破坏测量。
6. **单元格属性台置灰**：仅单元格有布局容器且无直接文本时置灰对齐控件并给提示；有直接文本时保留可编辑；提示三语齐全。
7. **拖拽落点**：容器有对齐偏移时，拖拽子项松手后视觉位置不得跳变；跨容器移动与新拖入同样扣除偏移。

## 文件结构

- 新增 `packages/core/src/render/container-align.ts`：对齐偏移纯函数与类型（Task 1）。
- 新增 `packages/core/src/render/container-align.test.ts`：纯函数单测（Task 1）。
- 修改 `packages/core/src/index.ts`：导出对齐函数与类型（Task 1）。
- 修改 `packages/core/src/render/html-container.ts`：`div` 出纸偏移与 `cell flow` 偏移（Task 2、3）。
- 新增 `packages/core/src/render/container-render-align.test.ts`：`div` / `cell` 出纸对齐断言（Task 2、3）。
- 修改 `packages/core/src/render/html-generator.ts`：单元格首层容器 `0` 继承渲染（Task 4）。
- 新增 `packages/core/src/render/nested-inherit.test.ts`：继承与固定 / 自适应行高断言（Task 4）。
- 修改 `packages/canvas/src/core/nested-box.ts`：槽位偏移与内容盒参数（Task 5）。
- 修改 `packages/canvas/src/core/store.ts`：`resolveNestedDisplayBox` 与偏移查询 helper（Task 5、6）。
- 修改 `packages/canvas/src/shell/elements.ts`：容器槽位调用传内容盒（Task 5）。
- 新增 `packages/canvas/src/core/__tests__/container-align.spec.ts`：设计态槽位偏移断言（Task 5）。
- 修改 `packages/canvas/src/print-designer.ts`：嵌套拖拽 / 落点扣偏移（Task 6）。
- 扩展或新增 `packages/canvas/src/core/__tests__/nested-drop.spec.ts`：拖拽偏移断言（Task 6）。
- 修改 `packages/canvas/src/shell/property-panel.ts`：容器对齐控件（普通与作用域布局编辑器）（Task 7）。
- 修改 `packages/canvas/src/shell/table-props.ts`：单元格对齐提示与置灰（Task 7）。
- 修改 `packages/canvas/src/shell/controls.ts`：`radioGroup` 支持禁用态（如需要）（Task 7）。
- 修改 `packages/core/src/i18n/messages/shell-{zh,en,th}.ts` 与 `packages/core/src/i18n/locales/propertyTips-{zh-CN,en-US,th-TH}.json`：新增容器对齐文案与单元格提示（Task 7）。
- 修改 `packages/canvas/src/shell/__tests__/container-props.spec.ts` 与相关属性台测试：控件读写与置灰断言（Task 7）。
- 修改 `demos/templates/template-sampling-form-nested.json`：`animal-groups.options.verticalAlign = "middle"`（Task 8）。
- 修改 `services/render/src/nested-sampling-form.integration.test.ts`：居中几何断言（Task 8）。

---

### Task 1: Core 对齐偏移纯函数

**Files:**
- Create: `packages/core/src/render/container-align.ts`
- Create: `packages/core/src/render/container-align.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: 无（纯函数）。
- Produces:
  ```ts
  export interface ContainerAlignOffsetInput {
    contentBoxWidth: number
    contentBoxHeight: number
    contentWidth: number
    contentHeight: number
    alignX?: unknown
    alignY?: unknown
  }
  export interface ContainerAlignOffset { x: number; y: number }
  export function resolveContainerAlignOffset(input: ContainerAlignOffsetInput): ContainerAlignOffset
  ```
  规则：`alignY` 归一化为 `top | middle | bottom`（缺省 / 非法按 `top`），`alignX` 归一化为 `left | center | right`（缺省 / 非法 / `justify` 按 `left`）；非有限值与负尺寸按 0；内容大于内容盒时该轴偏移为 0；结果保留 3 位小数（`Math.round(v * 1000) / 1000`），负 0 归 0。

- [ ] **Step 1: 写失败测试** `container-align.test.ts`：
  - `{ contentBoxWidth: 100, contentBoxHeight: 40, contentWidth: 60, contentHeight: 10, alignY: 'middle', alignX: 'center' }` → `{ x: 20, y: 15 }`；
  - `alignX: 'right', alignY: 'bottom'` → `{ x: 40, y: 30 }`；
  - 缺省 / `'justify'` / `'bogus'` / `undefined` → `{ x: 0, y: 0 }`；
  - 内容宽 120 > 内容盒宽 100 → x 为 0（不产生负偏移）；内容高同样；
  - `contentBoxHeight: 0`（无确定高度）→ y 恒为 0；`NaN` / 负尺寸 → 按 0；
  - 3 位小数舍入（如 内容盒 10、内容 1、middle → 4.5；内容盒 10、内容 0.0001 → 恰 3 位）。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-align`，确认因模块/函数不存在失败。
- [ ] **Step 3: 实现并在 `packages/core/src/index.ts` 导出** `resolveContainerAlignOffset` 与两个类型（沿现有 `render/*` 导出风格）。
- [ ] **Step 4: 运行验证**：同一命令全绿，再跑 `npm test -w @worm-print-platform/core -- container-align` 确认类型与单测通过。

---

### Task 2: Core `div` 出纸对齐

**Files:**
- Modify: `packages/core/src/render/html-container.ts`
- Create: `packages/core/src/render/container-render-align.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `resolveContainerAlignOffset`。
- Produces: `renderDivBodyHtml` / `renderDivItemElement` 对齐输出（无新导出签名；仍走 `renderElement` / `renderNestedElement` / `generateHtml` 既有入口）。

**实现口径：**
- 容器有效外盒：`width = nonNeg(opts.width, 0) > 0 ? opts.width : 调用方传入 / 父内容宽`，`height = nonNeg(opts.height, 0)`；内容盒 = 外盒扣除 `resolveContainerPadding(opts)` 与 `resolveElementBorder('div', opts)` 四边厚度，负数钳 0。`height = 0` 时内容盒高按 0（无剩余高度，垂直偏移 0），除非 Task 4 已给克隆 options 解析出确定高度。
- 包围盒来自 `layoutDivItems` 结果（`row.top + row.height` 与每行 `item.left + item.width`；`useNaturalFlexWrap` 与 bound rows 同口径）。空容器包围盒为 0。
- 偏移非 0 时以统一整体平移施加到整块内容（所有行 / 自然换行 flex 容器），保持行内 flex / grid 排布、`column-gap`/`row-gap`、`margin-top` 与裁切位置；优先用 `position:relative;left:${x}mm;top:${y}mm` 之类不改变内部布局计算的平移。**偏移为 0 时输出 HTML 必须与改动前逐字一致**。
- `div columns > 0` 时只取 `offset.y`，`offset.x` 强制 0；`direction: 'row' | 'column'` 两种均可水平平移（有剩余宽时）。

- [ ] **Step 1: 写失败测试** `container-render-align.test.ts`（经 `generateHtml` 渲染最小模板）：
  - `div`（`width: 100, height: 40, direction: 'row', gapX: 2, wrap: true`）内 2 个子元素宽 50 → `verticalAlign: 'middle'; textAlign: 'center'` 时输出含整块偏移 `top:...mm;left:...mm`（x 由包围盒与内容盒计算得出，断言具体 mm 数值或平移声明与位置）；
  - 多行 wrap（内容盒宽 100，3 个宽 50 子项 → 2 行，行高 8、gapY 2，内容高 18）`verticalAlign: 'middle'`、内容盒高 40 → y = 11；
  - `direction: 'column'` 有固定 `height: 50` 时 `verticalAlign: 'bottom'` 生效；
  - `columns: 2` 时 `textAlign: 'center'` 不产生水平偏移、`verticalAlign: 'middle'` 仍生效；
  - 内容包围盒大于内容盒 → 偏移 0；
  - 未配置 `verticalAlign` / `textAlign` 的 `div` 与改动前逐字一致（可对照现有 `cell-render.test.ts` 的既有快照/结构，或断言不含 `left:`/`top:` 平移声明）。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-render-align`。
- [ ] **Step 3: 实现** `html-container.ts` 的对齐计算与输出。
- [ ] **Step 4: 运行验证**：`npm test -w @worm-print-platform/core -- container-render-align` 全绿；再跑 `npm test -w @worm-print-platform/core -- cell-render nested-cell html-generator` 确认存量渲染无回归。

---

### Task 3: Core `cell` flow 出纸对齐

**Files:**
- Modify: `packages/core/src/render/html-container.ts`
- Modify: `packages/core/src/render/container-render-align.test.ts`

**Interfaces:**
- Consumes: Task 1 `resolveContainerAlignOffset`。
- Produces: `renderCellInnerHtml` flow 分支对齐；`absolute` 分支不变。

**实现口径：**
- `flow` 分支：按现有游标累加得出子项外接矩形（row：宽 Σw + gap×(n−1)、高 max(h)；column：宽 max(w)、高 Σh + gap×(n−1)）；容器内容盒 = `opts.width/height` 扣除 `resolveContainerPadding(opts)` 与 `resolveElementBorder('cell', opts)` 四边厚度（`height = 0` 时垂直偏移 0）；偏移加到每个克隆子元素的 `left / top` 后再 `renderNested`。
- `absolute` 分支：直接返回现状 HTML，不加偏移。
- 未配置 / 偏移 0 时输出逐字不变。

- [ ] **Step 1: 写失败测试**（追加到 `container-render-align.test.ts`）：
  - `cell`（`width: 80, height: 30, childLayout: 'flow', direction: 'row', gapX: 2`）内 3 个子元素（宽 20、高各 8）→ `textAlign: 'center'` 时首子项 `left` = 8mm（或按实际公式），`verticalAlign: 'bottom'` 时 `top` = 22mm；
  - `direction: 'column', gapY: 2` 时 `middle` / `center` 偏移正确；
  - `childLayout: 'absolute'` 即使配置 `verticalAlign: 'middle'; textAlign: 'center'` 也保持子元素作者 `left/top` 不加偏移；
  - 未配置时输出与原结构一致。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- container-render-align`。
- [ ] **Step 3: 实现** `renderCellInnerHtml` flow 分支偏移。
- [ ] **Step 4: 运行验证**：同一命令全绿；`npm test -w @worm-print-platform/core -- cell-render nested-cell` 无回归。

---

### Task 4: 表格单元格内首层布局容器 `0` 继承（出纸）

**Files:**
- Modify: `packages/core/src/render/html-generator.ts`（`renderMatrixRows` 单元格 `cell.children` 渲染出口；必要时调整 `renderNestedChildren` / `renderNestedElement` 签名，沿用 `nested-render.ts` 转导出）
- Create: `packages/core/src/render/nested-inherit.test.ts`

**Interfaces:**
- Consumes: 现有 `cellFitWidthMm`、`cellFitCapMm`、`resolveTableCellPadding` 同口径计算所需能力（`resolveContainerPadding`、`resolveElementBorder`）、`renderNestedChildren` / `renderNestedElement`。
- Produces: 单元格首层 `type = 'div'` 的 `0` 宽 / `0` 高在出纸端解析为单元格内容区尺寸（不写回模板）；`renderNestedChildren` 可接受可选继承框参数（如 `inheritBox?: { width: number; height: number; padding: { top: number; left: number }; allowVertical: boolean }`），仅作用于直接子 `div`，不向下传播。

**实现口径：**
- 位置：`renderMatrixRows` 中 `const nested = cell.children?.length ? renderNestedChildren(...) : ''`。
- 内容区宽：`cellFitWidthMm(tableColWidths, 列索引, cell, tableDefaultPadding)`；内容区高：`cellFitCapMm(renderRows, 行索引, 含 rowspan 的有效 cell, tableDefaultPadding)`；内边距：`cell.padding ?? tableDefaultPadding`。
- **固定行高判据**：仅在单元格所在行高为模板固定行高（源 `tableRows` 该行 `height` 为有限正数，或表级固定行高模式且该行非自适应测量撑高）时，`height = 0` 才解析为内容区高；行高由内容测量自适应撑开时 `height = 0` 保持 `auto`（不解析高度）。`width = 0` 的继承不受行高判据影响。若实现无法稳定拿到源行高标志，按 `renderRows` 上可获得的固定行高来源实现并在测试中覆盖两种行高分⽀。
- 原点：宽 0 继承时 `left` 加 `td` 左内边距；高 0 继承时 `top` 加 `td` 上内边距；非 0 维度保留作者值（与 `resolveInheritedNestedBox` 一致）。
- 仅直接子 `div` 生效；`cell` 子节点与嵌套在 `div` / `cell` 内的容器 `0` 高保持现有“随内容高”。

- [ ] **Step 1: 写失败测试** `nested-inherit.test.ts`：
  - 固定行高（`tableRows[0].height = 26.7`、`tableDefaultPadding = 0.6`、列宽 100）单元格内放 `div`（`left: 0, top: 0, width: 0, height: 0`）→ 渲染输出中容器落在内容区（`left: 0.6mm; top: 0.6mm` 量级）且宽高为内容区尺寸（约 98.8mm × 25.5mm 量级，按 `cellFitWidthMm` / `cellFitCapMm` 实算断言）；
  - 上述容器加 `verticalAlign: 'middle'` 且内部有内容时，内部内容偏移为内容盒剩余高的一半；
  - 同一结构下 `div` 若 `height: 10` 显式值，保留 10 且 `top` 不加 padding；
  - 自适应行高（不显式给行高、行高由内容撑开）时，`height = 0` 容器保持 `auto`（不出现确定高度）；
  - 嵌套在首层 `div` 内的子 `div`（`height: 0`）不继承单元格高度；
  - 不放布局容器的普通单元格 HTML 与改动前一致（回归 `cell-render.test.ts` / `html-generator.test.ts`）。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/core -- nested-inherit`。
- [ ] **Step 3: 实现** 单元格首层继承逻辑。
- [ ] **Step 4: 运行验证**：同一命令全绿；再跑 `npm test -w @worm-print-platform/core -- cell-render nested-cell html-generator`。

---

### Task 5: 画布设计态槽位偏移

**Files:**
- Modify: `packages/canvas/src/core/nested-box.ts`
- Modify: `packages/canvas/src/core/store.ts`
- Modify: `packages/canvas/src/shell/elements.ts`
- Create: `packages/canvas/src/core/__tests__/container-align.spec.ts`

**Interfaces:**
- Consumes: Task 1 `resolveContainerAlignOffset`（从 `@worm-print-platform/core` 导出子路径导入）；现有 `resolveInheritedNestedBox`、`computeDesignSlotsFor`、`resolveNestedDisplayBox`。
- Produces:
  - `computeDesignSlotsFor(container, children, parentInnerWidth = 0, parentInnerHeight = 0)`：`parentInnerHeight` 供未设自身高度的容器确定有效内容盒高（`height > 0` 用自身高，否则用父内容高）；在输出槽位上叠加与出纸同一 `resolveContainerAlignOffset` 的 `(x, y)`。
  - 测量自然高度路径（`measureDesignItemSize` 内部调用）不得叠加垂直偏移（传 0 高 / 自然测量），避免循环。
  - `resolveNestedDisplayBox`（`store.ts`）继续委托 `computeDesignSlotsFor`（传入父内容盒高；父为 `cell` / `div` 时递归求得），返回的槽位包含偏移。
  - `elements.ts` 调用点传入容器内容盒高（可由当前元素路径 `resolveNestedDisplayBox` 或 `previewEl` 有效尺寸取得）。

**模式规则：**
- `div` 全部模式：垂直偏移生效；`columns > 0` 时水平偏移强制 0。
- `cell childLayout = 'flow'`：两轴偏移生效；`absolute`：不偏移。
- 仅流式且容器有确定内容盒高时才产生垂直偏移。

- [ ] **Step 1: 写失败测试** `container-align.spec.ts`：
  - 构造 `div`（width 100、height 40、direction row、wrap、gapX 2，两个子元素宽 50 高 8）加 `verticalAlign: 'middle'; textAlign: 'center'` → `computeDesignSlotsFor` 子项 `top` 含 `y = (40 − 8) / 2 = 16`，水平余量按包围盒计算；
  - `cell flow`（width 80、height 30、row、gapX 2，三个宽 20 高 8）→ `textAlign: 'center'` 首子项 `left` 偏移 8；
  - `cell absolute` 配置对齐时子项 `left/top` 保持作者坐标；
  - `div columns: 2` 配置 `textAlign: 'center'` 不水平偏移，`verticalAlign: 'middle'` 垂直偏移生效；
  - 未配置对齐时槽位与改动前一致；
  - `measureDesignItemSize` 自然高度不受垂直偏移影响（无循环、无尺寸变化）；
  - 经 `store.resolveNestedDisplayBox` 查询首层容器与嵌套容器时结果与 `computeDesignSlotsFor` 一致。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- container-align`。
- [ ] **Step 3: 实现** 槽位偏移与调用点传参。
- [ ] **Step 4: 运行验证**：同一命令全绿；`npm test -w @worm-print-platform/canvas -- scope-geometry nested-edit scope-stage`。

---

### Task 6: 画布嵌套拖拽 / 落点扣除偏移

**Files:**
- Modify: `packages/canvas/src/core/store.ts`（新增/复用查询方法，例如 `containerAlignOffsetAtPath(parentPath): { x: number; y: number }`）
- Modify: `packages/canvas/src/print-designer.ts`
- Modify/Extend: `packages/canvas/src/core/__tests__/nested-drop.spec.ts`

**Interfaces:**
- Consumes: Task 1 `resolveContainerAlignOffset`、Task 5 的容器内容盒与偏移口径。
- Produces: 所有由指针 / 落点位置换算并提交嵌套子元素 `left/top` 的入口，写回坐标为“视觉位置相对容器内容盒原点 − 当前容器对齐偏移”；缩放路径不改 `left/top` 基准。

**实现口径：**
- 容器的对齐偏移查询必须与画布槽位同一份计算（复用 `computeDesignSlotsFor` / `resolveContainerAlignOffset`），不可复制公式。
- 拖动已有子元素：`livePatchAtPath` / `commitLiveAtPath` 的 `left/top` 扣除偏移；拖入新子元素与跨容器移动同理；内容盒变换后（目标容器不是来源容器）用目标容器的偏移。

- [ ] **Step 1: 写失败测试**（扩展 `nested-drop.spec.ts`）：容器 `verticalAlign: 'middle'`（或 `textAlign: 'center'`）后，把子元素拖动到指定视觉落点，提交后的 `left/top` 等于落点 − 偏移（再叠加回来视觉位置一致）；无对齐配置时与既有断言一致；跨容器拖拽按目标容器偏移。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- nested-drop`。
- [ ] **Step 3: 实现** 偏移 helper 与拖拽提交扣减。
- [ ] **Step 4: 运行验证**：同一命令全绿；`npm test -w @worm-print-platform/canvas -- nested-drop nested-selection scope-hit`。

---

### Task 7: 属性台对齐控件、单元格提示与三语文案

**Files:**
- Modify: `packages/canvas/src/shell/property-panel.ts`
- Modify: `packages/canvas/src/shell/table-props.ts`
- Modify: `packages/canvas/src/shell/controls.ts`（仅当 `radioGroup` 需支持禁用态）
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`、`shell-en.ts`、`shell-th.ts`
- Modify: `packages/core/src/i18n/locales/propertyTips-zh-CN.json`、`propertyTips-en-US.json`、`propertyTips-th-TH.json`
- Modify: `packages/core/src/i18n/locale-keys.json`（若 `verify:i18n` 要求）
- Modify: `packages/canvas/src/shell/__tests__/container-props.spec.ts`、`packages/canvas/src/shell/__tests__/table.spec.ts`（或对应单元格属性台测试）

**Interfaces:**
- Consumes: `patch({ verticalAlign })` / `patch({ textAlign })`、现有 `field` / `radioGroup` / `tr(ctx, ...)`。
- Produces: 属性台读写；
  - 容器垂直对齐控件（上 / 居中 / 下），当前值 `verticalAlign === 'middle' ? 'middle' : verticalAlign === 'bottom' ? 'bottom' : 'top'`；写入 `'middle'` / `'bottom'` 或 `undefined`（top 写 `undefined` 删除键，保持缺省不发散）。
  - 容器水平对齐控件（左 / 居中 / 右），当前值 `textAlign === 'center' || textAlign === 'right' ? textAlign : 'left'`；写入 `'center'` / `'right'` 或 `undefined`。不出现 `justify` 档。
  - 文案键建议（容器专属语义，不复用文本“文字对齐”文案）：`containerProps.alignY` / `containerProps.alignX` + 选项文案与 `propertyTips.dc-align-y` / `propertyTips.dc-align-x`；同时新增单元格提示键（如 `tableProps.cellAlignUseContainer`）；三语同步，英文 / 泰文语义准确。
  - 挂载位置：`property-panel.ts` 的 `div` 布局分组与 `cell` 布局分组，以及 `scopeLayoutEditor`（作用域内编辑当前容器时也可配）。
  - 单元格属性台（`table-props.ts` `cell-align` / `cell-valign` 区域）：当该单元格 `children` 中存在类型 `div` 的布局容器时显示提示；当 `formatter` 为空（无直接文本）时 `cell-align` / `cell-valign` 控件置灰不可修改（保留提示说明）；有直接文本时保持可编辑并显示提示。
  - 置灰实现复用既有禁用控件模式；若 `radioGroup` 无禁用支持，在 `controls.ts` 扩展可选参数（不影响既有调用）。

- [ ] **Step 1: 写失败测试**：
  - `container-props.spec.ts`：选中 `div` / `cell` 后属性台含水平 / 垂直对齐控件，点击「居中」写入 `verticalAlign: 'middle'` / `textAlign: 'center'`；再点「上」/「左」删除对应键；`justify` 数据在 UI 显示「左」；作用域布局编辑器同样可写。
  - 单元格属性台：构造含 `div` 子节点且 `formatter: ''` 的单元格 → 对齐控件禁用且提示文案存在；含 `div` 且有文本 → 控件可用且提示存在；无 `div` 子节点 → 无提示、控件可用。
- [ ] **Step 2: 运行失败测试**：`npm test -w @worm-print-platform/canvas -- container-props table`。
- [ ] **Step 3: 实现控件、提示与三语文案**。
- [ ] **Step 4: 运行验证**：同一命令全绿；`npm run verify:i18n` 通过（若提示 locale-keys 需更新，按脚本输出同步）。

---

### Task 8: 示例模板、出纸集成断言与全量回归

**Files:**
- Modify: `demos/templates/template-sampling-form-nested.json`
- Modify: `services/render/src/nested-sampling-form.integration.test.ts`

**Interfaces:**
- Consumes: Task 1–7 全部实现；既有 `renderPdf` / Playwright 真实 Chromium 渲染流程。
- Produces: 采样登记表 `animal-groups.options.verticalAlign = "middle"`；真实出纸几何断言。

- [ ] **Step 1: 修改模板**：仅在 `animal-groups` 的 `options` 增加 `"verticalAlign": "middle"`，不改其它字段；保存为 UTF-8 无 BOM。
- [ ] **Step 2: 写失败 / 通过的集成断言**：在 `nested-sampling-form.integration.test.ts` 增加真实 Chromium 几何断言：渲染模板（使用同一 `sampling-form-nested.data.json`）后，在浏览器 DOM 中测量 `animal-groups` 内容块（子项包围盒）中心与单元格内容区中心，垂直中心偏差在容差内（例如 ≤ 0.05mm，取实际可实现容差并在注释写明口径）；同时保留原有 PDF 文本层与单页断言。若 `renderPdf` 不暴露 DOM 测量，使用 `services/render` 已有 Playwright 入口渲染 HTML 测量（不得引入新依赖）。
- [ ] **Step 3: 跑核心与画布测试**：
  - `npm test -w @worm-print-platform/core`
  - `npm test -w @worm-print-platform/canvas`
- [ ] **Step 4: 跑强制回归与构建**：
  - `npm run build`
  - `npm run test:pagination`
  - `npm run test:table-compat`
  - `npm test -w @worm-print-platform/render`
  - `npm run verify:i18n`
  - `git diff --check`
  记录每条命令结果；`test:table-compat` 若出现 SKIP 必须写明原因。
- [ ] **Step 5: 真实 Chromium 验收记录**：打开采样登记表模板（设计器画布 + 作用域视图），确认 `animal-groups` 子项按居中显示、拖动子项不跳、属性台对齐控件可读写、单元格属性台提示 / 置灰正确；将证据（命令、观测数值、必要时截图路径）写入交付报告。**不执行 git 提交。**

---

## 交付报告要求

实施完成时回报：改动文件清单、每条任务测试结果、强制回归命令结果（含 SKIP 原因）、真实 Chromium 观测数据、已知限制与未覆盖边界。所有回复使用简体中文。
