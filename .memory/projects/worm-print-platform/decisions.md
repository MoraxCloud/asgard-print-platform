# 项目决策

> 只追加。每条决策带证据；格式 `### YYYY-MM-DD HH:MM (工具) 标题`。

### 2026-12-15 08:33 (opencode) 项目记忆体系按 2026-12-05 设计落地
- 采用方案 A：`.memory/**/*.md` 单库 FTS5 全文索引，`bm25` 默认排序；CLI 为仓库根 `scripts/memory.mjs`（纯 Node + `node:sqlite`，零新依赖）；只做项目级记忆（rules/decisions/pitfalls/sessions/code-index），不含跨项目 `user/` 偏好。
- 子命令 `index` / `search` / `entries` / `check` / `align`，不做 `append`；`*-INDEX.md` 偏移表由 CLI 生成或校正，禁手写。
- 首次入库用本仓现有信息种子化（AGENTS.md 规则、提交历史、既有设计），后续按会话积累。
- 证据：`docs/superpowers/2026-12-05-memory-system/2026-12-05-memory-system-design.md` 裁决 D1–D11。

### 2026-12-15 08:33 (opencode) 容器与嵌套能力采用递归元素路径与双层注册
- ElementPath 路径原语、共享递归遍历、容器放置规则与叶子白名单单一真源、表格单元格子元素、`layoutContainer` 流式排布、`loopContainer` 绑定与出纸、设计器嵌套选中/拖放/删除/复制粘贴、契约递归 schema 全部落地。
- 证据：提交 `fc74daf`、`9b24c25`、`e08f3d0`、`5b864be`、`bcbd4f4`、`752bedd`、`eff7771`、`ea8a419`、`14aad0a`、`279048b`、`9194152`、`fc97b33`、`193704a`。

### 2026-12-15 08:33 (opencode) 表格嵌套兼容有独立验收 harness
- 表格/嵌套改动必须跑 `npm run test:table-compat`（判据真源 `testing/plans/table-compat.md`），A1–A6 一条不漏；2026-12-13 新增容器嵌套示例模板与三端一致性断言。
- 证据：提交 `4abab67`、`49ec634`、`5ddf749`；`AGENTS.md` 验收清单第 6 条。

### 2026-12-15 08:33 (opencode) PDF/OFD 导出以 export:lab 双路径验收
- 导出链路改动必须跑 `npm run export:lab`（判据真源 `testing/plans/pdf-ofd-export.md`），固定样例「健康体检报告 + 纵横混排」缺一不可，逐页比对页尺寸、旋转方向、文本退化与页脚连续性。
- 证据：提交 `4abcef7`、`6b1ccb4`、`5734158`、`9c3f254`；`AGENTS.md` 验收清单第 5 条。
