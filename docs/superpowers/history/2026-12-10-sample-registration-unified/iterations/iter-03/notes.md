# 第 3 轮 · 记录网格契约组合校验

## 目标主张

来自 §5.5：

- `tableRecordGrid` 是 table 级配置，列表源必须显式 `dataSource`。
- 恰好一条 `type: 'data'` 模板行；单元格总数减 `leadingCells` 后必须能被 `cellsPerRecord` 整除。
- 必须启用 table 分页并声明正整数 `rowsPerPage`。
- 数据组禁止 `rowspan`、`colspan`、`merged`。
- 首期不支持 `subtotal`、`summary`、动态 `footer` 行。
- 未知/拼错字段不得静默回退；已废弃 `tableMode` 不作为开关。

## 红 → 绿

- 新增 `harness/tests/record-grid-contract.test.ts`，先得到模块缺失失败。
- 实现 `harness/src/record-grid-contract.ts` 后 16/16 通过（累计 39/39）。
- `npx tsc -p harness/tsconfig.json --noEmit` 通过。

## 发现

- 合法基线 `(7 - 1) / 2 = 3` 组与设计一致。
- `tableMode: 'normal'` 不会关闭记录网格，符合「不作为开关」。
- 静态 `footer` 行通过、`dynamic: true` 的 footer 被拒绝，验证了文档「动态 footer」的限定语。
- 对「禁止 rowspan/colspan」需要明确边界：模板序列化常见 `rowspan: 1`，若一律拒绝会误伤。本轮按「大于 1 才构成跨列/跨行」验证，并把该解释写回设计副本。

## 文档改动

- §5.5 补充：`rowspan` / `colspan` 大于 1 才拒绝，显式 1 视为无跨列；`merged: true` 一律拒绝。
