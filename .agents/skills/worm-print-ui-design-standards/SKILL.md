---
name: worm-print-ui-design-standards
description: Use when 在 worm-print-platform 修改设计器外壳 UI 的样式与设计令牌（packages/core/src/styles、packages/canvas 外壳控件、属性台面板、浮层与主题换肤），包括新增/调整 --pd-* 令牌、间距/字号/圆角/阴影/动效/层级、暗色主题、overflow 裁剪与圆角拆分、真实浏览器视觉验收。关键词：设计令牌、design tokens、primitive、semantic、theme.css、--pd-*、设计器样式、属性台、浮层裁剪、暗色主题、视觉回归。
metadata:
  version: "0.1.0"
  updated: "2026-12-12"
  status: draft-for-review
---

# worm-print-platform 前端 UI 设计规范

> 适用范围：`<print-designer>` 外壳 UI 的视觉与令牌（canvas 外壳控件、属性台、工具栏、弹窗、面板、右键菜单、浮层）。
> 不含：插件面板样式、纸张模板渲染（mm/pt 出纸口径）、文档站页面。

## 1. 令牌体系

### UI-01 MUST 单一真源：theme.css

- `packages/core/src/styles/theme.css` 是唯一手写令牌源：primitive 色板 → 内部刻度（`--pd-space-*`、`--pd-font-size-*`、`--pd-radius-*`、`--pd-duration-*`、`--pd-ease-*`、`--pd-z-*`）→ 55 项语义令牌（宿主契约冻结）。
- 派生链（禁手改）：
  - `packages/canvas/src/styles/designer.css`：`scripts/gen-styles.mjs` 生成 `:host` 与 `.designer-container` 令牌块；
  - `packages/canvas/src/dark-theme-tokens.ts`：`scripts/gen-theme-tokens.mjs` 抽取 `.pd-theme-dark`；
  - core dist 的 `.designer-container` 令牌块由 `scripts/copy-styles.mjs` 注入。
- 命令：`npm run build -w @worm-print-platform/core`、`npm run styles -w @worm-print-platform/canvas`。

### UI-02 MUST 新样式只用令牌

- 颜色只用语义令牌（颜色 primitive 只在 theme.css 内部引用）；禁止新增裸 hex / rgb / hsl。
- 间距、字号、行高、圆角、阴影、动效、层级使用对应内部刻度。
- 例外：布局尺寸（宽高、定位、min/max）、媒体查询断点、1px 边框宽度可写字面量。
- 守卫：`npm run test:tokens`；`scripts/design-tokens.baseline.json` 只允许在迁移批次用 `--update` 收紧。

### UI-03 MUST 契约冻结与内部边界

- 55 项语义令牌名称与语义冻结，只允许追加；`themeConfig.overrides` 只接受这 55 项。
- 内部刻度（间距/字号/圆角/动效/层级/primitive）不进 `PRINT_DESIGNER_THEME_TOKENS`，不支持宿主覆盖。
- 暗色表 = 55 项 − 8 项画布保真令牌；画布背景、纸张、标尺、手柄、纸张阴影、radius 不换肤。

### UI-04 MUST 绝对定位浮层不被祖先容器裁剪

帮助气泡、下拉、悬浮面板等绝对定位浮层，任何祖先（分组卡片、滚动面板）不得用 `overflow: hidden` 裁切它；需要圆角观感时，把圆角下放到子部件分别承担，而不是裁切外层容器。

- 圆角拆分口径：外层不裁切，标题与内容各自圆角；内圆角 = 外圆角 − 边框宽度（外 8px、1px 边框 → 7px），收起态标题四角全圆，展开态标题上两角、内容下两角。
- 浮层超出滚动容器可视区时，滚动必须能到达完整浮层；做不到就改走 JS fixed 浮层通道（参考 `HOVER_TIP_CONTAINERS`）。
- 这类规则写在共享样式 `packages/core/src/styles/designer.css`，同时影响 canvas Shadow DOM 与 Vue3 门面；改完须在真实浏览器悬停分组末尾字段验证，单测全绿不能替代。
- 典型事故：属性台 `.property-group` 的 `overflow: hidden` 把分组末尾「旋转」行的帮助气泡在底边整块切掉，验收时只看了单测与布局数据，没在浏览器悬停。

## 2. 验收

### UI-05 MUST 真实浏览器验证样式改动

- 浮层、悬停、暗色切换、间距/圆角类改动必须在真实浏览器操作并截图留证；单测与布局数据不能替代。
- 提交前按改动面跑：`npm test -w @worm-print-platform/canvas`；涉及派生链时先 `npm run build -w @worm-print-platform/core` 再构建 canvas。

## 3. 评审清单

- [ ] 新增样式只用令牌，未新增裸色/裸尺寸
- [ ] 未手改 `canvas/src/styles/designer.css`、`dark-theme-tokens.ts` 等生成物
- [ ] 公共令牌未改名/删除；内部令牌未混入宿主契约
- [ ] 暗色下画布保真 8 项未被换肤
- [ ] 帮助气泡、下拉等绝对定位浮层不被祖先 `overflow` 裁剪，裁切圆角已下放到子部件
- [ ] 真实浏览器悬停/暗色切换已验证并截图留证
