## 结论

- 区分两种需求：表格中“多个单元格共享一个数组记录、每条记录循环成一行”现有数据行绑定已支持；“多个数组项在同一表格行内横向流动、每项跨多个格”当前不支持。[verified]
- 若目标是中药列表中的复合项（如药名+规格）横向排列，推荐 `flowList` 的复合项模板；若必须有真实表头、40 行样品明细、小计或表脚，则继续使用 table，不应以 flowList 冒充表格。[preference]

## 证据

- 动态表格每个数组项生成一条 data 行；流式列表由独立绑定、布局和分页逻辑处理：`packages/core/src/render/data-binder.ts:288-350`、`packages/core/src/render/flow-list.ts:189-211`、`packages/core/src/render/pagination-engine.ts:1411-1519`。[verified]
- tcm 示例已经用 `flowList`、4 列、`flowAutoSpan`、最大跨 2 列排列中药：`demos/apps/vue3/src/templates.js:4469-4487`。[verified]
- 当前 flowList 每项仍渲染为文本；复合子元素与项模板是设计提案，并未在仓库实现：`packages/core/src/render/html-generator.ts:558-590,646-663`、`docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:28-37`。[verified]
- 采样登记表 PDF 是三组“耳标号/栏舍号 + 样品编号”、共 40 行的表格布局；说明也要求单页与表尾信息：`docs/print-template-requirements/sample-registration-form.pdf`（直接读取）、`docs/print-template-requirements/sample-registration-form.md:7-18`。[verified]
- 复合项应在 core 同时维护绑定、排布、测量与分页，避免画布预览与 PDF/桌面输出分叉；现有各端均复用 core：`packages/core/src/index.ts:54`、`services/render/src/pdf-render.ts:1`、`clients/client/src/main/template-renderer.ts:10`。[verified]

## 风险

- 先把数据按固定个数预切成表格行，会失去流式算法按项宽度和当前行剩余空间重排的能力；长名会造成空位、移行或错位。[inferred] `packages/core/src/render/flow-list.ts:198-211`、`packages/core/src/render/pagination-engine.ts:1553-1568`
- 项模板固定高度且整行分页，无法表达动态行高、嵌套分页或跨页拆项；有这些需求需另行设计。[verified] `docs/superpowers/history/2026-12-09-loop-container/2026-12-09-loop-container-design.md:57,132`、`packages/core/src/render/pagination-engine.ts:1411-1519`
- 成功标准建议：数组项顺序不变；复合子元素始终属于同一项；长项按明确定义的跨列规则排布；浏览器、render、client 的分页与版面一致。[preference]

## 未决

- 本轮 checkbox 已排除。若仍要求真实表格表头/表尾或样品登记表 40 行语义，需选择 table 继续循环单行记录；若仅要药名等项目横纵排布，则复合 flowList 足够。[assumption]

```text
seat: values
role: render-core-expert
agent: cli:codex/config (实际运行模型：deepseek-v4-flash)
dispatch_id: cli
phase: P2
time: 2026-12-10 21:23
skills_loaded: worm-print-platform-integration, worm-print
```
