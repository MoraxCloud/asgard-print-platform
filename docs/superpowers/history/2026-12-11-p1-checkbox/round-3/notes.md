# 第 3 轮 PDCA · 端到端验收与回归防御

- 路径 B：端到端验收，补齐三端同构 / OFD / 旧模板回归 / 手工清单证据。

## P（Plan）

按提示词 B.9 验收矩阵：三端同构、OFD、旧模板回归、边界场景、手工清单；加载 `worm-print-acceptance` 技能做断言强度自检。

## D（Do）· 验收执行与证据

| 项 | 方式 | 结果 | 证据 |
| --- | --- | --- | --- |
| 浏览器设计器交互 + 打印预览 | 真实 Chromium 跑 `browser-verify.mjs`（12 步） | **12/12 PASS** | `evidence/run-single.log`、`canvas-*.png`、`print-preview-single.png` |
| checked 字面布尔/表达式、checkedStyle cross、borderStyle none、labelPosition/gap、预览 SVG path/rect | 同上 | 全通过，`path=2 rect=1` | 同上 |
| OFD 不丢勾（纯方框+复合模式） | `plugin-export-ofd` 28 例（含 `export-ofd.spec.ts:215,235` 对象断言） | 全绿 | `evidence/gates.log` |
| OFD 结构完整性 | `ofd:lab` 16 样例 + 3 负例 | 结构 16/16，严重错误 0 | `evidence/ofd-lab-report.{json,md}` |
| 旧模板回归（无 checkboxLabel 字段） | `regression.probe.spec.ts`：渲染无 `print-checkbox`/`<svg>` | PASS | `evidence/regression.probe.spec.ts` |
| 单位（px）防御 | 同上：元素内联 style 无 px | PASS | 同上 |
| UTF-8 无 BOM | 同上：源文件前 3 字节非 EF BB BF | PASS | 同上 |
| 三端闸门（core/render/ofd/client） | 全量测试 | 全绿 | `evidence/gates.log` |

边界场景（空/非空标签切换、`S<=0`、`borderStyle:none`、`checked` 动态逐行）在第 1、2 轮快照/单测已覆盖并全绿。

## C（Check）· 断言强度自检（假绿清单）

- 数值断言用推导值：几何 `S`、`strokeWidth` 用公式推导（非设计值硬编码）——通过。
- 几何在真实浏览器复核：浏览器断言 DOM（`getBoundingClientRect` 口径的结构检查）——通过。
- 失败路径有用例：`S<=0`、`checked` 求值失败、求值失败判假——通过。
- 旧行为有守护：旧模板回归探针守住无新字段模板不被污染——通过。
- 产物看字节：OFD 对象断言（非肉眼看图）——通过。

## A（Act）· 偏差与失败分层

两处"失败"经甄别均为**探针假红，非产品缺陷**：

1. **浏览器 `labelGap=3` 假红**（首跑 11/12）：脚本用 `fill()+Enter`，但 `stepper`（`controls.ts:176`）用 `onChange`（blur）提交，Enter 不触发 change。用 `blur()` 复核 `labelGap=3` 写入成功（`label-gap-recheck.log`），修正脚本事件后重跑 **12/12**。
2. **px 扫描假红**：首版探针全文扫 `px`，命中 `.print-page { margin:12px auto; box-shadow:0 2px 12px ... }`——这是屏幕预览外壳样式，按单位铁律允许 px、不进纸面。改为只扫元素内联 style（纸面几何口径）后 PASS。

- 无产品实现缺陷；无需改实现。
- 三项如实记录为未验证：客户端真机打印 PDF 的字节级比对（需真机保留产物，`cross-end.parity.mjs` 不接 CI）、生产字体加载的 PDF 字节校验（本任务未改字体链路）。按 spec §11.6 口径写明，非本 B 元素改动面。
- `testing/harnesses/ofd-lab/reports/report-latest.*` 为 ofd:lab 生成物，已归档到本轮 evidence 并从仓库根清理。

## 门槛与结论

三轮 PDCA 全部 P/D/C/A 闭环，各轮门槛达成；所有闸门全绿；发现的两个问题均为探针假红且已纠正并留证；产品实现无需修改（除第 2 轮补 1 条盲区测试）。可交付。
