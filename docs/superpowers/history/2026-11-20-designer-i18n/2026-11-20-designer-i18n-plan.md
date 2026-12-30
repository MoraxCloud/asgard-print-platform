# 打印模板设计器国际化（i18n）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让设计器 UI、表达式编辑器、插件面板与运行时诊断全部支持中/英切换，并允许宿主与插件注入自定义语言包，默认中文行为逐字不变。

**Architecture:** core 新增无框架 i18n 引擎（globalThis Symbol 注册表 + 分层回退 + 订阅），以 `@worm-print-platform/core/i18n` 子路径导出；plugin-kit 在 `registerElementUI` 时把插件语言包按 id 前缀注册进引擎；canvas 通过 `ShellCtx.t` + `repaint()` 实现整树重渲染，Vue 门面与宿主契约同步暴露 `lang`/`messages`；诊断文案在 core 原地改为 `t()`。

**Tech Stack:** TypeScript 5.4/5.9（模板字面量类型）、Vitest + happy-dom、tsup、vite、npm workspaces。

**Spec:** `docs/superpowers/history/2026-11-20-designer-i18n/2026-11-20-designer-i18n-design.md`

## Global Constraints

- 简体中文：回复、注释、提交信息、文档；标识符/包名/字段名保留英文。UTF-8 无 BOM，单次写入 ≤ 500 行。
- **方案门禁**：Task 0 先行验证必须全部通过；任一失败即停止实施，先修订 spec 与本计划。
- 不引入任何外部 i18n 依赖；core 保持纯逻辑、不依赖 UI 层；包边界不变。
- 默认 `zh-CN`：未配置时所有文案、诊断、格式化输出与改动前**逐字一致**。
- 查词回退链固定为：用户自定义包 → 插件包 → 内置 `en-US` → 内置 `zh-CN`（源文本）。缺键绝不显示键名或空白。
- 插件键强制 `${i18nId}.` 前缀；`i18nId` 缺省取 `ui.types[0]`，echarts 显式为 `'echarts'`。
- 宿主契约新增属性属 MINOR：`PRINT_DESIGNER_CONTRACT_VERSION` 由 `1.3.0` 升为 `1.4.0`。
- echarts 真源在 `marketplace/plugins/echarts`，`packages/echarts` 为 dist 镜像；改真源后必须跑 `npm run build -w @worm-print-platform/plugin-echarts` 触发 `sync-compat.mjs`。
- 不动 `worm-vue3-print` 仓库；canvas 为权威实现。
- 工作区已有未提交改动（`demos/apps/print-demo/**`、`package-lock.json`、`docs/superpowers/history/2026-11-20-custom-function-validation/2026-11-20-custom-function-validation-design.md`），本计划不触碰。

## Review Focus

1. 默认中文零回归：未传 lang 时所有已有中文断言必须保持通过 → Task 3/6/7/8 的 zh-CN 逐字断言。
2. 运行时切换不刷新数据：`setLocale()` 后整树重绘，但 store/选区/滚动位置不变 → Task 6 的 repaint 用例。
3. 插件语言包即时生效：注册/注销后应通知宿主并影响已挂载实例 → Task 5 的 `subscribe` 通知断言 + Task 9 的真源注册用例。
4. 用户覆盖插件译文：`mergeLocale('en-US', {'echarts.kind.bar': ...})` 必须压过插件包 → Task 1 分层用例 + Task 5 集成用例。
5. 中文残留漏网：shell/插件里仍有硬编码中文会破坏英文界面 → Task 2 的 `check-hardcoded-zh.mjs` + Task 7/9 的扫描步骤。

---

### Task 0: 核心方案先行验证（Spike）

> **方案门禁**：本任务是实施第一步，验证 4 个关键技术假设。任一验证失败则**停止**，先修订 spec 与本计划，不进入 Task 1。

**Files:**
- Create: `packages/core/src/i18n/types.ts`（最小骨架，仅 `PluginLocaleMessages`，Task 1 在此基础上补全）
- Create: `packages/core/src/i18n/__tests__/spike-types.ts`（类型夹具，`tsc` 验证用，文件名不以 `.spec.ts` 结尾，不被 vitest 收集）
- Create: `packages/core/src/i18n/__tests__/spike.spec.ts`（vitest 验证运行时环境假设）
- Create: `scripts/spike-i18n.mjs`（`parseKeys` 与中文扫描的最小原型，Task 2 提升为正式脚本）

**Interfaces:**
- Consumes: 无（计划第一步）。
- Produces:
  - `PluginLocaleMessages<Id extends string> = { [K in \`${Id}.${string}\`]: string }`（与 Task 1 签名一致，经 tsc 验证后直接沿用）
  - `parseKeys(source): string[]` 原型（Task 2 直接沿用正则）
  - 4 个可行性结论及其实际数值，记入 spec 的「先行验证结论」小节

**验证点 1 — 模板字面量类型强制插件键前缀（最关键，失败则类型方案需重写）**

- [ ] **Step 1: 写类型夹具** `packages/core/src/i18n/__tests__/spike-types.ts`
  - 从 `../types.js` 引入 `PluginLocaleMessages`。
  - `const ok: PluginLocaleMessages<'echarts'> = { 'echarts.kind.bar': '柱状图', 'echarts.prop.axis': 'Axis' }`（必须编译通过）。
  - `// @ts-expect-error 非法前缀必须报错`，紧跟 `const bad: PluginLocaleMessages<'echarts'> = { 'other.key': 'x' }`。
  - 再写 `// @ts-expect-error Partial 也不放宽前缀`，紧跟 `const loose: Partial<PluginLocaleMessages<'echarts'>> = { foo: 'x' }`。

- [ ] **Step 2: 跑 tsc 确认结论**
  Run: `npx tsc --noEmit -p packages/core/tsconfig.json`
  Expected: PASS（两个 `@ts-expect-error` 都生效）。若报 `Unused '@ts-expect-error' directive`，说明前缀约束无效 → **停止并修订方案**。

**验证点 2 — 语言包键解析正则（失败则 Task 2 清单脚本不可靠）**

- [ ] **Step 3: 写 `parseKeys` 原型** `scripts/spike-i18n.mjs`
  - 导出 `parseKeys(source)`，正则 `/^\s{2,}(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_$][\w$]*))\s*:/gm`。
  - 内置样本：`const zh = {\n  'toolbar.save': '保存',\n  toolbarPreview: '预览',\n  // 'comment.key': '注释',\n  'nested': { 'inner.key': 'x' },\n}`。
  - 断言结果为 `['toolbar.save', 'toolbarPreview', 'nested']`：注释键与嵌套键不得混入。

- [ ] **Step 4: 跑原型确认**
  Run: `node scripts/spike-i18n.mjs --keys`
  Expected: 输出 `PASS: 3 keys`，无多余键。

**验证点 3 — 硬编码中文扫描精度（失败则 Task 7/9 的约束脚本不可用）**

- [ ] **Step 5: 在同脚本加扫描 dry-run**
  - 遍历 `packages/canvas/src/shell/**/*.ts`，跳过 `__tests__`、`.spec.ts`、以 `//` 或 `*` 开头的行、含 `t(` 的行，用 `/[\u4e00-\u9fff]/` 统计命中文件数与行数。
  - 断言命中行数落在 `100..800`（已知约 481 行），且前 10 条命中无一为纯注释行。

- [ ] **Step 6: 跑 dry-run**
  Run: `node scripts/spike-i18n.mjs --scan`
  Expected: 输出 `PASS: <n> files, <m> literal lines`。超出区间 → 调整正则后重跑；仍不达标则修订 Task 2 的扫描口径。

**验证点 4 — 跨 bundle 注册表与无 navigator 回退（失败则分层回退不可靠）**

- [ ] **Step 7: 写 `spike.spec.ts`**
  - 文件头 `// @vitest-environment node`。
  - 两个独立模块各写 `const S = Symbol.for('worm-print-platform.spike'); (globalThis as any)[S] ??= { values: [] }`，一方写入、另一方读取，断言拿到同一数组实例（验证 `Symbol.for` 跨模块共享，对应 core 既有注册表套路）。
  - 断言 `typeof navigator === 'undefined'`，记录「无 navigator 时 `getLocale()` 必须回退 zh-CN」这一实现前提（Task 1 按此实现）。

- [ ] **Step 8: 跑 vitest**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/spike.spec.ts`
  Expected: PASS。

- [ ] **Step 9: 记录结论并提交**
  - 在 `docs/superpowers/history/2026-11-20-designer-i18n/2026-11-20-designer-i18n-design.md` 末尾追加「先行验证结论」小节，写明 4 个验证点的 pass/fail 与实际数值（解析键数、扫描命中行数）。
  - 任一 FAIL → 停止，不进入 Task 1，先修订 spec/计划。
  - Run: `git add packages/core/src/i18n scripts/spike-i18n.mjs docs/superpowers/history/2026-11-20-designer-i18n/2026-11-20-designer-i18n-design.md && git commit -m "test(i18n): 核心方案先行验证"`
  - Expected: 提交成功。

---

### Task 1: core i18n 引擎与子路径导出

**Files:**
- Modify: `packages/core/src/i18n/types.ts`（在 Task 0 的 `PluginLocaleMessages` 骨架上补全其余类型）
- Create: `packages/core/src/i18n/engine.ts`
- Create: `packages/core/src/i18n/format.ts`
- Create: `packages/core/src/i18n/messages/zh-CN.ts`
- Create: `packages/core/src/i18n/messages/en-US.ts`
- Create: `packages/core/src/i18n/index.ts`
- Modify: `packages/core/tsup.config.ts`（entry 增加 `src/i18n/index.ts`）
- Modify: `packages/core/package.json`（exports 增加 `./i18n`）
- Test: `packages/core/src/i18n/__tests__/engine.spec.ts`

**Interfaces:**
- Consumes: Task 0 的先行验证结论（必须全 PASS）与 `PluginLocaleMessages` 类型骨架；core 既有 `Symbol.for` + `globalThis` 注册表套路（`src/designer/element-plugin-registry.ts:146-173`）。
- Produces（全部从 `@worm-print-platform/core/i18n` 导出）:
  - `export type Locale = string`
  - `export type Translate = (key: string, params?: Record<string, string | number>) => string`
  - `export type LocaleMessages = typeof zhCN`（键来自 zh-CN 包，值为 `string`）
  - `export type CustomLocaleMessages = Partial<LocaleMessages> & Record<string, string>`
  - `export type PluginLocaleMessages<Id extends string> = { [K in `${Id}.${string}`]: string }`
  - `export function normalizeLocale(input: unknown): string`（`en*`→`en-US`；空/非字符串→`zh-CN`；其余 trim 后原样返回，如 `ja-JP`）
  - `export function setLocale(locale: string | null): void`、`export function resetLocale(): void`、`export function getLocale(): string`（显式值优先，否则 `navigator.language`，再回退 `zh-CN`）
  - `export function t(key: string, params?: Record<string, string|number>): string`（等价 `translate(getLocale(), ...)`）
  - `export function translate(locale: string, key: string, params?: ...): string`
  - `export function createTranslator(locale: string): Translate`（locale 固定，注册表实时读取）
  - `export function registerLocale(locale: string, messages: CustomLocaleMessages): () => void`（用户层）
  - `export function mergeLocale(locale: string, messages: CustomLocaleMessages): () => void`（用户层，同键覆盖）
  - `export function registerPluginMessages(locale: string, pluginId: string, messages: Record<string,string>): () => void`（插件层，校验 `${pluginId}.` 前缀，违规抛错）
  - `export function subscribe(listener: (locale: string) => void): () => void`、`export function clearLocales(): void`（仅测试用）
  - `export function getMissingKeys(): string[]`
  - `export function formatNumber(value: number, locale?: string): string`、`export function formatDate(value: Date|number|string, locale?: string): string`（`Intl.NumberFormat`/`Intl.DateTimeFormat`）
  - `export const zhCN`、`export const enUS`

- [ ] **Step 1: 写失败测试** `packages/core/src/i18n/__tests__/engine.spec.ts`
  - `afterEach(() => { clearLocales(); resetLocale() })`。
  - `normalizeLocale`： `'en'` / `'en-GB'` → `'en-US'`；`'ja-JP'` → `'ja-JP'`；`undefined` / `''` / `123` → `'zh-CN'`。
  - `setLocale('en-US')` 后 `getLocale()` 为 `'en-US'`；`resetLocale()` 回退（测试中 stub `navigator.language` 为 `'ja-JP'` 时得 `'ja-JP'`）。
  - 内置包先放三个键：`toolbar.save`、`toolbar.preview`、`diagnostic.expressionUnexpectedEnd`。断言 `t('toolbar.save')` 在 zh-CN 得 `'保存'`、en-US 得 `'Save'`。
  - 插值：`t('diagnostic.position', { pos: 3 })` 用测试期 `registerLocale` 注入的 `{ 'diagnostic.position': 'position {pos}' }` 得 `'position 3'`。
  - 回退优先级：`registerLocale('en-US', {'toolbar.save':'Custom'})` + `registerPluginMessages('en-US','echarts',{'echarts.kind.bar':'Bar'})` 后，用户键得 `'Custom'`、插件键得 `'Bar'`、未译键 `toolbar.preview` 得内置 `'Preview'`。
  - 插件前缀校验：`registerPluginMessages('en-US','echarts',{'other.key':'x'})` 抛错且消息含 `echarts.`。
  - 缺键诊断：调用 `t('nonexistent.key')` 后 `getMissingKeys()` 含该键。
  - `subscribe`：`setLocale` 触发一次且参数为新 locale；返回的注销函数生效。
  - `createTranslator('en-US')` 在全局切到 zh-CN 后仍返回英文。
  - `formatNumber(12345.6, 'en-US')` 含 `12,345.6`，`'zh-CN'` 不含逗号分组歧义；`formatDate` 两 locale 输出不同。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/engine.spec.ts`
  Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `types.ts` / `engine.ts` / `format.ts` / 语言包 / `index.ts`**
  - 注册表状态挂 `Symbol.for('worm-print-platform.i18n.v1')`；结构 `{ explicit: string|null, layers: Map<string, Map<number, Record<string,string>>>, listeners: Set<...> }`，层号用户=0、插件=1、内置 en=2、zh=3。
  - `translate` 按层号升序找首个命中键；找不到时开发模式 `console.warn('[i18n] missing key: {key} (locale={locale})')` 并返回 zh-CN 对应值或原 key。
  - 开发模式判定：`typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production'`，避免浏览器直接访问 `process`。
  - 内置 en-US 包允许残缺：`export const enUS: Partial<LocaleMessages> = {...}`。
  - `PluginLocaleMessages` 仅用于插件包文件，不放进 `LocaleMessages`。
  - 插值用 `/\{(\w+)\}/g` 替换；缺失参数保留原占位符。

- [ ] **Step 4: 接入 tsup 与 exports**
  - `tsup.config.ts` 第一项 entry 数组末尾加 `'src/i18n/index.ts'`（产物 `dist/i18n/index.*`）。
  - `package.json` exports 在 `./client` 后加 `"./i18n": { "types": "./dist/i18n/index.d.ts", "import": "./dist/i18n/index.js", "require": "./dist/i18n/index.cjs" }`。

- [ ] **Step 5: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/engine.spec.ts`
  Expected: PASS。

- [ ] **Step 6: 提交**
  `git add packages/core/src/i18n packages/core/tsup.config.ts packages/core/package.json && git commit -m "feat(core): 新增无框架 i18n 引擎与 /i18n 子路径"`

---

### Task 2: 键名清单生成与硬编码中文扫描

**Files:**
- Create: `packages/core/scripts/gen-locale-keys.mjs`
- Create: `scripts/check-hardcoded-zh.mjs`
- Create: `packages/core/src/i18n/__tests__/locale-keys.spec.ts`
- Modify: `packages/core/package.json`（scripts 增加 `i18n:check`、`i18n:keys`，并挂到 `build`/`test`）

**Interfaces:**
- Consumes: Task 1 的 `messages/zh-CN.ts` / `en-US.ts`。
- Produces:
  - `gen-locale-keys.mjs` 导出 `parseKeys(source: string): string[]` 与 `checkParity(zhSource: string, enSource: string): { missing: string[]; extra: string[] }`；CLI：`node scripts/gen-locale-keys.mjs [--check]`，默认写 `src/i18n/locale-keys.json`，`--check` 时仅比对且不写文件，差异非空 `process.exit(1)`。
  - `check-hardcoded-zh.mjs` CLI：`node ../../scripts/check-hardcoded-zh.mjs <dir...>`；扫描指定目录下 `*.ts` 中 `text/placeholder/title/label/'…'/\`…\`` 的 CJK 字面量，跳过以 `//` 或 `*` 开头的注释行、包含 `t(` 的行、以及 `-test`/`.spec.ts`/`__tests__` 文件；命中则列文件:行号并 `process.exit(1)`。

- [ ] **Step 1: 写失败测试**
  - `parseKeys` 从 `const zh = { 'toolbar.save': '保存', 'toolbar.preview': '预览' }` 得两键。
  - `checkParity` 对 zh 两键、en 一键返回 `missing: ['toolbar.preview']`、`extra: []`；en 多一键时 `extra` 非空。
  - 真实文件 `zh-CN.ts` 与 `en-US.ts` 的 `checkParity` 结果 `missing/extra` 均为空（en 允许值缺失但键必须齐全）。
  - 读 `src/i18n/locale-keys.json`，断言数组与 `parseKeys(zhSource)` 相等。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/locale-keys.spec.ts`
  Expected: FAIL。

- [ ] **Step 3: 实现两个脚本**
  - `parseKeys` 用 `/^\s{2,}(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_$][\w$]*))\s*:/gm` 取顶层键（语言包顶层对象缩进两空格）。
  - 生成文件头写 `// 自动生成，请勿手改：由 scripts/gen-locale-keys.mjs 从语言包键派生。` + JSON 数组。
  - 扫描脚本用 CJK 正则 `/[\u4e00-\u9fff]/`，只检查含 `text:` / `placeholder:` / `title:` / `label:` / `aria-label:` 的行或独立字符串字面量行。

- [ ] **Step 4: 挂载脚本**
  - core `package.json`：`"i18n:keys": "node scripts/gen-locale-keys.mjs"`、`"i18n:check": "node scripts/gen-locale-keys.mjs --check"`；build 脚本在 tsup 前插入 `npm run i18n:keys &&`，test 脚本改为 `npm run i18n:check && vitest run`。

- [ ] **Step 5: 运行测试确认通过**
  Run: `npm run i18n:check -w @worm-print-platform/core && npm test -w @worm-print-platform/core -- src/i18n/__tests__/locale-keys.spec.ts`
  Expected: PASS。

- [ ] **Step 6: 提交**
  `git add packages/core/scripts packages/core/src/i18n/locale-keys.json packages/core/package.json scripts/check-hardcoded-zh.mjs packages/core/src/i18n/__tests__ && git commit -m "feat(i18n): 键名清单生成与硬编码中文扫描脚本"`

---

### Task 3: core 诊断文案接入 t()

**Files:**
- Modify: `packages/core/src/parser.ts`、`lexer.ts`、`evaluator.ts`、`template-parser.ts`
- Modify: `packages/core/src/render/pagination-engine.ts`、`print/tiling.ts`、`print/multi-template.ts`、`client/transport.ts`
- Modify: `packages/core/src/designer/utils/table-matrix.ts`、`designer/utils/crop-anchor.ts`（canvas 的 `store.ts` 由 Task 6 处理，不在本任务）
- Modify: `packages/core/src/i18n/messages/zh-CN.ts`、`messages/en-US.ts`
- Modify: `packages/core/src/index.ts`、`designer/index.ts`（re-export `t`/`createTranslator`/`formatNumber`/`formatDate`/`Translate`）
- Test: `packages/core/src/i18n/__tests__/diagnostics.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `t` / `formatNumber` / `zhCN` / `enUS`。
- Produces: 每个原中文文案对应一个语义键，命名规则 `diagnostic.<模块>.<语义>`、`table.<语义>`、`crop.<语义>`、`client.<语义>`；中文值必须与改动前**逐字相同**（含全角冒号、数字、单位）。

- [ ] **Step 1: 写失败测试**
  - zh-CN 默认：`validateTiling` 连续纸错误的 `issue.message` 仍为 `'连续纸不支持拼版打印，请将模板纸张改为固定纸张或关闭拼版'`；`pageLabel(2,'汇总')` 仍为 `'第 3 页「汇总」'`；`table-matrix` 的 `canMerge` 拒绝原因仍为 `'至少选择 2 个单元格'`。
  - en-US：`setLocale('en-US')` 后同一批调用返回英文断言（如 `'Continuous paper does not support tiling'` 等，由实现时确定译值；测试与语言包同批写入）。
  - 带参数：`pagination-engine` 的重复表头诊断在 en-US 下数字用 `formatNumber(..., 'en-US')` 输出；zh-CN 保留原 `toFixed(1)` 形态。
  - `parser.ts` 的 `throw new Error` 在 en-US 下 message 为英文；zh-CN 保持原文。
  - `crop-anchor.ts` 的 `CROP_SAMPLE_NOTE` 等导出常量改为 getter 函数 `cropSampleNote(): string`（保留原常量名作 zh 别名以免破坏外部导入，但内部渲染改用函数）。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/diagnostics.spec.ts`
  Expected: FAIL。

- [ ] **Step 3: 逐文件替换**
  - 每个中文字符串字面量改为 `t('键', params)`；`throw new Error` 改为 `throw new Error(t(...))`。
  - `format.ts` 的人民币大写**不改动**，仅在测试中断言其输出仍为 `'壹仟贰佰元整'` 之类原值。
  - `client/transport.ts` 仅替换面向用户的 `WormPrintError` message，不替换内部握手 `'握手失败'/'连接错误'/'连接关闭'`。

- [ ] **Step 4: 补齐语言包并通过清单校验**
  Run: `npm run i18n:check -w @worm-print-platform/core && npm test -w @worm-print-platform/core -- src/i18n/__tests__/diagnostics.spec.ts`
  Expected: PASS；zh-CN 值逐字不变。

- [ ] **Step 5: 跑 core 全量测试确认无回归**
  Run: `npm test -w @worm-print-platform/core`
  Expected: PASS。

- [ ] **Step 6: 提交**
  `git commit -am "feat(core): 诊断与校验文案接入 i18n"`

---

### Task 4: 格式化边界（本地化数字与 documentLang）

**Files:**
- Modify: `packages/core/src/designer/utils/expression-eval.ts`（`toLocaleString('zh-CN')`）
- Modify: `packages/core/src/render/html-generator.ts`（`GenerateOptions` 增 `documentLang?: string`；154、207 行两处 `<html lang>`）
- Test: `packages/core/src/i18n/__tests__/format-locale.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `formatNumber`、`formatDate`、`getLocale`。
- Produces: `GenerateOptions.documentLang?: string`，默认 `'zh-CN'`；`formatTimestamp` 等现有 API 不变。

- [ ] **Step 1: 写失败测试**
  - `generateHtml(..., { documentLang: 'en-US' })` 两处 HTML 均含 `<html lang="en-US">`；不传时仍为 `<html lang="zh-CN">`。
  - `evaluateTemplate` 的 FORMAT 在 en-US 下千分位分组与 zh-CN 不同；zh-CN 保持 `'1,234.5'` 原形态。
  - `formatCNY` 输出不随 locale 变化（英文环境下仍为中文大写）。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/format-locale.spec.ts`

- [ ] **Step 3: 实现**
  - `expression-eval.ts` 的 `toLocaleString('zh-CN', ...)` 改为 `formatNumber(value, getLocale())`，对齐原有 style 选项。
  - `html-generator.ts` 两处模板串改为 `<html lang="${opts.documentLang ?? 'zh-CN'}">`，并把 `documentLang` 加入 `GenerateOptions` 与解构默认值。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/format-locale.spec.ts && npm test -w @worm-print-platform/core`
  Expected: PASS。

- [ ] **Step 5: 提交**
  `git commit -am "feat(core): 数字格式化跟随 locale 并新增 documentLang"`

---

### Task 5: plugin-kit 插件语言包合并与表达式编辑器

**Files:**
- Modify: `packages/plugin-kit/src/types.ts`（`ElementUI` 增 `i18nId?` / `locales?`）
- Modify: `packages/plugin-kit/src/registry.ts`（注册/注销时联动 core 引擎）
- Modify: `packages/plugin-kit/src/expression-editor.ts`、`color-picker.ts`（中文走 t）
- Modify: `packages/plugin-kit/src/index.ts`（re-export `Translate` 类型与 `getMissingKeys`）
- Modify: `packages/plugin-kit/package.json`（tsup `external` 增 `@worm-print-platform/core/i18n`）
- Modify: `packages/core/src/i18n/messages/zh-CN.ts`、`messages/en-US.ts`（plugin-kit 键）
- Test: `packages/plugin-kit/src/__tests__/i18n.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `registerPluginMessages`、`createTranslator`、`Translate`。
- Produces:
  - `ElementUI.i18nId?: string`、`ElementUI.locales?: Record<string, Record<string,string>>`
  - `ElementUICanvasContext.t?: Translate`、`ElementUIPropertyContext.t?: Translate`（缺省用全局 `t`，由 canvas 注入实例 translator）
  - `ExpressionEditorOptions.t?: Translate`（缺省用全局 `t`）
  - `registerElementUI` 注册成功后对所有 locale 调 `registerPluginMessages(locale, i18nId ?? types[0], messages)`；注销句柄同时注销语言包；`subscribe` 通知宿主重渲染。

- [ ] **Step 1: 写失败测试**
  - `defineElementUI({ types:['foo'], renderCanvas:()=>'', locales:{'en-US':{'foo.label':'Foo'}}, i18nId:'foo' })` 注册后 `t('foo.label')` 在 en-US 为 `'Foo'`。
  - 缺 `i18nId` 时前缀取 `types[0]`，键 `'foo.label'` 合法，键 `'bar.label'` 抛错。
  - 注销句柄调用后 en-US 下 `foo.label` 回退 zh-CN 源文本。
  - 订阅者在注册与注销时各被通知一次。
  - `renderExpressionEditor({..., t: createTranslator('en-US')})` 的「字段」页签名与 placeholder 为英文（具体断言值由 Task 7 语言包确定）。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/plugin-kit -- src/__tests__/i18n.spec.ts`

- [ ] **Step 3: 实现**
  - `registry.ts` 的 `registerElementUI` 在写入 `s.entries` 前先注册语言包，并记录 `disposeLocales`；注销闭包里先注销语言包再 `notify()`。
  - `assertElementUI` 增加：`locales` 为对象且每个值为对象；存在时校验键前缀，违规抛 `registerElementUI: 语言包键必须以 "{id}." 开头`。
  - `expression-editor.ts` 的 `TABS` / `PLACEHOLDER` / `FUNC_GROUPS` / 帮助卡与按钮文案改为读取 `t('expression.*')`；保留 `FnItem.name` 等程序标识符不翻译。
  - `color-picker.ts` 的三条校验文案同样接入。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/plugin-kit && npm run i18n:check -w @worm-print-platform/core`
  Expected: PASS。

- [ ] **Step 5: 提交**
  `git commit -am "feat(plugin-kit): 插件语言包注册与表达式编辑器国际化"`

---

### Task 6: 宿主契约与设计器元素的语言通道

**Files:**
- Modify: `packages/canvas/src/host-contract.ts`（版本、attributes、properties、methods、property names）
- Modify: `packages/canvas/src/print-designer.ts`（setter/getter、attributeChangedCallback、ctx、订阅、save 弹窗）
- Modify: `packages/canvas/src/shell/controls.ts`（`ShellCtx.t`）
- Modify: `packages/canvas/src/core/store.ts`（`TILING_SINGLE_PAGE_TIP` 改为 t）
- Modify: `packages/canvas/src/vue3/PrintDesigner.ts`（props / syncAll / watch）
- Modify: `packages/canvas/src/__tests__/host-contract.spec.ts`
- Test: `packages/canvas/src/__tests__/i18n.spec.ts`

**Interfaces:**
- Consumes: Task 1 `createTranslator/getLocale/setLocale/subscribe/CustomLocaleMessages/Translate`；Task 5 `ExpressionEditorOptions.t`。
- Produces:
  - `<print-designer lang="en-US">` attribute ↔ `element.lang` property ↔ `element.setLocale('en-US')`。
  - `element.messages: CustomLocaleMessages` property（对象注入，无 attribute）。
  - `ShellCtx.t: Translate`；`ctx.t` 由 `createTranslator(effectiveLocale)` 生成，effectiveLocale = 实例 lang ?? core `getLocale()`。
  - `subscribe` 收到全局 locale 变化时实例重绘（仅当实例未显式设置 lang）。
  - 契约版本 `'1.4.0'`；`PRINT_DESIGNER_ATTRIBUTES` 加 `'lang'`；`PRINT_DESIGNER_PROPERTY_NAMES` 加 `'lang','messages'`；`PRINT_DESIGNER_METHODS` 加 `'setLocale'`；`PrintDesignerProperties` 加 `lang?: string`、`messages?: CustomLocaleMessages`。

- [ ] **Step 1: 写失败测试** `packages/canvas/src/__tests__/i18n.spec.ts`
  - 沿用 `toolbar-visibility.spec.ts:24-32` 的 `mount()`（含 `await frame()` 等 rAF）。
  - 挂载 `lang="en-US"` 后 `.designer-toolbar` 的按钮文本为英文（如 `'Save'`，具体值由 Task 7 语言包定）；未传 lang 时仍为 `'保存'`。
  - 挂载后执行 `el.setLocale('zh-CN')`，等一帧后按钮回中文；同时断言 `el.store` 内元素数量与选区不变。
  - `el.messages = { 'toolbar.save': 'Store' }` 后按钮文本为 `'Store'`（用户层覆盖内置）。
  - core 全局 `setLocale('en-US')` 后，已挂载且**未设 lang** 的实例切英文；设了 lang 的实例不受影响。
  - `host-contract.spec.ts` 断言 `version === '1.4.0'`、attributes 含 `'lang'`、property names 含 `'lang','messages'`、methods 含 `'setLocale'`。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/canvas -- src/__tests__/i18n.spec.ts`
  Expected: FAIL。

- [ ] **Step 3: 实现契约与元素**
  - `print-designer.ts` 新增字段 `private _lang: string | undefined`、`private disposeMessages: (() => void) | null`、`private unsubI18n: (() => void) | null`。
  - `set lang(v)`：`this._lang = v ? normalizeLocale(v) : undefined` → `repaint()`；`get lang()` 返回 `this._lang ?? getLocale()`。
  - `set messages(v)`：先调用旧 dispose，再 `this.disposeMessages = registerLocale(getLocale(), v)` → `repaint()`。
  - `attributeChangedCallback` 增 `if (name === 'lang') { this._lang = value ? normalizeLocale(value) : undefined; this.repaint(); return }`，放在 `if (!value) return` 之前。
  - `get ctx()`（718-737）增 `t: createTranslator(this.lang)`；`syncExpression()` 的选项对象增 `t: this.ctx.t`。
  - `connectedCallback` 订阅 `subscribe(locale => { if (!this._lang) this.repaint() })`，`disconnectedCallback` 注销；`save()`（553/561/565）改 `this.ctx.t(...)`。
  - `store.ts` 的 `TILING_SINGLE_PAGE_TIP` 保留为 zh 常量，新增 `tilingSinglePageTip(): string` 返回 `t('store.tilingSinglePage')`，alert 处改用函数。
  - `vue3/PrintDesigner.ts`：props 增 `lang?: string`、`messages?: CustomLocaleMessages`；`syncAll()` 增 `if (props.lang !== undefined) el.lang = props.lang`、`if (props.messages !== undefined) el.messages = props.messages`；watch 组各加一条。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/canvas -- src/__tests__/i18n.spec.ts src/__tests__/host-contract.spec.ts src/vue3/__tests__/vue3-compat.spec.ts`
  Expected: PASS。

- [ ] **Step 5: 提交**
  `git commit -am "feat(canvas): 设计器元素支持 lang/messages 与运行时切换"`

---

### Task 7: canvas shell 文案语义化（约 481 行）

**Files:**
- Modify: `packages/canvas/src/shell/{toolbar,toolbar-overflow,format-bar,panels,property-panel,table-props,page-extras,table,watermark,canvas,binding,controls,font-select,elements,crop-anchor,property-search,help-modal,flow-list,code,prop-group,plugin-ui}.ts`
- Modify: `packages/canvas/src/core/element-definitions.ts`
- Modify: `packages/core/src/i18n/messages/zh-CN.ts`、`packages/core/src/i18n/messages/en-US.ts`（canvas 文案键统一加在 core 内置包）
- Test: `packages/canvas/src/shell/__tests__/i18n-shell.spec.ts`

**Interfaces:**
- Consumes: Task 6 的 `ctx.t`。
- Produces: 键名按模块前缀：`toolbar.*` / `format.*` / `panel.*` / `property.*` / `table.*` / `page.*` / `watermark.*` / `canvas.*` / `binding.*` / `control.*` / `font.*` / `element.*` / `crop.*` / `search.*` / `help.*` / `code.*` / `plugin.*`；中文值与改动前逐字相同（含 emoji、括号、Ctrl/⌘ 提示）。

- [ ] **Step 1: 写失败测试**
  - 挂载 `lang="en-US"`，断言工具栏 `'Save'/'Preview'/'Help'`、素材台 `'Assets'/'Fields'/'Layers'`、属性台分组 `'Position & Size'`、状态栏 `'Horizontal'/'Vertical'` 为英文。
  - 切回 zh-CN，断言同样位置逐字恢复中文（沿用现有测试里的中文断言文本）。
  - `scanForCjk` 调用 `scripts/check-hardcoded-zh.mjs` 对 `packages/canvas/src/shell` 与 `packages/canvas/src/core/element-definitions.ts`，退出码 0（注释行允许中文）。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/canvas -- src/shell/__tests__/i18n-shell.spec.ts`

- [ ] **Step 3: 逐文件替换**
  - 所有 `text:` / `placeholder:` / `title:` / `aria-label:` / `data-tip:` 的中文改为 `ctx.t('键')`；含插值的改为 `ctx.t('键', { x })`。
  - `help-modal.ts` 的 `'帮助文档'/'关闭'` 改 `opts.t(...)`（需给 `HelpModalOptions` 加 `t: Translate` 与 `locale?: string`，由 Task 8 一起完成）。
  - `toolbar.ts:17` 的 `ctx.isEdit ? '编辑模板' : '新建模板'` 改 `ctx.t(ctx.isEdit ? 'toolbar.editTemplate' : 'toolbar.newTemplate')`。
  - 插件渲染上下文补 `t`：`property-panel.ts:561` 的 `renderProperty!({...})` 与 `elements.ts:271` 的 `renderCanvas({...})` 参数对象各加 `t: ctx.t`，使插件能用 `ctx.t('echarts.*')`。
  - 不翻译程序标识符、CSS 类名、`data-test`、元素类型名、emoji 本身。

- [ ] **Step 4: 补齐两份语言包并通过扫描与清单校验**
  Run: `node scripts/check-hardcoded-zh.mjs packages/canvas/src/shell packages/canvas/src/core/element-definitions.ts && npm run i18n:check -w @worm-print-platform/core`
  Expected: 退出码 0。

- [ ] **Step 5: 运行 canvas 全量测试**
  Run: `npm test -w @worm-print-platform/canvas`
  Expected: PASS（既有中文断言在默认 zh-CN 下仍成立）。

- [ ] **Step 6: 提交**
  `git commit -am "feat(canvas): 设计器 shell 文案语义化并接入英文译文"`

---

### Task 8: 帮助文档按语言拆分

**Files:**
- Create: `packages/canvas/src/shell/help-content/zh-CN/{getting-started,features,advanced-settings,shortcuts,faq,changelog}.ts`（由现有 6 文件移动）
- Create: `packages/canvas/src/shell/help-content/en-US/{getting-started,features,advanced-settings,shortcuts,faq,changelog}.ts`（首版英文）
- Modify: `packages/canvas/src/shell/help-content/index.ts`（导出 `getHelpSections(locale: string): HelpSection[]`，保留 `helpSections` 作 zh-CN 别名）
- Modify: `packages/canvas/src/shell/help-modal.ts`（`HelpModalOptions` 加 `t: Translate`、`locale?: string`；切页时取对应语言内容）
- Modify: `packages/canvas/src/print-designer.ts`（`syncHelp()` 642-655 透传 `t`/`locale`）
- Test: `packages/canvas/src/shell/__tests__/help-i18n.spec.ts`

**Interfaces:**
- Consumes: Task 6 `ctx.t`；Task 7 `HelpModalOptions.t`。
- Produces: `getHelpSections(locale)` 返回 6 个 `HelpSection`（`id` 不变，`title/content` 按 locale）；未知 locale 回退 zh-CN。

- [ ] **Step 1: 写失败测试**
  - `getHelpSections('zh-CN')` 的六项 `id` 与现有完全一致、`title` 为原中文；`getHelpSections('en-US')` 的 `id` 相同、`title` 为英文、`content` 含英文且无 CJK。
  - 挂载 `lang="en-US"` 后打开帮助弹窗，6 个页签为英文、正文 HTML 无 CJK；`'帮助文档'/'关闭'` 为英文。
  - `getHelpSections('ja-JP')` 回退中文。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/canvas -- src/shell/__tests__/help-i18n.spec.ts`

- [ ] **Step 3: 实现**
  - 原 6 文件整体移动到 `zh-CN/`，内容不改；新建 `en-US/` 同名文件，保留 id 与 HTML 结构、逐段翻译正文。
  - `index.ts` 同时导出两份数组与 `getHelpSections`（内部用 `locale.startsWith('en')` 选 en-US，其余 zh-CN）。
  - `help-modal.ts` 的 `switchTab()` 用 `getHelpSections(opts.locale)` 找内容；页签标题用该数组；窗口标题/关闭按钮用 `opts.t`。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/canvas -- src/shell/__tests__/help-i18n.spec.ts src/shell/__tests__/help-modal.spec.ts && npm test -w @worm-print-platform/canvas`
  Expected: PASS。

- [ ] **Step 5: 提交**
  `git commit -am "feat(canvas): 帮助文档按语言拆分并提供英文版"`

---

### Task 9: echarts 插件语言包与面板国际化

**Files:**
- Create: `marketplace/plugins/echarts/src/i18n/zh-CN.ts`、`en-US.ts`（`PluginLocaleMessages<'echarts'>`）
- Create: `marketplace/plugins/echarts/src/__tests__/i18n.spec.ts`
- Modify: `marketplace/plugins/echarts/src/{ui,kinds,label,plugin}.ts`
- Modify: `marketplace/plugins/echarts/src/__tests__/ui.test.ts`（仅补英文用例，原中文断言保留）
- Modify: `marketplace/plugins/echarts/package.json`（若需把 i18n 文件打进 dist，确认 tsup entry 覆盖）

**Interfaces:**
- Consumes: Task 1 `PluginLocaleMessages`；Task 5 `ElementUI.locales/i18nId`。
- Produces: `CHART_ELEMENT_UI` 增 `i18nId: 'echarts'`、`locales: { 'zh-CN': echartsZhCN, 'en-US': echartsEnUS }`；所有 `echarts.*` 键。

- [ ] **Step 1: 写失败测试**
  - `CHART_ELEMENT_UI.i18nId === 'echarts'`，`locales` 两包键集合一致且全部以 `echarts.` 开头。
  - `setLocale('en-US')` 后 `renderProperty('barChart', ...)` 的 `.pd-label` 文本为英文（如 `'Data source'/'Category field'`）；`setLocale('zh-CN')` 后恢复原中文断言。
  - 伪造一个键 `'bad.key'` 的插件 UI 注册应抛错（在 plugin-kit 测试中已覆盖，此处只验真源包合规）。
  - `CHART_KIND_DEFINITIONS` 的 `id`/`type` 不变；`label` 作为 zh 源保留，新增 `labelKey`/`notesKey` 字段。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/plugin-echarts -- src/__tests__/i18n.spec.ts`

- [ ] **Step 3: 实现**
  - `kinds.ts`：每项加 `labelKey: 'echarts.kind.<type>'`、`notesKey: 'echarts.notes.<type>'`；`label`/`notes` 原中文值保留供 AI 提示与非 UI 消费。
  - `ui.ts`：`group: '图表'` 改 `t('echarts.group')`；`SEARCH_KEYWORDS` 保持中文（搜索需同时匹配中英文，改为中英混合数组）；`PANEL_HINT` 与所有 `el(..., '中文')` 改 `t('echarts.*')`；`getChartKindDefinition(type)?.label` 改为 `ctx.t(def.labelKey)`。
  - `label.ts` 的 `LABEL_PRESETS[].label` / `LABEL_POSITIONS[].label` 加对应 key 字段，UI 渲染处用 `ctx.t(key)`；程序值（`formatter`/`position`）不变。
  - `plugin.ts` 的 `CHART_OPTION_META.label` 仅用于描述符，保留中文，新增 `labelKey`。
  - `i18n/zh-CN.ts` 的中文值逐字照抄原文案。

- [ ] **Step 4: 运行测试与镜像同步**
  Run: `npm run build -w @worm-print-platform/plugin-echarts && npm test -w @worm-print-platform/plugin-echarts && npm test -w @worm-print-platform/echarts`
  Expected: PASS；`sync-compat.mjs` 已把新 dist 同步到 `packages/echarts`。

- [ ] **Step 5: 提交**
  `git commit -am "feat(echarts): 插件语言包注册与属性面板国际化"`

---

### Task 10: render 服务与桌面客户端的全局 locale

**Files:**
- Modify: `services/render/src/server.ts`（启动读 env、`validatePrintData` 文案接入 t）
- Modify: `clients/client/src/main/index.ts`（启动时 `setLocale(normalizeLocale(app.getLocale()))`）
- Modify: `clients/client/src/main/request-validation.ts`（与 core 重复的中文校验文案改 t）
- Modify: `packages/core/src/i18n/messages/{zh-CN,en-US}.ts`（`service.*` 键）
- Test: `services/render/src/i18n.spec.ts`、`clients/client/src/main/request-validation.test.ts`（追加用例）

**Interfaces:**
- Consumes: Task 1 `setLocale/normalizeLocale/t`；Task 3 的 `diagnostic.*` 键。
- Produces: render 服务启动读取 `process.env.WORM_PRINT_LOCALE`（默认 `'zh-CN'`）；client 主进程用 Electron `app.getLocale()`；浏览器环境仍由 `getLocale()` 自动探测。

- [ ] **Step 1: 写失败测试**
  - render：`setLocale('en-US')` 后 `validatePrintData([])` 返回英文；zh-CN 时仍为 `'批量打印数据必须是非空对象数组'`。
  - client：`request-validation` 的重复文案在 en-US 下为英文、zh-CN 下逐字不变。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test -w @worm-print-platform/render && npm test -w @worm-print-platform/client -- src/main/request-validation.test.ts`
  Expected: FAIL。

- [ ] **Step 3: 实现**
  - `server.ts` 顶部 `setLocale(normalizeLocale(process.env.WORM_PRINT_LOCALE ?? 'zh-CN'))`；三条本地校验文案改 `t('service.render.*')`。
  - `clients/client/src/main/index.ts` 在 app ready 前 `setLocale(normalizeLocale(app.getLocale()))`。
  - `request-validation.ts` 复用 core 的 `t()` 与同一批 `diagnostic.*` 键，删除本地重复中文字面量。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm run test -w @worm-print-platform/render && npm test -w @worm-print-platform/client`
  Expected: PASS。

- [ ] **Step 5: 提交**
  `git commit -am "feat(render,client): 全局 locale 接入与重复诊断文案统一"`

---

### Task 11: 用户/插件文档与整体验收

**Files:**
- Create: `docs/i18n.md`
- Modify: `packages/canvas/README.md`（链接到 `docs/i18n.md`）
- Test: `packages/core/src/i18n/__tests__/docs.spec.ts`（校验文档存在且包含关键 API 名）

**Interfaces:**
- Consumes: Task 1-10 的全部 API 与键名清单。
- Produces: 文档覆盖：内置 locale、宿主 `lang`/`messages` 用法、自定义语言文件示例（TS/JSON）、键名清单位置、插件 `i18nId`/`locales` 写法、覆盖插件译文、缺键调试、`documentLang` 与人民币大写不变的说明。

- [ ] **Step 1: 写失败测试**
  - 断言 `docs/i18n.md` 存在且文本含 `registerLocale`、`mergeLocale`、`PluginLocaleMessages`、`lang`、`messages`、`i18nId`、`documentLang`、`locale-keys.json`。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/docs.spec.ts`

- [ ] **Step 3: 写文档并链接**
  - 按 Interfaces 列表写 `docs/i18n.md`；`packages/canvas/README.md` 增加链接。
  - 文档示例中的键名必须与 `locale-keys.json` 实际存在的键一致。

- [ ] **Step 4: 运行测试确认通过**
  Run: `npm test -w @worm-print-platform/core -- src/i18n/__tests__/docs.spec.ts`

- [ ] **Step 5: 全仓验收**
  Run: `npm run build && npm test`
  Expected: PASS；`git diff --check` 无空白错误。

- [ ] **Step 6: 提交**
  `git commit -am "docs: 补充设计器国际化使用与插件接入指南"`

