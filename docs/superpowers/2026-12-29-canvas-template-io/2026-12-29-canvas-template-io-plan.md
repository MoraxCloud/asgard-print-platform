# Canvas 内置模板导入 / 导出实施计划

> **给执行代理：** 必须调用 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 逐任务实施；步骤用 `- [ ]` 复选框跟踪。

> **状态：已实施完成（2026-12-29）。**

**Goal:** 在 `<print-designer>` 内置文件级模板导入导出 API 与两个可独立配置、低优先级可折叠的工具栏按钮，并让四个 demo 复用该 API。

**Architecture:** `core/i18n` 提供三语文案；`canvas` 的 `print-designer.ts` 实现 `exportTemplate` / `importTemplate` 并作为唯一真源，`host-contract.ts` 声明可观察面；`toolbar.ts` + `toolbar-overflow.ts` 渲染低优先级可收纳单元；`vue3/PrintDesigner.ts` 门面同步；四个 demo 保留顶栏按钮但改为调用 API。

**Tech Stack:** TypeScript、原生 Web Components + Shadow DOM、Vitest + happy-dom、Vue 3 门面、npm workspaces。

**Spec:** `docs/superpowers/2026-12-29-canvas-template-io/2026-12-29-canvas-template-io-design.md`

## Global Constraints

- 契约版本 `1.4.0 → 1.5.0`；新增布尔 attribute `show-import-template` / `show-export-template` 与 property `showImportTemplate` / `showExportTemplate`，默认 `true`，写 `"false"` 隐藏，不进 `observedAttributes`。
- 新增方法签名：`exportTemplate(fileName?: string): string | undefined`、`importTemplate(file: File): Promise<TemplateData | MultiPageTemplateData | undefined>`。
- 新增事件：`template-import`、`template-export`，detail 为模板 JSON 字符串，`bubbles: true, composed: true`。
- 按钮单元 `.tb-ou[data-unit="template-io"]` 位于 clipboard 与 `renderMoreGroup` 之间；`TOOLBAR_UNITS` 注册 `{ id: 'template-io', order: -1, labelKey: 'toolbarOverflow.templateIo' }`，不设 `pinned`；既有单元 `order` 不变。
- 文案全部走 `core/i18n` 三语（zh-CN / en-US / th-TH）并重建 `locale-keys.json`，禁止硬编码中英文。
- 四个 demo 的 `<print-designer>` 显式写 `show-import-template="false" show-export-template="false"`；保留顶栏按钮，删除 `downloadTemplateFile` / `isTemplateLike` / `isSingleTemplateLike` / `FileReader` 副本。
- 字符编码 UTF-8 无 BOM，单次写入 ≤500 行；提交信息用简体中文；严格遵循 `AGENTS.md` 分层与安全铁律。

## Review Focus

1. 导入空文件、二进制或非 JSON 文件 → `templateIo.invalidJson` 提示，画布与宿主状态零变化。测试见 Task 2 步骤 1。
2. 合法 JSON 但结构不合法（缺 `paperSize` / `margins` / `elements`，或多页 `pages` 某项不是完整单页）→ `templateIo.invalidStructure` 提示，画布零变化。测试见 Task 2 步骤 1。
3. 拼版校验失败的模板触发导出 → 弹 `issues[0].message`、切到页面属性页签，不触发下载、不派发 `template-export`。测试见 Task 2 步骤 1。
4. 两个开关为 `"false"` 时调用 API → `exportTemplate()` / `importTemplate(file)` 仍完整工作（隐藏只影响按钮出图）。测试见 Task 3 步骤 1。
5. 窄屏折叠时「模板文件」先于既有单元进入「更多」，展开后两个按钮仍各自服从独立开关且事件派发正常。测试见 Task 3 步骤 1。

---

### Task 1: 三语文案与语言包键

**Files:**
- Modify: `packages/core/src/i18n/messages/shell-zh.ts`
- Modify: `packages/core/src/i18n/messages/shell-en.ts`
- Modify: `packages/core/src/i18n/messages/shell-th.ts`
- Modify: `packages/core/src/i18n/locale-keys.json`（由脚本重建）

**Interfaces:**
- Produces: 语义键 `toolbar.importTemplate`、`toolbar.exportTemplate`、`toolbar.importTemplateTip`、`toolbar.exportTemplateTip`、`toolbarOverflow.templateIo`、`templateIo.readFailed`、`templateIo.invalidJson`、`templateIo.invalidStructure`；三语各自非空，zh-CN 对应「导入模板」「导出模板」「模板文件」及三条明确错误提示。

- [x] **Step 1: 在三语 `shell-*.ts` 末尾追加上述 8 个键**

按现有语义键风格（参考 `toolbar.insertFrequent`）追加；三语键集合必须完全一致，无占位符。

- [x] **Step 2: 重建 `locale-keys.json`**

Run: `npm run i18n:keys -w @worm-print-platform/core`
Expected: 退出码 0，`locale-keys.json` 包含新增 8 个键。

- [x] **Step 3: 验证语言包键一致性**

Run: `npm run i18n:check -w @worm-print-platform/core && npm run build -w @worm-print-platform/core`
Expected: 退出码 0。

- [x] **Step 4: Commit**

```bash
git add packages/core/src/i18n/messages/shell-zh.ts packages/core/src/i18n/messages/shell-en.ts packages/core/src/i18n/messages/shell-th.ts packages/core/src/i18n/locale-keys.json
git commit -m "feat(i18n): 补充模板导入导出三语文案"
```

### Task 2: 宿主契约 1.5.0 与文件级 API

**Files:**
- Modify: `packages/canvas/src/host-contract.ts`
- Modify: `packages/canvas/src/__tests__/host-contract.spec.ts`
- Create: `packages/canvas/src/__tests__/template-io-api.spec.ts`
- Modify: `packages/canvas/src/print-designer.ts`

**Interfaces:**
- Consumes: Task 1 的 `templateIo.*` 三语键。
- Produces: `PrintDesignerElement.exportTemplate(fileName?: string): string | undefined`、`importTemplate(file: File): Promise<TemplateData | MultiPageTemplateData | undefined>`、`showImportTemplate` / `showExportTemplate` setter、`PRINT_DESIGNER_CONTRACT_VERSION = '1.5.0'`、事件 `template-import` / `template-export`。

- [x] **Step 1: 写失败测试 `template-io-api.spec.ts` 并更新契约版本断言**

新建测试文件（happy-dom，参考 `toolbar-visibility.spec.ts` 的 `mount` / `frame` / `stubStorage`），至少覆盖：
- `exportTemplate()` 返回格式化 JSON 字符串，触发 `<a download>` 且 `download` 为 `template-<时间戳>.json`，派发 `template-export`（detail 为模板 JSON，`bubbles`/`composed` 为 true）；传 `fileName` 时覆盖默认名。
- 拼版非法模板时 `exportTemplate()` 返回 `undefined`、不派发 `template-export`、属性台切到 `page` 页签。
- `importTemplate(file)` 对合法单页与多页 JSON 均成功载入（用 `File` + `FileReader`），返回载入后模板对象并派发 `template-import`。
- 空文件 / 非 JSON → 返回 `undefined`，画布 `getTemplateJson()` 不变。
- 合法 JSON 但缺 `paperSize` / `margins` / `elements`，以及 `pages` 含不完整页 → 返回 `undefined`，画布不变。
- `showImportTemplate = false`、`showExportTemplate = false` 后两个 API 仍正常。

同步把 `host-contract.spec.ts:28` 的版本断言改为 `'1.5.0'`，并断言 `PRINT_DESIGNER_BOOLEAN_ATTRIBUTES`、`PRINT_DESIGNER_PROPERTY_NAMES`、`PRINT_DESIGNER_METHODS`、`PRINT_DESIGNER_EVENTS` 含新增项。

- [x] **Step 2: 运行测试确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/template-io-api.spec.ts src/__tests__/host-contract.spec.ts`
Expected: FAIL（`exportTemplate` / `importTemplate` 不存在，契约版本仍为 1.4.0）。

- [x] **Step 3: 修改 `host-contract.ts`**

升 `PRINT_DESIGNER_CONTRACT_VERSION` 为 `'1.5.0'`；`PRINT_DESIGNER_BOOLEAN_ATTRIBUTES` 增 `'show-import-template'`、`'show-export-template'`；`PrintDesignerProperties` 与 `PRINT_DESIGNER_PROPERTY_NAMES` 增两个布尔属性；`PrintDesignerMethods` 与 `PRINT_DESIGNER_METHODS` 增两个方法；`PrintDesignerEventMap` 增 `'template-import': string`、`'template-export': string`；`PRINT_DESIGNER_EVENT` 与 `PRINT_DESIGNER_EVENTS` 同步。

- [x] **Step 4: 修改 `print-designer.ts`**

在 setter 区（约 417–425 行后）新增 `showImportTemplate` / `showExportTemplate`，写对应 attribute 并 `repaint()`；在 `ctx` getter（约 1196–1198 行）增 `showImportTemplate: this.getAttribute('show-import-template') !== 'false'`、`showExportTemplate: this.getAttribute('show-export-template') !== 'false'`；在 `fire` switch（约 1620 行 `case 'save'` 附近）增 `'import-template'` / `'export-template'` 分支分别调用两个 API；在宿主 API 区（约 812–841 行）实现：
- `exportTemplate(fileName?: string): string | undefined`：先 `validateTemplate()`，失败 `window.alert(issues[0].message)`、`this.state.propTab = 'page'`、`this.repaint()` 并返回 `undefined`；否则取 `this.getTemplateJson()`，`JSON.stringify(JSON.parse(json), null, 2)`，默认文件名 `template-${Date.now()}.json`，`Blob` + `URL.createObjectURL` + 临时 `<a download>` 下载并 `URL.revokeObjectURL`，派发 `template-export` 后返回 `json`。
- `importTemplate(file: File): Promise<TemplateData | MultiPageTemplateData | undefined>`：`FileReader.readAsText(file)`；读取失败提示 `templateIo.readFailed`，解析失败提示 `templateIo.invalidJson`，结构不符提示 `templateIo.invalidStructure`（均走 `this.ctx.t ?? globalT` 并 `window.alert`），三支路返回 `undefined`；成功调用 `this.applyTemplate(data)` 后取 `this.currentTemplateJson()`，派发 `template-import` 并返回该对象。结构校验口径为单页 `paperSize:string && margins:object && elements:array`，或多页 `pages` 非空且每项满足单页口径。

- [x] **Step 5: 运行测试确认通过**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/template-io-api.spec.ts src/__tests__/host-contract.spec.ts`
Expected: PASS。

- [x] **Step 6: Commit**

```bash
git add packages/canvas/src/host-contract.ts packages/canvas/src/__tests__/host-contract.spec.ts packages/canvas/src/__tests__/template-io-api.spec.ts packages/canvas/src/print-designer.ts
git commit -m "feat(canvas): 契约升 1.5.0 并实现模板导入导出 API"
```

### Task 3: 工具栏低优先级可收纳按钮

**Files:**
- Modify: `packages/canvas/src/shell/controls.ts`
- Modify: `packages/canvas/src/shell/toolbar.ts`
- Modify: `packages/canvas/src/shell/toolbar-overflow.ts`
- Create: `packages/canvas/src/__tests__/template-io-toolbar.spec.ts`

**Interfaces:**
- Consumes: Task 2 的 `showImportTemplate` / `showExportTemplate` 与 `fire('import-template')` / `fire('export-template')`。
- Produces: `.tb-ou[data-unit="template-io"]` 单元（含 `data-test="import-template"` 与 `data-test="export-template"` 两个次按钮）、`TOOLBAR_UNITS` 中 `order: -1` 的 `template-io` 条目。

- [x] **Step 1: 写失败测试 `template-io-toolbar.spec.ts`**

覆盖：默认两按钮出现在 `.tb-ou[data-unit="template-io"]` 且 `TOOLBAR_UNITS` 含 `template-io`（`order: -1`、无 `pinned`）；`showImportTemplate=false` 只隐藏导入按钮、`showExportTemplate=false` 只隐藏导出按钮、两者 false 时整单元不渲染；声明式 attribute 同样生效；`TOOLBAR_UNITS` 中该单元排在 `clipboard` 之前被收纳（比较 order）；点击两按钮分别触发对应 API。

- [x] **Step 2: 运行测试确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/template-io-toolbar.spec.ts`
Expected: FAIL。

- [x] **Step 3: 修改 `controls.ts` / `toolbar.ts` / `toolbar-overflow.ts`**

`ShellCtx` 增 `showImportTemplate?: boolean`、`showExportTemplate?: boolean`（注释说明缺省显示、显式 false 隐藏）。`toolbar.ts` 在 clipboard 单元之后、`renderMoreGroup(ctx)` 之前插入 `.tb-ou[data-unit="template-io"]`，内部按 `ctx.showImportTemplate !== false`、`ctx.showExportTemplate !== false` 渲染两个 `.btn-secondary` 按钮（文案取 `toolbar.importTemplate` / `toolbar.exportTemplate`，tip 取 `toolbar.importTemplateTip` / `toolbar.exportTemplateTip`，`dataset.test` 分别为 `import-template` / `export-template`，点击 `ctx.fire('import-template')` / `ctx.fire('export-template')`）；两者都隐藏时返回 `''`。`toolbar-overflow.ts` 在 `TOOLBAR_UNITS` 首项（insert 之后）增 `{ id: 'template-io', order: -1, labelKey: 'toolbarOverflow.templateIo' }`，其余条目不动。

- [x] **Step 4: 运行测试确认通过**

Run: `npm run test -w @worm-print-platform/canvas -- src/__tests__/template-io-toolbar.spec.ts`
Expected: PASS。

- [x] **Step 5: Commit**

```bash
git add packages/canvas/src/shell/controls.ts packages/canvas/src/shell/toolbar.ts packages/canvas/src/shell/toolbar-overflow.ts packages/canvas/src/__tests__/template-io-toolbar.spec.ts
git commit -m "feat(canvas): 工具栏新增可折叠的模板导入导出按钮"
```

### Task 4: Vue 3 门面同步

**Files:**
- Modify: `packages/canvas/src/vue3/PrintDesigner.ts`
- Modify: `packages/canvas/src/vue3/__tests__/vue3-compat.spec.ts`

**Interfaces:**
- Consumes: Task 2 的 `exportTemplate` / `importTemplate` 与 `showImportTemplate` / `showExportTemplate`。
- Produces: `PrintDesignerExpose.exportTemplate(fileName?: string): string | undefined`、`importTemplate(file: File): Promise<TemplateData | MultiPageTemplateData | undefined>`；组件 props `showImportTemplate` / `showExportTemplate`（`Boolean, default: undefined`）。

- [x] **Step 1: 在 `vue3-compat.spec.ts` 增加失败测试**

断言 `PrintDesigner` 暴露 `exportTemplate` / `importTemplate` 且委托到内部元素；`showImportTemplate=false` / `showExportTemplate=false` props 变化时内部元素对应 attribute 变为 `'false'`。

- [x] **Step 2: 运行测试确认失败**

Run: `npm run test -w @worm-print-platform/canvas -- src/vue3/__tests__/vue3-compat.spec.ts`
Expected: FAIL。

- [x] **Step 3: 修改 `vue3/PrintDesigner.ts`**

`PrintDesignerExpose` 增两个方法签名；props 增两个布尔开关（默认 `undefined`，不传时保持元素默认显示）；watch 增两条同步到 `el.showImportTemplate` / `el.showExportTemplate`；`api` 对象增两方法委托 `elRef.value?.exportTemplate(...)` / `elRef.value?.importTemplate(...)`。

- [x] **Step 4: 运行测试确认通过**

Run: `npm run test -w @worm-print-platform/canvas -- src/vue3/__tests__/vue3-compat.spec.ts && npm run typecheck -w @worm-print-platform/canvas`
Expected: PASS。

- [x] **Step 5: Commit**

```bash
git add packages/canvas/src/vue3/PrintDesigner.ts packages/canvas/src/vue3/__tests__/vue3-compat.spec.ts
git commit -m "feat(canvas): Vue 3 门面同步模板导入导出开关与 API"
```

### Task 5: 四个 demo 改为调用 canvas API

**Files:**
- Modify: `demos/apps/vue3/src/App.vue`
- Modify: `demos/apps/vue2/src/App.vue`
- Modify: `demos/apps/react/src/App.jsx`
- Modify: `demos/apps/jquery/index.html`、`demos/apps/jquery/src/app.js`

**Interfaces:**
- Consumes: Task 2 / Task 3 的 `exportTemplate(fileName?)`、`importTemplate(file)`、`show-import-template="false"`、`show-export-template="false"`。
- Produces: 四个 demo 顶栏按钮保留且功能不变，demo 侧不再含模板 JSON 下载或结构校验实现。

- [x] **Step 1: 逐个改造四个 demo**

每个 demo：
1. `<print-designer>` 增 `show-import-template="false"` `show-export-template="false"`（jQuery 为 `index.html` 中对应标签）。
2. `onExportTemplate` 改调 `designer.exportTemplate()`；`@save` 回调里的演示下载同步改调 `designer.exportTemplate()`。
3. `onImportTemplate(event)` 取 `input.files?.[0]` 并清空 `input.value`，调用 `await designer.importTemplate(file)`；有返回值时同步宿主 `templateData`、清 `currentSample`、调 `syncDesigner()`，返回 `undefined` 时不动宿主状态。
4. 删除 `downloadTemplateFile`、`isSingleTemplateLike`、`isTemplateLike` 与 `FileReader` 模板读取逻辑（Vue 2 保留非模板用途的 `FileReader`，如图片上传）。

- [x] **Step 2: 确认无残留副本**

Run: `grep -rn "downloadTemplateFile\|isTemplateLike\|isSingleTemplateLike" demos/apps/ --exclude-dir=node_modules --exclude-dir=dist`
Expected: 无匹配。

- [x] **Step 3: 验证 demo**

Run: `npm run build -w @worm-print-platform/canvas && node demos/scripts/verify-demo.mjs && node demos/scripts/verify-business-scenarios.mjs`
Expected: 退出码 0。

- [x] **Step 4: Commit**

```bash
git add demos/apps/vue3/src/App.vue demos/apps/vue2/src/App.vue demos/apps/react/src/App.jsx demos/apps/jquery/index.html demos/apps/jquery/src/app.js
git commit -m "feat(demos): 模板导入导出统一使用 canvas API"
```

### Task 6: 文档同步与全量验收

**Files:**
- Modify: `packages/canvas/README.md`（及直接描述 `<print-designer>` 契约的相关文档段落）
- Create/Modify: 验收记录（如需留存，放本特性目录）

**Interfaces:**
- Consumes: Task 1–5 的全部产出。

- [x] **Step 1: 同步宿主契约文档**

在直接列出 `<print-designer>` attributes / properties / methods / events 的段落补入两个开关、两个方法与两个事件，说明默认显示与折叠策略；不做无关重构。

- [x] **Step 2: 全量验证**

Run（逐条期望退出码 0）：
- `npm run build -w @worm-print-platform/canvas`
- `npm run test -w @worm-print-platform/canvas`
- `npm run verify:i18n`
- `npm run test:tokens`
- 真实 Chromium 验收：宽屏行内显示、窄屏折叠进「更多」展开可见、两个开关分别关闭、导入导出成功与非法文件提示。

- [x] **Step 3: Commit**

```bash
git add packages/canvas/README.md
git commit -m "docs(canvas): 同步模板导入导出契约说明"
```
