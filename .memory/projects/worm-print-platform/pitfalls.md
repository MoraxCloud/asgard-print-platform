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

### 2026-12-15 09:45 (opencode) 布局容器子项尺寸在 options 里
- `layoutContainerChildren` 收到的是 `TemplateElement`，真实尺寸在 `child.options.width/height`；只读 `child.width` 会让每个子项按整容器宽度推进，内容被推出纸面裁掉。
- 证据：`sampling-form-nested` 的「未接种」「接种日期」曾排到 352mm（纸宽 210mm）；修复提交 `2641685`。
- 复核：`npm test -w @worm-print-platform/core -- --run layout-container`。

### 2026-12-15 09:45 (opencode) 嵌套单元格内容按垂直居中锚定会被裁
- 表格单元格里 `<div style="height:100%">` 的百分比高度解析为 0，绝对定位的嵌套内容锚在单元格中线；且 td style 拼接缺分号会吞掉 `position:relative`。含子元素的单元格应顶部对齐并保证声明有效。
- 证据：PDF/预览中「已接种」等半截落在行外；修复提交 `59b965c`。
- 复核：`npm test -w @worm-print-platform/core -- --run nested-cell`。

### 2026-12-15 09:45 (opencode) PDF 文本断言必须先 NFKC 归一化
- Chromium 字体子集把部分汉字映射成康熙部首码位（人→⼈、日→⽇、血→⾎），标点也可能丢失；直接字符串匹配会误判为内容丢失。断言前 `normalize('NFKC')` 并去空白/标点。
- 证据：`services/render/src/nested-sampling-form.integration.test.ts`；`pdf-text` 里「2026.06.20」抽出为「2026 06 20」。
- 复核：`npm run test -w @worm-print-platform/render -- nested-sampling`。

### 2026-12-15 10:05 (opencode) NFKC 不归一 CJK 部首补充
- PDF 字体子集把部分汉字映射成部首码位：`⼈`（康熙部首，NFKC 可归一）、`⻦`（CJK 部首补充 U+2EE6，NFKC 不归一）；断言 PDF 文本前需 NFKC + 部首补充映射，并忽略空白与标点。
- 证据：`services/render/src/nested-sampling-form.integration.test.ts`；需求表里的「野鸟」抽成「野⻦」。
- 复核：`npm run test -w @worm-print-platform/render -- nested-sampling`。
