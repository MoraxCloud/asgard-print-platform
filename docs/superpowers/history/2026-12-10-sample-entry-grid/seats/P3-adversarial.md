只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。

## 席位
- seat：adversarial
- role：red-team
- phase：P3 设计缺口扫描
- 当前时间（供回执元数据使用）：2026-12-10 21:44

## 议题
尝试推翻 `docs/superpowers/history/2026-12-10-sample-record-grid/2026-12-10-sample-record-grid-design.md` 的记录网格方案，找出未覆盖的边界与失败模式。

## 已知上下文
- 用户选择 core 记录网格，确认每样品两字段成组、每行 3 组、每页固定 14 行。
- 草案让 core 将扁平数组扩展成 14 行 × 每行 3 组，再交现有 table 渲染/分页。
- 当前分页器依赖实际测量高度、页面剩余空间、重复表头/底部区，不是简单按固定 14 行切块。
- 相关代码：`packages/core/src/render/data-binder.ts`、`packages/core/src/render/pagination-engine.ts`、`packages/contract/src/schema/element.ts`。

## 要回答的问题
1. 0 项、空字段、缺字段、非数组、奇数批次和 42 边界是否会错位、静默丢数据或假计数？
2. 14 行固定页组遇到长内容、底部保留区、重复上部元素、超高行/页面不足时如何失败？
3. `leadingCells/cellsPerRecord/recordsPerRow/rowsPerPage` 能否避免错误模板配置？有无更少字段的方案？

## 输出契约
按 `references/seat-report.md` 四段输出，不超过 80 行；附路径/行号与证据等级。元数据 time 使用 brief 提供的协调者时间，不要填写占位值。

## 只读核验基线
- status：`M package-lock.json`；`?? .tmp-snap.txt`；`?? docs/superpowers/history/2026-12-10-sample-entry-grid/`；`?? docs/superpowers/history/2026-12-10-table-flow-integration/`；`?? docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md`；`?? docs/superpowers/history/2026-12-10-sample-record-grid/2026-12-10-sample-record-grid-design.md`。diff SHA-256：`4761a44cc6757a6cbe3288c7018dd997bd0b4a4a74edd834176047e4ea36ac5f`；cached：`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。
