## 结论

- Qoder 倾向本单先用宿主预打包 + table：每样品成固定两格组、物理行切片天然保持组原子；flowList 文本项不是“两个字段的一组”。[preference]
- flowList 若直接串成独立文本项，autoSpan 可能让一组跨行；其当前输出也没有逐格网格线。复合项模板能表达子元素，但尚未实现，且仍需手工补表头、标签合并和边线。[verified]/[inferred]
- repeat-grid 可实现，但不是仅新增一个元素：还需纳入 core 分页锚点、每页重复区与模板契约；若无第二个使用场景，成本可能不值。[inferred]

## 证据

- 旧规格数据结构是宿主按行优先将 3 样品打包，末行补空；42 格/页、>42 续页：`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:13-16,73-84,137-144,174-181`。[verified]
- flowList 排布按单个文本项估算 span，整项换行：`packages/core/src/render/flow-list.ts:185-210`；输出每格仅是 `print-flow-cell` div，无格线 CSS：`packages/core/src/render/html-generator.ts:558-590,631-663`。[verified]
- dynamic flowList 按行切片、不处理表头、小计、汇总：`packages/core/src/render/pagination-engine.ts:1409-1422`；空列表可回落 `testData`：`packages/core/src/render/data-binder.ts:248-253`、`packages/core/src/render/html-generator.ts:563-566`。[verified]
- 固定表格复刻模板为 7 列、14 个样品行，第 40 个样品后空 2 组：`demos/templates/template-sampling-form.json:253-309,383-388`。[verified]

## 风险

- 最强反例：两个字段作为独立 flowList 文本项时，长耳标占两列会挤走后一项，破坏每行三组对齐；复合项原子化可降低此风险，但没有测试证明边线/跨页表现。[inferred]
- 若将空组用空样品表达，总数、汇总与审计语义会混淆；空白几何应与数据记录分离。[inferred]
- 固定 14 行/页会受行高撑高影响；`rowsPerPage` 尚未实现。次页是否补足空行也不能从现有规格唯一推出。[verified]/[inferred]
- 本轮 Qoder 回执经一次重发后仍给出占位时间 `2026-12-10 00:00`，不满足席位回执元数据契约；按流程标记 degraded，其结论仅作对抗性参考，不算合格席位回执。[verified]

## 未决

- 末页应自然结束于最后样品所在行，还是补满 14 行空网格？
- 是否存在预印纸套打需求？若有，固定 `rowsPerPage` 是独立需求，现有 table/flowList 都不能直接承诺。

```text
seat: adversarial
role: red-team
agent: cli:qoder/Qwen4-Max
dispatch_id: cli
phase: P2
time: 2026-12-10 00:00（席位原回执的占位值，未修正）
skills_loaded: none
```
