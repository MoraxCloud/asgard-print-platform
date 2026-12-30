# 第 10 轮：冲突规则与验收矩阵交叉检查（§9、§11）

## 结论：可用（隔离环境范围内的主张）

- 新增 `harness/src/cell-contract.ts`、`conflict-rules.ts`、`acceptance-matrix.ts`，对应测试 21 例。
- 全量：18 个测试文件、188 例通过；`npx tsc --noEmit` 退出 0。
- 设计文档改动：无。

## 覆盖情况

- 验收矩阵按 `working/design.md` §11.2–§11.6 的 28 个条目逐条登记：17 条已由 harness 覆盖，8 条隔离环境未验证，3 条需人工验收。
- 未验证面如实保留：A4 PDF 抽查、三端同构、OFD、真实 MCP、画布交互、canvas PARITY、三端出纸与 PDF 字节校验。
- 新增单元格契约体检：白名单外类型、重复 childId、越界坐标（warning）、递归 children 均有诊断；类型闸门与白名单逐字一致。

## 组合规则

- table 与 flowList 互不嵌套；样品明细以 table 承载。
- 容器能力只有 tableCell / flowItem，不新增通用容器元素。
- table 不依赖 checkbox，cellContainer 依赖 checkbox，flowList 独立。
- 含子元素的单元格只能 clip；autoHeight 一律禁止。
- 空数组：table 一页 14 行空网格；flow 固定空框、动态无空页。
- 子元素寻址：单元格 ElementPath，流式项复合键，禁止全局 id。
- tableMode 已废弃，flowLayoutMode 保留。
- 只有文本流参与行高。
