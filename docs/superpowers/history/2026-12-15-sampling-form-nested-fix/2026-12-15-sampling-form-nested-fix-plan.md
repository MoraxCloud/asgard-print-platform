# 采样登记表嵌套模板修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `sampling-form-nested` 按需求 PDF 完整出纸（无内容裁切、40 行样品信息、A4 单页），并为嵌套布局补上单元测试、渲染集成测试与技能静态校验。

**Architecture:** 根因在 core 布局容器的流式排布：插件渲染时传入的是 `TemplateElement[]`，排布函数却读取 `child.width/height`（真实尺寸在 `child.options.width/height`），于是每个子项按整个容器宽度推进，被推出纸面后由 `overflow:hidden` 裁掉。先修 core 并用单测锁定，再按需求 PDF 对齐模板，最后补技能校验与 PDF 级回归。

**Tech Stack:** TypeScript、Vitest、Python（技能脚本）、Playwright/Chromium（services/render）、pdfjs-dist。

**Spec:** `docs/print-template-requirements/sample-registration-form.pdf`（版式与字段真源）；根因证据见本轮会话的浏览器预览 / 服务端 PDF 比对。

## Global Constraints

- 单位铁律：模板与纸面一律 `mm`（布局/几何）与 `pt`（字号/边框），禁止 `px`。
- 分层：`core` → `plugin-kit` → `canvas` → 宿主；core 不引入 Vue/React/Lit。
- 禁改派生产物：`packages/*/dist`、`packages/canvas/src/styles/designer.css`、`packages/canvas/src/core/icons.ts`。
- 技能真源是 `skills/worm-print/`，`.agents/skills/` 是镜像，只能经 `npm run skills:sync` 更新。
- 验收不接受只跑静态校验：必须有浏览器预览与 `services/render` 真 PDF 文本比对。
- 默认在 `master` 开发；提交信息用中文。

## Review Focus

以下 5 类输入/失败模式最可能在生产里坑到人，每类都要有测试钉住：

1. **数据行数不是 40**（少到 1 条、多到 200 条）：期望网格行按数据伸缩、分页完整，不因固定行高裁切或空转多页（Task 2/Task 3 各补一条缩减数据的断言）。
2. **选项标签变长**（「商品代饲养场户」「接种日期：2026.06.18」）：期望在容器内换行或在下一行落位，而不是被推到纸外（Task 1 的单测 + Task 3 的 token 断言覆盖）。
3. **多页重复渲染**（表头重复、整表 repeat）：期望嵌套容器在续页位置稳定，不出现「首页正常、续页漂移」（Task 3 增加 200 条数据时断言第 2 页仍有表头与容器文本）。
4. **PDF 字体子集导致的文本映射**（人/日/生/肉/血/子/耳/无 被抽成康熙部首、标点丢失）：期望视觉正常且 NFKC 归一化后可比对；断言必须归一化，不能把这类差异当内容丢失（Task 3 的 `norm` 助手）。
5. **`overflow: visible` 的容器**：期望合法的溢出不被新校验误报（Task 4 的通过样例）。

先失败、后通过的证据点：Task 1 的失败断言必须真实红（当前输出 `[0,70,140]`，期望 `[0,22,44]`）后才改实现；Task 4 的新校验必须先在缺陷样例上报错，再在全量成品样例上保持通过。

---

### Task 1: core 布局容器按子元素真实尺寸流式排布

**Files:**
- Modify: `packages/core/src/designer/plugins/layout-container.ts:74-86`
- Test: `packages/core/src/designer/plugins/layout-container.test.ts`

**Interfaces:**
- Consumes: `layoutContainerChildren(children: LayoutChildSize[], cfg: LayoutFlowConfig): LayoutPlacement[]`（签名不变）。
- Produces: `LAYOUT_CONTAINER_PLUGIN.render.html(spec)` 对 `TemplateElement` 子项按其 `options.width/height` 排布。

- [ ] **Step 1: 写失败测试**

在 `layout-container.test.ts` 增加：

```ts
it('子元素是 TemplateElement 时按 options 尺寸排布，不按容器宽度', () => {
  const placed: Array<[number, number]> = []
  LAYOUT_CONTAINER_PLUGIN.render?.html?.({
    widthMm: 70, heightMm: 30, padding: 1, gap: 2,
    children: [
      { id: 'a', type: 'text', options: { width: 20, height: 5 } },
      { id: 'b', type: 'text', options: { width: 20, height: 5 } },
      { id: 'c', type: 'text', options: { width: 15, height: 5 } },
    ],
    renderNested: (child: any) => { placed.push([child.options.left, child.options.top]); return '' },
  } as any)
  expect(placed).toEqual([[0, 0], [22, 0], [44, 0]])
})
```

同时补测高度回退：子项无 `options.height` 时按 5mm 参与换行行高。

- [ ] **Step 2: 运行确认失败**

Run: `npm test -w @worm-print-platform/core -- layout-container`
Expected: FAIL，实际位置为 `[[0,0],[70,0],[140,0]]`（每项占满 innerWidth 68 + gap 2）。

- [ ] **Step 3: 实现**

在 `render.html` 中先归一化尺寸再排布（`options` 优先、顶层字段兜底，兼容既有纯尺寸对象）：

```ts
const children = Array.isArray(spec.children) ? spec.children : []
const sizes = children.map((c: any) => ({
  width: c?.options?.width ?? c?.width,
  height: c?.options?.height ?? c?.height,
}))
const placed = layoutContainerChildren(sizes, { innerWidth, innerHeight, gap, direction, wrap })
```

`renderNested` 仍传原始 child（只覆盖 `left/top`），不把尺寸对象写回模板。

- [ ] **Step 4: 运行确认通过**

Run: `npm test -w @worm-print-platform/core -- layout-container`
Expected: PASS；再跑 `npm test -w @worm-print-platform/core` 全绿。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/designer/plugins/layout-container.ts packages/core/src/designer/plugins/layout-container.test.ts
git commit -m "fix(core): 布局容器按子元素 options 尺寸流式排布"
```

---

### Task 2: 按需求 PDF 对齐采样登记表模板

**Files:**
- Modify: `demos/templates/template-sampling-form-nested.json`
- Modify: `demos/apps/vue3/src/templates.js`（仅示例元信息：`desc`/`paper` 与需求不符时）
- Create: `testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json`

**Interfaces:**
- Consumes: Task 1 的 core 修复（子项按自身宽高换行）。
- Produces: 需求 PDF 的完整版式；数据文件供 Task 3 与技能脚本复用。

- [ ] **Step 1: 落一份真实数据 fixture**

把 `demos/apps/vue3/src/templates.js` 中 `sampling-form-nested` 的 `data`（40 条 samples、sampleTypes、herd、clinical、sampling）原样写成 `testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json`。

- [ ] **Step 2: 起 demo 并逐节对照需求**

Run: `npm run dev:demos:vue3`（9331 已在跑则复用），浏览器打开 `/sampling-form-nested/`，对照 PDF 逐节核对：

- 抬头：公司名、`采样登记表`、`编号：`
- 委托单位 / 联系人、采样地址 / 联系电话
- 动物类别：`种 蛋 肉` / `猪 种猪 仔猪 育肥猪 商品猪` / `鸡 鸭 鹅 鸽子 野鸟` / `奶牛 其他牛 羊`
- 样品类型：`血清 抗凝血 拭子` / `新鲜粪便 精液 淋巴结` / `环境样 组织样 其他`
- 场点类别：`种畜/禽场 商品代饲养场户` / `散养户 屠宰场` / `市场 其他`
- 采自动物：`健康动物 发病动物`；总数：群体/调运/样品
- 样品信息：3 组 `耳标号/栏舍号 + 样品编号`，40 行
- 免疫情况、临床症状及既往史、采样单位/采样人/日期、备注 1-3 条、表号

- [ ] **Step 3: 调整选项组的换行分组**

在模板里让每个选项组按需求行分组（`options.direction` / `wrap` / 子项 `width`）：

- 分组均匀的组（样品类型 3/行、场点类别 2/行）：保留单个换行容器，调子项 `width` 使每行项数与需求一致（`innerWidth / (width + gap)`）。
- 分组不均匀的组（动物类别 3/5/5/4）：拆成多个行容器，外層用 `direction: column`，每行容器 `direction: row`、`wrap: false`。

- [ ] **Step 4: 校准行高**

每个含嵌套容器的表格行，`height` ≥ 容器内容高 + 上下内边距；容器 `height` 与行高一致。判据：容器内所有子项 `top + height ≤ 容器 height - padding`。

- [ ] **Step 5: 技能静态校验**

```bash
python3 skills/worm-print/scripts/template/validate_template.py demos/templates/template-sampling-form-nested.json
python3 skills/worm-print/scripts/template/detect_overlap.py demos/templates/template-sampling-form-nested.json --data testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json
```

Expected: 0 ERROR；叠压 0 项。

- [ ] **Step 6: 浏览器几何断言**

在预览 iframe 内对每个需求标签做断言：`rect` 落在 `.print-page` 内，且落在每个 `overflow:hidden` 祖先的可见区内（临时脚本，不入库）。

- [ ] **Step 7: 提交**

```bash
git add demos/templates/template-sampling-form-nested.json demos/apps/vue3/src/templates.js testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json
git commit -m "fix(demo): 采样登记表嵌套模板按需求 PDF 对齐并消除裁切"
```

---

### Task 3: 服务端 PDF 内容完整性集成测试

**Files:**
- Create: `services/render/src/nested-sampling-form.integration.test.ts`

**Interfaces:**
- Consumes: `renderPdf(request: RenderRequest): Promise<Buffer>`（`services/render/src/pdf-render.ts`）、Task 2 的模板与 fixture。
- Produces: PDF 级回归：模板任一区块丢失即失败。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderPdf } from './pdf-render.js'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const template = JSON.parse(readFileSync('../../demos/templates/template-sampling-form-nested.json', 'utf8'))
const data = JSON.parse(readFileSync('../../testing/harnesses/table-compat/fixtures/sampling-form-nested.data.json', 'utf8'))

async function pdfText(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const doc = await getDocument({ data: bytes, useSystemFonts: true }).promise
  let text = ''
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    text += (await page.getTextContent()).items.map((i: any) => i.str).join('')
  }
  return { pages: doc.numPages, text }
}

const norm = (s: string) => s.normalize('NFKC').replace(/[\s.,:：]/g, '')

it('采样登记表嵌套模板：需求字段全部进入 PDF 且单页 A4', async () => {
  const pdf = await renderPdf({ templateJson: template, printData: data, baseUrl: 'http://localhost:9331/', fontBaseUrl: '' } as any)
  const { pages, text } = await pdfText(new Uint8Array(pdf))
  expect(pages).toBe(1)
  for (const token of ['采样登记表', '委托单位', '联系人', '采样地址', '联系电话',
    '动物类别', '样品类型', '场点类别', '采自动物', '群体总数', '调运总数', '样品总数',
    '样品信息', '免疫情况', '临床症状', '采样单位', '采样人', '接种日期', '2026.06.18',
    '环境样', '组织样', '散养户', '屠宰场', '市场', '其他', '未接种', '家畜需填写耳标号', '表号']) {
    expect(norm(text), token).toContain(norm(token))
  }
  for (const tag of ['E1001', 'E1040', 'S001', 'S040']) expect(text).toContain(tag)
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run build -w @worm-print-platform/core && npm run test -w @worm-print-platform/render -- nested-sampling`
Expected: FAIL（Task 1/2 前缺失 `未接种`、`接种日期`、`环境样`、`组织样`、`散养户` 等）。

- [ ] **Step 3: 修到通过**

只需回看 Task 1/2 是否有遗漏（本任务不加生产代码）；若仍失败，按缺失 token 回到 Task 2 Step 3/4 调整。

- [ ] **Step 4: 提交**

```bash
git add services/render/src/nested-sampling-form.integration.test.ts
git commit -m "test(render): 采样登记表嵌套模板 PDF 内容完整性回归"
```

---

### Task 4: 技能校验补上嵌套裁切检测

**Files:**
- Modify: `skills/worm-print/scripts/template/validate_template.py`
- Test: `skills/worm-print/tests/template/test_scripts.py`
- Create: `skills/worm-print/tests/template/fixtures/nested-clip.template.json`

**Interfaces:**
- Consumes: 模板 JSON 的 `options.children` / 表格单元格 `children`。
- Produces: `validate_template.py` 对新错误码/文案 `嵌套子元素超出容器可视区`（ERROR，带子项标签与溢出 mm）。

- [ ] **Step 1: 写缺陷样例 + 失败测试**

`nested-clip.template.json`：A5，一个 `layoutContainer`（`width: 60, height: 20, padding: 2, gap: 2, wrap: false`），子项 3 个各 `width: 30, height: 5`（排到 64mm > inner 56mm）。测试断言输出含 `嵌套子元素超出容器可视区` 且退出码非 0。

- [ ] **Step 2: 运行确认失败**

Run: `python3 -m unittest discover -s skills/worm-print/tests/template -v`
Expected: FAIL（当前无此检查）。

- [ ] **Step 3: 实现**

在 `validate_template.py` 增加 `check_nested_overflow(template)`：
- 递归遍历 `options.children`、`tableRows[].cells[].children`；
- 对每个容器用子项自身 `width/height`（缺省 width=内宽、height=5）跑与 core 相同的流式排布；
- `overflow !== 'visible'` 时，任一子项 `left+width > innerWidth` 或 `top+height > innerHeight` 报 ERROR；
- 输出格式与现有诊断一致（元素路径 + mm 数值）。

- [ ] **Step 4: 运行确认通过**

Run: `python3 -m unittest discover -s skills/worm-print/tests/template -v`
Expected: PASS；并对 `demos/templates/*.json` 全量跑一遍不回归。

- [ ] **Step 5: 提交**

```bash
git add skills/worm-print/scripts/template/validate_template.py skills/worm-print/tests/template/test_scripts.py skills/worm-print/tests/template/fixtures/nested-clip.template.json
git commit -m "feat(skills): 模板校验器增加嵌套子元素裁切检测"
```

---

### Task 5: 全量验收与记忆沉淀

**Files:**
- Modify: `.memory/projects/worm-print-platform/pitfalls.md`（追加本轮踩坑）
- Modify: `.memory/INDEX.md`（会话摘要）

- [ ] **Step 1: 按改动面跑验收**

```bash
npm run build
npm test -w @worm-print-platform/core
npm run test -w @worm-print-platform/render
npm run test:table-compat
npm run test:memory
```

Expected: 全部通过；任何 SKIP 必须写明原因。

- [ ] **Step 2: 追加记忆并建索引**

在 `pitfalls.md` 追加：布局容器子项宽度必须先取 `options.width`；PDF 文本断言需 NFKC 归一化。然后 `npm run memory:index`。

- [ ] **Step 3: 提交**

```bash
git add .memory
git commit -m "docs(memory): 记录嵌套布局与 PDF 文本断言踩坑"
```
