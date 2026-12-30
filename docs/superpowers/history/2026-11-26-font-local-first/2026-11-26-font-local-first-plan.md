# 自定义字体「本机名称优先、URL 兜底」实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在三端为模板自定义字体增加宿主级 opt-in 的「本机同名体优先、URL 兜底」能力，默认关闭，存量行为不变。

**Architecture:** core 提供两个纯函数（按名单过滤声明、浏览器侧 canvas 探测）与一个 IIFE 探测产物；管线只在开关为真时过滤 `bound.fonts`。设计器与 client 复用浏览器探测，render 用 `fc-list`。模板契约与 `buildFontFaceCss` 签名不变。

**Tech Stack:** TypeScript、Vitest、happy-dom、tsup、Electron `BrowserWindow`、Playwright、fontconfig `fc-list`。

**Spec:** `docs/superpowers/history/2026-11-26-font-local-first/2026-11-26-font-local-first-design.md`

## Global Constraints

- 宿主级开关字段名固定为 `preferInstalledFonts`，名单字段名固定为 `installedFontFamilies`；默认关闭，缺省/空名单不改变任何输出。
- 族名匹配统一复用 `normalizeFontQuery`（小写 + 去全部空白），大小写与空白不敏感。
- 探测异常、无 canvas context、`fc-list` 失败一律视为**未命中**（保留 URL 字体），不得吞掉错误后让字体消失。
- 模板契约不变：`fonts[].files[].url` 仍必填；不得把 `files` 改为可选。
- `buildFontFaceCss(fonts)` 签名与输出格式不变；`font-display:block` 与 `FALLBACK_FONT_STACK` 不动。
- render 开关为环境变量 `PREFER_INSTALLED_FONTS=1`；client 开关为 `WORM_PREFER_INSTALLED_FONTS=1` 或请求字段 `preferInstalledFonts`。
- 所有文件 UTF-8 无 BOM；提交信息简体中文。

## Review Focus

- `document.fonts.check()` 对不存在的字体也返回 `true`，禁止用它做本机探测。对应 Task 2 的探测实现与其「未安装族名不得命中」测试。
- render 镜像未装客户字体时服务端永远走 URL，离线目标落空。对应 Task 5 的 Dockerfile 字体目录与 README 挂载说明。
- 本机体与 URL 体字宽/字形不同会导致毫米级分页漂移。对应 Task 3 的「开关关闭时输出与基线逐字一致」测试。
- client 跨平台，Windows/macOS 无 `fc-list`。对应 Task 6 的浏览器探测 IIFE 复用实现。
- 探测失败/族名缺字时误跳过 URL 会出现方框。对应 Task 2、Task 5 的降级测试与 Task 3 的空名单测试。

### Task 1: core 纯函数 `filterFontDeclarations`

**Files:**
- Modify: `packages/core/src/print/fonts.ts:106-142`
- Test: `packages/core/tests/fonts.test.ts`

**Interfaces:**
- Consumes: `PrintFontDeclaration`（同文件 `:18`）、`normalizeFontQuery`（同文件 `:150`）。
- Produces: `export function filterFontDeclarations(fonts: readonly PrintFontDeclaration[] | undefined, installedFamilies: readonly string[] | undefined): PrintFontDeclaration[]` —— 返回新数组，按输入顺序保留「族名不在安装名单」的声明；`installedFamilies` 为空/undefined 时原样保留全部。

- [ ] **Step 1: 写失败测试**

在 `packages/core/tests/fonts.test.ts` 增加 `describe('filterFontDeclarations')`，从 `../src/print/fonts.js` 导入该函数，写入四个测试：

```ts
it('命中的族名被剔除，未命中的按原顺序保留', () => {
  const fonts = [
    { family: 'Ma Shan Zheng', files: [{ url: '/a.woff2' }] },
    { family: 'Demo', files: [{ url: '/b.woff2' }] },
    { family: 'Noto Sans SC', files: [{ url: '/c.woff2' }] },
  ]
  expect(filterFontDeclarations(fonts, ['DEMO']).map(f => f.family)).toEqual(['Ma Shan Zheng', 'Noto Sans SC'])
})

it('大小写与空白不敏感（复用 normalizeFontQuery 口径）', () => {
  const fonts = [{ family: 'Ma Shan Zheng', files: [{ url: '/a.woff2' }] }]
  expect(filterFontDeclarations(fonts, [' ma shanzheng '])).toEqual([])
})

it('名单为空或未传时原样保留全部，且不修改入参', () => {
  const fonts = [{ family: 'Demo', files: [{ url: '/b.woff2' }] }]
  expect(filterFontDeclarations(fonts, [])).toEqual(fonts)
  expect(filterFontDeclarations(fonts, undefined)).toEqual(fonts)
  filterFontDeclarations(fonts, ['Demo'])
  expect(fonts).toEqual([{ family: 'Demo', files: [{ url: '/b.woff2' }] }])
})

it('空白族名与空白名单项被忽略', () => {
  expect(filterFontDeclarations([{ family: '  ', files: [{ url: '/a.woff2' }] }], ['  ']).map(f => f.family)).toEqual(['  '])
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- tests/fonts.test.ts`
Expected: FAIL，`filterFontDeclarations is not a function` 或类型错误。

- [ ] **Step 3: 实现函数**

在 `packages/core/src/print/fonts.ts` 的 `findFontOption` 之前导出 `filterFontDeclarations`，签名按 Interfaces。实现要点：用 `normalizeFontQuery` 把安装名单转成 `Set`；遍历 `fonts ?? []`，空族名不参与剔除（保留），族名命中则跳过；返回新数组，元素保持原引用。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/core -- tests/fonts.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/print/fonts.ts packages/core/tests/fonts.test.ts
git commit -m "feat(core): 新增按本机已装名单过滤字体声明的纯函数"
```

### Task 2: core 浏览器侧本机字体探测 + IIFE 产物

**Files:**
- Create: `packages/core/src/browser/font-detection.ts`
- Create: `packages/core/src/browser/font-detection.iife.ts`
- Create: `packages/core/src/browser/__tests__/font-detection.spec.ts`
- Modify: `packages/core/src/browser/index.ts:5`
- Modify: `packages/core/src/node/index.ts:7-13`
- Modify: `packages/core/tsup.config.ts:23-34`
- Modify: `packages/core/package.json:20-30`

**Interfaces:**
- Consumes: `normalizeFontQuery`（`@worm-print-platform/core` 内部）、`PrintFontDeclaration`。
- Produces:
  - `detectInstalledFontFamilies(doc: Document, candidates: readonly string[], options?: { sampleText?: string; referenceFamily?: string }): readonly string[]`
  - `loadFontDetectionBundle(): { source: string; version: string }`（Node 侧，读取 IIFE 产物）
  - 浏览器注入后全局 `__wormFontDetection.detectInstalledFontFamilies`（IIFE，`version: '1'`）
  - 导出子路径 `./browser/font-detection.iife`

- [ ] **Step 1: 写失败测试**

新建 `packages/core/src/browser/__tests__/font-detection.spec.ts`，文件头加 `// @vitest-environment happy-dom`。桩掉 canvas：

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { detectInstalledFontFamilies } from '../font-detection.js'

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
    return {
      set font(v: string) { (this as any)._font = v },
      get font() { return (this as any)._font ?? '' },
      measureText() {
        const f = (this as any)._font as string
        return { width: /"Ma Shan Zheng"|"SimHei"/i.test(f) ? 120 : 80 }
      },
    } as any
  })
})

it('宽度与对照族名不同才算本机已装，大小写与空白不敏感', () => {
  expect(detectInstalledFontFamilies(document, ['ma shanzheng', 'Unknown Font', 'SimHei']))
    .toEqual(['ma shanzheng', 'SimHei'])
})

it('返回去重后的候选写法，空白候选被忽略', () => {
  expect(detectInstalledFontFamilies(document, [' SimHei ', 'simhei', '  '])).toEqual(['SimHei'])
})

it('无 canvas context 时返回空数组（视为未命中，保留 URL）', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as any)
  expect(detectInstalledFontFamilies(document, ['SimHei'])).toEqual([])
})

```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- src/browser/__tests__/font-detection.spec.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现浏览器探测**

新建 `packages/core/src/browser/font-detection.ts`。签名按 Interfaces；默认 `sampleText = '打印字体测试 ABC abc 123'`，`referenceFamily = 'monospace'`。实现要点：用 `doc.createElement('canvas')` 取 `2d` context；无 context 返回 `[]`；对每个候选设 `ctx.font = \`16px "${family.replace(/"/g, '')}", ${referenceFamily}\`` 测宽，再设 `ctx.font = \`16px ${referenceFamily}\`` 测宽，差值绝对值 `> 0.5` 判为已装；按 `normalizeFontQuery` 去重，保留首次出现的原始写法；单个候选测量抛错时跳过该候选；整体不修改 `candidates`。在 `packages/core/src/browser/index.ts` 导出该函数。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/core -- src/browser/__tests__/font-detection.spec.ts`
Expected: PASS。

- [ ] **Step 5: 加 IIFE 产物入口**

新建 `packages/core/src/browser/font-detection.iife.ts`，把 `detectInstalledFontFamilies` 挂到 `globalThis.__wormFontDetection = { detectInstalledFontFamilies, version: '1' }`。在 `packages/core/tsup.config.ts` 中**新增第三个配置对象**（不要复用 `dom-executor.iife` 的 `globalName`）：entry `{ 'font-detection.iife': 'src/browser/font-detection.iife.ts' }`、`format: ['iife']`、`globalName: '__wormFontDetectionBundle'`、`platform: 'browser'`、`dts: false`、`clean: false`、`minify: true`、沿用 banner。在 `packages/core/package.json` 的 `exports` 增加 `"./browser/font-detection.iife": "./dist/font-detection.iife.global.js"`。

- [ ] **Step 6: 加 Node 加载器**

在 `packages/core/src/node/index.ts` 增加：`const FONT_DETECTION_FILE = new URL('../font-detection.iife.global.js', import.meta.url)` 与 `export function loadFontDetectionBundle(): { source: string; version: string }`，读取文件并返回 `{ source, version: '1' }`，沿用 `loadExecutorBundle` 的定位与读法。

- [ ] **Step 7: 验证产物与测试**

Run: `npm run build -w @worm-print-platform/core`
Expected: `dist/font-detection.iife.global.js` 存在。
Run: `npm test -w @worm-print-platform/core -- src/browser/__tests__/font-detection.spec.ts src/node/__tests__/executor-bundle.spec.ts`
Expected: PASS。

- [ ] **Step 8: 提交**

```bash
git add packages/core/src/browser packages/core/src/node/index.ts packages/core/tsup.config.ts packages/core/package.json
git commit -m "feat(core): 新增浏览器侧本机字体探测与可注入 IIFE 产物"
```

### Task 3: core 管线 opt-in 开关与过滤接入

**Files:**
- Modify: `packages/core/src/print/types.ts:58-86`
- Modify: `packages/core/src/render/types.ts:282-295`
- Modify: `packages/core/src/print/pipeline.ts:215-240,289-317`
- Modify: `packages/core/src/browser/browser-pagination.ts:31-74`
- Modify: `packages/core/src/client/protocol.ts:101-113`
- Test: `packages/core/src/print/__tests__/pipeline.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `filterFontDeclarations`。
- Produces: `PrintJob` / `RenderRequest` / `BrowserRenderOptions` / `PrintSubmitRequest` 上的 `preferInstalledFonts?: boolean`、`installedFontFamilies?: readonly string[]`；开启开关时管线生成的 HTML 不含命中族名的 `@font-face`。

- [ ] **Step 1: 写失败测试**

在 `packages/core/src/print/__tests__/pipeline.spec.ts` 增加：

```ts
it('preferInstalledFonts 开启时按名单剔除 @font-face，关闭时保留全部', async () => {
  const fonts = [
    { family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] },
    { family: 'Demo', files: [{ url: '/fonts/demo.woff2' }] },
  ]
  const on = await prepareDocument(
    { templateJson: template({ fonts }), preferInstalledFonts: true, installedFontFamilies: ['ma shanzheng'] },
    runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime,
  )
  expect(on.html).not.toContain('/fonts/masz.woff2')
  expect(on.html).toContain('/fonts/demo.woff2')

  const off = await prepareDocument(
    { templateJson: template({ fonts }) },
    runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime,
  )
  expect(off.html).toContain('/fonts/masz.woff2')
})

it('开关开启但名单为空时输出与关闭完全一致', async () => {
  const fonts = [{ family: 'Demo', files: [{ url: '/fonts/demo.woff2' }] }]
  const withEmpty = await prepareDocument(
    { templateJson: template({ fonts }), preferInstalledFonts: true, installedFontFamilies: [] },
    runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime,
  )
  expect(withEmpty.html).toContain('/fonts/demo.woff2')
})
```

并在同文件再加一条多页用例：

```ts
it('多页模板：每页字体声明都参与本机过滤', async () => {
  const pages = [
    template({ fonts: [{ family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] }] }),
    template({ fonts: [{ family: 'Demo', files: [{ url: '/fonts/demo.woff2' }] }] }),
  ]
  const result = await prepareDocument(
    {
      templateJson: { pages },
      preferInstalledFonts: true,
      installedFontFamilies: ['ma shanzheng', 'demo'],
    },
    runtimeOf({ measurements: [{ id: 'a', heightPx: 38 }] }).runtime,
  )
  expect(result.html).not.toContain('/fonts/masz.woff2')
  expect(result.html).not.toContain('/fonts/demo.woff2')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/core -- src/print/__tests__/pipeline.spec.ts`
Expected: FAIL，字段不存在或断言失败。

- [ ] **Step 3: 扩展类型**

在 Interfaces 列出的四个接口中加两个可选字段，注释写明：`preferInstalledFonts` 缺省 false；`installedFontFamilies` 由宿主探测得到，为空表示「本机无已装字体」。`PrintSubmitRequest` 只加 `preferInstalledFonts`（名单由 client 自己探测，不经协议传输）。

- [ ] **Step 4: 接入管线**

在 `prepareSingleWithSession` 与 `prepareMultiCopy` 的每处 `bindData(...)` 之后加入：当 `job.preferInstalledFonts === true` 时，`bound.fonts = filterFontDeclarations(bound.fonts, job.installedFontFamilies ?? [])`。必须在测量趟之前执行，保证测量趟与最终趟使用同一份字体声明。在 `renderHtmlPages` 构造 `PrintJob` 处透传 `options?.preferInstalledFonts` 与 `options?.installedFontFamilies`。

- [ ] **Step 5: 运行测试确认通过**

Run: `npm test -w @worm-print-platform/core -- src/print/__tests__/pipeline.spec.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/print/types.ts packages/core/src/render/types.ts packages/core/src/print/pipeline.ts packages/core/src/browser/browser-pagination.ts packages/core/src/client/protocol.ts packages/core/src/print/__tests__/pipeline.spec.ts
git commit -m "feat(core): 渲染管线接入本机字体优先开关"
```

### Task 4: 设计器接入本机字体优先

**Files:**
- Modify: `packages/canvas/src/host-contract.ts:38-56`
- Modify: `packages/canvas/src/print-designer.ts:228-238,530-554`
- Modify: `packages/canvas/src/vue3/PrintDesigner.ts:76-100`
- Modify: `packages/canvas/src/vue3/PrintDesigner.ts:119-170`（prop 透传段）
- Test: Create `packages/canvas/src/__tests__/print-designer-font.spec.ts`

**Interfaces:**
- Consumes: Task 2 的 `detectInstalledFontFamilies`、Task 1 的 `filterFontDeclarations`。
- Produces: `PrintDesignerProperties.preferInstalledFonts?: boolean`、Vue 3 prop `preferInstalledFonts`；开启时设计器注入的 `@font-face` 不含本机已装族名。

- [ ] **Step 1: 写失败测试**

新建 `packages/canvas/src/__tests__/print-designer-font.spec.ts`，参照 `src/__tests__/advanced-help.spec.ts` 的挂载方式，`definePrintDesigner()` 后 `document.createElement('print-designer')`。桩 `HTMLCanvasElement.prototype.getContext` 使含 `"Ma Shan Zheng"` 的 font 字符串测宽 120、否则 80。写：

```ts
it('开启 preferInstalledFonts 时本机已装族名不再注入 @font-face', () => {
  el.fonts = [
    { family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] },
    { family: 'Demo', files: [{ url: '/fonts/demo.woff2' }] },
  ]
  el.preferInstalledFonts = true
  const css = (el as any).fontFaceStyle?.textContent ?? ''
  expect(css).not.toContain('/fonts/masz.woff2')
  expect(css).toContain('/fonts/demo.woff2')
})

it('默认关闭，全部 @font-face 都注入', () => {
  el.fonts = [{ family: 'Ma Shan Zheng', files: [{ url: '/fonts/masz.woff2' }] }]
  expect((el as any).fontFaceStyle?.textContent).toContain('/fonts/masz.woff2')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/canvas -- src/__tests__/print-designer-font.spec.ts`
Expected: FAIL，`el.preferInstalledFonts` 不存在或断言失败。

- [ ] **Step 3: 实现 property 与过滤**

在 `host-contract.ts` 的 `PrintDesignerProperties` 加 `preferInstalledFonts?: boolean`（property-only 开关，不进 `PRINT_DESIGNER_BOOLEAN_ATTRIBUTES`）。在 `print-designer.ts` 加私有字段 `_preferInstalledFonts = false`、`_installedFontFamilies: readonly string[] | null = null`；新增 getter/setter `preferInstalledFonts`，setter 在值变化时调用 `applyFontFace()`。在现有 `fonts` setter 中把 `_installedFontFamilies` 重置为 `null`，使候选字体变化时重新探测。在 `applyFontFace()` 中：开关为真且 `_installedFontFamilies === null` 时调用 `detectInstalledFontFamilies(this.ownerDocument, this._fonts?.map(f => f.family) ?? [])` 并缓存；随后用 `filterFontDeclarations(this._fonts, this._installedFontFamilies ?? [])` 的结果调用 `buildFontFaceCss`。从 `@worm-print-platform/core` 的 `/browser` 子路径导入探测器、`@worm-print-platform/core` 根路径导入过滤函数（按本包现有 import 习惯选择）。

- [ ] **Step 4: Vue 3 门面透传**

在 `packages/canvas/src/vue3/PrintDesigner.ts` 的 props 增加 `preferInstalledFonts: { type: Boolean, default: undefined }`，并在把 props 应用到元素的 watcher/effect（文件 `:119-170` 的 `applyFontFace`/`applyProps` 段）中透传；未传时保持元素默认 false。

- [ ] **Step 5: 校验类型与测试**

Run: `npm run typecheck -w @worm-print-platform/canvas`
Run: `npm test -w @worm-print-platform/canvas -- src/__tests__/print-designer-font.spec.ts src/vue3/__tests__/vue3-compat.spec.ts`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/canvas/src/host-contract.ts packages/canvas/src/print-designer.ts packages/canvas/src/vue3/PrintDesigner.ts packages/canvas/src/__tests__/print-designer-font.spec.ts
git commit -m "feat(canvas): 设计器接入本机字体优先开关"
```

### Task 5: render 服务接入 `fc-list` 探测与字体挂载

**Files:**
- Create: `services/render/src/font-detection.ts`
- Create: `services/render/src/font-detection.test.ts`
- Modify: `services/render/src/pdf-render.ts:34-51`
- Modify: `services/render/Dockerfile:10-18`
- Modify: `services/render/README.md`（若不存在则新建）

**Interfaces:**
- Consumes: `RenderRequest.preferInstalledFonts`（Task 3）。
- Produces: `detectInstalledFontFamilies(): Promise<readonly string[]>`（进程级缓存 Promise，失败返回 `[]`）；`renderPdf` 在 `PREFER_INSTALLED_FONTS=1` 时把名单写入 `PrintJob`。

- [ ] **Step 1: 写失败测试**

新建 `services/render/src/font-detection.test.ts`，`vi.mock('node:child_process')` 桩 `execFile`，写：

```ts
it('解析 fc-list 输出并按 normalizeFontQuery 口径去重', async () => {
  mockedExecFile.mockImplementation(((_cmd, _args, cb) =>
    cb(null, 'Ma Shan Zheng,Sans\nNoto Sans CJK SC\nma shanzheng\n', '')) as any)
  expect(await detectInstalledFontFamilies()).toEqual(['Ma Shan Zheng', 'Noto Sans CJK SC'])
})

it('fc-list 失败时返回空数组（全部保留 URL）', async () => {
  mockedExecFile.mockImplementation(((_cmd, _args, cb) => cb(new Error('ENOENT'), '', '')) as any)
  expect(await detectInstalledFontFamilies()).toEqual([])
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/render -- src/font-detection.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现探测**

新建 `services/render/src/font-detection.ts`。用 `execFile('fc-list', ['--format=%{family}\n'], { maxBuffer: 4 * 1024 * 1024 })`（回调形式，便于测试桩），按换行与逗号切分、`trim()`、过滤空项、按 `normalizeFontQuery` 去重并保留首次写法；异常时返回 `[]`。模块级缓存 Promise，避免每个请求都起子进程。

- [ ] **Step 4: 接入 `renderPdf`**

把 `toJob(request)` 改为 `toJob(request, installedFontFamilies?: readonly string[])`，在 job 中写入 `preferInstalledFonts: process.env.PREFER_INSTALLED_FONTS === '1'` 与 `installedFontFamilies: installedFontFamilies ?? []`。`renderPdf` 中当开关为真时先 `await detectInstalledFontFamilies()` 再传给 `toJob`。开关为假时不得调用 `fc-list`。

- [ ] **Step 5: 镜像字体目录与文档**

在 `services/render/Dockerfile` 的字体安装段增加 `RUN mkdir -p /usr/share/fonts/truetype/customer`。在 `services/render/README.md` 增补一节：镜像预装流程（`docker build` 前把客户字体放入构建上下文的 `fonts/` 并 `COPY` 到该目录，或 `docker run -v` 挂载后执行 `fc-cache -f`），并写明 `PREFER_INSTALLED_FONTS=1` 才会跳过 URL。

- [ ] **Step 6: 校验测试与构建**

Run: `npm test -w @worm-print-platform/render -- src/font-detection.test.ts src/flow-list-dynamic.integration.test.ts`
Run: `npm run build -w @worm-print-platform/render`
Expected: 全部 PASS。

- [ ] **Step 7: 提交**

```bash
git add services/render/src/font-detection.ts services/render/src/font-detection.test.ts services/render/src/pdf-render.ts services/render/Dockerfile services/render/README.md
git commit -m "feat(render): 服务端接入本机字体探测与字体挂载说明"
```

### Task 6: client 接入浏览器探测与协议开关

**Files:**
- Create: `clients/client/src/main/font-detection.ts`
- Create: `clients/client/src/main/font-detection.test.ts`
- Modify: `clients/client/src/main/request-validation.ts:8-17,150-175`
- Modify: `clients/client/src/main/print-engine.ts:143-160`
- Modify: `clients/client/src/main/template-renderer.ts:66-80`

**Interfaces:**
- Consumes: Task 2 的 `loadFontDetectionBundle()`、Task 3 的 `PrintJob` 新字段。
- Produces: `detectInstalledFontFamiliesForTemplate(families: readonly string[]): Promise<readonly string[]>`；`collectTemplateFontFamilies(template: Record<string, unknown>): string[]`（兼容 `fonts` 与 `pages[].fonts`，按 `normalizeFontQuery` 去重）；`isPreferInstalledFontsEnabled(): boolean`；`PrintSubmitSpec.preferInstalledFonts?: boolean`。

- [ ] **Step 1: 写失败测试**

新建 `clients/client/src/main/font-detection.test.ts`，mock `electron` 的 `BrowserWindow` 与 `@worm-print-platform/core/node` 的 `loadFontDetectionBundle`，写：

```ts
it('从模板字体族名探测本机已装名单，并在无候选时直接返回空数组', async () => {
  expect(await detectInstalledFontFamiliesForTemplate([])).toEqual([])
  expect(BrowserWindow).not.toHaveBeenCalled()
})

it('注入探测 IIFE 后按候选执行探测并关闭窗口', async () => {
  const names = await detectInstalledFontFamiliesForTemplate(['Ma Shan Zheng'])
  expect(names).toEqual(['Ma Shan Zheng'])
  expect(mockExecuteJavaScript).toHaveBeenCalledWith(expect.stringContaining('__wormFontDetection'), true)
  expect(mockWindow.destroy).toHaveBeenCalled()
})

it('开关缺省为 false，仅环境变量为 1 时开启', () => {
  delete process.env.WORM_PREFER_INSTALLED_FONTS
  expect(isPreferInstalledFontsEnabled()).toBe(false)
  process.env.WORM_PREFER_INSTALLED_FONTS = '1'
  expect(isPreferInstalledFontsEnabled()).toBe(true)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -w @worm-print-platform/client -- src/main/font-detection.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 client 探测**

新建 `clients/client/src/main/font-detection.ts`，导出 Interfaces 中的三个函数。`collectTemplateFontFamilies` 从 `template.fonts` 与 `template.pages[].fonts` 收集 `family`，空值忽略、按 `normalizeFontQuery` 去重并保留首次写法。`detectInstalledFontFamiliesForTemplate` 要点：候选为空直接返回 `[]`；否则创建 `show: false` 的 `BrowserWindow`（`webPreferences` 关 nodeIntegration、开 contextIsolation），`loadURL('data:text/html,<html><body></body></html>')`，`executeJavaScript(loadFontDetectionBundle().source, true)`，再 `executeJavaScript(\`__wormFontDetection.detectInstalledFontFamilies(document, ${JSON.stringify(families)})\`, true)`；`try/finally` 中 `destroy()` 窗口；任何异常返回 `[]`（视为未命中）。`isPreferInstalledFontsEnabled()` 读取 `process.env.WORM_PREFER_INSTALLED_FONTS === '1'`。

- [ ] **Step 4: 协议校验与打印链路**

在 `request-validation.ts` 的 `PrintSubmitSpec` 加 `preferInstalledFonts?: boolean`，在 `raw` 校验段加入：非 undefined 且非 boolean 时 `invalid('preferInstalledFonts 必须是布尔值')`。在 `print-engine.ts` 的 `produceFromTemplate` 构造 `job` 时写入：`preferInstalledFonts: spec.preferInstalledFonts === true || isPreferInstalledFontsEnabled()`；为 true 时用 `collectTemplateFontFamilies(spec.templateJson)` 得到族名并 `await detectInstalledFontFamiliesForTemplate(...)` 写入 `installedFontFamilies`，否则写 `[]`。在 `template-renderer.ts` 的 `prepareDocument` 入参做同样处理（预览路径只读环境变量开关，不改 MCP 协议）。

- [ ] **Step 5: 校验类型与测试**

Run: `npm run typecheck -w @worm-print-platform/client`
Run: `npm test -w @worm-print-platform/client -- src/main/font-detection.test.ts src/main/request-validation.test.ts`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add clients/client/src/main/font-detection.ts clients/client/src/main/font-detection.test.ts clients/client/src/main/request-validation.ts clients/client/src/main/print-engine.ts clients/client/src/main/template-renderer.ts
git commit -m "feat(client): 桌面端接入本机字体优先探测"
```

### Task 7: 文档同步与全仓验收

**Files:**
- Modify: `skills/worm-print-platform-mcp/references/template-schema.md:103-119`
- Verify: `services/render/README.md`（Task 5 已写入部署说明，本任务只核对不重复添加）

**Interfaces:**
- Consumes: 全部前序任务。
- Produces: 用户可见的开关说明；全仓构建与测试通过。

- [ ] **Step 1: 更新模板字体文档**

在「字体档位（不预置字体）」一节追加一段：说明宿主级 opt-in 的本机名称优先机制、默认关闭、三端各自探测、render 需预装/挂载字体，以及 `preferInstalledFonts` / `installedFontFamilies` 字段含义。明确「契约不变、URL 仍必填」。

- [ ] **Step 2: 核对渲染/部署文档**

打开 `services/render/README.md`，确认已包含 `PREFER_INSTALLED_FONTS=1`、client 的 `WORM_PREFER_INSTALLED_FONTS=1`、镜像字体挂载与 `fc-cache` 步骤、三端判定独立需保证同批字体可用；缺失则补齐，不重复段落。

- [ ] **Step 3: 全仓验收**

Run: `npm run build`
Run: `npm test`
Expected: 全部 PASS，无类型错误。
Run: `git diff --check`
Expected: 无空白错误。

- [ ] **Step 4: 提交**

```bash
git add skills/worm-print-platform-mcp/references/template-schema.md services/render/README.md
git commit -m "docs: 补充本机字体优先开关与部署说明"
```
