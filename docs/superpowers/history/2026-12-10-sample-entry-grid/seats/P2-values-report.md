## 结论

- 用户目标映射为：每个样品是一条含“耳标/栏舍号、样品编号”的记录；每行按序横向放 3 条，40 条占 14 行，末行 2 个空组不是业务记录。[verified]
- 推荐 core 的记录网格绑定：宿主传扁平数组，core 按每 3 项成行，并复用 table 的格线、测量、重复表头与分页；不把宿主转换当通用平台能力。[preference]
- flowList 复合项在技术上可承接“单样品为一个流动项”，但当前 flowList 不提供表格表头/合并格/每格边框；对这张表会重建大量表格行为。[verified]/[inferred]
- 即时交付若只做本单，宿主预打包 `sampleRows` 仍是最小方案；若目标是多个宿主直接绑定业务样品数组，则 core 记录网格更合适。[preference]

## 证据

- PDF 实际为 40 个样品、3 组/行、14 行容量，末行第 1 组为第 40 个样品；旧 spec 明确 `sampleRows` 由宿主 3 条/行打包：`docs/print-template-requirements/sample-registration-form.pdf` 第 1 页、`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:13,39-40,137-144`。[verified]
- 现有表格 binder 是每个数组项生成一个 data 行：`packages/core/src/render/data-binder.ts:301-313`。[verified]
- 三端走 core 共享渲染；扩展分组可在 core binder 后沿用 table renderer / pagination：`packages/core/src/index.ts:54-60`、`services/render/src/pdf-render.ts:1-8`。[verified]/[inferred]
- `flowList` 文本网格按项占列，行切片分页；未提供表格表头、小计或合并语义：`packages/core/src/render/flow-list.ts:189-210`、`packages/core/src/render/pagination-engine.ts:1409-1422`。[verified]

## 风险

- 40/41/42 条可在 14 行中分别留 2/1/0 个空组；43 条进入第二页。每页补满 14 行与续页只画实际行数不同，现 spec 对续页预整形或分页两种方式都保留，需避免静默假设。[verified]/[inferred]
- 空白组不能进入 `samples[]` 计数；否则样品总数/汇总可能将空占位算作记录。[inferred]
- 每条记录内部两个字段必须由同一组布局上下文绑定，不能仅将两个独立 flowList 文本项相邻排列，否则 autoSpan 可能拆组。[inferred]
- 行高自动增长可能破坏每页 14 行；固定版式需规定超长字段的裁切、缩小或溢出诊断。[inferred]

## 未决

- 末页按实际记录行结束，还是固定补满 14 行？
- “记录网格”是否需要成为跨模板的通用 core 语义，还是只实现本单宿主转换即可？

```text
seat: values
role: render-core-expert
agent: cli:codex/config (实际运行模型：deepseek-v4-flash)
dispatch_id: cli
phase: P2
time: 2026-12-10 21:33
skills_loaded: multi-agent-requirements, worm-print-platform-integration, worm-print
```
