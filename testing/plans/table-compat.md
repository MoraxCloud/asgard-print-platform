# 表格兼容验收规范（table-compat）

> 本文件是本能力的判据真源；`testing/harnesses/table-compat/` 只做实现。
> 证据目录：`docs/superpowers/<日期>-container-nesting/`（早于 7 天的归档到 `docs/superpowers/history/`）。

## 1. 范围与触发面

覆盖范围：表格单元格内的嵌套容器 + 行级结构改动，及布局容器内嵌套表格的真实示例输出；同时覆盖真实 Chromium 中 `<print-designer>` 的就地层级命中、作用域下钻、mm 写回与撤销及示例模板嵌套路径。以下为发布前全量门禁关注面；改动命中时开发期按需自测，发布前由 `worm-print-acceptance` 执行 table 档 A1–A7 与设计师档 D1–D4 全部判据：

- `packages/core/src/render/{types,data-binder,pagination-engine,html-generator,nested-render}.ts`
- `packages/core/src/designer/plugins/{table,cell}.ts`
- `packages/core/src/designer/element-path.ts`
- `packages/canvas/src/core/store.ts` 与表格/结构相关外壳

不适用：纯样式/文案改动，除非影响上述输出。

## 2. 测试分级

| 级别 | 含义 | 本能力中的归属 |
| --- | --- | --- |
| L0 | 类型检查 | `tsc --noEmit`（core / canvas） |
| L1 | 单元断言 | 各包内 `*.test.ts` / `*.spec.ts` |
| L2 | 包级全量 | `npm test -w <pkg>` |
| L3 | 产物级 harness | 本 harness：开发期快速自测 `npm run test:table-compat`（table 档 A1–A7）；发布前全量门禁 `npm run test:table-compat -- --suite=all`（A1–A7 + 设计师档 D1–D4） |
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
| `container-one-page-multi`、`container-pagination`、`container-multipage` | `demos/templates/template-loop-page-multi.json`、`template-container-pagination.json`、`template-container-multipage.json` | 真实容器嵌套示例，覆盖 A7 的一页多个、跨页分页与多页模板 |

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
| A7 | 容器嵌套表格的真实示例模板（一页多个 / 跨页分页 / 多页模板） | `container-one-page-multi` 只占 1 页，`data-div-index` 次数 = 循环项数、首项文本已插值、grid 列数 ≥ 2、6 个区块子元素齐全；`container-pagination` 跨页 ≥ 2 页，页眉/页脚/页码文本出现次数 = 页数、`共 N 页` 成立、数据行区间并集覆盖 `[dataStart, rows.length)` 且无重复、`合计` 仅在末页出现；`container-multipage` 保留 3 页模板，每页独立渲染且只占 1 页，页脚 `第 1 页 / 共 1 页` 与各页容器子元素、插值齐全 |

断言强度要求：每条判据都必须能在「回退实现」时失败（A1 依赖真实旧产物、A2 独立计算容量、A4 检查并集而非总数、A5 检查文本位于 td 区间内、A7 检查页数/重复次数/数据行覆盖而非仅出现关键字）。

### 设计师档（D1–D4，真实 Chromium 中挂载 `<print-designer>`）

设计师档以 `packages/canvas/dist/canvas.js`（需先构建 canvas）与 `demos/templates/` 真实模板为对象，验证就地层级模型下的画布命中、作用域下钻、mm 写回与撤销，以及示例模板在设计器中的嵌套路径。

| 编号 | 场景 | 判据（可度量） |
| --- | --- | --- |
| D1 | 两层区块嵌套 `l1 → l2 → t1` 的真实交互路径 | 深层节点渲染出 `[data-element-path]`；未进入作用域时点击 `t1` 仅钳制选中顶层容器 `l1`（`selectedIds` 含 `l1`、`nestedSelection === null`）；逐层双击 `l1`、`l2` 进入作用域后单击 `t1` 写入 `nestedSelection`（`rootId = l1`、末步 `{ relation: 'children', id: t1 }`）且 `selectedIds` 仍含 `l1`；`updateElementAtPath` 按 mm 写回 `left = 25`（原值 `0`），`undo()` 后恢复 `0` |
| D2 | `template-loop-page-multi.json` 单页多区块 | 仅 1 页；`.children[` 嵌套路径恰为 9 条且逐条匹配真源：`elements[1].children[ex-loop-cell]`、其下 `ex-loop-name` / `ex-loop-price`，及 `elements[2].children[ex-tag-1..6]`；文本按设计态显示 `{title}` |
| D3 | `template-container-pagination.json` 单页容器与表格 | 仅 1 页；页眉 `ex-hdr-title`、页脚 `ex-ftr-company` 与表格 `ex-rows-table` 均渲染；页脚文本显示 `{company}` |
| D4 | `template-container-multipage.json` 三页切换 | 3 页均可切换，根容器 `mp-cover-box` / `mp-list-loop` / `mp-grid-box` 分别渲染；各页 `.children[` 嵌套路径逐条匹配真源且数量为 `3 / 3 / 6`（第 2 页为 `mp-list-loop → mp-list-cell → mp-list-name / mp-list-price`） |

设计师档断言强度要求：D1 必须同时验证「未进入作用域的钳制」与「进入作用域后的命中」，不得仅删掉失效断言或只检查路径存在；D2 / D4 必须按模板真源逐条核对路径集合与数量，不得只改期望数字或只断言关键字出现。

## 5. 执行规程

```bash
npm run build                                                       # 含 core / contract / canvas dist，设计师档 D1–D4 依赖 canvas dist
npm run test:table-compat -- --suite=all                            # 发布前全量门禁：table 档 A1–A7 + 设计师档 D1–D4
npm run test:table-compat                                           # 开发期快速自测：仅默认 table 档（A1–A7）
node testing/harnesses/table-compat/src/cli.mjs --suite=designer    # 单独复现设计师档（D1–D4）
```

- 基线更新（仅在确认输出变化可接受时）：
  ```bash
  node testing/harnesses/table-compat/src/cli.mjs --update-baseline --core-module=<旧构建的 dist/index.js>
  ```
- `--keep-artifacts` 保留 `out/` 中间产物；默认清理。
- 退出码：`0` 全部通过；`1` 断言失败；`2` 环境错误（缺构建产物、样例不可读等）。

## 6. 准入准出

准入：core、contract 与 canvas 已构建；工作区无未提交的样例改动。

准出：

- 开发期快速自测：`npm run test:table-compat` 的 A1–A7 全部 PASS（SKIP 不计入通过，必须有原因且由负责人签字）。
- 发布前全量门禁：`npm run test:table-compat -- --suite=all` 退出码 0，A1–A7 与 D1–D4 共 22 条全部 PASS、0 FAIL、0 SKIP；D1–D4 是发布前全量门禁的固定组成部分，不再只是改动命中时的可选补充验证。
- L0/L2 对应包测试全绿。
- 任何 FAIL 必须附最小复现与根因说明，不得以「已知问题」结案。

## 7. 证据规范

- 输出 `reports/table-compat-<时间戳>.json` 与 `.md`：每条判据的状态、指标、耗时。
- 失败时保留对应样例的 `out/<case>/template.json` 与 `page-*.html`。
- 证据提交到 `docs/superpowers/<日期>-container-nesting/`，报告中记录命令、退出码与结论。

## 8. 追溯表

| 判据 | 实现能力 | 包内测试 |
| --- | --- | --- |
| A1 | 无 children 路径不变 | `packages/core/src/render/html-generator.test.ts` |
| A2 | 区块循环渲染 | `packages/core/src/render/cell-render.test.ts`、`packages/core/src/designer/plugins/cell.test.ts` |
| A3 | grid 行只渲染物理行 | `packages/core/src/designer/plugins/table-grid.ts` 相关用例 |
| A4 | 表格切片与重复表头 | `packages/core/src/render/pagination-engine.test.ts` |
| A5 | 单元格 children 渲染 | `packages/core/src/render/__tests__/nested-cell.test.ts` |
| A6 | ElementPath 解析 | `packages/core/src/designer/element-path.test.ts` |
| A7 | 容器嵌套表格示例真实渲染、分页与页眉页脚重复 | `packages/core/src/render/nested-table-render.test.ts`、`nested-table-pagination.test.ts`、`container-tail.test.ts` |
| D1 | 就地层级模型的深层点击钳制、逐层下钻命中、mm 写回与撤销 | `packages/canvas/src/shell/__tests__/nested-elements.spec.ts`、`packages/canvas/src/print-designer.ts` |
| D2–D4 | 设计器加载真实容器示例：单页多区块、单页容器表格、多页切换 | `packages/canvas/src/shell/__tests__/scope-stage.spec.ts` |
