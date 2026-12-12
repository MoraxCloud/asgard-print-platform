# 设计令牌

> 适用对象：宿主接入者（换肤）与设计器贡献者（改样式）。
> 本文是说明性参考；强制规则以 `.agents/skills/worm-print-ui-design-standards/SKILL.md` 为准。

## 1. 结构

`primitive 色板 → 内部刻度（间距/字号/圆角/动效/层级）→ 55 项语义令牌 → canvas 外壳`。

唯一手写真源：`packages/core/src/styles/theme.css`。canvas 的 `:host` 样式、暗色 TS 表与 core dist 的 `.designer-container` 令牌块均由构建脚本派生，禁止手改。

## 2. 宿主：55 项语义令牌

| 令牌 | 用途 | 浅色 | 暗色 |
| --- | --- | --- | --- |
| `--pd-bg` | 外壳主背景 | `#f3f5f9` | `#181a20` |
| `--pd-surface` | 卡片/容器表面 | `#ffffff` | `#1f2229` |
| `--pd-field-bg` | 输入区域底色 | `#f4f6fa` | `#252830` |
| `--pd-sidebar` | 侧栏背景 | `#ffffff` | `#1f2229` |
| `--pd-sidebar-hover` | 侧栏悬停 | `#f0f3f9` | `#2b2f39` |
| `--pd-canvas-bg` | 画布外围背景 | `#e6e9f0` | 不换肤 |
| `--pd-paper` | 纸张底色 | `#FFFFFF` | 不换肤 |
| `--pd-accent` | 主色/选中/焦点 | `#165DFF` | `#4C8DFF` |
| `--pd-accent-2` | 主色亮阶 | `#3D7BFF` | `#6C9DFF` |
| `--pd-accent-soft` | 主色浅底 | `rgba(22, 93, 255, .09)` | `rgba(76, 141, 255, .16)` |
| `--pd-accent-secondary` | 次要强调色 | `#f56c6c` | `#ff7a7a` |
| `--pd-danger-soft` | 危险浅底 | `rgba(245, 108, 108, .1)` | `rgba(255, 122, 122, .14)` |
| `--pd-ink-green` | 正向绿色 | `#67c23a` | `#6cce5a` |
| `--pd-text` | 主文本 | `#2a2e37` | `#e6e8ee` |
| `--pd-text-muted` | 次文本 | `#8b909c` | `#9aa0ad` |
| `--pd-text-faint` | 弱文本/占位 | `#b4b9c4` | `#6f7683` |
| `--pd-text-regular` | 常规文本 | `#606266` | `#c9cdd8` |
| `--pd-border` | 主边框 | `#d9dde6` | `#3a3f4b` |
| `--pd-border-soft` | 弱分隔线 | `#e9ecf2` | `#2d323c` |
| `--pd-input-bg` | 输入框底色 | `#ffffff` | `#262a33` |
| `--pd-hover-tint` | 悬停浅底 | `#ecf5ff` | `rgba(76, 141, 255, .12)` |
| `--pd-fill-light` | 浅填充 | `#f5f7fa` | `#2b2f39` |
| `--pd-danger` | 错误/危险 | `#e53e3e` | `#ff6b6b` |
| `--pd-danger-bg` | 错误底色 | `#fef2f2` | `#3a2226` |
| `--pd-danger-border` | 错误边框 | `#fecaca` | `#6b3535` |
| `--pd-success` | 成功 | `#16a34a` | `#4ade80` |
| `--pd-menu-text` | 菜单文本 | `#333` | `#d6d9e0` |
| `--pd-menu-hover` | 菜单悬停 | `#f5f7fa` | `#2b2f39` |
| `--pd-menu-border` | 菜单边框 | `#dcdfe6` | `#3a3f4b` |
| `--pd-menu-divider` | 菜单分隔线 | `#ebeef5` | `#2d323c` |
| `--pd-menu-muted` | 菜单次要文本 | `#909399` | `#8b91a0` |
| `--pd-menu-disabled` | 菜单禁用 | `#c0c4cc` | `#555b68` |
| `--pd-scrollbar` | 滚动条轨道 | `rgba(23, 32, 60, .18)` | `rgba(255, 255, 255, .18)` |
| `--pd-scrollbar-thumb` | 滚动条滑块 | `rgba(23, 32, 60, .16)` | `rgba(255, 255, 255, .16)` |
| `--pd-scrollbar-thumb-hover` | 滑块悬停 | `rgba(23, 32, 60, .3)` | `rgba(255, 255, 255, .3)` |
| `--pd-help-field-bg` | 字段帮助底 | `#f0f9ff` | `#16283a` |
| `--pd-help-field-line` | 字段帮助边 | `#bae6fd` | `#2c5870` |
| `--pd-help-field-ink` | 字段帮助字 | `#0369a1` | `#7cc4f5` |
| `--pd-help-function-bg` | 函数帮助底 | `#f0fdf4` | `#162e22` |
| `--pd-help-function-line` | 函数帮助边 | `#bbf7d0` | `#2c5b3c` |
| `--pd-help-function-ink` | 函数帮助字 | `#166534` | `#79d69a` |
| `--pd-help-variable-bg` | 变量帮助底 | `#fefce8` | `#302c16` |
| `--pd-help-variable-line` | 变量帮助边 | `#fde68a` | `#6b5d24` |
| `--pd-help-variable-ink` | 变量帮助字 | `#854d0e` | `#d6b25e` |
| `--pd-help-conditional-bg` | 条件帮助底 | `#fdf2f8` | `#301a28` |
| `--pd-help-conditional-line` | 条件帮助边 | `#fbcfe8` | `#6b3454` |
| `--pd-help-conditional-ink` | 条件帮助字 | `#9d174d` | `#e58ab5` |
| `--pd-handle` | 画布手柄 | `#165DFF` | 不换肤 |
| `--pd-ruler` | 标尺刻度 | `#9aa1af` | 不换肤 |
| `--pd-ruler-bg` | 标尺底色 | `#f8f9fc` | 不换肤 |
| `--pd-ruler-cursor` | 标尺游标 | `#165DFF` | 不换肤 |
| `--pd-radius` | 默认圆角 | `6px` | 不换肤 |
| `--pd-shadow-sm` | 低层级阴影 | `0 1px 2px rgba(23, 32, 60, .05)` | `0 1px 2px rgba(0, 0, 0, .3)` |
| `--pd-shadow-md` | 浮层阴影 | `0 2px 8px rgba(23, 32, 60, .06), 0 10px 28px rgba(23, 32, 60, .07)` | `0 2px 8px rgba(0, 0, 0, .4), 0 10px 28px rgba(0, 0, 0, .5)` |
| `--pd-shadow-paper` | 纸张阴影 | `0 0 0 1px rgba(23, 32, 60, .05), 0 1px 2px rgba(23, 32, 60, .06), 0 8px 20px rgba(23, 32, 60, .08), 0 26px 60px rgba(23, 32, 60, .15)` | 不换肤 |

## 3. 换肤方式

- `theme` 参数：`auto`（跟随系统）/ `light` / `dark`。
- `themeConfig.overrides`：按 55 项令牌覆盖，优先级最高。
- CSS 变量覆盖：在 `<print-designer>` 或外层容器覆盖同名 `--pd-*`；注意 Shadow DOM 内 `.designer-container` 的令牌声明会遮蔽外部值，推荐使用参数通道。
- 画布保真：`--pd-canvas-bg / --pd-paper / --pd-handle / --pd-ruler / --pd-ruler-bg / --pd-ruler-cursor / --pd-shadow-paper / --pd-radius` 8 项不进暗色表，换肤不影响纸张渲染观感。

## 4. 贡献者：内部令牌

内部令牌只用于设计器外壳样式，不进 `PRINT_DESIGNER_THEME_TOKENS`，不支持宿主覆盖。

| 类别 | 令牌 | 值 |
| --- | --- | --- |
| 间距 | `--pd-space-0/2/4/6/8/10/12/16/20/24` | 0 / 2 / 4 / 6 / 8 / 10 / 12 / 16 / 20 / 24 px |
| 字号 | `--pd-font-size-caption/hint/body/body-lg/subhead/title/headline/display` | 10 / 11 / 12 / 13 / 14 / 16 / 18 / 20 px |
| 行高 | `--pd-line-height-none/tight/snug/normal/relaxed` | 1 / 1.3 / 1.4 / 1.5 / 1.6 |
| 字重 | `--pd-font-weight-regular/medium/semibold/bold` | 400 / 500 / 600 / 700 |
| 圆角 | `--pd-radius-sm/md/lg/pill/inset` | 4 / 6 / 8 / 999 px / calc(lg − 1px) |
| 动效 | `--pd-duration-fast/base/slow`、`--pd-ease-standard/out` | 100 / 150 / 200 ms、ease / ease-out |
| 层级 | `--pd-z-base/sticky/dropdown/popover/overlay/dialog/toast/tooltip` | 0 / 10 / 100 / 200 / 1000 / 2000 / 3000 / 9999 |

色板 primitive 统一为 `--pd-primitive-<色系>-<阶>`（如 `--pd-primitive-blue-600`），只供 theme.css 内部引用。

注意：`--pd-space-2` 现表示 2px；旧索引语义（8px）已迁移到 `--pd-space-8`。

## 5. 单一真源与派生链

```bash
npm run build -w @worm-print-platform/core   # copy-styles 向 dist designer.css 注入令牌块
npm run styles -w @worm-print-platform/canvas # gen-styles / gen-theme-tokens 派生
```

禁止手改：`packages/canvas/src/styles/designer.css`、`packages/canvas/src/dark-theme-tokens.ts`、`packages/echarts/dist`。

## 6. 守卫与验收

```bash
npm run test:tokens
```

- 守卫扫描共享样式中的裸色与令牌化属性上的裸尺寸；基线 `scripts/design-tokens.baseline.json` 冻结存量，只允许在迁移批次用 `node scripts/check-design-tokens.mjs --update` 收紧。
- 当前覆盖 hex/rgb/hsl 颜色函数与 px/ms/s/rem/em/%/vw/vh 尺寸；`var()` 嵌套的动态色跳过，命名颜色与 `color-mix()`/`oklch()` 暂不扫描。
- 样式改动必须在真实浏览器验证（悬停、暗色切换、浮层），单测与布局数据不能替代。

## 7. 迁移状态

本阶段只立体系：存量 576 处裸色与 995 处裸 px 按「颜色 → 间距/字号 → 圆角/阴影/动效/层级」分批迁移，每批做视觉回归并收紧基线。
