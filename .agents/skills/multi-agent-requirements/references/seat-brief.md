# 席位任务单（brief）模板

> 复制到 `docs/superpowers/<日期>-<feature>/seats/<phase>-<seat>.md`，填完作为 `worker-start --spec-file` 的输入。brief ≤30 行。

只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。

## 席位

- seat：`values`（需求与价值） / `architecture`（架构与领域） / `adversarial`（对抗与反例）
- role：`monorepo-architect` / `red-team` / `render-core-expert` / `template-contract-expert` / `i18n-expert` / `designer-ui-expert` / `desktop-services-expert` / `code-reviewer`
- phase：P1 候选方案 / P2 方案对比 / P3 设计缺口扫描

## 议题

一句话说明本轮要回答的问题。

## 已知上下文

- 用户原话（逐字引用）：
- 相关文件/路径：
- 已排除的方案与原因：

## 要回答的问题

按 seat 保留对应一块，删掉另外两块：

### values 需求与价值

1. 谁用、在什么场景用；不做会怎样？
2. 成功的标准是什么，怎么验证？
3. 哪些是不做的（非目标）、哪些是做了反而失败（反目标）？

### architecture 架构与领域

1. 涉及哪些包与边界，依赖方向是否被破坏？
2. 现有代码哪部分可直接承接，哪部分必须新建？
3. 约束与风险（构建、类型、兼容、发布链路）有哪些？

### adversarial 对抗与反例

1. 这个方案在什么输入或场景下会失败？
2. 隐藏前提是什么；前提不成立会怎样？
3. 有没有更简单、依赖更少的方案？

## 输出契约

按 `seat-report.md` 四段输出，不超过 80 行；每条结论附证据（文件/路径/行号、命令与输出摘要）；标注 `verified` / `inferred` / `assumption` / `preference`。

## 禁止事项

- 不修改、不创建、不删除任何文件；不跑写操作命令（安装、迁移、提交、推送）。
- 不调用其他 CLI 或其他 worker；失败即如实报告，不自行换家。
- 遇到审批请求或沙箱错误，立即停止并报告，不反复试探。
- 不代替主 Agent 写 design 或 plan。
