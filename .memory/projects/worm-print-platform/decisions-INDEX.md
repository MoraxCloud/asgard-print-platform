# decisions 行偏移表

> 正文约 67 行（2026-12-21 实测）。本文件由 `node scripts/memory.mjs entries .memory/projects/worm-print-platform/decisions.md` 生成后用 `align --write` 校正，禁手写 L 区间。

- 2026-12-21 18:41 (grilling)：容器内容整体对齐收敛为复用字段 + 整块平移 + 单元格 0 高同口径继承（L63-67）——verticalAlign/textAlign 复用到 div/cell，absolute 不参与，画布同步偏移
- 2026-12-20 10:24 (opencode)：采样登记表 animal-groups 子树按单元格口径定义宽高（L52-55）——容器 75.47、行 73.87、区块与复选框 14.37×5，去 autoWidth
- 2026-12-20 08:15 (subq)：表格内子元素选中不再绘制整表选中态（L48-50）——根抑制与 cellOnly 从单元格扩展到表格内任意嵌套选中
- 2026-12-19 22:20 (subq)：复制按钮提示直接展示提示词全文（L43-46）——owner 澄清「抽屉」实为 Tip，不做抽屉
- 2026-12-19 22:10 (subq)：图层提示词复制补齐表格单元格并加悬停提示（L37-41）——单元格中间节点无 element 也要可复制，提示改 data-tip
- 2026-12-19 21:50 (codebuddy)：图层 AI 提示词复制固定在图层面板选中行（L32-35）——行内复制结构化文本，模板名回退 document.title
- 2026-12-16 20:52 (deepseek)：区块子元素只经小画布加入（L28-31）——点击区块打开非模态小画布，仅小画布内落点加入区块
- 2026-12-16 20:19 (deepseek)：静态 cell 采用绝对布局，流式排布仅服务循环项（L23-27）——静态 cell 子元素按自身 left/top 绝对定位，设计稿可自由拖动
- 2026-12-15 08:33 (opencode)：PDF/OFD 导出以 export:lab 双路径验收（L19-22）——导出链路改动必须跑 `npm run export:lab`，固定样例「健康体检报告 + 纵横混排」缺一不可
- 2026-12-15 08:33 (opencode)：表格嵌套兼容有独立验收 harness（L15-18）——表格/嵌套改动必须跑 `npm run test:table-compat`，A1–A6 一条不漏
- 2026-12-15 08:33 (opencode)：容器与嵌套能力采用递归元素路径与双层注册（L11-14）——ElementPath、共享递归遍历、表格单元格子元素、layout/loop 容器与嵌套编辑
- 2026-12-15 08:33 (opencode)：项目记忆体系按 2026-12-05 设计落地（L5-10）——单库 FTS5 + `scripts/memory.mjs`，只做项目级记忆
