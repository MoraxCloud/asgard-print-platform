# table-compat harness

表格兼容验收 harness：验证「表格单元格内嵌套容器 + 行级结构」改动不破坏存量模板、分页与路径解析。

- 判据真源：`testing/plans/table-compat.md`
- 入口：`src/cli.mjs`
- 退出码：`0` 全部通过（允许显式 SKIP）、`1` 断言失败、`2` 环境错误

## 运行

```bash
npm run build                                                       # 含 core / contract / canvas dist，设计师档依赖 canvas dist
npm run test:table-compat -- --suite=all                            # 发布前全量门禁：table 档 A1–A7 + 设计师档 D1–D4
npm run test:table-compat                                           # 开发期快速自测：仅默认 table 档（A1–A7）
node testing/harnesses/table-compat/src/cli.mjs --suite=designer    # 单独复现设计师档（D1–D4，真实 Chromium）
```

- 发布前全量门禁固定执行 `npm run test:table-compat -- --suite=all`（A1–A7 + D1–D4，22 条全 PASS / 0 FAIL / 0 SKIP），设计师档不再是改动命中时才可选运行的补充验证。
- `npm run test:table-compat` 保留快速开发语义，仅跑默认 table 档（A1–A7），不替代发布门禁。

## 目录

| 路径 | 说明 |
| --- | --- |
| `src/cli.mjs` | 参数解析、用例编排、退出码 |
| `src/harness.mjs` | 加载构建产物、渲染管线、合成测量值 |
| `src/corpus.mjs` | 固定样例（真实模板 + 构造模板） |
| `src/assert.mjs` | 判据实现（编号与内容以判据真源为准） |
| `src/designer.mjs` | 设计师档 D1–D4（真实 Chromium 中挂载 `<print-designer>`） |
| `src/report.mjs` | JSON/Markdown 报告 |
| `fixtures/tables.json` | 列表/表格数据 |
| `fixtures/baseline/` | A1 基线 HTML（由改动前的 core 构建产物生成） |
| `fixtures/baseline-ref.txt` | 基线对应的提交 |
| `reports/` | 运行时报告（不入库） |

## A1 基线更新

仅在确认输出变化可接受时执行，且必须用旧构建，避免「当前实现自证」：

```bash
git worktree add --detach /tmp/table-baseline <baseline-ref>
ln -s "$PWD/node_modules" /tmp/table-baseline/node_modules
(cd /tmp/table-baseline && npm run build -w @worm-print-platform/core)
node testing/harnesses/table-compat/src/cli.mjs --update-baseline \
  --core-module=/tmp/table-baseline/packages/core/dist/index.js
git worktree remove --force /tmp/table-baseline
```

## 已知限制

- table 档（A1–A7）的测量值在 Node 下合成（表格按绑定后的 `_renderRows` 逐行给高），不替代真实浏览器测量；设计师档（D1–D4）在真实 Chromium 中挂载 `<print-designer>` 验证交互与 DOM 路径。
- A1 覆盖两个无 children 的真实多页模板的第一页；多页合成不在 table 档范围（D4 覆盖设计器多页切换）。
