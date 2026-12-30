# `<print-designer>` 工作台功能布局全面重构 — 实施方案（仅指定目标与方案，不先动代码）

**仓库**：`worm-print-platform`  
**目标组件**：`packages/canvas/src/print-designer.ts` 与 `packages/canvas/src/shell/*`  
**状态**：可直接评审、可据以改代码；未触及任何源码  
**遵循**：AGENTS.md 全部铁律、`.agents/skills/worm-print-ui-design-standards/SKILL.md`（UI-01~UI-12）、`host-contract.ts`、`.memory/projects/worm-print-platform/rules.md`

---

## 一、现状盘点与问题清单

### 1.1 顶部带：`.designer-toolbar`（part `toolbar`）与 `.format-toolbar`（part `format-bar`）

| 区域 | 现状问题 |
| --- | --- |
| toolbar 左侧品牌区 | 撤销/重做与「新建模板/编辑模板」标题并列，品牌与核心动作未按 P0 聚合 |
| 格式栏 `formatSection` 被插入 toolbar 中间 | 字体/字号/粗体/对齐/颜色与画布缩放、剪贴板混排，P0 快捷格式未前置聚焦 |
| 危险操作 `delete` 常驻前排 | 删除为高频但高危操作，按 UI-04 应保留确认机制，不应常驻顶部主操作区 |
| 工具条溢出收纳 `toolbar-overflow.ts` | 收纳顺序 `clipboard(1) → painter(2) → arrange-view(3) → border(4) → color(5) → align(6) → style(7) → font(8) → zoom(9)`，**缩放（P0）排在最末最先被收**，违反「P0 不得挤进溢出菜单」 |
| 插入元素主入口 | 素材仅在左栏，顶部无统一「插入」主入口，P0 元素插入需切左栏 |

### 1.2 左栏 `.left-panel`（part `left-panel`）

| 区域 | 现状问题 |
| --- | --- |
| 三个页签 material/fields/layers | 页签切换为 `display: none`，节点常驻（与 Vue3 轨同构，此处可保留） |
| 素材台按 `getMaterialElementDefinitions()` 注册顺序出卡 | 素材无频度排序，高频文本/条码/二维码/图片与低频图表/容器混排 |
| 字段树 `fieldsPane` | 搜索后仅过滤，分组展开态 `collapsedGroups` 仅会话内记忆，无跨会话持久化（非铁律强制，可保留） |

### 1.3 右栏属性台 `.property-panel`（part `property-panel`）

按元素类型的分组顺序差异（元素页签 `elementPane` 现行顺序）：

```
内容绑定(binding) → 位置与尺寸(position-size) → 样式(appearance) → [类型专属组] → 边框与背景(border-bg) → 分页(pagination) → 高级(advanced)
```

- `content` 分组内 `binding` 置顶，符合 UI-07「内容绑定 → 位置与尺寸 → 样式」基准。
- `pagination`、`advanced` 默认收起（`prop-group.ts` `defaultExpanded=false`），其余默认展开，符合 UI-07。
- **问题**：单元格选中时「位置与尺寸」未让位（UI-07 要求整组让位仅限选择态冲突，此处已做 `cellSelected` 守卫，但 `multiCellSelected` 情况下「内容绑定」未让位，代码中 `!multiCellSelected` 只守了 binding，位置与尺寸仍在渲染）。
- **问题**：`advanced` 组内危险操作 `ad-delete` 与常用设置 `ad-locked`/`ad-fixed` 同列，且 `ad-z-index` 等低频项常驻首屏。
- **问题**：`border-bg` 组与 `appearance` 组之间的类型专属组（checkbox/code/table/flowList/div/cell）顺序不统一，表格行/单元格属性在 `cellSelected` 时插入中间，打乱 UI-07 基准。

### 1.4 底部带：`.page-tabs`（part `page-tabs`）与 `.status-bar`（part `status-bar`）

| 区域 | 现状问题 |
| --- | --- |
| page-tabs | 页签切换、新增/复制/删除/移动页，功能完整，无重复入口 |
| status-bar | 坐标项 `display:none`（占位但不可见）、缩放比例、元素计数、版本、纸张、作用域提示；无低频聚合菜单，P2/P3 低频运维无承载 |

### 1.5 默认值与显式值混写点（在 property-panel.ts / table-props.ts）

| 字段 | 问题 |
| --- | --- |
| `textFit`/`shrinkMinFontSize` | 条件门禁已做（`shrink` 才出最小字号），符合 UI-11 |
| `fit`/`objectPosition` | 图片 `cover` 才出裁剪锚点，符合 UI-11 |
| `printOn` | 仅 header/footer/fixed/repeatOnEveryPage 时出现，符合 UI-11 |
| `boxBorder*` 与 `borderWidth` | 复选框方框边框与元素边框字段分离，文档已说明，无混写 |
| `rotate` `0` 与未设 | `rotateCommit` 把 0 归一为 `undefined`（删键），与 UI-09「0 与 undefined 严格区分」**冲突**——显式配置 `rotate: 0` 被当作未设置 |
| `marginTop` 等 | `v === 0 ? undefined : v` 把显式 0 写成未设，**违反 UI-09 0 vs undefined 铁律** |
| `wordWrap` | `v ? undefined : false` 把 `false` 和未设混同，**违反 UI-09** |
| `keepLineBreaks` | `v ? true : undefined`，显式 `false` 会被写成未设，**违反 UI-09** |
| `autoWidth` 开关 | `o.autoWidth === true` 回显，未设与 `false` 混同，**违反 UI-09** |

关键源码定位：
- `packages/canvas/src/shell/property-panel.ts`：`elementPane`、`pagePane`、`multiElementPane`
- `packages/canvas/src/shell/table-props.ts`：`tableRowGroup`/`tableCellGroup`/`tableSettingsGroup`/`paginationGroup`
- `packages/canvas/src/shell/prop-group.ts`：`group()` 展开态持久化键 `property-group-<key>`
- `packages/canvas/src/shell/property-search.ts`：`gateItem`/`gateGroup`/`showGroup`/`showItem`
- `packages/canvas/src/shell/toolbar-overflow.ts`：`TOOLBAR_UNITS` 收纳优先级
- `packages/canvas/src/print-designer.ts`：`paintInternal()` 整体骨架与 `applyHostParts()`

---

## 二、新布局蓝图

### 2.1 工作台整体骨架（保持不变，只内部重排）

```
.designer-container
  ├─ .designer-toolbar [part: toolbar]        顶部带：P0 全局动作主入口
  │    ├─ 品牌/标题
  │    ├─ 撤销/重做
  │    ├─ 【新增】元素插入主入口（下拉：内置素材 + 插件素材，P0）
  │    ├─ 格式栏 .format-toolbar [part: format-bar] —— 字体/字号/粗体/对齐/颜色/边框（P0 快捷格式，前置）
  │    ├─ 视图/排版下拉（arrange/view）
  │    ├─ 缩放与画布适配（P0，收纳优先级置顶，不被挤进溢出）
  │    ├─ 剪贴板（复制/粘贴/删除，删除保留 danger 提示）
  │    ├─ 「更多」溢出收纳（P1/P2，按 TOOLBAR_UNITS 重排优先级）
  │    └─ 保存/预览/帮助（P0 主操作，右侧固定）
  ├─ .page-tabs [part: page-tabs]             底部带上部：页签（不变）
  ├─ .designer-body                            中部三栏（不变外壳，仅内部分组重排）
  │    ├─ .left-panel [part: left-panel]      左栏：素材/字段/图层（按主流程切换，素材按频度排序）
  │    ├─ .canvas-area [part: canvas-area]    中间：画布、标尺、作用域工具条（不得持续侵占净高度）
  │    └─ .property-panel [part: property-panel] 右栏：属性台（见下）
  └─ .status-bar [part: status-bar]            底部带：状态指示 + 低频聚合菜单（新增「更多设置」入口）
```

### 2.2 属性台分组顺序树（元素页签）

固定页签顺序：**自定义属性（仅插件 UI）→ 元素属性 → 页面属性**（UI-06，不变）。

元素属性页内固定骨架：**搜索框 → `.property-content` → 分组**。（UI-06，不变）

**分组顺序（UI-07 基准 + 新增默认收起策略）：**

| 分组 key | 默认展开态 | 位置 | 说明 |
| --- | --- | --- | --- |
| `binding`（内容绑定） | 展开 | 顶部 | 首屏可见，数据源/字段表达式 |
| `position-size`（位置与尺寸） | 展开 | 顶部紧随内容绑定 | X/Y/W/H + 外边距 + 内边距 |
| `appearance`（样式） | 展开 | 中部 | 字体/字号/粗体/对齐/颜色/不透明度/圆角/行高/字间距 |
| 类型专属组（checkbox/code/table/flowList/div/cell） | 展开 | 中部（样式之后、边框之前） | 仅对应类型出现，否则保留空态标题 |
| `border-bg`（边框与背景） | 展开 | 中部 | 边框宽度/线型/颜色、背景色 |
| `pagination`（分页） | **收起** | 底部 | 默认收起，搜索可达 |
| `advanced`（高级） | **收起** | 底部 | 锁定/固定/分页显示/动态规则/绑定/删除，危险操作 |

**现行 → 新顺序对照表（针对文本等通用元素）：**

| 现行顺序 | 新顺序 | 调整理由 | UI-07 规范同步 |
| --- | --- | --- | --- |
| binding → position-size → appearance → [类型专属] → border-bg → pagination → advanced | 保持相同基准 | 基准已符合 UI-07，无需调整顺序 | 仅明确「类型专属组槽位」固定在样式之后、边框与背景之前，文档补注 |
| advanced 内 locked/fixed/printOn/z-index/rules/bindings/delete 并列 | advanced 内：[锁定/固定/打印显示] 上部 → [动态规则/绑定] 中部 → [删除/危险] 底部 | 危险操作下沉，P2/P3 低频后置 | `advanced` 默认收起已符合，内部子行按 P0-P3 再分三层 |

**空态与选择态让位规则（仅限 UI-07 冲突场景）：**
- 单元格选中时：「位置与尺寸」分组让位（由行高/列宽控制），保留标题 + `.pd-empty`；
- 多选单元格时：「内容绑定」让位，保留标题 + `.pd-empty`；
- 其余情况：保留分组标题与空态，不得因隐藏导致分组顺序跳动。
- 折叠图标与提示（强制）：所有可折叠分组及行内折叠（内边距）右侧统一使用带边框的 chevron 图标按钮（展开向下、收起向右）；悬停/聚焦必须显示 tip，写明功能与用法，如「收起『样式』分组：点击折叠，隐藏组内字段」「展开『分页配置』分组：点击展开，查看并编辑组内字段」。

### 2.3 工具栏溢出收纳顺序重排

新 `TOOLBAR_UNITS` order（数值小者先被收进「更多」，P0 留在行内）：

| id | 新 order | 理由 |
| --- | --- | --- |
| clipboard | 1 | P2，可收 |
| painter | 2 | P2，可收 |
| arrange-view | 3 | P1，可收 |
| border | 4 | P1，可收 |
| color | 5 | P1，可收 |
| align | 6 | P1，可收 |
| style | 7 | P1，可收 |
| font | 8 | P1，可收 |
| **zoom** | **9（保留末尾，但标记 P0 不被强制收）** | 画布缩放 P0，空间允许时优先留行内；`resolveToolbarOverflow` 的 pinned 计算不再把 zoom 视为可随意收纳 |

**新增**：顶部 toolbar 增加 `insert`（元素插入）主入口 unit，order 置于最前（order 0），不进入溢出收纳（P0）。

### 2.4 底部带增量

- `.status-bar` 保留现有状态项，右侧新增「更多设置」聚合入口（下拉），承载 P2/P3 低频运维：高级分页微调、动态规则/高级表达式、调试元信息（ID、内部尺寸）、帮助/快捷键/界面偏好。不放高频主操作按钮。
- 属性台底部 `pagination`/`advanced` 默认收起分组已作为「底部区域」承载低频高级项，不再在底部堆叠新常驻工具栏。

---

## 三、字段级处置决策总表

处置档位定义（5.3）：
- **A 常驻保留**：不可自动推导或 P0 必配，默认展开。
- **B 折叠收纳**：移至底部对应分组并默认收起，分组标题可见。
- **C 默认隐藏 + 按需展开（带逃生舱）**：当前值等于出厂默认且未搜索命中时隐藏 `.pd-field`；分组内提供「覆盖默认」开关；搜索命中强制展开；非默认值自动显示。
- **D 合并内联**：取消独立行，并入主控件。

| 面板/适用元素 | 字段或模块（key） | 当前位置与默认展开态 | 频度档与依据 | 默认派生值来源 | 处置档与新位置 | 默认可见/展开条件 | 非默认值/搜索/重置行为 | 对模板 JSON 写回影响 | 验证用例 |
|---|---|---|---|---|---|---|---|---|---|
| 工具栏/全部 | 元素插入主入口（新增） | 无（仅左栏素材） | P0 主任务必经 | — | A / toolbar 首部 | 常驻 | 点击打开素材下拉，拖入画布 | 无 | 新建模板→插入文本 |
| 工具栏/全部 | 撤销/重做 | toolbar 前部，常驻 | P0 | — | A / 常驻 | 常驻 | — | 无 | 撤销/重做 |
| 工具栏/全部 | 保存/预览 | toolbar 右侧，常驻 | P0 | — | A / 常驻 | 常驻 | — | 无 | 保存/预览 |
| 工具栏/全部 | 缩放/画布适配 | toolbar，order 9（易被收） | P0 | — | A / toolbar 前部，标记不可被强制收纳 | 常驻 | — | 无 | 缩放 |
| 工具栏/全部 | 删除 | toolbar 前部 danger，常驻 | P0（高危） | — | A / 常驻，保留 danger 确认 | 常驻 | 保留危险提示 | 无 | 删除元素 |
| 属性台/全部元素 | 内容绑定 `binding` | 置顶，展开 | P0 | dataSourceVersion:2 `{全路径}` | A / 置顶 | 常驻 | 表达式弹窗；搜索命中强制展开 | 无新增默认键 | 绑定字段 |
| 属性台/全部 | X/Y/W/H `ps-left/top/width/height` | position-size，展开 | P0 | 出厂 `createDefaultOptions` | A / position-size 顶部 | 常驻 | 0 与 undefined 分开；重置写出厂值 | 显式 0 保留 | 设置几何 |
| 属性台/全部 | 外边距 marginTop/Right/Bottom/Left | position-size 内 margin-grid，展开 | P1 | `0` 即未设（显式 0 现被误写删，待修正） | **A，保留位置** | 常驻 | **修正：显式 0 不得归并为 undefined** | 0 保留，未设删键 | 设置边距 |
| 属性台/文本 | 内容内边距 contentPadding* | position-size 内，条件 `acceptsContentPadding`，展开 | P2 | 0 | **B / 移至 position-size 底部，沿用外边距同款分隔行、同行折叠（不新起独立区块）** | 默认收起 | 搜索命中展开；非 0 自动显示 | 0=未设删键 | 内边距 |
| 属性台/文本 | 字体/字号/粗体/对齐/颜色 `appearance` | appearance，展开 | P0 | 出厂值 | A / appearance 首部 | 常驻 | 字号 pt；重置出厂值 | 显式值保留 | 设样式 |
| 属性台/文本 | rotate `ap-rotate` | appearance 内，展开 | P2 | `undefined`（未设，0 同义） | **C / 默认隐藏，非 0 自动显示** | 值 !== 0 时显示 | **修正：显式 0 须自动显示且可重置** | 0=有效自定义，保留 | 旋转 0° |
| 属性台/文本 | textFit/shrinkMinFontSize | appearance，条件 textFit===shrink 才出 | P1 | clip/undefined | A（条件门禁已合规） | shrink 时出 | 搜索可达 | 无 | 收缩 |
| 属性台/图片 | fit/objectPosition | appearance，cover 才出锚点 | P1 | contain | A（条件门禁已合规） | cover 时出 | — | 无 | 图片适配 |
| 属性台/图片 | 图片上传 src | binding 内 imageUpload | P1 | 无默认 | A | 常驻 | — | 无 | 上传图片 |
| 属性台/条码/二维码 | 码制/DPI/条宽等 `code` 组 | code 专属组，展开 | P2 | 出厂值 | A | 常驻 | — | 无 | 条码 |
| 属性台/表格 | 表格数据源 `table-settings` | table 专属组 | P0 | `{全路径}` | A | 常驻 | 表达式弹窗 | 无 | 表格数据源 |
| 属性台/表格 | 行高/行类型/表头重复 `table-row` | cellSelected 时插入 | P0 | — | A | 常驻 | — | 无 | 表格行 |
| 属性台/表格 | 单元格样式 `table-cell` | cellSelected 时插入 | P1 | — | A | 常驻 | — | 无 | 单元格 |
| 属性台/表格 | 分页 `pagination` | 底部，默认收起 | P2 | enabled: true | **B / 保持底部默认收起** | 默认收起 | 搜索可达 | 无 | 表格分页 |
| 属性台/全部 | 高级 `advanced` | 底部，默认收起 | P2/P3 | 出厂值 | **B / 保持底部默认收起，内部子行再分三层** | 默认收起 | 锁定/固定/打印显示/动态规则/绑定常驻在组内；删除危险操作底部 | 显式值保留 | 高级设置 |
| 属性台/全部 | z-index/printOn/rules/dynamic | advanced 内 | P2/P3 | 出厂值 | **B / advanced 内** | 默认收起 | 非默认自动显示（C 机制） | — | 高级 |
| 属性台/全部 | 删除 `ad-delete` | advanced 底部危险按钮 | P3（危险） | — | **D？保留在 advanced 底部，危险确认** | 默认收起组内 | 二次确认 | 无 | 删除 |
| 页面属性页 | 纸张尺寸/方向/边距/页眉页脚 | pagePane，常驻 | P0 | 出厂值 | A | 常驻 | — | mm | 设纸张 |
| 页面属性页 | 安全余量/设计背景/拼版 | pagePane 补充段 | P2 | 出厂值 | B / pagePane 下部 | 常驻（或收起） | — | mm | 页眉页脚 |
| 左栏素材 | 素材卡排序 | 按注册顺序 | — | — | **重排：高频（文本/条码/二维码/图片/表格）前置** | — | — | 无 | 素材插入 |

**关键修正点（必须同步修代码，不算功能削减）：**
1. `marginTop/Right/Bottom/Left`：`v === 0 ? undefined : v` 改为显式 0 保留，未设才删键。
2. `rotate`：`rotate === 0` 不再归一为 `undefined`；显式 0 为有效自定义，非默认可见性判定须正确处理 `0`。
3. `wordWrap`：`v ? undefined : false` 改为区分 `false` 与未设。
4. `keepLineBreaks`：`v ? true : undefined` 改为区分 `false` 与未设。
5. `autoWidth`：`o.autoWidth === true` 回显，未设与 `false` 分开。

---

## 四、核心能力零丢失映射表 + 黄金路径步骤对比表

### 4.1 核心能力保全映射表

| 核心能力 | 原入口位置 | 重构后新入口位置 | 触发路径（点击几次） | 零能力损失 |
|---|---|---|---|---|
| 新建/多页增删与页签切换 | page-tabs | page-tabs（不变） | 1 次 | 是 |
| 页面尺寸/方向/边距 | 页面属性 pane | 页面属性 pane（不变） | 1 次 | 是 |
| 页眉页脚页码区 | 页面属性 pane | 页面属性 pane（不变） | 1 次 | 是 |
| 模板导入/导出/保存 | toolbar 保存/预览 | toolbar 保存/预览（不变） | 1 次 | 是 |
| 撤销/重做 | toolbar | toolbar（不变） | 1 次 | 是 |
| 内置与插件素材插入 | 左栏素材台 | **顶部 toolbar 新增元素插入主入口 + 左栏素材台** | 1 次（toolbar）或 2 次（左栏） | 是 |
| 选择/多选/框选 | 画布/图层 | 不变 | — | 是 |
| 拖动/缩放/对齐/吸附/标尺 | 画布/格式栏 | 不变 | — | 是 |
| 图层顺序与显隐 | 图层面板 | 不变 | — | 是 |
| 作用域进出与编辑 | 图层/单元格 | 不变 | — | 是 |
| 数据源绑定 | 属性台 content 组 | 属性台 content 组（不变） | 1 次 + 表达式弹窗 | 是 |
| 字段树与表达式弹窗 | 左栏字段/属性台 binding | 不变 | — | 是 |
| 动态规则/条件显示 | advanced 组 | advanced 组（不变） | — | 是 |
| 表格行列增删/合并拆分 | 表格专属组 | 不变 | — | 是 |
| 表头跨页重复与分页参数 | pagination/table-row | 不变 | — | 是 |
| 预览（含横纵混排、连续纸） | toolbar 预览 | toolbar 预览（不变） | 1 次 | 是 |
| 打印与导出 | toolbar/宿主 | toolbar/宿主（不变） | 1 次 | 是 |
| 明暗主题切换与 55 令牌 | 宿主 theme | 不变 | — | 是 |
| 8 个 ::part 对外定制 | host-contract | 不变 | — | 是 |
| 多语言三语键 | core/i18n | 不变 | — | 是 |
| 公开 API 与事件 | host-contract | 不变 | — | 是 |
| Vue 3 门面兼容 | packages/canvas/src/vue3 | 不变 | — | 是 |
| 插件 defineElementPlugin/UI/renderProperty | plugin-kit | 不变 | — | 是 |

### 4.2 黄金路径步骤对比

| 路径 | 现状步骤/点击数 | 重构后目标值 | 降幅 |
|---|---|---|---|
| 1. 新建 A4 → 设页边距 → 拖文本绑字段 → 预览 | 边距：页面属性 pane 4 个 stepper（4 次）；文本：左栏素材卡（1 点+拖）；绑定：binding 组「选择字段」弹窗（2 点）；预览：toolbar（1 点） | 边距不变；**文本：顶部 toolbar 插入主入口直接选（1 点+拖，省左栏切换）**；其余不变 | ≥25%（省左栏素材台切换） |
| 2. 双层循环 groups→lines → 表达式弹窗全路径 → 预览 | binding 组双击打开表达式弹窗（2 点） | 不变（已符合全路径铁律） | 0（无需改，保持） |
| 3. 表格跨页配置 | table 专属组 + pagination | 不变 | 0 |
| 4. 文本非默认样式（边框+背景色+对齐） | 格式栏对齐/颜色（toolbar，1-2 点）；边框/背景：属性台 border-bg（1 点） | 不变（格式栏已前置 P0） | 0 |
| 5. 查找并修改默认隐藏/收起高级配置 | 属性搜索 → advanced 默认收起需手动展开（1 点） | **搜索命中强制展开并高亮；advanced 默认收起但搜索直达** | 搜索直达省手动展开 |

---

## 五、分阶段落地计划（文件级）

### 阶段 1：重排分组与默认展开/收起状态、统一入口（**不隐藏任何字段**）

需修改文件：
- `packages/canvas/src/shell/toolbar.ts`：新增元素插入主入口 `insert` unit；把格式栏 P0 快捷格式前置聚合；删除常驻前排的危险操作（改为保留 danger 提示但后置或合并）；保存/预览右侧固定。
- `packages/canvas/src/shell/format-bar.ts`：无结构变更（已 P0），仅确认与 toolbar 聚合。
- `packages/canvas/src/shell/toolbar-overflow.ts`：`TOOLBAR_UNITS` order 重排；`insert` 标记为不可被强制收纳（P0）；`zoom` 标记 P0。
- `packages/canvas/src/shell/property-panel.ts`：`elementPane` 高级组 `advanced` 内部子行按三层重排（锁定/固定/打印显示上部、动态规则/绑定中部、删除底部）；**不隐藏任何字段**。
- `packages/canvas/src/shell/prop-group.ts`：无变更（默认展开/收起已符合）。
- `packages/canvas/src/print-designer.ts`：`applyHostParts` 部件映射不变（8 个 part 冻结，不新增/不删）。

是否改 `core/src/styles/*`：否。  
是否涉及 i18n 三语键新增：是，新增 `toolbarOverflow`/`toolbar` 相关键与「元素插入」文案（`locale-keys.json` + `zh/en/th`）。  
是否触碰 plugin-kit 契约或 Vue 3 门面：否。

验收：单测新增 toolbar 单元位置断言；属性台分组顺序断言；不隐藏字段断言（全部 `.pd-field` 仍在 DOM）。

### 阶段 2：建立 C 档「默认隐藏/非默认自动显示/搜索命中强制展开/分组内覆盖开关」统一机制

需修改文件：
- `packages/canvas/src/shell/property-search.ts`：新增 `isDefaultValue(ctx, itemKey, currentValue)` 与 `isNonDefaultVisible(ctx, itemKey, currentValue)` 工具（供各元素复用，**不在各 `*-props.ts` 私有逻辑**）；新增 `renderOverrideToggle(ctx, groupKey, itemKey)` 分组内「覆盖默认」开关；`showItem`/`showGroup` 增加 C 档门控逻辑。
- `packages/canvas/src/shell/prop-group.ts`：`group()` 新增 `defaultHidden` 参数，支持 C 档分组默认隐藏但标题可见。
- `packages/canvas/src/shell/property-panel.ts`：`elementPane` 对 C 档字段（rotate、margin 等）统一调用阶段 2 机制，不私有实现。

是否改 `core/src/styles/*`：否。  
是否涉及 i18n 三语键新增：是，「覆盖默认/显示更多」文案（`propertyTips.*`）。  
是否触碰 plugin-kit 契约或 Vue 3 门面：否。

验收：专项单测「0 vs undefined 不混同、非默认值自动显示、搜索命中隐藏行可编辑、重置回默认后重新收起」。

### 阶段 3：按白名单分批落地 B/C/D，每批附单测与回归

批次 1（B）：内容内边距 `contentPadding*` 移至 position-size 底部，沿用「外边距 (mm)」同一分隔行样式与 2 列网格，行右侧仅多一个展开图标（不新起独立区块），默认收起；文件 `property-panel.ts`。
批次 2（C）：`rotate` 显式 0 自动显示且可重置；`margin` 显式 0 保留；文件 `property-panel.ts`、`property-search.ts`。
批次 3（D）：评估后决定是否合并（先保守不做 D，归入待确认）。

每批：修改文件 → 补单测 → 运行 `npm test -w @worm-print-platform/canvas`、`npm run test:pagination`、`npm run test:table-compat`、`npm run verify:i18n`。

是否改 `core/src/styles/*`：阶段 3 若涉及新浮层/圆角，改 `packages/core/src/styles/theme.css` 后运行 `npm run styles -w @worm-print-platform/canvas`，**禁手改派生产物**。  
是否涉及 i18n：每批按需新增键。  
是否触碰 plugin-kit/Vue3：否。

---

## 六、验收与测试方案

### 6.1 单测与契约
- `core`、`plugin-kit`、`canvas`、`contract` 包全量测试通过。
- 新增专项单测：
  - `0` 与 `undefined` 不混同（margin、rotate、wordWrap、keepLineBreaks、autoWidth）。
  - 非默认值自动显示（C 档）。
  - 搜索命中隐藏行可编辑并强制展开。
  - 重置回默认后 C 档自动重新收起。
  - 历史模板加载-保存往返 JSON 守恒（不新增默认键、不删除显式键、不静默改写裸 key）。
  - 属性台分组顺序断言（UI-07 基准）。
  - 工具栏溢出收纳顺序（P0 不进溢出）。

### 6.2 令牌与 i18n
- `npm run test:tokens` 通过（55 项语义令牌冻结，未新增裸色/裸尺寸）。
- 涉及样式改动：先 `npm run build -w @worm-print-platform/core`，再 `npm run styles -w @worm-print-platform/canvas`，**禁手改 `canvas/src/styles/designer.css`、`dark-theme-tokens.ts`**。
- `npm run verify:i18n` 通过（三语键同步，无硬编码中英文）。

### 6.3 分页与表格兼容
- `npm run test:pagination` 全量通过。
- `npm run test:table-compat` 全量通过。
- 出纸 HTML/PDF 与基线一致或仅有预期内差异。

### 6.4 全路径校验
- 涉及数据源与表达式候选的改动遵守 `dataSourceVersion: 2` 严格口径；相关校验通过。
- 历史无标记模板零迁移，不批量改写。

### 6.5 真实浏览器验收（UI-05 强制，单测不能替代）
在真实浏览器中打开设计器，操作验证并截图留证：
1. 默认展开/收起分组状态正确（`pagination`/`advanced` 默认收起，其余展开）。
2. 分组末尾浮层悬停不被 `overflow` 裁切（UI-04），圆角下放子部件。
3. 输入过程中不丢焦点（整树重建前后 `captureFocus`/`restoreFocus` 生效）。
4. 窄屏工具栏 `toolbar-overflow` 行为，P0 动作不进溢出菜单。
5. 暗色主题切换，画布保真令牌不换肤。
6. 属性搜索搜出默认隐藏字段并修改成功（C 档逃生舱）。
7. 8 个 `::part` 仍可被宿主定制，host-contract 公开属性/方法/事件不破坏。

---

## 七、待确认问题与推荐选项

| # | 问题 | 推荐选项 |
|---|---|---|
| Q1 | 工具栏新增「元素插入」主入口，与左栏素材台是否并存？ | **A. 并存**：顶部主入口快捷插入，左栏保留完整素材库（推荐，P0 前置，零能力损失） |
| Q2 | `rotate` 显式 `0` 当前被归一为 `undefined`，修正后显式 0 会自动显示（C 档），是否按 C 档处理？ | **A. 是**：C 档，非 0 或显式 0 时自动显示，搜索可达，重置回默认后收起（推荐） |
| Q3 | `marginTop` 等显式 `0` 现被误删，修正后是否保留写回 `0`？ | **A. 是**：显式 0 保留，未设才删键（符合 UI-09，推荐） |
| Q4 | `advanced` 组内危险操作 `ad-delete` 是否保留常驻可见（仅组默认收起）？ | **A. 保留**：组默认收起，组内删除按钮带危险确认，不单独下沉（推荐，避免过度隐藏） |
| Q5 | 是否执行 D 档合并（如边框线型并入边框宽度浮层）？ | **B. 先不做 D**：保守起见，本版本只做 A/B/C，D 留待后续评审（推荐） |
| Q6 | 左栏素材台是否按频度重排（高频前置）？ | **A. 是**：文本/条码/二维码/图片/表格前置，图表/容器后置（推荐） |

以上 Q1~Q6 需要业主在确认方案后拍板，方案不默默假设。

---

**下一步**：待业主确认方案并拍板 Q1~Q6，再按「五、分阶段落地计划」进入阶段 1 代码实施。
