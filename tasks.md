# 待办任务

> 只记录**未完成**的工作，完成的直接删除，不留历史。
> 设计依据、验证证据与历史快照在 `docs/superpowers/` 里，本文件只放"还要做什么"。
> 最后更新：2026-12-14

## 未完成任务

### 实现（按依赖顺序）

| 编号 | 任务 | 依据 | 下一步 |
| --- | --- | --- | --- |
| 3 | P3 单元格容器（阶段一）：`TableCell.children` + `ElementPath` 寻址 + 原格内容迁移 + MCP 逐元素只读边界 | [容器与嵌套统一设计](docs/superpowers/specs/2026-12-14-container-nesting-unified-design.md) §3–§7 | 合并稿待复审；通过后按 core、contract、canvas、MCP 四段实现 |
| 4 | 采样登记表的**最终模板**本身：字段位置、字号、格线按 PDF 对齐 | 定稿 §1、§13.3；`docs/print-template-requirements/sample-registration-form.pdf` | 设计定稿明确"不是最终模板"；A/B 已可用、C 未落地，是否等 C 再打磨由 owner 决定 |
| 11 | 布局/循环容器（阶段二）：`layoutContainer` + `loopContainer`，固定项宽、可配换行、固定外框宽高 | [容器与嵌套统一设计](docs/superpowers/specs/2026-12-14-container-nesting-unified-design.md) §5.5–§5.6、§10.7 | 等 P3 的 `TableCell.children` 与 `ElementPath` 落地；再做 core 绑定/渲染、canvas 编辑态和动物类别验收 |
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
