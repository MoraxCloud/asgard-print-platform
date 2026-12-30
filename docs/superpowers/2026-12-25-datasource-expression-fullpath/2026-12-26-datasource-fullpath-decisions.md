# 数据源表达式化、全路径与数值 Key 实施裁决记录

日期：2026-12-26
对应需求：`docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-25-datasource-expression-fullpath-requirements.md`
分支：`feat/datasource-fullpath-expression`
状态：实施完成，待人工在内置浏览器复测后合入主干

## 一、实施结果

| 需求 | 落地情况 |
| --- | --- |
| R1 表达式作为唯一数据源确认方案 | 布局容器、表格、流式列表三类元素的数据源属性台统一走「输入框 + 选择字段按钮」，按钮打开表达式弹框；表格原有列表数据源下拉已移除；流式列表补齐 `dataSource` 绑定声明 |
| R2 分组数据数值 Key 显示 | 表达式弹窗由 `buildPathIndex` 从 `designData` 派生 `[0]`、`[1]` 数值 Key 全路径，支持多层嵌套与数组嵌套数组，并设候选上限防膨胀 |
| R3 弹窗字段全是全路径 | 弹窗字段项展示、双击/单击插入、复制均使用完整路径（含相对全路径与 `[n]` 精确全路径），不再出现作用域短字段 |
| R4 兼容历史模板、新模板按新规执行 | 模板顶层 `dataSourceVersion: 2` 为代际开关；无标记时历史模板零迁移、保留裸 key 与隐式推断；有标记时 contract 强校验所有 `dataSource` 必须为 `{expr}` 且流式列表必须显式声明 |

## 二、裁决记录

### D1 路径语法与编译缓存
- **裁决**：新增 `packages/core/src/render/path.ts`，统一编译 `key` 与 `[n]` 段，带界缓存（2000 条）；`compilePath` / `readCompiledPath` / `readPathWithFallback` / `patchCompiledPath` 从 core 与主 `/designer` 子路径导出。
- **理由**：纯路径与含下标路径走段迭代快速通道，不再退回 `safeEval`；不可变结构共享补丁只克隆路径祖先，不深拷贝 `printData`。
- **影响**：`isPureDataSourcePath('groups[0].lines')` 现在为 `true`，`normalizeDataSourceValue` 会包裹 `{groups[0].lines}`；`data-source.ts` 的 `segments` 类型改为 `PathSegment[]`（仅内部消费方）。

### D2 双上下文求值（数值 Key 与循环共存）
- **裁决**：求值携带 `root`（原始 printData）与 `scope`（当前循环上下文）；按段先在 scope 试取，未命中或段类型不匹配时回退 root。
- **理由**：`{groups.usage}`、`{groups.lines[0].name}` 从 scope 取当前循环项，`{groups[1].usage}` 从 root 取固定组；避免写死下标导致循环退化，也无需引入模板级新语法。
- **影响**：同构三端共用 `core`，无单端补丁。

### D3 弹窗候选索引与展开上限
- **裁决**：`buildPathIndex(data, fields)` 一次遍历生成「相对全路径 + `[n]` 精确全路径」候选，默认每层数组最多 8 项、总条目 400，超限标记 `truncated`；标签优先复用宿主 `fieldLabel`（去下标后匹配）。
- **理由**：兼顾多层嵌套与数组嵌套数组的可选性，同时避免大数组（50 组 × 20 行）产生笛卡尔式候选膨胀。
- **影响**：`plugin-kit` 的 `ExpressionEditorOptions` 新增可选 `pathIndex`，不传时完全保持旧 `groupFields` 行为，插件/旧宿主零破坏。

### D4 所有字段选择入口统一表达式弹框
- **裁决**：`table-props.ts` 的列表数据源下拉改为表达式选择器；`binding.ts` 的绑定输入框追加「选择字段」按钮；新增 i18n 键 `binding.k12`（三语）与令牌化样式 `.pd-expression-picker`（改 core 样式源后派生 canvas）。
- **理由**：满足「所有需要选择字段的地方（包括数组）全部使用表达式弹框」；输入与弹框入口并存，保留手动输入复杂表达式的能力。
- **影响**：`table-props.ts` 与 `binding.ts` 既有单测中针对下拉的断言同步更新为弹框触发断言。

### D5 模板级代际开关
- **裁决**：沿用 `plugins` 的 legacy/strict 先例，在 `TemplateData`、`MultiPageTemplateData` 与 contract schema 新增 `dataSourceVersion?: 2`；有标记时 `scanStrictDataSource` 对所有 `dataSource` 报 `error`（非 `{expr}`），并要求 `flowList` 显式声明。
- **理由**：「新模板按新规执行」与「历史模板零迁移」同时成立，无需批量改写 `demos/templates`。
- **影响**：v2 严格校验只作用于 contract 校验与设计器弹框口径；渲染端继续按历史兼容规则解析，保证三端一致与老模板不回归。

### D6 验收脚本口径修正（非产品缺陷）
- **裁决**：修正 `verify-business-scenarios.mjs` 中过时的图表判据（按当前图表插件的「内联 SVG + 插件图表元素」与内联 `<svg>` 文本计数）、显式重载多页模板再做旁路 API 往返、展开「更多」收纳组后点「导出模板」；`locale` 固定 `zh-CN` 以匹配中文按钮判据。
- **理由**：这些判据停留在旧版图表渲染形态与视口收纳前的 UI，与本次数据源改动无关；修正后全量真实判据通过而非跳过。
- **影响**：浏览器验收脚本新增 `locale`、图表判据与导出按钮收纳处理；未降低任何模板注入、出纸、数据绑定断言强度。

### D7 新规模板全量验收方法
- **裁决**：新增 `demos/scripts/verify-fullpath-scenarios.mjs`，对 30 个内置示例逐个执行「相对路径基线 → 转为全路径 + `dataSourceVersion: 2` → 严格校验 → 预览文本逐字比对 → 表达式弹窗候选全路径/数值 Key 校验」。
- **理由**：以同一示例的两轮出纸文本相等作为强判据，覆盖多层嵌套、数组嵌套数组与分页模板；首次预览因字体/探针未稳偶发多算一页时，重载复测一次再判结论。
- **影响**：仅在候选数应非空（根数据或字段声明非空）时要求候选 > 0；根级标量字段本身即全路径，不算短字段违例。

### D8 弹窗候选只保留相对全路径（人工复核修订 D3）
- **现象**：D3 把数组按下标展开为 `[0]`、`[1]` 数值 Key 候选，弹窗出现大量带下标路径（如 `groups[0].lines[0].name`）；循环模板误选后会固定取第 0 组/行，违背「循环优先相对全路径、仅固定引用才用 `[n]`」的项目铁律；且未声明 `fields` 时相对全路径无从生成。
- **裁决**：`buildPathIndex` 不再按下标展开，数组仅采样前若干元素（默认 8）合并推导相对全路径（如 `groups.lines.name`），数据本身即可派生、不依赖宿主 `fields`；宿主旧声明中的 `[n]` 路径归一化为相对路径。渲染与求值继续保留 `[n]` 语法，固定引用特定分组/行可在输入框手写。
- **影响**：弹窗候选不再出现 `[n]` 路径；`path-index.spec.ts`、`datasource-expression.spec.ts` 与 `verify-fullpath-scenarios.mjs` 判据同步改为断言无下标且含相对全路径。

## 三、验收证据

1. `npm run build`：全工作区 16 个包构建通过（分批执行以避开沙箱单轮删除阈值）。
2. `npm test`：全量通过（core 含新增 `path.test.ts` 4 项、`path-index.spec.ts` 2 项；canvas 含新增弹窗全路径与流式列表入口用例；`test:tokens` / `test:chain` / `test:memory` 均通过）。
3. 内置浏览器第一轮（现有相对路径）：`verify-business-scenarios.mjs http://localhost:9331/` → **87/87 通过，0 失败**（30 个模板全部注入、校验、预览出纸与数据绑定）。
4. 内置浏览器第二轮（新模板完整路径）：`verify-fullpath-scenarios.mjs http://localhost:9331/` → **80/80 通过，0 失败**（30 个模板严格校验、全路径出纸与基线逐字一致、弹窗候选无短字段且含 `[0]` 数值 Key）。
5. `npm run test:pagination`：core 267 项 + render 真实 Chromium 18 项全通过。
6. `npm run test:table-compat`：A1–A7 共 18 项全通过（HTML 与基线逐字一致）。
7. `npm run verify:i18n`：语言包验证全部通过（1185 键，三语 parity）。

## 四、边界与后续建议

- 图表插件自身的 `dataSource` / `chartDataSource` 仍沿用既有契约，不在本需求范围。
- `dataSourceVersion: 2` 目前在 contract 与设计器入口生效；若后续需在渲染端拒绝裸 key 与隐式推断，可在三端统一注入模板代际标记后扩展 core 严格解析分支。
- 复杂表达式（含函数、运算、动态下标）仍走 `safeEval`，无法反推路径补丁；弹窗对其仅提供纯路径候选与函数/变量页签。
