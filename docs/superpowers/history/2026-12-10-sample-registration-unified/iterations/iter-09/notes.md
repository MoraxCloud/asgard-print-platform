# 第 9 轮：流式复合项绑定、渲染与分页（§8.5–§8.7）

## 结论：可用

- 新增 `harness/src/flow-binding.ts`、`flow-render.ts`、`flow-pagination.ts`，对应测试 35 例。
- 全量：15 个测试文件、167 例通过；`npx tsc --noEmit` 退出 0。
- 设计文档改动：无（仅为方案补齐可运行验证件）。

## 过程中发现的问题

1. 分页切片的 `endRow` 语义：测试按闭区间断言（`endRow` 为片内最后一行），首版实现用了开区间，3 例失败；已把实现改为闭区间，测试未放宽。
2. `flow-binding` 运行态分流用例原本用 `key.startsWith('_flowItem')` 判断，会把旧模式合法的 `_flowItems` 也算进去，属于自相矛盾的断言；改为精确断言不含 `_flowItemInstances` / `_flowItemRows`，旧模式仍保留 `_flowItems`。
3. 类型检查暴露测试夹具缺少索引签名、`FlowRenderChild` 缺 `type` 字段；补齐类型后通过。
