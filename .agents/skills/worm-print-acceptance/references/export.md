# PDF / OFD 导出验收（强制）

本文件只是**路由**。判据、矩阵与用例 ID 的唯一真源：
`testing/plans/pdf-ofd-export.md`；自动化实现：`testing/harnesses/export-lab/`。

## 触发面

改动命中任一条即强制走本验收：

- `marketplace/plugins/export-pdf`、`marketplace/plugins/export-ofd`（含 dist 漂移）
- `packages/core/src/render`（转子、分页、html-generator、multi-template、pdf-spec）
- `packages/core/src/print`（导出参数组装）
- `services/render`（服务端出纸）

## 必跑

```bash
npm run export:lab                 # 全矩阵，退出码 0 才算过
npm test -w @worm-print-platform/plugin-export-pdf
npm test -w @worm-print-platform/plugin-export-ofd
```

- harness 覆盖：固定样例「健康体检报告 + 纵横混排」× 旋转档（基线/横页90/180/270/纵页90）× PDF/OFD × 双路径（插件直接导出 vs 浏览器打印引擎 `page.pdf`），逐页断言页尺寸、文字旋转方向、文本退化、页脚连续与结构审计。
- 报告落 `testing/harnesses/export-lab/reports/`；每次验收提交把结论表拷入 `docs/superpowers/<日期>-<主题>/`（早于 7 天的归档到 `docs/superpowers/history/`；六段式见既有 REPORT.md 先例）。
- 矩阵细节、判据（A1~A6）、准入准出见 test-plan §4/§6，此处不重复。

## 已知缺口（不得视为已覆盖）

- 服务端 PDF / 客户端静默打印三端对照（test-plan L5 档，链路离线时必须写「未覆盖 + 原因」）。
- OFD 旋转档 DeltaX 叠绘已由 `5734158` 修复（export-lab 重跑：EXP-MIX 全档 OFD 转绿）；当前残留体检基线单字零宽 DeltaX，门禁档 EXP-HEALTH-{R0,P90,P270}-ofd 仍 3 例 FAIL（A6），见 tasks.md 任务 16；修复前 OFD 门禁档失败**不得豁免**。
