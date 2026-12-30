# SDD ledger — plan: docs/superpowers/history/2026-11-18-plugin-marketplace/2026-11-18-plugin-marketplace-plan.md

Pre-flight: 接口无冲突。Task1 产出 echarts 索引条目供 Task5 catalog 生成；Task3 产出 resolveVersion/resolvePluginName/MarketError 供 Task4 消费；Task4 产出 installPlugin/removePlugin 供 Task5 CLI 消费；Task2 导出插件契约供 Task7 冒烟验证。

Task 1: Ruling: 不建 worktree，直接在 master 开发 — 本仓 AGENTS.md 明确「默认在 master 分支直接开发；需要隔离工作区时由用户明确提出」，用户本轮只说开始实施、未要求隔离 — 代价：改动与用户已有未提交文件同处工作区，提交时需精确 git add。
Task 1: Ruling: 跳过缺失的 sdd-workspace/task-start/task-done 辅助脚本（.agents/skills 下不存在），使用本 ledger 手工记账 — 代价：无脚本自动校验，靠测试输出作为完成证据。
Task 1: Ruling: dist/ 被根 .gitignore 忽略，但方案要求预构建产物入库以保证免构建安装 — 用 git add -f 强制提交 dist/index.js — 代价：后续每次构建都需显式 -f 更新产物。
Task 1: complete (commits —..e0ebb9d, tests: npx vitest run marketplace/plugins/echarts/src/index.test.ts → 3 passed；dist 101B 未内联图表库)

Task 2: Ruling: 计划中 ExportInput.template 写为 TemplateJSON，但 core 无此类型 — 改用现有 TemplateData（来自 core/render/types.ts），并新增 RenderedPage 最小结构 — 代价：导出插件作者拿到的是完整模板模型而非 JSON 字符串，语义更准确且无新类型负担。
Task 2: complete (commits e0ebb9d..f0a8d78, tests: export-plugin-registry 5 passed + contract plugin-validation 16 passed；core 全量 1423/1425，2 项为 todo.md 已记录的 executor-bundle.spec.ts 缺构建产物既有问题，与本次无关；contract 全量 111/111)

Task 3: complete (commits f0a8d78..5947a92, tests: semver 5 + resolve 8 = 13 passed；tsc --noEmit 通过)

Task 4: complete (commits 5947a92..6dfeb29, tests: manifest 3 + install 5 = 8 passed；tsc --noEmit 通过)

Task 5: Ruling: 计划 CLI 旗标只列 npm/github/gitee/auto，但 E2E 与安装引擎都用 --source local — 将 local 纳入合法 --source 值 — 代价：无，local 本就是四种来源之一。
Task 5: Ruling: catalog.generated.ts 由 gen-catalog.mjs 从 marketplace.json 生成并入库，避免运行时读仓库路径 — 代价：索引变更后必须重跑 npm run build 重新生成。
Task 5: complete (commits 6dfeb29..c17b925, tests: marketplace 全套 27 passed；tsc 通过；CLI 构建成功，--version / list / 真实 local 安装冒烟通过)

Task 6: Ruling: 计划要求 demo .gitignore 忽略整个 .worm-print/，但那样新克隆的 demo 会因缺少插件入口而开箱即坏 — 改为只忽略 plugins.json、提交插件 dist/index.js 作为市场安装产物 — 代价：demo 仓库多一个 101B 的 vendor 文件；换来开箱可用且真实走市场加载链路。
Task 6: Ruling: 新增 workspace 需 npm install 重建软链与 lock — 执行 npm install --ignore-scripts（已有 devDeps 均存在）— 代价：package-lock.json 随本次提交更新。
Task 6: complete (commits c17b925..b45561d, tests: npm run build 全仓成功；CLI local 安装至 demo 成功；文档/根脚本/AGENTS 同步完成)

Task 7: Ruling: E2E 暴露 3 个真实缺陷并逐一 RED→GREEN 修复 — git clone --branch 须用 tag 名而非完整 ref；稀疏检出路径漏 marketplace/ 前缀且文件路径须 --no-cone；git「not found」误判 GIT_MISSING 应为 CLONE_FAILED — 代价：额外 2 次提交；换来真实 git 流程可用。
Task 7: Ruling: 自审发现方案要求的「git 无 tag 回退主干并标记 stable:false」未实现，补测并实现 — 代价：1 次提交；与文档版本规则一致。
Task 7: complete (commits b45561d..5750d53, tests: npm test 全绿 core 1425/1425 + 其余工作区；E2E 5/5 通过；demo 浏览器验收 59/60，唯一 FAIL 为脚本期望顶栏 6 按钮、实际 7，既有基线差异)

Final review: self-review (no subagent tool)
- Strengths: 三源统一到本仓同一份 marketplace/；薄包装不内联图表库；零运行时依赖；TDD 全覆盖；E2E 用真实 git/npm 暴露并修复 3 个缺陷。
- Final: fixed git tag/sparse-checkout/错误码分类/无 tag 回退（均有 RED→GREEN 测试，全量套件绿）。
- Final: minor (deferred): 未限定 scope 的 `pkg@version` 会按约定改写为 `@worm-print-platform/plugin-pkg@version`。
- Final: minor (deferred): 宿主侧按 formats 自动生成「导出 Excel/Word」菜单未实现，已在 todo.md 标为 ⚠️。
- Final: minor (deferred): demo 浏览器验收 59/60，顶栏按钮数断言与当前 demo 基线不符（既有问题）。

---

# 后续任务：图表插件源码迁入市场（单一真源 + 双 npm 包）

计划：docs/superpowers/history/2026-11-18-echarts-plugin-source-migration/2026-11-18-echarts-plugin-source-migration-plan.md；
提交：3f33f95。

决策（用户 2026-11-18 确认）：
- 市场为唯一源码真源；两个 npm 包都发，市场包为主。
- Ruling: 市场入口改为 dist/marketplace.js（同时注册插件描述符 + UI），保留 dist/index.js 作为兼容包原行为入口 — 代价：多一个构建入口与一个 40KB 产物；换来两包行为各自正确且同源。
- Ruling: CHART_PLUGIN_ID 保持 `@worm-print-platform/echarts`，避免用户模板中 plugins 声明被 contract 判 MISSING_PLUGIN — 代价：插件 id 与包名不同，仅内部标识，无用户可见影响。
- Ruling: marketplace/plugins/* 加入 npm workspaces，使插件包可被 npm link 与 -w 发布 — 代价：偏离原「市场不进 workspaces」约定；由用户新需求（市场为源码真源且可发布）支撑。
- Ruling: 兼容包由 sync-compat.mjs 复制 dist 并回写自引用/版权头，不引入运行时依赖 — 代价：构建时多一次复制；换来兼容包完全独立、6 个依赖方零改动。
- Ruling: 仅提交市场入口 marketplace.js 与既有 index.js，不提交完整 dist/UMD 产物（与既有 gitignore 一致） — 代价：大产物需构建生成；换来提交体积可控。

验证：npm run build 全仓成功；npm test 全绿（core 1425、echarts 从 49→60 因新增元数据测试、marketplace 33 等）；三源 E2E 5/5；demo vite build 成功；浏览器验收 59/60（同一既有 FAIL）；运行时确认 import 市场入口注册 10 类图表、compat /node 注册 10 类且无残留 plugin-echarts 引用；两包 README 完全一致。
