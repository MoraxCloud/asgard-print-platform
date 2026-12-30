# 嵌套表格循环预览明细样例绑定修复设计

## 背景与目标

`tasks.md` 唯一未关闭遗留项：画布设计态循环预览中，布局容器内嵌套表格的第二层明细数组行仍显示表达式占位符（绑定、导出与出纸链路已完成数据插值）；需补齐设计态嵌套表格明细行的样例数据绑定。

根因：画布循环预览（`packages/canvas/src/shell/elements.ts` 的 `previewLoopChildren`）通过 `bindPreviewSubtree` 克隆并浅绑定子树，但 `walk` 闭包固定使用外层容器作用域 `data`，对嵌套表格所有 `tableRows` 的单元格统一用外层作用域求值 `formatter`/`src`。因此明细行 `{name}`、`{qty}` 等字段在拿不到值时保留原表达式占位符，或在外层存在同名字段时错绑为外层值。现有测试使用外层字段 `{title}`、`{code}` 断言，掩盖了该问题。

目标：与出纸链路 `bindTableData`（`packages/core/src/render/data-binder.ts`）的上下文口径对齐，使循环预览中嵌套表格明细行展示明细列表首条样例数据，且不破坏画布模板行结构与嵌套交互。

## 目标 / 非目标 / 反目标

- 目标：循环预览（多实例活动项、多实例非活动项、单实例预览分支）中，嵌套表格 `data` 行按明细首条样例上下文绑定；小计/汇总行拿到 `rows` 聚合上下文；单元格内嵌子元素（`cell.children`）使用同一明细行上下文。
- 非目标：不在画布上把单行 `data` 模板展开为多行 `<tr>`；不改变非循环静态容器里表格的既有画布行为；不改出纸/导出/分页逻辑；不新增界面文案（无需改 i18n）。
- 反目标：克隆预览不得写回 store 模板；不得让展开后的显示行号污染 `tableSelection` / `cellPathOf` / 属性台读写；不得错绑外层同名字段。

## 约束

- 分层单向依赖：跨包引用仅走 `@worm-print-platform/core/designer` 子路径导出，不相对路径穿透 `core/src`。
- 最小实现与外科手术式修改；strict 类型安全，不新增 `any`（沿用周边结构类型风格）；测试先行（RED → GREEN）。

## Approaches（候选方案与取舍）

1. **保持单行模板结构，绑定明细首条样例上下文（已选定）**：只改 `bindPreviewSubtree` 的作用域下传逻辑，不展开行、不改 `row.type`。取舍：画布预览只展示首条明细样例值，但选区/编辑/行高完全不受影响，与出纸上下文构造规则一致。
2. 循环预览时按明细数组展开多行并做显示行→模板行映射：最接近出纸铺开效果，但需改造 `table.ts` 选区、拖拽、右键菜单、属性台行号映射，改动面与回归风险大，超出本条缺陷修复范围。
3. 仅用现有 `resolveTableRowDataRoot` 做首项上下文：代码更少，但不含 `tableMode` 判断、`resolveListSource` 兜底优先级与 `summaryRows` 聚合上下文，口径与出纸不完全一致，未选。

## 具体设计

1. `packages/core/src/designer/index.ts`：在既有 `export { previewGridRows } from '../render/data-binder.js'` 同行补充导出 `resolveListSource`，并导出类型 `ListSourceResult`（纯重导出，无运行时行为变化）。`buildLoopItemContext` 已从该子路径导出，直接复用。

2. `packages/canvas/src/shell/elements.ts` 的 `bindPreviewSubtree`：
   - 将内部 `walk` 改为显式接收上下文参数 `walk(node: RuntimeElement, scopeData: Record<string, unknown>)`，替代固定闭包 `data`；普通子节点 `options.children` 传 `scopeData` 递归。
   - 遍历节点 `options.tableRows` 前，先按 `bindTableData` 口径计算表格列表源与行上下文：
     - `mode`：存在 `type === 'grid'` 行时为 `'dynamic'`，否则 `opts.tableMode ?? 'dynamic'`。
     - `source = resolveListSource(opts, scopeData)`；`ctxSource = source.rawSource ?? source.key`。
     - `summaryRows = ctxSource ? source.list.map(item => buildLoopItemContext({}, ctxSource, item)) : source.list`。
     - 每行 `rowScope`：
       - `mode === 'dynamic' && row.type === 'data'` 且 `source.list.length > 0`：`{ ...buildLoopItemContext(scopeData, ctxSource, source.list[0]), $rowIndex: 0, $rowCount: source.list.length, $isFirst: true, $isLast: source.list.length === 1 }`。
       - `mode === 'dynamic' && row.type === 'data'` 且列表为空：若表格显式声明了非空 `options.dataSource`，跳过该行 `formatter`/`src` 求值以保留模板占位原文（避免被外层同名字段污染）；若表格未声明 `dataSource`，仍退回 `scopeData` 求值（兼容未配明细源、直接展示外层字段的表格）。
       - `mode === 'dynamic'` 且 `row.type === 'subtotal' | 'summary'`：`{ ...scopeData, rows: summaryRows }`。
       - 其他行：`scopeData`。
     - 每个 cell 的 `formatter`/`src`（字符串且含 `{` 时）用 `rowScope` 调 `evaluateTemplate` 写回克隆 cell；`cell.children` 以 `walk(child, rowScope)` 递归。
   - 不改克隆行的 `type`、不新增行、不改单元格 `rowspan`/`colspan`，不写回 store。

## 测试与验收口径

测试位置：`packages/canvas/src/shell/__tests__/container-preview.spec.ts`（happy-dom，直接调 `renderDesignElement`）。

- 明细行绑定首条样例：外层 `{groups}` 多组，内层表格 `dataSource: '{lines}'`，`data` 行 `{name}`/`{qty}` 分别显示各实例明细首条的值（如 `苹果`/`橙子`），不含 `{name}`/`{qty}`；`<tr>` 数量保持模板行数（不展开）。
- 防错绑外层同名字段：外层组含 `name`/`qty`、明细 `lines[0]` 含不同 `name`/`qty`，断言显示明细值而非外层值。
- 路径别名与单元格子元素：`{lines.name}` 与 `cell.children` 内文本 `{qty}` 均取明细行上下文；非活动实例无 `data-element-path-key` 等隔离规则不回归。
- 边界回退：明细数组为空时不抛错且保留原占位表达式；模板预览模式（`CONTAINER_PREVIEW_TEMPLATE`）仍返回原模板。
- 验证命令：`packages/canvas` 相关单测与全量测试、`typecheck`、`npm run test:table-compat`。
