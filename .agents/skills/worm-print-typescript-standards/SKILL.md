---
name: worm-print-typescript-standards
description: Use when 在 worm-print-platform 编写、修改或评审 TypeScript 代码（packages/core、canvas、plugin-kit、echarts、render、client、marketplace 插件）。覆盖 strict 基线、类型建模、any/unknown、命名、导入导出、错误处理、测试与验证；当任务涉及新增 .ts 文件、重构类型、处理类型检查失败或跨包导出时使用。
metadata:
  version: "0.1.0"
  updated: "2026-12-08"
  status: draft-for-review
---

# worm-print-platform TypeScript 代码规范

> **状态**：草案，等待人工评审。评审通过前不落地 ESLint/Prettier，也不改动存量代码。
> **适用范围**：`packages/**/*.ts`、`services/**/*.ts`、`clients/**/*.ts`、`marketplace/plugins/**/*.ts`、`demos/**/*.ts`。
> **不适用**：`dist/`、生成文件（`packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts`）、第三方类型声明。
> **先读**：[AGENTS.md](../../../AGENTS.md)、[CONTRIBUTING.md](../../../CONTRIBUTING.md)、目标包的 `tsconfig.json` 与 `package.json` 的 `exports`。

## 0. 规则级别与存量口径

- **MUST**：必须遵守，违反即评审不通过。
- **SHOULD**：默认遵守；偏离必须在提交说明或 PR 中写清理由。
- **MAY**：可选，按场景判断。
- **存量口径**：只对新增文件和本次触碰的代码执行；不为了“规范”做全仓重构。碰到本次改动直接相关的无用 import、无用变量、过期命名，顺手清理；无关存量问题先提示风险，单独处理。

## 1. 编译与模块基线

### TS-01 MUST 保持 strict

所有包保持 `"strict": true`，不得为了通过编译而关闭 `strict`、`noUnusedLocals`、`noUnusedParameters` 等已有检查。

### TS-02 MUST 不新增 `@ts-ignore`

- 外部类型缺陷无法绕开时，用 `@ts-expect-error`，并在同一行或上一行写清原因与移除条件。
- 不得用 `any`、双重断言或关闭 `skipLibCheck` 来掩盖本仓代码的类型问题。
- 生成代码与第三方声明中的既有 `@ts-ignore` 不算本规范范围。

### TS-03 MUST 跟随所在包的相对导入后缀

本仓两种模块解析风格并存，不要在一个文件里混用：

| 范围 | 相对导入写法 | 例子 |
| --- | --- | --- |
| `packages/core` | 带 `.js` 后缀 | `import { tokenize } from '../lexer.js'` |
| `packages/canvas`、`packages/plugin-kit` | 以无后缀为主 | `import { h } from '../core/h'` |
| `packages/echarts` 及市场插件 | 跟随该包现有写法 | 以 `tsup`/`vite` 配置为准 |

新增文件先看同目录最近的文件怎么写；不要借改动之机把整目录的后缀风格换掉。

### TS-04 MUST 只用 ESM 模块语法

- 禁止 `require()`、`import x = require()`、`namespace`、`/// <reference>`。
- 需要副作用注册时用 `import './register.js'`，并在注释里说明注册了什么。

### TS-05 MUST 不擅自降低 target/lib

目标是 ES2020/ES2022，新增语法先确认目标浏览器与 Node 版本；不要为了写法方便引入新的运行时 polyfill 或依赖。

## 2. 类型建模

### TS-10 MUST 新代码不引入 `any`

边界输入先用 `unknown`，再用类型守卫收窄：

```ts
// ✅ 边界收窄
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeOptions(input: unknown): ElementOptions {
  if (!isRecord(input)) return {}
  return input as ElementOptions // 仅在字段已逐项校验后断言
}
```

```ts
// ❌ 新代码禁止
function normalizeOptions(input: any): any {
  return input
}
```

存量 `any` 不主动扩大；本次触碰的函数如果正好在改签名，优先改成 `unknown` 或具体类型。

### TS-11 MUST 类型断言只出现在边界

- `as` 只用于：外部 JSON/API/DOM 边界、已通过运行时校验的值、测试夹具。
- 禁止 `as any`；禁止 `as unknown as T` 绕过类型检查。
- 无法避免时，断言范围要尽可能小，并写注释说明“为什么这里安全”。

### TS-12 SHOULD 对象契约用 `interface`，联合/映射用 `type`

```ts
// ✅ 可扩展的对象契约
export interface PrintBusinessField {
  key: string
  label: string
}

// ✅ 联合、映射、工具类型
export type PaperSize = 'A4' | 'A3' | 'CUSTOM'
export type ElementOptions = Record<string, unknown>
```

不要给接口加 `I` 前缀；本仓现有类型均无此前缀。

### TS-13 MUST 多形态数据用判别联合

```ts
export type RenderResult =
  | { ok: true; html: string }
  | { ok: false; message: string }
```

消费方用 `switch` 或 `if` 收窄；`switch` 的 `default` 用 `never` 做穷尽检查：

```ts
default: {
  const exhaustive: never = result
  return exhaustive
}
```

### TS-14 MUST 缺失值统一用 `undefined`

- 可选字段用 `?` 或 `T | undefined`。
- `null` 只用于外部协议、DOM API 或已序列化数据；进入本仓模型时在边界归一成 `undefined`。
- 不要把 `null` 和 `undefined` 混用作两种不同业务语义。

### TS-15 SHOULD 对不会变化的数据加 `readonly`

```ts
export interface PrintDesignerOptions {
  readonly fields?: readonly PrintBusinessField[]
}
```

不要给需要原地更新的状态加 `readonly`；只读是契约，不是装饰。

### TS-16 SHOULD 字面量配置用 `satisfies`

```ts
const DEFAULTS = {
  paperSize: 'A4',
  orientation: 'portrait',
} satisfies Partial<TemplateData>
```

既保留字面量推断，又校验形状；不要用 `as const as TemplateData` 这类双重断言。

### TS-17 MUST 不用 `enum` 和 `namespace`

用 `as const` 对象 + 联合类型：

```ts
export const ELEMENT_KIND = {
  text: 'text',
  table: 'table',
} as const

export type ElementKind = typeof ELEMENT_KIND[keyof typeof ELEMENT_KIND]
```

### TS-18 MUST 非空断言 `!` 只在已证明的不变量上使用

优先写守卫或提前返回：

```ts
const el = root.querySelector<HTMLElement>('.canvas')
if (!el) throw new Error('画布容器缺失')
el.focus()
```

### TS-19 SHOULD 公共导出显式标注返回类型

包入口、跨包子路径、插件契约、宿主契约的函数与方法应写返回类型；内部短函数可依赖推断。

### TS-20 MUST 不用 `Function`、`Object`、`{}` 当类型

- 函数类型写完整签名：`(file: File) => Promise<string>`。
- 对象类型写 `Record<string, unknown>` 或具体接口。
- 不要用 `object` 表示“任意对象”；它不能索引。

### TS-21 SHOULD 泛型只用在真正需要保持关系的地方

不要为了“看起来通用”给单次使用的函数加泛型；能用联合类型表达就不要引入类型参数。

### TS-22 SHOULD 数值带单位与精度意识

打印域大量使用 mm、px、pt。跨单位计算必须走已有换算函数（`mmToPx`、`pxToMm`、`PX_PER_MM` 等），不要在业务代码里散落魔法数；比较浮点结果用容差，不要直接 `===`。

## 3. 命名与文件

### TS-23 命名表

| 对象 | 规则 | 例子 |
| --- | --- | --- |
| 文件 | kebab-case | `pagination-engine.ts`、`host-contract.ts` |
| 类型/接口/类 | PascalCase | `DesignerStore`、`PrintBusinessField` |
| 函数/变量 | camelCase | `renderPropertyPanel`、`tableData` |
| 常量 | UPPER_SNAKE_CASE | `PRINT_DESIGNER_TAG`、`MAX_PAGE_SIZE` |
| 布尔 | `is`/`has`/`should`/`can` 前缀 | `isEdit`、`hasPermission` |
| 事件处理 | `handle` + 动作 | `handleSave`、`handleDelete` |
| 私有成员 | `private` 修饰符 | `private readonly store` |

- 不用 `#private` 字段；本仓现有类统一用 TypeScript `private`。
- 缩写只保留领域内约定：`mm`、`px`、`pt`、`pdf`、`mcp`、`i18n`、`html`、`svg`。
- 测试文件：`core` 以 `*.test.ts` 为主，`canvas` 以 `*.spec.ts` 为主；新测试跟随所在目录，不改名存量。

### TS-24 MUST 导出用命名导出

- 库代码不用 `export default`；配置文件（`vite.config.ts`、`tsup.config.ts`、`vitest.config.ts`）例外。
- 公共入口只导出外部真正需要的符号；内部工具不要顺手导出。
- 类型重导出用 `export type`。

### TS-25 MUST 导入分组与类型导入

推荐顺序，组间空一行：

1. 运行时外部依赖（`node:*`、`vue`、`echarts` 等）
2. `@worm-print-platform/*` 工作区包
3. 本包相对路径
4. `import type`（也可紧跟对应值导入之后）

只作类型使用的符号必须用 `import type`，避免运行时残留。

### TS-26 MUST 跨包只走 `exports` 子路径

```ts
// ✅
import type { TemplateData } from '@worm-print-platform/core/designer'

// ❌ 相对路径穿透到源码或 dist
import type { TemplateData } from '../../../packages/core/src/designer/types'
import type { TemplateData } from '@worm-print-platform/core/dist/designer'
```

新增子路径时同步 `package.json` 的 `exports`、构建配置与 README/AGENTS。

### TS-27 MUST 避免循环依赖

- 类型循环用 `import type` 切断运行时环。
- 运行时代码出现环时，先找共同下层模块，不要用动态 `import()` 掩盖设计问题。
- `core` 不得反向依赖 `plugin-kit`、`canvas`、`echarts`。

## 4. 函数、类与错误

### TS-28 SHOULD 顶层具名函数用函数声明，回调用箭头函数

```ts
export function renderDesigner(root: HTMLElement): void { /* ... */ }

items.map(item => item.id)
```

不用函数表达式 `function () {}`；需要 `this` 的地方优先改成显式参数。

### TS-29 SHOULD 类保持小状态面

- 不会在构造后重新赋值的字段标 `readonly`。
- 构造函数只做初始化；DOM 查询、事件绑定放到 `connectedCallback` 或显式 `init()`。
- 只在构造函数里用到的值，不要提升成字段。

### TS-30 MUST 领域错误继承 `Error`

```ts
export class TilingError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'TilingError'
  }
}
```

- 消息写中文、可执行：说明“什么不合法 + 期望什么”。
- 需要保留底层错误时传 `{ cause }`，不要只拼字符串。
- 不要 `throw '字符串'` 或 `throw { code }`。

### TS-31 MUST 只在边界捕获

- 解析、网络、DOM 测量、第三方调用等边界可以 `catch`。
- 捕获后要么恢复/回落，要么转成领域错误继续抛；不要静默吞掉。
- 允许的“尽力而为”空捕获必须写注释说明为什么可以忽略：

```ts
try {
  localStorage.setItem(key, value)
} catch {
  // 隐私模式/跨域 iframe 下写入会抛；失败不影响本次渲染
}
```

### TS-32 MUST 不产生未处理的 Promise

- `async` 函数返回的 Promise 必须被 `await`、`return`、`void` 或 `.catch()` 处理。
- 并行独立任务用 `Promise.all` / `Promise.allSettled`；不要串行 `await` 可并行的请求。
- 事件回调里的异步函数显式 `void handler()` 或内部 `catch`。

### TS-33 SHOULD 库代码不写 `console.log`

- 库代码通过返回值、诊断数组或回调报告问题。
- 构建脚本、CLI 可以用 `console.log`/`console.warn`。
- 临时调试日志在提交前删除。

## 5. 测试

### TS-34 MUST 新行为有测试

- 纯逻辑放同目录 `*.test.ts` / `*.spec.ts`。
- 测试名用中文描述行为，不用 “test1”。
- 每个 `it` 只断言一个行为；共享夹具用工厂函数。
- 修改全局状态（locale、`customElements`、`document.body`）必须在 `afterEach`/`afterAll` 还原。

### TS-35 SHOULD 新测试不用 `any` 造夹具

优先写最小类型化工厂：

```ts
function makeElement(partial: Partial<RuntimeElement> = {}): RuntimeElement {
  return { id: 'el-1', type: 'text', options: {}, ...partial } as RuntimeElement
}
```

存量测试里的 `any` 不主动扩大；改到相关用例时再收窄。

### TS-36 验证命令

```bash
npm run build
npm test
npm run test -w @worm-print-platform/core
npm run test -w @worm-print-platform/canvas
npm run typecheck -w @worm-print-platform/canvas
```

涉及分页引擎时追加 `npm run test:pagination`。

## 6. 注释与文档

### TS-37 SHOULD 注释解释“为什么”

- 文件头说明模块职责、边界、非显而易见的约束。
- 导出的公共 API 用 JSDoc 写用途、参数、返回值、失败条件。
- 不写“把 a 赋给 b”这类复述代码的注释。
- 不留注释掉的代码；需要保留历史就交给 git。
- TODO 写成 `// TODO(负责人): 条件与移除方式`。

## 7. 工具映射（评审通过后落地）

| 规则 | ESLint / Prettier |
| --- | --- |
| TS-01/02 | `typescript-eslint` recommended-type-checked；`@typescript-eslint/ban-ts-comment` |
| TS-10/11 | `@typescript-eslint/no-explicit-any`、`no-unnecessary-type-assertion`；新代码 error，存量 warn |
| TS-13 | `@typescript-eslint/switch-exhaustiveness-check` |
| TS-24/25 | `@typescript-eslint/consistent-type-imports`、`no-restricted-imports` |
| TS-26 | `no-restricted-imports` 按包配置，禁止 `../../packages/*/src` 与 `/dist` 穿透 |
| TS-32 | `@typescript-eslint/no-floating-promises` |
| 格式 | Prettier：`semi: false`、`singleQuote: true`、`printWidth: 100`、`trailingComma: "all"`、`tabWidth: 2` |

**存量体检结论**：体检范围为 `packages`、`services`、`clients`、`marketplace/plugins`、`demos/apps`（排除 `node_modules`/`dist`），共 673 个 TS/Vue 文件；用上述 Prettier 配置试跑会触及约 520 个文件、约 5.7 万行。评审通过后先只对新增/修改文件执行格式检查，全仓格式化作为独立任务另行评估，不混进功能提交。

## 8. 评审清单

- [ ] 没有新增 `any`、`as any`、`@ts-ignore`
- [ ] 边界输入用 `unknown` 并收窄
- [ ] 对象契约用 `interface`，联合用 `type`，多形态用判别联合
- [ ] 可选值统一 `undefined`，`null` 只在边界
- [ ] 导出命名导出，类型用 `import type`/`export type`
- [ ] 跨包只走 `exports` 子路径，无循环依赖
- [ ] 领域错误继承 `Error`，没有静默吞错
- [ ] 异步 Promise 全部被处理
- [ ] 新增行为有中文测试名与回归用例
- [ ] 相关包 `build`/`test`/`typecheck` 通过
