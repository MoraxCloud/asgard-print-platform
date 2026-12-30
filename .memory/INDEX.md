# 记忆索引

> **结构约束（后续会话须遵守）**
> 1. 本文件 ≤120 行：只保留最近 7 天（当前 ≥2026-12-23）的会话级摘要行，逐字照写。
> 2. 更早条目整段逐字下沉到 `.memory/projects/worm-print-platform/sessions/<日期>-<主题>.md`，本文件只留「一行指针 + 一句钩子」；下沉不改写原文，也不得摘要压缩。
> 3. 本文件超 120 行或超 Read 上限时，把最旧的一天继续下沉，不要删内容、不要精简正文。
> 4. `decisions.md` / `pitfalls.md` 变大后整本不可 Read，一律经同目录 `*-INDEX.md` 的行偏移定位后用 `Read(offset,limit)` 或 `sed -n 'A,Bp'` 取段；正文只追加、不删除。
> 5. 检索优先：先跑 `node scripts/memory.mjs search "<关键词>"` 拿片段与真实行号，再按坐标取段，不要凭记忆中的旧行号整本读大文件。

## 最近 7 天

### 2026-12-30 15:27 (antigravity)
- 同步 GitHub 上游：`git fetch upstream` 将 `upstream/master` 从 `985e3f7` 更新到 `a0ec3a7`（7 个提交，无 `package.json`/`package-lock.json` 依赖变化，无新发版 tag），合并进 `asgard-master`，合并提交 `bcce8b7`「chore: 合并 upstream/master 同步上游 2026-12-30 下午更新」。本地 `.gitignore` 与 `getting-started.ts` 去品牌定制完整保留。
- 冲突解决：git 自动将上游对 `sessions/2026-12-{15,17,18}-早期会话.md` 的路径更新合入本地对应命名归档；`.memory/INDEX.md` 保留双方 `2026-12-30` 条目、采用上游更新后的 `docs/superpowers/` 路径、保持 `2026-12-25` 下沉指针（同步更新 `sessions/2026-12-25-上游同步与处方循环示例.md` 路径），`.memory/` 文本内无残留旧死链。
- 上游主要变化：Superpowers 产物规范与历史归并（`dcd7fce`/`27ef72f`/`53ec886`）；PR #12 `feat(table)` 按值合并支持同值仅首行显示（保留边框）模式（`f513692`/`27efea5`）；PR #13 `fix` 桌面客户端模板预览改用离屏 CDP 整页截图并补齐阶段错误日志（`3051dae`/`a0ec3a7`）。
- 验证全绿（退出码 0，工作区干净）：`npm run build`（16 包，1277 键）；`npm test`（core 167/2240、canvas 120/1103、contract 16/206、client 37/357、render 22/98 等全部工作区 + tokens 6 / chain 12 / memory 13）；`npm run test:pagination`（core 10/270 + render 6/18）；`npm run test:table-compat -- --suite=all`（PASS 22 / FAIL 0 / SKIP 0，报告 `table-compat-20261230-152621.md`）；`npm run export:lab`（22/22，异常 0 条，报告 `report-2026-12-30.md`）；`npm run verify:i18n`（1277 键）；`npm run skills:sync:check` 全一致；Python 模板脚本 12/12 OK；尚未推送 origin（待用户批准）。

### 2026-12-30 (opencode) AGENTS.md 新增 Superpowers 产物规范与初始化提示词存档
- `AGENTS.md` 新增「九、Superpowers 产物规范（强制）」：产物统一落 `docs/superpowers/YYYY-MM-DD-<feature>/`、固定命名、SDD workspace 规则、7 天保留归档，并指向新建的 `docs/superpowers/superpowers-plugin-init-prompt.md` 作为插件更新后重新规定产物落点的提示词。
- 完成全仓产物位置调整：`specs/`、`plans/`、`verification/`、`prototypes/` 归并进 `docs/superpowers/YYYY-MM-DD-<feature>/`（超期移入 `history/`），`.superpowers/sdd/` 过程件迁入对应历史功能目录，全仓旧路径引用同步更新；`superpowers_doc_output.py check` 通过。

### 2026-12-30 11:10 (antigravity)
- 同步 GitHub 上游：`git fetch upstream --tags` 将 `upstream/master` 从 `c168feb` 更新到 `985e3f7`（53 个提交，354 文件 +34598/-10074，新标签 `v1.7.1`/`plugins/echarts/v1.7.1`；5 个旧插件 tag 因远端移动未覆盖本地），合并进 `asgard-master`，合并提交 `3b0b2fb`「合并 upstream/master 同步上游 2026-12-30 更新」。无新增第三方依赖；本地 `getting-started.ts` 去品牌定制完整保留。
- 冲突解决：`.gitignore` 保留双方规则（本地 `.idea/**`、`**/.mimosa/**`、`testing/**` + 上游 `.workbuddy-ai/`、`/generated-images/`）；`.memory/INDEX.md` 按时间整理并更新基准为 `≥2026-12-23`，删除上游重复归档 `sessions/2026-12-17-早期会话.md`、`2026-12-18-早期会话.md`，抢救本地 12-22（`13:15`）与 12-24（`11:10`）同步记录并入对应日期归档，将 `2026-12-25` 整天 4 条逐字下沉至 `sessions/2026-12-25-上游同步与处方循环示例.md`。
- 上游主要变化：v1.7.1 正式发版；数据源表达式全路径与数值 Key（`dataSourceVersion: 2`）；设计器工作台布局重构与表格简化规则、属性台子元素按需显示与规则独立页签、页面级关键元素可见性（`NO_PRINTABLE_PAGE`）、图层稳定编号 `layerNo`、内置模板导入导出 API/工具栏按钮、表格属性面板插入行列（IL5F7V）；桌面客户端跨平台打印机探活；`table-compat` 设计师档 D1–D4 修复并纳入发布前全量门禁。
- 验证全绿（退出码 0，工作区干净）：`npm run build`（16 包）；`npm test`（core 167/2232、canvas 120/1102、client 37/321、render 22/98 等全部工作区 + tokens 6 / chain 12 / memory 13）；`npm run test:pagination`（core 10/267 + render 6/18）；`npm run test:table-compat -- --suite=all`（D1–D4 + A1–A7 共 22 项 PASS，报告 `table-compat-20261230-110903.md`）；`npm run export:lab`（22/22，报告 `report-2026-12-30.md`）；`npm run verify:i18n`（1272 键）；`npm run test:demos`（23/23）；`npm run skills:sync:check` 全一致。
- 尚未推送 origin（按推送授权规则等待用户批准）。

### 2026-12-29 15:45 (codex) Gitee Issue IL5F7V 表格属性面板插入行列实施与验收
- 设计文档 `docs/superpowers/2026-12-29-table-props-insert-row-col/2026-12-29-table-props-insert-row-col-design.md` 与实施计划 `docs/superpowers/2026-12-29-table-props-insert-row-col/2026-12-29-table-props-insert-row-col-plan.md` 落盘（17 项全部完成）；core 新增 `planTableInsert`（`packages/core/src/designer/utils/table-matrix.ts`），canvas 新增共用执行器 `applyTableInsert`（`packages/canvas/src/shell/table-actions.ts`），属性面板新增 `table-structure`「行与列」分组并接入搜索、三语文案与帮助文档，右键四个插入动作复用同一执行器。
- 验证：`npm test`（core 167 文件 2232、canvas 120 文件 1102 等全通过）、`npm run verify:i18n`（14/14）、`npm run test:table-compat -- --suite=designer`（D1–D4 PASS，报告 `testing/harnesses/table-compat/reports/table-compat-20261229-153906.md`）、`npm run build`、`git diff --check` 均退出码 0；提交 `565a03d`。
- Gitee 验收已回复（评论 id 53441793，HTTP 201）并关闭 Issue（PATCH HTTP 200，state=closed；关闭列表与评论列表均确认）；当前 `master` 为 `d405651` 并已推送 Gitee / GitHub 双远端。

### 2026-12-29 11:55 (codex) Gitee Issue IL6SPA 验收关闭
- 复核图层稳定编号实现（`8b3013a`、`ef04f0e`、`cc2565a`、`942b7ed`）在当前 `master`（`380e26b`）：定向 5 文件 77/77、canvas 全量 119 文件 1081/1081、`verify:i18n` 通过；回复 Gitee IL6SPA 验收结果（评论 id 53434169）并关闭 Issue（state=closed）；`tasks.md` 删除已关闭项，剩余 9 条未关闭 Issue。

### 2026-12-29 10:18 (workbuddy) 页面级关键元素显隐规则（Issue IL6DW0）
- core 新增 `print/page-visibility.ts` 两阶段求值（物理页过滤/重排页码/保留表格切片与续页表头），设计器规则页签「页面规则」新增关键元素多选区块（and/or 缺失、示例与 JSON 预览、写入/撤销、不覆盖手工规则），contract 与 `validate_template.py` 补页面 schema/白名单；零可见页抛 `NO_PRINTABLE_PAGE`（服务端 422、客户端历史/协议同码、MCP 文案）；core 2209、canvas 1061、contract 205、mcp 111、client 35 与 Python 11 测试通过；Gitee Issue IL6DW0 已回复并关闭（评论 id 53430681）。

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
- 按 `docs/superpowers/2026-12-27-property-panel-rules-tab/2026-12-27-property-panel-rules-tab-requirements.md` 落地：属性台页签收敛为「元素|规则|页面」（插件首位「自定义」、作用域隐藏「页面」），条件规则 `rules` 从元素高级设置与表格行/单元格迁入独立「规则」页签，复用 `renderVisualRulesEditor` 与 store 写回路径；新增 `rules-tab.ts`、`locked-controls.ts`、`rules-tab.spec.ts`，清理 `ad-logic` 搜索登记与三语 i18n，更新 `docs/guide/12-logic-engine.md`。
- 用户选定页签超宽时允许横向滚动：`.pd-tab-bar` `overflow-x: auto` + `.pd-tab` `flex: 1 1 0; min-width: max-content`，默认等分、超宽滚动不截断；同步规格 3.1/8.1/8.10。验证：canvas 116 文件 1042 测试、core 164 文件 2193 测试、verify:i18n、tokens 与真实 Chromium 三语布局全过。

### 2026-12-27 19:57 (codebuddy) 回复并关闭打印机探活相关远端 Issue
- 中文回复并关闭 GitHub Issue #9（`worm-longliu/worm-print-platform#9`）与 Gitee Issue `IL6DW1`（`liulong_oschina/worm-print-platform`）；评论说明 `PrinterProbe` 共用、Windows CIM + TCP / macOS-Linux CUPS IPP `0x4002` + 网络 URI TCP、1500ms/800ms 预算与 `unknown` 放行、`PRINTER_OFFLINE` 统一文案、渲染前拦截与历史记录、319 测试/typecheck/build 验证及真机验收待办，并列出 `4c7d105`/`ef5041a`/`937b525`/`39c7654`/`11a6610`/`8dafd92`。
- 验证：GitHub `state=CLOSED`、评论 `8119722390` 存在；Gitee 评论 API `HTTP 201`（id `53368223`）、PATCH `HTTP 200`（`state=closed`）、closed 列表与评论列表均确认；未改代码、未推送。

### 2026-12-27 19:33 (codebuddy) 打印机探活评审修复
- 修正 `printer-probe.ts`：CUPS 无明确 offline 原因但 `acceptingJobs === false` 判 `error`（`cups-not-accepting-jobs`）；Windows WMI 三个状态字段按真实枚举映射，弃用 winspool 位运算（避免 `PrinterState=11` 误判 offline、`12` 误判 error）。
- 修正 README 的 CUPS-Get-Printers(`0x4002`) 与计划文档的状态码/枚举说明、State80 用例改为 State8；补独立单测覆盖 acceptingJobs 与枚举边界。验证：client test/typecheck/build、diff-check、memory:check 全过。

### 2026-12-27 19:28 (codebuddy) 桌面客户端打印机探活
- 按 `docs/superpowers/2026-12-27-printer-liveness/2026-12-27-printer-liveness-plan.md` 分 5 个 TDD Task 落地（提交 `4c7d105`/`ef5041a`/`937b525`/`39c7654` + 设置页/文档），未推送远端。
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
- 分支 `feat/datasource-fullpath-expression` 落地：core 新增 `path.ts`（编译 [n] 下标、双上下文求值、不可变结构共享补丁）与 `path-index.ts`（全路径+数值 Key 候选、上限防膨胀）；弹窗与三类元素数据源入口统一表达式弹框；模板级 `dataSourceVersion: 2` 实现历史兼容与新规严格校验。裁决记录见 `docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-26-datasource-fullpath-decisions.md`。
- 全量验收通过：`npm test`、`test:pagination`、`test:table-compat`、`verify:i18n`；内置浏览器两轮全模板 87/87（相对路径）与 80/80（完整路径+数值 Key）全 PASS；新增 `demos/scripts/verify-fullpath-scenarios.mjs`。分支已提交待人工复测合入。

## 更早会话

- [2026-12-25 归档](projects/worm-print-platform/sessions/2026-12-25-上游同步与处方循环示例.md)：静默打印 duplexMode 与 2026-12-25 上游同步（2 条）、数据源表达式全路径原型、table-compat A7 真源与验收收口（共 4 条）。
- [2026-12-24 归档](projects/worm-print-platform/sessions/2026-12-24-发版与GVP.md)：v1.7.0 正式发版完成、1.7.0 发版准备与 133-server 双机分工、GVP 改造评估、2026-12-24 上游同步（4 条）。
- [2026-12-22 归档](projects/worm-print-platform/sessions/2026-12-22-逻辑引擎场景预设与属性台交互.md)：动态规则引擎四轮测试与报告、2026-12-22 上游同步（v1.6.11）、逻辑引擎场景预设与属性台交互（3 条）。
- [2026-12-21 归档](projects/worm-print-platform/sessions/2026-12-21-早期会话.md)：单元格首个布局容器实施与验收、交互原型与「嵌套容器编辑区域」命名、容器内容整体对齐复核（3 条）。
- [2026-12-20 归档](projects/worm-print-platform/sessions/2026-12-20-早期会话.md)：属性台提示浮层宽度限幅、采样登记表动物类别单元格口径、图层嵌套选中高亮修复（3 条）。
- [2026-12-19 归档](projects/worm-print-platform/sessions/2026-12-19-早期会话.md)：图层 AI 提示词复制补齐表格单元格与 Tip 口径、单元格选中高亮（3 条）。
- [2026-12-18 归档](projects/worm-print-platform/sessions/2026-12-18-容器嵌套优化与上游同步.md)：容器嵌套拖拽与属性台优化、上游同步（60d06db）与 marketplace 断言补修（3 条）。
- [2026-12-17 归档](projects/worm-print-platform/sessions/2026-12-17-嵌套作用域P1与统一布局设计.md)：嵌套作用域 P1 交互收敛、div/cell 统一布局设计文档（2 条）。
- [2026-12-16 归档](projects/worm-print-platform/sessions/2026-12-16-区块与导出修复.md)：区块小画布与嵌套编辑、静态区块拖动、PDF 导出字体、export-xlsx 接入 demo（6 条）。
- [2026-12-15 归档](projects/worm-print-platform/sessions/2026-12-15-初始化与嵌套布局修复.md)：初始化代码索引与项目记忆体系、export:lab 全绿、PDF/OFD 字体补齐、嵌套布局修复与采样登记表 PDF 对齐（6 条）。
