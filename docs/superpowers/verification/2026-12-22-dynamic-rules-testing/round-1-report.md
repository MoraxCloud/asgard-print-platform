# Round 1 报告：规则引擎既有测试基线回归

- 执行时间：2026-12-22 22:37–22:39（本地）
- 仓库：`/Users/worm/worm/worm-print-platform`
- 分支/提交：`master` @ `02a709f`（!2 基于主线重构声明式逻辑引擎）
- 环境：macOS（darwin），Node/npm 由工作区自带依赖运行，未执行 `npm install`

## 1. 命令与结果

| # | 命令 | 退出码 | 通过 | 失败 | 跳过 | 耗时（real） |
| - | ---- | ------ | ---- | ---- | ---- | ------------ |
| 1 | `npm run test:dynamic-rules` | 0 | 7 | 0 | 0 | 16.44s |
| 2 | `npm test -w @worm-print-platform/core -- src/render/dynamic-rules-engine.test.ts` | 0 | 10 | 0 | 0 | 2.05s |
| 3 | `npm test -w @worm-print-platform/contract -- src/__tests__/dynamic-rules.test.ts` | 0 | 7 | 0 | 0 | 1.68s |
| 4 | `npm test -w @worm-print-platform/canvas -- src/shell/__tests__/rule-defaults.spec.ts src/shell/__tests__/dynamic-editor.spec.ts` | 0 | 15 | 0 | 0 | 9.37s |

合计 39 个用例（7 个 HTML 实测检查 + 10 + 7 + 15），全部通过，无跳过。

### 逐条关键输出

1. `npm run test:dynamic-rules`（`node demos/dynamic-rules/tests/run.mjs`）
   - 输出：`动态规则 HTML 实测：7/7 PASS`
   - 内部流程：spawn `npm run dev:dynamic-rules`（Vite，127.0.0.1:4173）→ Playwright Chromium 依次打开 `a-declarative.html`、`b-styler.html`、`c-page-controller.html`、`e-host-preprocess.html`，断言页数、徽章存在/颜色/字号、探针位置、可见行数、隐藏行文本，并对 scheme a 做取消勾选后的联动断言。
2. core：先跑 `i18n:check`（`[gen-locale-keys] 校验通过：1165 个键（含 constants/propertyTips 三语 parity）`），随后 `vitest run src/render/dynamic-rules-engine.test.ts`
   - `✓ src/render/dynamic-rules-engine.test.ts (10 tests) 26ms`，Vitest Duration 905ms。
3. contract：`✓ src/__tests__/dynamic-rules.test.ts (7 tests) 82ms`，Duration 895ms。
4. canvas：`pretest` 先跑 `typecheck`（`npm run styles && tsc -p tsconfig.json --noEmit`），test 脚本又跑一次 `styles` 后才 `vitest run`
   - `✓ src/shell/__tests__/rule-defaults.spec.ts (8 tests) 204ms`
   - `✓ src/shell/__tests__/dynamic-editor.spec.ts (7 tests) 238ms`
   - Vitest Duration 1.93s；`real 9.37s` 主要花在两次派生脚本（样式/图标/版本）与 tsc 上。

## 2. 失败详情

无。四条命令均退出码 0，无失败、无跳过用例。

## 3. 不稳定或警告

- **npm 配置弃用警告**（每条命令都出现，非测试问题）：
  - `npm warn Unknown project config "playwright_skip_browser_download". This will stop working in the next major version of npm.`
  - 嵌套执行时还有 `npm warn Unknown env config "playwright-skip-browser-download".`
  - 来源是仓库 `.npmrc` 里的下划线写法与 npm 的环境变量映射；建议后续统一为 npm 认可的配置名或移除。
- **canvas 的 Node ExperimentalWarning**（出现两次）：
  - `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.`
  - 来自 Node 内置 `localStorage` 在测试环境中的使用，不影响 15 个用例通过。
- **工作区副作用（本轮唯一实质问题）**：命令 1 会重写被 Git 跟踪的产物：
  - ` M demos/dynamic-rules/test-results/browser-a-hidden.pdf`（二进制，35083 → 35083 字节，仅内容元数据变化）
  - ` M demos/dynamic-rules/test-results/results.json`（唯一差异：`generatedAt` 从 `2026-12-08T01:09:18.826Z` 变为 `2026-12-22T14:37:35.727Z`）
  - 执行前 `git status --porcelain` 为空；执行后出现上述两处修改。我已用 `git checkout -- demos/dynamic-rules/test-results/` 复原，复原后再次确认 `git status --porcelain` 为空。未改源码、未提交、未推送、未安装依赖。
- 未观察到 flaky：每条命令仅跑一次，均为一次通过；耗时稳定（无可比重复运行）。

## 4. 单人使用观察（每条附证据）

1. **没有覆盖全部规则引擎测试的聚合入口。**
   - 证据：根 `package.json` 中 `test:dynamic-rules` 只是 `node demos/dynamic-rules/tests/run.mjs`（7 个 HTML 实测），不包含 core/contract/canvas 的 vitest 套件。
   - 证据：`ls ...` 检索到至少 10 个规则相关测试文件（core：`dynamic-rules-engine.test.ts`、`dynamic-rules.test.ts`、`dynamic-rules.business.test.ts`、`data-binder.dynamic.test.ts`、`dynamic-layout.test.ts`、`html-generator.dynamic.test.ts`；contract：`dynamic-rules.test.ts`、`kinds-dynamic.test.ts`；canvas：`rule-defaults.spec.ts`、`dynamic-editor.spec.ts`），本轮只覆盖其中 4 个。
   - 缺的开关：类似 `test:dynamic-rules:all` 的脚本，或支持按关键词过滤的统一入口（例如 `npm test -- --filter dynamic-rules` 语义）。目前 `npm test` 会串行跑完 16 个 workspace，粒度太粗。

2. **必须记住多个 `-w` 包名和「相对包根」的路径。**
   - 证据：命令 2–4 的路径是 `src/render/...`、`src/__tests__/...`、`src/shell/__tests__/...`，相对的是各包目录而不是仓库根；从仓库根直接写全路径会失败。单人使用时容易在 `-w` 包名与路径之间来回试错。

3. **i18n 检查夹在 core 的测试命令里。**
   - 证据：core 的 `test` 脚本是 `npm run i18n:check && vitest run ...`，所以任何 core 单测都会先扫 1165 个键的三语 parity。它和规则引擎无关，却占输出、增加耗时；一旦语言包出问题，看起来会像「规则引擎测试失败」。

4. **demos harness 与 vitest 是两套体系，前置条件不同。**
   - 证据：`demos/dynamic-rules/tests/run.mjs` 依赖 Playwright + Vite dev server（端口 4173），并 spawn `npm run dev:dynamic-rules`（该命令的 `predev` 会先 build core）；macOS 下默认使用系统 Chrome，否则需 `PLAYWRIGHT_CHROME_PATH`。其余三包是 vitest。单人使用时要同时理解「浏览器实测」和「单元测试」两种失败模式。

5. **测试命令会写派生文件/产物，跑完 `git status` 不干净。**
   - 证据：见第 3 节，命令 1 重写 `demos/dynamic-rules/test-results/` 下两个被跟踪文件；命令 4 每次都重新生成 `src/dark-theme-tokens.ts`、`src/styles/designer.css`、`src/core/icons.ts`、`src/version.ts`（本次内容无 diff，但会重复执行两次，约多花 7 秒）。

6. **失败信息与文档可达性：本轮无法充分评价。**
   - 证据：全部通过，没有真实失败样本。从代码看，HTML 实测失败时会抛出包含 `url/ready/error` 的诊断 JSON 与 Vite 日志尾部（`run.mjs` 的 `waitReady`），信息尚可；vitest 失败自然是 `文件:行号 + 断言`。
   - 文档：`docs/guide/12-logic-engine.md` 确实存在于规范路径，按 `docs/guide/NN-*.md` 命名即可找到；但测试输出与包 README 没有指向它，出问题时要靠记忆搜索。建议在 core 规则模块或 README 里加一行文档链接。

7. **依赖链较重：** canvas 单测的前置 `typecheck` 要求样式派生与 tsc 全部通过，规则相关的两个 spec 因此被整个 canvas 的类型检查「绑定」；单人只想跑规则 UI 测试时也要承担全部外壳类型检查的成本。

## 5. 结论

基线可接受：4 条命令 39 个用例全部通过、无跳过、无可疑 flaky；但需注意 `test:dynamic-rules` 会改写被跟踪的测试产物，且目前没有一键跑全规则引擎测试的聚合入口。
