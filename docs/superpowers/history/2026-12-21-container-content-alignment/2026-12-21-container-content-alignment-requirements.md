# 容器内容整体对齐（垂直 / 水平）需求与技术规格

日期：2026-12-21
状态：决策已确认（grilling Q1–Q9 收敛）
范围：`packages/core`（渲染与容器排布、i18n、单测）、`packages/canvas`（设计态槽位、拖拽换算、属性台、单测）、`demos/templates`（采样登记表示例）、`services/render`（真实 Chromium 出纸验收）
关联文档：
- `docs/superpowers/history/2026-12-17-div-cell-unified-layout/2026-12-17-div-cell-unified-layout-design.md`（div / cell 选项与排布模式）
- `docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container-requirements.md`（单元格首层布局容器与 `0` 继承哨兵）
- `docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md`（作用域舞台）

## 0. 已确认决策（Q1–Q9）

| 编号 | 决策项 | 结论 |
| --- | --- | --- |
| Q1 | 能力层级 | 布局容器（`div`）与区块（`cell`）统一提供容器级内容对齐；不做表格单元格专用适配，单元格场景通过“容器撑满单元格内容区”走同一链路。 |
| Q2 | 字段 | 复用现有 `ElementOptions.verticalAlign` 与 `ElementOptions.textAlign`，不新增字段。 |
| Q3 | 容器 `textAlign` 语义 | 只控制排布结果**整体**在容器内容盒内的水平位置（`left / center / right`）；不向下继承、不改变子元素自身文字对齐；不提供 `justify`（运行时按 `left` 处理）。 |
| Q4 | 单元格首层容器高度 | 单元格内首层布局容器（`td` 的直接子 `div`）`width = 0` / `height = 0` 在出纸端解析为单元格内容区宽 / 高（扣除 `td` 内边距），与画布 `resolveInheritedNestedBox` 同口径；非单元格内（`div` / `cell` 内部）的 `0` 高仍随内容高；单元格所在行无固定行高（自适应行高）时退回内容高。 |
| Q5 | 对齐最小单元 | 整块平移：按既有排布算法算出的全部行 / 子项包围盒作为一个整体平移，子项相对位置与 `gapX / gapY` 不变。 |
| Q6 | 画布设计态 | 与出纸同口径同步偏移：槽位、作用域视图、选中框、手柄、拖拽落点都基于对齐后坐标；拖拽写回时扣除偏移。 |
| Q7 | 单元格属性台衔接 | 职责分离：单元格 `align / valign` 只管单元格直接文本；容器对齐在容器属性台布局分组与作用域布局编辑器设置；单元格有布局容器时属性台给出提示，无直接文本时对齐控件置灰。 |
| Q8 | `cell` 的 `absolute` 模式 | `verticalAlign` 与 `textAlign` 都不参与，保持显式坐标语义；对齐只作用于流式排布（`div` 各排布模式与 `cell` 的 `flow` 模式）。 |
| Q9 | 示例模板 | `demos/templates/template-sampling-form-nested.json` 的 `animal-groups` 增加 `verticalAlign: "middle"`，并补真实出纸断言与画布验收。 |

## 1. 背景与问题

1. 表格单元格虽然有 `valign`（默认 `middle`），但只对 `<td>` 的直接内联内容生效；单元格内放布局容器后，容器是块级 / 绝对定位元素，`td` 的 `vertical-align` 无法作用于它。
2. `div` 与 `cell` 当前没有任何垂直 / 水平对齐配置：
   - `div` 仅支持 `direction / columns / gapX / gapY / wrap / autoSpan / maxSpan / fixedColumns / fixedRows / paginationMode / padding / overflow`；
   - `cell` 仅支持 `childLayout / direction / gapX / gapY / autoWidth / padding`。
   - 出纸渲染中 `div` 流式行为固定 `align-items: flex-start`，固定列位网格固定 `align-items: start`，`cell` flow 子项按游标从内容盒左上角累加。
3. 画布与出纸对 `0` 高度的解释不一致：画布 `resolveInheritedNestedBox` 把单元格首层布局容器的 `height = 0` 显示为继承单元格内容区高；出纸 `renderElementBody` 对 `div` 的 `height = 0` 一律输出 `height: auto`。采样登记表的 `animal-groups`（`height = 0`，实际内容高 23.08mm）因此落在 26.7mm 单元格的顶部，容器自身没有剩余高度。
4. 属性台文本外观分组只在 `propertyGroup === 'text'` 的元素上渲染 `verticalAlign / textAlign` 控件；`div / cell` 属于 `general`，看不到这两类控件。
5. 单元格属性台已有 `align / valign` 单选控件，容易被误认为能控制容器内整体居中。

## 2. 字段与值域

| 字段 | 位置 | 值域 | 容器缺省语义 |
| --- | --- | --- | --- |
| `verticalAlign` | `ElementOptions`（已有） | `'top' \| 'middle' \| 'bottom'` | 未设置或非法值按 `top`（与存量逐字一致） |
| `textAlign` | `ElementOptions`（已有） | `'left' \| 'center' \| 'right' \| 'justify'` | 未设置或非法值按 `left`；`justify` 在容器上按 `left` 处理，不提供 UI 档位 |

- 不新增任何字段；动态规则白名单与值域（`packages/core/src/render/dynamic-rules.ts`）已包含 `verticalAlign` 与 `textAlign`，无需改动。
- 表格单元格的 `align / valign`（`TableCell` / `RenderCell`）字段与语义不变。

## 3. 排布结果与对齐语义

- **容器内容盒**：容器外盒（`width × height`）扣除内边距（`contentPaddingTop/Right/Bottom/Left` 优先，回落 `padding` 简写）与四边边框后剩余区域，与现有 `box-sizing: border-box` 一致。
- **排布包围盒**：
  - `div`：`layoutDivItems` 输出的视觉行；包围盒宽 = 各行 `max(item.left + item.width)`，高 = `max(row.top + row.height)`（空容器为 0）。
  - `cell`（`flow`）：沿 `direction` 游标累加的子项外接矩形。
  - 包围盒不含容器内边距与边框。
- **偏移公式**（`mm`，单调不减，内容超出内容盒时不产生负偏移）：
  - 水平：`left → 0`；`center → max(0, contentBoxWidth - contentWidth) / 2`；`right → max(0, contentBoxWidth - contentWidth)`。
  - 垂直：`top → 0`；`middle → max(0, contentBoxHeight - contentHeight) / 2`；`bottom → max(0, contentBoxHeight - contentHeight)`。
- **整块平移**：所有行 / 子项统一加同一 `(offsetX, offsetY)`，不改变子项相对坐标、行内顺序、`gapX / gapY`、子元素自身尺寸与文字对齐。
- **内容超出**：包围盒大于内容盒时偏移为 0，保持既有溢出 / 裁切规则（`overflow`）不变。

### 3.1 生效矩阵

| 容器与模式 | `verticalAlign` | `textAlign` | 说明 |
| --- | --- | --- | --- |
| `div`，`direction: row`，`columns: 0`（流式 flex wrap / 自然换行） | 生效 | 生效 | 全部行整体垂直平移；整块水平平移 |
| `div`，`direction: column` | 生效 | 生效（列项宽占满内容宽时包围盒无水平余量，自然为 0） | 整列块平移 |
| `div`，`columns > 0`（固定列位网格） | 生效 | 不生效 | 网格列宽均分占满内容宽，无水平余量；垂直按整块平移 |
| `div`，`paginationMode: dynamic` 顶层分页 | 不生效（每片高度由内容撑开，无剩余高度） | 同左，有水平余量时按整块平移 | 分页切片不拆分对齐逻辑 |
| `cell`，`childLayout: flow` | 生效 | 生效 | 子项外接矩形整块平移 |
| `cell`，`childLayout: absolute` | 不生效 | 不生效 | 显式 `left / top` 坐标模式（Q8） |

单元格自身的 `align / valign` 与容器上的 `verticalAlign / textAlign` 互不影响：前者控制 `td` 直接文本，后者控制容器内部排布结果。

## 4. 高度来源与 `0` 哨兵

### 4.1 单元格内首层布局容器

- 仅处理 `<td>` 直接子节点中的 `type = 'div'` 元素（与画布 `resolveNestedDisplayBox` 仅对 `parentStep.relation === 'cell'` 且 `type === 'div'` 走 `resolveInheritedNestedBox` 一致）。
- 继承规则与 `packages/canvas/src/core/nested-box.ts` 的 `resolveInheritedNestedBox` 一致：
  - `width = 0` → 有效宽 = 单元格内容区宽（`cellFitWidthMm(表格列宽, 列索引, 单元格, 默认内边距)`）；绝对定位原点 `left` 需加 `td` 左内边距才落在内容区原点。
  - `height = 0` → 有效高 = 单元格内容区高（`cellFitCapMm(渲染行, 行索引, 单元格, 默认内边距)`）；`top` 需加 `td` 上内边距。
  - 作者显式非 0 维度保留原值，不做 padding 偏移。
- **固定行高判据**：只在单元格所在行高确定（模板行高为正数或表级固定行高模式，且不是自适应行高）时解析 `height = 0` 为内容区高；行高依赖内容测量撑开（自适应行高）时该容器高度退回 `auto`（随内容高），避免“行高 ← 内容高 ← 行高”循环。`width = 0` 的继承不受行高判据影响。
- `div` / `cell` 内部的嵌套容器（非单元格首层）`height = 0` 继续按内容高，不做继承。
- 动态分页顶层容器不参与本次继承变更。

### 4.2 容器自身非 0 高度

容器 `height > 0`（或非单元格首层由父布局解析出的确定高度，如区块内 `width / height > 0` 的容器）时，内容盒高 = 容器外高扣除 `padding` 与边框；`verticalAlign` 在该余量内平移。

## 5. 出纸渲染实现要点（单一真源）

### 5.1 对齐偏移纯函数（core）

新增 `packages/core/src/render/container-align.ts`（从 `packages/core/src/index.ts` 或既有渲染导出入口导出，供 core 渲染与 canvas 设计态共同消费）：

```ts
export interface ContainerAlignOffsetInput {
  /** 容器内容盒宽 / 高（mm，已扣内边距与边框） */
  contentBoxWidth: number
  contentBoxHeight: number
  /** 排布结果包围盒宽 / 高（mm） */
  contentWidth: number
  contentHeight: number
  /** 容器 options.textAlign / options.verticalAlign 原值 */
  alignX?: unknown
  alignY?: unknown
}

export interface ContainerAlignOffset { x: number; y: number }

export function resolveContainerAlignOffset(input: ContainerAlignOffsetInput): ContainerAlignOffset
```

- 归一化非法值 / `justify` 为 `left` / `top`；数值非有限或负值时按 0；结果保留 3 位小数（与现有 `mmStr` 同口径，避免浮点噪声进入样式）。
- 出纸与画布必须调用同一函数，禁止两端各写一份公式。

### 5.2 `div` 出纸

- `renderDivBodyHtml` / `renderDivItemElement` 路径：用 `layoutDivItems`（或 `BoundDivRow` 现有行结果）算包围盒与偏移；当偏移非 0 时，把同一偏移以 `position: relative; left: ${x}mm; top: ${y}mm`（或与现有行样式兼容的等价整体平移方式）施加到所有输出行 / 自然换行 flex 容器上，保证整块平移、不改变内部 flex / grid 排布与宽度计算。
- `dynamic` 顶层分页每片按现有入口渲染，无剩余高度时偏移为 0。
- 固定列位（`columns > 0`）只应用垂直偏移，不应用水平偏移。

### 5.3 `cell` 出纸

- `renderCellInnerHtml` 的 `flow` 分支：用游标累加得到的子项外接矩形与容器内容盒算偏移，把 `offsetX / offsetY` 加到每个克隆子项的 `options.left / options.top` 后再调用 `renderNested`。
- `absolute` 分支直接跳过对齐。

### 5.4 单元格内首层容器继承

- 在表格单元格渲染出口（`renderMatrixRows` 的 `cell.children` 渲染处）为直接子 `div` 注入继承后的有效尺寸与原点（不修改模板数据）；嵌套 `div` 内部子元素不继承。
- 与画布 `resolveInheritedNestedBox` 同口径：宽 0 才补 `left` 内边距原点，高 0 才补 `top` 内边距原点。
- 继承后的容器宽高作为 `renderDivBodyHtml` 的内容盒尺寸来源，使 `verticalAlign / textAlign` 生效。

## 6. 画布设计态

- `computeDesignSlotsFor(container, children, parentInnerWidth = 0, ...)` 扩展以提供容器有效外高 / 内容盒高（或由调用方传入容器内容盒尺寸）；输出槽位叠加 `resolveContainerAlignOffset` 的同一偏移。
- 调用点同步更新：
  - `packages/canvas/src/shell/elements.ts` 容器子元素渲染；
  - `packages/canvas/src/core/store.ts` 的 `resolveNestedDisplayBox`；
  - `packages/canvas/src/core/nested-box.ts` 的自然高度测量路径（自然测量不给父高 / 不叠加垂直偏移，避免测量循环；仅实际显示槽位叠加）。
- `cell` 的 `absolute` 模式与 `div` 固定列位水平偏移规则同出纸：`absolute` 不加偏移；固定列位不加水平偏移。
- 拖拽、落点与移动写回：所有由指针位置换算并提交嵌套子元素 `left / top` 的入口（画布内拖动、跨容器移动、单元格拖放、属性台坐标输入外的拖拽路径）在写回前扣除容器当前的 `(offsetX, offsetY)`，保证松手位置与视觉位置一致；缩放（尺寸）不改 `left / top` 基准。

## 7. 属性台与交互

- **容器属性台**（`packages/canvas/src/shell/property-panel.ts` 的 `div` / `cell` 布局分组）新增：
  - 垂直对齐：上 / 居中 / 下（读写 `verticalAlign`，未设显示 `top`）；
  - 水平对齐：左 / 居中 / 右（读写 `textAlign`，未设或 `justify` 显示 `left`）。
  - 复用的 radio 控件与容器专属标签 / 提示文案走 `packages/core/src/i18n`（zh / en / th 三语 + locale-keys 校验）。
- **作用域布局编辑器**（`scopeLayoutEditor`）同样提供上述两项，保证进入“嵌套容器编辑区域”后可直接配置当前容器。
- **单元格属性台**（`table-props.ts` 的 `cell-align` / `cell-valign` 区域）：
  - 单元格存在布局容器子节点时显示提示：容器内对齐请在布局容器属性台设置；
  - 单元格没有直接文本（`formatter` 为空）时对齐控件置灰；有直接文本时控件保留可用（仍作用于单元格直接文本）。
- 画布与出纸行为一致：属性台改动即时反映到画布槽位（含作用域视图与手柄）。

## 8. 模板示例

- `demos/templates/template-sampling-form-nested.json`：`animal-groups.options` 增加 `"verticalAlign": "middle"`，其余字段不改。
- 验收断言：
  - 出纸端：`animal-groups` 内容块中心与单元格内容区中心一致（真实 Chromium 出纸测量，容差不超过 0.5mm 量级，按既有 render 测试惯例）；
  - 画布端：采样登记表打开后 `animal-groups` 子项槽位与出纸一致。

## 9. 非目标

- 不新增模板字段或 schema 变更；不修改分页 / 测量算法、导出链路与插件。
- 不做容器对齐的文字继承（`textAlign` 不穿透子元素文字）；不提供 `justify`。
- 不改 `cell` 的 `absolute` 模式坐标语义；不改单元格自身 `align / valign` 的语义。
- 不改表格行高模型、不改既有模板中非示例容器的配置。
- 不处理原型或评审专用元素；不改 `.memory/`。

## 10. 验收与回归矩阵

- 单测：`npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`。
- 构建与类型：`npm run build`（或相关 workspace build + typecheck）。
- 分页回归：`npm run test:pagination`（改动涉及表格渲染 / 容器高度继承）。
- 表格嵌套兼容：`npm run test:table-compat`（改动 `packages/core/src/render/*` 与 `packages/canvas/src/core/*`，必须全绿，SKIP 须说明原因）。
- 渲染服务集成：`npm test -w @worm-print-platform/render`（真实 Chromium 出纸，含新增对齐断言）。
- i18n：`npm run verify:i18n`。
- 真实 Chromium 验收：画布与作用域视图偏移、拖拽落点、属性台控件与置灰提示、采样登记表动物类别居中。
- `git diff --check`。
