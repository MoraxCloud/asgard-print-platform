# 踩坑记录

> 只追加。每条带证据与复核命令；发现与现状不符时保留原文，另起一条「⚠️ 复核注」。

### 2026-12-15 08:33 (opencode) GitHub HTTPS 直连失败
- `git fetch origin` 走 HTTPS 报 `Error in the HTTP2 framing layer`；改用 SSH 远端成功。
- 证据：2026-12-15 实测；`AGENTS.md:74`。
- 复核：`git fetch git@github.com:worm-longliu/worm-print-platform.git`。

### 2026-12-15 08:33 (opencode) 分页改动必须跑全量分页回归
- 改 `packages/core/src/render/pagination-engine.ts` 或任何影响分页的行为（表格切片、尾元素落位、表脚/小计、连续纸、多页模板），必须 `npm run test:pagination` 全绿，且再跑 core 全量；不得只跑单个局部用例。
- 证据：`AGENTS.md` 验收清单第 4 条。

### 2026-12-15 08:33 (opencode) 派生产物手改会被下次构建覆盖
- `designer.css`、`icons.ts`、`packages/echarts/dist` 都是生成物，手改后下一次构建即丢失；改真源再跑生成脚本。
- 证据：`AGENTS.md:31`；生成脚本 `packages/canvas/scripts/gen-styles.mjs`、`packages/canvas/scripts/gen-icons.mjs`。
