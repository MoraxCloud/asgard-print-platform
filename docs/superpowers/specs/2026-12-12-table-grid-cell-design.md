# 表格单元格网格化设计

> 状态：**已实现，待评审**
> 创建日期：2026-12-12
> 能力标识：`table-grid-v1`
> 适用范围：现有 `table` 元素的网格行能力（行类型 `grid`）

## 采样登记表配置示例

以[采样登记表](../../print-template-requirements/sample-registration-form.pdf)为例，列表字段为 `samples`，每条记录包含 `earTag` 和 `sampleNo`。

1. 在现有表格中设置 7 列。保留表头，选中明细区域并将行类型改为“网格行”。新建表格中默认的数据、小计、汇总行可一起选中转换。
2. 在“表格设置”选择数据源，设置前缀列数为 1、每组格数为 2。第 1 列填写“样品信息”并开启按值合并，第 2、3 列分别填写 `{samples.earTag}`、`{samples.sampleNo}`。后两组会自动同步。
3. 选择固定行数，输入 14。每页最多容纳 42 条记录。40 条时末行空两组，43 条时第 43 条排在续页首组。若末页无需留空行，改用动态行数并设置每页上限为 14。
4. 需要跨列的单字段列表可将每组格数设为 1，再开启“允许内容跨列”。每组多格时只做整组换行，保留各字段的位置。

[布局与分页测试](../../../packages/core/src/render/table-grid.test.ts) · [设计器测试](../../../packages/canvas/src/shell/__tests__/table-grid.spec.ts) · [模板校验测试](../../../packages/contract/src/__tests__/table-grid.test.ts)

## 0. 文档定位与术语

本文是该能力的唯一规范来源，定义数据模型、布局算法、数据绑定、分页、渲染、设计器交互与诊断口径。

本文不引用、也不修改仓库中既有的记录网格草案字段（`tableRecordGrid`）。两者若后续同时落地，需另行裁决；在此之前各自独立，互不作兼容承诺。

| 术语 | 含义 |
| --- | --- |
| 网格行 | `TableRow.type === 'grid'` 的表格行，承载固定行高 + 前缀区 + 循环区 |
| 前缀区 | 网格行行首 P 个固定列位，列索引 `[0, P)`，可做静态合并布局 |
| 循环区 | 网格行剩余列位，列索引 `[P, C)`，按 K 格一组从左向右重复填记录 |
| 组 | 一个记录在循环区占用的 K 个连续列位（K≥2）或 1 个可变跨列宽度的列位（K=1） |
| 列位 | 表格的一个物理列，宽度由 `tableColWidths` 决定，内容不改变列宽 |
| 跨列 | K=1 时单个单元格因内容超宽向右占用相邻列位，渲染为 `colspan` |
| R | 每页网格行数；固定模式取网格行数，动态模式取 `tableGridRowsPerPage` |

## 1. 目标与非目标

### 1.1 目标

1. 在现有表格组件内提供“固定列数 + 固定行高”的网格排版：每条记录占一组列位，组在行内从左到右重复，行满换行，页满换页。
2. 固定行数（WYSIWYG）与动态行数（按页展开）两种模式，同一份模板数据、同一套分页语义。
3. 单格内容超宽时可按用户配置向右跨列，最多占满循环区；未开启跨列时以省略号截断。
4. 浏览器预览、`render` 服务端、`client` 客户端共用同一套纯逻辑布局，保证三端同构。
5. 与现有表头/表脚的“每页重复”语义共存，不改变其他元素的分页行为。

### 1.2 非目标

- 不新增独立元素或插件元素；不改变 `table` 元素既有 `header` / `data` / `subtotal` / `footer` / `summary` 行语义。
- 不支持纵向跨行（`rowspan` 动态合并）、`mergeSameValue` 在网格行生效。
- 不支持内容驱动的列宽自适应、组内列数不一致、按列优先填充。
- 不支持网格行内页码类新变量；表达式可用变量沿用现有绑定阶段口径。
- 不支持一个表格出现多个网格行块，或网格行与 `data` / `subtotal` / `summary` 混排。
- 不实现 `tableRecordGrid` 草案字段，也不做两者之间的迁移。

## 2. 数据模型

### 2.1 行类型

```ts
export type TableRowType = 'header' | 'data' | 'subtotal' | 'footer' | 'summary' | 'grid'
```

- 网格行沿用 `TableRow`：`cells.length` 恒等于列数 C（现有不变量）。
- `TableRow.height` 对网格行为**精确高度**（mm），不是现有其他行的 min-height 语义。
- `TableRow.repeatOnPage` 对网格行无效，忽略并给诊断。

### 2.2 表级字段（`ElementOptions`）

| 字段 | 类型 | 缺省 | 说明 |
| --- | --- | --- | --- |
| `tableGridMode` | `'fixed' \| 'dynamic'` | `'fixed'` | 固定行数 / 动态行数 |
| `tableGridPrefixColumns` | `number`（整数 ≥0） | `0` | P，前缀列数 |
| `tableGridCellsPerRecord` | `number`（整数 ≥1） | `1` | K，每组格数 |
| `tableGridRowsPerPage` | `number`（整数 ≥1） | `1` | R，仅动态模式生效 |
| `tableGridAllowSpan` | `boolean` | `false` | 表级“允许内容跨列”开关 |

字段命名统一使用 `tableGrid*` 前缀，与现有 `tableRows` / `tableColWidths` / `tableDefault*` 并列。

### 2.3 格级字段（`TableCell`）

| 字段 | 类型 | 缺省 | 说明 |
| --- | --- | --- | --- |
| `gridMaxSpan` | `number`（整数 ≥1） | `C − P` | 单格最多占几个列位；仅 K=1 的循环格生效 |

`gridMaxSpan` 大于 `C − P` 时按 `C − P` 截断。K≥2、表级开关关闭、非文本格时该字段被忽略并给提示。

### 2.4 尺寸口径

- 列宽、行高、内边距、跨列可用宽：`mm`。
- 字号、边框宽度：`pt`。
- 文本宽度估算内部把 `pt` 折算为 `mm`（`pointsToMm`），模板与输出纸面不出现 `px`。
- 列宽只由 `tableColWidths` 决定；网格行高度只由 `TableRow.height` 决定，内容不撑高、不压窄列。

## 3. 布局模型

### 3.1 行结构

一个网格行由两段组成：

```text
列位:  0        P-1 | P                    C-1
      [ 前缀区 P 列 ][ 循环区 (C-P) 列，按 K 格一组重复 ]
```

- 每行可容纳的整组数（K≥2 且不跨列时）为 `G = floor((C − P) / K)`。
- `(C − P) % K ≠ 0` 时，行尾剩余列位留空：空内容、保留边框/背景，不消耗记录。
- 固定模式：模型中网格行数即 R，设计器全部显示，每页固定 R 行。
- 动态模式：模型只保留 1 个网格行模板，`tableGridRowsPerPage` 为每页行数上限，设计器只显示这一行，末页不补空行。

### 3.2 行同构

- 所有网格行的前缀区与组模板完全一致（结构、样式、行高）。
- 固定模式下编辑任一网格行，同步到全部网格行；数据绑定以**首个网格行**为模板，其余行只用于设计器显示与行数计数。
- 循环区中第 `s` 个列位（`s ≥ P`）的编辑映射到模板列位 `P + ((s − P) mod K)`；固定模式各行同构，映射结果一致。

### 3.3 跨列判定

仅同时满足以下条件时启用自动跨列：

1. `K === 1`；
2. `tableGridAllowSpan === true`；
3. 单元格 `cellType` 为 `text`（缺省即 text）；
4. `gridMaxSpan > 1`（缺省 `C − P`）。

宽度估算复用 `packages/core/src/render/flow-list.ts` 的字符宽度模型：`estimateTextWidthMm` 按字符类别累加 em（网格内宽字母 W、M 按 1 估算，汉字/全角 1、`0-9A-Z` 0.6、`a-z` 0.5、半角 0.4、空格 0.28、其余 0.75），字号取 `cell.fontSize ?? tableDefaultFontSize ?? 10`。

跨 `k` 列位的可用宽度按实际列宽数组逐列累加（适配不等宽列）：

```text
available(k, start) = Σ tableColWidths[start .. start+k-1]
                    − paddingLeft − paddingRight
                    − borderLeftMm − borderRightMm
```

其中 padding 取 `cell.padding ?? tableDefaultPadding ?? 1`，边框取该格左右边框宽度（`pt → mm`，线型 `none` 或缺省按 0）。

跨列数取满足 `estimateTextWidthMm(text) ≤ available(k, start)` 的最小 `k`，上限 `min(gridMaxSpan, C − P)`。

### 3.4 放置算法

记录按顺序铺入网格行，组不拆行；跨列只在单格组（K=1）内发生。

```text
rows = [], row = 空, used = 0, loopWidth = C - P

for record in records:
    text = 求值后的组文本（K=1 时）
    span = 1
    if 跨列启用(record):
        span = 最小满足宽度的 k，上限 min(gridMaxSpan, loopWidth)

    need = (K == 1 ? span : K)

    if used > 0 and used + need > loopWidth:
        rows.push(row); row = 空; used = 0
        if K == 1:
            span = 重新判定（从列位 P 起算，上限 loopWidth）
            need = span

    if need > loopWidth:
        need = loopWidth            // 单格独占仍放不下：占满循环区并截断

    放置组到 [P + used, P + used + need)
    used += need
    if used >= loopWidth:
        rows.push(row); row = 空; used = 0

if row 非空: rows.push(row)
```

要点：

- 行尾剩余列位不足 `need` 时，**整组**移到下一行循环区起始列，行尾留空，不拆组。
- 下一行重新判定跨列（列位更多，可能需要更少/更多列位），仍不超过循环区宽度。
- 单格组即使占满循环区仍放不下时，按 `C − P` 列渲染并以省略号截断。
- K≥2 的组内任何格都不跨列；组整体占 K 个列位。

### 3.5 渲染单元格

每个网格行最终展开为 C 个 `TableCell`：

- 前缀区：模板前缀格原样使用；仅允许在 `[0, P)` 内做 `colspan` 横向合并，禁止 `rowspan`（网格行固定行高、逐行重复，纵向合并会破坏行同构）。
- 循环区：每个组按记录求值；K=1 跨列格写入 `colspan = span`，被跨过的列位写 `merged: true` 占位（复用现有跳过逻辑）。
- 行尾空列位：空内容格，样式与边框沿用该列模板格，`merged: false`。
- 空行（固定模式末页补齐）：整行空内容，样式与边框沿用模板行。

## 4. 数据绑定

- 列表源解析沿用现有优先级：显式 `dataSource` → `fields[0].dataSource` → 顶层第一个数组（`resolveListSource`）。
- 前缀格用全局数据上下文求值一次，所有页、所有行相同。
- 组格按记录上下文求值，表达式与格式化规则与现有 `data` 行一致。
- 记录按第 3 节算法铺入网格行；输出为标准 `_renderRows`（每行 C 个 `TableCell`，带 `colspan` / `merged`），渲染端不需要新协议。
- 网格行只可与 `header` / `footer` 行共存：
  - 表头行按现有 `repeatOnPage` 每页重复；
  - 表脚行按现有整块原子 / 重复语义处理；
  - 与 `data` / `subtotal` / `summary` 混排为非法模板。
- 空数据集：固定模式仍输出 R 行空行；动态模式不输出网格行。

## 5. 分页

- 网格行固定高度、组不跨行，分页只在行边界切片。
- 每页行数上限：

```text
R_page = fixed   ? count(grid rows)
       : tableGridRowsPerPage

实际每页行数 = min(R_page, 页面剩余高度可容纳的网格行数)
```

- 至少放置 1 行；剩余高度连 1 行都放不下时，整块网格移到下一页。
- 固定模式：每页补空行到 `实际每页行数`（末页同样补齐），空行有边框、不占记录；动态模式不补。
- 表头/表脚：按现有 `repeatOnPage` 语义每页重复，表头在前、表脚在每页末尾。
- `tablePagination.enabled` 对网格块不生效（网格始终按本规范分页）；其他元素的分页与“是否每页重复”设置不受影响。
- 网格分页产生的页数计入总页数；其他页面元素按各自设置参与分页。
- 页面容量不足 R 行时给 warning，运行期按容量降级，不溢出页面。

## 6. 渲染契约

- 网格行是普通 `<tr>`，行高按 `TableRow.height` 精确渲染；内容不改变行高。
- 文本格强制单行：`white-space: nowrap`、`overflow: hidden`、`text-overflow: ellipsis`；网格行忽略 `wordWrap` 与 `textFit`（含 `shrink`）。
- 垂直对齐沿用 `valign`；水平对齐沿用 `align`。
- 跨列格输出 `colspan`；被覆盖列位不输出 `<td>`（现有 `renderMatrixRows` 已跳过 `merged` 占位）。
- 空列位与空行照常输出 `<td>`，保留边框/背景，用于固定模式的空行网格。
- 非文本格（`barcode` / `qrcode` / `image`）不参与自动跨列，固定占 1 个列位；尺寸适配沿用各自既有规则。
- 不改变表格现有布局模式与边框绘制规则；网格只约束内容溢出与行高。

## 7. 设计器交互

- 行类型菜单与行徽标新增“网格”（`packages/canvas/src/shell/table.ts` 的 `ROW_TYPES`），文案走 `core/i18n` 新增 key。
- 表级属性组新增：
  - 行数模式：固定行数 / 动态行数；
  - 前缀列数 P；
  - 每组格数 K；
  - 每页行数 R（仅动态模式可见）；
  - 允许内容跨列开关。
- 单元格属性新增“最大跨列数”，仅在 K=1、跨列开关开启、且选中循环区格时可见。
- 固定模式显示模型中的全部网格行；动态模式只显示首个网格行模板。模式切换：
  - 固定 → 动态：保留首个网格行，其余行删除前需确认；
  - 动态 → 固定：保留当前模板行，用户用现有行操作增减行数。
- 编辑任一网格行同步全部网格行（含行高）；同步由 core 的统一归一化函数完成，首个网格行为真源。
- 循环区禁止合并/拆分，操作被拒绝并提示；前缀区仅允许 `colspan` 横向合并，禁止 `rowspan`，合并区域不得越过列位 P。
- 列结构操作（插入/删除列）若导致 `P + K > C`，操作被拒绝并提示先调整 P/K；其余列操作正常。
- 设计器画布用现有演示数据走同一 core 布局函数预览，固定模式所见即打印，动态模式显示单行模板。
- 列宽沿用现有逐列宽度编辑；网格不提供内容自适应列宽。

## 8. 校验与诊断

| 代码 | 级别 | 条件 |
| --- | --- | --- |
| `grid.columns-invalid` | error | `C < 1`、`P < 0`、`K < 1` 或 `P + K > C` |
| `grid.tail-slots` | warning | `(C − P) % K ≠ 0`，行尾会留空列位 |
| `grid.row-mixed` | error | 网格行不连续，或与 `data` / `subtotal` / `summary` 同时出现 |
| `grid.template-count` | error | 动态模式网格行数 > 1；或不存在网格行 |
| `grid.row-heterogeneous` | error | 固定模式网格行结构/样式/行高不一致 |
| `grid.merge-invalid` | error | 循环区出现 `colspan > 1` 或 `merged`；或网格行任意位置出现 `rowspan > 1` |
| `grid.prefix-merge-overflow` | error | 前缀区 `colspan` 合并越过列位 P |
| `grid.span-ignored` | info | K≥2、跨列开关关闭或非文本格设置了 `gridMaxSpan` |
| `grid.repeat-ignored` | info | 网格行设置了 `repeatOnPage` |
| `grid.page-capacity` | warning | `R × 行高 + 每页重复表头/表脚 > 可打印高度` |

诊断只在模板校验与设计器属性面板呈现，不阻断渲染；非法模板按现有契约校验口径拒绝（error 级）。

## 9. 单位、同构与性能

- 布局算法放在 `packages/core/src/render` 的纯逻辑模块（建议 `grid-layout.ts`），不依赖 DOM、Vue/React/Lit。
- 浏览器预览、`render` 服务端与 `client` 客户端共用同一函数；跨列判定不做 DOM 实测，保证结果确定。
- 时间复杂度 `O(records × maxSpan)`，`maxSpan ≤ C`；空间为输出行数。
- 所有几何单位 `mm`、字号/边框 `pt`，遵守 `packages/core/src/unit-system.ts` 与 px 守卫测试。

## 10. 测试与验收

### 10.1 core 单测

- 跨列判定：等宽列、不等宽列、padding/边框扣减、`gridMaxSpan` 上限、非文本格不跨列。
- 放置：K=1 单格跨列、K=1 关闭跨列直接截断、K≥2 整组换行、行尾留空、单格占满循环区截断。
- 分页：固定模式每页 R 行与末页补空行、动态模式末页不补、页面容量降级、至少 1 行。
- 绑定：前缀全局求值、组格按记录求值、空数据集、`dataSource` 优先级。
- 校验：第 8 节全部 error / warning 分支。

### 10.2 渲染快照

- `colspan` 与 `merged` 占位输出。
- 网格行 `nowrap` / `ellipsis` / 固定行高。
- 固定模式空行与行尾空列位的边框。

### 10.3 canvas 测试

- 行类型菜单出现“网格”并可切换。
- 表级属性（模式、P、K、R、跨列开关）读写与联动可见性。
- 固定模式多行同步编辑；动态模式只显示模板行。
- 循环区合并被拒绝；前缀区合并可用；列结构操作触发 `P + K > C` 拒绝。

### 10.4 必跑回归

```bash
npm test -w @worm-print-platform/core
npm run test:pagination
```

涉及 canvas 时补跑对应 workspace 测试；提交前按 `worm-print-acceptance` 技能执行验收矩阵。

### 10.5 同构验收

同一模板与同一份数据分别在浏览器预览、`render` 服务端、`client` 客户端输出，逐页比对网格行数、跨列分布、空行与分页边界。

## 11. 兼容与迁移

- 不含 `grid` 行的模板行为完全不变；现有行类型、分页与渲染路径不受影响。
- 新字段均为可选，缺省值使旧模板保持原语义。
- 不实现 `tableRecordGrid` 草案字段，不做字段映射；两者若同时推进，另行立项裁决。
- 网格行模板可由用户新加行后切换行类型得到；切换时按当前 P/K 保留前 `P + K` 个格作为前缀与组模板，其余格作克隆位同步，循环区已有合并不合法时阻止转换，提示用户先拆分。
