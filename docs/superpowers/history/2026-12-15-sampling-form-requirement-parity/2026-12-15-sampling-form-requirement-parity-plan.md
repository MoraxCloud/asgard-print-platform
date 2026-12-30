# 采样登记表按原始需求 PDF 实现 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用当前打印模板设计器完整实现 `docs/print-template-requirements/sample-registration-form.pdf` 的采样登记表，并让「需求 PDF → 模板 → 浏览器预览 → 服务端 PDF」四方逐项可验证。

**Architecture:** 先把需求 PDF 抽成机器可读清单（唯一真源），再以清单驱动模板对齐（列宽、选项行分组、行高），最后用 render 集成测试对真 PDF 文本做全量断言。嵌套裁切的 core 根因已在本轮修复（`2641685`、`59b965c`），本计划在其上做需求实现与回归。

**Tech Stack:** TypeScript、Vitest、pdfjs-dist、Playwright/Chromium（services/render）、Python 技能脚本。

**Spec:** `docs/print-template-requirements/sample-registration-form.pdf`；模板 `demos/templates/template-sampling-form-nested.json`；数据 `testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json`。

## Global Constraints

- 单位铁律：模板与纸面一律 `mm` / `pt`，禁 `px`。
- 只改真源：不手改 `packages/*/dist`、派生样式/图标；技能改 `skills/worm-print` 后同步镜像。
- 需求对照以 PDF 原文为准：中元牧康（武汉）检测技术服务有限公司抬头、`采样登记表`、`编号：`、`表号：ZYMK-D1046` 等逐字保留；业务值可由示例数据填充。
- 验收必须含真实 PDF：只跑静态校验不算完成。

## Review Focus

1. **40 行边界**：数据 0 行 / 1 行 / 200 行时表格与分页都要完整（40 行是需求值，不是硬上限）。
2. **长标签**：`商品代饲养场户`、`接种日期：2026.06.18` 必须在容器内换行或独占一行，不能被推到纸外。
3. **PDF 文本抽取**：字体子集把 `鸟→⻦`（CJK 部首补充，NFKC 不归一）、`人→⼈`（康熙部首，NFKC 归一）、标点丢失；断言必须归一化且不得把这类差异当内容丢失。
4. **需求行分组**：动物类别 3/5/5/4、样品类型 3/3/3、场点类别 2/2/2 与 PDF 一致。
5. **设计器回填**：模板经设计器加载/保存后元素不丢、坐标不回写漂移。

---

### Task 1: 需求清单落成机器可读 fixture

**Files:**
- Create: `docs/print-template-requirements/sample-registration-form.requirements.json`
- Test: `services/render/src/nested-sampling-form.integration.test.ts`（新增 fixture 完整性断言）

**Interfaces:**
- Produces: `{ title, paper, sections: [{ id, label, items: string[], layout?: { columns: number }[] }], table: { pairs: 3, rows: 40 }, serials: boolean }`，后续任务全部消费该结构。

- [ ] **Step 1: 从 PDF 抽全量文本并结构化**

用 pdfjs 逐行导出（`node /tmp/req-text.mjs` 同款脚本），按区段写入 fixture：抬头、标题、编号、委托单位/联系人、采样地址/联系电话、动物类别 4 行、样品类型 3 行、场点类别 3 行、采自动物、三个总数、样品信息 3 对 × 40 行、免疫情况、临床症状及既往史、采样单位/采样人/日期、备注 3 条、表号。

- [ ] **Step 2: 写 fixture 完整性测试**

```ts
it('需求清单无重复且覆盖全部分区', () => {
  const labels = req.sections.map((s: any) => s.label)
  expect(new Set(labels).size).toBe(labels.length)
  expect(labels).toEqual(expect.arrayContaining(['动物类别', '样品类型', '场点类别', '采自动物', '免疫情况']))
  expect(req.table).toEqual({ pairs: 3, rows: 40 })
})
```

- [ ] **Step 3: 运行确认通过并提交**

Run: `npm run test -w @worm-print-platform/render -- nested-sampling`
Expected: PASS。

```bash
git add docs/print-template-requirements/sample-registration-form.requirements.json services/render/src/nested-sampling-form.integration.test.ts
git commit -m "test(render): 采样登记表需求清单 fixture 与完整性断言"
```

---

### Task 2: PDF 文本归一化（部首补充）与全量断言

**Files:**
- Modify: `services/render/src/nested-sampling-form.integration.test.ts`

**Interfaces:**
- Consumes: Task 1 的 fixture。
- Produces: `normalizePdfText(s: string): string`（NFKC + 去空白/标点 + CJK 部首补充映射）。

- [ ] **Step 1: 写失败测试**

把现有 token 列表改为遍历 fixture 的全部 `sections[].items`，并断言：

```ts
const RADICAL_SUPPLEMENT: Record<string, string> = { '⻦': '鸟' } // 按实测补全，只增不改
const normalizePdfText = (s: string) => [...s.normalize('NFKC')].map(c => RADICAL_SUPPLEMENT[c] ?? c).join('').replace(/[\s.,:：，。、]/g, '')
```

- [ ] **Step 2: 运行并收集未匹配项**

Run: `npm run test -w @worm-print-platform/render -- nested-sampling`
Expected: FAIL，报告缺失 token（至少 `野鸟`）。对每个缺失 token 查原始文本项（含空串项）确认是「已绘制但未映射」，把映射补进 `RADICAL_SUPPLEMENT`；若某 token 确实不存在于 PDF，则回到模板修复（Task 3）。

- [ ] **Step 3: 全绿后加页级断言**

同一测试内断言：页数 1、页宽高 ≈ A4、无文本项越出页面（用 pdfjs 的 transform 与 viewport 比对）。

- [ ] **Step 4: 提交**

```bash
git add services/render/src/nested-sampling-form.integration.test.ts
git commit -m "test(render): 需求 PDF 全量文本断言与部首归一化"
```

---

### Task 3: 模板列宽与选项行分组对齐需求

**Files:**
- Modify: `demos/templates/template-sampling-form-nested.json`
- Modify: `demos/apps/vue3/src/templates.js`（仅 `desc`/`paper` 与实际不符时）

**Interfaces:**
- Consumes: Task 2 的归一化断言。

- [ ] **Step 1: 写浏览器几何断言脚本（临时，不入库）**

在预览 iframe 中对每个需求选项断言：`rect` 在 `.print-page` 内，且在每个 `overflow:hidden` 祖先的可见区内；同时按 y 分组输出每行项数。

- [ ] **Step 2: 运行并记录差异**

Run: `npm run dev:demos:vue3` + 内置浏览器打开 `/sampling-form-nested/`
Expected: 记录当前分组（动物类别 4/行、样品类型 2/行、场点类别 3/行）与需求的差异。

- [ ] **Step 3: 调整模板**

- 动物类别：按需求 3/5/5/4 拆成 4 个行容器（外层 `direction: column`）。
- 样品类型：列宽调整后子项 `itemWidth` 使每行 3 项（当前单元格 61.54mm 放不下 3 个 9pt 标签时，先按需求比例调整 `tableColWidths`：动物类别区 ≈94mm、样品类型区 ≈76mm）。
- 场点类别：子项宽度使每行 2 项。
- 每个含嵌套容器的行：`height ≥ 内容高 + 2×padding`。

- [ ] **Step 4: 三方验证**

```bash
python3 skills/worm-print/scripts/template/validate_template.py demos/templates/template-sampling-form-nested.json
python3 skills/worm-print/scripts/template/detect_overlap.py demos/templates/template-sampling-form-nested.json --data testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json
npm run test -w @worm-print-platform/render -- nested-sampling
```

Expected: 0 ERROR；0 叠压；PDF 断言全绿；几何脚本无 CLIP。

- [ ] **Step 5: 提交**

```bash
git add demos/templates/template-sampling-form-nested.json demos/apps/vue3/src/templates.js
git commit -m "fix(demo): 采样登记表按需求 PDF 对齐列宽与选项行分组"
```

---

### Task 4: 设计器回填验收

**Files:**
- Modify: 仅当回填失败时改 `demos/templates/template-sampling-form-nested.json`

- [ ] **Step 1: 浏览器打开示例并断言设计器加载**

Run: 内置浏览器 `/sampling-form-nested/`，读取 `print-designer` 的模板 JSON（`document.querySelector('print-designer').getTemplateJson()` 或等价 API）。
Expected: 元素 id 集合与文件一致；无页面级报错。

- [ ] **Step 2: 触发保存事件并比对**

点击「保存」（`@save`），断言保存出的 JSON 中元素数量、每个元素 `options.left/top/width/height` 与原模板一致（允许设计器规范化字段差异，需在测试里列白名单）。

- [ ] **Step 3: 若不一致则修复模板并重跑 Task 3 的验证**

- [ ] **Step 4: 提交（仅在有改动时）**

---

### Task 5: 全量验收与记忆

- [ ] **Step 1: 跑验收矩阵**

```bash
npm run build
npm test -w @worm-print-platform/core
npm run test -w @worm-print-platform/render
npm run test:table-compat
python3 -m unittest discover -s skills/worm-print/tests/template -v
```

Expected: 全绿；SKIP 必须写明原因。

- [ ] **Step 2: 更新记忆**

在 `.memory/projects/worm-print-platform/pitfalls.md` 追加：`NFKC 不归一 CJK 部首补充（鸟→⻦）`；并更新 INDEX 摘要，`npm run memory:index`。

- [ ] **Step 3: 提交**

```bash
git add .memory
git commit -m "docs(memory): 记录 PDF 文本抽取部首归一化踩坑"
```
