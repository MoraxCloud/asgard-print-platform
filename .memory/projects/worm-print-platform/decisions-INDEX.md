# decisions 行偏移表

> 正文约 21 行（2026-12-15 实测）。本文件由 `node scripts/memory.mjs entries .memory/projects/worm-print-platform/decisions.md` 生成后用 `align --write` 校正，禁手写 L 区间。

- 2026-12-15 08:33 (opencode)：PDF/OFD 导出以 export:lab 双路径验收（L19-21）——导出链路改动必须跑 `npm run export:lab`，固定样例「健康体检报告 + 纵横混排」缺一不可
- 2026-12-15 08:33 (opencode)：表格嵌套兼容有独立验收 harness（L15-18）——表格/嵌套改动必须跑 `npm run test:table-compat`，A1–A6 一条不漏
- 2026-12-15 08:33 (opencode)：容器与嵌套能力采用递归元素路径与双层注册（L11-14）——ElementPath、共享递归遍历、表格单元格子元素、layout/loop 容器与嵌套编辑
- 2026-12-15 08:33 (opencode)：项目记忆体系按 2026-12-05 设计落地（L5-10）——单库 FTS5 + `scripts/memory.mjs`，只做项目级记忆
