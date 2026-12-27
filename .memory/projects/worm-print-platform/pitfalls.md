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

### 2026-12-15 20:48 (opencode) OFD 按声明全量嵌入宿主字体，族名映射过多会让产物暴涨
- `marketplace/plugins/export-ofd/src/exporter.ts` 的 `OfdResourceContext.registerLoadedFont(family, asset)` 只按族名去重，但导出主流程会为 `effectiveDecls` 中每个在 `options.fonts` 里有字节的族注册完整字体、不做字形子集化；把 12 个演示族名都映射到同一份 10.6MB 字体时，每个 OFD 约 76MB。
- 证据：浏览器实测 canvas-chart 76,469,301B、purchase-receipt 76,490,819B；OFD 内 `Doc_0/Res/font_1.ttf` 为完整字体 8,328,684B。
- 处理：demo 侧 `demos/apps/vue3/src/demo-fonts.js` 只映射模板真正引用到的族名。
- 复核：`node --test demos/apps/vue3/src/demo-fonts.test.mjs`；浏览器导出后检查 OFD 内嵌字体数量与体积（待浏览器可用时补测）。

### 2026-12-24 18:28 (workbuddy) 133-server cgroup pids.max=512 致 vitest/esbuild 线程创建失败
- 容器内闲置 Orca 终端累积占用 470/512 线程后，vitest v4 多 worker 报 `write EPIPE`、esbuild/tsup 报 `runtime: failed to create new OS thread (errno=11)`，根因均为 `pthread_create: Resource temporarily unavailable`，非代码或测试失败。
- 处理：`orca terminal close --environment 133-server --worktree path:/worm-print-platform --all` 关闭 102 个闲置终端使 pids 降至 167；构建设 `GOMAXPROCS=2`；vitest 1.6.1 走 `VITEST_MAX_THREADS=1 VITEST_MIN_THREADS=1`（CLI `--maxWorkers` 与默认 minThreads 冲突报 `RangeError`，`--minThreads` 是未知选项），vitest v4 用 `--pool=forks --maxWorkers=1`。
- 证据：`/sys/fs/cgroup/pids/pids.current` 与 `pids.max`；`/tmp/npmtest-170.log`、`/tmp/pack-prepare-170.log`、`/tmp/echarts-test-single.log`（echarts 112/112 通过）；本机 Electron arm64 二进制下载 600s 超时后改用 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 补齐 mac/win 打包通过。

### 2026-12-27 18:10 (opencode) Gitee 写 issue 需走 owner 级新接口
- `POST/PATCH /api/v5/repos/{owner}/{repo}/issues` 返回 `404 {"message":"project or enterprise"}`（GET 正常）；创建/更新已改为 `/api/v5/repos/{owner}/issues[/{number}]`，仓库名放表单字段 `repo`，必须 `application/x-www-form-urlencoded`；标签用 PATCH 同路径补。
- 证据：本会话通过 `POST https://gitee.com/api/v5/repos/liulong_oschina/issues`（`repo=worm-print-platform`）创建 IL6DW0，PATCH 补 `labels=feature` 成功。
