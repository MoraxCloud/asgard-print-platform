# 示例 Demo 可分享的模板地址 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 四个示例宿主（vue3 / vue2 / react / jquery）在 URL 路径末段带上示例 id，复制地址即可直达该模板；GitHub Pages 上返回 200。

**Architecture:** 新增一个纯函数 URL 辅助模块（vue3 为源，经 `samples:demos` 同步到另外三宿主）：从 `location.pathname` 解析 id、按当前 base 拼出 `<base><id>/` 并 `replaceState` 回写。构建期为每个示例生成 `<id>/index.html` 入口（vite 三宿主在 `dist` 下复制；jquery 在 Pages 组装目录生成并重写相对路径），本地 jQuery dev server 对缺失的尾斜杠路径回退 `index.html`。

**Tech Stack:** 原生 ESM（无框架依赖）、Vue 3 / Vue 2 / React 18 / jQuery 宿主、Vite 构建、GitHub Actions Pages。

**Spec:** `docs/superpowers/history/2026-12-08-demo-shareable-template-url/2026-12-08-demo-shareable-template-url-design.md`

## Global Constraints

- 只改 `demos/` 下四个示例宿主与 `.github/workflows/deploy-pages.yml`、`demos/README.md`；不碰 `print-demo`、不碰 `packages/`。
- 示例库唯一源仍是 `demos/apps/vue3/src/templates.js`；新增共享模块同样以 vue3 为源，同步脚本只做覆盖 + MD5 一致性校验。
- 旧链接（根路径、`?auto=1`、`?loop=1`）行为不变。
- 路径 id 不合法时静默回退首个示例，不报错、不弹窗。
- 提交信息用简体中文；单次写入文件不超过 500 行。

## Review Focus

- 直接访问 `<base>/<id>/`（含尾斜杠）与不带尾斜杠两种形式都要命中同一示例。
- 示例 id 与路径末段重名以外的普通路径（如根路径、宿主目录名）不能被误判成 id。
- `?auto=1` 演示期间地址跟随切换，停止演示后回退到快照对应示例的地址，不留错 id。
- 带 Pages 前缀的 base（`/worm-print-platform/canvas/vue3/`）下替换 id 不能吞掉 base。
- jQuery 生成的入口里 `./vendor`、`./src` 必须改写成 `../`，否则线上 404。

---

### Task 1: 共享 URL 辅助模块与单元测试

**Files:**
- Create: `demos/apps/vue3/src/sample-url.js`
- Test: `demos/apps/vue3/src/sample-url.test.mjs`

**Interfaces:**
- Produces: `sampleIdFromPath(pathname: string, ids: string[]): string | null`；`buildSampleUrl(pathname: string, id: string, ids: string[]): string`；`syncSampleUrl(id: string, ids: string[]): void`

- [ ] **Step 1: 写失败测试**

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleIdFromPath, buildSampleUrl } from './sample-url.js'

const IDS = ['purchase-receipt', 'weight-label']

test('根路径不命中原生 id', () => {
  assert.equal(sampleIdFromPath('/', IDS), null)
  assert.equal(sampleIdFromPath('/worm-print-platform/canvas/vue3/', IDS), null)
})
test('尾斜杠与不带尾斜杠都命中', () => {
  assert.equal(sampleIdFromPath('/purchase-receipt/', IDS), 'purchase-receipt')
  assert.equal(sampleIdFromPath('/canvas/vue3/weight-label', IDS), 'weight-label')
})
test('URL 编码的 id 能命中', () => {
  assert.equal(sampleIdFromPath('/%E8%B4%AD%E4%B9%B0/', ['购买']), '购买')
})
test('未命中返回 null', () => {
  assert.equal(sampleIdFromPath('/canvas/vue3/unknown/', IDS), null)
})
test('根路径拼出 id 子路径', () => {
  assert.equal(buildSampleUrl('/', 'purchase-receipt', IDS), '/purchase-receipt/')
  assert.equal(buildSampleUrl('/canvas/vue3/', 'weight-label', IDS), '/canvas/vue3/weight-label/')
})
test('已有 id 时替换而不是叠加', () => {
  assert.equal(buildSampleUrl('/canvas/vue3/purchase-receipt/', 'weight-label', IDS), '/canvas/vue3/weight-label/')
  assert.equal(buildSampleUrl('/purchase-receipt/', 'weight-label', IDS), '/weight-label/')
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test demos/apps/vue3/src/sample-url.test.mjs`
Expected: FAIL，`Cannot find module ... sample-url.js`

- [ ] **Step 3: 实现模块**

`sampleIdFromPath`：去掉查询串与 hash 后按 `/` 切段，取最后一个非空段并 `decodeURIComponent`，命中 `ids` 才返回。
`buildSampleUrl`：拆段；若末段命中 `ids` 就替换，否则 append；结果以 `/` 开头且以 `/` 结尾，保留原有前导路径（base）。
`syncSampleUrl`：浏览器薄封装，用 `history.replaceState(null, '', buildSampleUrl(location.pathname, id, ids) + location.search + location.hash)`。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --test demos/apps/vue3/src/sample-url.test.mjs`
Expected: PASS，6 个测试全绿

- [ ] **Step 5: 提交**

```bash
git add demos/apps/vue3/src/sample-url.js demos/apps/vue3/src/sample-url.test.mjs
git commit -m "feat(demos): 新增示例模板地址解析模块与测试"
```

---

### Task 2: 同步脚本扩展到辅助模块

**Files:**
- Modify: `demos/scripts/sync-demo-samples.mjs`

**Interfaces:**
- Consumes: Task 1 的 `demos/apps/vue3/src/sample-url.js`
- Produces: `npm run samples:demos` 后四份 `src/sample-url.js` 同 MD5

- [ ] **Step 1: 把 `REL` 常量改成相对路径数组**

`const RELS = ['src/templates.js', 'src/sample-url.js']`，外层对每个 rel 跑一遍现有覆盖 + MD5 校验；日志带上文件名。

- [ ] **Step 2: 运行同步**

Run: `npm run samples:demos`
Expected: 输出 4 个文件 × 2 个 rel 的同步记录，最后 `✓`，退出码 0

- [ ] **Step 3: 确认四份一致**

Run: `shasum -a 256 demos/apps/{vue3,vue2,react,jquery}/src/sample-url.js`
Expected: 四条哈希一致

- [ ] **Step 4: 提交**

```bash
git add demos/scripts/sync-demo-samples.mjs demos/apps/*/src/sample-url.js
git commit -m "feat(demos): 示例同步脚本纳入模板地址模块"
```

---

### Task 3: vue3 宿主接入 + 构建期入口

**Files:**
- Modify: `demos/apps/vue3/src/App.vue`
- Create: `demos/scripts/gen-sample-entries.mjs`
- Modify: `demos/apps/vue3/package.json`

**Interfaces:**
- Consumes: `sampleIdFromPath` / `syncSampleUrl`（Task 1）
- Produces: 构建脚本 `node ../../scripts/gen-sample-entries.mjs . dist/index.html dist`；`dist/<id>/index.html`

- [ ] **Step 1: App.vue 记录 id 表并改为按 URL 载入**

在 `import { SAMPLES }`、`CHART_SAMPLES` 之后加 `const SAMPLE_IDS = SAMPLE_LIBRARY.map(s => s.id)`（放在 `SAMPLE_LIBRARY` 定义之后），导入 `sampleIdFromPath` / `syncSampleUrl`；把 `onMounted` 里的 `applySample(SAMPLE_LIBRARY[0])` 改为：

```js
const initialSample = SAMPLE_LIBRARY.find(s => s.id === sampleIdFromPath(window.location.pathname, SAMPLE_IDS)) ?? SAMPLE_LIBRARY[0]
applySample(initialSample)
```

新增 watcher：`watch(currentSample, s => { if (s) syncSampleUrl(s.id, SAMPLE_IDS) })`（覆盖卡片、弹框、AI 写回与自动演示快照回退）。

- [ ] **Step 2: 写生成脚本**

`demos/scripts/gen-sample-entries.mjs` 用法：
`node <script> <appDir> <srcIndexHtml> <outDir> [--rewrite-relative]`

- 用 `pathToFileURL` 动态 import `<appDir>/src/templates.js` 与 `templates-chart.js`，取 `[...SAMPLES, ...CHART_SAMPLES].map(s => s.id)`；
- 逐 id `mkdir -p <outDir>/<id>` 并写入 `index.html` 内容；
- `--rewrite-relative` 时把 `="./` 替换为 `"../`；
- 打印生成数量与目标目录。

- [ ] **Step 3: vue3 package.json 加 postbuild**

`"postbuild": "node ../../scripts/gen-sample-entries.mjs . dist/index.html dist"`

- [ ] **Step 4: 构建并验证入口**

Run: `npm run build --prefix demos/apps/vue3`
Expected: 退出码 0；`demos/apps/vue3/dist/<id>/index.html` 对每个示例 id 都存在（用 `ls demos/apps/vue3/dist/purchase-receipt/index.html` 抽查）

- [ ] **Step 5: 提交**

```bash
git add demos/apps/vue3/src/App.vue demos/apps/vue3/package.json demos/scripts/gen-sample-entries.mjs
git commit -m "feat(demos): vue3 示例支持路径直达模板并生成子路径入口"
```

---

### Task 4: vue2 宿主接入 + 构建期入口

**Files:**
- Modify: `demos/apps/vue2/src/App.vue`
- Modify: `demos/apps/vue2/package.json`

**Interfaces:**
- Consumes: 已同步的 `src/sample-url.js`、Task 3 的生成脚本

- [ ] **Step 1: 初始化与监听**

`mounted()` 里把 `this.applySample(SAMPLES[0])` 改为按 `sampleIdFromPath(window.location.pathname, SAMPLE_IDS)` 选择（`SAMPLE_IDS` 由 `[...SAMPLES, ...CHART_SAMPLES]` 派生）；在 `watch` 对象里加 `currentSample(sample) { if (sample) syncSampleUrl(sample.id, SAMPLE_IDS) }`。

- [ ] **Step 2: package.json 加 postbuild**

`"postbuild": "node ../../scripts/gen-sample-entries.mjs . dist/index.html dist"`

- [ ] **Step 3: 构建并验证**

Run: `npm run build --prefix demos/apps/vue2`
Expected: 退出码 0；`ls demos/apps/vue2/dist/purchase-receipt/index.html` 存在

- [ ] **Step 4: 提交**

```bash
git add demos/apps/vue2/src/App.vue demos/apps/vue2/package.json
git commit -m "feat(demos): vue2 示例支持路径直达模板"
```

---

### Task 5: react 宿主接入 + 构建期入口

**Files:**
- Modify: `demos/apps/react/src/App.jsx`
- Modify: `demos/apps/react/package.json`

**Interfaces:**
- Consumes: 已同步的 `src/sample-url.js`、Task 3 的生成脚本

- [ ] **Step 1: 初始化与监听**

挂载 effect 里把 `applySample(SAMPLES[0])` 改为 `applySample(SAMPLE_LIBRARY.find(s => s.id === sampleIdFromPath(window.location.pathname, SAMPLE_IDS)) ?? SAMPLES[0])`；新增 `useEffect(() => { if (currentSample) syncSampleUrl(currentSample.id, SAMPLE_IDS) }, [currentSample])`。

- [ ] **Step 2: package.json 加 postbuild**

`"postbuild": "node ../../scripts/gen-sample-entries.mjs . dist/index.html dist"`

- [ ] **Step 3: 构建并验证**

Run: `npm run build --prefix demos/apps/react`
Expected: 退出码 0；`ls demos/apps/react/dist/purchase-receipt/index.html` 存在

- [ ] **Step 4: 提交**

```bash
git add demos/apps/react/src/App.jsx demos/apps/react/package.json
git commit -m "feat(demos): react 示例支持路径直达模板"
```

---

### Task 6: jquery 宿主本地回退与地址同步

**Files:**
- Modify: `demos/apps/jquery/src/app.js`
- Modify: `demos/apps/jquery/server.mjs`

**Interfaces:**
- Consumes: 已同步的 `src/sample-url.js`
- Produces: dev server 对 `/any-id/` 的 200 回退

- [ ] **Step 1: app.js 按 URL 载入并同步地址**

初始化处把 `applySample(SAMPLES[0])` 改为 URL 命中的示例（否则首个）；`applySample` 末尾加 `syncSampleUrl(sample.id, SAMPLE_IDS)`（`SAMPLE_IDS` 由 `[...SAMPLES, ...CHART_SAMPLES]` 派生）。

- [ ] **Step 2: server.mjs 补尾斜杠回退**

`readFile(join(ROOT_DIR, rel))` 的 `catch` 分支里：若 `path` 以 `/` 结尾则改读 `index.html` 并 200 返回（沿用现有 livereload 注入逻辑），否则维持 404。

- [ ] **Step 3: 本地验证**

Run:
```bash
npm run sync --prefix demos/apps/jquery
node demos/apps/jquery/server.mjs & sleep 1
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9334/purchase-receipt/
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9334/unknown-id/
kill %1
```
Expected: 两个都是 `200`（unknown-id 走回退，页面内静默回退首个示例）

- [ ] **Step 4: 提交**

```bash
git add demos/apps/jquery/src/app.js demos/apps/jquery/server.mjs
git commit -m "feat(demos): jquery 示例支持路径直达模板"
```

---

### Task 7: Pages 组装入口、烟雾测试与文档

**Files:**
- Modify: `.github/workflows/deploy-pages.yml`
- Modify: `demos/README.md`

**Interfaces:**
- Consumes: Task 3 的 `demos/scripts/gen-sample-entries.mjs`

- [ ] **Step 1: deploy-pages 生成 jquery 入口**

在「组装站点目录」步骤、复制 `demos/apps/jquery/index.html` 之后加：

```bash
node demos/scripts/gen-sample-entries.mjs demos/apps/jquery demos/apps/jquery/index.html site/canvas/jquery --rewrite-relative
```

并把烟雾测试路径列表追加 `canvas/vue3/purchase-receipt/`、`canvas/vue2/purchase-receipt/`、`canvas/react/purchase-receipt/`、`canvas/jquery/purchase-receipt/`。

- [ ] **Step 2: 本地复现烟雾测试**

Run:
```bash
node demos/scripts/gen-sample-entries.mjs demos/apps/jquery demos/apps/jquery/index.html /tmp/site-jquery --rewrite-relative
grep -c '"../' /tmp/site-jquery/purchase-receipt/index.html
```
Expected: 生成数量 > 0，`grep -c` 输出 ≥ 4（vendor + src 引用已改写）

- [ ] **Step 3: 文档**

`demos/README.md` 新增「分享指定模板的地址」小节：地址形如 `<宿主地址>/<示例 id>/`，示例 id 取自 `templates.js` 的 `id`，并给出 vue3 与 jQuery 两条示例。

- [ ] **Step 4: 提交**

```bash
git add .github/workflows/deploy-pages.yml demos/README.md
git commit -m "feat(demos): Pages 生成 jquery 子路径入口并补充分享地址文档"
```

---

## 验证清单

- [ ] `node --test demos/apps/vue3/src/sample-url.test.mjs` 全绿
- [ ] `npm run samples:demos` 四份 `sample-url.js` 同 MD5
- [ ] 三个 vite 宿主 `npm run build --prefix demos/apps/<host>` 均产出 `dist/purchase-receipt/index.html`
- [ ] jquery dev server 对 `/purchase-receipt/` 返回 200
- [ ] `git status` 干净，提交信息均为中文

---

## 执行偏差（评审后修订）

计划里 `syncSampleUrl(id, ids)` 的基址来自「路径去掉命中 id 后的前缀」，实际实现改为**显式传宿主基址**，并补了两处计划漏掉的宿主细节：

1. `syncSampleUrl(base, id)` / `buildSampleUrl(base, id)`：vue3 / vue2 / react 传 `import.meta.env.BASE_URL`，jquery 传 `new URL('../', import.meta.url).pathname`。路径推导在「无效 id」（`/unknown-id/`）时会越拼越深，显式基址能让地址收敛回合法示例地址。
2. `pinDocumentBase(base)`：模板里的相对图片在设计画布按文档地址解析，地址多一层 `<id>/` 会 404；用运行时 `<base>` 钉住宿主目录，模板 JSON 不写入绝对地址。
3. jquery `server.mjs` 对「无扩展名副路径缺尾斜杠」补 302，`/purchase-receipt` 与 `/purchase-receipt/` 在本地都能直达。

验证（均无 SPA 回退的静态服务器）：四宿主 `/purchase-receipt/` 直达 200 且无失败请求；切换示例地址同步、`history.length` 不变；
`?auto=0&foo=1` 保留；jquery dev server `/unknown-id/` 收敛到 `/purchase-receipt/`；根路径行为不变。
