# 采样登记表选项数组化与固定列位实施计划（方案 1）

**Goal:** 让采样登记表容器嵌套版的样品类型 / 场点类别 / 采自动物均由单数组驱动并按 3 / 2 / 1 固定每行项数输出，动物类别保持每行数组与 3/5/5/3 不变。

**Spec:** `docs/superpowers/history/2026-12-21-sampling-form-option-arrays/2026-12-21-sampling-form-option-arrays-requirements.md`

**Tech Stack:** JSON 模板、`div.columns` 固定列位、Vitest + Playwright 真实 Chromium、既有渲染集成测试。

## Global Constraints

- 全程使用简体中文（注释、测试名、文档、报告）。
- 单位铁律：模板几何只用 `mm`，字号/边框只用 `pt`；不引入 `px`。
- 只改模板、示例数据/字段、测试与必要文档；**不改** `packages/core`、`packages/canvas`、`packages/contract` 生产代码与派生产物。
- 单一真源：不手改 `dist/`、`packages/canvas/src/styles/designer.css` 等派生产物；示例修改后必须运行 `npm run samples:demos` 同步四个宿主。
- 不执行 `git commit` / `git push`；不覆盖或回退工作区中其他无关改动。
- 保持 UTF-8 无 BOM；JSON 格式与现有文件一致（2 空格缩进）。
- 验收必须有真实 Chromium DOM/PDF 断言，不能只跑静态 JSON 校验或 happy-dom。

---

### Task 1: 补齐数组数据与示例字段

**Files:**
- Modify: `testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json`
- Modify: `demos/apps/vue3/src/templates.js`
- Modify（由同步脚本生成）: `demos/apps/vue2/src/templates.js`、`demos/apps/react/src/templates.js`、`demos/apps/jquery/src/templates.js`

**Steps:**

1. 在两个数据源中新增：
   ```json
   "siteTypes": [
     { "name": "种畜/禽场", "checked": false },
     { "name": "商品代饲养场户", "checked": false },
     { "name": "散养户", "checked": false },
     { "name": "屠宰场", "checked": false },
     { "name": "市场", "checked": false },
     { "name": "其他", "checked": false }
   ],
   "animalSources": [
     { "name": "健康动物", "checked": false },
     { "name": "发病动物", "checked": false }
   ]
   ```
   保留现有 `samples`、`sampleTypes`、`animalTypesRow1..4`、`herd`、`clinical`、`sampling` 原值不动。
2. `demos/apps/vue3/src/templates.js` 的 `sampling-form-nested.fields` 追加 6 条字段（id 接续 27–32）：
   - `siteTypes`（list，场点类别）、`siteTypes.name`（string，类别名称）、`siteTypes.checked`（boolean，是否选中）
   - `animalSources`（list，采自动物）、`animalSources.name`（string，名称）、`animalSources.checked`（boolean，是否选中）
3. 在仓库根目录运行 `npm run samples:demos`，确认同步成功。

### Task 2: 模板改为数组绑定 + `div.columns`

**Files:**
- Modify: `demos/templates/template-sampling-form-nested.json`

**Steps:**

1. 样品类型容器 `ct-c4-loop`：仅把 `options.columns` 从 `0` 改为 `3`；其余字段与子结构保持不变。
2. 场点类别单元格 `cb-r1-c2`：用数组驱动容器替换原有 `cb-c2-chk1..6` 静态子元素。建议结构：
   - `div#site-types`：`left: 0, top: 0, width: 0, height: 0, dataSource: "siteTypes", direction: "row", columns: 2, gapX: 0.5, gapY: 0.5, wrap: true, paginationMode: "fixed", padding: 0.8, overflow: "hidden"`
   - 子 `cell#site-types-cell`：`left: 0, top: 0, width: 37, height: 5, childLayout: "flow", direction: "row", gapX: 0.5, gapY: 0, autoWidth: true, padding: 0`
   - 子 `checkboxLabel#site-types-item`：`left: 0, top: 0, width: 37, height: 5, formatter: "{name}", fontSize: 9, labelGap: 1, checkboxSizeMode: "fontSize", checked: "{checked}", autoWidth: true`
   - 每层带对应 `printElementType`（`div` / `cell` / `checkboxLabel`，中文 title 分别为「布局容器」「区块」「复选框」）。
3. 采自动物单元格 `cb-r1-c4`：用数组驱动容器替换原有 `cb-c4-chk1..2` 静态子元素。建议结构：
   - `div#animal-sources`：`left: 0, top: 0, width: 0, height: 0, dataSource: "animalSources", direction: "row", columns: 1, gapX: 0.5, gapY: 0.5, wrap: true, paginationMode: "fixed", padding: 0.8, overflow: "hidden"`
   - 子 `cell#animal-sources-cell`：`left: 0, top: 0, width: 21.8, height: 5, childLayout: "flow", direction: "row", gapX: 0.5, gapY: 0, autoWidth: true, padding: 0`
   - 子 `checkboxLabel#animal-sources-item`：`left: 0, top: 0, width: 21.8, height: 5, formatter: "{name}", fontSize: 9, labelGap: 1, checkboxSizeMode: "fontSize", checked: "{checked}", autoWidth: true`
   - 每层带对应 `printElementType`。
4. 保持 `cb-r1-c1`/`cb-r1-c3` 等表格单元格、行高、列宽、合并关系及 `animal-groups` / `animal-row-1..4` 完全不动；移除旧静态 `checkboxLabel` 节点，避免重复渲染。
5. 注意表格单元格内首层 `div` 的 `width: 0, height: 0` 会按单元格内容区继承并由既有 `relayoutDivRows` 计算固定列位宽度；不要给这两个 div 写死不等于父内容区的宽，也不要在 div 上设置 `autoWidth`。

### Task 3: 真实 Chromium 集成测试

**Files:**
- Modify: `services/render/src/nested-sampling-form.integration.test.ts`

**Steps:**

1. 沿用现有 `BrowserPool` + `bindData` + `generateHtml(..., { isMeasurementPass: true })` + `page.emulateMedia({ media: 'print' })` 的 DOM 测量模式，新增真实 Chromium 断言：
   - 样品类型：共 9 项，按行分组严格为 `["血清","抗凝血","拭子"]`、`["新鲜粪便","精液","淋巴结"]`、`["环境样","组织样","其他"]`（3/3/3）。
   - 场点类别：共 6 项，按行 `["种畜/禽场","商品代饲养场户"]`、`["散养户","屠宰场"]`、`["市场","其他"]`（2/2/2）。
   - 采自动物：共 2 项，按行 `["健康动物"]`、`["发病动物"]`（1/1）。
   - 动物类别保持 3/5/5/3 共 16 项（可复用/补充现有测量）。
   - 每个标签文本无截断（`scrollWidth <= clientWidth + 1` 且 `scrollHeight <= clientHeight + 1`），复选框盒位于对应 `td` 内容区内（合理像素容差）。
2. 新增数据驱动断言：基于 fixture 深拷贝后篡改数据，例如：
   - `siteTypes` 改成 5 项自定义名称 → 按行 2/2/1 且渲染文本为新名称，旧文案不再出现；
   - `animalSources` 改成 3 项自定义名称 → 按行 1/1/1；
   - 可顺带验证 `checked: true` 与 `false` 输出差异（若 DOM 可稳定区分勾选路径则断言；否则至少验证 `{name}` 绑定）。
3. 保留既有测试（需求清单 fixture、PDF 单页 A4 与全量文本、动物类别居中几何）通过。

### Task 4: 验证与报告

按顺序执行并记录结果：

1. 模板静态校验：
   ```bash
   python3 skills/worm-print/scripts/template/validate_template.py demos/templates/template-sampling-form-nested.json
   python3 skills/worm-print/scripts/template/detect_overlap.py demos/templates/template-sampling-form-nested.json --data testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json
   ```
   期望：0 ERROR、0 叠压。
2. 回归矩阵：
   ```bash
   npm test -w @worm-print-platform/core
   npm test -w @worm-print-platform/contract
   npm test -w @worm-print-platform/render
   npm test -w @worm-print-platform/canvas
   npm run test:table-compat
   npm run test:tokens
   npm run build
   ```
   期望全部通过；`table-compat` A1–A7 无 SKIP。
3. 若 9331 演示服务可访问，用真实 Chrome 打开 `http://localhost:9331/sampling-form-nested/` 检查预览中三组选项按 3/3/3、2/2/2、1/1 显示；若服务不可用，在报告中说明并以真实 Chromium 渲染集成测试证据为准。
4. 检查 `git diff --check` 与 `git status`，确认没有修改 `packages/core` / `packages/canvas` / `packages/contract` 生产代码和派生产物，没有 commit / push。
5. 在最终汇报中给出：改动文件清单、每项命令的实际结果（通过/失败与关键数字）、任何偏离计划的说明。
