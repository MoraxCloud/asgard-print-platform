# docs · 文档导航

## 用户使用文档

面向**把 worm-print-platform 当作打印插件集成**的宿主开发者：

👉 [阅读完整使用文档 →](./guide/README.md)

一份文档覆盖四类框架接入（Vue 3 / Vue 2.7 / React 18 / jQuery 与原生 JS）、多语言配置与自定义、插件安装与配置、插件开发、迁移与故障排查附录，以及数据格式转换（主表 + 多从表按外键关联为批量打印数据）。仓库首页「快速开始」的超链接也指向它。

## 其他文档

| 文档 | 内容 |
| --- | --- |
| [migration-worm-vue3-print.md](./migration-worm-vue3-print.md) | 老用户迁移：包名映射、三条迁移路径、行为差异要点与 AI 迁移提示词 |
| [plugin-marketplace-plan.md](./plugin-marketplace-plan.md) | 插件市场完整方案与验证记录 |
| [commands.md](./commands.md) | 仓库开发、npm 发布、客户端打包、Docker 等日常命令 |
| [memory.md](./memory.md) | 项目记忆协议：`.memory/` 目录、条目格式、读写规则、检索 CLI 与校验 |
| [gitee-issues-reproduction.md](./gitee-issues-reproduction.md) | Gitee Issue 复现记录 |
| [print-benchmark-2026-11-21.md](./print-benchmark-2026-11-21.md) | 打印性能基准 |
| [print-template-requirements/](./print-template-requirements/README.md) | 打印模板需求台账：版式样例、字段清单与实施状态 |
| [reports/I18N_FULL_TEST_REPORT.md](./reports/I18N_FULL_TEST_REPORT.md) | 国际化全量实测记录（自动化门禁、浏览器、render 服务、市场 CLI、CLI 端到端） |
| [reviews/pr-3-review.md](./reviews/pr-3-review.md) | PR #3（表格表脚 / repeatOnEveryPage 保留区 / 下方元素分页）评审记录：验证结果、风险分级与待办 |

## 通用开发技能（非平台专用，可转发）

下面这份整理的是**通用**的 AI 开发技能，面向协作同学与正在学习 AI 开发的读者，可直接转发：

| 文档 | 内容 | 在线可转发页面 |
| --- | --- | --- |
| [development-skills.md](./development-skills.md) | `mattpocock/grill-me` 方案压测（需同时安装 `grill-me` 与 `grilling`）/ `obra/superpowers` 工程流程 / `@anthropics/frontend-design` 视觉设计，含安装方式与原始链接 | print demo「开发技能」页：本地 `:9336/print/dev-skills`，Pages `/canvas/print-demo/print/dev-skills` |
