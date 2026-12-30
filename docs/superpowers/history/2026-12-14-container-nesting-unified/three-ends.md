# 三端一致验收证据（容器嵌套）

日期：2026-12-15（计划 2026-12-14）
计划：`docs/superpowers/history/2026-12-14-container-nesting-unified/2026-12-14-container-nesting-unified-plan.md`（Task 20）

| 端 | 命令 / 用例 | 结果 |
| --- | --- | --- |
| 浏览器设计器 | `npm run test:table-compat -- --suite=designer`（D1） | PASS：嵌套渲染、命中写 `nestedSelection`、根祖先进 `selectedIds`、mm 写回与撤销 |
| 服务端渲染 | `npm run test -w @worm-print-platform/render` | 19 文件 / 90 用例全绿，含新增真实 Chromium 用例「layoutContainer > loopContainer > text」：A4 页尺寸不变，子元素文本「嵌套甲」「嵌套乙」出现 |
| 桌面客户端 | `npm test -w @worm-print-platform/client` | 33 文件 / 261 用例全绿 |
| 分页回归 | `npm run test:pagination` | 6 文件 / 18 用例全绿 |
| core 全量 | `npm test -w @worm-print-platform/core` | 148 文件 / 2005 用例全绿 |
| 表格兼容 harness | `npm run test:table-compat` | A1×10 + A2–A6 共 15 项全 PASS；A2 增加项文本插值断言 |
| PDF/OFD 导出实验室 | `npm run export:lab` | 22/22 PASS（含健康体检报告 + 纵横混排双路径比对） |

## 验收中发现并修复的真实缺陷

- `layoutContainer` 插件只有 `render`、没有 `binding.bind`，其 `children` 从不做数据绑定（`{name}` 原样保留，文本退化为示例文本）；`loopContainer` 有绑定。已在 `packages/core/src/designer/plugins/layout-container.ts` 补齐绑定，并补单测。
- 生产管线 `packages/core/src/print/pipeline.ts` 在 `bindData` 之前未注册内置容器插件，容器绑定（循环项、布局子元素）不会执行；已在绑定前调用 `ensureBuiltinContainerPlugins()`。
- harness 与 render 集成用例的文本表达式原写成 `{{name}}`，而项目语法是单大括号 `{name}`，已改正；A2 增加「项文本已插值」断言，避免只数空壳。

## 环境说明

- 本机 Playwright 缓存为 headless shell 1228，而 Playwright 1.65.1 期望 1255；designer harness 通过 `resolveChromium()` 复用本机 1228，不强制下载。
- 浏览器直挂入口 `/browser` 是 UMD 全局 `WormPrintCanvas`，页面需显式调用 `WormPrintCanvas.registerAll()` 才会定义 `<print-designer>`。
