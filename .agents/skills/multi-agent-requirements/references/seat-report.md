# 席位回执（report）契约

固定四段，顺序不变；缺段视为不合规，重派一次。

## 结论

一句话回答任务单里的问题；分点列出主推方案或判断。

## 证据

- 文件/路径/行号：
- 命令与输出摘要：
- 标注：`verified` / `inferred` / `assumption` / `preference`（四类贯穿 brief / 回执 / 主文档，不得全部标 `inferred`）

## 风险

- 失败模式：
- 反例：
- 边界与前提：

## 未决

- 需要用户或主 Agent 回答的问题；没有则写「无」。

---

元数据（必填，缺项不合规）：

```text
seat: <values|architecture|adversarial>
role: <monorepo-architect|red-team|render-core-expert|template-contract-expert|i18n-expert|designer-ui-expert|desktop-services-expert|code-reviewer>
agent: <orca:opencode/<model> | orca:codex/config | cli:qoder/Qwen3.8-Flash | inline>
dispatch_id: <Orca dispatchId | inline>
phase: <P1|P2|P3>
time: <YYYY-MM-DD HH:MM>
skills_loaded: <实际加载的技能名，逗号分隔；无则写 none>
```

`采纳` 不在回执中回填——唯一事实源是 feature 目录的 `ledger.md`，避免双份记账漂移。`skills_loaded` 缺 required 技能按不合规处理。
