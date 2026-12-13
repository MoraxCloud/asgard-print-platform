# 待办任务

> 只记录**未完成**的工作，完成的直接删除，不留历史。
> 设计依据、验证证据与历史快照在 `docs/superpowers/` 里，本文件只放"还要做什么"。
> 最后更新：2026-12-13

## 本期文档登记

| 文档 | 简介 | 当前状态 |
| --- | --- | --- |
| [采样登记表打印能力统一设计（历史定稿 v1.1）](docs/superpowers/specs/2026-12-10-sample-registration-unified-design.md) | 采样登记表所需四项通用能力的合并设计。作为历史来源保留，文件内容不改写。 | 能力进度：A 记录网格已按 `2026-12-12-table-grid-cell-design.md` 落地并通过 2026-12-13 浏览器实测；B 复选框已收敛为单一 `checkboxLabel`，完成三端与 PDF/OFD 导出验收（`docs/superpowers/verification/2026-12-11-checkbox-three-end/`）；C 单元格容器未实现，见任务 3；D 流式复合项存档，未获 owner 批准不得开发。 |
| [流式列表复合项设计（存档）](docs/superpowers/specs/2026-12-11-flow-list-composite-item-archive-design.md) | `flowList.flowItemTemplate` 的完整设计：项模板数据模型、跨列排布、绑定与复合键、fixed/dynamic 分页、设计器编辑态、契约与 i18n。附迁出原因（A+C 不能等价替代的四处缺口）与散点引用清单。 | **存档，本期不实现。** 仅 owner 明确批准后方可开发。 |
| [checkboxLabel 内容自适应宽度与最大宽度设计](docs/superpowers/specs/2026-12-12-checkbox-label-auto-width-design.md) | 内置 `checkboxLabel` 按标签内容单行自适应宽度、可设 `maxWidth`；Core 统一测量/截断，覆盖 data-binder、页码、HTML/PDF/client、canvas、OFD、属性台 W/reset 与契约。 | 设计定稿（已按 codex 评审修订）；已并入任务 12，并扩展 `text` 元素宽度可变。 |
| [两级布局容器与单行循环容器设计](docs/superpowers/specs/2026-12-12-nested-container-design.md) | 新增 `layoutContainer` 与 `loopContainer`，支持单元格或普通容器承载单行固定宽度循环项；含父子白名单、绑定、三端渲染、路径编辑、契约与验收矩阵。 | 设计定稿；依赖 P3 单元格容器落地后实施。 |

### 本轮输出文件

| 产物 | 完整路径 | 当前状态 |
| --- | --- | --- |
| 打印记录网格通用能力设计（设计定稿 v2） | `docs/superpowers/specs/2026-12-12-print-capability-unified-design.md` | 记录网格 A 已按 `2026-12-12-table-grid-cell-design.md` 实现，并通过 2026-12-13 浏览器实测（`docs/superpowers/verification/2026-12-13-browser-full-test.md`）。 |
| 采样登记表记录网格夹具（非规范性） | `docs/superpowers/verification/2026-12-10-sample-registration/fixture.md` | 文档已产出；A 的 40/43/0/80 条参数实例已在 2026-12-13 浏览器实测中核对，但不替代真实出纸。 |
| 两级布局容器与单行循环容器设计 | `docs/superpowers/specs/2026-12-12-nested-container-design.md` | 设计定稿；作为 P3 后续容器任务依据。 |

## 未完成任务

### 实现（按依赖顺序）

| 编号 | 任务 | 依据 | 下一步 |
| --- | --- | --- | --- |
| 3 | P3 单元格容器：`TableCell.children` + `ElementPath` 寻址 + 原格内容迁移 + MCP 逐元素只读边界 | 定稿 §7、§10.2 | 依赖 P1 的类型已落地；补 `children` 契约 schema，避免 `.catchall` 静默通过 |
| 4 | 采样登记表的**最终模板**本身：字段位置、字号、格线按 PDF 对齐 | 定稿 §1、§13.3；`docs/print-template-requirements/sample-registration-form.pdf` | 设计定稿明确"不是最终模板"；A/B 已可用、C 未落地，是否等 C 再打磨由 owner 决定 |
| 11 | 两级容器：`layoutContainer` + `loopContainer`，单元格/普通容器承载单行固定宽度循环项 | `docs/superpowers/specs/2026-12-12-nested-container-design.md` §3–§13 | 等 P3 的 `TableCell.children` 与 `ElementPath` 落地；先注册 core 容器 kind 与递归渲染，再做 canvas 编辑态和 3/5/5/3 动物类别验收 |
| 12 | 可变长度文本：`checkboxLabel` 标签按内容自适应宽度（可设 `maxWidth`），`text` 元素宽度同样支持可变 | `docs/superpowers/specs/2026-12-12-checkbox-label-auto-width-design.md`（需把 `text` 宽度可变并入同一能力） | 先在 core 定测量/截断单一真源，再接 `checkboxLabel` 与 `text` 的三端渲染、属性台与契约 |
| 14 | 纵横混排示例（`multipage-mixed-orientation`）导出 PDF 异常：复现并修复 | `demos/templates/template-multipage-mixed-orientation.json`；`docs/superpowers/verification/2026-12-13-mixed-orientation-pdf/{REPORT,ROTATION-REPORT}.md` | **已复现并定位**：`outputRotation ≠ 0` 时 export-pdf 的 `dom-probe.ts` 不继承祖先转子角度、坐标取自 `getBoundingClientRect()` 的旋转后空间，字形未旋转且文本退化为逐字命令（90/180/270、纵向页均复现；浏览器打印与客户端打印正常）。下一步：统一坐标空间并继承转子角度，补 90/180/270 回归 |

### 验收缺口

| 编号 | 任务 | 说明 |
| --- | --- | --- |
| 5 | 补齐 8 条隔离环境未验证面：A4 PDF 抽查、三端同构、OFD 实际出纸、真实 MCP、画布交互、canvas PARITY、三端出纸、PDF 字节校验 | 现有 188 例只证明逻辑契约；每条随对应能力落地时补证据，不能只用单测结案 |
| 6 | 出纸回归样例：40 条 → 14 行（末行 1 组 + 2 空）、43 条 → 两页、0 条 → 一页空网格 | 依据 `docs/superpowers/verification/2026-12-10-sample-registration/fixture.md` §4；需真实出纸 |

### 需要 owner 拍板（阻塞实现细节）

| 编号 | 待决问题 | 建议 |
| --- | --- | --- |
| 7 | 容器编辑态下，表格列宽/行高手柄是否仍可用 | 建议禁用（最小实现，避免"改一处动全场"） |

### 已挂起（不占本期排期）

| 编号 | 任务 | 恢复条件 |
| --- | --- | --- |
| 10 | D 流式列表复合项 | 仅 owner 明确批准；重启前先回答"是否存在同时要求并排多张 + 宽度不等 + 圆角 + 末页不留空框的真实单据"，举不出按 P4-lite 或继续搁置 |

## 维护规则

- 任务完成后从本文件删除，不写"已完成"。
- 新增任务必须能指向依据（spec 章节或 issue），没有依据的先不写。
- 超过两周没动的任务移出本期，放进"已挂起"并写明恢复条件。
