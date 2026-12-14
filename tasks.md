# 待办任务

> 只记录**未完成**的工作，完成的直接删除，不留历史。
> 设计依据、验证证据与历史快照在 `docs/superpowers/` 里，本文件只放"还要做什么"。
> 最后更新：2026-12-14

## 本期文档登记

| 文档 | 简介 | 当前状态 |
| --- | --- | --- |
| [采样登记表打印能力统一设计（历史定稿 v1.1）](docs/superpowers/specs/2026-12-10-sample-registration-unified-design.md) | 采样登记表所需四项通用能力的合并设计。作为历史来源保留，文件内容不改写。 | 能力进度：A 记录网格已按 `2026-12-12-table-grid-cell-design.md` 落地并通过 2026-12-13 浏览器实测；B 复选框已收敛为单一 `checkboxLabel`，完成三端与 PDF/OFD 导出验收（`docs/superpowers/verification/2026-12-11-checkbox-three-end/`）；C 单元格容器未实现，见任务 3；D 流式复合项存档，未获 owner 批准不得开发。 |
| [流式列表复合项设计（存档）](docs/superpowers/specs/2026-12-11-flow-list-composite-item-archive-design.md) | `flowList.flowItemTemplate` 的完整设计：项模板数据模型、跨列排布、绑定与复合键、fixed/dynamic 分页、设计器编辑态、契约与 i18n。附迁出原因（A+C 不能等价替代的四处缺口）与散点引用清单。 | **存档，本期不实现。** 仅 owner 明确批准后方可开发。 |
| [checkboxLabel 内容自适应宽度与最大宽度设计](docs/superpowers/specs/2026-12-12-checkbox-label-auto-width-design.md) | 内置 `checkboxLabel` 按标签内容单行自适应宽度、可设 `maxWidth`；Core 统一测量/截断，覆盖 data-binder、页码、HTML/PDF/client、canvas、OFD、属性台 W/reset 与契约。 | 设计定稿（已按 codex 评审修订）；已并入任务 12，并扩展 `text` 元素宽度可变。 |
| [两级布局容器与循环容器设计](docs/superpowers/specs/2026-12-12-nested-container-design.md) | 新增 `layoutContainer` 与 `loopContainer`，循环项固定宽度，是否换行可配置；外框始终固定宽高，多行使用固定项高与纵向间距，只在内容区内排列和裁切。含父子白名单、绑定、三端渲染、路径编辑、契约与验收矩阵。 | 设计定稿；换行时 `itemHeight` 必填、`itemGapY` 默认 0；依赖 P3 单元格容器落地后实施。 |
| [表格单元格容器设计（P3 v2）](docs/superpowers/specs/2026-12-14-table-cell-container-design.md) | 重写单元格容器：显式容器模式、统一路径寻址、绑定与渲染隔离、复制重映射、递归契约及可执行的 MCP 逐元素只读边界。 | 修订稿，待复审；已按 2026-12-14 两轮对照当前代码的评审修订：路径原语与十类常量改为 P3 新增，重写复制/组策略与 `syncGridRows`，修正渲染拆分、契约迁移、MCP 门禁现状，真机打印与真实 MCP 会话列为发布验收缺口。取代旧设计 §6，仅覆盖单元格直接容纳叶子元素。 |

### 本轮输出文件

| 产物 | 完整路径 | 当前状态 |
| --- | --- | --- |
| 打印记录网格通用能力设计（设计定稿 v2） | `docs/superpowers/specs/2026-12-12-print-capability-unified-design.md` | 记录网格 A 已按 `2026-12-12-table-grid-cell-design.md` 实现，并通过 2026-12-13 浏览器实测（`docs/superpowers/verification/2026-12-13-browser-full-test.md`）。 |
| 采样登记表记录网格夹具（非规范性） | `docs/superpowers/verification/2026-12-10-sample-registration/fixture.md` | 文档已产出；A 的 40/43/0/80 条参数实例已在 2026-12-13 浏览器实测中核对，但不替代真实出纸。 |
| 两级布局容器与可配置换行循环容器设计 | `docs/superpowers/specs/2026-12-12-nested-container-design.md` | 设计定稿；固定宽高、换行开关、固定 `itemHeight` 与 `itemGapY` 已记录；作为 P3 后续容器任务依据。 |

## 未完成任务

### 实现（按依赖顺序）

| 编号 | 任务 | 依据 | 下一步 |
| --- | --- | --- | --- |
| 3 | P3 单元格容器：`TableCell.children` + `ElementPath` 寻址 + 原格内容迁移 + MCP 逐元素只读边界 | `docs/superpowers/specs/2026-12-14-table-cell-container-design.md` | P3 v2 修订稿待复审；复审通过后按 core、contract、canvas、MCP 四段实现，不再按旧设计 §6 开工 |
| 4 | 采样登记表的**最终模板**本身：字段位置、字号、格线按 PDF 对齐 | 定稿 §1、§13.3；`docs/print-template-requirements/sample-registration-form.pdf` | 设计定稿明确"不是最终模板"；A/B 已可用、C 未落地，是否等 C 再打磨由 owner 决定 |
| 11 | 两级容器：`layoutContainer` + `loopContainer`，循环项固定宽度、可配置换行，容器外框始终固定宽高 | `docs/superpowers/specs/2026-12-12-nested-container-design.md` §3–§13 | 等 P3 的 `TableCell.children` 与 `ElementPath` 落地；按固定 `itemHeight`、可配 `itemGapY` 做 core 绑定/渲染、canvas 编辑态和动物类别验收 |
| 12 | 可变长度文本：`checkboxLabel` 标签按内容自适应宽度（可设 `maxWidth`），`text` 元素宽度同样支持可变 | `docs/superpowers/specs/2026-12-12-checkbox-label-auto-width-design.md`（需把 `text` 宽度可变并入同一能力） | 先在 core 定测量/截断单一真源，再接 `checkboxLabel` 与 `text` 的三端渲染、属性台与契约 |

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
