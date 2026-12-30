# 数据源表达式化、全路径与数值 Key 显示需求（原型记录）

日期：2026-12-25
状态：需求已确认，待方案设计与实施（本文只记录需求与交互原型，不限定技术方案）
范围：设计器数据源确认方式、表达式弹窗字段展示/选择、core 同构解析与兼容策略。

## 1. 背景与现状

以 `demos/templates/template-prescription-groups.json` 与 `docs/print-template-requirements/处方/sample-data.json` 为代表：一份处方数据含 `groups` 数组，每个组又含 `lines` 数组（数组嵌套数组），组级字段 `usage` / `frequency` / `courseDays` 与行级字段 `name` / `spec` / `dispenseQty` 并存。

当前实现现状（仅作事实陈述，供方案 Agent 定位）：

- `packages/core/src/render/data-source.ts` 已提供 `parseDataSource` / `resolveDataSource` / `buildLoopItemContext` / `resolveTableRowDataRoot`，`dataSource` 支持 `{path}` 与裸 key，循环上下文同时暴露全路径与短字段。
- `packages/core/src/render/data-binder.ts` 的 `resolveListSource` 仍支持 `fields[0].dataSource/field`、顶层第一个数组兜底；流式列表还支持从 `formatter` 检出数组字段。
- 布局容器 `div` 的属性台绑定项带 `dataSourcePath: true`，展示与写回 `{path}`；表格 `table` 的属性台数据源是 `fields` 中 `fieldType: 'list'` 的下拉，写 `{fieldKey}`；流式列表 `flowList` 的能力表里没有 `dataSource` 绑定项。
- 处方模板中 `rx-groups` 的 `dataSource` 仍是裸值 `"groups"`，嵌套表格是 `"{groups.lines}"`，单元格表达式混用 `{groups.lines.name}` 与 `{dispenseQty}`、`{courseDays}`、`{usage}`。
- 表达式弹窗 `packages/plugin-kit/src/expression-editor.ts` 基于 `groupFields` 展示 `fields[].fieldKey`，按点分路径分组，不读取 `designData` 的真实数组下标；双击/单击插入 `field.fieldKey` 原文。

2026-12-20 的 `docs/superpowers/history/2026-12-20-datasource-expression-nesting/2026-12-20-datasource-expression-nesting-design.md` 已完成「新写入 `{expr}`、运行时兼容裸 key、嵌套全路径与短字段并存」，本需求是在其之上的进一步收口。

## 2. 需求目标

1. **R1 表达式作为唯一数据源确认方案**：布局容器、表格、流式列表三类元素的数据源取值统一通过表达式确认，新模板的 `dataSource` 一律写为 `{...}` 表达式；不再依赖隐式推断或其他数据源确认入口。
2. **R2 分组数据增加数值 Key 显示**：对数组型分组数据（含多层嵌套、数组嵌套数组），表达式弹窗中显示数组元素的数值 Key，使设计者能识别并引用具体分组/行。
3. **R3 表达式弹窗选择的字段都是全路径**：弹窗「字段」页签中展示、双击/单击插入、复制的字段 key 一律为完整路径，不出现当前作用域的裸短字段（如 `{usage}`、`{name}`）。左侧字段树与存量模板中已写好的短字段表达式不强制改写。
4. **R4 兼容历史模板，新模板按新规执行**：历史模板不批量迁移，保持原有解析与兜底口径继续可用；后续新建/升级的模板按上述新规执行。

## 3. 交互原型（表达式弹窗「字段」页签）

以处方示例数据为例，`groups` 有 3 组，第 0 组有 3 行 `lines`：

```json
{
  "prescNo": "示例处方号-0000",
  "groups": [
    { "usage": "示例用法一", "courseDays": 0,
      "lines": [
        { "name": "×××示例药①", "spec": "示例规格", "dispenseQty": 0 },
        { "name": "×××示例药②", "spec": "示例规格", "dispenseQty": 0 }
      ] },
    { "usage": "示例用法二", "courseDays": 0,
      "lines": [{ "name": "×××示例药③", "spec": "示例规格", "dispenseQty": 0 }] }
  ]
}
```

期望弹窗字段列表（示意，具体分组层级与折叠形态由方案 Agent 设计）：

| 分组标题 | 字段项（显示与插入均为全路径） |
| --- | --- |
| 顶层 | `prescNo` |
| 药品组 `groups` | `groups.usage`、`groups.courseDays`、`groups.lines.name`、`groups.lines.spec`、`groups.lines.dispenseQty` |
| 药品组 `groups[0]` | `groups[0].usage`、`groups[0].courseDays`、`groups[0].lines[0].name`、`groups[0].lines[0].spec`、`groups[0].lines[1].name` … |
| 药品组 `groups[1]` | `groups[1].usage`、`groups[1].lines[0].name` … |

- 数值 Key 以 `[0]`、`[1]` 形式体现在全路径中（如 `groups[0].lines[1].name`）。
- 兼容循环模板需要的相对全路径同时可见（如 `groups.usage`、`groups.lines.name`），不带具体下标；具体某个循环槽位该插入哪种形式，由方案 Agent 给出规则。
- 字段中文标签优先取 `fields` 中对应路径的 `fieldLabel`，无记录时回退完整路径 key。

## 4. 约束与边界

- **同构一致**：解析、循环上下文构造与求值规则必须在 `core` 同构维护，浏览器预览、`services/render` 服务端与 `clients/client` 三端产出一致，禁止单端私有补丁。
- **分层与单一真源**：遵循 `core → plugin-kit → canvas` 单向依赖；界面文案走 `core/i18n`，样式/图标改 `packages/core/src/styles/*` 后跑派生脚本，禁手改派生产物。
- **性能与规模**：支持多层嵌套与数组嵌套数组，数据规模增大时弹窗候选生成与求值不得出现卡顿、笛卡尔式条目膨胀或 O(N²) 扫描。
- **兼容**：存量模板零迁移；不得破坏 `demos/templates` 全量模板、`test:table-compat` A1–A7 与分页回归。
- **非目标**：图表插件自身的 `dataSource` / `chartDataSource` 不改；不提供数据编辑；不改左侧字段树的折叠交互与字段显示模式契约。

## 5. 验收标准（用户视角）

1. 新模板中布局容器、表格、流式列表的数据源均通过 `{...}` 表达式确认；未声明表达式时不隐式推断数据源。
2. 表达式弹窗中字段项显示、插入、复制的 key 全部为全路径，不出现裸短字段。
3. 对 `groups` → `lines` 这类数组嵌套数组，弹窗能看到数值 Key（如 `groups[0]`、`groups[0].lines[1].name`），多层嵌套可逐层访问。
4. 处方模板按新规配置后，3 组药品及组内多条药品仍逐组、逐行正确循环渲染，不因数值 Key 而全部固定取第 0 组。
5. 历史模板保持原样仍可正确预览与出纸，无需批量改写。
6. 画布预览、render 服务端、client 客户端对同一模板与数据产出一致；`core` / `canvas` 全量单测、`test:pagination`、`test:table-compat` 回归通过。

## 6. 留给方案 Agent 决策的开放问题

1. 以何种模板级标识区分「历史模板」与「新规模板」，以及在 store 序列化、contract 校验、三端渲染中如何透传。
2. 数值 Key 全路径与循环所需相对全路径如何共存；弹窗在不同上下文下分别插入哪一种。
3. 多层嵌套与数组嵌套数组的路径解析、循环上下文构造及弹窗候选展开的具体算法与性能边界。
4. 与现有 `groupFields` / `filterGroups` / `fieldDisplay` 契约如何衔接，是否需要新增导出或子路径。

## 7. 参考位置

- 需求样例：`demos/templates/template-prescription-groups.json`、`docs/print-template-requirements/处方/sample-data.json`
- 前序设计：`docs/superpowers/history/2026-12-20-datasource-expression-nesting/2026-12-20-datasource-expression-nesting-design.md`
- 核心实现：`packages/core/src/render/data-source.ts`、`packages/core/src/render/data-binder.ts`、`packages/core/src/designer/utils/field-groups.ts`
- 设计器入口：`packages/plugin-kit/src/expression-editor.ts`、`packages/canvas/src/shell/table-props.ts`、`packages/canvas/src/shell/flow-list.ts`、`packages/canvas/src/shell/binding.ts`、`packages/canvas/src/print-designer.ts`
- 模板契约与模型：`packages/core/src/designer/types.ts`、`packages/contract/src/schema/template.ts`
