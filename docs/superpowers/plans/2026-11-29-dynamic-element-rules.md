# 元素动态规则与脚本 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现声明式规则与沙箱脚本驱动的元素/表格行动态属性、显隐和隐藏占位收缩，并提供五种 HTML 对比方案与三端真实打印验证。

**Architecture:** 在 core 绑定前解析规则与脚本补丁，固化 resolved 模板；测量后、分页前执行占位收缩；三端共用同一 DOM 宿主脚本端口与分页管线。A、D 为产品 API，B、C、E 为可运行对比实现。

**Tech Stack:** TypeScript、Vitest、Playwright/Chromium、Electron、Vite、原生 HTML/CSS/JavaScript。

**Spec:** `docs/superpowers/specs/2026-11-29-dynamic-element-rules-design.md`

## Global Constraints

- 所有回复、代码注释、提交信息与文档使用简体中文。
- 文件编码 UTF-8，无 BOM；单次写入不超过 500 行。
- 默认在 master 工作，不自动创建分支；用户未授权时不提交、不推送。
- core 保持纯 TS，不引入 Vue/React 依赖，不增加用户脚本运行时依赖。
- 样式单一真源在 `packages/core/src/styles`，canvas 侧通过现有脚本派生。
- 未使用动态能力的存量模板必须保持输出逐字兼容。
- 用户 JS 默认关闭，只在宿主显式放行后执行；core 主进程不得执行用户源码。
- 隐藏统一使用节点剔除或 `display:none`，不得使用仍占位的 `visibility:hidden`。
- 三端指浏览器打印、服务端 PDF、Electron 静默打印。
- 每项任务先写失败测试并实跑确认失败，再实现；不得以编译通过代替行为验证。

---

### Task 1: 建立动态规则契约与类型

**Files:**
- Modify: `packages/core/src/designer/types.ts:301-474`
- Modify: `packages/core/src/render/types.ts:60-119`
- Modify: `packages/contract/src/option-meta.ts:32-70`
- Modify: `packages/contract/src/schema/element.ts:79-107`
- Create: `packages/core/src/render/dynamic-rules.ts`
- Create: `packages/core/src/render/dynamic-rules.test.ts`
- Create: `packages/contract/src/__tests__/dynamic-rules.test.ts`

**Interfaces:**
- Produces: `DynamicOptionKey`、`DYNAMIC_OPTION_KEYS`、`isDynamicOptionKey()`。
- Produces: `ElementScriptResult`、`ElementScriptRequest`、`DynamicDiagnostic`。
- Produces: `validateElementScriptResult(result, context)`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { DYNAMIC_OPTION_KEYS, isDynamicOptionKey } from './dynamic-rules.js'

describe('动态规则目标键', () => {
  it('允许渲染属性，拒绝结构属性', () => {
    expect(isDynamicOptionKey('color')).toBe(true)
    expect(isDynamicOptionKey('visible')).toBe(true)
    expect(isDynamicOptionKey('fontSize')).toBe(true)
    expect(isDynamicOptionKey('tableRows')).toBe(false)
    expect(isDynamicOptionKey('dataSource')).toBe(false)
    expect(DYNAMIC_OPTION_KEYS).toContain('backgroundColor')
  })
})
```

```ts
import { describe, expect, it } from 'vitest'
import { validateTemplateJson } from './validate.js'

describe('dynamic/script 契约', () => {
  it('接受合法动态规则与脚本', () => {
    const result = validateTemplateJson({
      paperSize: 'A4', orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
      elements: [{ id: 'badge', type: 'text', options: {
        left: 0, top: 0, width: 20, height: 10,
        dynamic: { visible: 'urgent === true', color: "'#f00'" },
        script: 'return { visible: data.urgent }',
      } }],
    })
    expect(result.errors.filter(e => e.code === 'unknownKeys')).toHaveLength(0)
  })
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/render/dynamic-rules.test.ts`
Expected: FAIL，模块或导出不存在。

Run: `npm run test -w @worm-print-platform/contract -- src/__tests__/dynamic-rules.test.ts`
Expected: FAIL，`dynamic/script` 被报为未知键。

- [ ] **Step 3: 实现类型与白名单**

在 `ElementOptions` 增加：

```ts
export type DynamicOptionKey =
  | 'left' | 'top' | 'width' | 'height'
  | 'marginTop' | 'marginRight' | 'marginBottom' | 'marginLeft'
  | 'visible' | 'fontSize' | 'fontWeight' | 'fontFamily' | 'color'
  | 'backgroundColor' | 'textAlign' | 'verticalAlign' | 'lineHeight'
  | 'letterSpacing' | 'textFit' | 'shrinkMinFontSize' | 'wordWrap'
  | 'keepLineBreaks' | 'repeatOnEveryPage' | 'fixed' | 'zIndex'
  | 'borderWidth' | 'borderStyle' | 'borderColor' | 'borders'
  | 'contentPaddingLeft' | 'contentPaddingTop' | 'contentPaddingRight' | 'contentPaddingBottom'
  | 'textDecoration' | 'src' | 'formatter' | 'rotate'

export interface ElementScriptResult {
  visible?: boolean
  props?: Partial<Record<DynamicOptionKey, unknown>>
  rows?: Array<{
    index: number
    visible?: boolean
    cells?: Record<number, Record<string, unknown>>
  }>
}

export interface ElementScriptRequest {
  elementId: string
  source: string
  data: Record<string, unknown>
  options: Record<string, unknown>
}

export interface DynamicDiagnostic {
  code: 'DYNAMIC_EVAL_FAILED' | 'SCRIPT_NOT_ALLOWED' | 'SCRIPT_FAILED' | 'SCRIPT_PATCH_INVALID'
  elementId?: string
  message: string
}

export interface DynamicLayoutMeta {
  originals: Record<string, {
    left: number
    top: number
    width: number
    height: number
    fixed: boolean
    repeat: boolean
  }>
  hiddenIds: string[]
}
```

`ElementOptions` 增加 `dynamic?: Partial<Record<DynamicOptionKey, string>>` 与 `script?: string`。`OPTION_META` 用 `obj('dynamic')`、`text('script')` 登记；schema 显式校验 `dynamic` 值为字符串、目标键属于白名单，`script` 为长度不超过 64KiB 的字符串。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/render/dynamic-rules.test.ts`
Expected: PASS。

Run: `npm run test -w @worm-print-platform/contract -- src/__tests__/dynamic-rules.test.ts`
Expected: PASS。

### Task 2: 实现声明式规则绑定与元素剔除

**Files:**
- Modify: `packages/core/src/render/data-binder.ts:28-132`
- Modify: `packages/core/src/render/types.ts:60-119`
- Create: `packages/core/src/render/data-binder.dynamic.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: Task 1 的 `DynamicOptionKey`、`DynamicDiagnostic`。
- Produces: `bindData(template, data, baseUrl?, fontBaseUrl?, scriptPatches?)`，旧四参调用保持兼容。
- Produces: `bound._dynamicLayout` 与 `bound._dynamicDiagnostics` 内部元数据。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'

const element = (options: Record<string, unknown>) => ({
  id: 'badge', type: 'text', options: { left: 0, top: 0, width: 20, height: 10, ...options },
})

const template = (options: Record<string, unknown>) => ({
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [element(options)],
}) as never

describe('dynamic 绑定', () => {
  it('覆盖属性并剔除 falsy visible', () => {
    const bound = bindData(template({ dynamic: {
      visible: 'urgent', color: "'#d0021b'", fontSize: '18',
    } }), { urgent: false })
    expect(bound.elements).toHaveLength(0)
    expect(bound._dynamicLayout?.hiddenIds).toContain('badge')
  })

  it('显示时覆盖颜色与字号', () => {
    const bound = bindData(template({ dynamic: {
      visible: 'urgent', color: "'#d0021b'", fontSize: '18',
    } }), { urgent: true })
    expect(bound.elements[0]?.options.color).toBe('#d0021b')
    expect(bound.elements[0]?.options.fontSize).toBe(18)
  })

  it('非法 visible 按显示处理并记录诊断', () => {
    const bound = bindData(template({ dynamic: { visible: 'MISSING_FN()' } }), {})
    expect(bound.elements).toHaveLength(1)
    expect(bound._dynamicDiagnostics?.[0]?.code).toBe('DYNAMIC_EVAL_FAILED')
  })
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/render/data-binder.dynamic.test.ts`
Expected: FAIL，规则未执行。

- [ ] **Step 3: 实现最小绑定逻辑**

在深拷贝后、formatter 求值前调用 `applyDynamicRules()`：先读取 `options.dynamic.visible`，false 则记录原始几何并从数组剔除；其余键用 `safeEval` 求值并校验目标键。原始几何写入 `_dynamicLayout.originals`。页眉、页脚、正文共用同一函数。存量静态 `options.visible` 不参与打印过滤。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/render/data-binder.dynamic.test.ts`
Expected: PASS。

### Task 3: 实现脚本补丁校验与表格行过滤

**Files:**
- Modify: `packages/core/src/render/dynamic-rules.ts`
- Modify: `packages/core/src/render/data-binder.ts:190-250`
- Create: `packages/core/src/render/script-patch.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `ElementScriptResult`。
- Produces: `applyElementScriptPatch(element, patch, diagnostics)`。
- Produces: 过滤后的 `_renderRows`、`_dataRowCtx`、`_dataStartIdx`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { bindData } from './data-binder.js'
import { validateElementScriptResult } from './dynamic-rules.js'

const tpl = {
  paperSize: 'A4', orientation: 'portrait',
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
  elements: [{ id: 'tbl', type: 'table', options: {
    left: 0, top: 0, width: 100, height: 20,
    dataSource: 'items', tableColWidths: [100],
    tableRows: [
      { type: 'header', height: 8, cells: [{ formatter: '名称' }] },
      { type: 'data', height: 8, cells: [{ formatter: '{items.name}' }] },
    ],
    script: 'return { rows: [{ index: 1, visible: false }] }',
  } }],
} as never

describe('脚本补丁', () => {
  it('隐藏数据行并同步上下文', () => {
    const data = { items: [{ name: '甲' }, { name: '乙' }, { name: '丙' }] }
    const patch = new Map([['tbl', { rows: [{ index: 1, visible: false }] }]])
    const bound = bindData(tpl, data, undefined, undefined, patch)
    const opts = bound.elements[0]!.options
    expect(opts._renderRows).toHaveLength(3)
    expect(opts._renderRows[2].cells[0].content).toBe('丙')
    expect(opts._dataRowCtx).toHaveLength(2)
    expect(opts._dataRowCtx[1].name).toBe('丙')
  })

  it('拒绝越界行索引且不接受函数属性', () => {
    const element = { id: 'tbl', type: 'table', options: {} } as never
    expect(() => validateElementScriptResult({ rows: [{ index: 99, visible: false }] }, {
      element, dataRowCount: 3,
    })).toThrow()
    expect(() => validateElementScriptResult({ props: { color: () => '#f00' } }, {
      element, dataRowCount: 0,
    })).toThrow()
  })
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/render/script-patch.test.ts`
Expected: FAIL，`bindData` 尚无第五参或补丁未应用。

- [ ] **Step 3: 实现补丁应用**

`validateElementScriptResult` 校验纯 JSON、允许键、行/单元格索引与类型；任何结构错误抛 `SCRIPT_PATCH_INVALID`。`bindData` 第五参接收 `ReadonlyMap<string, ElementScriptResult>`，在表格展开后过滤行与上下文，再应用元素属性。行过滤必须保留表头、小计、汇总模板。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/render/script-patch.test.ts`
Expected: PASS。

### Task 4: 实现三端沙箱脚本端口

**Files:**
- Modify: `packages/core/src/print/ports.ts:22-38`
- Modify: `packages/core/src/print/types.ts`
- Modify: `packages/core/src/print/driver.ts:3-30`
- Modify: `packages/core/src/browser/dom-executor.ts:207-217`
- Modify: `packages/core/src/print/dom-host-runtime.ts:77-165`
- Create: `packages/core/src/browser/element-script-runner.ts`
- Create: `packages/core/src/browser/element-script-runner.test.ts`
- Create: `packages/core/src/print/__tests__/element-script-runtime.spec.ts`

**Interfaces:**
- Produces: `PrintSession.runScript?(request): Promise<ElementScriptResult>`。
- Produces: `runElementScript(doc, request, timeoutMs)`。
- Produces: `collectElementScriptRequests(template, data)` 与 `runElementScripts(session, requests, allow)`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { Window } from 'happy-dom'
import { runElementScript } from './element-script-runner.js'

describe('隔离脚本执行', () => {
  it('返回纯 JSON 补丁', async () => {
    const win = new Window()
    const result = await runElementScript(win.document, {
      elementId: 'badge',
      source: "return { visible: data.urgent, props: { color: '#f00' } }",
      data: { urgent: true }, options: {},
    }, 1000)
    expect(result).toEqual({ visible: true, props: { color: '#f00' } })
    win.happyDOM.abort()
  })

  it('阻止网络与动态模块加载', async () => {
    const win = new Window()
    await expect(runElementScript(win.document, {
      elementId: 'badge', source: "return import('node:fs')",
      data: {}, options: {},
    }, 1000)).rejects.toThrow()
    win.happyDOM.abort()
  })
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/browser/element-script-runner.test.ts`
Expected: FAIL，函数不存在。

- [ ] **Step 3: 实现隔离 iframe 执行器**

创建 `sandbox="allow-scripts"` iframe，`srcdoc` 内放可信 bootstrap 与 CSP：

```html
<meta http-equiv="Content-Security-Policy"
 content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; img-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'">
```

bootstrap 监听 `message`，校验来源后执行：

```js
const fn = new Function('data', 'ctx', source)
const result = fn(data, { elementId, options })
parent.postMessage({ channel, result }, '*')
```

父页面只接受 `event.source === frame.contentWindow` 与匹配 channel 的消息；超时清理 iframe 和监听器。`domExecutor` 暴露 `runElementScript`，driver 增加 `'runElementScript'`，target 为 `document`。`createDomHostRuntime` 用剩余会话预算包装调用。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/browser/element-script-runner.test.ts`
Expected: PASS。

Run: `npm run test -w @worm-print-platform/core -- src/print/__tests__/element-script-runtime.spec.ts`
Expected: PASS，未放行不调用、超时降级、返回值重新校验。

### Task 5: 接入脚本 preflight 与三端放行

**Files:**
- Modify: `packages/core/src/print/pipeline.ts:222-327`
- Modify: `packages/core/src/print/types.ts`
- Modify: `packages/core/src/index.ts`
- Modify: `services/render/src/server.ts:65-103`
- Modify: `services/render/src/pdf-render.ts`
- Modify: `clients/client/src/main/template-renderer.ts`
- Modify: `clients/client/src/main/print-engine.ts`
- Modify: `packages/core/src/browser/browser-pagination.ts`
- Create: `packages/core/src/print/__tests__/dynamic-pipeline.spec.ts`

**Interfaces:**
- Consumes: Task 4 的请求收集与执行函数。
- Produces: `PrintJob.allowElementScript?: boolean`，默认 false。
- Produces: `PreparedDocument.diagnostics?: DynamicDiagnostic[]`。

```ts
interface PrintJob {
  // 现有字段保持不变
  allowElementScript?: boolean
}

interface PreparedDocument {
  // 现有字段保持不变
  diagnostics?: DynamicDiagnostic[]
}
```

- [ ] **Step 1: 写失败测试**

```ts
it('脚本默认关闭时仍按 dynamic 渲染', async () => {
  const prepared = await prepareDocument({
    templateJson: templateWithScript, printData: { urgent: true },
  }, runtime)
  expect(prepared.html).toContain('DYNBADGE')
  expect(prepared.diagnostics?.some(d => d.code === 'SCRIPT_NOT_ALLOWED')).toBe(true)
})

it('放行后脚本隐藏元素并传递补丁', async () => {
  const prepared = await prepareDocument({
    templateJson: templateWithScript, printData: { urgent: false },
    allowElementScript: true,
  }, runtime)
  expect(prepared.html).not.toContain('DYNBADGE')
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/print/__tests__/dynamic-pipeline.spec.ts`
Expected: FAIL，脚本未执行或诊断不存在。

- [ ] **Step 3: 接入管线**

每份数据在 `bindData` 前收集脚本请求；`allowElementScript !== true` 时记录 `SCRIPT_NOT_ALLOWED` 并返回空补丁。放行时调用 `session.runScript`，校验结果后形成 `Map`，传入 `bindData` 第五参。批量每份独立执行；多页面每页独立执行；拼版与多页面包装不得共享状态。

服务端从 `WORM_ALLOW_ELEMENT_SCRIPT=1` 读取放行，忽略请求体同名字段。Electron 从现有客户端配置读取；浏览器预览显式传 true。任何脚本失败记录 `SCRIPT_FAILED` 或 `SCRIPT_PATCH_INVALID` 后继续原渲染。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/print/__tests__/dynamic-pipeline.spec.ts`
Expected: PASS。

Run: `npm run build -w @worm-print-platform/core`
Expected: PASS。

### Task 6: 实现测量后占位收缩

**Files:**
- Create: `packages/core/src/render/dynamic-layout.ts`
- Create: `packages/core/src/render/dynamic-layout.test.ts`
- Modify: `packages/core/src/print/pipeline.ts:238-243,313-317`
- Modify: `packages/core/src/render/pagination-engine.ts:305-315`

**Interfaces:**
- Consumes: `bound._dynamicLayout`、`normalizeMeasurements()` 的结果。
- Produces: `compactDynamicLayout(template, measured): void`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { compactDynamicLayout } from './dynamic-layout.js'

function dynamicTemplate(meta: { originals: Record<string, any>; hiddenIds: string[] }) {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: Object.entries(meta.originals)
      .filter(([id]) => !meta.hiddenIds.includes(id))
      .map(([id, original]) => ({ id, type: 'text', options: { ...original } })),
    _dynamicLayout: meta,
  } as never
}

describe('隐藏占位收缩', () => {
  it('后续同列元素上移被隐藏元素的高度', () => {
    const bound = dynamicTemplate({
      originals: {
        hidden: { left: 0, top: 10, width: 100, height: 12, fixed: false, repeat: false },
        probe: { left: 0, top: 30, width: 100, height: 4, fixed: false, repeat: false },
      },
      hiddenIds: ['hidden'],
    })
    compactDynamicLayout(bound, new Map([
      ['probe', { id: 'probe', measuredHeight: 4 }],
    ]))
    expect(bound.elements.find(e => e.id === 'probe')?.options.top).toBe(18)
  })

  it('fixed 元素不接收位移', () => {
    const bound = dynamicTemplate({
      originals: {
        hidden: { left: 0, top: 10, width: 100, height: 12, fixed: false, repeat: false },
        probe: { left: 0, top: 30, width: 100, height: 4, fixed: true, repeat: false },
      },
      hiddenIds: ['hidden'],
    })
    compactDynamicLayout(bound, new Map([['probe', { id: 'probe', measuredHeight: 4 }]]))
    expect(bound.elements.find(e => e.id === 'probe')?.options.top).toBe(30)
  })
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/render/dynamic-layout.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现收缩算法**

无 `_dynamicLayout` 直接返回。为每个变更元素生成 `{x0,x1,bottom,delta}` 事件；隐藏 `delta = -originalHeight`，可见元素 `delta = measuredHeight - originalHeight`。候选元素按原始 top 排序，仅累加 `bottom <= originalTop` 且横向相交的事件。跳过 fixed/repeat 的事件与候选。更新 `options.top` 后让既有 `paginate` 重新计算分组、跟随区和页预算。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/render/dynamic-layout.test.ts`
Expected: PASS。

Run: `npm run test -w @worm-print-platform/core -- src/render/pagination-engine.test.ts`
Expected: PASS。

### Task 7: 补齐表格行锚点与 B/C 对比适配

**Files:**
- Modify: `packages/core/src/render/html-generator.ts:836-892`
- Create: `demos/dynamic-rules/src/comparison-adapters.ts`
- Create: `demos/dynamic-rules/src/comparison-adapters.test.ts`
- Modify: `package.json:14-30`

**Interfaces:**
- Produces: 最终趟 `<tr data-row-index>`。
- Produces: `createStylerAdapter()`、`createPageControllerAdapter()`、`preprocessTemplate()`。
- Produces: root script `dev:dynamic-rules`。

- [ ] **Step 1: 写失败测试**

```ts
it('最终 HTML 的表格行带稳定索引', () => {
  const html = generateHtml(bound, paginate(bound, measured), data)
  expect(html).toMatch(/<tr data-row-index="0"/)
  expect(html).toMatch(/<tr data-row-index="1"/)
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/core -- src/render/html-generator.test.ts`
Expected: FAIL，最终趟缺行索引。

- [ ] **Step 3: 实现适配层**

`renderMatrixRows` 的 `withRowIndex` 在最终趟也输出真实数据行索引。B 适配器解析 `styler` 对象字面量，将 `display:none` 写入元素/行并标记动态布局元数据；C 适配器包装 `measure/toPdf/probeContentBottom`，在 HTML 末尾追加同一 controller，两趟都执行，并通过核心内部元数据启用占位收缩。E 适配器直接深拷贝模板、按宿主函数剔除元素后调用 `prepareDocument`。

root 增加：

```json
"predev:dynamic-rules": "npm run build -w @worm-print-platform/core",
"dev:dynamic-rules": "vite demos/dynamic-rules",
"test:dynamic-rules": "playwright test demos/dynamic-rules/tests"
```

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/core -- src/render/html-generator.test.ts`
Expected: PASS。

### Task 8: 实现五个独立 HTML 展示页

**Files:**
- Create: `demos/dynamic-rules/index.html`
- Create: `demos/dynamic-rules/a-declarative.html`
- Create: `demos/dynamic-rules/b-styler.html`
- Create: `demos/dynamic-rules/c-page-controller.html`
- Create: `demos/dynamic-rules/d-script-patch.html`
- Create: `demos/dynamic-rules/e-host-preprocess.html`
- Create: `demos/dynamic-rules/src/main.ts`
- Create: `demos/dynamic-rules/src/styles.css`
- Create: `demos/dynamic-rules/src/fixture.ts`
- Create: `demos/dynamic-rules/playwright.config.ts`

**Interfaces:**
- Consumes: core browser API、Task 7 适配器。
- Produces: 五页面统一 `data-scheme`、`data-ready`、指标 DOM 与 `window.__dynamicDemo` 测试接口。

- [ ] **Step 1: 写失败测试**

```ts
const fileNames = {
  a: 'a-declarative',
  b: 'b-styler',
  c: 'c-page-controller',
  d: 'd-script-patch',
  e: 'e-host-preprocess',
} as const

for (const scheme of ['a', 'b', 'c', 'd', 'e'] as const) {
  test(`${scheme} 页面产生两页且隐藏第 7 行`, async ({ page }) => {
    await page.goto(`/${fileNames[scheme]}.html`)
    await page.waitForSelector('[data-ready="true"]')
    const result = await page.evaluate(() => (window as any).__dynamicDemo.snapshot())
    expect(result.pageCount).toBe(2)
    expect(result.visibleRows).toBe(59)
    expect(result.hiddenRowText).toBe(false)
    expect(result.badgeColor).toBe('rgb(208, 2, 27)')
  })
}
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run dev:dynamic-rules`，另开终端执行 `npm run test:dynamic-rules`
Expected: FAIL，页面不存在。

- [ ] **Step 3: 实现统一 fixture 与五页**

`fixture.ts` 导出同一 A4 模板和 60 行数据，徽章文案 `DYNBADGE`，第 7 行 `隐藏行条目07`，负数金额用于颜色断言。`main.ts` 根据 `document.body.dataset.scheme` 选择 A–E 适配器，渲染 `.print-page` 到预览区，并提供三个切换控件。每页显示页数、可见行数、徽章计算样式、探针坐标、当前方案说明。五页不得互相 iframe 嵌套，均须可独立打开。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test:dynamic-rules`
Expected: 5/5 PASS，结果写入 `demos/dynamic-rules/test-results/results.json`。

### Task 9: 设计器编辑与预览接线

**Files:**
- Modify: `packages/canvas/src/shell/property-panel.ts:451-474`
- Modify: `packages/canvas/src/shell/elements.ts:312-324`
- Modify: `packages/core/src/styles/designer.css`
- Modify: `packages/canvas/src/print-designer.ts`
- Create: `packages/canvas/src/shell/dynamic-editor.ts`
- Create: `packages/canvas/src/shell/__tests__/dynamic-editor.spec.ts`

**Interfaces:**
- Consumes: `dynamic`、`script`、`designData`。
- Produces: 动态规则编辑器、脚本编辑器、隐藏标记与预览放行。

- [ ] **Step 1: 写失败测试**

```ts
it('提交合法 JSON 后写回 dynamic', () => {
  const host = mountDynamicEditor({ value: { visible: 'urgent' } })
  host.textarea.value = JSON.stringify({ color: "'#f00'" })
  host.form.dispatchEvent(new Event('submit'))
  expect(host.onApply).toHaveBeenCalledWith({ dynamic: { color: "'#f00'" } })
})

it('非法目标键显示错误且不写回', () => {
  const host = mountDynamicEditor({ value: {} })
  host.textarea.value = JSON.stringify({ tableRows: '[]' })
  host.form.dispatchEvent(new Event('submit'))
  expect(host.error.textContent).toContain('tableRows')
  expect(host.onApply).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/shell/__tests__/dynamic-editor.spec.ts`
Expected: FAIL，编辑器不存在。

- [ ] **Step 3: 实现编辑器与预览**

高级组增加两个按钮，点击打开 shadow root 内 dialog。动态规则用 JSON 对象编辑，脚本用多行文本编辑；错误就地显示，不写回非法值。画布对含 `dynamic` 的元素按当前设计数据求值，false 时添加 `dynamic-hidden` 标记但保留 DOM。浏览器预览请求设置 `allowElementScript: true`，页面提示脚本仅在当前浏览器预览执行。

- [ ] **Step 4: 派生样式并验证**

Run: `npm run styles -w @worm-print-platform/canvas`
Expected: PASS。

Run: `npm run test -w @worm-print-platform/canvas -- src/shell/__tests__/dynamic-editor.spec.ts`
Expected: PASS。

### Task 10: 真实分页、PDF 与三端集成验证

**Files:**
- Create: `services/render/src/dynamic-rules.integration.test.ts`
- Create: `clients/client/src/main/dynamic-rules.test.ts`
- Create: `scripts/verify-dynamic-rules.mjs`
- Create: `docs/superpowers/specs/2026-11-29-dynamic-rules-test-report.md`

**Interfaces:**
- Consumes: A/D 产品 API、五方案 fixture、三端 runtime。
- Produces: `dynamic-rules-results.json`、可复现三端验证命令。

- [ ] **Step 1: 写失败测试**

```ts
it('隐藏徽章后探针上移 12mm，隐藏行退出 PDF', async () => {
  const prepared = await prepareDocument({
    templateJson: dynamicFixture({ urgent: false }), printData: { items: rows60 },
  }, runtime)
  expect(prepared.pageCount).toBe(2)
  expect(prepared.html).not.toContain('DYNBADGE')
  expect(prepared.html).not.toContain('隐藏行条目07')
  const rects = await readFinalRects(prepared.html)
  expect(rects.probe.top).toBeCloseTo(18, 1)
  expect(rects.rows).toHaveLength(59)
})
```

- [ ] **Step 2: 实跑确认失败**

Run: `npm run test -w @worm-print-platform/render -- src/dynamic-rules.integration.test.ts`
Expected: FAIL，产品或探针尚未接通。

- [ ] **Step 3: 实现三端验证脚本**

浏览器链路用 core browser runtime 生成 HTML，读取 DOM 快照；服务端启动 render 服务并 `POST /render/pdf`；Electron 用无头 `BrowserWindow` 加载同一 HTML 调 `printToPDF`。脚本用 pdfjs 提取页数、文本与坐标，用 MediaBox 比对纸尺寸，结果写入 JSON。脚本不得把“未启动 Electron”当作通过；环境缺二进制时保留明确 blocked 状态供用户补跑。

- [ ] **Step 4: 实跑确认通过**

Run: `npm run test -w @worm-print-platform/render -- src/dynamic-rules.integration.test.ts`
Expected: PASS。

Run: `node scripts/verify-dynamic-rules.mjs`
Expected: 三端均 PASS，或环境限制明确列出且不得宣称三端完成。

### Task 11: 全量回归与完成审计

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-dynamic-rules-test-report.md`
- Modify: `docs/superpowers/specs/2026-11-29-dynamic-element-rules-design.md`（仅记录实测修正）

**Interfaces:**
- Consumes: Task 1–10 的全部代码、页面与结果 JSON。
- Produces: prompt-to-artifact 完成审计表。

- [ ] **Step 1: 运行核心与全量门禁**

Run: `npm run build`
Expected: PASS。

Run: `npm test`
Expected: PASS。

Run: `npm run test:dynamic-rules`
Expected: 5/5 PASS。

Run: `node scripts/verify-dynamic-rules.mjs`
Expected: 三端证据完整。

- [ ] **Step 2: 逐项审计原始目标**

在测试报告中逐项列出：

1. 自定义规则：对应 A 页面、core 测试、三端结果。
2. 自定义运行脚本：对应 D 页面、沙箱测试、三端结果。
3. 属性动态赋值：颜色、字号、几何的计算样式证据。
4. 显示隐藏：徽章与第 7 行 DOM/PDF 文本证据。
5. 隐藏占位变化：探针上移 12mm 的坐标证据。
6. 分页引擎：页数、行切片、跟随区、重复表头回归。
7. 不少于五种方案：A–E 五文件与五组测试。
8. 每种 HTML 展示：五页可独立打开且 `data-ready=true`。
9. 实际测试：原始 JSON、命令、退出码。
10. 三端打印：浏览器、服务端、Electron 各自产物与比对。

- [ ] **Step 3: 修复审计发现的缺口**

任何“未测、 blocked、仅文档声称、仅编译通过”项均保持目标未完成，补代码或补证据后重跑对应门禁；不得用测试总数或 manifest 代替逐项覆盖。

- [ ] **Step 4: 更新任务状态**

全部审计项有真实证据且无阻断缺口后，标记实现任务完成；未满足时保持进行中并记录缺口。Git 提交与推送必须等待用户单独授权。
