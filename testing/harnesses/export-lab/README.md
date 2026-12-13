# export-lab：PDF / OFD 导出验收 harness

AGENTS.md 验收清单第 5 条的自动化执行入口。判据规范（唯一真源）：
`testing/plans/pdf-ofd-export.md`。

## 运行

```bash
npm run export:lab                                   # 全矩阵（2 样例 × 旋转档 × pdf/ofd）
npm run export:lab -- --corpus mix --rot L90,L180     # 过滤样例/旋转档
npm run export:lab -- --format pdf                   # 只跑 PDF 轨
npm run export:lab -- --report my-name --keep-artifacts
```

- 退出码：`0` 全过 / `1` 存在断言失败 / `2` 环境或执行错误。
- 报告：`reports/report-<date>.{json,md}`（或 `--report <name>`）。
- 产物默认落 `out/`（git 忽略，本轮结束自动清理；`--keep-artifacts` 保留）。

## 原理（双路径对照）

每个用例在同一 headless Chromium 会话内：

1. core `renderHtmlPages` 渲染样例 → **唯一一份**打印 HTML；
2. 直接导出轨：喂 `exportToPdf` / `exportToOfd` 得插件产物；
3. 浏览器打印轨：同一 HTML 经 `/__print/<case>.html` 同源路由回吐，`emulateMedia print` + `page.pdf({preferCSSPageSize:true})`；
4. node 侧 pdf-lib（页尺寸/`/Rotate`）+ pdfjs `getTextContent`（transform 方向 class、文本条数）逐页断言；OFD 走 `testing/harnesses/ofd-lab` 的 `readAndAuditOfd` 结构审计。

旋转档通过深拷贝模板注入 `pages[i].outputRotation`（与设计器 UI「内容旋转角度」写同一字段，等价性已由 `docs/superpowers/verification/2026-12-13-export-rotation-regression/run.mjs` 证明）。

## 资产

- 模板：`demos/templates/template-multipage-mixed-orientation.json`、`demos/templates/template-health-report.json`（源 `skills/worm-print/assets/templates/health-report.template.json`）
- printData：`fixtures/*.data.json`（混排抽自 vue3 示例库；体检报告用官方配套数据）
- 字体：复用 `testing/harnesses/ofd-lab` 的 `normalizeTemplateFontsForOffline` 与 `/fonts → demos/assets/fonts` 映射，全离线可复现

## 当前基线（2026-12-13）

- PDF 轨 9/9 全绿（含 90/180/270 全部旋转档，双路径对照一致）。
- OFD 轨 4/9：5 例失败均为结构审计 A2「非正 DeltaX 字符叠绘」——180/270° 旋转档全挂（90° 正常），另体检报告**基线**也中 1 条（单字「如」宽度测量回退为 0）。属真实产品缺陷，已登记 tasks.md，不放宽判据。

## 已知边界

- OFD 轨与浏览器打印引擎无法直接对照（OFD 非 PDF），文字方向判据 A3/A4 仅 PDF 轨适用；OFD 用结构审计（DeltaX/字体/页框）承担 A6。
- 服务端 PDF、客户端静默打印属 L5 三端对照，不在本 harness 内。
