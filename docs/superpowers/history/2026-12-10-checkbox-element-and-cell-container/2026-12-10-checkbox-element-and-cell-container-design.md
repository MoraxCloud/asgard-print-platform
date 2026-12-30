# 复选框元素与表格单元格容器（设计）

日期：2026-12-10
状态：待批准（仅方案，不含实现）
涉及包：`packages/core`、`packages/contract`、`packages/canvas`、`packages/mcp`（只读）、`demos`

> 2026-12-14：阶段二已整合进 [容器与嵌套统一设计（单元格容器 + 布局容器 + 循环容器）](2026-12-14-container-nesting-unified-design.md)。本文 §6 只保留旧方案，不能作为实现依据；checkbox 部分也仅保留历史讨论，当前代码只有 `checkboxLabel`。

## 1 意图与背景

`docs/print-template-requirements/sample-registration-form.md` 的「采样登记表」有 20 多项勾选（动物类别、样品类型、场点类别、采自动物）与 40 行明细，表格单元格还需要容纳「耳标号 + 单位 + 条码」这类复合内容。现状两条路都不通：

- 全仓没有勾选类元素，最接近的替代是 `text` 里手输 `☑/□` 字形，或拿 `rect` 画方框。字形依赖字体，缺字即出空白；`rect` 无圆角、无勾选状态，出纸还不读 `backgroundColor`（`packages/core/src/render/html-generator.ts:548-555` 只读边框）。`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:80-82` 里 checkbox 单元格一直被列为 P2 未实现。
- `TableCell` 是叶子格：`packages/core/src/designer/types.ts:214-270` 只有 `formatter/cellType/对齐/字体/边框`，`cellType` 仅 `text|barcode|qrcode|image` 四选一（`:211`）；`packages/canvas/src/shell/table.ts:443-458` 的 `cellContent` 也只分这四支。一格只能放一样东西。

所以要做的是两个**通用能力**，不是为单张模板临时拼版：一个可绑定状态的矢量复选框，一个能让单元格装下多个已有元素的容器。

## 2 目标 / 非目标 / 反目标

**目标**

1. 新增内置元素 `checkbox`：矢量勾选，`checked` 支持布尔与表达式；不绑数据时印出空白方框供读者**在纸上手填**（不是画布点击切换，见非目标）。
2. 新增内置元素 `checkboxLabel`：框 + 可选标签的复合元素，标签位左/右可切，间距可调，标签为空时间距归零。
3. 两者可进页眉/页脚/内容三区，也可进阶段二的单元格容器。
4. 三端同构：浏览器预览打印、`services/render` PDF、`clients/client` 静默打印产出同一结果。
5. `TableCell.children?: PrintElementData[]`：绝对定位、mm 坐标、原点在单元格内容区；支持白名单内的文本、码类、图片、形状、勾选类。
6. 子元素可被选中、拖动、缩放、改属性、删除，走统一寻址，不靠「id 全局唯一 + 只在三个顶层数组」这条已被打破的假设。
7. 存量模板零迁移：没有 `children` 的单元格与今天逐字一致；没有新类型的模板不受影响。
8. 契约、体检、MCP 元素清单能看见新类型与子元素，不产生「合法但不可操作」的脏数据。

**非目标**

- 三态复选框（是/否/未知）、自定义勾选字符、图片勾选、勾选组联动、批量创建 20+ 项。
- 画布上点击方框切换 `checked`（命中测试、拖拽/双击互斥、撤销粒度都要单独设计）：设计态只经属性台设置，纸面手勾由人完成。
- 单元格内嵌 `table`、`flowList`、`pageNumber`、`html`（白名单外一律拒绝）。
- 单元格内子元素的 `autoHeight` 与 `shrink`：行高固定，文本只换行/裁切。
- 子元素跨格拖动、多选子元素、子元素编组、图层面板树形展开。
- 阶段二让 MCP 写子元素（本期只读暴露）。
- 顺手修 `rect/oval` 出纸不读 `backgroundColor` 的存量不一致（另立任务，见 §8）。

**反目标**

- 用未知字段承载语义、绕过契约校验。
- 只改画布不改出纸（或反之），让设计态与纸面分叉。
- 给子元素补 `data-element-id` 后污染顶层测量/包围盒，用「看起来对」的设计掩盖测量口径破坏。
- 在 `canvas` 核心硬编码 `if (type === 'checkbox')` 之类的分支绕过注册表。

## 3 约束

- **单位**：几何 mm，边框线宽与字号 pt，`checkedLineWidth` 用 pt；模板 JSON 不写 `px`（`packages/core/src/unit-system.ts` 是唯一换算入口）。
- **分层**：`core`（纯逻辑 + 同构 HTML）→ `plugin-kit` → `canvas`（Web Components）→ 宿主；`canvas/shell/table.ts` 不得反向 import `shell/elements.ts`（现为 `elements.ts → table.ts` 单向）。
- **插件同权**：新元素经 `defineElementPlugin`（`packages/core/src/designer/element-plugin-registry.ts`）+ 画布 `registerElementDefinition` / `registerElementRenderers` 登记，不在渲染主链写特例分支。
- **同构**：内容渲染规则在 `core` 单点维护，`canvas` 只做设计态包装；不许单端私有补丁。
- **单一真源**：单元格子元素白名单、默认值、option 元数据各自只有一个导出点，其余包引用同一常量。
- **强制漂移闸门**：`OPTION_META: Record<keyof ElementOptions, Meta>`（`packages/contract/src/option-meta.ts:34`）与 `elementTypeSchema` 双向对齐闸门（`packages/contract/src/schema/element.ts:12-26`）要求 core 新增 option 键/类型时同步改契约，否则 `tsc` 直接红。
- **i18n**：素材卡、属性台、诊断文案一律走 `packages/core/src/i18n`，键由 `packages/core/scripts/gen-locale-keys.mjs` 生成三语（zh-CN / en-US / th-TH），不硬编码中英文。

## 4 方案对比

### 4.1 勾选框用什么承载

1. **新增内置元素 `checkbox`（选定）**。矢量勾选、状态可绑定、三端一份实现，也能作为单元格子元素；代价是 `BuiltinElementType` 联合、能力表、画布定义表、契约 enum、i18n 六处同步。
2. 扩 `rect`：加 `borderRadius` + `checked` + 画勾。改动面小，但把「形状」和「表单控件」搅在一起，`rect` 的 `acceptsElementBorder:false` 语义、出纸不读背景色的存量问题都会连带暴露，且无法表达「框 + 标签」。
3. 复用 `text` + `☑/□` 字形或 svg 图标字体。零核心改动，但缺字即出空白、勾选线与框对不齐、无法精确控制线宽与内边距，纸面不可控，否决。

### 4.2 单元格容纳多元素怎么做

1. **`TableCell.children?: PrintElementData[]`（选定）**。复用现有元素模型与 options 语义，坐标系与「绝对定位 + mm」完全一致；代价是打破「元素只在三区顶层数组」的假设，必须补统一寻址（§6.2）。
2. 子元素仍放顶层 `elements`，加 `parentCell` 归属字段。渲染/寻址可复用扁平数组，但几何表达出现两套（顶层绝对坐标 vs 单元格相对坐标），拖拽、分页、复制、MCP 都要按归属分支，且「父格删除后残留孤儿元素」需要垃圾回收，长期更贵，否决。
3. 新增容器元素类型 `cellBox`，单元格只放一个容器。多一层间接仍解决不了「单元格是表格内部结构」的定位问题，且与 `docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md` 的项模板模型重复建设（该设计至今未实现，仓库内没有 `flowItemTemplate`），否决。

注：`2026-12-09-loop-container-design.md` 的「项框内子元素绝对定位 + 白名单 + 固定项高」是本设计阶段二直接沿用的先例，但本设计不依赖它是否落地，也不把 `flowList` 纳入单元格白名单。

## 5 阶段一：`checkbox` 与 `checkboxLabel`

### 5.1 类型登记清单

| 位置 | 改动 |
| --- | --- |
| `packages/core/src/designer/types.ts:128-132` | `BuiltinElementType` 增 `'checkbox' | 'checkboxLabel'` |
| `packages/core/src/designer/element-capabilities.ts:100-212` | `BUILTIN_ELEMENT_CAPABILITIES` 增两项：`acceptsElementBorder: false`（框由自身分支单点绘制，与 `rect`/`oval` 同档：`resolveElementBorder` 返回 null，不叠加第二圈）、`zoneAllowed: true`、`defaultOptions` |
| `packages/contract/src/schema/element.ts:11-14` | `elementTypeSchema` 增同两名（闸门强校验） |
| `packages/canvas/src/core/element-definitions.ts:66-82` | 素材卡：图标 `SquareCheck` / `SquareCheckBig`（lucide 名，复用既有图标派生链），`propertyGroup: 'general'`，`material: true` |
| `packages/canvas/src/shell/elements.ts:189-257` | `BUILTIN_CONTENT_RENDERERS` 增两项渲染器 |
| `packages/core/src/render/html-generator.ts:522-624` | `switch` 增两 case（只做盒与勾选图形，不走 `default` 文本回落） |
| `packages/core/src/i18n` | 素材卡标题、属性台标签、诊断文案三语键 |

### 5.2 数据模型

新增 option 键（都进 `ElementOptions`，即 `packages/core/src/designer/types.ts:328-503`）：

```text
// 共用（checkbox / checkboxLabel）
checked?: boolean | string      // 布尔或表达式；缺省 false
checkedStyle?: 'check' | 'cross' | 'fill'   // 缺省 'check'
checkedColor?: string           // 缺省 '#333333'
checkedLineWidth?: number       // pt，缺省 0.6
checkedPadding?: number         // mm，勾选图形到框内沿的留白，缺省 0.6
checkboxRadius?: number         // mm，框圆角，缺省 0

// 仅 checkboxLabel
labelPosition?: 'left' | 'right' // 缺省 'left'
labelGap?: number                // mm，框与标签间距，缺省 1.5；标签为空时按 0 处理
```

复用现有键：`borderWidth`（pt，缺省 0.75）、`borderStyle`、`borderColor`（缺省 `#333`）、`backgroundColor`（缺省透明）、`fontSize/color/fontFamily/fontWeight/textAlign`（标签文本）。

标签内容走 `formatter`（不是新键）：这样表达式求值、绑定注册表 `bindings[].targetPath: 'options.formatter'`、属性台内容分组、双击编辑（`dblEditableField: 'formatter'`）全部零改动复用。

契约侧：`checked` 是 `boolean | string`，`OPTION_META` 只有 `bool` / `text` 两档，单档放不下。登记为 `text` 并在 `STRUCTURED_OVERRIDES`（`packages/contract/src/schema/element.ts:80-95`）覆盖为 `z.union([z.boolean(), z.string()])`——该覆盖表按 option 键生效，与 kind 无关。`checkboxRadius/labelGap/checkedPadding` 登记 `mm`，`checkedLineWidth` 登记 `pt`，`checkedStyle/labelPosition` 登记 `enum`。

### 5.3 求值语义

- `checked === true` → 勾选；`false`/缺省/空串 → 空框。
- 字符串走既有表达式求值：`'{isVaccinated}'` 在绑定阶段按当前行字段求值；结果按 `true / 'true' / 1 / '1' / 'Y' / '是'` 判真，其余判假，求值失败（缺字段）判假。
- `checked` 与 `formatter` 同档登记进 `DYNAMIC_OPTION_KEYS`（`types.ts:306-323`），使 `dynamic` 规则能逐行驱动勾选（例如「只勾当前行」）。
- 设计态显示**原始表达式**（`{isVaccinated}` 时代的方框保持空框），与 `text` 元素「设计态显示原始表达式」的口径一致（`packages/canvas/src/shell/elements.ts:190-198`），避免作者看到假的勾选结果。

### 5.4 落纸渲染

盒：外层 `.print-element` 只用 `elementPositionStyle` 的定位，**元素级边框不参与**——`acceptsElementBorder` 为 false 时 `resolveElementBorder` 直接返回 null（`packages/core/src/render/element-border.ts:60`），不会与自绘框叠两圈。

框与背景由本分支自己追加（与 `rect`/`oval` 同一写法，`html-generator.ts:552-555`），两种类型落点不同：

- `checkbox`：元素盒就是方框 → 整圈 `border`、`border-radius:{checkboxRadius}mm`、`background-color`、SVG 勾全部落在外层 `.print-element` 上。
- `checkboxLabel`：外层只铺 `background-color`；方框是内层 `<div>`（`width/height = height`、垂直居中、自带 `border` + `border-radius` + SVG 勾），标签占剩余宽度——边框不能圈住标签。
- `borderStyle === 'none'` 或 `borderWidth <= 0` → 不输出 border（与 `parseBorder` 判据同语义，`element-border.ts:41-45`），此时只剩勾选图形与背景色。
- `background-color` 必须本分支自己追加：`elementPositionStyle` 不含背景色，`backgroundColor` 只在 `textStyle`（`html-generator.ts:415`）里输出，这就是 §8.4 那条 rect/oval 存量不一致的根因。
- 分边 `borders` 在本类型不生效，且**不需要额外改代码**：属性台的逐边勾选与边框预设已被 `acceptsElementBorder` 闸门隐藏（`packages/canvas/src/shell/property-panel.ts:431`），格式刷同样不写边框（`packages/canvas/src/core/format.ts:486,517`）；`borderStyle/borderWidth/borderColor` 三个字段无条件显示，仍可编辑。

勾选图形用内联 SVG，不用字体、不用字符：

- 取方框内容区短边 `S = min(width, height) - 2 × checkedPadding`（mm；`checkboxLabel` 的方框恒为 `height × height`，故 `S = height - 2 × checkedPadding`），勾选图形占 `S × S` 的居中正方区域。
- `viewBox="0 0 100 100"`，`preserveAspectRatio="none"` 不产生变形（容器本身是正方），`fill="none"`；`stroke` 与 `stroke-width` 必须写成**标签属性**（`stroke-width = checkedLineWidth(mm) / S × 100`），不能只写 CSS——`export-ofd` 的 SVG 解析只读属性（`marketplace/plugins/export-ofd/src/svg-vector.ts:392-400`）。
- 只用 `<path d="M … L …">` 与 `<rect>`，**不用 `<polyline>`/`<line>`/`<circle>`**：`parseSvgVector` 的 token 正则只认 `g/rect/path/text`（`svg-vector.ts:327`），其它标签会被整条忽略——OFD 出纸会只剩方框、丢勾，而且不报错。
- `stroke-linecap="round"` 可以写：浏览器与 `services/render` 尊重它，`export-ofd` 不解析端点样式，OFD 端降级为平头。这是已知端差，判据只看勾存在、位置、线宽，不看端点形状。
- `check`：`d="M 20 55 L 42 76 L 80 26"`；`cross`：`d="M 25 25 L 75 75 M 75 25 L 25 75"`；`fill`：`<rect x="0" y="0" width="100" height="100" fill="{checkedColor}">`（无描边）。
- 线宽换算只依赖 mm 与 pt，绝不读字体度量；`S <= 0`（内边距吃掉整格）时不画勾，只画框并记诊断。

`checkboxLabel` 的排版：

- 方框恒为 `height × height`，垂直居中于元素盒；标签占剩余宽度，`labelPosition` 决定先后顺序。
- 间距 = 标签内容为空 ? 0 : `labelGap`。
- 背景色 `backgroundColor` 铺满整个元素盒（含标签占用的区域），与 `text` 的背景口径一致；方框本身另有自己的边框与圆角，因此「拖宽盒子」不会把方框拉成矩形——方框恒为正方。
- 标签文本沿用 `text` 的 `textStyle` 与 `ellipsis/换行` 判据（`html-generator.ts:466-471`），不引入第二套文本口径。

`canvas` 侧渲染器与出纸同源：盒样式、`S` 的算法、勾选折线点集抽成 `core` 的纯函数（如 `resolveCheckboxBox(opts)` / `CHECKBOX_PATHS`），画布只负责把结果转成虚拟节点样式，禁止在画布再写一份坐标。

### 5.5 设计器

- 素材台：位于形状组之后，标签走 i18n；拖入三区与形状同路径。
- 属性台：`propertyGroup: 'general'` 之外单列「勾选」分组（勾选样式 / 勾选色 / 线宽 / 内边距 / 圆角 / 是否勾选），`checkboxLabel` 额外「标签位置 / 间距 / 标签内容」。
- 双击：`checkbox` 无文本可编辑，`dblEditableField` 不设；`checkboxLabel` 设 `formatter`。
- 画布显示设计态勾选：遵循 §5.3，`checked` 为字面布尔时直接显示，为表达式时显示空框。
- 画布**不提供点击切换**：`checked` 只经属性台的布尔开关写回字面值（写表达式则走表达式输入）；单击仍是选中元素，`checkboxLabel` 双击进标签编辑。纸面「手勾」是打印后由人手填写，不产生任何模型写入。

### 5.6 默认值

| 键 | `checkbox` | `checkboxLabel` |
| --- | --- | --- |
| `width` / `height` | 3.5 / 3.5 mm | 20 / 3.5 mm |
| `borderWidth` | 0.75 pt | 0.75 pt |
| `borderColor` | `#333` | `#333` |
| `checkedStyle` | `check` | `check` |
| `checkedLineWidth` | 0.6 pt | 0.6 pt |
| `checkedPadding` | 0.6 mm | 0.6 mm |
| `checkboxRadius` | 0 | 0 |
| `labelPosition` / `labelGap` | — | `left` / 1.5 mm |
| `formatter` | — | 空（纯框，作者自行填标签） |

默认值变更需同步 `createDefaultOptions` 相关快照测试（`packages/core/src/designer/__tests__/element-capabilities.spec.ts`）与 canvas `__tests__/element-definitions.spec.ts`。

## 6 阶段二：单元格容器

> 本节整节已被 [表格单元格容器设计（P3 v2）](2026-12-14-table-cell-container-design.md) 取代，保留内容仅供追溯。旧寻址、选中态、DOM 标记、grid 禁令、递归契约和 MCP 边界均不得按本节实现。

### 6.1 数据模型与白名单

```ts
// packages/core/src/designer/types.ts:214-270 内新增
children?: PrintElementData[]   // 单元格子元素；不存在 = 旧叶子格
```

- 子元素复用 `PrintElementData`（`id/type/options/printElementType`，`types.ts:515-520`），所有选项语义（表达式、边框、对齐、码制、图片 fit）零改动继承。
- `children` 存在即容器模式：忽略本格 `formatter/cellType`；`children: []` 合法（空容器）。
- 白名单（core 单一导出 `TABLE_CELL_CHILD_TYPES`）：

```text
text, longText, checkbox, checkboxLabel, barcode, qrcode, image,
rect, oval, hline, vline
```

禁止：`table`、`flowList`、`pageNumber`、`html` 及任何插件类型（插件渲染拿不到设计器上下文，且引入不可控外部依赖）。

- 子元素 `left/top` 相对**单元格内容区**（已扣 `padding`）；`width/height` 为自身盒尺寸；单位 mm，边框 pt。
- 子元素文本只换行/裁切：`textFit` 强制按 `clip` 处理，`autoHeight`/`shrink` 在本容器内被忽略并记诊断（行高固定，任何撑高都会破坏分页预算）。
- 一个单元格的子元素 `id` 在**本格内**唯一；跨格、跨表允许重复，因此禁止用 id 做全局定位（§6.2）。

### 6.2 寻址模型

```ts
interface ElementPath {
  elementId: string            // 顶层元素（表格）
  cell?: { r: number; c: number }
  childId?: string
}
```

规则：

- 顶层元素 → `{ elementId }`。
- 单元格 → `{ elementId, cell: { r, c } }`（与 `TableSelection` 的 0 基行列一致）。
- 子元素 → `{ elementId, cell: { r, c }, childId }`。
- DOM 上 `dataset.cellChild = `${r}:${c}:${childId}``，只作事件来源标记，**不参与 `querySelector` 按 id 定位**。`patchElementDom`（`packages/canvas/src/print-designer.ts:1081-1114`）、框选（`:1353-1359`）、拖拽 ghost（`:1414-1423`）继续只遍历 `store.elements`。
- `DesignerStore` 新增：`resolvePath(path)` 返回 `{ element, cell?, child? }`；`updateAt(path, patch)`、`deleteAt(path)`、`selectPath(path)`。既有 `updateElement/deleteSelected/...` 保持顶层行为不变，内部改走 `resolvePath`，避免两条写路径。
- 选中态新增第四个正交字段 `cellChildSelection: { elementId, r, c, childId } | null`（与 `selectedIds`、`tableSelection` 并列），子元素选中时清空 `selectedIds` 与 `tableSelection`，反之亦然；属性台判定顺序：`cellChildSelection` → `tableSelection` → `selectedElement` → 页面属性。
- 单一事实：`selectedIds` 里**永不**混入子元素 id（今天外部 `select(id)` 能塞进去但 `selectedElement` 返回 null，属既有陷阱，本次一并堵死）。

### 6.3 渲染

**core（`html-generator.ts`）**

1. 把 `renderElement` 的 `switch` 分支体抽成 `renderElementBody(type, el, opts, ctx)` 纯函数（`:522-624` 逐字搬运，不改行为），顶层包装仍由 `renderElement` 负责定位样式、旋转、`data-measure-id` / `data-element-id`。
2. `renderMatrixRows`（`:859-934`）单元格内容分支改为：`cell.children?.length` → 输出

```html
<div style="position:relative;width:100%;height:100%;overflow:hidden;box-sizing:border-box;">
  <div style="position:absolute;left:{mm}mm;top:{mm}mm;width:{mm}mm;height:{mm}mm;">
    ...renderElementBody(...)  <!-- 不带 measure/element 标识 -->
  </div>
  ...
</div>
```

3. 子元素**不输出** `data-measure-id` / `data-element-id` / `data-fit`：`readMeasurements`（`packages/core/src/browser/dom-executor.ts:75-101`）、`readElementRects`（`:144-170`，其中 `:153-155` 会主动跳过带后代的节点）、`applyTextFit`（`text-fit-dom.ts:78-86`）全部按顶层口径工作，不能被嵌套节点污染。
4. 子元素表达式的求值作用域与单元格 `formatter` 同口径（`packages/core/src/render/data-binder.ts:281-350` / `:373-379`）：当前行字段优先 + 数据根可访问；`{pageIndex}` / `{totalPages}` 沿用 `rawFormatter` 的最终趟重算机制。

**canvas（`packages/canvas/src/shell/table.ts`）**

- `TableCtx` 增 `renderChild?: (child: RuntimeElement, cell: { elementId, r, c }) => unknown`，由 `renderDesignElement` 通过 `ElementContentHost.renderChild`（`packages/canvas/src/core/element-definitions.ts:23-37`）注入闭包 `child => renderDesignElement(ctx, child)`。
  - 这样 `table.ts` 不需要 import `elements.ts`，打破现有单向边；`ShellCtx` 通过闭包间接可用。
  - 不开模块级全局钩子（多设计器实例会互相覆盖）。
- 单元格内容容器与出纸同构：`position:relative`、`overflow:hidden`、子元素绝对定位；子元素外层打 `data-cell-child="r:c:childId"`，不写 `data-el-id` 到可被 `querySelector('[data-el-id]')` 命中的位置。
- 动态数据行的同一格会渲染多份：**只有设计态单实例可交互**（编辑态下按 `designData` 首行渲染），交互命中一律从事件目标向上找最近的 `[data-cell-child]` 并校验当前编辑上下文，不做「按 id 找第一个节点」。
- 选中态：子元素选中时在其盒上叠选框与八个手柄，手柄事件走 `beginResize` 的子元素分支（写回 `updateAt(path, { left, top, width, height })`）。

### 6.4 测量、分页与字号

- 行高仍是 `TableRow.height` 的 min-height 语义，容器内容不参与撑高：子元素绝对定位不进入文本流，`measureTableDom`（`table.ts:805-831`）与 core 表格行高测量结果与今天一致。
- 分页不动算法：`paginateTable` / `buildRowGroups`（`packages/core/src/render/pagination-engine.ts:1133` / `:1552`）只吃行高与 rowspan，子元素不存在于分页输入。
- 字号回写不覆盖子元素：`applyTextFitSizes`（`packages/core/src/print/apply-text-fit.ts:27-50`）只按三区顶层建索引，子元素不产生 `data-fit` 键，因此不会被误写。
- 已知后果（接受并声明）：单元格内文字过多时只裁切，不涨行高；作者要更高内容需自行调行高。

### 6.5 设计器交互

| 动作 | 行为 |
| --- | --- |
| 进入编辑态 | 双击表格中某格（或在属性台点「编辑单元格」）；进入后表格整体不可拖动，单元格显示内边框，Esc / 点击格外面板退出 |
| 拖入 | 从素材台把白名单元素拖到格内 → 直接成为该格子元素，`left/top` 按落点换算为相对内容区 mm；若该格原本有内容（`formatter`/`cellType`），先把原内容**按 `cellType` 迁移成同类型子元素**（见下），再追加新元素 |
| 选中 / 多选 | 单击选中单个子元素（`cellChildSelection`）；框选与多选子元素 v1 不做 |
| 拖动 / 缩放 | 仅格内，超出内容区时几何钳到边界并裁切显示；不提供跨格拖出（跨格用复制粘贴） |
| 删除 | 选中子元素后 Delete 只删该子元素；`children` 变空时保留 `children: []`（容器模式保持，不回退成叶子格） |
| 拖动父表格 | 子元素跟随（相对坐标不变），无需重算 |
| 合并单元格 | 沿用「保留左上角」规则：被覆盖格的 `children` 丢弃前弹确认对话框，确认后一并删除 |

**原格内容迁移映射**（`cellType` → 同类型子元素，不降级、不改语义）：

| `cellType` | 子元素 `type` | 一并搬走的键 |
| --- | --- | --- |
| `text` | `text` | `formatter`、`fontSize/fontFamily/fontWeight/color/textAlign/verticalAlign` |
| `barcode` | `barcode` | `formatter`、`barcodeType/barWidth/barHeight/barQuietZone/showBarcodeText/printerDpi/fit/maxWidth/maxHeight` |
| `qrcode` | `qrcode` | `formatter`、`qrCodeLevel/qrQuietZone/fit/maxWidth/maxHeight` |
| `image` | `image` | `src`（为空时退回 `formatter`）、`fit/fitScale/objectPosition/maxWidth/maxHeight` |

- 子元素几何 = 内容区满幅：`left: 0, top: 0, width: 内容区宽(mm), height: 内容区高(mm)`，新 `id`（`newId()`）。
- 迁移后 `children` 生效即忽略父格 `formatter/cellType`（§6.1），所以在同一次改动里把父格被搬走的键清空，不留两处真源；撤销依赖整份 `pages` 快照（§6.6），不需要反向迁移函数。
- 原格完全为空（无 `formatter`/`src`）→ 不生成子元素，直接 `children: []` 后追加新元素。
- 迁移只发生在设计器写入侧，实现为 `core` 纯函数（如 `cellToChildren(cell, contentBox)`）；出纸侧只认 `children`，不猜迁移，避免两端分叉。

### 6.6 复制、撤销、合并、迁移

- **撤销/重做**：`recordHistory` 深拷贝整份 `pages`（`packages/canvas/src/core/store.ts:539-566`），嵌套 `children` 天然随快照回滚，无需额外逻辑；但必须补测试证明「子元素增删改」可撤销。
- **复制/粘贴**：`paste`（`:472-497`）与 `duplicateSelected`（`:500-506`）过去只重映射顶层 id，现在必须深拷贝并递归重映射子元素 `id` 与 `options.groupId`；`duplicatePage`（`:188-197`）同理，否则跨页复制会出现同 id 子元素（当前顶层也漏，本次一并修）。
- **迁移**：`packages/core/src/designer/utils/migrate.ts` 的 pt→mm 迁移不碰 `children`（子元素本身已是 mm）；旧模板没有 `children`，无需补字段。
- **契约兼容**：`tableCellSchema` 末尾是 `.catchall(z.unknown())`（`packages/contract/src/schema/element.ts:43-51`），今天 `children` 会静默通过但完全不受校验——所以本阶段必须显式加 `children` schema，否则就是「能保存、能过校验、但渲染/体检/MCP 全不认」的脏数据。

### 6.7 契约、体检、MCP

- `tableCellSchema` 增 `children: z.array(cellChildSchema).optional()`；`cellChildSchema` 复用 `createPrintElementDataSchema` 的选项 schema，但 `type` 用 `z.enum(TABLE_CELL_CHILD_TYPES)`，且**不允许**再嵌 `children`（无递归，避免 Zod 循环与分页不一致）。
- 白名单漂移闸门：契约测试断言 `z.enum` 取值与 core `TABLE_CELL_CHILD_TYPES` 逐字相等。
- `inspect.ts`（`packages/contract/src/inspect.ts:66-118`）递归遍历子元素：越界（`left + width > 内容区宽`、`top + height > 内容区高`）报 warning，白名单外类型报 error，重复 `childId` 报 error。
- MCP 边界（本期只读，写入口只剩「整份模板」一条）：
  - 逐元素工具：`collectElements`（`packages/mcp/src/template-operations.ts:31-58`）只读收集子元素，路径写成 `elementId#r:c/childId` 进 summary；`updateElement/moveElement` 命中子元素路径时返回明确错误「单元格子元素本期只读」，不静默忽略。
  - 整份写入工具：`print_apply_open_template` / `print_patch_open_template` / `print_draft_template` 允许携带 `children`，不额外加拒绝逻辑——它们已经过 `validateTemplateJson`（`packages/mcp/src/template-session-tools.ts:208,284`），契约递归校验就是唯一闸门；补一条测试证明「含合法 `children` 的整份写入通过、白名单外类型被拒」即可。
  - 也就是说：只读约束只覆盖「逐元素编辑」，不是「子元素永不入模板」。
- `print_inspect_layout` 走 contract 递归后的结果，自动覆盖子元素。

## 7 交付顺序与验收

**阶段一（checkbox / checkboxLabel）**

1. core：类型联合、能力表、默认值、option 键、纯函数（`resolveCheckboxBox` / `CHECKBOX_PATHS` / 真值判定）、`html-generator` 两个 case、`DYNAMIC_OPTION_KEYS`。
2. contract：`elementTypeSchema`、`OPTION_META`、`STRUCTURED_OVERRIDES.checked`。
3. canvas：定义表、渲染器、属性台分组、素材卡。
4. i18n 三语 + 键生成脚本。
5. 测试：默认值快照、落纸 HTML 快照（`check/cross/fill` 与空框各一）、`checked` 表达式真值表、`checkboxLabel` 标签空时 `gap=0`、契约 strict 校验（`checked: true` 与 `checked: '{x}'` 都合法，`checked: {}` 拒绝）、`borderStyle: 'none'` 时不输出 border、`export-ofd` 抽一个勾选元素断言 OFD 对象里**同时**有方框与勾的 path（防标签写错被静默丢弃）。

**阶段二（单元格容器）**

1. core：`TableCell.children`、`TABLE_CELL_CHILD_TYPES`、`renderElementBody` 抽取、`renderMatrixRows` 容器分支、data-binder 递归绑定与作用域。
2. canvas：`ElementContentHost.renderChild`、`TableCtx.renderChild`、容器渲染、编辑态、`cellChildSelection`、`resolvePath/updateAt/deleteAt`、拖入与自动迁移、复制/撤销深拷贝重映射。
3. contract / mcp：递归校验与体检、MCP 只读暴露。
4. 测试矩阵：

- `npm run test:pagination`（强制全绿）
- `npm test -w @worm-print-platform/core`、`npm test -w @worm-print-platform/canvas`、`npm test -w @worm-print-platform/contract`
- `npm run test -w @worm-print-platform/render`（PDF 字节与字体回归）
- 三端对照：最小演示模板（勾选组 + 含文本/条码/方框的单元格）在浏览器预览、render 服务 PDF、client 静默打印三处各出一份，比对勾选位置、线宽、容器裁切
- `export-ofd` 抽样一份，确认子元素与勾选图形不丢
- 迁移单测：`text/barcode/qrcode/image` 四种 `cellType` 各迁一次，断言子元素类型与键逐项等价、父格已清空
- MCP：含合法 `children` 的整份写入通过校验，白名单外类型被拒；`updateElement` 命中子元素路径返回「本期只读」
- 交互回归：拖入、格内拖动/缩放、删除、撤销、复制粘贴、合并确认、动态数据行下的设计态单实例

## 8 风险与留给实现者的决定

1. **扁平假设的残余面**：`measure.ts:22`、`apply-text-fit.ts:29-35`、`dynamic-layout.ts:42-68`、`data-binder.ts:137-139`、`element-factory.ts:33-62`、`panels.ts:214-255`、`format.ts:104-110`、`toolbar.ts:12-14` 都仍按三区顶层遍历。本次只改「必须改」的寻址与渲染，其余保持顶层语义并在 §7 回归里覆盖；任何需要斜穿这些函数的新功能必须先走同一寻址模型。
2. **动态行重复实例**：同一子元素在设计态 `designData` 多行时会渲染多份 DOM。**实现者的硬约束**：交互定位从事件目标向上找 `[data-cell-child]`，不得用 `querySelector` 按 id 找节点；无法满足时宁可只在单实例行上渲染子元素，也不许做「取第一个命中」。
3. **`textFit` 语义收窄**：单元格内 `autoHeight`/`shrink` 被忽略。若未来要支持，必须先解决分页预算（行高会被内容撑高），属独立设计。
4. **`rect/oval` 出纸不读 `backgroundColor`**（`html-generator.ts:552-555` 与画布 `shapeStyle` 的 `elements.ts:142-154` 不一致）：本设计不顺手改，另立缺陷任务；`checkbox` 自己的背景色按新分支读取，不复用该 `case`。
5. **留给实现者的决定**：`checked` 的「真值」判定补充哪些字符（当前 `true/1/'是'/'Y'`）；`checkboxLabel` 在 `labelPosition` 下的文本对齐默认值；容器编辑态下表格列宽/行高手柄是否仍可用（建议禁用，最小实现）。
6. **不做**：批量摆放 20+ 勾选项、勾选组联动、单元格内子元素的 MCP 写入、图层面板树形展开——需要时另立任务。
7. **OFD 端已知端差**：`stroke-linecap`/`linejoin` 不被 `export-ofd` 解析，勾的圆头在 OFD 里退化为平头；勾的**存在、位置、线宽**必须一致，端点形状不在判据内。若将来要求逐像素一致，再扩该插件的 SVG 子集，不在本设计范围。
8. **MCP 只读的准确边界**：只读 = 逐元素写工具（`updateElement`/`moveElement` 等）拒绝子元素路径；整份写入走契约校验，允许带 `children`。不要把它理解成「子元素不能出现在 MCP 写入的模板里」。
