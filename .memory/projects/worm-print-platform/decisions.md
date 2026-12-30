# 项目决策

> 只追加。每条决策带证据；格式 `### YYYY-MM-DD HH:MM (工具) 标题`。

### 2026-12-15 08:33 (opencode) 项目记忆体系按 2026-12-05 设计落地
- 采用方案 A：`.memory/**/*.md` 单库 FTS5 全文索引，`bm25` 默认排序；CLI 为仓库根 `scripts/memory.mjs`（纯 Node + `node:sqlite`，零新依赖）；只做项目级记忆（rules/decisions/pitfalls/sessions/code-index），不含跨项目 `user/` 偏好。
- 子命令 `index` / `search` / `entries` / `check` / `align`，不做 `append`；`*-INDEX.md` 偏移表由 CLI 生成或校正，禁手写。
- 首次入库用本仓现有信息种子化（AGENTS.md 规则、提交历史、既有设计），后续按会话积累。
- 证据：`docs/superpowers/history/2026-12-05-memory-system/2026-12-05-memory-system-design.md` 裁决 D1–D11。

### 2026-12-15 08:33 (opencode) 容器与嵌套能力采用递归元素路径与双层注册
- ElementPath 路径原语、共享递归遍历、容器放置规则与叶子白名单单一真源、表格单元格子元素、`layoutContainer` 流式排布、`loopContainer` 绑定与出纸、设计器嵌套选中/拖放/删除/复制粘贴、契约递归 schema 全部落地。
- 证据：提交 `fc74daf`、`9b24c25`、`e08f3d0`、`5b864be`、`bcbd4f4`、`752bedd`、`eff7771`、`ea8a419`、`14aad0a`、`279048b`、`9194152`、`fc97b33`、`193704a`。

### 2026-12-15 08:33 (opencode) 表格嵌套兼容有独立验收 harness
- 表格/嵌套改动必须跑 `npm run test:table-compat`（判据真源 `testing/plans/table-compat.md`），A1–A6 一条不漏；2026-12-13 新增容器嵌套示例模板与三端一致性断言。
- 证据：提交 `4abab67`、`49ec634`、`5ddf749`；`AGENTS.md` 验收清单第 6 条。

### 2026-12-15 08:33 (opencode) PDF/OFD 导出以 export:lab 双路径验收
- 导出链路改动必须跑 `npm run export:lab`（判据真源 `testing/plans/pdf-ofd-export.md`），固定样例「健康体检报告 + 纵横混排」缺一不可，逐页比对页尺寸、旋转方向、文本退化与页脚连续性。
- 证据：提交 `4abcef7`、`6b1ccb4`、`5734158`、`9c3f254`；`AGENTS.md` 验收清单第 5 条。

### 2026-12-16 20:19 (deepseek) 静态 cell 采用绝对布局，流式排布仅服务循环项
- owner 确认：静态 cell（无 dataSource）子元素各按自身 left/top 绝对定位，设计稿可自由拖动；direction/columns/gapX/gapY/autoSpan 等流式排布只在 dataSource 循环模式生效。
- 设计稿与出纸同口径：静态渲染不再用 layoutCellChildren 覆盖子元素坐标；嵌套拖拽按容器本地坐标写回，不走整页归区。
- 证据：`docs/superpowers/history/2026-12-16-cell-unified-container/2026-12-16-cell-unified-container-design.md` §5.2；`packages/core/src/designer/plugins/cell.ts` render 静态分支。

### 2026-12-16 20:52 (deepseek) 区块子元素只经小画布加入
- 点击区块打开非模态悬浮小画布（不遮挡素材栏，可关闭/ Esc），在画布内拖动布局、从左侧拖入元素/字段；只有落点在小画布内的元素才加入区块，越界拒绝，主画布直接拖到区块不再加入子元素（表格单元格保持原行为）。
- 证据：`packages/canvas/src/shell/cell-canvas.ts`、`packages/canvas/src/print-designer.ts`、`packages/canvas/src/shell/__tests__/cell-canvas.spec.ts`。

### 2026-12-19 21:50 (codebuddy) 图层 AI 提示词复制固定在图层面板选中行
- owner 逐项确认：按钮放左栏「图层」页签的选中行行内；复制结构化文本（模板名称 / 图层 ID / 图层名称，嵌套层再附可读路径）；模板标识取 `templateData.name`，为空回退 `document.title`，不新增宿主注入属性。
- 理由：单击选中图层后就近复制供 AI 定位的信息；设计器内没有模板 ID，宿主 MCP 会话的 `templateName` 来自样例名但不在设计器内，优先零宿主改动。
- 证据：`packages/canvas/src/shell/panels.ts` 的 `layerAiPrompt` / `layersPane`；三语 `panels.layerPrompt*` 键；`packages/canvas/src/shell/__tests__/layer-prompt.spec.ts`；真实 Chrome 点击与剪贴板读取验证。

### 2026-12-19 22:10 (subq) 图层提示词复制补齐表格单元格并加悬停提示
- 单元格行此前没有复制按钮：图层树的表格单元格中间节点没有 element，按钮条件 `isActive && element` 直接跳过；现按节点解析可复制 ID（单元格 id 优先，缺 id 回退 elementPathKey），复制内容含「单元格 (行,列)」与可读路径。
- 复制按钮提示从原生 title 改为 data-tip，并把 `.layer-panel` 纳入 JS fixed 浮层容器；core 样式对 `.layer-panel [data-tip]::after` 关闭 CSS 气泡，避免同一按钮叠两份提示。
- 未新增抽屉：现有方案与实现中从未包含抽屉，待 owner 澄清具体含义。
- 证据：canvas 783/783 与 typecheck 通过；`layer-prompt.spec.ts` 新增单元格复制、data-tip 及真实 shadow 浮层集成用例。

### 2026-12-19 22:20 (subq) 复制按钮提示直接展示提示词全文
- owner 澄清「抽屉」实为 Tip：悬停复制按钮时直接展示将要复制的提示词内容（动作名 + 多行提示词），不另做抽屉。
- `.pd-hover-tip` 增加 `white-space: pre-line` 保留换行；按钮 `data-tip` 与剪贴板共用同一份 `layerAiPrompt` 结果，避免两处内容漂移。
- 证据：canvas 783/783；`layer-prompt.spec.ts` 断言 data-tip 多行内容与真实 shadow 浮层文本一致。

### 2026-12-20 08:15 (subq) 表格内子元素选中不再绘制整表选中态
- 图层面板点击单元格内更深层子元素时，`selectedIds` 仍保留表格根作为上下文，但根表格不展示选中外观与行/列控件：`renderDesignElement` 的根抑制条件由「仅单元格选中」扩展到「表格内任意嵌套选中」，`makeCtx` 的 `cellOnly` 同步扩展。
- 证据：`nested-elements.spec.ts` 新增复现用例（修复前 `selected` 为 true 失败，修复后通过）；canvas 全量 784/784。

### 2026-12-20 10:24 (opencode) 采样登记表 animal-groups 子树按单元格口径定义宽高
- owner 确认「按单元格进行设计」= 以 `category-top-table` 单元格内容区（列宽 76.93 − 2×0.6 内边距 − 塌陷边框 0.13 = 75.47mm；单行高度 26.7）为基准向下定义：`animal-groups` width 75.47（height 保持 0 由内容撑高）、`animal-row-1..4` width 73.87（= 75.47 − 2×0.8 容器内边距）、`animal-cell-*` 与 `animal-item-*` 去掉 `autoWidth` 改为定义宽高 14.37×5。
- 14.37 = (73.87 − 4×0.5)/5，保证 5 列一行（需求版式 3/5/5/4 列）且 ≥ 最长标签「育肥猪」实测 13.70mm；14.5 会让第 5 项换行、分组高 33.07 超出 26.7 单元格被裁（奶牛等缺失，PDF 集成测试红）。
- 证据：`demos/templates/template-sampling-form-nested.json`；`services/render/src/nested-sampling-form.integration.test.ts`（改前/改后均通过）；真实浏览器测量 group 75.47×23.08、cell 14.37×5、4 个 y 行、无裁剪。

### 2026-12-20 10:31 (subq) 模板会话实时刷新：get 回写 templateName + list 默认刷新
- 问题：templateName 只在 attach 时上报，设计器内切换模板后 MCP 列表仍是旧名；`template.get` 响应其实带实时 templateName，但 `clients/client/src/main/template-sessions.ts` 的 getTemplate 丢弃了它。
- 方案（owner 选 2+3）：getTemplate 用响应 templateName 回写会话；`TemplateSessionBridge` 增加可选 `refreshSessions?()`；`print_list_open_templates` 增加 `refresh?: boolean`（默认 true）；注册表并行刷新，单会话 2s 上限，超时/失败保留旧值并回退 `listSessions`。协议不变。
- 证据：提交 e126e52（mcp）、e27f955（client）、8a2505a（端到端用例）；mcp 109/109、client 271/271、client typecheck 通过；独立评审唯一 Important（测试栈未接线 refreshSessions）已用 RED→GREEN 用例修复。
- 遗留：默认刷新会整份拉取 templateJson（单次上限 4 MiB）；超时后底层 get 仍占用串行链；实机需重建重启桌面客户端后验证。

### 2026-12-21 18:41 (grilling) 容器内容整体对齐收敛为复用字段 + 整块平移 + 单元格 0 高同口径继承
- 复用现有 `verticalAlign`（top/middle/bottom）与 `textAlign`（left/center/right）到 `div` 与 `cell`，不新增字段；对齐语义为排布包围盒整块平移，子项相对位置与间距不变；`textAlign` 不继承、不改变子元素文字对齐（文字仍遵循元素自身设置），不提供 `justify`。
- 生效范围：`div` 各排布模式吃 `verticalAlign`（固定列位不吃水平），`cell` 仅 `flow` 生效；`cell absolute` 两轴均不参与。单元格内首层 `div` 的 0 宽高在出纸端解析为单元格内容区尺寸（固定行高才解析高，自适应行高退回 auto），与画布 `resolveInheritedNestedBox` 同口径；画布槽位同步偏移、拖拽写回扣偏移。
- 属性台：容器布局分组与作用域布局编辑器新增两轴对齐控件；单元格自带对齐区在单元格有布局容器且无直接文本时置灰并提示转去容器属性台；采样登记表 `animal-groups` 配 `verticalAlign: middle` 并补真实 Chromium 几何断言。
- 证据：`docs/superpowers/history/2026-12-21-container-content-alignment/2026-12-21-container-content-alignment-requirements.md`、`docs/superpowers/history/2026-12-21-container-content-alignment/2026-12-21-container-content-alignment-plan.md`；Orca 委托 OpenCode 实施 dispatch `ctx_84be406cb431`（model `opencode/subq-savant-1.4-free`）。

### 2026-12-25 11:38 (openclaw) table-compat 判据真源补齐 A7，编号不再手写
- 容器嵌套示例 A7（一页多个 / 跨页分页 / 多页模板，3 个真实模板样例）补入 `testing/plans/table-compat.md` 第 3、4、6、8 节；`AGENTS.md` 验收清单第 6 条改为「判据真源中全部判据一条不漏」，`testing/harnesses/table-compat/README.md` 与 `src/assert.mjs` 注释同步去掉 A1–A6 硬编码。
- 影响面仅文档与注释，harness 断言逻辑未改。

### 2026-12-25 11:45 (openclaw) 测试规则迁出 AGENTS.md，收口为发布前全量门禁
- `AGENTS.md` 删除「验收清单」整节，`worm-print-acceptance` 索引改为发布前由 `releasing-official-version` 强制加载；开发期不再强制测试矩阵。
- `.agents/skills/worm-print-acceptance/SKILL.md` 升为验收唯一真源（并入分页、export:lab、table-compat 判据，新增发布前全量门禁）；`releasing-official-version` Step 2 与 Quick Reference 强制加载并执行全量门禁；`testing/README.md`、`testing/plans/pdf-ofd-export.md`、export-lab README/cli、multi-agent-requirements 同步改引用。

### 2026-12-26 19:50 (claude) 表达式弹窗候选改为只保留相对全路径
- 用户指出弹窗内大量带下标路径（如 `groups[0].lines[0].name`）是错误写法；按项目「循环优先相对全路径、仅固定引用才用 `[n]`」铁律修订 D3。
- `packages/core/src/designer/utils/path-index.ts` 的 `buildPathIndex` 不再按下标展开，改为数组采样前若干元素合并推导相对全路径（不依赖宿主 `fields` 声明，旧声明中的 `[n]` 归一化）；渲染/求值仍保留 `[n]` 语法供手写固定引用。同步更新 `types.ts`/`expression-editor.ts` 注释、`path-index.spec.ts`、`datasource-expression.spec.ts`、`verify-fullpath-scenarios.mjs` 判据；裁决追加到 `docs/superpowers/2026-12-25-datasource-expression-fullpath/2026-12-26-datasource-fullpath-decisions.md` D8。
- 证据：`npm run build -w @worm-print-platform/core`、`plugin-kit`、`canvas` 通过；`path-index.spec.ts` 4/4、`datasource-expression.spec.ts` 7/7 通过（用户指示编译完成即停，未跑全量测试）。

### 2026-12-26 19:52 (claude) 表达式弹窗分组标题显示字段 key
- 对应 `tasks.md`「表达式编辑器的字段当中是分组的字段，没有字段的 key」：`plugin-kit/src/expression-editor.ts` 分组标题（容器字段，双击插入 `{parentKey}`）增加 key 显示，遵循 `fieldDisplay`（both 显示中文名+key、key 仅 key、label 不显示 key；中文名空或与 key 相同时回落/去重为 key）。
- 样式新增 `.ee-field-group-label` / `.ee-field-group-key(.is-primary)` 于 `core/src/styles/designer.css` 并跑 `canvas` `styles` 派生；`expression-field-display.spec.ts` 补 3 条分组断言（10/10）、`expression-field-groups.test.ts` 4/4、`plugin-kit`/`canvas` 构建通过。

### 2026-12-26 19:55 (claude) 表达式弹窗分组标题对齐普通字段样式并可复制字段名
- 分组标题 DOM 改为 `.ee-list-item.ee-field-group` + 分组图标 + `itemInfo(label, key, fieldDisplay)` + 右侧 `.ee-copy-btn`，与普通字段行同构；移除上一版专用的 `.ee-field-group-label/.ee-field-group-key` 样式与 `is-list` 整行着色，分组布局与 `.ee-field-item` 一致（`.ee-field-info` 同为 flex:1）。
- 抽取 `fieldCopyButton(key,label)` 供普通字段与分组复用，`copyFieldName(ev,key,label)` 复制 `label || key`、高亮按 key 匹配；分组复制不冒泡触发插入。
- 验证：`expression-field-display.spec.ts`、`expression-copy.spec.ts`、`datasource-expression.spec.ts` 共 22/22，`expression-field-groups.test.ts` 4/4；`plugin-kit`/`canvas` 构建通过。

### 2026-12-26 20:12 (claude) 字段全路径规范写入项目规范技能与对外技能
- 项目规范：`.agents/skills/worm-print-architecture-standards/SKILL.md` 在 ARC-29 增加「模板数据源与字段表达式全路径」强制条文（`dataSourceVersion: 2`、`dataSource` 写 `{expr}`、循环相对全路径、固定引用 `[n]`、禁裸短字段与隐式推断、弹窗候选只给相对全路径、`core/render/path.ts` 统一解析、历史模板兼容）并补评审清单；`worm-print-acceptance` 改动面矩阵增加全路径验收行。
- 对外技能 `skills/worm-print`：`SKILL.md` 核心铁律加第 7 条；`template-authoring.md` 新增全路径规范节并修正简写示例；`template-schema.md`/`mcp-template-schema.md` 顶层加 `dataSourceVersion`、改写 flowList/表格 dataSource 与 §7 表达式（禁裸短字段）；`template-layout-recipes.md`/`mcp-layout-recipes.md`/`integration-api.md`/`host-integration-guide.md`/`mcp.md` 同步；`build_template.py` 自动输出 `dataSourceVersion: 2` 并把 `source`/`dataSource` 归一化为 `{expr}`（flowList 简写支持 `dataSource`）；`validate_template.py` 对 v2 强制校验 `dataSource` 为 `{expr}` 且 flowList 显式声明（含单测）。
- 验证：`python3 -m unittest discover -s tests/template` 9/9；`npm run skills:sync` 后 `npm run test:skills-sync` 13/13、`npm test -w @worm-print-platform/skills` 38/38。

### 2026-12-27 21:14 (codebuddy) 属性台页签允许超宽横向滚动
- 用户选定方案 1：属性台页签栏保留默认两字短名等分排布，仅当某种语言文案放不下时允许横向滚动，不做省略号截断；推翻 `docs/superpowers/2026-12-27-property-panel-rules-tab/2026-12-27-property-panel-rules-tab-requirements.md` 原「不把页签改成横向滚动条」决策。
- 实现：`packages/core/src/styles/designer.css` 的 `.property-panel .pd-tab-bar` 改 `overflow-x: auto; overflow-y: hidden`，`.pd-tab` 改 `flex: 1 1 0; min-width: max-content`；跑 `npm run styles -w @worm-print-platform/canvas` 派生，规格 3.1 / 8.1 / 8.10 同步。
- 证据：真实 Chromium 304px 下中/英/泰四页签均严格等分 71.5px、零裁剪、无滚动条；超长文案 `scrollWidth 391 > clientWidth 304`、`maxScroll 87` 可滚达全部页签；canvas 1042 测试、core 2193 测试、tokens 与 `git diff --check` 通过。

### 2026-12-29 (workbuddy) 页面级关键元素显隐规则（Issue IL6DW0）
- 沿用页面 `visible`/`dynamic`/`rules` 字段：页面规则目标白名单 `visible`/`pageBackground`/`watermark.color`/`watermark.text`/`watermark.visible`/`watermark.opacity`；设计器「规则 → 页面规则 → 关键元素缺失隐藏页面」从当前页纯 `{path}` 绑定提取候选、支持全部缺失(`and`)/任一缺失(`or`)多选、示例预览与 JSON 预览，写入固定 id `page-key-elements`（只替换同 id、不覆盖手工规则、支持撤销），单页与多页均开放 `visible`/`hidePage`。
- core 新增 `print/page-visibility.ts` 两阶段求值（不依赖页码先过滤跳过测量；页码依赖保留候选物理页，分页后按 1 基 `pageIndex` + 候选物理页总数求值再移除隐藏页并重排页码，不再二次迭代）；过滤作用于物理 `PageLayout[]`，表格/flowList 不重新分页、保留其余切片与续页表头，页眉页脚/页码/总页数只按最终可见页输出；仓库无目录（TOC）元素。
- 零可见页统一：单份/拼版单份、多页全零与批量全零抛 `PrintFailure('NO_PRINTABLE_PAGE')`（文案 `service.noPrintablePage` 三语）；批量/拼版跳过零页份，`copies`/`pageCount`/`copyPaperMm` 按实际输出；服务端 422 `NO_PRINTABLE_PAGE`、客户端协议与历史 `errorCode` 同码、MCP 预览/比对工具文案映射；contract 与 `validate_template.py` 补齐页面 schema/白名单/安全校验（strict 模板仍禁 `dynamic`）。无页面规则存量模板输出不变，仅元素级隐藏保持空白页语义。
- 证据：`docs/superpowers/2026-12-29-page-key-element-rules/2026-12-29-page-key-element-rules-design.md`、`docs/superpowers/2026-12-29-page-key-element-rules/2026-12-29-page-key-element-rules-plan.md`；core 2209/2209、canvas 1061/1061、contract 205/205、mcp 111/111、client 35/35、render `http-errors.test.ts` 2/2、Python 模板脚本 11/11。
