# T<n> brief

## 计划锚点

- `plan: docs/collab/<日期>-<feature>/plan.md`
- `task_id: T<n>`
- `执行顺序: T<1> → T<2> → … → T<n>`（严格按序，不并行）
- 上下文压缩时不得省略本 brief 与 `plan.md` 的 task 清单；继续执行前先重读两者。

## 目标

一句话说明这个 task 要交付的可验证结果。

## 范围与非目标

- 范围内：
- 非目标：

## owns

- `path/to/file`（只列本 task 允许修改的文件 glob，feature 文件名集合，不用目录级 glob）
- 示例：`packages/core/src/render/**`、`demos/apps/vue3/src/views/Editor.vue`

## depends

- `[]` 或 `T<m>`

## 完成标准（可机检）

- 文件：<路径> 存在且包含 <内容>
- 行为：<可观察结果>
- 定向测试：`<命令>` → 期望 `<输出/退出码>`
- 示例命令：`npm test -w @worm-print-platform/core`、`npm run build -w @worm-print-platform/canvas`、`npm run test -w @worm-print-platform/render`

## 必用技能

- `<skill-id>`（来源：agent-roles.json 的 extra_required_skills / skills_by_extension）
- 报告中必须声明 `skills_loaded:` 且覆盖本节全部技能

## 禁止事项

- 禁止修改 `owns` 之外的文件
- 禁止跑全量测试、禁止 `git push`
- 禁止修改共享契约与单一来源：`packages/contract`、`packages/canvas/src/host-contract.ts`、各包 `package.json` exports、`packages/core/src/styles` 令牌、根 `package.json` workspaces
- 禁止直接改 `packages/echarts`（兼容镜像），真源在 `marketplace/plugins/echarts/`

## 证据要求

- 报告附 `dispatch_id` / `task_id` / `base_sha`
- 附 `git diff --stat` 与关键命令的退出码、完整输出
- 附定向测试命令与真实结果；涉及渲染时附出纸产物（PDF/截图）或渲染断言输出

## 基线

`base_sha: <foundation_sha | 上一 task 的 HEAD>`

完成后必须用 Orca 协议回报：`orchestration send --outcome succeeded --task-id <preamble 的 taskId> --dispatch-id <preamble 的 dispatchId> --subject "<标题>" --body "<结论+证据>"`；不发 `worker_done` 视为未完成。
