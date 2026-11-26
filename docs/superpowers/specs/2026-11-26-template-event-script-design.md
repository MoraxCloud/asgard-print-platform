# 模板事件脚本设计（2026-11-26）

## 意图与原因

使用者希望本项目具备类似锐浪/FastReport 的**事件式控制打印**能力：

- 数据级：`OnStart` 改写数据、按条件增删明细行、改写字段值；
- 显示级：`BeforePrint` / `AfterPrint` 按行/按元素隐藏、改样式、改文案，`OnFinish` 在出图前做收尾。

现有 `core` 只有纯表达式求值（自写 lexer/parser/evaluator，白名单 + 危险属性拦截），无法表达语句、状态与生命周期。本设计在**不引入运行时依赖、不破坏三端同构与两趟渲染一致性**的前提下，加入由宿主显式放行的模板脚本。

## 目标 / 非目标 / 反目标

**目标**

1. 模板 JSON 可携带脚本源码，设计器可编辑、可预览。
2. 脚本能改数据（增删行、改字段）并驱动显示/样式/文案。
3. 提供 `onStart` / `beforeData` / `afterData` / `beforePrint` / `afterPrint` / `onFinish` 事件。
4. 三端（浏览器预览、Node 渲染服务、Electron 客户端）行为一致。
5. 默认关闭，宿主显式开启；失败时降级渲染，不拖垮任务。

**非目标**

- 不做完整 JS 语言运行时/IDE（不引入 Monaco、CodeMirror、`isolated-vm` 等依赖）。
- 不做模板自动加载脚本模块（保持「服务端禁止按模板动态 import」红线）。
- 不做跨模板共享的全局脚本仓库。

**反目标（出现即视为失败）**

- 测量趟与出图趟因脚本产生不同尺寸，导致分页错位。
- 模板脚本未经放行即可执行，或获得 Node API / 任意网络访问能力。
- 脚本执行超时或抛错导致整个打印任务失败且无降级。

## 约束

- `core` 纯 TS、零新增运行时依赖；`plugin-kit` 不依赖框架。
- 样式单一真源在 `core/src/styles`，canvas 侧由 `npm run styles` 派生。
- 管线是两趟渲染：`bindData → 测量趟 → 分页 → 最终趟 → PDF`；脚本结果必须在两趟间确定。
- 三端沙箱模型不同：服务端容器 `--no-sandbox`、客户端 `sandbox:true + nodeIntegration:false + contextIsolation:true`、浏览器 iframe。
- 服务端已有 `x-render-key` 鉴权、批量上限校验、30s 预算；客户端已有配对 token + Origin 白名单与 20s 预算。
- 契约 `strict` 模式按注册态强校验；模板 `plugins` 声明只做声明、不触发加载。
- 模板顶层与各元素 `options` 均为 `.catchall(z.unknown())`，新增字段不破坏存量模板，但仍需显式 schema 化。

## 方案取舍

| 方案 | 做法 | 优点 | 代价 |
|---|---|---|---|
| A 纯 TS 事件 DSL | 扩展 lexer/parser 加语句节点，在 `bindData` 前执行 | 零依赖、安全边界自持 | 要自写解释器，JS 表达力受限 |
| **B 页面内原生 JS（选中）** | 脚本注入页面执行器，靠 driver 沙箱隔离 | JS 表达力最强、复用现有执行器通道 | 核心在页面，数据级需 preflight 回传；需显式放行 |
| C 声明式条件字段 | 仅加 `visible` / `value` 表达式 | 改动最小、零沙箱风险 | 拿不到生命周期语义，跨行状态无法表达 |

最终选择 **B 为主、A 的「绑定前钩子」为补充**：数据级脚本通过页面 preflight 回传结果后固化进绑定模板；显示级脚本通过两趟都注入的页面 controller 执行。这既保住原生 JS 能力，也保住两趟一致性。

## 架构

### 模板字段

模板顶层新增可选字段（与 `plugins` 平级）：

```ts
script?: {
  source: string        // JS 源码，定义 window.WormPrintScript = { onStart, transformRows, beforePrint, afterPrint, onFinish }
}
```

controller 的幂等注入键由 `source` 内容哈希生成，不另设 `version` 字段。

需同步：`designer/types.ts` 的 `TemplateData`、`render/types.ts` 的 `TemplateData`、`contract/schema/template.ts` 的 zod schema。

### 通道 1：数据级 preflight（对应 A 钩子）

1. `PrintJob` / `RenderRequest` 新增 `allowTemplateScript?: boolean`，默认 `false`；**服务端忽略请求体里的该字段**，仅由服务端配置 `WORM_ALLOW_TEMPLATE_SCRIPT` 放行；客户端与浏览器预览由宿主配置放行。
2. `prepareWithSession` 在取得 `session` 后、任何 `bindData` **之前**执行一次 preflight：
   - single / batch / tiling：对整份 `printData`（对象或数组）跑一次；
   - multi-page wrapper：对 wrapper 级数据跑一次，拆分到各页之前；
   - `vars` 作用域为本次任务，跨份不共享，避免状态污染。
3. `runScript` 在页面内注入 controller（与 executor bundle 同一注入时序，受同一 `withTimeout` 预算约束），调用 `onStart(data, ctx)` 与 `transformRows(rows, ctx)`，返回 `{ data, vars }`。
4. core 校验返回结构（纯 JSON、无函数、体积上限）后用返回的 `data` 替换本次任务的 `printData`，再走 `bindData`。
5. 修改后的数据固化进绑定结果，测量趟与最终趟共享同一份，**保证一致性**。

> 关键：脚本绝不进入 core 进程执行；core 只接收经过 schema 校验的纯数据返回值。增删明细行由脚本在 `transformRows` 里原地改 `data` 完成，不另设 `rows` 回写通道。

### 通道 2：显示级 in-page controller

1. `html-generator` 生成测量趟与最终趟 HTML 时，若模板带 `script` 且放行，插入 controller 引导脚本与事件调用点。
2. controller 在 `DOMContentLoaded` 后遍历 `[data-element-id]` / `[data-row-index]` / `.print-page`，依次调用 `beforePrint(ctx)` / `afterPrint(ctx)`。
3. `ctx` 对外契约：`{ element: HTMLElement, meta: { elementId, rowIndex, pageIndex, totalPages }, vars, data }`。`element` 是真实 DOM 节点；`meta` 锚定现有 `data-element-id` / `data-row-index` / `data-page` 属性，脚本据此识别具体元素与行。
4. 脚本可改 `style.display`、`textContent`、`classList` 等 DOM 状态。
5. **测量趟与最终趟都注入并执行 `beforePrint` / `afterPrint`**，脚本改动因此进入 `session.measure()` 的测量结果。

**事件执行趟次表**

| 事件 | 执行阶段 | 趟次 |
|---|---|---|
| `onStart` / `transformRows` | preflight（页面） | 绑定前一次 |
| `beforePrint` / `afterPrint` | 页面 controller | 测量趟 + 最终趟 |
| `onFinish` | 页面 controller | 仅最终趟 |

**一致性规则（必须写进文档与编辑器提示）**：

- 元素级/行级事件在两趟都跑，必须**与页码无关**；
- 依赖 `pageIndex` / `totalPages` 的逻辑只能放在 `onFinish`；
- 测量趟中页码变量是占位值 `0`，脚本不得据此改变几何尺寸。

### 安全

- `allowTemplateScript` 默认关闭；渲染期在 `pipeline.ts` 做独立检查，未放行时产出诊断 `SCRIPT_NOT_ALLOWED` 并跳过脚本。契约 `validateTemplateJson` 签名不变；设计器把它显示为非阻断提示，避免作者一写脚本就被判错。
- 服务端：保留 `x-render-key`、批量上限、30s 预算；脚本超时/抛错 → 记录并跳过脚本，用原始数据渲染。
- 客户端：保留 `sandbox:true + nodeIntegration:false + contextIsolation:true`；无 Node API；脚本返回值做 JSON 结构校验与大小上限。
- 浏览器预览：iframe 沙箱 + 同一 controller；不开放网络能力由宿主决定（后续可加 CSP `connect-src 'none'`）。
- 脚本**不得**触发模块加载/动态 import（红线不变）。

## 设计器

- 复用 plugin-kit 表达式弹窗范式：新增 `ScriptEditorTarget` 与 `script-editor.ts`，弹窗挂在 shadow root 的 `.designer-container` 兄弟节点，避免 repaint 抹掉输入态。
- 编辑器用 `<textarea>` + 事件/字段/变量提示列表；不引入 Monaco/CodeMirror。
- 样式令牌新增到 `core/src/styles/{theme.css,designer.css}`，再跑 `npm run styles` 派生到 canvas。
- 预览：脚本预览走浏览器 runtime 的 script preflight（复用通道 1），不复用 `evaluateTemplate`。

## 改动清单（builder 可据此拆任务）

**core**

- `packages/core/src/designer/types.ts`：`TemplateData.script`
- `packages/core/src/render/types.ts`：渲染侧 `TemplateData.script`
- `packages/core/src/print/types.ts`、`ports.ts`：`allowTemplateScript`、`PrintSession.runScript`
- `packages/core/src/print/pipeline.ts`：preflight 调用点
- `packages/core/src/print/dom-host-runtime.ts`：`runScript` 实现与 controller 注入
- `packages/core/src/render/html-generator.ts`：两趟注入 controller 与事件调用点
- `packages/core/src/styles/{theme.css,designer.css}`：编辑器令牌（单一真源）
- `packages/core/src/index.ts` / `browser/index.ts` / `node/index.ts`：导出

**contract**

- `packages/contract/src/schema/template.ts`：`script` schema
- `packages/contract/src/expression.ts`：脚本语法预检（只编译不执行）
- `packages/contract/src/validate.ts`：脚本字段 schema 化（不在此处产出 `SCRIPT_NOT_ALLOWED`）

**plugin-kit / canvas**

- `packages/plugin-kit/src/types.ts`：`ScriptEditorTarget`
- `packages/plugin-kit/src/script-editor.ts`（或并入 `expression-editor.ts`）
- `packages/canvas/src/print-designer.ts`：弹窗接线
- `packages/canvas/src/shell/property-panel.ts`：脚本页签
- `packages/canvas/scripts/gen-styles.mjs` 派生

**host**

- `services/render/src/pdf-render.ts`、`server.ts`
- `clients/client/src/main/template-renderer.ts`
- `packages/core/src/browser/browser-runtime.ts`

**测试**

- core：preflight 返回值校验、两趟一致性、超时降级
- contract：脚本字段 schema 化与严格模式放行/拒绝
- 三端 parity：比对脚本改动后的 DOM 快照（元素可见性、文本、几何属性）与 `prepared.html` 结构，不做 PDF 字节级比对

## Builder check 决议（已收敛，非待定项）

- **Preflight 作用域**：single / batch / tiling 对整份 `printData` 跑一次；multi-page 对 wrapper 级数据跑一次、拆分前完成；`vars` 任务内共享、跨份隔离。
- **`ctx` 契约**：`element` 为 DOM 节点，`meta` 锚定现有 `data-element-id` / `data-row-index` / `data-page`，不新增自定义属性。
- **`onFinish` 趟次**：仅最终趟；页码相关逻辑只允许写在 `onFinish`，避免测量趟拿到占位页码而改几何。
- **返回值**：精简为 `{ data, vars }`，删掉 `rows` 回写通道，增删行由脚本在 `transformRows` 里改 `data` 完成。
- **信任边界**：服务端忽略请求体的 `allowTemplateScript`，只认服务端配置；客户端与浏览器由宿主配置放行。
- **诊断层级**：`SCRIPT_NOT_ALLOWED` 在渲染期产出；契约签名不变，设计器按非阻断提示展示。
- **`version`**：删除，注入幂等键改用 `source` 内容哈希。
- **parity 口径**：比对 DOM 快照与 `prepared.html` 结构，不做 PDF 字节级比对。

## 留给 builder 的决定

- controller 的具体事件调用点是由 `html-generator` 内联 `<script>`，还是完全交给 `driver.evaluate` 注入（两者都满足两趟都执行，选一处即可）。
- 脚本返回值上限的具体数值、诊断文案与 i18n key 命名。
- 是否在首版就加 CSP `connect-src 'none'`（会影响某些需要拉取图片的模板）。
