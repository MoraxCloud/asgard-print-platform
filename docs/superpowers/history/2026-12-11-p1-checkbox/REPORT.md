# P1 复选框 `checkboxLabel` · 三轮 PDCA 验证报告

> 验证时间：2026-12-11｜路径：B（复核加固）｜依据：`docs/superpowers/history/2026-12-11-p1-checkbox/2026-12-11-p1-checkbox-3pdca-prompt.md`

## 结论

`checkboxLabel` **已完整实现**（`65827a7` 收敛单类型），按提示词完成 **3 轮完整 PDCA**，每轮 P/D/C/A 齐全、门槛达成，所有闸门全绿。发现的问题均为探针假红（非产品缺陷），已纠正并留证；唯一代码改动是第 2 轮补的 1 条盲区测试。可交付。

## 是否实现

已实现。证据：`BuiltinElementType`/契约枚举/素材卡/渲染器/属性台均只有 `checkboxLabel` 一项，无独立 `checkbox` 类型；核心逻辑在 `packages/core/src/render/checkbox.ts`（判真、几何、OFD 安全 SVG、排版均抽为 core 纯函数）。

## 三轮 PDCA 摘要

| 轮 | 主题 | P 产出 | D 产出 | C 结果 | A 处理 | 证据 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 方案探针 | 8 条假设 | 只读探针（OFD SVG 子集、dynamic checked） | 8/8 成立 | 1 处盲区（checked 的 dynamic 测试缺失）升级第 2 轮 | `round-1/notes.md` |
| 2 | TDD 复核 | 测试矩阵逐包核对 | 补 1 条盲区测试 | 7 项闸门全绿 | 无偏差 | `round-2/notes.md` |
| 3 | 端到端验收 | 验收矩阵+假绿自检 | 浏览器 12 步 + 回归探针 + OFD lab | 12/12、全绿 | 2 处探针假红甄别纠正 | `round-3/notes.md` |

## 改动文件

- 修改：`packages/core/src/render/dynamic-rules.business.test.ts`（`expectedRenderKeys` 增 `checked`；新增「checkboxLabel 的 checked 可被 dynamic 规则逐行驱动」用例，core 1747→1748 例）
- 新增证据：`docs/superpowers/history/2026-12-11-p1-checkbox/round-{1,2,3}/`
- 产品实现代码：未改动（路径 B）

## 测试证据

| 命令 | 结果 |
| --- | --- |
| `npm run build` | exit 0 |
| `npm test -w @worm-print-platform/core` | 122 文件 / 1748 例通过 |
| `npm test -w @worm-print-platform/contract` | 12 文件 / 128 例 |
| `npm test -w @worm-print-platform/canvas` | 64 文件 / 583 例 |
| `npm run test -w @worm-print-platform/render` | 19 文件 / 89 例 |
| `npm test -w @worm-print-platform/client` | 33 文件 / 250 例 |
| `npm test -w @worm-print-platform/plugin-export-ofd` | 2 文件 / 28 例（含 OFD 对象断言，不丢勾） |
| `npm run i18n:keys -w @worm-print-platform/core` | 853 键 |
| 浏览器实测（Chromium） | **12/12 PASS**，预览 iframe `path=2 rect=1` |
| `ofd:lab` | 结构 16/16，严重错误 0，负例 3/3 |

## 与 spec 的偏差

无。owner 裁决的「单类型 checkboxLabel 替代双类型」已落地，其余 spec §6 口径（盒模型、勾选图形、真值语义、测试口径）一致。

## 甄别的假红（非缺陷）

1. 浏览器 `labelGap=3`：`stepper` 用 `onChange`(blur) 提交，`fill()+Enter` 不触发；改 `blur()` 后写入成功，脚本修正后 12/12。
2. px 扫描：命中 `.print-page` 预览外壳 `margin/box-shadow`（交互层样式，允许 px）；改为只扫元素内联 style（纸面几何）后 PASS。

## 未决问题与风险

- 客户端真机打印 PDF 字节级比对：未验证（需真机保留产物，`cross-end.parity.mjs` 不接 CI）。本任务未改客户端出纸链路。
- 生产字体加载的 PDF 字节校验：未验证（本任务未改字体链路）。
- 以上按 spec §11.6 口径如实记录，非 B 元素改动面。
