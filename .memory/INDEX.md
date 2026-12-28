# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-08）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

### 2026-12-28 17:35 (workbuddy) 规则页签顶部新增「页面规则」独立分组（页面级规则可视化配置）
- 按用户选择在 `packages/canvas/src/shell/rules-tab.ts` 的 `renderRulesTab` 顶部插入 `renderPageRuleGroup`（`.rule-group-page`，默认折叠，整页作用域不渲染）；`rule-defaults.ts` 新增 `page` 作用域与页面目标 `pageBackground`、`watermark.color|text|visible|opacity`（多页模板额外开放整页 `visible`，与 `data-binder.ts` 的 `applyPagePatch` / `multi-template.ts` 的 `isPageTemplateVisible` 对齐），页面预设 `pageBg/watermark/hidePage`，写回 `store.updateTemplateData({ rules })`（多页仅写当前页 `pages[i].rules`）。
- `dynamic-editor.ts` 页面级规则不套用元素分页后视觉白名单；`core/src/designer/types.ts` 的 `TemplateData` 补 `rules/visible/dynamic`；三语补 `propertyPanel.rulesPageGroup/rulesCodePage`、`dynamicEditor.pageRulesTitle`、5 个页面属性键与 3 个页面预设键，`locale-keys.json` 重建；`rules-tab.spec.ts` 新增 3 条页面规则用例并更新分组计数。验证：canvas 116 文件 1041 测试、typecheck、build、verify:i18n、test:tokens 与真实 Chromium（规则页签顶部 Page Rules 展开/新增写回 `templateData.rules`，无页面错误）全过。

### 2026-12-28 17:00 (workbuddy) 属性台规则页签升级为按元素分组全量折叠面板与画布双向同步
- `rules-tab.ts` 改为收集当前页/作用域全部元素（含嵌套子元素、表格行/单元格规则子目标）按元素分组折叠展示，默认全折叠、画布选中元素分组自动高亮展开并滚动定位；点击 `[data-rule-select]` 同步画布选区（顶层 `selectOne`、嵌套 `setNestedSelection`、行/格 `tableSelection`）。`dynamic-editor.ts` 增 `groupKey/targetKey/selectedRuleIndex/onSelectRule`，三语补 `propertyPanel.rulesSelectRule`，样式在 `core/src/styles/designer.css` 派生；验证 canvas 116 文件 1038 测试、typecheck、build、verify:i18n、test:tokens 与真实 Chromium 亮暗主题双向同步全过。

### 2026-12-28 15:20 (workbuddy) 以 Vue3 demo 为基准清理测试验证类示例并同步自动演示核对
- 从 `demos/apps/vue3/src/templates.js` 删除 6 个纯测试/验证类示例：`pagination-edge`、`text-wrap-follow`、`image-base64`、`font-test`、`unified-font-pagination`、`chart-label-demo`（29→23 个，另加图表库 1 个）；`npm run samples:demos` 同步四宿主同 MD5（8367b32c）。
- 清理空「字体」分组（四宿主 GROUPS）与 `demo-fonts.js` 的 `FontMissing Demo` 族名；自动演示 `AUTO_SHOW_STEPS` 21 步与 21 条配音引用的 10 个示例全部保留，无需删步或改配音，`verify-auto-show.mjs` 47/47 通过、`auto-show-steps.test.mjs` + `generate-auto-show-voice.test.mjs` 全绿；`demos/templates/` 17 份契约/验收模板未动。
- 证据：`demos/apps/vue3/src/templates.js`、`demos/apps/vue3/src/auto-show/steps.js`、`demos/apps/vue3/scripts/auto-show-steps.test.mjs`、`node demos/scripts/verify-auto-show.mjs http://localhost:9331/`。

### 2026-12-28 08:43 (codex) AGENTS.md 固化发布前 designer 门禁规范
- 新增「发布前全量门禁铁律（强制）」：正式发版必须执行 `npm run test:table-compat -- --suite=all`（A1–A7 + 真实 Chromium D1–D4），发布验收报告与 GitHub Release 正文附命令、退出码、`PASS 22 / FAIL 0 / SKIP 0`、D1–D4/A1–A7 汇总与报告路径；v1.7.1 后下一次发版基线必须包含 `fdb8682` 与 `77dce51`。

### 2026-12-28 08:28 (codex) 下次发版基线与 designer 门禁证据要求
- 用户明确要求：v1.7.1 后的下一次正式发版必须基于包含 `fdb8682a3e64087c283048d58656f24edc245b1d`（designer D1/D2/D4 修复）与 `77dce51fac0cc20ac3f54664e569720e19da92d8`（designer 纳入全量门禁）的 `master`，并在发布验收报告与 GitHub Release 正文附 `npm run test:table-compat -- --suite=all` 的退出码、PASS 22 / FAIL 0 / SKIP 0、D1–D4 与 A1–A7 汇总及本次报告路径。

### 2026-12-28 08:16 (codebuddy) 将 designer 套件纳入发布前全量门禁
- 发布前门禁统一改为 `npm run test:table-compat -- --suite=all`（table 档 A1–A7 + 设计师档 D1–D4，依赖 `npm run build` 生成的 canvas dist），默认 `npm run test:table-compat` 保留开发期 table 档快速自测语义；D1–D4 不再只是改动命中时的可选补充验证。
- 同步真源：`.agents/skills/worm-print-acceptance/SKILL.md`（§0.1/§1，metadata 0.3.1）、`.agents/skills/releasing-official-version/SKILL.md`（Step 2/Quick Reference）、`testing/plans/table-compat.md`、`testing/harnesses/table-compat/README.md`、`testing/README.md`；全门禁重跑全绿，不升版本、不动标签、不发布。

### 2026-12-28 08:10 (codebuddy) 修复 table-compat 设计师档 D1/D2/D4 断言
- 根因均为过时断言而非产品回归：D1 沿用「单次 mousedown 深层节点即写 nestedSelection」的旧假设，与现行就地层级模型（未进作用域钳制到顶层容器、逐层双击进入作用域后才可选中内部子元素）冲突；D2/D4 沿用旧模板结构（8 与 3/2/6），而真源 `template-loop-page-multi.json` 为 `ex-loop-grid → ex-loop-cell → 2 子元素` + `ex-layout-tags` 6 子元素 = 9，`template-container-multipage.json` 第 2 页为 `mp-list-loop → mp-list-cell → 2 子元素` = 3/3/6。
- `testing/harnesses/table-compat/src/designer.mjs` 将 D1 改为覆盖钳制/逐层下钻/根祖先保持选中/mm 写回与撤销，D2/D4 按真源逐条核对路径集合与数量；同步 `testing/plans/table-compat.md` 新增 D1–D4 设计师档判据与 harness README。验收：`build canvas`、`--suite=designer`、`npm run test:table-compat`、`--suite=all`、`git diff --check` 均 EXIT=0；不升版本、不动标签。

### 2026-12-27 22:05 (codebuddy) v1.7.1 正式发版完成（双机分工）
- 版本载体第一方 1.7.0→1.7.1 对齐（跳过 base64-js / es-module-lexer / resedit 第三方同号），发布提交 `53377dd`、附注标签 `v1.7.1`（对象 `62c4cd2`、peeled `53377dd`）；5 个插件标签对齐发布提交并通过 `verify-marketplace-release --require-tags`；GitHub/Gitee 双端 master 与标签 SHA 一致。
- 全量门禁全绿：build / npm test / test:pagination / export:lab（22/22）/ ofd:lab（17/17）/ verify:i18n / test:table-compat（A1–A7，按 `0322e45` 匿名化模板更新 `sampling-form.html` 基线并证明除文案外逐字一致）；补充全路径浏览器验收 80/80；七包 dry-run 与 CI 发布（`publish-npm.yml` 52117933580 干跑、52118147955 正式、`deploy-pages.yml` 52118465769、`create-gitee-release.yml` 52118490839）全成功，registry 七包 1.7.1 带 cache-buster 复核可见。
- 六件客户端安装包：本机 mac/win 三件（npmmirror 镜像）、133-server Linux 三件（原生 env.sh，HTTP 回传逐件 SHA256 一致），`SHA256SUMS-v1.7.1.txt` 与六件串行上传 Release 且逐件 `state=uploaded`；README 下载链接提交 `92b14f4` 双推，README 14 处更新到 v1.7.1。可选 `--suite=designer` 套件 3 项旧预期失败（D1/D2/D4），非发布门禁。

### 2026-12-27 21:14 (codebuddy) 属性台规则独立页签与页签超宽滚动
- 按 `docs/superpowers/specs/2026-12-27-property-panel-rules-tab-requirements.md` 落地：属性台页签收敛为「元素|规则|页面」（插件首位「自定义」、作用域隐藏「页面」），条件规则 `rules` 从元素高级设置与表格行/单元格迁入独立「规则」页签，复用 `renderVisualRulesEditor` 与 store 写回路径；新增 `rules-tab.ts`、`locked-controls.ts`、`rules-tab.spec.ts`，清理 `ad-logic` 搜索登记与三语 i18n，更新 `docs/guide/12-logic-engine.md`。
- 用户选定页签超宽时允许横向滚动：`.pd-tab-bar` `overflow-x: auto` + `.pd-tab` `flex: 1 1 0; min-width: max-content`，默认等分、超宽滚动不截断；同步规格 3.1/8.1/8.10。验证：canvas 116 文件 1042 测试、core 164 文件 2193 测试、verify:i18n、tokens 与真实 Chromium 三语布局全过。

### 2026-12-27 19:57 (codebuddy) 回复并关闭打印机探活相关远端 Issue
- 中文回复并关闭 GitHub Issue #9（`worm-longliu/worm-print-platform#9`）与 Gitee Issue `IL6DW1`（`liulong_oschina/worm-print-platform`）；评论说明 `PrinterProbe` 共用、Windows CIM + TCP / macOS-Linux CUPS IPP `0x4002` + 网络 URI TCP、1500ms/800ms 预算与 `unknown` 放行、`PRINTER_OFFLINE` 统一文案、渲染前拦截与历史记录、319 测试/typecheck/build 验证及真机验收待办，并列出 `4c7d105`/`ef5041a`/`937b525`/`39c7654`/`11a6610`/`8dafd92`。
- 验证：GitHub `state=CLOSED`、评论 `8119722390` 存在；Gitee 评论 API `HTTP 201`（id `53368223`）、PATCH `HTTP 200`（`state=closed`）、closed 列表与评论列表均确认；未改代码、未推送。

### 2026-12-27 19:33 (codebuddy) 打印机探活评审修复
- 修正 `printer-probe.ts`：CUPS 无明确 offline 原因但 `acceptingJobs === false` 判 `error`（`cups-not-accepting-jobs`）；Windows WMI 三个状态字段按真实枚举映射，弃用 winspool 位运算（避免 `PrinterState=11` 误判 offline、`12` 误判 error）。
- 修正 README 的 CUPS-Get-Printers(`0x4002`) 与计划文档的状态码/枚举说明、State80 用例改为 State8；补独立单测覆盖 acceptingJobs 与枚举边界。验证：client test/typecheck/build、diff-check、memory:check 全过。

### 2026-12-27 19:28 (codebuddy) 桌面客户端打印机探活
- 按 `docs/superpowers/plans/2026-12-27-printer-liveness.md` 分 5 个 TDD Task 落地（提交 `4c7d105`/`ef5041a`/`937b525`/`39c7654` + 设置页/文档），未推送远端。
- `printer-probe.ts` + `cups-ipp.ts`：Windows 固定 PowerShell 查 CIM、macOS/Linux 走 CUPS IPP 二进制解析与网络 URI TCP 探测、`dnssd://` 用 `ippfind`；预算 1500ms/800ms，仅明确 offline 拦截并回 `PRINTER_OFFLINE`（`打印机未连接：<名称>`），其余降级 `unknown` 放行。
- `PrinterService.list` 一次探活合并；`PrintEngine.runJob` 渲染前探活并写 `JobRecord.probe`；设置页新增「探活」列、`describePrintFailure` 统一离线文案。验证：client typecheck/317 测试/三环境 build、`memory:check` 全过。

### 2026-12-27 18:34 (codex) 表格单元格单击选区切换修复
- 根因：整页单击单元格内嵌套子元素会把 `nestedSelection` 设为所属单元格；`packages/canvas/src/shell/table.ts` 的 `onCellMouseDown` 只要发现 `nestedSelection` 末步是 `cell` 就整体早退，导致同表其他单元格单击被吞，只能双击弹出表达式编辑器（`dblEditCell` 的 `selectOne` 清空 `nestedSelection`）后才能选中。
- 修复：将该守卫收窄为仅在点击坐标仍是 `nestedSelection` 末步同一单元格时返回，其余单元格照常走 `applySelection`；`packages/canvas/src/__tests__/scope-cell-entry.spec.ts` 补同格空白保持 cell-only、单击同表普通单元格首击切换选区的回归测试。
- 验证：`packages/canvas` 全量 115 文件 1023 测试、typecheck、build 通过。

### 2026-12-27 18:13 (design-feedback) 属性台「子元素」分组移到「内容」下方并改为按需显示
- 按设计反馈：容器「子元素」分组仅当容器实际有 ≥1 个子元素时渲染，空容器整组隐藏（含作用域进入占位），移除“暂无子元素”空态；容器组挂载点从「边框与背景」之后移到「内容」正下方。改动于 `packages/canvas/src/shell/container-props.ts`、`packages/canvas/src/shell/property-panel.ts`。
- 清理 `containerProps.childrenEmpty` 三语键（`packages/core/src/i18n`，`gen-locale-keys.mjs` 重生成 `locale-keys.json`）与 `.container-child-empty` 样式（改 `packages/core/src/styles/designer.css` 后 `npm run styles -w @worm-print-platform/canvas` 派生）；`container-props.spec.ts` 补空容器隐藏、内容后置顺序、作用域空子容器无进入占位 3 条测试。
- 验证：canvas 全量 115 文件 1020 测试、typecheck、design-tokens、core i18n 46 测试通过；Chromium 实测 `localhost:9331/sampling-form-nested/` 作用域选中 `animal-groups` 时属性台顺序为 内容 → 子元素 → 位置与尺寸…，`子元素` 占位紧随「内容」。

### 2026-12-27 15:10 (design[1m]) 属性台「子元素」区布局与状态样式补齐
- 属性台子元素列表此前没有任何共享样式（`.container-child-*`、`.pd-icon-btn` 在 `designer.css` 无规则），304px 属性台内名称与类型粘连、四个操作按钮裸露挤压；现补齐结构栈：行内类型图标（与图层树同源 `getElementLayerIcon`）+ 名称省略（`title` 保留全文）+ 可选类型微标（名称已是类型译名时不重复）+ 可见性/上移/下移/移出四个图标按钮；隐藏态用 `EyeOff` 图标 + 删除线 + 弱化，空态与作用域锁定占位用虚线卡片，键盘 `:has(:focus-visible)` 高亮整行。
- 图标 `EyeOff`、`X` 加入 `icon-manifest.json` 后由 `npm run build -w @worm-print-platform/canvas` 派生；样式只消费语义令牌与内部刻度，实测 280px 分组内行宽 254px、无横向溢出。
- 证据：`packages/canvas/src/shell/container-props.ts`、`packages/core/src/styles/designer.css`（末尾「属性台『子元素』区」段）、`packages/core/src/styles/icon-manifest.json`；`node scripts/check-design-tokens.mjs` 通过；canvas 全量 1016/1016、`container-props.spec.ts` + `scope-panel.spec.ts` 22/22；真实 Chromium 1440×900 在 `localhost:9331/sampling-form-nested/` 验收悬浮、键盘焦点、隐藏、长名称省略、空态、暗色、表格单元格子元素与作用域锁定占位。

### 2026-12-26 08:02 (workbuddy) 数据源表达式全路径与数值 Key 实施完成
- 分支 `feat/datasource-fullpath-expression` 落地：core 新增 `path.ts`（编译 [n] 下标、双上下文求值、不可变结构共享补丁）与 `path-index.ts`（全路径+数值 Key 候选、上限防膨胀）；弹窗与三类元素数据源入口统一表达式弹框；模板级 `dataSourceVersion: 2` 实现历史兼容与新规严格校验。裁决记录见 `docs/superpowers/specs/2026-12-26-datasource-fullpath-decisions.md`。
- 全量验收通过：`npm test`、`test:pagination`、`test:table-compat`、`verify:i18n`；内置浏览器两轮全模板 87/87（相对路径）与 80/80（完整路径+数值 Key）全 PASS；新增 `demos/scripts/verify-fullpath-scenarios.mjs`。分支已提交待人工复测合入。

### 2026-12-25 22:05 (workbuddy) 数据源表达式化需求原型记录落盘
- 新建 `docs/superpowers/specs/2026-12-25-datasource-expression-fullpath-requirements.md`：R1 三类元素数据源统一表达式确认、R2 数组分组显示数值 Key、R3 表达式弹窗字段全是全路径、R4 兼容历史模板且新模板按新规执行；含处方 `groups → lines` 两层数组交互原型、验收标准与开放问题，不限定技术方案，供其他 Agent 独立求解。
- 用户已确认「全路径」落点为表达式弹窗字段选择，并要求支持多层嵌套与数组嵌套数组；未提交 Git。

### 2026-12-25 11:45 (openclaw) table-compat 补齐 A7 真源与测试规则迁出 AGENTS.md
- `testing/plans/table-compat.md` 补入 A7 三个真实模板样例与判据、准出与追溯；`AGENTS.md` 去掉 A1–A6 硬编码；`npm run test:table-compat` 全 PASS（含 3 条 A7）。
- 删除 `AGENTS.md`「验收清单」整节，验收收口到 `.agents/skills/worm-print-acceptance/SKILL.md`（新增发布前全量门禁 `build` / `npm test` / `test:pagination` / `export:lab` / `ofd:lab` / `test:table-compat` / `verify:i18n`），由 `releasing-official-version` 发布前强制加载；开发期不再强制测试矩阵。同步更新 `testing/README.md`、`pdf-ofd-export.md`、`export-lab` 说明与活跃 spec/plan 引用。
- 评审校验后补齐门禁缺项 `ofd:lab`、统一「判据真源=plans / 门禁真源=acceptance 技能」口径、更新 export-lab 基线至 2026-12-24 22/22 PASS。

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

## 更早会话

- 2026-12-22（2 条）：逻辑引擎场景预设与属性台交互、动态规则引擎四轮委托测试与综合报告 → `sessions/2026-12-22-逻辑引擎场景预设与属性台交互.md`
- 2026-12-21（3 条）：单元格首个布局容器实施与验收、交互原型与「嵌套容器编辑区域」命名、容器内容整体对齐经 OpenCode 实施与独立复核 → `sessions/2026-12-21-早期会话.md`
- 2026-12-20（3 条）：属性台提示浮层宽度限幅、采样登记表动物类别单元格口径、图层嵌套选中高亮修复 → `sessions/2026-12-20-早期会话.md`
- 2026-12-19（3 条）：图层 AI 提示词复制补齐表格单元格与 Tip 口径、单元格选中高亮 → `sessions/2026-12-19-早期会话.md`
- 2026-12-18（2 条）：容器嵌套下钻/属性台统一容器组与子元素列表、流式容器拖拽与跨容器移动 → `sessions/2026-12-18-早期会话.md`
- 2026-12-17（2 条）：嵌套作用域 P1 交互收敛、div/cell 统一布局设计 21 项决策 → `sessions/2026-12-17-早期会话.md`
- 2026-12-16（6 条）：区块小画布浮层、嵌套选中与拖拽、Vue3 demo 字体容错、export-xlsx 接入 → `sessions/2026-12-16-早期会话.md`
- 2026-12-15（6 条）：记忆体系初始化、代码索引、嵌套布局修复、采样登记表 PDF 对齐、PDF 导出字体、export:lab 全矩阵 → `sessions/2026-12-15-早期会话.md`
