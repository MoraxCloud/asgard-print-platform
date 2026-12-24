# pitfalls 行偏移表

> 正文约 47 行（2026-12-24 实测）。本文件由 `node scripts/memory.mjs entries .memory/projects/worm-print-platform/pitfalls.md` 生成后用 `align --write` 校正，禁手写 L 区间。

- 2026-12-24 18:28 (workbuddy)：133-server cgroup pids.max=512 致 vitest/esbuild 线程创建失败（L44-47）——关闭 102 个闲置终端并设 GOMAXPROCS=2 与单线程 vitest 后恢复
- 2026-12-15 08:33 (opencode)：派生产物手改会被下次构建覆盖（L14-16）——designer.css / icons.ts / echarts dist 都是生成物
- 2026-12-15 08:33 (opencode)：分页改动必须跑全量分页回归（L10-13）——`npm run test:pagination` 全绿后再跑 core 全量
- 2026-12-15 08:33 (opencode)：GitHub HTTPS 直连失败（L5-9）——HTTP2 framing 错误，改用 SSH 远端
