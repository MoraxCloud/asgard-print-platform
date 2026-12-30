## 结论

- 推荐让 `flowList` 承载“每个数组项由多个子元素组成”的流式项；不把 `table` 和 `flowList` 直接互嵌，也不新增统一容器。此模型符合中药项横向排布；但 `flowItemTemplate` 目前仍是设计提案，尚未实现。[preference]
- 表格按数据行逐条绑定与分页；适合需要表头、小计、合并单元格等表格语义的布局。若需求是多个数组项在一行中动态流动，则表格级循环单元组需要新模型，改动及分页成本最高。[verified]/[inferred]

## 证据

- 设计稿明确排除单元格 children 中的 `table`/`flowList`，循环项模板也排除容器嵌套：`docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md:33,66-70,181-189`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:28-34,53-60`。[verified]
- 当前 tcm 示例由动态 `flowList` 排 4 列，允许药材文本最多跨 2 列：`demos/apps/vue3/src/templates.js:4469-4487`；若仅需文本，已存在的 formatter 模式即可满足。[verified]
- 循环项模板设计允许一个项包含多个子元素，但使用全局 `flowItemWidth` 决定跨列，不能按每项文本自动计算宽度：`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:28-37,152-182`。[verified]
- 表格数据绑定按数组项建立 data 行；分页分别由表格行切片与 flowList 行切片承接：`packages/core/src/render/data-binder.ts:288-350`、`packages/core/src/render/pagination-engine.ts:1133-1347,1411-1519`。[verified]
- FlowList 布局是 core 纯逻辑、无 DOM 依赖，可由浏览器、render、client 共用；复合项如在 core 管线实现，可维持单向依赖与同构。[verified] `packages/core/src/render/flow-list.ts:1-7`、`packages/core/src/index.ts:54`、`services/render/src/pdf-render.ts:1`、`clients/client/src/main/template-renderer.ts:10`

## 风险

- 长药名可能需要每项不同的跨列宽度；现设计全局 `flowItemWidth` 会造成长项裁切或所有项都变宽。`demos/apps/vue3/src/templates.js:4300`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:32`。[verified]（差距）/[inferred]（后果）
- FlowList 不替代表格的重复表头、小计、表脚、rowspan/colspan；含这些需求时应保留 table 语义，而非视觉上仿表格。[verified] `packages/core/src/designer/types.ts:192`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:55`
- 多个项横向组合成表格物理行会改变“一条数据记录对应一行”的上下文和分页口径，现有 data 行分组无法直接承接。[inferred] `packages/core/src/render/data-binder.ts:302-350`、`packages/core/src/render/pagination-engine.ts:1553-1568`

## 未决

- 是否必须支持每个复合项根据内容动态跨列？若是，当前全局宽度提案不足，需先补足该需求再设计；否则可沿用固定项宽度。[preference]

```text
seat: architecture
role: monorepo-architect
agent: cli:codex/config (实际运行模型：deepseek-v4-flash)
dispatch_id: cli
phase: P2
time: 2026-12-10 21:23
skills_loaded: worm-print-platform-integration, worm-print, worm-print-architecture-standards
```
