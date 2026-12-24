# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-08）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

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

### 2026-12-22 23:25 (opencode) 动态规则引擎四轮委托测试与综合报告
- 经 Orca 委托 OpenCode worker（共享 run `run_6a7d71a4c2df`）完成 4 轮测试：R1 基线 39 用例全绿；R2 单元对抗 41 组/373 断言；R3 集成既有 269 + 探针 18；R4 可用性契约 25 项 + 预设 31 项。每轮由主代理独立验收，未改源码，`git status` 始终干净。
- 汇总 7 条 BUG 级问题：对象等值退化为 String() 误判、in/notIn 非数组双 false、表格 visible 绕过校验、extraAllowedKeys 屏蔽插件键、a[i] 下标不求值、缺 measuredRowHeights 整表静默消失、表格「+ 自定义」默认隐藏整表；安全面未发现原型污染或表达式逃逸。
- 报告：`.superpowers/sdd/dynamic-rules-testing/final-test-report.md` 与 `final-improvement-report.md`（P0 3 / P1 16 / P2 21；单人使用专项 8 条；实施批次 B1–B4）。该目录 git-ignored，是否归档 docs/ 待用户确认。
- 证据链：同目录 `round-1..4-report.md`；`packages/core/src/render/dynamic-rules.ts:360-366,488,504`；`packages/core/src/render/pagination-engine.ts:1146,1168`；`packages/contract/src/schema/element.ts:7-8`。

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

### 2026-12-18 11:45 (opencode)
- 容器嵌套优化续：流式容器内顺序拖拽（插入线/容器高亮、不写坐标）、跨容器拖拽移动、工具栏下钻缩放跟随三档下拉、绑定清空按钮、下钻样式全部改为设计令牌；`bindingGroup` 无绑定项时不再出空「内容」分组。
- 证据：提交 `df8df61`、`4af1e00`；canvas 758/758、core 2021/2021、contract 166/166、table-compat A1–A7、test:pagination 18/18；Orca 内置浏览器实测下钻/作用域高亮/数据组/循环预览（goods[1]）/缩放 176% 与关闭档 100%。`npm test` 仅存量 `test:tokens` 基线漂移失败（`39b3ee6` 已有同样 17 处）。

### 2026-12-18 11:20 (opencode)
- 容器嵌套与属性操作优化 P1/P2：画布 `div`/`cell` 改为就地层级下钻（单击选当前层、双击下钻、Esc 上行、面包屑、作用域描边/深层淡化、缩放跟随三档配置并恢复）；属性台新增统一容器数据组（作用域/数据源校验/字段示例值/循环预览）与子元素列表（选中/可见性/上下移/移出）；`div` 数据源并入绑定注册表；表格单元格内新建 `div` 限 1 层、存量 2 层契约降 warning；流式容器落点高亮与插入线；store 新增跨容器移动 `moveElementTo` 与 `moveElementToParent`。
- 证据：提交 `4ba7216`、`24e935f`；core 2021/2021、contract 166/166、canvas 756/756、table-compat A1–A7 全绿；计划 `docs/superpowers/plans/2026-12-18-container-nesting-ux.md`。
- 待办：flow 容器画布内顺序拖拽、跨容器拖拽落点、Orca 浏览器实机验收。

### 2026-12-17 22:30 (opencode)
- 完成嵌套作用域 P1 交互收敛并分两次提交：`0af9ee8`（P0 基线：嵌套子布局编辑与单元格画布浮层）、`3942c85`（P1：属性台作用域横幅/返回、Esc 逐级上行、Enter 下钻、Tab 同层轮换、Backspace 双语义、图层树自动展开与 data-layer-current、关闭恢复选中与焦点）。
- 决策：属性台保留右侧复用现有实现；Q2–Q4 取推荐默认（同层多选保留、关闭恢复原选中、旋转视角暂缓）。设计稿 `docs/superpowers/specs/2026-12-17-layer-dblclick-sub-layout-design.md`，计划 `docs/superpowers/plans/2026-12-17-nested-scope-p1-interaction.md`。
- 证据：`nested-scope.spec.ts` 8/8、canvas 全量 728/728、canvas typecheck 与 build 全绿；P1 未动分页/PDF/表格容器链路，无需强制回归。
- Ruling：`goUpScope` 补 cell 分支（从单元格作用域先回选择面板）；焦点恢复测试改用作用域无关的工具栏按钮（属性台结构随作用域变化，结构路径无法跨关闭存活）。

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


## 更早会话

- 2026-12-15（6 条）：记忆体系初始化、代码索引、嵌套布局修复、采样登记表 PDF 对齐、PDF 导出字体、export:lab 全矩阵 → `sessions/2026-12-15-早期会话.md`
