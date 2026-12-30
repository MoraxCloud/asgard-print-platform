## 结论

- 不建议直接将 flowList 放进单元格，或将 table 放进流式项：两种结构均缺少嵌套布局和递归分页支持。若只要 tcm 药材横纵排布，现有 flowList 文本模式是更简单的方案；如需每项多元素，则采用设计中的 flowList 复合项，而不是“表格+列表”任意互嵌。[verified]/[preference]
- “多格整体循环”需先区分：同一数组记录映射到一条表格行已有支持；多个记录组成横向流动项组则没有现成模型。[verified]

## 证据

- 动态表格逐数组项生成 data 行，当前 data 行会重置 rowspan；分页成组依据是 rowspan，因此不能直接把多个记录打包成同一物理行。[verified] `packages/core/src/render/data-binder.ts:302-313,358-370`、`packages/core/src/render/pagination-engine.ts:1553-1568`
- 流式列表以排布行分页，表格以数据行/rowspan 组分页；两者是不同分页原子。[verified] `packages/core/src/render/pagination-engine.ts:1241-1347,1411-1519,1553-1568`
- tcm 样例本身使用四列 flowList 与最多跨两列的文本项：`demos/apps/vue3/src/templates.js:4469-4487`。[verified]
- 单元格 children 及 flowItemTemplate 两份设计均排除 table/flowList 嵌套：`docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md:33,181-189`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:28-34,53-60`。[verified]

## 风险

- 以固定每行 N 项模拟流式，长项宽度与页尾余量变化时无法回填空位，可能造成空白、整行移页或列错位。[inferred] `packages/core/src/render/flow-list.ts:198-211`、`packages/core/src/render/pagination-engine.ts:1553-1568`
- 流式项固定高度、整行分页；若子元素需要动态高度、跨页续接、表格重复表头/表脚或合并单元格，不能把它当真实表格。[verified] `docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:53-60,132`、`packages/core/src/render/pagination-engine.ts:1411-1519`
- 设计提案当前按行优先流动；若“横纵排列”实际要求先向下填满一列再换列，应在设计前明确定义顺序，不能假设与当前 tcm 行优先相同。[inferred] `demos/apps/vue3/src/templates.js:4469-4487`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:43-45`

## 未决

- 需要后续确认“多个单元格整体循环”指一个数组项对应多个固定表格列，还是多个数组项横向流动并组合成项；两者现状与方案不同。[assumption]

```text
seat: adversarial
role: red-team
agent: cli:qoder/Qwen3.8-Flash
dispatch_id: cli
phase: P2
time: 2026-12-10 21:23
skills_loaded: none
```
