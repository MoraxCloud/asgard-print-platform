## 结论

- 方向可行，但草案尚不能批准：固定行组、真实记录上下文、边界诊断和选项契约必须进一步定义。
- `tableRecordGrid` 应是 table 级配置；减少冗余字段，建议 `leadingCells` 与 `cellsPerRecord`，由 data 行列数推导 `recordsPerRow`；`rowsPerPage` 归 `tablePagination`。[preference]
- 新增独立页组元数据；不要用 rowspan 充当 14 行页组。首期拒绝 subtotal/summary、关闭 table 分页、多 data 行模板及跨组跨度。[preference]
- 非数组数据源或非法记录不能静默转成空表；缺字段可为空串但须保留组位。[inferred]

## 证据

- `packages/core/src/render/pagination-engine.ts:1241-1297,1552-1567`：现分页按测量高度/剩余空间切片，行组来源为 rowspan；`data-binder.ts:303-306,358-369` 会重置 data 行 rowspan。[verified]
- `packages/core/src/render/html-generator.ts:1036-1041`：subtotal 使用页内物理 data 行区间切 `_dataRowCtx`；补空行后不能继续假定一行等于一条记录。[verified]
- `packages/core/src/render/pagination-engine.ts:163-177`：table 设计底部按模板行数计算，未计 binder 展开的数据行。[verified]
- `packages/core/src/designer/types.ts:272-278,448-450`：行高是 min-height，`tableMode` 已废弃；`packages/core/src/render/text-fit.ts:59-63`：默认单元格可能 autoHeight。[verified]
- `packages/contract/src/schema/element.ts:80-95,97-111`：结构化选项需明确 schema；`packages/core/src/render/data-binder.ts:273,377-378`：非数组变空列表、字段缺失回空串。[verified]
- P3 调用由 Qoder CLI `-m Qwen4-Max` 执行；其回执自报 `inline`，协调者按实际 CLI 调用记录归一元数据。

## 风险

- 14 行加重复表头/表脚或底部保留区不能装进页时，现有逻辑可能允许行组溢出，且 table 分支未明确诊断整体超高。[verified]
- 40 条+第 7 条字段缺失若被过滤，会让其后记录移位；80 条若只断言页数，第二页缺空行、错组也可能漏测。[inferred]
- 配置拼写错误或旧 core 忽略配置会退回一项一行；模板与所有渲染端必须锁步部署/验证。[inferred]
- 页组到 subtotal 的映射、0 条时页面、null/primitive 数组项、设计器 UI 范围尚无唯一语义。[verified]

## 未决

- 0 条记录的页形态与首期是否需要 canvas 可视化配置，须用户决定。
- 是否完全拒绝 subtotal/summary 与关闭分页；若不拒绝，需另定每页真实记录聚合语义。

```text
seat: adversarial
role: red-team
agent: cli:qoder/Qwen4-Max
dispatch_id: cli
phase: P3
time: 2026-12-10 21:44
skills_loaded: none
```
