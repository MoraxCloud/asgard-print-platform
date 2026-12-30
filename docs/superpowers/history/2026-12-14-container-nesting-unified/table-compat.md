# 历史模板全量基线回归（table-compat）

- 日期：2026-12-15
- 规范：`testing/plans/table-compat.md`
- 基线：`testing/harnesses/table-compat/fixtures/baseline-ref.txt` → `63251d0`（容器嵌套首个实现提交之前）
- 基线生成方式：在 `63251d0` 的临时 worktree 中构建 core（复用主仓 `node_modules`），以旧构建产物运行 `--update-baseline`，不由当前实现自证。

## 命令与退出码

| 命令 | 退出码 | 结论 |
| --- | --- | --- |
| `npm run test:table-compat` | 0 | 7 组用例全绿（A1 × 10 样例 + A2–A6） |
| `npm run test:pagination` | 0 | 6 文件 / 17 用例通过 |
| `npm test -w @worm-print-platform/core` | 0 | 148 文件 / 2004 用例通过 |
| `npm run test -w @worm-print-platform/render` | 0 | 19 文件 / 89 用例通过 |

## 逐样例结论（A1）

| 模板 | 结果 |
| --- | --- |
| comprehensive-showcase | HTML 与基线逐字一致 |
| dot-matrix-triplicate | 一致 |
| health-report | 一致 |
| multipage-mixed-orientation | 一致 |
| pagination-edge | 一致 |
| payment-request | 一致 |
| purchase-receipt | 一致 |
| sampling-form | 一致 |
| table-grid-sampling | 一致 |
| unified-font-pagination | 一致 |

A2–A6：循环容量裁剪 4/10、grid 行不渲染 children、30 数据行跨 2 页无重复无丢失、单元格 children 位于 td 内、删除/合并/拆分后路径解析符合预期。

## 未覆盖项

- A1 仅比较多页模板的第一页；多页合成（`composeMultiPageDocument`）不在本 harness 范围。
- 测量值在 Node 下合成（表格按绑定后的 `_renderRows` 逐行给高），不等价于真实浏览器测量；真实出纸见 Task 20。
- A1 基线以 HTML 逐字比对；样式表变更若影响模板 HTML 会直接暴露，但纯 CSS 外部效果不在比对范围。
