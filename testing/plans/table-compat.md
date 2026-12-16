# 表格兼容验收规范（table-compat）

> 本文件是本能力的判据真源；`testing/harnesses/table-compat/` 只做实现。
> 证据目录：`docs/superpowers/verification/<日期>-container-nesting/`。

## 1. 范围与触发面

验收「表格单元格内的嵌套容器 + 行级结构」改动：

- `packages/core/src/render/{types,data-binder,pagination-engine,html-generator,nested-render}.ts`
- `packages/core/src/designer/plugins/{table,cell}.ts`
- `packages/core/src/designer/element-path.ts`
- `packages/canvas/src/core/store.ts` 与表格/结构相关外壳

触发条件：任何改动使表格、容器插件、元素路径或分页输出发生变化，或新增嵌套元素类型时。
不适用：纯样式/文案改动，除非影响上述输出。

## 2. 测试分级

| 级别 | 含义 | 本能力中的归属 |
| --- | --- | --- |
| L0 | 类型检查 | `tsc --noEmit`（core / canvas） |
| L1 | 单元断言 | 各包内 `*.test.ts` / `*.spec.ts` |
| L2 | 包级全量 | `npm test -w <pkg>` |
| L3 | 产物级 harness | 本 harness（`npm run test:table-compat`） |
| L4 | 端到端出纸 | 浏览器/PDF 人工核对，仅结构变更时按需 |
| L5 | 真实数据回归 | `npm run export:lab` 等其它 harness |

本能力的准入线为 L0–L3 全绿；L4 仅在渲染外观有可见变化时要求。

## 3. 固定样例及入选理由

| 样例 | 来源 | 入选理由 |
| --- | --- | --- |
| `health-report` | `demos/templates/template-health-report.json` | 含 6 个真实表格、无 children，验证存量输出逐字不变 |
| `grid-sampling` | `demos/templates/template-table-grid-sampling.json` | 含 grid 行，覆盖 A3 的 grid 路径 |
| `cell-capacity` | harness 生成 | 区块循环容量裁剪，覆盖 A2 |
| `table-paging` | harness 生成（30 数据行） | 跨页切片，覆盖 A4 |
| `cell-child` | harness 生成 | 单元格内子元素，覆盖 A5 |
| `path-ops` | harness 生成 | 行增删/合并后路径解析，覆盖 A6 |

固定样例必须离线可跑，数据来自仓库内文件或 harness 自身构造。

## 4. 用例矩阵与判据

| 编号 | 场景 | 判据（可度量） |
| --- | --- | --- |
| A1 | 无 children 的存量表格模板渲染 | 生成的 HTML 与基线逐字一致（基线由改动前的 core 构建产物生成，存于 `fixtures/baseline/`） |
| A2 | 区块 children + 列表数据 | 模板通过 `validateTemplateJson`；HTML 中 `data-cell-index` 次数 = `min(list.length, capacity)`，capacity 由 harness 独立公式计算（与 core `computeCellCapacity` 同口径） |
| A3 | grid 行单元格带 children | 渲染 HTML 不出现 grid 行 children 的标记文本 |
| A4 | 30 行数据表格分页 | 各页 `table-slice` 的数据行区间并集恰好为 `[dataStart, renderRows.length)`，无重复、无丢失 |
| A5 | 数据行单元格带 children | children 的标记文本出现在该单元格的 `<td>` 起止标签之间 |
| A6 | 删除/合并行后的元素路径 | 被删元素的路径 `resolveElementPath` 返回 `undefined`；保留兄弟元素的路径仍解析到原 id |

断言强度要求：每条判据都必须能在「回退实现」时失败（A1 依赖真实旧产物、A2 独立计算容量、A4 检查并集而非总数、A5 检查文本位于 td 区间内）。

## 5. 执行规程

```bash
npm run build -w @worm-print-platform/core
npm run build -w @worm-print-platform/contract
npm run test:table-compat
```

- 基线更新（仅在确认输出变化可接受时）：
  ```bash
  node testing/harnesses/table-compat/src/cli.mjs --update-baseline --core-module=<旧构建的 dist/index.js>
  ```
- `--keep-artifacts` 保留 `out/` 中间产物；默认清理。
- 退出码：`0` 全部通过；`1` 断言失败；`2` 环境错误（缺构建产物、样例不可读等）。

## 6. 准入准出

准入：core 与 contract 已构建；工作区无未提交的样例改动。

准出：

- A1–A6 全部 PASS（SKIP 不计入通过，必须有原因且由负责人签字）。
- L0/L2 对应包测试全绿。
- 任何 FAIL 必须附最小复现与根因说明，不得以「已知问题」结案。

## 7. 证据规范

- 输出 `reports/table-compat-<时间戳>.json` 与 `.md`：每条判据的状态、指标、耗时。
- 失败时保留对应样例的 `out/<case>/template.json` 与 `page-*.html`。
- 证据提交到 `docs/superpowers/verification/<日期>-container-nesting/`，报告中记录命令、退出码与结论。

## 8. 追溯表

| 判据 | 实现能力 | 包内测试 |
| --- | --- | --- |
| A1 | 无 children 路径不变 | `packages/core/src/render/html-generator.test.ts` |
| A2 | 区块循环渲染 | `packages/core/src/render/cell-render.test.ts`、`packages/core/src/designer/plugins/cell.test.ts` |
| A3 | grid 行只渲染物理行 | `packages/core/src/designer/plugins/table-grid.ts` 相关用例 |
| A4 | 表格切片与重复表头 | `packages/core/src/render/pagination-engine.test.ts` |
| A5 | 单元格 children 渲染 | `packages/core/src/render/__tests__/nested-cell.test.ts` |
| A6 | ElementPath 解析 | `packages/core/src/designer/element-path.test.ts` |
