# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-08）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

### 2026-12-18 14:41 (zcode)
- 在分支 `feat/table-header-partial-repeat` 实现「表格表头按起始行续页重复」：新增核心共享区间解析 `table-header-repeat.ts`（末尾连续后缀、rowspan 向上闭合、旧零散标记整块兼容），绑定写 `_repeatHeaderStart/_repeatHeaderCount`；分页合并完整表头为不可拆行组并按后缀高度扣减，HTML 续页渲染后缀区间；canvas 属性台新增起始行下拉与提示，i18n 三语、PDF/OFD 回退测量、技能文档同步。
- 验证：`npm run build`、core 2075、canvas 720、contract 165、export-pdf 62、export-ofd 65、`test:pagination`（core 265 + render 18）、`test:table-compat` A1–A7、`export:lab` 22/22、真实 Chrome 属性台交互与分页预览全绿；上游 PR #7（`feat/table-header-partial-repeat-upstream`，基于 upstream/master `6b9a91e`）已创建。

### 2026-12-18 13:15 (zcode)
- 同步 GitHub 上游：`git fetch upstream` 后将 `upstream/master`(780fb0c) 合并进 `asgard-master`，合并提交 `60d06db`「合并 upstream/master 同步上游 2026-12-18 更新」，无冲突；上游新增 14 个提交（126 文件 +6085/-2066），含 cell 统一容器/htmlDiv、export-xlsx 插件、二维码外观、div/cell 统一布局设计文档。
- 补修上游遗漏的 marketplace 测试断言（`marketplace.json` 新增 export-xlsx 后存量 id 断言未同步），提交 `0da194e`。
- 验证：`npm test` 全量、`npm run test:pagination`（18/18）、`npm run test:table-compat`（A1–A7 全过）、`npm run export:lab`（22/22）全绿；尚未推送 origin。

### 2026-12-17 09:18 (opencode)
- 完成「布局容器（div）与区块（cell）统一布局」设计文档：`docs/superpowers/specs/2026-12-17-div-cell-unified-layout-design.md`。owner 确认 21 项决策：cell/div 完全内置；div 为布局容器（流式/列位双模式、数据循环、固定占位、动态分页），cell 为最小布局块（组合、接收对象、absolute/flow 双模式）；div 最多 2 层、cell 禁容器嵌套；旧 layoutContainer/loopContainer 直接移除；flowList 只做能力对等不弃用；采样登记动物类别用 div→cell，样品明细继续表格网格行。元素类型由 htmlDiv 更名为 div，中文名「布局容器」。
- 本次只交付设计，不含实施计划。

### 2026-12-16 21:20 (deepseek)
- 区块小画布改为双击区块打开（单击不再打开）；打开时 resetSelection 清空主画布选中态，浮层打开期间主画布隐藏选中态（hideSelection），选中项只在浮层内高亮；双击嵌套区块同样打开其小画布。
- 证据：`print-designer.ts`（dblEditElement/dblEditElementAtPath/openCellCanvas/canvasUi）、`elements.ts`（hideSelection 参数）、`canvas.ts`（CanvasUI.hideSelection）；单测 `cell-canvas.spec.ts` 10/10、canvas 700/700、build、table-compat --suite=all 全绿，真实 Chromium 验证打开后 selectedIds=[]、主画布 selected=0、浮层 selected=1。

### 2026-12-16 21:08 (deepseek)
- 修复小画布/嵌套选中不可编辑：属性台内置字段改为按 nestedSelection 路径写回、表达式回写同步嵌套路径；嵌套选中子元素渲染缩放手柄并接入 nested-resize-start（按小画布缩放换算）；方向键微移/尺寸调节支持嵌套选择。
- 证据：`property-panel.ts`、`print-designer.ts`、`elements.ts`、`store.ts`；单测 `cell-canvas.spec.ts` 8/8、canvas 698/698、build、table-compat --suite=all 全绿，真实 Chromium 验证手柄缩放与属性台宽高写回。

### 2026-12-16 20:52 (deepseek)
- 新增区块（cell）小画布浮层：单击区块打开非模态悬浮小画布（可关闭、Esc 关闭），展示子元素并可拖动布局；素材/字段仅拖入小画布内才加入区块（越界拒绝），主画布直接拖到区块不再加入子元素；小画布内拖动按小画布缩放换算 mm 并同步主画布副本。
- 证据：`packages/canvas/src/shell/cell-canvas.ts`、`packages/canvas/src/print-designer.ts`（点击打开/关闭、onCellCanvasDrop、cellContainerPathAtDrop、嵌套拖拽 pxPerMm）、`packages/core/src/styles/designer.css`（cell-canvas-* 令牌样式）、三语 `cellCanvas.k1-k4`；单测 `cell-canvas.spec.ts` 6/6、core 2036/2036、canvas 696/696、build、table-compat --suite=all 全绿，真实 Chromium 验证浮层可打开/关闭、左栏可命中、画布内落点加入、主画布落点拦截。

### 2026-12-16 20:19 (deepseek)
- 修复 cell 静态区块设计稿子元素层叠不可拖动：嵌套落点按容器本地坐标摆放并钳制、无落点按底边错开；嵌套子元素接入拖拽状态机（局部坐标 livePatchAtPath/commitLiveAtPath）；静态 cell 渲染改为子元素按自身 left/top 绝对定位（流式仅保留循环项）；core/canvas 全量、build、table-compat（含 D1–D4）、test:pagination 全绿。
- 证据：`packages/canvas/src/core/store.ts`（addNestedElement/livePatchAtPath/commitLiveAtPath）、`packages/canvas/src/print-designer.ts`（嵌套 beginDrag/onMove/onUp/onDrop）、`packages/core/src/designer/plugins/cell.ts`（静态分支）；单测 `nested-drop.spec.ts`/`nested-selection.spec.ts`/`nested-elements.spec.ts`/`cell-render.test.ts`。

### 2026-12-16 18:51 (deepseek)
- 排查 Vue3 demo「PDF 导出失败：Failed to fetch」：复现为 demo 宿主字体 `/fonts/NotoSansSC-Regular.ttf` 请求失败（`loadDemoFontBytes` 的 fetch 裸错），模板自带 fonts 时宿主字体不应阻断导出；已为 fetch 失败补实际 URL 与原因文案，并在模板自带 fonts 时容忍宿主字体不可用；preview 正常导出复验通过。证据：`demos/apps/vue3/src/export-plugins.js:24-42,63-76`、Playwright abort 字体请求复现、正常路径成功下载页面 PDF。

### 2026-12-16 18:48 (deepseek)
- 在本地构建 `marketplace/plugins/export-xlsx` 并接入 Vue3 demo：`export-plugins.js` 注册 xlsx 导出、`DATA_ONLY_FORMATS` 跳过纸面渲染与字体处理；顶栏新增「导出 Excel」并加入 `topbar-overflow.js` 收纳链与 `scripts/build-workspace-chain.mjs` 构建链；补齐根与 demo 的 lock 文件。证据：demo 构建通过、插件单测 6/6、构建链测试 12/12，浏览器点击「导出 Excel」实际下载并校验为合法 OOXML。

### 2026-12-15 21:50 (opencode)
- `npm run export:lab` 全矩阵 22/22 全绿（mix/health/cont/tile × 全旋转档 × PDF/OFD 双路径，真实 Chromium 双路径对照），确认图表矢量导出与系统字体回退改动未破坏出纸链路；上一轮改动已随 `29cda00 feat(export): 支持图表矢量导出与系统字体回退` 合入 master。
- 证据：`testing/harnesses/export-lab/reports/gate-check.md`（命令 `npm run export:lab -- --report gate-check --keep-artifacts`）、提交 `29cda00`。

### 2026-12-15 20:48 (opencode)
- 验证 PDF 导出并补齐 demo 字体：浏览器 25/25 模板 PDF 通过（修复前 23/25 因缺字体失败）；新增 Noto Sans SC 正文宿主字体与 `demo-fonts.js` 按需映射（避免 OFD 全量嵌入 76MB），单元测试 4/4、demo 构建通过；OFD 全矩阵因浏览器工具撤回未复验。

### 2026-12-15 08:45 (opencode)
- 初始化代码索引：`code-index/` 分为 core / designer / plugins / delivery 四个域文件，覆盖单位、表达式、渲染分页、打印链路、设计器外壳与属性台、市场插件、render 服务、桌面客户端、验收 harness 与 demos；全部路径经 `memory.mjs check` 校验存在。

### 2026-12-15 08:33 (opencode)
- 建立项目记忆体系（蓝本 worm-base-ai，本仓裁决见 2026-12-05 设计）：`.memory/` 骨架 + `scripts/memory.mjs`（node:sqlite FTS5）+ `docs/memory.md` 协议；rules/decisions/pitfalls 用 AGENTS.md 与提交历史种子化。证据 `docs/superpowers/2026-12-05-memory-system/2026-12-05-memory-system-design.md`。

### 2026-12-15 09:45 (opencode)
- 修复嵌套布局三处根因（布局容器读 options 尺寸、嵌套单元格顶部对齐+td style 分号、采样登记表行高），服务端 PDF 需求字段与 40 条明细齐全；`validate_template.py` 新增嵌套裁切检测。

### 2026-12-15 10:05 (opencode)
- 采样登记表按需求 PDF 对齐：需求清单 fixture、PDF 全量断言（部首归一化）、选项行分组 3/5/5/4 · 3/3/3 · 2/2/2；含 core 嵌套布局与单元格对齐修复。

## 更早会话

（暂无；首次下沉后在此留一行指针）
