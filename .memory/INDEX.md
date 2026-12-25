# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-08）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

### 2026-12-25 10:20 (zcode)
- 同步 GitHub 上游：`git fetch upstream` 后将 `upstream/master`(cbda77b) 合并进 `asgard-master`，合并提交 `846b424`「合并 upstream/master 同步上游 2026-12-25 更新」；上游新增 8 个提交（163 文件 +15566/-1677），含 v1.7.0 发版收尾、布局容器嵌套表格与共享分页能力（块注册表/blockKey、共享可切页块内核、export-xlsx 嵌套表格递归提取）、四宿主示例库搜索与悬停提示、采购收货单示例修复。
- 合并冲突解决：`.memory/INDEX.md` 时间倒序保留双方条目；删除上游重复的 `sessions/2026-12-16-早期会话.md`，沿用本地 `2026-12-16-区块与导出修复.md` 归档；2026-12-17 两条（嵌套作用域 P1、div/cell 统一布局设计）下沉至 `sessions/2026-12-17-嵌套作用域P1与统一布局设计.md`，INDEX 回到 115 行。
- 验证：`npm run build`、`npm test` 全量（core 2183 + tokens 6 + chain 12 + memory 13 全链 fail-fast 通过）、`npm run test:pagination`（267+18 用例）、`npm run test:table-compat`（A1–A7 无 SKIP）、`npm run export:lab`（22/22）、`npm run verify:i18n` 全绿；尚未推送 origin。

### 2026-12-24 18:28 (workbuddy) v1.7.0 正式发版完成（双机分工）
- 发布提交 `4ac3f41`、附注标签 `v1.7.0`（`f37832c`），GitHub 与 Gitee 双端 master/tag SHA 一致；补齐并移动 5 个插件标签（`plugins/echarts/v1.7.0` 等）指向发布提交，通过 `scripts/verify-marketplace-release.mjs --require-tags` 门禁。
- CI 全绿：`publish-npm.yml` dry_run=true（51557837587）与 false（51558062586）发布七个正式包 1.7.0 并带 cache-buster 复查 registry；`deploy-pages.yml`（51558388288）、`create-gitee-release.yml`（51558424120）成功。GitHub HTTPS token 推送报 HTTP2 framing / Empty reply，改用已验证 SSH 双推。
- 133-server `npm ci`、全量 `npm run build` 通过；`npm test` 仅 `services/render` 20 个浏览器集成测试因缺 libglib-2.0.so.0 失败（已知限制），其余工作区与根测试全绿。容器 cgroup pids.max=512，闲置终端累积占用 470/512 线程触发 vitest/esbuild `pthread_create` EAGAIN，关闭 102 个终端并设 `GOMAXPROCS=2`、`VITEST_MAX_THREADS=1` 后恢复；vitest 1.6.1 用 `--maxWorkers` 会与默认 minThreads 冲突，需走环境变量。
- 六件安装包：133 `electron-builder --linux deb rpm AppImage` 三件 HTTP 回传逐件 SHA256 一致；本机 `pack:client` 因 GitHub Electron 二进制下载超时，改 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 补齐 mac/win 三件。`SHA256SUMS-v1.7.0.txt` 与六件串行上传 Release 并逐件确认 `state=uploaded`；README 13 处下载链接更新至 v1.7.0 并提交 `b3926cd` 双推。

### 2026-12-24 15:45 (workbuddy) 1.7.0 发版准备与 133-server Linux 打包双机分工验证
- 版本判定：自 v1.6.11 起新增声明式逻辑引擎公共 API（PR !2/!16）、表头按起始行续页重复（PR #7）与处方笺示例，按 SemVer 定 minor 1.7.0；68 处版本载体已对齐，CHANGELOG 新增 V1.7.0(2026-12-24) 条目，README 客户端下载链接保留 v1.6.11 待资产上传后更新。
- 133-server 是已配对的 Orca 远程 Linux 容器（Debian 12 bookworm，ws://192.168.1.133:6768，uid=1000 无 sudo/docker.sock/gh），项目检出 `/worm-print-platform`，经 Gitee fetch 同步（origin HTTPS 在该容器不通）。
- 免 sudo 环境落在挂载卷 `/worm-print-platform/.local-tools/`（已入 `.git/info/exclude`）：`env.sh` 提供 Node 24.24.0、xz 5.4.1、GNU ar 2.40、rpmbuild 4.18.0、LD_LIBRARY_PATH 与 npmmirror 镜像；Playwright Chromium 装在 `/home/orca/.cache/ms-playwright`（容器层）。
- 133 实测全量 `npm run build` 通过、除 `services/render` 外全部 workspace 测试通过（render 20 个浏览器集成测试缺 libglib-2.0.so.0 等 GUI 库且无 sudo 无法 apt 安装）；`electron-builder --linux deb rpm AppImage` 产出 deb 110M / rpm 92M / AppImage 140M 三件。
- 回传通道：本机 `192.168.1.169:8765` HTTP 接收脚本 `/Users/worm/.worm-print/receive-installer.py`（`OUT_DIR` 环境变量控制落盘目录），133 curl POST 三件安装包，SHA256 与本机逐件一致。
- 18:30 一次性定时发布任务（`06dbb495-c624-4d22-9b51-b4c873256c73`）已切换为双机分工：133 同步 1.7.0 后跑全量构建/测试与 Linux 三件套并回传，本机只出 mac/win、汇总 SHA256SUMS 与上传 Release；本机不跑全量构建测试以省算力。

### 2026-12-24 14:15 (workbuddy) GVP 第 6/7 条改造与申报评估
- 核查 GVP 十条准入：Gitee Star 30、真实人类贡献者约 4 人未达标；MIT、689 次提交、38 个 Issue、262 篇文档、404 个测试文件达标；同赛道已入选 GVP 的 openprint 为 510 star。
- 第 6 条：`demos/index.html` 顶部新增仓库入口栏，Gitee 红底按钮内嵌 Simple Icons 官方 Gitee SVG（内联无外链）并标注完整仓库路径，GitHub 列为次入口；Pages 为手动触发部署，需手动 Run Deploy Pages 生效。`README.md`「架构与分层」加入转存并改名的 `docs/images/worm-print-platform-architecture.png`；`/docs/articles/` 与 `/docs/images/article/` 已入 `.gitignore`，仅本地留存不入库。
- 第 7 条：新增 `docs/articles/worm-print-platform-tech-intro.md`（本地不入库），全文 8 处外链均为 Gitee（仓库 / issues / raw 文档），零 GitHub 源码链接，含架构、三端压测与快速上手；配 5 张图（3 张真实界面截图 + 2 张自绘 SVG 转 PNG，位于 `docs/images/article/`）。
- 剩余缺口：Star 30→100、第 5 位真实贡献者、文章多平台发布（源码链接统一 Gitee）。
- 压测口径澄清：`docs/print-benchmark-2026-11-21.md` 新增「产物边界（避免误读）」小节，明确 A/C 端只输出 HTML 页面、B 端输出 PDF 文件（含 Chromium 逐页排版与 PDF 合成），40 倍差距是产物不同而非服务端性能弱；文章正文/图注与 `docs/images/article/benchmark.svg` 同步改口径并重新导出 PNG。

### 2026-12-24 11:10 (deepseek)
- 同步 GitHub 上游：`git fetch upstream` 后将 `upstream/master`(58d1d94) 合并进 `asgard-master`，合并提交 `9ad645c`「合并 upstream/master 同步上游 2026-12-24 更新」；上游新增 26 个提交（76 文件 +5900/-288），含动态规则引擎（声明式条件规则、表格行格控制与可视化编排，综合报告 7 条 BUG 修复）、PR #7 表头按起始行续页重复、门诊/国标处方笺示例与四宿主同步、逻辑引擎文档、export-pdf/ofd 调整与 i18n。
- 合并冲突解决：`.memory/INDEX.md` 时间倒序保留双方条目；删除上游重复的 `sessions/2026-12-15-早期会话.md`，沿用本地 `2026-12-15-初始化与嵌套布局修复.md` 归档；将 2026-12-16 六条下沉至 `sessions/2026-12-16-区块与导出修复.md`。
- 验证：`npm run build`、`npm test` 全量（core 2122、canvas 951 等全部 workspace + tokens/chain/memory）、`npm run test:pagination`（6 文件 18 用例）、`npm run test:table-compat`（A1–A7 全过）、`npm run export:lab`（22/22）、`npm run verify:i18n` 全绿；尚未推送 origin。

### 2026-12-22 23:25 (opencode) 动态规则引擎四轮委托测试与综合报告
- 经 Orca 委托 OpenCode worker（共享 run `run_6a7d71a4c2df`）完成 4 轮测试：R1 基线 39 用例全绿；R2 单元对抗 41 组/373 断言；R3 集成既有 269 + 探针 18；R4 可用性契约 25 项 + 预设 31 项。每轮由主代理独立验收，未改源码，`git status` 始终干净。
- 汇总 7 条 BUG 级问题：对象等值退化为 String() 误判、in/notIn 非数组双 false、表格 visible 绕过校验、extraAllowedKeys 屏蔽插件键、a[i] 下标不求值、缺 measuredRowHeights 整表静默消失、表格「+ 自定义」默认隐藏整表；安全面未发现原型污染或表达式逃逸。
- 报告：`.superpowers/sdd/dynamic-rules-testing/final-test-report.md` 与 `final-improvement-report.md`（P0 3 / P1 16 / P2 21；单人使用专项 8 条；实施批次 B1–B4）。该目录 git-ignored，是否归档 docs/ 待用户确认。
- 证据链：同目录 `round-1..4-report.md`；`packages/core/src/render/dynamic-rules.ts:360-366,488,504`；`packages/core/src/render/pagination-engine.ts:1146,1168`；`packages/contract/src/schema/element.ts:7-8`。

### 2026-12-22 13:15 (opencode)
- 同步 GitHub 上游：`git fetch upstream` 后将 `upstream/master`(eb505ca) 合并进 `asgard-master`，合并提交 `9d2a970`「合并 upstream/master 同步上游 2026-12-22 更新」；上游新增 52 个提交（254 文件 +23690/-2609，v1.6.11），含 div/cell 内置统一布局（!15）、数据源表达式化与嵌套作用域、单元格首个布局容器与容器内容对齐、采样登记表选项数组化、容器作用域编辑重构、模板会话实时名称刷新（client/mcp）、export-xlsx 发布产物与 ffprobe 修正。
- 合并冲突解决：`.memory/INDEX.md` 保留双方条目并下沉 2026-12-15 六条至 `sessions/2026-12-15-初始化与嵌套布局修复.md`；`packages/marketplace/src/index-data.test.ts` 取上游用例标题「三款官方导出插件」。
- 补修上游遗漏：`demos/apps/vue3/.worm-print/plugins/echarts/dist/marketplace.js` 仍为 v1.6.10 导致 `verify:i18n` 失败，同步至 v1.6.11，提交 `f4a7f78`。
- 验证：`npm run build`、`npm test` 全量（core 2077、canvas 931 等全部 workspace + tokens/chain/memory）、`npm run test:pagination`（core 257 / render 18）、`npm run test:table-compat`（A1–A7 全过）、`npm run export:lab`（22/22）、`npm run verify:i18n` 全绿；尚未推送 origin。

### 2026-12-22 10:26 (Codex) 逻辑引擎场景预设与属性台交互
- 规则编辑器按绑定、示例和作用域推荐预设，缺少字段时停用占位规则。行与单元格独立编辑，禁止多格互相覆盖。详见 `docs/guide/12-logic-engine.md`。全仓构建、core 2088 项、canvas 940 项与 Chromium 三语交互通过。

### 2026-12-21 19:28 (grilling) 容器内容整体对齐经 OpenCode 实施与独立复核
- grilling 收敛 Q1–Q9：复用 `verticalAlign` / `textAlign`、整块平移、画布同步偏移、单元格首层容器 0 高同口径继承、属性台控件与单元格提示、采样表 `animal-groups` 配 `"verticalAlign": "middle"`；规格与计划落盘 `docs/superpowers/specs/2026-12-21-container-content-alignment-requirements.md`、`docs/superpowers/plans/2026-12-21-container-content-alignment.md`。
- 经 Orca 委托 OpenCode（`opencode/subq-savant-1.4-free`，dispatch `ctx_84be406cb431`）实施 Task 1–8；偏离计划：出纸嵌套在 td 内容区包装层内故不加 td padding 原点、高度继承增加“内容放得下”前置条件、宽度继承后 `relayoutDivRows` 重排、固定行高判据保守近似（全部行高为正或 static）、流式拖拽走重排仅防御性扣偏移。
- 独立复核全绿：core 2077、canvas 937、根 build、`test:pagination` 18、`test:table-compat` A1–A7 无 SKIP、render 93、`verify:i18n` 14、`git diff --check`；真实 Chromium 出纸动物类别内容块中心与单元格内容区中心偏差 0.120mm（容差 0.5mm）。
- 修复 worker 遗留：`table-cell-reset.spec.ts` 合并成行的格式损坏已恢复原多行写法。

### 2026-12-21 11:50 (opencode) 单元格首个布局容器实施与验收
- 通过 Orca/OpenCode 完成计划 `docs/superpowers/plans/2026-12-21-cell-first-layout-container.md` 的 Task 1–11 实施，主入口/次级入口、首层 `div` 0 继承几何、步骤条、右键菜单、图层行内编辑、空单元格原行为、i18n 与样式令牌均已落地；未提交 Git。
- 验收报告：`docs/superpowers/verification/2026-12-21-cell-first-layout/REPORT.md`；worker 报告 core 2053、canvas 915、typecheck、table-compat A1–A7、tokens、根 build、verify:i18n、git diff --check 与真实 Chromium 21/21 全绿；修复后截图见同目录 `*-fixed.png`。
- 收敛时未独立重跑全量命令；剩余边界：嵌套表格普通单元格分支仅保留代码未加浏览器用例；临时验收脚本已删除。

### 2026-12-21 09:34 (codex) 单元格首个布局容器原型与进入态命名
- 双击有布局容器的单元格后，用户可见的整体编辑态统一称「嵌套容器编辑区域」；需求与代码中的「独立作用域舞台」「当前作用域」继续作为实现术语和层级名称。
- 完成第 3 轮交互原型与需求文档：`docs/superpowers/prototypes/2026-12-21-cell-first-layout-container.html`、`docs/superpowers/specs/2026-12-21-cell-first-layout-container-requirements.md`。修正表格单元格/布局容器允许多个同级区块（`cell`），仅禁止 `cell` 内部再嵌 `div`/`cell`；真实 Chromium 回归 33/33，700×600 作用域视图无横向溢出，未改业务代码。
- 第 4 轮固化入口主次：方案 1「添加布局容器」为唯一主入口，方案 2「进入格内布局编辑」为次级入口，演示标签不反转按钮样式；取消「添加并进入」快捷项。真实 Chromium 回归 15/15，三种标签下主次与右键菜单标记稳定。
- 第 5 轮明确空单元格保持原有行为：`collectLayerTree` 继续跳过空单元格，整页双击仍打开表达式编辑器；空单元格的格内布局从属性台/右键菜单进入，非空单元格保留图层树双击与行内编辑入口。真实 Chromium 回归 16/16。

### 2026-12-20 15:34 (opencode)
- 属性台字段说明（`.pd-help[data-tip]`）的 JS 固定浮层最大宽度改为不超过属性台宽度，并与属性台水平区间取交集（贴视口右缘时回退到视口边界），长提示不再横向铺满画布；其他区域提示仍按视口宽度。
- 证据：`packages/canvas/src/print-designer.ts`、`packages/canvas/src/shell/__tests__/fixed-layer.spec.ts`；canvas 全量 797/797、canvas typecheck/build 全绿；真实 Chromium 在 1440 与 1024 视口测得提示宽 305px（属性台宽 305px），未超视口。

### 2026-12-20 10:24 (opencode)
- 采样登记表（容器嵌套重构版）动物类别 `animal-groups` 子树按「单元格内容区」定义宽高：分组 75.47、行容器 73.87（= 75.47−2×0.8），区块与复选框去 `autoWidth` 改为定义 14.37×5（保证需求版式 3/5/5/4 列、最长标签「育肥猪」13.70mm 放得下）。
- 关键取舍：行宽若写死 73.87 且 `autoWidth` 关闭，5 项行会按 5 列一行排（14.37 宽）；单元格高 26.7 只容 23.08 分组高度，超出的「奶牛/其他牛/羊」会被 td 裁剪——故 14.37 而非 14.5。
- 证据：`demos/templates/template-sampling-form-nested.json`；`services/render/src/nested-sampling-form.integration.test.ts` 2/2；真实 Chrome 测量 group 75.47×23.08、cell 14.37×5、无裁剪；contract 168/168、core 渲染用例 109/109、table-compat A1–A7 全绿。

### 2026-12-20 08:15 (subq)
- 重新编译 workspace 依赖链（8 包重建）并确认 Vue3 demo 需要重启：file: 软链消费 dist，构建脚本已清掉 `demos/apps/vue3/node_modules/.vite` 预构建缓存，运行中的 dev server 仍持有旧模块图。
- 修复图层面板点击单元格内更深层子元素时整表被绘制成选中态：`renderDesignElement` 根抑制与 `table.ts` `cellOnly` 由「仅单元格」扩展到「表格内任意嵌套选中」，只高亮目标子元素。
- 证据：canvas 全量 784/784（新增 `nested-elements.spec.ts` 复现用例，修复前失败）；`memory:check` 通过。

### 2026-12-19 22:10 (subq)
- 图层 AI 提示词复制补齐表格单元格：单元格中间节点没有 element，原按钮条件直接跳过；现单元格 id 优先、缺 id 回退路径 key，内容含「单元格 (行,列)」与可读路径。复制按钮提示由原生 title 改为 data-tip，`.layer-panel` 接入 JS fixed 浮层并关闭同处 CSS 气泡。
- 按 owner 澄清，「抽屉」实为 Tip：悬停直接展示提示词全文（动作名 + 多行内容），不另做抽屉；`.pd-hover-tip` 加 `white-space: pre-line`，data-tip 与剪贴板共用同一份内容。
- 证据：canvas 783/783、canvas typecheck；`layer-prompt.spec.ts` 新增单元格复制、data-tip 多行内容与真实 shadow 浮层集成用例。

### 2026-12-19 21:50 (codebuddy)
- 新增图层 AI 提示词复制：左栏「图层」选中行行内按钮，复制模板名称 / 图层 ID / 图层名称（嵌套附可读路径），模板名取页面名回退 `document.title`；三语 i18n 与样式派生已补齐。
- 证据：canvas 780/780、core 2022/2022、i18n:check 1000 键、真实 Chrome 点击与剪贴板校验通过；`test:tokens` 仍为存量 17 处基线漂移，本次未新增裸值。

### 2026-12-19 21:30 (codex)
- 修复图层面板点击表格单元格无选中效果：`resolveElementPath` 只解析元素节点，改为新增 core `resolveTableCellPath` 解析以 `cell` 结尾的路径；store 接受单元格路径并同步单格 `tableSelection`；渲染层通过 `selectedTableCell` 抑制父表格 `.selected`、行徽标、列宽手柄及图层父行 active，仅高亮目标单元格。
- 证据：`packages/core/src/designer/element-path.ts:102`、`packages/canvas/src/core/store.ts:342`、`packages/canvas/src/shell/{elements,table,panels}.ts`；core 2022/2022、canvas 774/774、canvas typecheck 与 build 全绿、`npm run test:table-compat` A1–A7 全绿；Chromium 实测 `sampling-form-nested` 的 `category-top-table` 单元格 (1,2)/(1,4) 仅目标 td 2px 蓝框，父表格无 `.selected`/行徽标/列宽手柄，子 `div` 未选中且图层仅单元格行 active。

### 2026-12-18 13:15 (zcode)
- 同步 GitHub 上游：`git fetch upstream` 后将 `upstream/master`(780fb0c) 合并进 `asgard-master`，合并提交 `60d06db`「合并 upstream/master 同步上游 2026-12-18 更新」，无冲突；上游新增 14 个提交（126 文件 +6085/-2066），含 cell 统一容器/htmlDiv、export-xlsx 插件、二维码外观、div/cell 统一布局设计文档。
- 补修上游遗漏的 marketplace 测试断言（`marketplace.json` 新增 export-xlsx 后存量 id 断言未同步），提交 `0da194e`。
- 验证：`npm test` 全量、`npm run test:pagination`（18/18）、`npm run test:table-compat`（A1–A7 全过）、`npm run export:lab`（22/22）全绿；尚未推送 origin。

### 2026-12-18 11:45 (opencode)
- 容器嵌套优化续：流式容器内顺序拖拽（插入线/容器高亮、不写坐标）、跨容器拖拽移动、工具栏下钻缩放跟随三档下拉、绑定清空按钮、下钻样式全部改为设计令牌；`bindingGroup` 无绑定项时不再出空「内容」分组。
- 证据：提交 `df8df61`、`4af1e00`；canvas 758/758、core 2021/2021、contract 166/166、table-compat A1–A7、test:pagination 18/18；Orca 内置浏览器实测下钻/作用域高亮/数据组/循环预览（goods[1]）/缩放 176% 与关闭档 100%。`npm test` 仅存量 `test:tokens` 基线漂移失败（`39b3ee6` 已有同样 17 处）。

### 2026-12-18 11:20 (opencode)
- 容器嵌套与属性操作优化 P1/P2：画布 `div`/`cell` 改为就地层级下钻（单击选当前层、双击下钻、Esc 上行、面包屑、作用域描边/深层淡化、缩放跟随三档配置并恢复）；属性台新增统一容器数据组（作用域/数据源校验/字段示例值/循环预览）与子元素列表（选中/可见性/上下移/移出）；`div` 数据源并入绑定注册表；表格单元格内新建 `div` 限 1 层、存量 2 层契约降 warning；流式容器落点高亮与插入线；store 新增跨容器移动 `moveElementTo` 与 `moveElementToParent`。
- 证据：提交 `4ba7216`、`24e935f`；core 2021/2021、contract 166/166、canvas 756/756、table-compat A1–A7 全绿；计划 `docs/superpowers/plans/2026-12-18-container-nesting-ux.md`。
- 待办：flow 容器画布内顺序拖拽、跨容器拖拽落点、Orca 浏览器实机验收。

## 更早会话

- [2026-12-17 归档](projects/worm-print-platform/sessions/2026-12-17-嵌套作用域P1与统一布局设计.md)：嵌套作用域 P1 交互收敛、div/cell 统一布局设计文档（2 条）。
- [2026-12-16 归档](projects/worm-print-platform/sessions/2026-12-16-区块与导出修复.md)：区块小画布与嵌套编辑、静态区块拖动、PDF 导出字体、export-xlsx 接入 demo（6 条）。
- [2026-12-15 归档](projects/worm-print-platform/sessions/2026-12-15-初始化与嵌套布局修复.md)：初始化代码索引与项目记忆体系、export:lab 全绿、PDF/OFD 字体补齐、嵌套布局修复与采样登记表 PDF 对齐（6 条）。
