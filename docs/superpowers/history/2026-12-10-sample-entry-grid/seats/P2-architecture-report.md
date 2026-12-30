## 结论

- 推荐 core 增加“记录网格”绑定语义，但复用现有 table 矩阵、测量与分页：输入仍是扁平 `samples[]`，core 将每 3 条铺成一条物理行，每条记录的两字段保持同组。[preference]
- 宿主预打包 `sampleRows` 是本单最低成本方案，但会把“三组/行、补空、续页”固化进每个宿主；适合一次性模板，不是可复用平台语义。[verified]/[inferred]
- flowList 复合项可以表现“每样品一组”，但缺重复表头、跨页合并标签与单元格网格；单独新建 repeat-grid 又需接入分页锚点和保留区，当前不推荐。[verified]/[preference]

## 证据

- 当前 table binder 对每个数组项复制一条 data 行：`packages/core/src/render/data-binder.ts:301-313`。[verified]
- table 分页按 keep-together 行组切片并支持重复表头：`packages/core/src/render/pagination-engine.ts:1131-1165,1241-1263`。[verified]
- 现规格明确 14 行 × 3 组、42 格容量；单页 40 条末行补空；>42 续页：`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:13-16,39-40,73-84,137-144`。[verified]
- flowList 的布局输入是文本项、按一项计算占列：`packages/core/src/render/flow-list.ts:189-210`；分页不处理表头、小计、汇总：`packages/core/src/render/pagination-engine.ts:1409-1422`。[verified]
- 新记录网格可按每 3 个数组项生成一个物理行，并沿用 table 分页；`recordsPerRow` 等字段只是待讨论的数据契约建议，不是现有实现。[inferred]

## 风险

- 固定每页 14 行与动态行高存在冲突；超长字段撑高会使实际行数漂移，需要限定行高或定义 `textFit` 策略。[inferred]
- 补满最后一页 14 行和仅补最后一个不完整组是不同纸面行为；超过 42 条时应单独确定，不要把占位空组当业务样品。[verified]/[inferred]
- 纵向“样品信息”列应沿用按切片重新合并的机制，不应依赖跨页 `rowspan:14`：`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:60,106`。[verified]

## 未决

- 超过 42 条时，末页补空到 14 行还是自然结束于最后一条所在行？
- 本期是否只服务这张固定表单，还是要让其他模板也能声明“每行 N 个记录组”？

```text
seat: architecture
role: monorepo-architect
agent: cli:codex/config (实际运行模型：deepseek-v4-flash)
dispatch_id: cli
phase: P2
time: 2026-12-10 21:34
skills_loaded: worm-print-platform-integration, worm-print, worm-print-architecture-standards
```
