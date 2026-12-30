## 结论

- 记录网格配置应放在 `element.options.tableRecordGrid`；`rowsPerPage` 放入 `tablePagination`。`recordsPerRow` 可由 data 行列数、`leadingCells` 与 `cellsPerRecord` 推导，避免重复真源。[preference]
- 绑定前提需明确：显式 `dataSource`、恰好一条动态 `data` 行模板；组内单元格共享同一记录上下文，前置列使用主模板上下文；组列禁止跨组 `rowspan/colspan`。[inferred]
- 固定 14 行不能用现有 `rowspan` keep-together 表达；应新增中性页组元数据，供 binder 与 paginator 共用。现有 `tableMode` 已废弃，不应作为开启条件。[verified]
- 影响 core（types/binder/pagination/html/i18n/tests）、contract（schema/跨字段校验）、canvas（配置 UI/预览）、模板文档；render/client 复用 core，不实现私有布局。[verified]

## 证据

- `packages/core/src/designer/types.ts:448-450`：`tableMode` 标记 deprecated；`packages/core/src/render/data-binder.ts:301-314,340-349`：每条记录展开成一条物理 data 行，页内数据上下文亦按行保存。[verified]
- `packages/core/src/render/pagination-engine.ts:1241-1297,1552-1567`：分页按行高/可用高度切片，keep-together 仅从 rowspan 生成；binder 会在 `data-binder.ts:303-306,358-369` 重置动态行 rowspan。[verified]
- `packages/core/src/render/html-generator.ts:1036-1041`：小计上下文按物理 data 行索引切片；需禁止小计/汇总或改为行到真实记录组的映射。[verified]
- `packages/contract/src/schema/element.ts:80-95,97-111`、`packages/contract/src/validate.ts:266-291`：新选项须加入 option metadata/结构校验，且不能依赖 catchall 接受拼写错误。[verified]
- `packages/core/src/render/pagination-engine.ts:163-177`：设计底部目前按模板行高和/元素高计算，不会自动计入展开后的 14 行；`TableRow.height` 为 min-height：`packages/core/src/designer/types.ts:272-278`。[verified]
- 角色元数据由协调者按 CLI 调用记录归一：Codex CLI `v0.175.0` 实际模型 `deepseek-v4-flash`；回执模型自报 `inline` 与实际调用不符。

## 风险

- 页组未独立建模时，按 14 行填充仍可能受底部重复区/实测行高影响，被切为 13+1 行或溢出；必须把整页行组作为分页单位，并诊断无法容纳的情况。[verified/inferred]
- 补空物理行会让 data 行数大于真实记录数；当前 `_dataRowCtx`/subtotal 按行切片会错算，首期应禁用 subtotal/summary，或另行定义记录映射。[verified]
- 旧 core 会忽略新选项而按一项一行渲染；模板发布前须确保 browser/render/client 使用支持该特性的 core 版本。[inferred]
- `tablePagination.enabled=false`、多条动态 data 行、跨组跨度、非固定纸页场景均未定义；首期建议 contract 明确拒绝。[preference]

## 未决

- 空数组是否仍输出 14 行空网格？首期是否必须在 canvas 属性面板可视化配置？两个选择会改变输出和 UI 范围。

```text
seat: architecture
role: monorepo-architect
agent: cli:codex/config
dispatch_id: cli
phase: P3
time: 2026-12-10 21:44
skills_loaded: worm-print-platform-integration, worm-print-architecture-standards
```
