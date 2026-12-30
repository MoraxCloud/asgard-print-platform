# 设计令牌体系实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为设计器外壳建立单真源、可派生、可守卫的设计令牌体系，并为后续「用法原则 + 组件模式」提供稳定底座。

**Architecture:** `packages/core/src/styles/theme.css` 是唯一手写源，包含 primitive 色板、内部刻度与 55 项冻结的语义令牌；core 构建向 dist 注入 `.designer-container` 令牌块，canvas 构建从同一源派生 `:host/.designer-container` 样式与暗色 TS 表；契约测试锁定齐备性与取值快照，Node 守卫拦截新增裸色/裸尺寸。本阶段不迁移存量样式。

**Tech Stack:** CSS Custom Properties、TypeScript、Node ESM 脚本、Vitest、Vite、Playwright（人工验收辅助）。

**Spec:** 无独立设计文档；决策来自 2026-12-12 逐题压测共识，记录在下方「共识与约束」。

## 共识与约束

- 范围：只覆盖 `<print-designer>` 外壳 UI（canvas 外壳控件、属性台、工具栏、弹窗、面板、右键菜单、浮层）；插件面板与纸张渲染世界（mm/pt）不在内。
- 契约：现有 55 项 `--pd-*` 宿主令牌与 `themeConfig.overrides` 冻结，只允许追加，不改名不删除；内部令牌不进宿主契约。
- 分层：颜色 primitive + 语义两层；非颜色类别（间距/字号/行高/字重/圆角/动效/层级）只有单层内部刻度，用角色或像素档位命名，不写 var 套 var 的空转 alias。
- 真源：`packages/core/src/styles/theme.css` 唯一手写；`canvas/src/styles/designer.css`、`canvas/src/dark-theme-tokens.ts`、core dist 的 `.designer-container` 令牌块全部派生，禁手改。
- 命名：统一 `--pd-` 前缀；primitive 用 `--pd-primitive-*`；间距 `--pd-space-<像素>`；字号/行高/字重/圆角/动效/层级按角色命名。
- 间距改名：旧 `--pd-space-1/2/3`（4/8/12px）直接改名为 `--pd-space-4/8/12`，不留别名；全仓仅共享样式 42 处引用，插件与宿主未使用。
- 刻度：间距 4px 基准允许 2px 半步（0/2/4/6/8/10/12/16/20/24）；字号 10/11/12/13/14/16/18/20；圆角 4/6/8/999；动效 100/150/200ms；层级按现有浮层关系定档。
- 暗色：47 项暗色值迁入 theme.css 的 `.pd-theme-dark` 块并由脚本生成 TS；8 项画布保真令牌（canvas-bg/paper/handle/ruler/ruler-bg/ruler-cursor/shadow-paper/radius）不换肤。
- 消费：仅 CSS 变量 + `theme/themeConfig`；不新增 JS/JSON 令牌值导出。
- 迁移：本阶段只立体系；存量 576 裸色 / 995 裸 px 按类别后续分批迁移。
- 守卫：Node 脚本 + 白名单基线拦截新增裸值；契约测试校验 55 项齐备、派生一致与取值快照；关键界面用真实浏览器验收并截图留证，不建像素基线。
- 文档：`docs/guide` 出令牌参考；`.agents/skills/worm-print-ui-design-standards` 只写 MUST 规则与流程；AGENTS.md 索引 + `designer-ui-expert` member 登记；不进 `skills/` 对外分发。
- 旧规则归并：新建技能时一并迁入此前规划的「浮层不被裁剪」规则，WC 技能回退编号并留指针。

## 文件清单

**新建**

| 文件 | 职责 |
| --- | --- |
| `packages/canvas/src/__tests__/design-tokens.spec.ts` | 令牌齐备性、分层、浅/暗取值快照、派生一致性 |
| `packages/canvas/scripts/gen-theme-tokens.mjs` | 从 theme.css 抽取 `.pd-theme-dark` 生成 TS |
| `packages/canvas/src/dark-theme-tokens.ts` | 生成物：暗色令牌表 |
| `scripts/check-design-tokens.mjs` | 裸色/裸尺寸守卫（CLI + 可导入分析函数） |
| `scripts/check-design-tokens.test.mjs` | 守卫自身的行为测试 |
| `scripts/design-tokens.baseline.json` | 存量裸值白名单（计数基线） |
| `docs/guide/11-design-tokens.md` | 宿主与贡献者令牌参考 |
| `.agents/skills/worm-print-ui-design-standards/SKILL.md` | 前端 UI 设计规范（令牌 + 浮层 + 验收） |

**修改**

| 文件 | 改动 |
| --- | --- |
| `packages/core/src/styles/theme.css` | 重构为 primitive + 内部刻度 + 语义令牌 + 暗色块 |
| `packages/core/src/styles/designer.css` | 删除容器令牌块；间距引用改名 |
| `packages/core/scripts/copy-styles.mjs` | 向 dist designer.css 注入令牌块 |
| `packages/canvas/scripts/gen-styles.mjs` | 改从 theme.css 提取 `:root`，派生 `:host` 与 `.designer-container` |
| `packages/canvas/package.json` | `styles` 脚本加入 gen-theme-tokens |
| `packages/canvas/src/theme-tokens.ts` | 仅保留 CANVAS_UNCHANGED_TOKENS |
| `packages/canvas/src/print-designer.ts` | 暗色表改从生成模块导入 |
| `packages/canvas/src/__tests__/theme-params.spec.ts` | 导入路径调整 + 暗色表覆盖数断言 |
| `package.json`（根） | 新增 `test:tokens`，加入 `test` 链 |
| `docs/guide/README.md` | 章节表新增 11 |
| `packages/canvas/README.md` | 令牌说明链接到新文档 |
| `.agents/skills/worm-print-web-component-standards/SKILL.md` | 迁出浮层规则、编号回退、指针、WC-21 修订、版本 0.1.2 |
| `AGENTS.md` | 技能索引新增一行 |
| `.orca/members/designer-ui-expert/member.json` | skills 加入新技能 |

---

### Task 1: theme.css 重构为单真源

**Files:**
- Create: `packages/canvas/src/__tests__/design-tokens.spec.ts`
- Modify: `packages/core/src/styles/theme.css`

**Interfaces:**
- Consumes: `PRINT_DESIGNER_THEME_TOKENS`、`CANVAS_UNCHANGED_TOKENS`
- Produces: theme.css 中的 primitive、内部刻度与 55 项语义令牌；后续任务依赖的令牌名称与 `.pd-theme-dark` 选择器

- [ ] **Step 1: 先写失败测试**

创建 `packages/canvas/src/__tests__/design-tokens.spec.ts`：

```ts
// 设计令牌契约：theme.css 为唯一真源；锁定齐备性、分层与浅/暗取值快照。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRINT_DESIGNER_THEME_TOKENS } from '../host-contract'
import { CANVAS_UNCHANGED_TOKENS } from '../theme-tokens'

const CSS = readFileSync(resolve(process.cwd(), '../core/src/styles/theme.css'), 'utf8')

function selectorBody(selector: string): string {
  const spaced = CSS.indexOf(`${selector} {`)
  const at = spaced >= 0 ? spaced : CSS.indexOf(`${selector}{`)
  if (at < 0) throw new Error(`theme.css 缺少 ${selector} 块`)
  const open = CSS.indexOf('{', at)
  const close = CSS.indexOf('}', open)
  return CSS.slice(open + 1, close)
}

function declarations(body: string): Map<string, string> {
  return new Map([...body.matchAll(/(--pd-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))
}

const light = declarations(selectorBody(':root'))
const dark = declarations(selectorBody('.pd-theme-dark'))

function resolveVar(name: string, seen: Set<string> = new Set()): string {
  if (seen.has(name)) throw new Error(`令牌循环引用：${name}`)
  seen.add(name)
  const value = light.get(name)
  if (value === undefined) throw new Error(`${name} 未在 theme.css 的 :root 定义`)
  return value.replace(/var\((--pd-[a-z0-9-]+)\)/g, (_, ref: string) => resolveVar(ref, seen))
}

const norm = (value: string) => value.replace(/\s+/g, '').toLowerCase()

// 迁移前浅色取值快照：重构 token 结构不得改变任何一项的最终取值。
const LIGHT_SNAPSHOT: Record<string, string> = {
  '--pd-bg': '#f3f5f9',
  '--pd-surface': '#ffffff',
  '--pd-field-bg': '#f4f6fa',
  '--pd-sidebar': '#ffffff',
  '--pd-sidebar-hover': '#f0f3f9',
  '--pd-canvas-bg': '#e6e9f0',
  '--pd-paper': '#ffffff',
  '--pd-accent': '#165dff',
  '--pd-accent-2': '#3d7bff',
  '--pd-accent-soft': 'rgba(22,93,255,.09)',
  '--pd-accent-secondary': '#f56c6c',
  '--pd-danger-soft': 'rgba(245,108,108,.1)',
  '--pd-ink-green': '#67c23a',
  '--pd-text': '#2a2e37',
  '--pd-text-muted': '#8b909c',
  '--pd-text-faint': '#b4b9c4',
  '--pd-border': '#d9dde6',
  '--pd-border-soft': '#e9ecf2',
  '--pd-input-bg': '#ffffff',
  '--pd-hover-tint': '#ecf5ff',
  '--pd-danger': '#e53e3e',
  '--pd-danger-bg': '#fef2f2',
  '--pd-danger-border': '#fecaca',
  '--pd-menu-text': '#333',
  '--pd-menu-hover': '#f5f7fa',
  '--pd-menu-border': '#dcdfe6',
  '--pd-menu-divider': '#ebeef5',
  '--pd-menu-muted': '#909399',
  '--pd-menu-disabled': '#c0c4cc',
  '--pd-scrollbar': 'rgba(23,32,60,.18)',
  '--pd-scrollbar-thumb': 'rgba(23,32,60,.16)',
  '--pd-scrollbar-thumb-hover': 'rgba(23,32,60,.3)',
  '--pd-help-field-bg': '#f0f9ff',
  '--pd-help-field-line': '#bae6fd',
  '--pd-help-field-ink': '#0369a1',
  '--pd-help-function-bg': '#f0fdf4',
  '--pd-help-function-line': '#bbf7d0',
  '--pd-help-function-ink': '#166534',
  '--pd-help-variable-bg': '#fefce8',
  '--pd-help-variable-line': '#fde68a',
  '--pd-help-variable-ink': '#854d0e',
  '--pd-help-conditional-bg': '#fdf2f8',
  '--pd-help-conditional-line': '#fbcfe8',
  '--pd-help-conditional-ink': '#9d174d',
  '--pd-handle': '#165dff',
  '--pd-ruler': '#9aa1af',
  '--pd-ruler-bg': '#f8f9fc',
  '--pd-ruler-cursor': '#165dff',
  '--pd-radius': '6px',
  '--pd-shadow-sm': '01px2pxrgba(23,32,60,.05)',
  '--pd-shadow-md': '02px8pxrgba(23,32,60,.06),010px28pxrgba(23,32,60,.07)',
  '--pd-shadow-paper': '0001pxrgba(23,32,60,.05),01px2pxrgba(23,32,60,.06),08px20pxrgba(23,32,60,.08),026px60pxrgba(23,32,60,.15)',
  '--pd-success': '#16a34a',
  '--pd-text-regular': '#606266',
  '--pd-fill-light': '#f5f7fa',
}

// 迁移前暗色预设快照：值必须逐项搬移，不允许顺手调色。
const DARK_SNAPSHOT: Record<string, string> = {
  '--pd-bg': '#181a20',
  '--pd-surface': '#1f2229',
  '--pd-field-bg': '#252830',
  '--pd-sidebar': '#1f2229',
  '--pd-sidebar-hover': '#2b2f39',
  '--pd-accent': '#4c8dff',
  '--pd-accent-2': '#6c9dff',
  '--pd-accent-soft': 'rgba(76,141,255,.16)',
  '--pd-accent-secondary': '#ff7a7a',
  '--pd-danger-soft': 'rgba(255,122,122,.14)',
  '--pd-ink-green': '#6cce5a',
  '--pd-text': '#e6e8ee',
  '--pd-text-muted': '#9aa0ad',
  '--pd-text-faint': '#6f7683',
  '--pd-text-regular': '#c9cdd8',
  '--pd-border': '#3a3f4b',
  '--pd-border-soft': '#2d323c',
  '--pd-input-bg': '#262a33',
  '--pd-hover-tint': 'rgba(76,141,255,.12)',
  '--pd-fill-light': '#2b2f39',
  '--pd-danger': '#ff6b6b',
  '--pd-danger-bg': '#3a2226',
  '--pd-danger-border': '#6b3535',
  '--pd-success': '#4ade80',
  '--pd-menu-text': '#d6d9e0',
  '--pd-menu-hover': '#2b2f39',
  '--pd-menu-border': '#3a3f4b',
  '--pd-menu-divider': '#2d323c',
  '--pd-menu-muted': '#8b91a0',
  '--pd-menu-disabled': '#555b68',
  '--pd-scrollbar': 'rgba(255,255,255,.18)',
  '--pd-scrollbar-thumb': 'rgba(255,255,255,.16)',
  '--pd-scrollbar-thumb-hover': 'rgba(255,255,255,.3)',
  '--pd-help-field-bg': '#16283a',
  '--pd-help-field-line': '#2c5870',
  '--pd-help-field-ink': '#7cc4f5',
  '--pd-help-function-bg': '#162e22',
  '--pd-help-function-line': '#2c5b3c',
  '--pd-help-function-ink': '#79d69a',
  '--pd-help-variable-bg': '#302c16',
  '--pd-help-variable-line': '#6b5d24',
  '--pd-help-variable-ink': '#d6b25e',
  '--pd-help-conditional-bg': '#301a28',
  '--pd-help-conditional-line': '#6b3454',
  '--pd-help-conditional-ink': '#e58ab5',
  '--pd-shadow-sm': '01px2pxrgba(0,0,0,.3)',
  '--pd-shadow-md': '02px8pxrgba(0,0,0,.4),010px28pxrgba(0,0,0,.5)',
}

const SPACING = ['--pd-space-0', '--pd-space-2', '--pd-space-4', '--pd-space-6', '--pd-space-8', '--pd-space-10', '--pd-space-12', '--pd-space-16', '--pd-space-20', '--pd-space-24']
const TYPE = [
  '--pd-font-size-caption', '--pd-font-size-hint', '--pd-font-size-body', '--pd-font-size-body-lg',
  '--pd-font-size-subhead', '--pd-font-size-title', '--pd-font-size-headline', '--pd-font-size-display',
  '--pd-line-height-none', '--pd-line-height-tight', '--pd-line-height-snug', '--pd-line-height-normal', '--pd-line-height-relaxed',
  '--pd-font-weight-regular', '--pd-font-weight-medium', '--pd-font-weight-semibold', '--pd-font-weight-bold',
]
const RADIUS = ['--pd-radius-sm', '--pd-radius-md', '--pd-radius-lg', '--pd-radius-pill']
const MOTION = ['--pd-duration-fast', '--pd-duration-base', '--pd-duration-slow', '--pd-ease-standard', '--pd-ease-out']
const Z = ['--pd-z-base', '--pd-z-sticky', '--pd-z-dropdown', '--pd-z-popover', '--pd-z-overlay', '--pd-z-dialog', '--pd-z-toast', '--pd-z-tooltip']

describe('theme.css 单一真源', () => {
  it('55 项宿主契约令牌齐备，取值与迁移前快照一致', () => {
    for (const token of PRINT_DESIGNER_THEME_TOKENS) {
      expect(light.has(token), `${token} 未定义`).toBe(true)
      expect(norm(resolveVar(token)), `${token} 取值漂移`).toBe(LIGHT_SNAPSHOT[token])
    }
  })

  it('语义令牌只引用 primitive / 内部刻度，不再内联色值', () => {
    for (const token of PRINT_DESIGNER_THEME_TOKENS) {
      expect(light.get(token), token).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(|hsla?\(/i)
    }
  })

  it('暗色块 = 55 项 − 8 项画布保真令牌，取值与迁移前一致', () => {
    const keys = [...dark.keys()].sort()
    expect(keys).toHaveLength(PRINT_DESIGNER_THEME_TOKENS.length - CANVAS_UNCHANGED_TOKENS.length)
    expect(new Set([...keys, ...CANVAS_UNCHANGED_TOKENS])).toEqual(new Set(PRINT_DESIGNER_THEME_TOKENS))
    for (const token of keys) expect(norm(dark.get(token)!), token).toBe(DARK_SNAPSHOT[token])
  })

  it('七类内部刻度令牌齐备，旧间距索引已移除', () => {
    for (const token of [...SPACING, ...TYPE, ...RADIUS, ...MOTION, ...Z]) {
      expect(light.has(token), `${token} 未定义`).toBe(true)
    }
    expect(light.has('--pd-space-1')).toBe(false)
    expect(light.has('--pd-space-3')).toBe(false)
    expect(light.get('--pd-space-2')).toBe('2px')
  })
})
```

- [ ] **Step 2: 运行并确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/design-tokens.spec.ts`
Expected: FAIL —— `theme.css 缺少 .pd-theme-dark 块`（或语义令牌内联色值断言失败）。

- [ ] **Step 3: 重写 theme.css**

用以下内容整体替换 `packages/core/src/styles/theme.css`：

```css
/* 设计器主题令牌的单一来源：canvas（Shadow DOM :host）、core dist（.designer-container）
   与暗色 TS 表都由这里生成，宿主可用 theme / themeConfig 覆盖同名变量。
   结构：primitive 色板 → 内部刻度（间距/字号/行高/字重/圆角/动效/层级）→ 语义令牌。
   语义令牌 55 项属于宿主契约，名称与语义冻结；内部 token 不进 PRINT_DESIGNER_THEME_TOKENS。
   只声明变量，不声明排版。 */
:root {
  /* ===== primitive：色板（内部使用） ===== */
  --pd-primitive-blue-50: #ecf5ff;
  --pd-primitive-blue-500: #3D7BFF;
  --pd-primitive-blue-600: #165DFF;
  --pd-primitive-blue-a09: rgba(22, 93, 255, .09);
  --pd-primitive-red-50: #fef2f2;
  --pd-primitive-red-200: #fecaca;
  --pd-primitive-red-500: #f56c6c;
  --pd-primitive-red-600: #e53e3e;
  --pd-primitive-red-a10: rgba(245, 108, 108, .1);
  --pd-primitive-green-500: #67c23a;
  --pd-primitive-green-600: #16a34a;
  --pd-primitive-neutral-0: #ffffff;
  --pd-primitive-neutral-20: #f8f9fc;
  --pd-primitive-neutral-30: #f5f7fa;
  --pd-primitive-neutral-40: #f4f6fa;
  --pd-primitive-neutral-50: #f3f5f9;
  --pd-primitive-neutral-60: #f0f3f9;
  --pd-primitive-neutral-100: #e6e9f0;
  --pd-primitive-neutral-110: #e9ecf2;
  --pd-primitive-neutral-120: #ebeef5;
  --pd-primitive-neutral-180: #d9dde6;
  --pd-primitive-neutral-200: #dcdfe6;
  --pd-primitive-neutral-300: #c0c4cc;
  --pd-primitive-neutral-400: #b4b9c4;
  --pd-primitive-neutral-500: #9aa1af;
  --pd-primitive-neutral-550: #909399;
  --pd-primitive-neutral-600: #8b909c;
  --pd-primitive-neutral-700: #606266;
  --pd-primitive-neutral-800: #333;
  --pd-primitive-neutral-900: #2a2e37;
  --pd-primitive-ink-a05: rgba(23, 32, 60, .05);
  --pd-primitive-ink-a06: rgba(23, 32, 60, .06);
  --pd-primitive-ink-a07: rgba(23, 32, 60, .07);
  --pd-primitive-ink-a08: rgba(23, 32, 60, .08);
  --pd-primitive-ink-a15: rgba(23, 32, 60, .15);
  --pd-primitive-ink-a16: rgba(23, 32, 60, .16);
  --pd-primitive-ink-a18: rgba(23, 32, 60, .18);
  --pd-primitive-ink-a30: rgba(23, 32, 60, .3);
  --pd-primitive-sky-50: #f0f9ff;
  --pd-primitive-sky-200: #bae6fd;
  --pd-primitive-sky-700: #0369a1;
  --pd-primitive-emerald-50: #f0fdf4;
  --pd-primitive-emerald-200: #bbf7d0;
  --pd-primitive-emerald-700: #166534;
  --pd-primitive-amber-50: #fefce8;
  --pd-primitive-amber-200: #fde68a;
  --pd-primitive-amber-700: #854d0e;
  --pd-primitive-pink-50: #fdf2f8;
  --pd-primitive-pink-200: #fbcfe8;
  --pd-primitive-pink-700: #9d174d;

  /* ===== 内部刻度：间距（4px 基准，允许 2px 半步；像素档位命名） ===== */
  /* 注意：--pd-space-2 语义已由旧索引（8px）变更为 2px，外部如有使用请改到 --pd-space-8。 */
  --pd-space-0: 0;
  --pd-space-2: 2px;
  --pd-space-4: 4px;
  --pd-space-6: 6px;
  --pd-space-8: 8px;
  --pd-space-10: 10px;
  --pd-space-12: 12px;
  --pd-space-16: 16px;
  --pd-space-20: 20px;
  --pd-space-24: 24px;

  /* ===== 内部刻度：字号 / 行高 / 字重（角色命名） ===== */
  --pd-font-size-caption: 10px;
  --pd-font-size-hint: 11px;
  --pd-font-size-body: 12px;
  --pd-font-size-body-lg: 13px;
  --pd-font-size-subhead: 14px;
  --pd-font-size-title: 16px;
  --pd-font-size-headline: 18px;
  --pd-font-size-display: 20px;
  --pd-line-height-none: 1;
  --pd-line-height-tight: 1.3;
  --pd-line-height-snug: 1.4;
  --pd-line-height-normal: 1.5;
  --pd-line-height-relaxed: 1.6;
  --pd-font-weight-regular: 400;
  --pd-font-weight-medium: 500;
  --pd-font-weight-semibold: 600;
  --pd-font-weight-bold: 700;

  /* ===== 内部刻度：圆角 ===== */
  --pd-radius-sm: 4px;
  --pd-radius-md: 6px;
  --pd-radius-lg: 8px;
  --pd-radius-pill: 999px;

  /* ===== 内部刻度：动效 ===== */
  --pd-duration-fast: 100ms;
  --pd-duration-base: 150ms;
  --pd-duration-slow: 200ms;
  --pd-ease-standard: ease;
  --pd-ease-out: ease-out;

  /* ===== 内部刻度：层级 ===== */
  --pd-z-base: 0;
  --pd-z-sticky: 10;
  --pd-z-dropdown: 100;
  --pd-z-popover: 200;
  --pd-z-overlay: 1000;
  --pd-z-dialog: 2000;
  --pd-z-toast: 3000;
  --pd-z-tooltip: 9999;

  /* ===== 语义令牌：宿主契约 55 项（名称与语义冻结） ===== */
  --pd-bg: var(--pd-primitive-neutral-50);
  --pd-surface: var(--pd-primitive-neutral-0);
  --pd-field-bg: var(--pd-primitive-neutral-40);
  --pd-sidebar: var(--pd-primitive-neutral-0);
  --pd-sidebar-hover: var(--pd-primitive-neutral-60);
  --pd-canvas-bg: var(--pd-primitive-neutral-100);
  --pd-paper: var(--pd-primitive-neutral-0);
  --pd-accent: var(--pd-primitive-blue-600);
  --pd-accent-2: var(--pd-primitive-blue-500);
  --pd-accent-soft: var(--pd-primitive-blue-a09);
  --pd-accent-secondary: var(--pd-primitive-red-500);
  --pd-danger-soft: var(--pd-primitive-red-a10);
  --pd-ink-green: var(--pd-primitive-green-500);
  --pd-text: var(--pd-primitive-neutral-900);
  --pd-text-muted: var(--pd-primitive-neutral-600);
  --pd-text-faint: var(--pd-primitive-neutral-400);
  --pd-border: var(--pd-primitive-neutral-180);
  --pd-border-soft: var(--pd-primitive-neutral-110);
  --pd-input-bg: var(--pd-primitive-neutral-0);
  --pd-hover-tint: var(--pd-primitive-blue-50);
  --pd-danger: var(--pd-primitive-red-600);
  --pd-danger-bg: var(--pd-primitive-red-50);
  --pd-danger-border: var(--pd-primitive-red-200);
  --pd-menu-text: var(--pd-primitive-neutral-800);
  --pd-menu-hover: var(--pd-primitive-neutral-30);
  --pd-menu-border: var(--pd-primitive-neutral-200);
  --pd-menu-divider: var(--pd-primitive-neutral-120);
  --pd-menu-muted: var(--pd-primitive-neutral-550);
  --pd-menu-disabled: var(--pd-primitive-neutral-300);
  --pd-scrollbar: var(--pd-primitive-ink-a18);
  --pd-scrollbar-thumb: var(--pd-primitive-ink-a16);
  --pd-scrollbar-thumb-hover: var(--pd-primitive-ink-a30);
  --pd-help-field-bg: var(--pd-primitive-sky-50);
  --pd-help-field-line: var(--pd-primitive-sky-200);
  --pd-help-field-ink: var(--pd-primitive-sky-700);
  --pd-help-function-bg: var(--pd-primitive-emerald-50);
  --pd-help-function-line: var(--pd-primitive-emerald-200);
  --pd-help-function-ink: var(--pd-primitive-emerald-700);
  --pd-help-variable-bg: var(--pd-primitive-amber-50);
  --pd-help-variable-line: var(--pd-primitive-amber-200);
  --pd-help-variable-ink: var(--pd-primitive-amber-700);
  --pd-help-conditional-bg: var(--pd-primitive-pink-50);
  --pd-help-conditional-line: var(--pd-primitive-pink-200);
  --pd-help-conditional-ink: var(--pd-primitive-pink-700);
  --pd-handle: var(--pd-primitive-blue-600);
  --pd-ruler: var(--pd-primitive-neutral-500);
  --pd-ruler-bg: var(--pd-primitive-neutral-20);
  --pd-ruler-cursor: var(--pd-primitive-blue-600);
  --pd-radius: var(--pd-radius-md);
  --pd-shadow-sm: 0 1px 2px var(--pd-primitive-ink-a05);
  --pd-shadow-md: 0 2px 8px var(--pd-primitive-ink-a06), 0 10px 28px var(--pd-primitive-ink-a07);
  --pd-shadow-paper: 0 0 0 1px var(--pd-primitive-ink-a05), 0 1px 2px var(--pd-primitive-ink-a06), 0 8px 20px var(--pd-primitive-ink-a08), 0 26px 60px var(--pd-primitive-ink-a15);
  --pd-success: var(--pd-primitive-green-600);
  --pd-text-regular: var(--pd-primitive-neutral-700);
  --pd-fill-light: var(--pd-primitive-neutral-30);
}

/* 暗色令牌源：canvas 构建时由 scripts/gen-theme-tokens.mjs 抽取为 TS 表，
   由 theme 参数写入内部容器行内变量；全局 CSS 消费方可在根节点加 .pd-theme-dark 启用。
   画布保真 8 项（canvas-bg/paper/handle/ruler/ruler-bg/ruler-cursor/shadow-paper/radius）刻意不换肤。 */
.pd-theme-dark {
  --pd-bg: #181a20;
  --pd-surface: #1f2229;
  --pd-field-bg: #252830;
  --pd-sidebar: #1f2229;
  --pd-sidebar-hover: #2b2f39;
  --pd-accent: #4C8DFF;
  --pd-accent-2: #6C9DFF;
  --pd-accent-soft: rgba(76, 141, 255, .16);
  --pd-accent-secondary: #ff7a7a;
  --pd-danger-soft: rgba(255, 122, 122, .14);
  --pd-ink-green: #6cce5a;
  --pd-text: #e6e8ee;
  --pd-text-muted: #9aa0ad;
  --pd-text-faint: #6f7683;
  --pd-text-regular: #c9cdd8;
  --pd-border: #3a3f4b;
  --pd-border-soft: #2d323c;
  --pd-input-bg: #262a33;
  --pd-hover-tint: rgba(76, 141, 255, .12);
  --pd-fill-light: #2b2f39;
  --pd-danger: #ff6b6b;
  --pd-danger-bg: #3a2226;
  --pd-danger-border: #6b3535;
  --pd-success: #4ade80;
  --pd-menu-text: #d6d9e0;
  --pd-menu-hover: #2b2f39;
  --pd-menu-border: #3a3f4b;
  --pd-menu-divider: #2d323c;
  --pd-menu-muted: #8b91a0;
  --pd-menu-disabled: #555b68;
  --pd-scrollbar: rgba(255, 255, 255, .18);
  --pd-scrollbar-thumb: rgba(255, 255, 255, .16);
  --pd-scrollbar-thumb-hover: rgba(255, 255, 255, .3);
  --pd-help-field-bg: #16283a;
  --pd-help-field-line: #2c5870;
  --pd-help-field-ink: #7cc4f5;
  --pd-help-function-bg: #162e22;
  --pd-help-function-line: #2c5b3c;
  --pd-help-function-ink: #79d69a;
  --pd-help-variable-bg: #302c16;
  --pd-help-variable-line: #6b5d24;
  --pd-help-variable-ink: #d6b25e;
  --pd-help-conditional-bg: #301a28;
  --pd-help-conditional-line: #6b3454;
  --pd-help-conditional-ink: #e58ab5;
  --pd-shadow-sm: 0 1px 2px rgba(0, 0, 0, .3);
  --pd-shadow-md: 0 2px 8px rgba(0, 0, 0, .4), 0 10px 28px rgba(0, 0, 0, .5);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/design-tokens.spec.ts`
Expected: PASS（4 项）。

- [ ] **Step 5: 回归既有契约测试**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/host-contract.spec.ts src/__tests__/theme-params.spec.ts`
Expected: PASS；暗色表此时仍在 `theme-tokens.ts`，行为不变。

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/styles/theme.css packages/canvas/src/__tests__/design-tokens.spec.ts
git commit -m "feat: theme.css 收敛为设计令牌单一真源"
```

### Task 2: 派生链改造（core dist 与 canvas 样式）

**Files:**
- Modify: `packages/core/src/styles/designer.css`
- Modify: `packages/canvas/scripts/gen-styles.mjs`
- Modify: `packages/core/scripts/copy-styles.mjs`
- Modify: `packages/canvas/src/__tests__/design-tokens.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 theme.css 结构（`:root` 块）
- Produces: 派生后的 `:host` / `.designer-container` 令牌块；core dist 的 `.designer-container` 注入；间距引用改名后的共享样式

- [ ] **Step 1: 追加失败测试**

在 `design-tokens.spec.ts` 末尾新增，并先把既有的 `selectorBody` 改为通用函数：

```ts
function bodyOf(css: string, selector: string): string {
  const spaced = css.indexOf(`${selector} {`)
  const at = spaced >= 0 ? spaced : css.indexOf(`${selector}{`)
  if (at < 0) throw new Error(`缺少 ${selector} 块`)
  const open = css.indexOf('{', at)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

function selectorBody(selector: string): string {
  return bodyOf(CSS, selector)
}

it('canvas 派生样式从 theme.css 同步 :host 与 .designer-container', () => {
  const derived = readFileSync(resolve(process.cwd(), 'src/styles/designer.css'), 'utf8')
  const merged = (pattern: RegExp) => new Map(
    [...derived.matchAll(pattern)].flatMap(m => [...declarations(m[1])]),
  )
  const host = merged(/:host\s*\{([\s\S]*?)\}/g)
  const container = merged(/\.designer-container\s*\{([\s\S]*?)\}/g)
  for (const [token, value] of light) {
    expect(host.get(token), `:host 缺少 ${token}`).toBe(value)
    expect(container.get(token), `.designer-container 缺少 ${token}`).toBe(value)
  }
  expect(derived).not.toMatch(/--pd-space-1\s*:/)
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/design-tokens.spec.ts`
Expected: FAIL —— `:host 缺少 --pd-primitive-blue-50`（派生文件仍是旧令牌块）。

- [ ] **Step 3: 删除共享样式中的令牌块并改名间距引用**

Run:

```bash
node - <<'EOF'
const fs = require('node:fs')
const file = 'packages/core/src/styles/designer.css'
let s = fs.readFileSync(file, 'utf8')
const start = s.indexOf('.designer-container{--pd-bg:')
if (start < 0) throw new Error('未找到容器令牌块')
const end = s.indexOf('height:100%;display:flex;flex-direction:column;background:var(--pd-bg)}', start)
if (end < 0) throw new Error('未找到容器令牌块尾部')
s = s.slice(0, start) + '.designer-container{' + s.slice(end)
s = s.replace(/--pd-space-1(?!\d)/g, '--pd-space-4')
  .replace(/--pd-space-2(?!\d)/g, '--pd-space-8')
  .replace(/--pd-space-3(?!\d)/g, '--pd-space-12')
fs.writeFileSync(file, s, 'utf8')
EOF
```

校验：

```bash
rg -c -- "--pd-space-(4|8|12)\b" packages/core/src/styles/designer.css
rg -o --no-filename -- "--pd-space-[0-9]+" packages/core/src/styles/designer.css | sort | uniq -c
```

Expected: 仅剩 `--pd-space-4 / --pd-space-8 / --pd-space-12`，无 1/2/3。

- [ ] **Step 4: 重写 gen-styles.mjs**

用以下内容整体替换 `packages/canvas/scripts/gen-styles.mjs`：

```js
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/**
 * 从 core 的共享样式源派生本包（canvas）的 Shadow DOM 样式表。
 *
 * 唯一真源：packages/core/src/styles/theme.css（:root 令牌）与 designer.css（规则）。
 * 本脚本补两层：:host 块级基线；把 :root 令牌同时写到 :host 与 .designer-container，
 * 保证浮层（挂 shadow root）与容器子树解析到同一批变量。
 */
const THEME_CSS = fileURLToPath(new URL('../../../packages/core/src/styles/theme.css', import.meta.url))
const SHARED_CSS = fileURLToPath(new URL('../../../packages/core/src/styles/designer.css', import.meta.url))
const CANVAS_CSS = fileURLToPath(new URL('../../../packages/print-canvas/dist/canvas.css', import.meta.url))
const OUT_DIR = fileURLToPath(new URL('../src/styles/', import.meta.url))
const OUT = `${OUT_DIR}designer.css`

const shared = readFileSync(SHARED_CSS, 'utf8')
const theme = readFileSync(THEME_CSS, 'utf8')
const rootBlock = theme.match(/:root\s*\{([\s\S]*?)\}/)
if (!rootBlock) {
  console.error('[gen-styles] theme.css 缺少 :root 令牌块')
  process.exit(1)
}

/** 自定义元素默认 display:inline，宿主不给块级+高度的话设计器 flex 布局整体塌陷。 */
const hostBaseline = `/* 由 scripts/gen-styles.mjs 从 core 共享样式源派生，请勿手改；改样式请改 core/src/styles/designer.css */
/* 只补自定义元素必需的块级基线，其余一概不加：
   · 排版（字体/字号/行高/颜色）不声明——Vue 3 轨侧同样从宿主页继承，写在这里会穿透到 .print-element 改变行高度量；
   · box-sizing 不 blanket 继承——Vue 3 轨各控件按需自带 box-sizing，全局 border-box 会让 padding/border 少算一圈（右键菜单曾差 12px）。 */
:host {
  display: block;
  width: 100%;
  height: 100%;
}
`

const tokenBody = rootBlock[1].trim()
const tokenBlocks = `
/* 由 scripts/gen-styles.mjs 从 core/src/styles/theme.css 派生，请勿手改 */
:host {
${tokenBody}
}

.designer-container {
${tokenBody}
}
`

/** 漂移检测：Vue 3 轨已构建时，检查其规则选择器是否仍被共享源覆盖（只报告，不阻断） */
if (process.argv.includes('--check')) {
  if (!existsSync(CANVAS_CSS)) {
    console.log('[gen-styles] 漂移检测：canvas 未构建，跳过（共享源不依赖它）')
  } else {
    const unscoped = readFileSync(CANVAS_CSS, 'utf8').replace(/\[data-v-[0-9a-f]{6,10}\]/g, '')
    const keys = [...unscoped.matchAll(/(?:^|\})\s*([^{}]+)\{/g)]
      .map(m => m[1].trim().split(',')[0].trim())
      .filter(s => s && !s.startsWith('@') && !s.startsWith(':root'))
    const missed = [...new Set(keys)].filter(s => !shared.includes(s))
    console.log(`[gen-styles] 漂移检测：canvas ${keys.length} 个选择器，共享源未覆盖 ${missed.length} 个`)
    if (missed.length) console.warn('[gen-styles] 可能漂移的选择器：', missed.slice(0, 12).join(' | '))
  }
}

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(OUT, `${hostBaseline}${tokenBlocks}${shared}`, 'utf8')

const bytes = Buffer.byteLength(`${hostBaseline}${tokenBlocks}${shared}`, 'utf8')
const rules = (shared.match(/\{/g) || []).length
console.log(`[gen-styles] 已派生 src/styles/designer.css：${rules} 条规则 / ${(bytes / 1024).toFixed(1)} kB`)
```

- [ ] **Step 5: 让 core dist 也带令牌块**

用以下内容整体替换 `packages/core/scripts/copy-styles.mjs`：

```js
/**
 * 把共享样式源随 core 一起发布：tsup 只产 JS/声明，designer.css / theme.css /
 * icon-manifest.json 需要单独复制进 dist，供 exports 子路径消费。
 * 另把 theme.css 的 :root / .pd-theme-dark 注入 dist designer.css，
 * 保证只引 designer.css 的存量宿主仍能拿到同名令牌。
 */
import { mkdirSync, readdirSync, copyFileSync, readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../src/styles', import.meta.url))
const OUT = fileURLToPath(new URL('../dist/styles', import.meta.url))

mkdirSync(OUT, { recursive: true })
const files = readdirSync(SRC)
for (const name of files) copyFileSync(join(SRC, name), join(OUT, name))

const theme = readFileSync(join(SRC, 'theme.css'), 'utf8')
const root = theme.match(/:root\s*\{([\s\S]*?)\}/)
if (!root) {
  console.error('[copy-styles] theme.css 缺少 :root 令牌块')
  process.exit(1)
}
const dark = theme.match(/\.pd-theme-dark\s*\{([\s\S]*?)\}/)
const blocks = `
/* 由 scripts/copy-styles.mjs 从 theme.css 注入，请勿手改 */
.designer-container {
${root[1].trim()}
}
${dark ? `
.pd-theme-dark {
${dark[1].trim()}
}
` : ''}`
appendFileSync(join(OUT, 'designer.css'), blocks)
console.log(`[copy-styles] 已随 core 发布共享样式源：${files.join(', ')}（并注入令牌块）`)
```

- [ ] **Step 6: 重新派生并跑测试**

Run:

```bash
npm run styles -w @worm-print-platform/canvas
npm run test -w @worm-print-platform/canvas -- src/__tests__/design-tokens.spec.ts
```

Expected: `[gen-styles] 已派生 …`；5 项测试全 PASS。

- [ ] **Step 7: 构建 core 并确认 dist 注入**

Run:

```bash
npm run build -w @worm-print-platform/core
node -e "const s=require('node:fs').readFileSync('packages/core/dist/styles/designer.css','utf8'); if(!s.includes('.designer-container {')||!s.includes('--pd-primitive-blue-600')) throw new Error('dist 未注入令牌块'); console.log('dist 令牌块 OK')"
```

Expected: `dist 令牌块 OK`。

- [ ] **Step 8: 提交**

```bash
git add packages/core/src/styles/designer.css packages/canvas/scripts/gen-styles.mjs packages/core/scripts/copy-styles.mjs packages/canvas/src/styles/designer.css packages/canvas/src/__tests__/design-tokens.spec.ts
git commit -m "feat: 派生链改由 theme.css 统一注入令牌"
```

---

### Task 3: 暗色表生成

**Files:**
- Create: `packages/canvas/scripts/gen-theme-tokens.mjs`
- Create: `packages/canvas/src/dark-theme-tokens.ts`（生成物，提交）
- Modify: `packages/canvas/package.json`
- Modify: `packages/canvas/src/theme-tokens.ts`
- Modify: `packages/canvas/src/print-designer.ts`
- Modify: `packages/canvas/src/__tests__/theme-params.spec.ts`

**Interfaces:**
- Consumes: theme.css 的 `.pd-theme-dark` 块
- Produces: `DARK_THEME_TOKENS`（`Partial<Record<PrintDesignerThemeToken, string>>`，从 `../dark-theme-tokens` 导入）；`theme-tokens.ts` 只保留 `CANVAS_UNCHANGED_TOKENS`

- [ ] **Step 1: 先改测试（失败）**

`theme-params.spec.ts` 顶部导入改为：

```ts
import { CANVAS_UNCHANGED_TOKENS } from '../theme-tokens'
import { DARK_THEME_TOKENS } from '../dark-theme-tokens'
import { PRINT_DESIGNER_TAG, PRINT_DESIGNER_THEME_TOKENS } from '../host-contract'
```

在 `describe` 内追加：

```ts
it('暗色表覆盖 55 项中的 47 项，画布保真令牌不在表内', () => {
  const keys = Object.keys(DARK_THEME_TOKENS)
  expect(keys).toHaveLength(PRINT_DESIGNER_THEME_TOKENS.length - CANVAS_UNCHANGED_TOKENS.length)
  expect(new Set([...keys, ...CANVAS_UNCHANGED_TOKENS])).toEqual(new Set(PRINT_DESIGNER_THEME_TOKENS))
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/theme-params.spec.ts`
Expected: FAIL —— 无法解析 `../dark-theme-tokens`。

- [ ] **Step 3: 编写生成脚本**

创建 `packages/canvas/scripts/gen-theme-tokens.mjs`：

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/**
 * 从 core 的 theme.css 的 .pd-theme-dark 块抽取暗色令牌表。
 * 暗色值由 <print-designer> 的 theme 参数写成容器行内变量，必须是可直接落地的具体值。
 */
const THEME = fileURLToPath(new URL('../../../packages/core/src/styles/theme.css', import.meta.url))
const OUT = fileURLToPath(new URL('../src/dark-theme-tokens.ts', import.meta.url))

const css = readFileSync(THEME, 'utf8')
const block = css.match(/\.pd-theme-dark\s*\{([\s\S]*?)\}/)
if (!block) {
  console.error('[gen-theme-tokens] theme.css 缺少 .pd-theme-dark 块')
  process.exit(1)
}
const entries = [...block[1].matchAll(/(--pd-[a-z0-9-]+)\s*:\s*([^;]+);/g)]
  .map(m => [m[1], m[2].trim()])
if (!entries.length) {
  console.error('[gen-theme-tokens] .pd-theme-dark 块内没有令牌')
  process.exit(1)
}
const body = entries.map(([key, value]) => `  '${key}': '${value.replace(/'/g, "\\'")}',`).join('\n')
writeFileSync(
  OUT,
  `/* 由 scripts/gen-theme-tokens.mjs 从 core/src/styles/theme.css 的 .pd-theme-dark 抽取，请勿手改。 */\n` +
    `import type { PrintDesignerThemeToken } from './host-contract'\n\n` +
    `export const DARK_THEME_TOKENS: Partial<Record<PrintDesignerThemeToken, string>> = {\n${body}\n}\n`,
  'utf8',
)
console.log(`[gen-theme-tokens] 已生成 src/dark-theme-tokens.ts：${entries.length} 项`)
```

- [ ] **Step 4: 接入构建脚本**

`packages/canvas/package.json` 的 `styles` 改为：

```json
"styles": "node scripts/gen-theme-tokens.mjs && node scripts/gen-styles.mjs && node scripts/gen-icons.mjs && node scripts/gen-version.mjs"
```

Run: `npm run styles -w @worm-print-platform/canvas`
Expected: `[gen-theme-tokens] 已生成 src/dark-theme-tokens.ts：47 项`，并生成 `src/dark-theme-tokens.ts`。

- [ ] **Step 5: 收缩 theme-tokens.ts 并改导入**

`packages/canvas/src/theme-tokens.ts` 删除 `DARK_THEME_TOKENS`，只保留头部注释与：

```ts
import type { PrintDesignerThemeToken } from './host-contract'

/** 暗色模式下保持浅色原值的令牌（画布区 / 非颜色项），刻意不写入行内覆盖 */
export const CANVAS_UNCHANGED_TOKENS = [
  '--pd-canvas-bg', '--pd-paper', '--pd-handle', '--pd-ruler',
  '--pd-ruler-bg', '--pd-ruler-cursor', '--pd-shadow-paper', '--pd-radius',
] as const satisfies readonly PrintDesignerThemeToken[]
```

`packages/canvas/src/print-designer.ts` 的暗色表导入改为：

```ts
import { DARK_THEME_TOKENS } from './dark-theme-tokens'
```

- [ ] **Step 6: 跑测试**

Run:

```bash
npm run styles -w @worm-print-platform/canvas
npm run test -w @worm-print-platform/canvas -- src/__tests__/theme-params.spec.ts src/__tests__/design-tokens.spec.ts
```

Expected: 全部 PASS（主题行为与取值未变）。

- [ ] **Step 7: 提交**

```bash
git add packages/canvas/scripts/gen-theme-tokens.mjs packages/canvas/src/dark-theme-tokens.ts packages/canvas/package.json packages/canvas/src/theme-tokens.ts packages/canvas/src/print-designer.ts packages/canvas/src/__tests__/theme-params.spec.ts
git commit -m "feat: 暗色令牌表由 theme.css 生成"
```

---

### Task 4: 裸值守卫与测试接线

**Files:**
- Create: `scripts/check-design-tokens.mjs`
- Create: `scripts/check-design-tokens.test.mjs`
- Create: `scripts/design-tokens.baseline.json`（由脚本生成，提交）
- Modify: `package.json`（根）

**Interfaces:**
- Consumes: 共享样式文件路径清单 `SCAN_FILES`
- Produces: `analyzeCss(source): Map<string, number>`、`diffCounts(actual, baseline)`、CLI `node scripts/check-design-tokens.mjs [--update]`、根脚本 `test:tokens`

- [ ] **Step 1: 先写测试**

创建 `scripts/check-design-tokens.test.mjs`：

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { analyzeCss, diffCounts, SCAN_FILES } from './check-design-tokens.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const baseline = JSON.parse(readFileSync(new URL('./design-tokens.baseline.json', import.meta.url), 'utf8'))

test('新增裸色被识别', () => {
  const counts = analyzeCss('.a{color:#123456}.b{background:rgba(1, 2, 3, .5)}')
  assert.deepEqual([...counts.keys()].sort(), ['color:#123456', 'color:rgba(1,2,3,.5)'])
})

test('令牌、布局尺寸与媒体查询不误报', () => {
  const counts = analyzeCss('@media (max-width: 1200px){.a{color:var(--pd-text);width:244px;gap:var(--pd-space-8)}.b{min-width:225px}}')
  assert.equal(counts.size, 0)
})

test('令牌化属性上的裸尺寸被识别', () => {
  const counts = analyzeCss('.a{gap:6px;font-size:12px;transition:color .14s ease}')
  assert.deepEqual([...counts.keys()].sort(), ['size:font-size:12px', 'size:gap:6px', 'size:transition:color.14sease'])
})

test('仓库基线内无新增违规', () => {
  for (const file of SCAN_FILES) {
    const path = `${ROOT}${file}`
    assert.ok(existsSync(path), `缺少 ${file}`)
    const violations = diffCounts(analyzeCss(readFileSync(path, 'utf8')), baseline[file] ?? {})
    assert.deepEqual(violations, [], `${file} 出现新增裸值`)
  }
})
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test scripts/check-design-tokens.test.mjs`
Expected: FAIL —— 找不到 `./check-design-tokens.mjs`。

- [ ] **Step 3: 实现守卫脚本**

创建 `scripts/check-design-tokens.mjs`：

```js
#!/usr/bin/env node
/**
 * 设计令牌守卫：共享样式里新增裸色、或令牌化属性上新增裸尺寸即失败。
 * 存量由 scripts/design-tokens.baseline.json 计数白名单冻结，只允许在迁移批次用 --update 收紧。
 * 用法：node scripts/check-design-tokens.mjs [--update]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const SCAN_FILES = ['packages/core/src/styles/designer.css']
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BASELINE = fileURLToPath(new URL('./design-tokens.baseline.json', import.meta.url))

const TOKENIZED_PROPS = new Set([
  'gap', 'row-gap', 'column-gap',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-radius', 'font-size', 'line-height', 'letter-spacing',
  'box-shadow', 'transition', 'transition-duration', 'transition-delay',
])

const norm = (value) => value.replace(/\s+/g, '').toLowerCase()

export function analyzeCss(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const counts = new Map()
  const add = (key) => counts.set(key, (counts.get(key) ?? 0) + 1)
  for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g)) {
    add(`color:${norm(m[0])}`)
  }
  for (const m of css.matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    if (!TOKENIZED_PROPS.has(m[1])) continue
    if (!/\d+(?:\.\d+)?(?:px|ms|s)\b/.test(m[2])) continue
    add(`size:${m[1]}:${norm(m[2])}`)
  }
  return counts
}

export function diffCounts(actual, baseline) {
  const violations = []
  for (const [key, count] of actual) {
    const allowed = baseline[key] ?? 0
    if (count > allowed) violations.push({ key, count, allowed })
  }
  return violations.sort((a, b) => a.key.localeCompare(b.key))
}

function main() {
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {}
  const update = process.argv.includes('--update')
  const next = {}
  let total = 0
  for (const file of SCAN_FILES) {
    const counts = analyzeCss(readFileSync(`${ROOT}${file}`, 'utf8'))
    if (!update) {
      const violations = diffCounts(counts, baseline[file] ?? {})
      total += violations.length
      if (violations.length) {
        console.error(`[design-tokens] ${file} 新增 ${violations.length} 处裸值：`)
        for (const v of violations.slice(0, 20)) console.error(`  ${v.key}（基线 ${v.allowed}，当前 ${v.count}）`)
        if (violations.length > 20) console.error(`  …其余 ${violations.length - 20} 处省略`)
      }
    }
    next[file] = Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)))
  }
  if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    console.log(`[design-tokens] 基线已更新：${SCAN_FILES.join(', ')}`)
    return
  }
  if (total) {
    console.error('[design-tokens] 失败：新样式请使用 theme.css 中的令牌；确属例外请评审后更新基线。')
    process.exit(1)
  }
  console.log('[design-tokens] 通过：无新增裸色/裸尺寸')
}

if (process.argv[1]?.endsWith('check-design-tokens.mjs')) main()
```

- [ ] **Step 4: 生成基线并验证**

Run:

```bash
node scripts/check-design-tokens.mjs --update
node scripts/check-design-tokens.mjs
node --test scripts/check-design-tokens.test.mjs
```

Expected: 基线更新成功；第二次检查输出「通过」；4 项测试 PASS。

- [ ] **Step 5: 接入根测试链**

Run:

```bash
node - <<'EOF'
const fs = require('node:fs')
const path = 'package.json'
const json = JSON.parse(fs.readFileSync(path, 'utf8'))
json.scripts['test:tokens'] = 'node --test scripts/check-design-tokens.test.mjs'
if (!json.scripts.test.includes('test:tokens')) json.scripts.test += ' && npm run test:tokens'
fs.writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`)
EOF
npm run test:tokens
```

Expected: 4 项 PASS。

- [ ] **Step 6: 提交**

```bash
git add scripts/check-design-tokens.mjs scripts/check-design-tokens.test.mjs scripts/design-tokens.baseline.json package.json
git commit -m "test: 新增设计令牌裸值守卫"
```

### Task 5: 令牌参考文档

**Files:**
- Create: `docs/guide/11-design-tokens.md`
- Modify: `docs/guide/README.md`
- Modify: `packages/canvas/README.md`

**Interfaces:**
- Consumes: Task 1–4 的令牌与命令
- Produces: 面向宿主与贡献者的说明性参考

- [ ] **Step 1: 新建文档**

创建 `docs/guide/11-design-tokens.md`：

```md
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
| 圆角 | `--pd-radius-sm/md/lg/pill` | 4 / 6 / 8 / 999 px |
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
- 样式改动必须在真实浏览器验证（悬停、暗色切换、浮层），单测与布局数据不能替代。

## 7. 迁移状态

本阶段只立体系：存量 576 处裸色与 995 处裸 px 按「颜色 → 间距/字号 → 圆角/阴影/动效/层级」分批迁移，每批做视觉回归并收紧基线。
```

- [ ] **Step 2: 更新章节导航**

`docs/guide/README.md` 中标题 `## 2. 线性阅读目录（01 → 10）` 改为 `（01 → 11）`，表格追加：

```md
| 11 | [设计令牌](./11-design-tokens.md) | 55 项宿主令牌、换肤、内部刻度、派生链与守卫 | 01 |
```

- [ ] **Step 3: 更新 canvas README**

在 `packages/canvas/README.md` 的「自定义外观」段落后追加一行：

```md
令牌分层、换肤与派生链说明见 [设计令牌](../../docs/guide/11-design-tokens.md)。
```

- [ ] **Step 4: 校验**

Run:

```bash
node -e "const fs=require('node:fs');const d=fs.readFileSync('docs/guide/11-design-tokens.md','utf8');const t=fs.readFileSync('docs/guide/README.md','utf8');if(!d.includes('--pd-primitive-')||!t.includes('11-design-tokens.md'))process.exit(1);console.log('docs OK')"
```

Expected: `docs OK`。

- [ ] **Step 5: 提交**

```bash
git add docs/guide/11-design-tokens.md docs/guide/README.md packages/canvas/README.md
git commit -m "docs: 新增设计令牌参考"
```

---

### Task 6: 新技能与 WC 规则迁移

**Files:**
- Create: `.agents/skills/worm-print-ui-design-standards/SKILL.md`
- Modify: `.agents/skills/worm-print-web-component-standards/SKILL.md`
- Modify: `AGENTS.md`
- Modify: `.orca/members/designer-ui-expert/member.json`

**Interfaces:**
- Consumes: Task 1–5 的令牌名称、命令与文档路径
- Produces: `worm-print-ui-design-standards` 技能；WC 技能编号回退到 WC-35

- [ ] **Step 1: 新建技能**

创建 `.agents/skills/worm-print-ui-design-standards/SKILL.md`：

```md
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
```

- [ ] **Step 2: 迁出 WC-26 并回退编号**

Run:

```bash
node - <<'EOF'
const fs = require('node:fs')
const file = '.agents/skills/worm-print-web-component-standards/SKILL.md'
let s = fs.readFileSync(file, 'utf8')

s = s.replace(/### WC-26 MUST 绝对定位浮层不被祖先容器裁剪[\s\S]*?(?=## 5\. 事件与宿主契约)/, '')
s = s.replace(/\bWC-(2[7-9]|3[0-6])\b/g, (_, n) => `WC-${Number(n) - 1}`)
s = s.replace(
  '- 新增 token 同步 `host-contract.ts` 的 `PRINT_DESIGNER_THEME_TOKENS`。',
  '- 新增宿主可见主题令牌需同步 `host-contract.ts` 的 `PRINT_DESIGNER_THEME_TOKENS` 与 `core/styles/theme.css`；内部刻度令牌（间距/字号/圆角/动效/层级）只写 theme.css，不进宿主契约。',
)
s = s.replace(
  '## 4. Shadow DOM 与样式\n',
  '## 4. Shadow DOM 与样式\n\n> 属性台/面板的通行样式规则（令牌消费、浮层裁剪、真实浏览器验收）见 `worm-print-ui-design-standards`。\n',
)
s = s.replace(/- \[ \] 帮助气泡、下拉等绝对定位浮层不被祖先 `overflow` 裁剪，裁切圆角已下放到子部件\n/, '')
s = s.replace('version: "0.1.1"', 'version: "0.1.2"')

fs.writeFileSync(file, s, 'utf8')
EOF
```

校验：

```bash
rg -o --no-filename -- "WC-[0-9]+" .agents/skills/worm-print-web-component-standards/SKILL.md | sort -u | tail -12
rg -c "绝对定位浮层" .agents/skills/worm-print-web-component-standards/SKILL.md
```

Expected: 编号连续到 `WC-35`，`绝对定位浮层` 出现 0 次。

- [ ] **Step 3: 登记 AGENTS 索引与 member**

在 `AGENTS.md` 的「编码与架构」表中，`worm-print-vue3-standards` 行后追加：

```md
| `worm-print-ui-design-standards` | 改设计器外壳样式/设计令牌：`core/src/styles`、面板浮层、圆角层级、主题换肤与真实浏览器验收 |
```

`.orca/members/designer-ui-expert/member.json` 的 `skills` 改为：

```json
"skills": ["frontend-design", "worm-print-web-component-standards", "worm-print-ui-design-standards"],
```

- [ ] **Step 4: 校验**

Run:

```bash
node -e "const fs=require('node:fs');const s=fs.readFileSync('.agents/skills/worm-print-ui-design-standards/SKILL.md','utf8');const a=fs.readFileSync('AGENTS.md','utf8');const m=JSON.parse(fs.readFileSync('.orca/members/designer-ui-expert/member.json','utf8'));if(!s.startsWith('---\nname: worm-print-ui-design-standards'))process.exit(1);if(!a.includes('worm-print-ui-design-standards'))process.exit(1);if(!m.skills.includes('worm-print-ui-design-standards'))process.exit(1);if(s.includes('TODO'))process.exit(1);console.log('skill OK')"
wc -l .agents/skills/worm-print-ui-design-standards/SKILL.md
npm run skills:sync:check
```

Expected: `skill OK`；行数 < 500；`skills:sync:check` 通过（新技能不在对外同步白名单）。

- [ ] **Step 5: 提交**

```bash
git add .agents/skills/worm-print-ui-design-standards/SKILL.md .agents/skills/worm-print-web-component-standards/SKILL.md AGENTS.md .orca/members/designer-ui-expert/member.json
git commit -m "docs: 新增前端 UI 设计规范技能并迁出浮层规则"
```

---

### Task 7: 端到端验收

**Files:**
- 无代码改动（仅验证与必要修复）

- [ ] **Step 1: 构建与测试**

Run:

```bash
npm run build -w @worm-print-platform/core
npm run build -w @worm-print-platform/canvas
npm test -w @worm-print-platform/core
npm test -w @worm-print-platform/canvas
npm run test:tokens
npm run test:skills-sync
```

Expected: 全部 PASS；canvas 构建包含 `vite build`、UMD 与 vue3 门面三份产物。

- [ ] **Step 2: 宿主集成验收**

Run（Vue3 demo 已在 :9331 运行时可直接执行；未启动则先 `npm run dev:demos:vue3`）：

```bash
node demos/scripts/verify-demo.mjs http://localhost:9331
```

Expected: 36 项宿主断言全 PASS（布局未塌陷、顶栏/预览/导出链路未回归）。

- [ ] **Step 3: 真实浏览器视觉验证**

在浏览器打开 `http://localhost:9331`：

1. 悬停属性台最后一个分组（「旋转」）的帮助图标，确认气泡完整显示、未被分组底边裁切。
2. 控制台执行 `document.querySelector('print-designer').theme = 'dark'`，确认外壳换色、纸张与画布背景保持浅色；再切回 `'light'`。
3. 检查 `.designer-container` 计算样式：`getComputedStyle(document.querySelector('print-designer').shadowRoot.querySelector('.designer-container')).getPropertyValue('--pd-accent')` 应为 `#165DFF`（浅色）。
4. 截图保存到 `/tmp/design-tokens-acceptance/`（浅色属性台、暗色外壳、悬停气泡各一张）。

- [ ] **Step 4: 工作区检查**

Run: `git status --short`
Expected: 仅计划内的已提交文件；`dist/`、`public/vendor` 等派生产物不进入暂存区。

---

## 自查

**范围覆盖：**
- 范围与契约冻结 → 共识、Task 1 快照、Task 6 UI-03。
- 两层与七类刻度 → Task 1。
- 单真源与派生 → Task 1–3。
- 迁移边界 → 文档第 7 节、守卫基线。
- 守卫与验收 → Task 4、Task 7。
- 文档与技能归口 → Task 5、Task 6。
- 浮层规则归并 → Task 6 Step 1/2。

**已知风险：**
1. `--pd-space-2` 语义变更（8px → 2px）：全仓已无旧引用，theme.css 与文档均写明；外部若曾使用需改到 `--pd-space-8`。
2. theme.css 公开面新增 primitive 与内部刻度变量：不在 55 项契约内，宿主覆盖不承诺兼容。
3. core dist 的 designer.css 新增 `.pd-theme-dark` 块：属于可选启用类，不影响默认浅色。
4. canvas 产物字节变化会导致 demo 需要重建：Task 7 已包含 core/canvas 构建与宿主验收。
5. 守卫基线是计数快照：迁移批次收紧后需重新生成；重构 CSS 格式不会改变计数。
