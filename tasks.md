# 待办任务

布局容器中允许嵌套表格
布局容器需要有表格的分页和尾随特性

## 遗留问题登记

- [ ] `testing/harnesses/table-compat` 实际包含 A7 用例，但判据真源 `testing/plans/table-compat.md` 与 `AGENTS.md` 只列 A1–A6；需统一真源与 harness 编号（本次表格兼容回归按 A1–A6 全通过，harness 另输出 3 条 A7 PASS）。
- [ ] 画布设计态循环预览中，布局容器内嵌套表格的第二层明细数组行仍显示表达式占位符（绑定、导出与出纸链路已完成数据插值）；需补齐设计态嵌套表格明细行的样例数据绑定。