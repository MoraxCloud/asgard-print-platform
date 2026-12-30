# 属性台抽象契约与令牌对齐 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 UI 设计技能中固化属性台抽象契约（骨架、分组、行与控件、搜索与重置、i18n 与单位、插件等价约束），并把 UI-04 的圆角字面量对齐到 `--pd-radius-inset`，让新元素按表实施、不再重新设计布局。

**Architecture:** 纯文档改动。以现有设计令牌体系（`theme.css` 内部刻度 + 55 项语义令牌）和 canvas 外壳属性台实现为唯一真源，在 `.agents/skills/worm-print-ui-design-standards/SKILL.md` 新增 UI-06~UI-12；不改 `designer.css`、不新增令牌、不迁移存量裸值。计划文件本身落盘到 `docs/superpowers/history/2026-12-12-property-panel-contract/`。

**Tech Stack:** Markdown、CSS Custom Properties（仅引用）、Node 设计令牌守卫、Vitest、Git。

**Spec:** `docs/guide/11-design-tokens.md`（令牌体系）、`packages/canvas/src/shell/property-panel.ts`（属性台实现）、`packages/plugin-kit/src/types.ts`（插件契约）。本计划是技能变更的唯一实施单。

## Global Constraints

- 全部文本简体中文，UTF-8 无 BOM；单次写入 ≤ 500 行。
- 只改 `.agents/skills/worm-print-ui-design-standards/SKILL.md` 与 `AGENTS.md`；不改代码、生成物、`packages/core/src/styles/designer.css`、`theme.css`、暗色表或守卫基线。
- 规则编号保留 UI-01~UI-05；新增 UI-06~UI-12。文档章节顺序：1 令牌体系 → 2 属性台抽象 → 3 验收（UI-05）→ 4 评审清单。
- 令牌只引用既有名称：`--pd-space-*`、`--pd-font-size-*`、`--pd-line-height-*`、`--pd-font-weight-*`、`--pd-radius-*`（含 `--pd-radius-inset`）、`--pd-duration-*`、`--pd-ease-*`、`--pd-z-*` 与 55 项语义令牌；不得编造新令牌。
- 不重复 UI-01~UI-04；浮层裁剪只引用 UI-04。
- 事实真源：内置属性台以 `packages/canvas/src/shell/property-panel.ts`、`controls.ts`、`prop-group.ts`、`property-search.ts` 为准；分组注册以 `packages/core/src/designer/utils/property-search.ts` 为准；插件以 `packages/plugin-kit/src/types.ts` 的 `ElementUI.renderProperty` 为准。
- 不新增代码 helper、不改插件运行时、不承诺实现字段级插件搜索。

## File Structure

| 文件 | 责任 |
| --- | --- |
| `docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md` | 本计划的落盘副本（执行第一步创建） |
| `.agents/skills/worm-print-ui-design-standards/SKILL.md` | 新增属性台抽象章节、更新 frontmatter、适用范围、UI-04 与评审清单 |
| `AGENTS.md` | 技能索引行补充「属性台布局契约」 |

不改任何 `.ts` / `.css` / 生成物。

---

### Task 0: 将计划落盘到项目目录

**Files:**
- Create: `docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md`

**Interfaces:**
- Consumes: 本计划的完整内容
- Produces: 仓库内的计划文件，供后续 executor 读取

- [ ] **Step 1: 确认目标目录存在**

Run: `ls docs/superpowers/history/2026-12-12-property-panel-contract`
Expected: 目录存在（已有多份 `2026-12-*.md` 计划）。

- [ ] **Step 2: 写入计划文件**

把本计划全文写入 `docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md`，保留 superpowers 头部、Global Constraints、任务清单与验证命令。

- [ ] **Step 3: 校验落盘**

Run: `wc -l docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md && sed -n '1,6p' docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md`
Expected: 行数 > 0；首行是 `# 属性台抽象契约与令牌对齐 Implementation Plan`，并包含 `REQUIRED SUB-SKILL` 提示。

- [ ] **Step 4: 暂不提交**

此时只落盘，不 commit；提交在 Task 5 按你的确认执行。

---

### Task 1: 对齐技能元信息与圆角令牌

**Files:**
- Modify: `.agents/skills/worm-print-ui-design-standards/SKILL.md:1-13`（frontmatter 与适用范围）
- Modify: `.agents/skills/worm-print-ui-design-standards/SKILL.md:43`（UI-04 圆角口径）

**Interfaces:**
- Consumes: `theme.css` 的 `--pd-radius-inset`（定义于 `packages/core/src/styles/theme.css:96`）
- Produces: 技能 frontmatter `version: "0.2.0"`、新的 description、包含插件属性页的适用范围；UI-04 不再出现 `7px` 字面量

- [ ] **Step 1: 写失败检查**

Run:

```bash
rg -q -- "--pd-radius-inset" .agents/skills/worm-print-ui-design-standards/SKILL.md; echo "radius-exit=$?"
rg -q "UI-06 MUST" .agents/skills/worm-print-ui-design-standards/SKILL.md; echo "ui06-exit=$?"
```

Expected: 两项均输出 `exit=1`（尚未写入）。

- [ ] **Step 2: 更新 frontmatter**

把：

```yaml
description: Use when 在 worm-print-platform 修改设计器外壳 UI 的样式与设计令牌（packages/core/src/styles、packages/canvas 外壳控件、属性台面板、浮层与主题换肤），包括新增/调整 --pd-* 令牌、间距/字号/圆角/阴影/动效/层级、暗色主题、overflow 裁剪与圆角拆分、真实浏览器视觉验收。关键词：设计令牌、design tokens、primitive、semantic、theme.css、--pd-*、设计器样式、属性台、浮层裁剪、暗色主题、视觉回归。
metadata:
  version: "0.1.0"
  updated: "2026-12-12"
  status: draft-for-review
```

改为：

```yaml
description: Use when 在 worm-print-platform 修改设计器外壳 UI 的样式、设计令牌与属性台布局（packages/core/src/styles、packages/canvas 外壳控件、属性台面板、浮层与主题换肤），包括新增/调整 --pd-* 令牌、属性台结构骨架/分组顺序/行类型与控件选型契约、间距/字号/圆角/阴影/动效/层级、暗色主题、overflow 裁剪与圆角拆分、真实浏览器视觉验收。关键词：设计令牌、design tokens、primitive、semantic、theme.css、--pd-*、设计器样式、属性台、属性台抽象、分组顺序、行模板、控件选型、浮层裁剪、暗色主题、视觉回归。
metadata:
  version: "0.2.0"
  updated: "2026-12-12"
  status: draft-for-review
```

- [ ] **Step 3: 更新适用范围**

把：

```md
> 适用范围：`<print-designer>` 外壳 UI 的视觉与令牌（canvas 外壳控件、属性台、工具栏、弹窗、面板、右键菜单、浮层）。
> 不含：插件面板样式、纸张模板渲染（mm/pt 出纸口径）、文档站页面。
```

改为：

```md
> 适用范围：`<print-designer>` 外壳 UI 的视觉、令牌与属性台结构（canvas 外壳控件、属性台内置实现与插件「自定义属性」页、工具栏、弹窗、面板、右键菜单、浮层）。
> 不含：插件画布渲染样式与插件业务逻辑、纸张模板渲染（mm/pt 出纸口径）、文档站页面。插件属性页只约束结构与控件类名。
```

- [ ] **Step 4: 对齐 UI-04 圆角口径**

把：

```md
- 圆角拆分口径：外层不裁切，标题与内容各自圆角；内圆角 = 外圆角 − 边框宽度（外 8px、1px 边框 → 7px），收起态标题四角全圆，展开态标题上两角、内容下两角。
```

改为：

```md
- 圆角拆分口径：外层不裁切，标题与内容各自圆角；内圆角使用 `--pd-radius-inset`（`--pd-radius-lg` − 1px，定义于 `packages/core/src/styles/theme.css`），收起态标题四角全圆，展开态标题上两角、内容下两角。
```

- [ ] **Step 5: 运行检查确认通过**

Run:

```bash
rg -n -- "--pd-radius-inset" .agents/skills/worm-print-ui-design-standards/SKILL.md
rg -n "UI-06 MUST" .agents/skills/worm-print-ui-design-standards/SKILL.md
```

Expected: 第一项命中 UI-04；第二项仍为 0（UI-06 在 Task 2 写入）。

---

### Task 2: 新增「属性台抽象」章节 UI-06~UI-12

**Files:**
- Modify: `.agents/skills/worm-print-ui-design-standards/SKILL.md`（在 UI-04 之后、原「## 2. 验收」之前插入）

**Interfaces:**
- Consumes: `packages/canvas/src/shell/property-panel.ts` 的骨架/分组/行、`controls.ts` 的 `field`/`fieldHelp`/`stepper`/`resetButton` 等、`property-search.ts` 的 `gateItem`/`gateGroup`、`packages/core/src/designer/utils/property-search.ts` 的 `PROPERTY_REGISTRY`、`packages/plugin-kit/src/types.ts` 的 `ElementUI.renderProperty`
- Produces: UI-06~UI-12 规则、控件决策表、两张实施清单、已知偏差备注；原「## 2. 验收」顺延为「## 3. 验收」，「## 3. 评审清单」顺延为「## 4. 评审清单」

- [ ] **Step 1: 写失败检查**

Run:

```bash
rg -c "UI-0[6-9]|UI-1[0-2]" .agents/skills/worm-print-ui-design-standards/SKILL.md; echo "count-exit=$?"
```

Expected: `count-exit=1`（尚无新规则）。

- [ ] **Step 2: 插入以下章节内容**

在 UI-04 小节之后、原 `## 2. 验收` 之前插入：

````markdown
## 2. 属性台抽象

> 适用范围：`<print-designer>` 元素属性台的内置实现与插件「自定义属性」页。页面属性 pane、插件画布渲染与插件业务逻辑不在内。
> 真源：`packages/canvas/src/shell/property-panel.ts`（骨架/分组/行）、`packages/canvas/src/shell/controls.ts`（控件）、`packages/canvas/src/shell/prop-group.ts`（分组壳）、`packages/canvas/src/shell/property-search.ts`（搜索接线）、`packages/core/src/designer/utils/property-search.ts`（搜索注册表）、`packages/core/src/designer/element-capabilities.ts`（能力判据）、`packages/plugin-kit/src/types.ts`（插件契约）。
> 令牌：本节的间距、字号、行高、圆角、动效、层级只引用 `packages/core/src/styles/theme.css` 的内部刻度或 55 项语义令牌；宽高、定位、min/max 可写字面量。新增裸值会被 `npm run test:tokens` 拦截。

### UI-06 MUST 骨架与页签

- 内置元素属性台固定为 `.property-panel > .prop-head` + `.pd-tabs.prop-tabs`；页签顺序为「自定义属性（仅插件 UI 存在时）→ 元素属性 → 页面属性」。
- `.pd-tab-pane` 常驻，切换只切 `display`；元素页签内固定为「搜索框 → `.property-content` → 分组」。
- 无选中元素时回落页面属性；插件 UI 消失时回落元素属性。
- 新元素不得新增页签、标题栏、外层面板或第二套搜索框；只向元素页签填充分组，或提供 `renderProperty`。
- 页面属性 pane 只承载模板级配置，不混入元素级 `options`。

### UI-07 MUST 分组顺序与 key

- 元素页签分组顺序固定为：内容绑定 → 位置与尺寸（可含内容内边距）→ 外观 → 类型专属组 → 边框与背景 → 分页 → 高级。
- 类型专属组只占「外观之后、边框与背景之前」的槽位，不得插到内容绑定之前或高级之后。
- group key 必须能被 `searchGroupOf` 解析：等于 `PROPERTY_REGISTRY` 的 group，或在 `GROUP_ALIAS` 登记。新 key 不得依赖未登记别名。
- 现有别名：`table-settings → content`；`table-row` / `table-cell` 是选择态上下文分组，可不进注册表，但 key 必须稳定。
- 默认展开：`pagination`、`advanced` 默认收起，其余默认展开；新分组要默认收起必须在评审中给出理由。
- 整组让位只允许发生在选择态冲突：单元格选中时「位置与尺寸」让位；多选单元格时「内容绑定」让位。其余情况保留分组标题与空态。
- 图标：`GROUP_ICON` 仅映射 `Document` / `Brush` / `Setting`，其余图标名实际落默认圆点；需要新图标时集中扩展 `GROUP_ICON`，不要在元素内自造图标分支。

### UI-08 MUST 行模板、控件与栅格

- 行只有两种结构：`field(label, control, hint?, reset?)`（常驻说明）与 `fieldHelp(label, control, tip, reset?)`（说明挂帮助图标气泡）；同一行不要同时写常驻 `pd-hint` 和帮助气泡。
- 每个分组内容是一个 `form.pd-form`（阻止默认提交），行是直接子级 `.pd-field`；不要嵌套表单或自造行容器。
- 控件只从既有集合选：

| 数据形态 | 控件与行模板 |
| --- | --- |
| 数字 / 几何值 | `stepper`（`numField`）；X/Y/W/H 入 `.position-grid` |
| 枚举 ≤ 4 项 | `radioGroup`；> 4 项或标签较长用 `selectField` |
| 布尔 | `switchField` |
| 颜色 | `colorTrigger`；成对颜色入 `.color-row` |
| 字体族 | `renderFontSelect` |
| 四边外边距 / 内边距 | `.margin-grid` 四行 |
| 两个相关数值 | `.border-row` 等成对栅格，不新造列宽 |
| 文本 / 表达式 | `input.pd-input`；表达式走宿主 `openExpression` |
| 图片适配 | `selectField`；`cover` 时追加裁剪锚点行 |
| 旋转 | `.pd-rotate-row`（±90° 按钮 + 角度步进） |
| 说明 / 只读信息 | `p.pd-hint`；整组空态用 `p.pd-empty` |
| 危险操作 | `.pd-button.danger`，只放高级组 |

- 栅格只用既有五种：`.position-grid`（2 列）、`.margin-grid`（2 列）、`.color-row`（两等分）、`.border-row`（两等分）、`.advanced-row`（纵向堆叠）。不得为新元素新增栅格布局。
- 分节标题用 `h3.pd-divider`；不要把普通说明写成标题。

### UI-09 MUST 搜索登记与重置

- 每个受搜索门控的字段，先在该元素类型的注册表条目中登记 `key / keywords / tipKey? / default? / defaultUnit?`，再用 `gateItem` 包裹；分组用 `group()` 自动走 `gateGroup`。
- `keywords` 同时覆盖中文、英文与字段语义词；`tipKey` 指向 `propertyTips.*`；`default/defaultUnit` 只用于文案提示，重置行为不读它。
- `gateItem` 的 key 标识一个逻辑字段：同一字段的辅助节点（如配套提示行）可复用同一 key；两个无关字段不得复用，否则显隐联动。
- 属性搜索按 `.pd-label` 的文本匹配：重置按钮、图标不得写入文本子节点；标签文案必须可被搜索词命中。
- 重置落点派生自该元素类型的出厂值（`createDefaultOptions` / `propertyDefault`）；写回出厂值即「未设置/删键」，`0` 与 `undefined` 是两个状态，禁止用 `??` / `||` 归并。
- 新增或改名字段时，注册表条目与 `gateItem` key 必须在同一次改动中补齐，否则搜索与分组门控失效。

### UI-10 MUST 文案与单位

- 所有标签、选项、提示、空态文案只走 `core/i18n`（`propertyPanel.*`、`propertyTips.*`、`controls.*`）；禁止在面板代码硬编码中英文。
- 写入模板的几何与长度用 `mm`，字号与边框宽度用 `pt`；条码模块等按既有模块语义。CSS `px` 只允许出现在设计器交互层 DOM 量测与面板自身样式，量测值必须经 `packages/core/src/unit-system.ts` 换算回 `mm` 才能写回模型。
- 长帮助文案放 `propertyTips.*` 并由 `fieldHelp` 呈现，不在多个分组里复制同一段说明。

### UI-11 MUST 条件行、空态与折叠

- 条件行必须成对门禁：前置状态成立才出对应行，判据与渲染端同源。典型：`cover` 才出裁剪锚点、`shrink` 才出最小字号、动态流式才出内边距、复选框复合模式才出内容内边距。
- 分组内没有适用字段时，保留分组标题并渲染 `.pd-empty` 或 `.pd-hint`，不要静默删组造成顺序跳动；整组让位只按 UI-07 的选择态冲突处理。
- 折叠持久化键为 `property-group-<key>`，与 Vue 3 轨共享；不得重命名既有分组 key。新分组使用注册表 group key。
- 帮助气泡、下拉等绝对定位浮层不得被祖先 `overflow` 裁剪，圆角按子部件拆分——直接遵循 UI-04，不在本节重复。

### UI-12 MUST 插件属性页等价约束

- `renderProperty` 的内容由宿主挂进 `.property-content`；插件不得渲染页签、标题栏或第二套搜索框。
- 插件内部必须复用 `form.pd-form`、`.pd-field`、`.pd-label`、`.pd-hint`、`.pd-divider`、`.pd-empty` 与共享控件类名（`pd-input`、`pd-select`、`pd-switch`、`pd-radio-group`、`pd-stepper`、`preset-color-trigger`、`pd-button`）；不得引入新的视觉语言。
- 自定义 CSS 只能消费设计令牌，并通过 `ElementUI.styles` 注入作用域；不得写全局选择器。
- `hasProperties(element)` 控制页签显隐；`searchKeywords` 只用于整页签搜索门控，不要自行实现字段级搜索。
- 写回只走 `ctx.update`；仅重绘走 `ctx.repaint`；表达式选择走 `ctx.openExpression`；不得直接访问 store 或手写历史记录。
- 文案走 `ctx.t` 与插件语言包（`i18nId` / `locales`）；单位口径与 UI-10 相同。
- 插件业务字段、图表语义、画布渲染（`renderCanvas`）不在本契约内；本节只约束属性页的结构与控件类名。

### 属性台实施清单

**内置元素（canvas 外壳）**

1. 在 `packages/canvas/src/core/element-definitions.ts` 登记元素定义：`type/label/icon/material/propertyGroup/dblEditableField`。
2. 在 core 补齐出厂默认值与 `optionMeta`（重置与未设置语义的来源）。
3. 在 `elementPane` 按 UI-07 顺序追加分组；组内容包 `form.pd-form`，行用 UI-08 模板。
4. 每个字段在 `PROPERTY_REGISTRY` 登记 key / keywords / tipKey / default / defaultUnit。
5. 用 `gateItem` 包裹字段、用 `group()` 包裹分组；key 唯一，辅助节点可复用同一字段 key。
6. 为有出厂值的字段挂 `resetButton`；0 与 undefined 不归并。
7. 补齐 `propertyPanel.*` / `propertyTips.*` 语言包；几何 mm、字号/边框 pt。
8. 处理条件行与空态；不新增栅格、页签或搜索框。

**插件元素（renderProperty）**

1. 提供 `renderProperty`，按需提供 `hasProperties` / `searchKeywords`。
2. 复用 `pd-*` 结构与共享控件类名，不自带视觉语言。
3. 写回走 `ctx.update`，表达式走 `ctx.openExpression`，文案走 `ctx.t`。
4. 自定义样式用令牌并通过 `styles` 注入作用域。
5. 业务字段与图表语义留在插件内；宿主负责页签、标题栏与整页搜索门控。
6. 在真实浏览器验证自定义页签、搜索显隐与暗色切换。

### 已知偏差

- `flowList` 与注册表 `flow-list` 不一致，分组级搜索门控退化为恒显示；新分组不得仿照，建议单独补 `GROUP_ALIAS` 修复。
- `GROUP_ICON` 只映射三个名字，其余落默认圆点；不要假设自定义图标一定生效。
- 同一 `gateItem` key 只允许同一字段的辅助节点复用；跨字段复用会造成错误联动。
- 页面属性 pane 不属于元素属性台抽象，仍按现有 `pagePane` 结构维护。
````

- [ ] **Step 3: 顺延章节编号**

把原 `## 2. 验收` 改为 `## 3. 验收`，把原 `## 3. 评审清单` 改为 `## 4. 评审清单`；UI-05 编号保持不变。

- [ ] **Step 4: 追加评审清单项**

在「评审清单」末尾追加：

```md
- [ ] 新分组/字段已登记搜索注册表，`gateItem` key 无跨字段复用，group key 可被 `searchGroupOf` 解析
- [ ] 分组顺序符合 UI-07；仅 `pagination` / `advanced` 默认收起；未新增页签或外层面板
- [ ] 行只用 `field` / `fieldHelp` + 既有控件与五种栅格；未新增栅格或视觉语言
- [ ] 重置落点派生自出厂值，0 与 undefined 未归并，重置按钮无文本
- [ ] 条件行成对门禁；空态保留分组标题；整组让位仅限选择态冲突
- [ ] 插件 `renderProperty` 复用 `pd-*` 类名、`ctx.t/update/openExpression`，未渲染页签
- [ ] 文案全部走 `core/i18n`；几何 mm、字号/边框 pt
```

- [ ] **Step 5: 运行检查确认通过**

Run:

```bash
rg -n "UI-0[6-9]|UI-1[0-2]" .agents/skills/worm-print-ui-design-standards/SKILL.md
rg -n "## [234]\. " .agents/skills/worm-print-ui-design-standards/SKILL.md
wc -l .agents/skills/worm-print-ui-design-standards/SKILL.md
```

Expected: 每个 UI-06~UI-12 只出现一次；章节为 1/2/3/4；总行数 < 500。

---

### Task 3: 更新 AGENTS 技能索引

**Files:**
- Modify: `AGENTS.md:88`

**Interfaces:**
- Consumes: Task 2 的新章节标题与技能定位
- Produces: 索引行包含「属性台布局契约」

- [ ] **Step 1: 修改索引行**

把：

```md
| `worm-print-ui-design-standards` | 改设计器外壳样式/设计令牌：`core/src/styles`、面板浮层、圆角层级、主题换肤与真实浏览器验收 |
```

改为：

```md
| `worm-print-ui-design-standards` | 改设计器外壳样式/设计令牌/属性台布局契约：`core/src/styles`、面板浮层、圆角层级、属性台结构、主题换肤与真实浏览器验收 |
```

- [ ] **Step 2: 校验**

Run: `rg -n "属性台布局契约" AGENTS.md`
Expected: 命中该索引行。

---

### Task 4: 验证与回归

**Files:**
- 无新增改动（仅验证）

**Interfaces:**
- Consumes: Task 1~3 的文档改动
- Produces: 可复现的绿/红记录；确认未触碰令牌与 CSS

- [ ] **Step 1: 文档结构检查**

Run:

```bash
rg -n "UI-06 MUST|UI-07 MUST|UI-08 MUST|UI-09 MUST|UI-10 MUST|UI-11 MUST|UI-12 MUST" .agents/skills/worm-print-ui-design-standards/SKILL.md
rg -c "UI-0[6-9]|UI-1[0-2]" .agents/skills/worm-print-ui-design-standards/SKILL.md
wc -l .agents/skills/worm-print-ui-design-standards/SKILL.md
```

Expected: 7 条 MUST 各一行；计数为 7；行数 < 500。

- [ ] **Step 2: 令牌守卫与契约测试**

Run:

```bash
node scripts/check-design-tokens.mjs
npm run test:tokens
npm run test -w @worm-print-platform/canvas -- src/__tests__/design-tokens.spec.ts
```

Expected: 守卫输出「通过：无新增裸色/裸尺寸」；`test:tokens` 全 PASS；canvas 令牌契约测试 PASS（本次未改 CSS，行为应不变）。

- [ ] **Step 3: 技能同步与工作区检查**

Run:

```bash
npm run skills:sync:check
git status --short
git diff --stat
```

Expected: 同步检查通过（该技能不在对外同步白名单）；`git status` 只出现计划文件与两个文档改动；`git diff --stat` 不含 `.css` / `.ts` / 生成物。

- [ ] **Step 4: 真实浏览器说明**

本次为文档改动，不需要浏览器验收；UI-05 的真实浏览器要求适用于后续按 UI-06~UI-12 实施代码的批次。

---

### Task 5: 提交（按档拆，执行前确认）

**Files:**
- `docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md`
- `.agents/skills/worm-print-ui-design-standards/SKILL.md`
- `AGENTS.md`

**Interfaces:**
- Consumes: Task 0~4 的产物
- Produces: 三个按类别拆分的提交（不推送）

- [ ] **Step 1: 暂存并提交计划文件**

```bash
git add docs/superpowers/history/2026-12-12-property-panel-contract/2026-12-12-property-panel-contract-plan.md
git commit -m "docs: 新增属性台抽象契约实施计划"
```

- [ ] **Step 2: 暂存并提交技能改动**

```bash
git add .agents/skills/worm-print-ui-design-standards/SKILL.md
git commit -m "docs: 补充属性台抽象契约并对齐圆角令牌"
```

- [ ] **Step 3: 暂存并提交索引改动**

```bash
git add AGENTS.md
git commit -m "docs: 技能索引补充属性台布局契约"
```

- [ ] **Step 4: 校验提交状态**

Run: `git status --short && git log --oneline -3`
Expected: 工作区干净；最近三条提交对应上述三个提交。不执行 `git push`（推送需另行授权）。

---

## Self-Review

**Spec coverage:**
- 骨架/页签 → UI-06。
- 分组顺序/key/默认展开/整组让位/图标 → UI-07。
- 行模板/控件选型/栅格 → UI-08。
- 搜索注册/重置语义 → UI-09。
- i18n/单位 → UI-10。
- 条件行/空态/折叠/浮层引用 → UI-11。
- 插件 `renderProperty` 等价约束 → UI-12。
- 令牌对齐 → Task 1 的 UI-04 与章节导语。
- 技能索引 → Task 3。

**Placeholder scan:** 无 TBD/TODO；每个编辑步骤给出了替换前后的完整文本。

**Type consistency:** `field(label, control, hint?, reset?)`、`fieldHelp(label, control, tip, reset?)`、`resetButton`、`gateItem`、`gateGroup`、`PROPERTY_REGISTRY`、`ElementUI.renderProperty` 均与仓库现有签名一致；未引入新 API。

**Scope guard:** 不改 `designer.css`、`theme.css`、暗色表、守卫基线；属性台样式令牌化与 `flowList` 别名修复留作独立批次。
