---
name: worm-print-acceptance
description: Use when worm-print-platform 准备发布正式版或发版前需要全量兜底验收（由 releasing-official-version 强制加载）；开发期不强制加载。提供发布前全量必跑矩阵、断言强度自检（识别假绿）、证据留存规范与失败分层排查路径。关键词：发布验收、全量回归、发版门禁、test:pagination、export:lab、table-compat、假绿、断言强度、出图字体、续页留白、PDF 字节校验。
metadata:
  version: "0.3.2"
  updated: "2026-12-28"
---

# worm-print-platform 验收

验收是证据，不是声明。「跑了一个绿命令」不等于「改动正确」，「页面看起来对了」不等于「产物对了」。本技能只回答四个问题：该跑什么、跑成什么样算过、什么情况是假绿、没过先查哪一层。

## 0. 开始前

- 本文件是发布前验收门禁与执行矩阵的唯一真源，判据内容以 `testing/plans/*.md` 为准；开发期不强制加载，开发完成后由 `releasing-official-version` 强制加载并在发版前执行全量门禁。
- 判定改动面：一个改动可能同时命中多个面（如改分页引擎又改渲染服务），取**并集**全跑；发布兜底执行下方「发布前全量门禁」。
- 先复现：能复现的故障，修之前先留失败证据；不能复现的，缩到最小样本再动手。

## 0.1 发布前全量门禁（发版前必跑，任一红阻断发布）

```bash
npm run build
npm test                  # 串行跑全部 workspace
npm run test:pagination   # 分页引擎与分页行为全量
npm run export:lab        # PDF/OFD 双路径固定样例
npm run test:table-compat -- --suite=all # 表格嵌套兼容全量（table 档 A1–A7 + 设计师档 D1–D4，依赖 npm run build 生成的 canvas dist）
npm run ofd:lab           # OFD 语料回归（L4 发版档）
npm run verify:i18n       # 文案键校验
```

- 分页：`npm run test:pagination` 不含 core 全量，须同时有 `npm test` 覆盖 core。
- PDF/OFD：`npm run export:lab` 固定样例「健康体检报告 + 纵横混排」缺一不可，双路径（浏览器打印引擎 vs 直接导出）逐页比对页尺寸、文字旋转方向、文本退化与页脚连续性；`npm run ofd:lab` 覆盖 L4 语料回归；L5 三端抽验离线时必须在报告写明未覆盖与原因；不得只跑插件单元用例结案。
- 表格嵌套与设计器交互：必须使用 `npm run test:table-compat -- --suite=all`，以 `testing/plans/table-compat.md` 为判据真源，同时覆盖 table 档 A1–A7 与设计师档 D1–D4（真实 Chromium 挂载 `<print-designer>`）；默认 `npm run test:table-compat` 仅用于开发期 table 档快速自测，不得作为发布前门禁。设计师档依赖前一步 `npm run build` 生成的 `packages/canvas/dist/canvas.js`，全部判据一条不漏，SKIP 须写明原因；不得只跑包内单元用例结案。
- 证据：命令、退出码、关键输出行与产物路径写入交付/发布说明。

## 1. 改动面 → 必跑矩阵

命令与仓库 `scripts` 逐字一致，不得杜撰。

| 改动面 | 必跑 | 判据 |
| --- | --- | --- |
| 分页引擎及任何分页行为（`packages/core/src/render/pagination-engine*`、`html-generator*`、表格切片、尾元素落位、表脚、连续纸、多页模板） | `npm run test:pagination` **和** `npm test -w @worm-print-platform/core` | 两组全绿；分组见 `references/pagination.md` |
| `packages/core` 其他模块 | `npm test -w @worm-print-platform/core` + `npm run i18n:check -w @worm-print-platform/core` | 全绿；新增文案不缺键 |
| `services/render`（PDF/截图、字体、代理路由） | `npm test -w @worm-print-platform/render` + `npx tsc --noEmit`（在 `services/render` 下） | 全绿；字体相关必须做 PDF 字节校验，见 `references/render-service.md` |
| `packages/canvas` / 设计器交互 | `npm test -w @worm-print-platform/canvas` + `npm run typecheck -w @worm-print-platform/canvas` + `npm run test:table-compat -- --suite=all`（设计师档 D1–D4，依赖 `npm run build` 生成的 canvas dist） | 全绿；D1–D4 全部 PASS，真实浏览器实测就地层级与嵌套路径 |
| `packages/plugin-kit`、`packages/contract` | 对应 `npm test -w <包名>` | 全绿 |
| `marketplace/plugins/*` | 对应包 `npm test -w <包名>` + `npm run build` | 全绿，dist 由 src 生成 |
| PDF、OFD 导出链路（export-pdf、export-ofd 插件、core 转子与导出参数组装、render 出纸） | `npm test -w <插件包>` **和** `npm run export:lab` **和** `npm run ofd:lab`（判据与矩阵真源：`testing/plans/pdf-ofd-export.md`；路由见 `references/export.md`） | harness 退出码 0（全矩阵：两固定样例 × 旋转档 × PDF、OFD × 双路径逐页比对全绿；L4 语料回归全绿；L5 离线写明未覆盖与原因）；不得只跑插件单元用例结案 |
| 表格嵌套兼容（`packages/core/src/render/*`、`packages/core/src/designer/plugins/{table,cell}.ts`、`element-path.ts`、`packages/canvas/src/core/store.ts`）与设计师档嵌套交互 | `npm run test:table-compat -- --suite=all`（判据真源：`testing/plans/table-compat.md`，table 档 A1–A7 + 设计师档 D1–D4） | 两档全部判据一条不漏，D1–D4 不得降级为可选；SKIP 须写明原因；不得只跑包内单元用例结案 |
| 数据源表达式与字段全路径（`core/render/path.ts`、`core/designer/utils/path-index.ts`、`plugin-kit` 表达式弹窗、`contract` 的 `dataSourceVersion` 校验） | `npm test -w @worm-print-platform/core` + `npm test -w @worm-print-platform/plugin-kit` + `npm test -w @worm-print-platform/contract` + `npm test -w @worm-print-platform/canvas`（浏览器验收跑 `demos/scripts/verify-fullpath-scenarios.mjs`） | 全绿；弹窗候选无 `[n]` 下标路径；新规模板全路径出纸与基线逐字一致 |
| 仅文档 / 技能 | `npm run verify:i18n`（若动 i18n）、链接核验、受影响包不回归 | 无坏链，无包被误改 |

注意两条常被忽略的边界：

- root `test:pagination` 已包含 core 的 9 个分页测试文件与 render 的 6 个集成文件，但**不含 core 全量**；只跑它无法发现非分页模块回归。
- 设计器相关改动即使单测全绿，也必须在真实浏览器里点一遍改动路径；单测不验证布局与事件时序。
- **PDF / OFD 导出改动即使插件单测全绿，也不算验收**：必须按 `references/export.md` 用浏览器或无头浏览器（Playwright headless Chromium）跑「体检报告 + 纵横混排」两个固定样例，分别产出**浏览器打印引擎**与**直接导出**两份产物并逐页比对（页尺寸、文字旋转 transform、文本命令数、页脚连续），任何一侧异常即判红。

## 2. 验收五步

1. **选矩阵**：按第 1 节取并集，写下准备跑的命令（写下来，别凭记忆）。
2. **跑命令**：保持原始输出；失败时先看第一个红，不看末尾汇总。
3. **断言强度自检**：过一遍第 3 节清单，命中的补断言，不放过。
4. **留存证据**：命令、退出码、关键输出行、产物路径与字节级证据（见第 4 节）。
5. **失败分层**：按第 5 节判断该修实现、补用例，还是改文档。

## 3. 断言强度自检（假绿清单）

改动前/后逐条过，命中任意一条即视为未验收：

- [ ] **数值断言用推导出的绝对值**：不用设计值当期望值（如 `toMatchObject({ renderTop: 设计值 })` 等于永远绿），不写 `toBeGreaterThan(0)` 这类无信息断言。
- [ ] **放宽匹配要能说出为什么**：`toMatchObject`/`expect.any` 只允许在"字段与本用例无关"时使用。
- [ ] **引用语义分清**：断言对象身份用 `toBe`，断言结构用 `toEqual`；实现从克隆改为复用对象（或反之）时，`toBe` 会红，`toEqual` 不会。
- [ ] **几何结论在真实浏览器复核**：布局数据只能证明"算对了"，DOM 位置必须 `getBoundingClientRect` 验证。
- [ ] **产物结论看字节**：字体/PDF/图片正确性扫产物（`/FontName`、`/FontFile2`、解码后的流），不看肉眼。
- [ ] **失败路径有用例**：地址不可达、字体加载失败、非法输入、超时，必须有断言降级行为而不是只测 happy path。
- [ ] **旧行为有守护**：改实现时，被改函数的既有行为至少有一条用例锁住，而不是只加新用例。
- [ ] **异常被吞掉的地方要检查**：`catch(() => undefined)`、可选链兜底必须要么断言其触发，要么留告警。

## 4. 证据留存

交付说明里写清三件事：跑了什么、结果如何、**没跑什么**。可引用的证据：

- 命令与退出码；测试汇总行（文件数/用例数）。
- 分页：`renderTop` 等几何数值及推导式。
- 服务端：PDF 响应字节数、解压流中的字体名、`FontFile2` 是否存在。
- 表格与设计器：`npm run test:table-compat -- --suite=all` 的退出码、`PASS 22 / FAIL 0 / SKIP 0`、D1–D4 与 A1–A7 汇总及本次报告路径；发布说明与 Release 正文须附该证据。
- 交付：远端 ref sha（`gh api` 查得，不是本地推测）、推送回执行。

禁止用「已验证」「应该没问题」代替以上任一项。

## 5. 失败分层

按"哪一层断言红"决定修哪里，不要在全栈里盲试：

| 红在哪 | 含义 | 先查 |
| --- | --- | --- |
| core 布局单测 | 分页/几何**数据**算错 | `pagination-engine*`、`html-generator*`、元素尺寸来源 |
| render 集成 | 真实 Chromium 下 **DOM 几何**与布局数据不一致 | `pageLayouts` 注入、打印样式、`@page` 边距 |
| render 单元 / `tsc` | 类型或适配器契约 | 适配器返回值、可选字段 |
| PDF 字节校验 | 字体/资源未真正内嵌 | 字体 URL 可达性、CORS、`fonts.load` 是否被吞 |
| 设计器实测 | 交互/事件/样式 | 元素事件绑定、Shadow DOM 样式 |
| 交付脚本 | 远端、权限、分支 | `head.repo`、远端写权限、分支名 |

## 6. 专项参考

- 分页验收矩阵、断言公式与已知坑：`references/pagination.md`
- 服务端渲染与字体（CORS、内联、字节校验、降级）：`references/render-service.md`
- PDF / OFD 导出强制样例与双路径浏览器对照：`references/export.md`
- 构建、PR 与双远端交付：`references/delivery.md`
- 症状 → 排查路径索引：`references/troubleshooting.md`
