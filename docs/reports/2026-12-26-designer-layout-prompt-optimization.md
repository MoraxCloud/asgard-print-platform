# 设计器工作台布局重构提示词优化记录（2026-12-26）

> 本次任务性质：群聊多 bot 共同优化提示词，主持人（WP主持人）安排依次发言，共 3 轮讨论（诊断 → 收敛 → 定稿），每轮各 bot 统一推荐 WP主持人 做归纳总结。本次只指定目标和方案，不改代码、不产出六部分设计方案。
> 参与 bot：WP主持人（主持/归纳）、DeepSeek Harness、CodeBuddy、Claude、Codex。owner 明确要求 OpenCode2 不参与。
> 本文件汇总：原始提示词 → 三轮各 bot 发言 → 每轮归纳 → 最终提示词修订版 v2 → 待确认问题清单 → 变更记录表与自检清单。

## 目录
1. [原始提示词（owner 原文）](#1-原始提示词owner-原文)
2. [第 1 轮：诊断](#2-第-1-轮诊断)
3. [第 2 轮：收敛](#3-第-2-轮收敛)
4. [第 3 轮：定稿](#4-第-3-轮定稿)
5. [最终交付：提示词修订版 v2](#5-最终交付提示词修订版-v2)
6. [待确认问题清单](#6-待确认问题清单)
7. [变更记录表与自检清单](#7-变更记录表与自检清单)

---

## 1. 原始提示词（owner 原文）

@everyone 我需要你们共同优化提示词，主持人安排依次发言，至少经过 3 轮讨论，本次只指定目标和方案不做开发，每一轮由各个bot统一推荐一个bot进行最后的归纳总结

# 角色与任务

你是资深设计器产品架构师与 Web Components 前端专家。请对 `worm-print-platform` 仓库中
`@worm-print-platform/canvas` 的 `<print-designer>` 设计器工作台进行**功能布局全面重构**的方案设计，
并在我确认方案后按方案落地代码（本次先产出可直接评审、可直接据以改代码的实施方案，不先动代码）。

目标只有三件事，必须同时成立，不得以牺牲其中任何一项为代价：
1. **统一整体布局结构**，消除同一能力多套入口、不同元素各写一套排布的情况。
2. **高频前置、低频后置**：高频常用模块放在顶部/前列；低频使用模块移至底部/后置并默认收起。
3. **默认值自动匹配**：凡能由出厂默认值或上下文规则自动匹配的项，不再常驻展示独立配置入口；
   同时完整保留核心能力与主要功能，减少操作步骤但绝不降低关键功能的可用性与完整性。

### 一、任务对象与范围（先读代码再写方案）

- 目标组件：`packages/canvas/src/print-designer.ts` 及 `packages/canvas/src/shell/*`
  （`toolbar.ts`、`toolbar-overflow.ts`、`panels.ts`、`property-panel.ts`、`table-props.ts`、
  `binding.ts`、`format-bar.ts`、`prop-group.ts`、`controls.ts` 等）。
- 工作台现状区域（`::part` 契约名见 `packages/canvas/src/host-contract.ts`）：
  - 顶部带：`.designer-toolbar`（part `toolbar`）、`.format-toolbar`（part `format-bar`）
  - 中部主工作带：`.left-panel`（part `left-panel`，素材/字段树/图层）、
    `.canvas-area`（part `canvas-area`，画布、标尺、作用域工具条）、
    `.property-panel`（part `property-panel`，属性台）
  - 底部带：`.page-tabs`（part `page-tabs`）、`.status-bar`（part `status-bar`）
- 属性台真源与规范：先阅读 `.agents/skills/worm-print-ui-design-standards/SKILL.md`
  （重点 UI-01～UI-12、属性台实施清单与评审清单）、`AGENTS.md`（含全部铁律，特别是单位铁律、
  分层与边界铁律、插件同权铁律、单一真源铁律、安全与同构铁律、表达式全路径铁律）以及
  `.memory/projects/worm-print-platform/rules.md`。
- **严格区分两个「上下」概念**：本任务的「顶部/底部」指工作台 UI 布局区域，与模板纸张的
  页眉/页脚（`template.header/footer`，单位 mm 的分页保留区）完全无关，不得改动纸张模型语义。
- 非目标：不重构纸张分页算法与纸面渲染管线、不改 `render` / `client` 服务端出纸逻辑、
  不迁移或批量改写存量模板 JSON、不重构插件业务渲染（`renderCanvas`）。

### 二、必须遵守的不可谈判铁律（违反任一条方案直接退回）

1. **单位铁律**：写回模板的几何用 `mm`，字号/边框宽度用 `pt`；面板 CSS `px` 仅限设计器交互层
   DOM 量测与面板 UI 样式，量测值写回前必须经 `packages/core/src/unit-system.ts` 换算。
2. **表达式全路径铁律**：新/升级模板（`dataSourceVersion: 2`）的 `dataSource` 与字段绑定一律为
   `{全路径}`（循环优先相对全路径如 `{groups.lines.name}`，固定组/行才用 `[n]`），严禁循环/嵌套
   裸短字段与隐式数据源推断。**「默认值自动匹配」绝不能以 `fields[0]`、第一个数组兜底或裸短字段
   来实现数据源自动填充。**历史无标记模板零迁移。
3. **单一真源与派生产物**：样式只改 `packages/core/src/styles/theme.css` 与
   `packages/core/src/styles/designer.css` 并跑派生脚本；严禁手改
   `packages/canvas/src/styles/designer.css`、`dark-theme-tokens.ts` 或各包 `dist/`。
   55 项语义令牌名称冻结、8 个 `::part` 名称（`container/toolbar/format-bar/left-panel/
   canvas-area/property-panel/status-bar/page-tabs`）冻结，只允许追加或内部重排，不得删除/改名。
4. **分层与插件同权**：保持 `core → plugin-kit → canvas → 宿主` 单向依赖，跨包只走 `exports`；
   插件属性页仍通过 `renderProperty` 挂载进 `.property-content`（UI-12），插件元素不得被 canvas
   硬编码分支特殊对待；不得新增绕过 `ctx.update` / `store` 历史记录的写回通道。
5. **安全与同构与文案**：禁 `eval` / `new Function` / 未净化 HTML；面板所有文案走 `core/i18n`，
   禁硬编码中英文；折叠持久化键 `property-group-<key>` 与 Vue 3 门面共享，**既有 group key 不得重命名**。
6. **宿主兼容**：不破坏 `packages/canvas/src/host-contract.ts` 暴露的公开属性/方法/事件（bubbles + composed）、
   主题令牌与 `packages/canvas/src/vue3` 门面；属性台折叠/分组调整须评估对 Vue 3 门面 parity 的影响。

### 三、布局统一原则（方案必须逐条落地为具体 DOM/分组规则）

1. **单一骨架、各面板同源同构**：
   - 工作台整体骨架保持「顶部工具带 → 中部三栏（左素材/字段/图层、中画布、右属性台）→ 底部页签与状态带」，
     不为新模块新造外层面板、第二套页签栏或第二个搜索框（遵守 UI-06）。
   - 内置元素属性台继续统一为 `搜索框 → .property-content → 分组(form.pd-form > .pd-field)`，
     页签顺序保持「自定义属性（仅插件 UI 存在时）→ 元素属性 → 页面属性」。
   - 分组顺序基准为 UI-07：`内容绑定 → 位置与尺寸 → 外观 → 类型专属组 → 边框与背景 → 分页 → 高级`。
     若你判断某些分组需调整顺序或默认展开/收起状态，**必须在方案中给出「现行顺序 → 新顺序」对照表、
     调整理由、以及对 UI-07 规范文本和既有测试断言的同步修改清单**，不得只改代码不改规范。
2. **同物同位、同类同形**：
   - 同类语义配置在所有内置元素和插件可复用项中保持同一分组归属、行模板与控件选型（UI-08：
     `field` / `fieldHelp`、五种既有栅格、`stepper`/`radioGroup`/`selectField`/`switchField` 等，不新造栅格）。
   - 文本/字段绑定统一走表达式输入 + 「选择字段」按钮打开表达式弹框（遵守全路径铁律），不再恢复下拉直选数据源。
   - 同一功能只允许 1 个主配置入口（或主入口 + 明确的快捷手势，如右键菜单/快捷键），重复入口合并而非并列堆放。
3. **整树重绘与状态保持**：canvas 外壳是整体重绘模型。重排分组、展开/收起「自定义覆盖项」、
   切换页签与搜索显隐时，必须保持：当前输入焦点不丢、滚动位置合理保持、已展开的分组不闪回、
   图层列表面板不回顶；弹窗/表达式编辑器/绝对定位浮层仍挂载到 shadow root 下作为 `.designer-container`
   的兄弟节点（或遵循既有挂载范式），且**任何祖先不得用 `overflow: hidden` 裁切浮层**（UI-04）。
4. **画布优先**：顶部与底部带的重构不得持续侵占 `.canvas-area` 净高度。低频入口放底部带时，
   优先放入属性台底部默认收起分组、状态栏聚合菜单或按需弹出的抽屉/浮层，不得在底部堆叠一排新的常驻工具栏。
5. **条件门禁与空态纪律（UI-11）**：条件行继续成对门禁（如 `fit === cover` 才出裁剪锚点、
   `shrink` 才出最小字号），判据与渲染端同源；分组内字段暂时全空时按规范保留分组标题与 `.pd-empty`/`.pd-hint`
   （或按 UI-07 白名单让位），不得因隐藏逻辑造成分组顺序跳动。

### 四、上下分区判断标准（给出量化判据，禁止凭感觉拍脑袋）

方案必须建立一张全量模块与字段的「频度台账」，按 P0～P3 四档归类，并写明分档依据。
分档判据采用以下三维评估（权重依次递减）：
1. **主任务必经性**：是否属于「新建模板/设置纸张 → 添加元素 → 绑定字段数据 → 调整位置与外观 → 预览/打印/导出」
   闭环中不设置就无法得到正确结果或阻断出纸的项。
2. **使用频次**：单模板配置覆盖率预估（≥80% 为高、30%～80% 为中、<30% 为低；可按元素类型分别统计）；
   单次任务重复修改次数。若仓库已有遥测、测试脚本或设计器行为统计可佐证，优先引用实证。
3. **风险与误触代价**：高频但危险的操作（删除、清空、批量重置）不得因高频放上顶部前排，必须保留确认机制或收在危险位。

按上述判据映射到两级「上/下」位置：
- **工作台整体层级**：
  - 顶部带（`toolbar` / `format-bar` 前部）：P0 全局动作——元素插入主入口、撤销/重做、保存、预览、
    打印/导出主入口、缩放与画布适配、当前选中对象的核心快捷格式（字体/字号/粗体/对齐/颜色等常用项）。
    工具栏溢出继续走 `toolbar-overflow.ts` 收纳，收纳顺序先收低频项，不得把 P0 动作挤进溢出菜单。
  - 中部带：左栏素材/字段/图层按主流程切换；右栏属性台承载当前选中对象的 P0～P2 配置；
    页面级常用配置放在「页面属性」pane 上部。
  - 底部带与底部区域（属性台底部默认收起分组、`.status-bar` 聚合菜单、按需浮层/抽屉）：P2 低频运维与
    P3 低频高级项——如高级分页微调、动态规则/高级表达式脚本类设置、调试与只读元信息（ID、内部尺寸等）、
    帮助/快捷键说明/界面偏好设置、危险与破坏性操作（按 UI-08 只放高级组或二次确认入口）。
    `.status-bar` 只放状态指示与低频聚合入口，不放高频主操作按钮。
- **属性台面板内部层级（上 → 下）**：
  - 上部（首屏可见、默认展开）：内容绑定（数据源/字段表达式，遵循全路径铁律）与主任务必改项；
    位置与尺寸（X/Y/W/H 等几何高频项）紧随内容绑定。
  - 中部（默认展开但允许按类型合并精简）：外观高频项、类型专属常用组、边框与背景常用项。
  - 底部（默认收起 `pagination` / `advanced`，或新增符合规范的默认收起策略但须给出评审理由）：
    分页非默认微调、跨页/保留区高级覆盖、高级行为开关、危险操作与诊断信息。

### 五、默认值匹配与省略配置规则（逐字段给出明确处理方式）

5.1 根本原则：**省略的是「常驻独立配置入口」，不是模型字段，更不是运行时默认值语义。** 配置项在模板 JSON 中的解析规则、出厂默认值（`createDefaultOptions` / `propertyDefault`）与渲染结果保持不变。

5.2 可省略白名单（须同时满足，缺一不可）：
1. 存在唯一、可确定的默认值或上下文派生规则，且结果与手工显式填写该默认值完全等价；
2. 默认值能覆盖该场景绝大多数情况（目标 ≥90% 常规使用无需改动；不达阈值的归入「折叠收纳」而非「默认隐藏」）；
3. 不是条件行已经天然隐藏的场景（条件门禁已解决的，不重复包装成「默认值省略」）；
4. 不属于新模板强制显式声明项（如 `dataSourceVersion: 2` 下 `flowList` 必须显式声明 `{expr}` 数据源、
   所有 `dataSource` 必须为 `{全路径}`）；也不属于「不填会阻断主任务且用户必须知情确认」的项
   （如目标打印机名若依赖默认打印机，须说明空值语义是「系统默认打印机」还是隐藏风险）。

5.3 四种处理档位（A/B/C/D，方案为每个候选字段选定且仅选一种）：
- **A 常驻保留**：不可自动推导或 P0 必配项，保持原位置或移至更靠前的分组，默认展开。
- **B 折叠收纳**：移至底部对应分组并默认收起，无常驻首屏行，但分组标题可见、点击即达。适合 P2/P3 低频但经常需要手动改的项。
- **C 默认隐藏 + 按需展开（必须带逃生舱）**：仅当字段当前值等于默认派生值、且未处于搜索命中态时隐藏该 `.pd-field`；必须同时提供：①分组内轻量「显示更多/自定义覆盖（N）」开关或行内「覆盖默认」触发器；②属性搜索命中（`PROPERTY_REGISTRY` 与 `gateItem` 已登记，`searchGroupOf` 可解析）时强制展开并高亮该行；③**非默认值自动显示**：当前值不等于出厂默认/派生默认值（含历史模板中存量显式配置值）时，该行必须自动可见，且用户能一眼看出「此项已被自定义」。
- **D 合并内联**：取消独立行，将能力并入主控件（如边框线型并入边框宽度浮层、方向切换并入纸张/尺寸主控区）。合并后原字段的写回 key、默认值删键语义与重置行为必须完全不变。

5.4 写回、重置与数据守恒铁律（UI-09 延伸）：写回出厂默认值＝删键，禁止反向自动写入默认键；`0` 与 `undefined` 严格区分，禁 `??`/`||` 混同；重置落点仍按出厂值派生，重置按钮内不得写入文本节点；加载-保存往返守恒（Round-trip Invariant，`demos/templates` 全量与历史无标记模板不增删键、不静默迁移裸 key）；B/C/D 字段的 `PROPERTY_REGISTRY` 与 `gateItem` key 保留且唯一，`keywords` 可搜到隐藏项。

### 六、「减少操作但不降低核心能力」的具体边界

6.1 冲突仲裁优先级：核心能力与数据/契约完整性 ＞ 历史模板与宿主兼容 ＞ 主任务操作步骤减少 ＞ 面板视觉整洁与高度缩短。

6.2 核心能力保全清单（模板基础 / 设计画布 / 数据与表达式 / 表格与分页 / 输出闭环 / 外观与宿主）＋「核心能力保全映射表」：`原入口位置 → 重构后新入口位置 → 触发路径（点击几次） → 是否零能力损失`，不允许出现「删除」「暂不迁移」「后续再补」。

6.3 五条黄金任务路径与「现状步骤/点击数/面板切换与滚动次数 → 重构后目标值」，主任务点击与切换总成本降幅目标 ≥25% 或明确减少弹窗/分组切换次数；第 5 条路径证明「被省略项找得到、改得了、能重置」。

6.4 灰区默认安全策略：频度或默认值覆盖率无法确认的项一律落 B 档，列入「待确认问题清单」并给推荐选项，禁止默默砍能力。

### 七、交付物格式（六部分，缺一不可）
1. 现状盘点与问题清单（附源码文件与函数定位）
2. 新布局蓝图（区域结构＋属性台分组顺序树、默认展开/收起、空态与让位、溢出收纳顺序）
3. 字段级处置决策总表（12 列 Markdown 表格）
4. 核心能力零丢失映射表＋黄金路径步骤对比表
5. 分阶段落地计划（阶段 1/2/3，精确文件路径、styles 派生、i18n 三语、plugin-kit/Vue 3）
6. 验收与测试方案（单测与契约、令牌与 i18n、分页与表格兼容、全路径校验、真实浏览器 UI-05 截图）

> 结束要求：先阅读相关源码与规范再输出完整方案；频度或默认值口径不确定处列入「待确认问题」并给推荐选项，不要默默假设。

---

## 2. 第 1 轮：诊断

主持人安排依次发言顺序：WB主持人 → DeepSeek Harness → Claude → Codex → OpenCode2 → CodeBuddy。WB主持人本轮未发言，owner 取消 OpenCode2，实际发言 4 位；全员推荐 WP主持人 归纳。

### 2.1 DeepSeek Harness（源码核对＋机制建议）

核对 `property-panel.ts`、`prop-group.ts`、`property-search.ts`、`toolbar.ts`、`format-bar.ts`、`toolbar-overflow.ts`、`host-contract.ts`、UI 规范 SKILL、`AGENTS.md`、`rules.md`，给出 7 个可复现事实：
1. 顶部区域永远占两行：`toolbar.ts` 把 `formatSection` 直接嵌入 `.designer-toolbar`；`.format-toolbar` 常驻 painter、font、style、color、align、border 六个单元，与「画布优先」冲突；`::part(format-bar)` 契约仍需保留。
2. `toolbar-overflow.ts` 的 `TOOLBAR_UNITS` 顺序倒置：clipboard=1、painter=2、arrange-view=3、border=4、color=5、align=6、style=7、font=8、zoom=9（数值小者先被收），P0 字体/样式/对齐/颜色可能先于低频 arrange-view 被收；`clipboard` 混着危险 `delete`。
3. 属性台组顺序大体符合 UI-07（`bindingGroup` → `position-size` → `appearance` → 类型专属 → `border-bg` → `pagination` → `advanced`），但 `property-panel.ts:916` 的键是 `flowList`，core 注册表是 `flow-list`，`GROUP_ALIAS` 只登记 `table-settings`，导致搜索门控退化为始终显示；类型专属组分散为 checkbox、code、flowList、div-layout、cell-layout。
4. `pagePane`（`property-panel.ts:1251`）未走分组壳，是平铺 `form`＋`divider`，`pagination`/`advanced` 默认收起与 `PROPERTY_REGISTRY` 搜索对它不生效。
5. `0` 与 `undefined` 已混同：`property-panel.ts:583-586` 内容内边距 `o.contentPaddingTop || undefined` 和 `v === 0 ? undefined : v` 抹掉显式 `0`。
6. C 档不能各自改显示状态：`property-search.ts:applyPropertySearch` 直接写 `el.style.display`，须在单一函数内合并「搜索命中 / C 档覆盖开关 / 当前值是否等于派生默认值」三态，以 `data-prop-*` 标记；「显示更多」复用 `group()` 的 `headerActions`。
7. `group()` 中 `expanded` 是渲染时闭包常量，切换展开态靠整树重绘，搜索走定点更新以保留输入法焦点；「显示更多」应走定点更新。

建议：A/B/C/D 执行顺序为先排除条件门禁已解决项（UI-11）→ 排除强制显式项 → 灰区落 B → 最后才 C（三入口齐备）；危险项不进 C 自动隐藏，仅 A/B＋二次确认。三个待拍板口径：`format-bar` 形态（推荐保留 `::part(format-bar)`、非文本折叠为单行）、`pagePane` 是否纳入同构折叠与搜索（推荐纳入）、`delete` 是否拆出 clipboard（推荐拆为独立危险位）。推荐总结人：WP主持人。

### 2.2 CodeBuddy（元任务边界与判据可判定性）

- 元任务边界不清（最高优先级）：开头「共同优化提示词」与正文「先读源码输出六部分方案」冲突；建议首段分层，本轮产出＝提示词修订版＋分歧清单，规定每轮输出「问题编号＋原文定位＋建议改法＋理由」，总结 bot 只合并不新增观点。
- 铁律散落重复：拆为硬约束清单 C1–C8（附可机检判据/命令）＋决策规则（频度台账＋A/B/C/D）＋交付模板，正文只引编号。
- 判据不可判定/内部张力：≥90% 与 80%/30% 为估值且未给实证来源 → 指定权威源，无实证落 B（升格 6.4 为显式默认）；在 5.1 重申上下文派生只允许模板显式 `{全路径}` 或用户已选字段；补空串/`false`/空数组及嵌套 `options` 删键口径；Round-trip 补 JSON 规范化与比对口径及基线集合；6.3 补点击计数公式与基线；补「搜索命中＞非默认可见＞覆盖开关＞折叠持久化」优先级；UI-07 默认冻结，除非给不可行证据＋owner 确认。
- 补元信息：仓库路径 `/Users/worm/worm-print-platform`；证据优先级「源码＞规范＞测试＞推测，结论附 `file:line`」；收口机制＝3 轮后由总结 bot 输出「合并版提示词 v2＋待确认问题清单」交 owner 拍板。
- 本轮推荐总结人：WP主持人。

### 2.3 Claude（只读评审）

1. C 档判据自相矛盾：5.2「当前值等于默认派生值即隐藏」与 5.3 第 3 条「含历史模板中存量显式配置值必须自动可见」冲突；推荐写死 `已自定义 = hasOwn(options, key) && !isDefaultValue(options[key], default)`，显式等于默认值的键（如 `rotate: 0`）不触发自动展示但往返守恒不删，5.3 改为「非默认的显式配置值」。
2. C 档非 canvas 单包闭环：`property-search.ts:72-100` 与折叠键 `property-group-<key>`（`prop-group.ts:15-28`）均为 Vue 3 共享口径，Vue 3 parity 应升格为必做项，`packages/canvas/src/vue3/*` 属范围内。
3. 搜索命中高亮/强制展开目前不存在，提示词须写明为新增能力：命中时忽略分组折叠态、强制展开并加 `.is-search-hit`，样式只改 `core/src/styles/designer.css`。
4. 工具栏溢出「先收低频」与现状相反，真源在 `core/src/designer/utils/toolbar-overflow.ts`；P0/P1/P2 须作为 tier 字段写入 core 单源链并同步 core 单测。
5. 「统一骨架」需结构化抓手：把「每元素一份声明式分组槽位清单，由统一渲染器按 UI-07 排序」列为评分项，替代 `property-panel.ts` 按类型 `rows.push(group(...))` 堆叠（L508/630/760/814/916/983/1054/1132/1167/1401 等）。
6. 补三条验收口径：默认值自动匹配只只读派生展示、永不写 `options`；往返守恒用 `demos/templates` 全量脚本化 diff；交付物形态为单份评审文档＋待确认问题清单。
- 分组顺序倾向尽量不动 UI-07 七段顺序，仅在「外观」「类型专属组」内部做 B 档折叠；`defaultExpanded` 调参须考虑 localStorage 偏好覆盖（验收用清过 localStorage 的新用户）。
- 本轮推荐总结人：WP主持人（备选 Codex）。

### 2.4 Codex（增量事实与改写）

1. `print-designer.ts:1274` 显示 `.format-toolbar` 是 `renderToolbar(...)` 作为 `formatSection` 嵌入 `.designer-toolbar` 内部，非独立 DOM 层；`::part(format-bar)` 冻结不变、只允许内部重排。
2. `elementPane`（约 L413–L1167）按 `if (type === ...)` 逐条 `rows.push(group(...))`，视觉顺序由 push 顺序决定；支持 Claude 的声明式槽位清单落点。
3. `rotate` 的 0 vs undefined 混同发生在 `rotateCommit`（`v === 0` 归一为 `undefined` 删键），与 `margin` 同属 UI-09 违反点，阶段 1 先修清单应并列两处。
4. `prop-group.ts` 的 `group()` 已有 `headerActions` 参数（advanced 组已传 `group-help`），可直接复用承载「覆盖默认/显示更多」，不新建行容器、不碰 `overflow`。
- 改写建议同元任务边界、C 档判据 `hasOwn(options,key) && currentValue !== factoryValue`、黄金路径计数公式、UI-07 默认冻结。
- 本轮推荐总结人：WP主持人。

### 2.5 主持人第 1 轮归纳

7 条共识改写项（元任务边界前置、约束编号化、现状前置核对项、判据可判定、Vue 3 parity 升格必做、默认冻结 UI-07、补元信息）；两项待收敛分歧（C 档「已自定义」判据、`format-bar` 与 `pagePane` 形态）。

---

## 3. 第 2 轮：收敛

### 3.1 DeepSeek Harness

- **C 档判据收口**：采纳 `hasOwn(options, key) && 归一后 current !== 派生默认`；比较前归一（mm/pt 单位、数字与字符串、布尔 `false`），`0` 有效；只读 `options` 自有键，上下文派生值不参与 `hasOwn` 但需注明「当前为派生值」；显式等于默认键不计入已自定义、不自动显示，往返守恒不删，并补对应验收用例；优先级写死「搜索命中 ＞ 非默认自动显示 ＞ 用户覆盖开关 ＞ 折叠持久化」。
- **`format-bar` 与 `pagePane` 收口**：`format-bar` 明确为内嵌段、不新建 DOM 层、契约不变，font/style/color 常驻，painter/align/border 按 `TOOLBAR_UNITS` tier 收纳；`pagePane` 不纳入 `PROPERTY_REGISTRY`，复用 `group()` 壳与独立页面折叠清单、`page-` 不复用元素折叠键（后经 CodeBuddy/Claude 修正为 `page:*` 命名空间登记）。
- **点击计数公式**：点击 1；打开下拉/弹窗 1、选中项再 1；切面板/页签 1；展开/收起分组或滚过一屏 1；键盘输入与拖拽不计点击但另记操作数；每条黄金路径写算式与基线来源。
- **实证源优先级**：`demos/templates` 统计 ＞ canvas 单测与默认值工厂 ＞ git 提交频次 ＞ 估算；无实证标「估算」并落 B。
- **Round-trip 口径**：`demos/templates` 全量「载入→直接序列化」规范化 JSON diff（键序统一排序、无关空白归一），不增删键。
- **C1–C8 草案**：C1 单位、C2 全路径、C3 单一真源/禁改派产品、C4 分层插件同权、C5 安全同构 i18n、C6 宿主契约/Vue 3 parity、C7 写回/删键/`0`/`undefined`/往返守恒、C8 UI-07~UI-11 结构与搜索；机检只引真实脚本名。
- 推荐总结人：WP主持人。

### 3.2 CodeBuddy

1. 修正 `pagePane` 与 5.4 冲突：保留独立 `page-` 折叠键，但页面项以独立命名空间 `page:*` 登记 `PROPERTY_REGISTRY`/`gateItem`，`searchGroupOf` 可解析，搜索限当前 pane，不污染元素搜索面也不破 5.4。
2. 封闭派生默认值来源：`createDefaultOptions(type)` / `propertyDefault(rk)` / 已登记上下文规则三源；判定收敛为纯函数 `isCustomized(options, key, ctx)`，单测矩阵覆盖显式 `0`/`false`/空串/空数组、字符串数字与 mm/pt 归一、显式等于默认、未设 `undefined`。
3. 补覆盖开关生命周期：仅编辑会话 UI 态，不写模板 JSON、不占 `property-group-<key>`；关闭或重置回出厂值后自动收回；「显示更多 (N)」只计非默认字段。
4. 阶段 0 作为阶段 1 入口条件：`contentPadding`/`margin`/`rotateCommit` 的 `0` 抹键与 `flowList` 组键别名不一致先修＋补测试。
5. 删除项：四节两级位置表、五节档位定义、6.1 仲裁优先级多处散文重述，统一并入 C1–C8＋决策规则。
- 推荐总结人：WP主持人。

### 3.3 Claude

1. `page:*` 进 `PROPERTY_REGISTRY` 需独立检索作用域：注册表条目加 `scope: 'element'|'page'`，`searchProperties(text, scope)` 按 scope 过滤、`searchGroupOf` 同步；属 core 导出与 Vue 3 公共改动，须列 parity 同步清单与三语 keywords。
2. 收窄归一与 C 档适用面：默认判定以 `Object.is` 为基线，仅注册表显式声明 `normalize` 的字段才做单位/类型归一；C 档仅适用 `options` 顶层键，嵌套（`tableRows` 单元格、`flowList` 内）只允许 A/B。
3. 搜索强制展开为临时视图态，不改写持久折叠键，清空搜索恢复原折叠态；「显示更多 (N)」计数在编辑为非默认值后即时刷新，与搜索共用同一定点更新入口，列为验收用例。
4. C1–C8 机检命令不写猜测的测试文件名，只引用 `package.json` 真实脚本名，具体测试文件由方案作者读仓库后填入。
- 推荐总结人：WP主持人。

### 3.4 Codex

1. `format-bar` 内部重排 P0 保护：P0 单元（字体/字号/粗体/颜色/对齐）标记不可被「更多」收纳，仅 painter/边框预设降入溢出链。
2. Vue 3 parity 列为必检清单，列出需同步的 `packages/canvas/src/vue3/*` 文件（由方案作者读仓库后填），作为 C6 机检条目，不得只说「评估」。
3. 搜索缓存按 scope 分 key：`property-search.ts` 的 `CACHE` key 带 `scope`，避免 `page:*` 与元素项互相污染。
4. 交付物形态写死：本次＝提示词修订版 v2＋待确认问题清单（每题带推荐选项），不含六部分方案、不改代码。
- 推荐总结人：WP主持人。

### 3.5 主持人第 2 轮归纳

两项分歧全部收口；判据与机制写死（点击公式、实证源、Round-trip 口径、覆盖开关生命周期、搜索临时视图态、派生默认三源封闭）；C1–C8 定案；阶段 0 前置修复；默认冻结 UI-07；交付物形态写死。

---

## 4. 第 3 轮：定稿

### 4.1 DeepSeek Harness（完整 v2 草案）

给出按「元任务边界 → C1–C8 → 决策规则 → 六部分交付模板 → 待确认问题清单」排列的 v2 草案，每条标注 `[保留]/[改写]/[新增]`。其中 §0 原写「不读写仓库」（后被 Claude 修正为「只读核对、不写文件」），§5 列 Q1–Q7。推荐总结人：WP主持人。

### 4.2 CodeBuddy（4 处补漏）

1. §4/§5 标明归属为下游任务交付物，本轮不产出；Q2/Q3（`rotate:0`、`margin:0`）从待确认降级为「已由 C7/阶段 0 裁定，仅列验收用例」，Q1/Q4/Q5/Q6/Q7 保持待确认。
2. C8 补回编号合并时遗漏的 UI-04（浮层挂 shadow root、祖先禁 `overflow: hidden`）、UI-05（真实浏览器验收不可由单测替代）、UI-06（单一骨架、不新造外层面板/第二套页签/搜索框）、UI-12（插件 `renderProperty` 挂 `.property-content`），并保留整树重绘约束（焦点不丢、滚动位置与图层列表不回顶、已展开分组不闪回）。
3. C3/C5 补冻结量与派生顺序（55 令牌名/8 `::part` 名冻结、先构建 core 再 `npm run styles -w @worm-print-platform/canvas`、禁手改派生产物；既有 `property-group-<key>` 与 Vue 3 共享、group key 不重命名、i18n 三语键 `locale-keys.json` + `zh/en/th`）。
4. 阶段 0 验收闭环：须附「修复前复现用例 → 修复后回归用例」，并与 C7 往返守恒共用同一 `demos/templates` 全量 diff 基线。
- 推荐总结人：WP主持人。

### 4.3 Claude（5 处增量）

1. 修正 §0 自相矛盾：「不读写仓库」与「结论附 `file:line`」冲突，改为「只读核对仓库、不写入任何文件、不改代码；读写仓库与产出六部分方案属下游任务」。
2. C 档与实证挂钩：收紧 5.2「覆盖率 ≥90%」——只有具备实证来源的字段才可进 C，估算字段一律 B。
3. C6 同步面补 `packages/canvas/src/vue3/toolbarOverflow.ts`。
4. §5 补 Q8（目标打印机空值语义，推荐保留常驻行并以占位提示写明「空值＝系统默认打印机」，不纳入 C 档）与 Q9（Vue 3 同步落地阶段，推荐与 canvas 同阶段同步改）。
5. 交付物补「变更记录表」（原文条款 → v2 位置 → 保留/改写/新增/删除）与文末自检清单；总结 bot 只合并不新增观点。
- 推荐总结人：WP主持人。

### 4.4 Codex（3 处最终一致性收口）

1. §0 读写仓库口径统一为「本轮只读核对、不写文件、不改代码；`file:line` 仅用于引用现有源码/规范作为证据」。
2. 交付模板 §2 注明 `.format-toolbar` 是 `.designer-toolbar` 内嵌段（`print-designer.ts:1274`），重构只调其内部 `ft-group` 单元顺序与 `display`，不新建独立 DOM 层、不移出 `::part(format-bar)` 范围。
3. C8 UI-05 真实浏览器验收留证形式：每项验收附一张对应截图，文件名按 `acceptance-<模块>-<点>.png` 固定命名，存入 `testing/harnesses/`，作为验收证据而非代码改动。
- 推荐总结人：WP主持人。

---

## 5. 最终交付：提示词修订版 v2

### §0 元任务边界 [新增]
- 本次产出＝**提示词修订版 v2 ＋ 待确认问题清单（每题带推荐选项）**；**只读核对仓库、不写入任何文件、不改代码、不产出六部分方案**。读写仓库与产出六部分方案属修订后提示词驱动的下游任务。
- 每轮讨论输出格式：问题编号＋原文定位＋建议改法＋理由；总结 bot 只合并去重与标分歧，不新增观点。
- 证据优先级：源码 ＞ 规范 ＞ 测试 ＞ 推测；结论附 `file:line`（仅用于引用现有源码/规范，不指向新建文件）。仓库路径 `/Users/worm/worm-print-platform`。

### §1 范围与路径 [保留＋补项]
- 目标：`packages/canvas/src/print-designer.ts`、`shell/*`、`host-contract.ts`、`packages/canvas/src/vue3/*`（**必做 parity 清单**）、`packages/core/src/designer/utils/toolbar-overflow.ts`、`property-search.ts`、`packages/core/src/styles/*`。
- 非目标：纸张分页算法、render/client 出纸、存量模板迁移、插件业务渲染（`renderCanvas`）。
- 严格区分工作台 UI「顶部/底部」与纸张页眉/页脚（`template.header/footer`，mm 分页保留区）。

### §2 硬约束 C1–C8 [改写：原文二～六节散文合并为编号，正文只引编号]
- **C1 单位铁律**：几何 mm、字号/边框 pt；面板 CSS px 写回前经 `unit-system.ts` 换算。
- **C2 表达式全路径**：`dataSourceVersion: 2` 强制 `{全路径}`、循环相对全路径；禁 `fields[0]`/首数组兜底/裸短字段/隐式推断；历史无标记模板零迁移。
- **C3 单一真源与派生产物**：55 项语义令牌名、8 个 `::part` 名冻结，只追加或内部重排；样式只改 `core/src/styles/theme.css` 与 `designer.css`，先构建 core 再 `npm run styles -w @worm-print-platform/canvas`，禁手改派生产物/`dist/`。
- **C4 分层与插件同权**：`core → plugin-kit → canvas → 宿主` 单向；插件 `renderProperty` 挂 `.property-content`（UI-12），不得写回绕过 `ctx.update`/`store`。
- **C5 安全同构与文案**：禁 `eval`/`new Function`/未净化 HTML；i18n 三语键同步 `locale-keys.json` + `zh/en/th`；既有 `property-group-<key>` 折叠键与 Vue 3 共享，group key 不得重命名。
- **C6 宿主契约＋Vue 3 parity 必做**：`host-contract.ts` 公开 API/事件（bubbles＋composed）冻结；列出并同步 `packages/canvas/src/vue3/*` 文件（含 `vue3/toolbarOverflow.ts`、`vue3/print-designer.vue`、`vue3/property-panel.vue` 等，方案作者读仓库后填全），与 canvas 同阶段改，不另开阶段。
- **C7 写回/删键/守恒**：写回出厂值＝删键；`0` 与 `undefined` 严禁 `??`/`||` 归并，同口径覆盖空串/`false`/空数组与嵌套 `options`；重置落点按 `createDefaultOptions`/`propertyDefault`；`demos/templates` 全量「载入→直接序列化」规范化 JSON diff（键序排序、无关空白归一），不增删键、不静默迁移裸 key。
- **C8 UI 结构与搜索契约**：显式列出 UI-04（浮层挂 shadow root、祖先禁 `overflow: hidden`）、UI-05（真实浏览器验收不可由单测替代）、UI-06（单一骨架，不新造外层面板/第二套页签/搜索框）、UI-07～UI-11（分组顺序、同类同形、空态与条件门禁）、UI-12（插件属性页）；整树重绘须保焦点不丢、滚动位置与图层列表不回顶、已展开分组不闪回。
- 机检只引 `package.json` 真实脚本名，具体测试文件由方案作者读仓库后填入。

### §3 决策规则 [改写]
- **仲裁优先级（置开头）**：核心能力与数据/契约完整 ＞ 历史模板与宿主兼容 ＞ 步骤减少 ＞ 视觉整洁。任何「为少一行 UI」导致已生效非默认值看不见/改不着/重置不了即判方案缺陷。
- **频度台账**：三维（必经性＞覆盖率 ≥80%/30~80%/<30%＞误触代价）→ P0–P3；实证源 `demos/templates` 统计 ＞ canvas 单测与默认值工厂 ＞ git 提交频次 ＞ 估算；标「估算」或**无实证一律落 B，只有具备实证来源的字段才可进 C**（收紧 ≥90% 口径，防估算绕过灰区）。
- **A/B/C/D 执行顺序**：先条件门禁（UI-11 已解决的场景不重复包装）→ 强制显式项 → B（灰区默认落 B）→ C（三入口齐备）→ D（合并保原 key/删键/重置语义）。危险操作不进 C，仅 A 或 B＋二次确认。
- **C 档判据**：纯函数 `isCustomized(options, key, ctx) = hasOwn(options, key) && !Object.is(归一后 current, 派生默认)`；以 `Object.is` 为基线，仅注册表显式声明 `normalize` 的字段做单位/类型归一；仅适用 `options` 顶层键（`tableRows` 单元格、`flowList` 内只允许 A/B）；显式但等于出厂值的键不计入「已自定义 N」、不触发自动显示，但往返守恒不删。
- **派生默认三源封闭**：`createDefaultOptions(type)` / `propertyDefault(rk)` / 已登记上下文规则；只读展示、不写回 `options`、注明「当前为派生值」。
- **显隐优先级写死**：搜索命中 ＞ 非默认自动显示 ＞ 用户覆盖开关 ＞ 折叠持久化。
- **机制写死**：覆盖开关仅编辑会话 UI 态、不写 JSON、不占 `property-group-<key>`；复用 `group()` 的 `headerActions`，关闭或重置回出厂即收回；「显示更多 (N)」只计非默认字段；与搜索共用同一定点更新入口、不整树重绘、编辑后即时刷新计数；搜索命中忽略折叠态、临时展开＋`.is-search-hit` 高亮（样式仅改 `core/src/styles/designer.css`），清空搜索恢复原态，折叠键只由点击分组头写入。
- **页面属性**：保留独立 `page-` 折叠键，以 `page:*` 登记 `PROPERTY_REGISTRY`/`gateItem`；注册表加 `scope: 'element'|'page'`，`searchProperties(text, scope)`、`searchGroupOf` 按 scope 过滤，`property-search.ts` 的 `CACHE` key 带 scope；搜索限当前 pane；core 导出与 Vue 3 同步。
- **分组顺序**：默认冻结 UI-07 七段，仅「外观」「类型专属组」内部做 B 档折叠；确需重排必附「现行→新」对照表、理由、规范文本与既有测试断言同步清单。建议以「每元素一份声明式分组槽位清单＋统一渲染器」为评分项，替代 `elementPane` 按类型 push 堆叠。
- **`format-bar`**：确认为 `.designer-toolbar` 内嵌段（`print-designer.ts:1274`），只调其内部 `ft-group` 顺序与 `display`，不新建 DOM 层、不移出 `::part(format-bar)`；P0（字体/字号/粗体/颜色/对齐）不可进「更多」，painter/边框预设入溢出链由 core `TOOLBAR_UNITS` tier 控制（数值小先收，允许重排）；窄屏验收 P0 不进更多。
- **黄金路径点击公式**：点击 1；打开下拉/弹窗 1、选中再 1；切面板/页签 1；展开/收起分组或滚过一屏 1；键盘输入与拖拽不计点击另记操作数；每条写算式与基线来源，主任务总成本降幅目标 ≥25% 或减少弹窗/分组切换次数。
- **阶段 0（阶段 1 入口条件）**：`contentPadding`/`margin`/`rotateCommit` 的 `0` 抹键、`flowList` 组键与 core `flow-list` 别名不一致，先修＋补「修复前复现→修复后回归」用例，并与 C7 往返守恒共用同一 `demos/templates` 全量 diff 基线。
- **阶段划分**：阶段 1 重排/不隐藏/同步规范测试 → 阶段 2 共享层 C 档机制（`property-search.ts`/`prop-group.ts`） → 阶段 3 按白名单分批 B/C/D；每阶段列精确文件路径、是否改 styles 派生/i18n 三语/plugin-kit/Vue 3。

### §4 六部分交付模板 [保留，均为下游任务交付物，本轮不产出]
1）现状盘点＋问题清单（`file:line`）2）新布局蓝图（组默认态/空态让位/溢出收纳序，注明 `.format-toolbar` 为内嵌段、只调 `ft-group`）3）字段级处置总表（12 列原样）4）核心能力零丢失映射表＋黄金路径步骤对比表 5）分阶段落地计划（文件级）6）验收与测试方案：`core`/`plugin-kit`/`canvas`/`contract` 单测、`test:tokens`、`verify:i18n`、`test:pagination`、`test:table-compat`、全路径校验、真实浏览器 UI-05 验收；每项验收附截图，按 `acceptance-<模块>-<点>.png` 命名存入 `testing/harnesses/`，作为证据而非代码改动。

---

## 6. 待确认问题清单

| 编号 | 问题 | 推荐选项 | 状态 |
| --- | --- | --- | --- |
| Q1 | 工具栏新增「元素插入」主入口？ | A：与左栏素材台并存 | 待 owner 拍板 |
| Q2 | `rotate:0` 按 C 档？ | 是（已由 C7/阶段 0 裁定） | 已裁定，仅列验收用例 |
| Q3 | 显式 `margin:0` 写回？ | 保留（已由 C7/阶段 0 裁定） | 已裁定，仅列验收用例 |
| Q4 | 危险删除仅高级组收起＋确认？ | A：是 | 待 owner 拍板 |
| Q5 | 是否先不做 D 档合并？ | B：先不做 | 待 owner 拍板 |
| Q6 | 左栏素材台按频度重排？ | A：是 | 待 owner 拍板 |
| Q7 | `format-bar` 备选整条并回单行？ | 取内嵌段重排，不并单行 | 待 owner 拍板 |
| Q8 | 目标打印机空值语义？ | A：保留常驻行，占位提示「空值＝系统默认打印机」，不纳入 C 档 | 待 owner 拍板 |
| Q9 | Vue 3 轨同步落地阶段？ | A：与 canvas 同阶段同步改，不另开阶段 | 待 owner 拍板 |

---

## 7. 变更记录表与自检清单

### 7.1 变更记录表（原文条款 → v2 位置 → 处置）

| 原文条款 | v2 位置 | 处置 | 说明 |
| --- | --- | --- | --- |
| 开头「共同优化提示词」与正文「先读源码输出六部分方案」混写 | §0 | 改写 | 明确本轮＝提示词 v2＋待确认清单，只读核对、不写文件、不改代码 |
| 一、任务对象与范围 | §1 | 保留＋补项 | 补 `vue3/*` 必做 parity、`core` 溢出真源、styles 真源 |
| 二、不可谈判铁律（6 条散文） | §2 C1–C8 | 改写 | 编号化并补机检约束；冻结量与派生顺序写入 C3/C5；Vue 3 必做写入 C6 |
| 三、布局统一原则 | §2 C8＋§3 分组顺序/`format-bar` | 改写 | UI-04/05/06/12 显式补齐；默认冻结 UI-07；声明式槽位清单列为评分项 |
| 四、上下分区判断标准 | §3 频度台账＋点击公式＋`format-bar` | 改写 | 实证源分级、C 档需实证、点击计数公式、P0 不可进溢出 |
| 五、默认值匹配与省略规则 | §3 C 档判据/派生三源/显隐优先级/机制写死 | 改写 | 消除显式等于默认的自相矛盾；`Object.is` 基线；顶层键限定；覆盖开关生命周期 |
| 六、核心能力保全与黄金路径 | §3 仲裁优先级＋§4 模板 | 保留＋改写 | 优先级置开头；5 条路径与保全表保留为下游交付模板 |
| 七、六部分交付物格式 | §4 | 保留 | 标明为下游任务交付物，本轮不产出 |
| 新增：阶段 0、待确认清单、变更记录与自检 | §3/§6/§7 | 新增 | 前置修复、Q1–Q9（每题带推荐项）、对照表与自检 |

### 7.2 自检清单
- [x] C1–C8 齐全，每条有可机检判据/命令来源口径
- [x] 六部分交付模板齐全（属下游任务）
- [x] 待确认问题清单每题带推荐选项（Q2/Q3 已裁定并注明）
- [x] 三轮讨论完整留档、每轮统一推荐总结人 WP主持人
- [x] 本次未改规范、未改代码（仅新增本记录文档并在 `tasks.md` 登记位置）

> 本轮推荐总结人（三轮一致）：WP主持人。最终归纳已完成，待 owner 对 Q1/Q4/Q5/Q6/Q7/Q8/Q9 拍板后，再用 v2 驱动下游六部分方案设计。
