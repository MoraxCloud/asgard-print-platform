## 结论

- 草案准确体现已确认目标：扁平样品数组、两列成组、每行 3 组、行优先、每页 14 行；单页 40 条末行留两个空组。[verified]
- 0 条样品的输出形态仍未决；1/41 条的空槽和 80 条第二页分布应补成明确验收断言。[inferred]
- 延续既有表单规则：样品表头每页重复；上部信息和底部签名/备注是否重复沿用现有 `repeatOnEveryPage` 用户配置，不新增统一默认。[verified]
- 缺字段应保持记录位置并输出空串，不能过滤后左移；无效数据源/记录应明确报错，不得静默成为空网格。[preference]

## 证据

- `docs/print-template-requirements/sample-registration-form.pdf` 第 1 页：3 组双列表头、14 行、40 个值，末行只剩一组。[verified]
- `docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:13-16,39-40,151-155,174-181,197-210`：42 组/页、样品表头重复、其他区块重复由用户配置、80 条两页验收。[verified]
- `docs/superpowers/history/2026-12-10-sample-record-grid/2026-12-10-sample-record-grid-design.md:17-23,95-106,119-130`：草案 0/40/42/43 规则和待确认项。[verified]
- `packages/core/src/render/data-binder.ts:267-278,373-378`：显式非数组当前变为空列表；缺失字段以空串渲染。[verified]
- 只读输出未运行测试或真实多页 PDF；当前证据只证明单页原表数据，不证明续页组合。[verified]

## 风险

- 80 条只验证“两页”不足以捕获第二页实际 38 条、4 个空槽、14 行标签合并和表头重复错误；应断言页内分布。[inferred]
- 40 条中任一条缺字段若被过滤，剩余样品会左移，但页数仍为 1，可能形成看似正常的错配。[inferred]
- 重复上/下部区块可能占掉 14 行空间；若固定页组无法容纳，必须给出可读诊断，而不是悄悄少排一行。[inferred]

## 未决

- 0 条记录时输出一页 14 行空网格，还是不产生样品页？
- 首期是否必须可在设计器里配置记录网格，还是模板 JSON/API 足够？
- 超长字段采用 cell 现有 `textFit` 配置；是否需要为本表强制 shrink 或 clip，应在模板验收时确认。

```text
seat: values
role: render-core-expert
agent: cli:codex/config
dispatch_id: cli
phase: P3
time: 2026-12-10 21:44
skills_loaded: multi-agent-requirements, worm-print-platform-integration, worm-print
```
