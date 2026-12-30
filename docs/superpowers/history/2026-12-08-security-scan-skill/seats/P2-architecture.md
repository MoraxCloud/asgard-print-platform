只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。

## 席位

- seat：`architecture`（架构与领域）
- role：`monorepo-architect`
- phase：P2 方案对比

## 议题

为本仓新增「安全扫描技能」并调整桌面客户端接入文档，P2 对比三档探测深度。

## 已知上下文

- 用户原话：「我希望在当前的项目中增加一个安全扫描技能，根据相关的web技术暴露的安全漏洞进行扫描核验，在接入桌面客户端的技能中增加推荐开启鉴权避免漏洞，当前的demos项目不开启鉴权主要方便测试」
- 用户补充：「不扫描demos，其他全部需要」；「Render的定位是提供案例，具体实现需要用户完善」；技能定位为「只读审计 + 建议」。
- 候选深度：A 仅静态核验；B 静态 + 非破坏性主动探测；C 主动探测 + 绕过验证。
- 相关路径：`clients/client/src/main/security.ts`、`services/render/`、`skills/worm-print-platform-integration/`、`packages/skills/`、`.agents/skills/`、`docs/superpowers/`。
- 已排除：把 demos 作为扫描对象。

## 要回答的问题

1. 新技能应放 `skills/` 还是同时镜像 `.agents/skills/`？与 `packages/skills` 安装器的分发链路如何衔接？
2. 桌面客户端鉴权推荐写进 integration 技能的哪个文件/章节，才不破坏现有结构？
3. 三档深度的工程量、维护成本、误报风险各是什么？推荐哪一档？
4. 是否需要在 `AGENTS.md` 或 CI 增加门禁；不增加会怎样？

## 输出契约

按 `seat-report.md` 四段输出，不超过 80 行；每条结论附证据（文件/路径/行号、命令与输出摘要）；标注 `verified` / `inferred` / `assumption` / `preference`。

## 禁止事项

- 不修改、不创建、不删除任何文件；不跑写操作命令。
- 不调用其他 CLI 或其他 worker。
- 不代替主 Agent 写 design 或 plan。

---
派发前快照：
```
?? docs/superpowers/history/2026-12-08-security-scan-skill/
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  -
```
