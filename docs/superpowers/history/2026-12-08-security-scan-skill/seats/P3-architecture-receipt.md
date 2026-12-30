[claude-code:unrecognized_model] {"model":"deepseek-v4.1-flash[1m]","query_source":"sdk"}
## 结论

1. **分发登记不完整**：§9 只列了三处 README，实际还有至少四处需要同步：`docs/guide/01-getting-started.md:43` 的「三个技能」+表 + `:53-58` 安装命令 + `:122` 提示词、`docs/guide/AGENTS.md:45-47` 安装块、`README.md:79` 提示词、`README.md:300-305` 快捷安装三行；`SECURITY.md` 已承载同类安全口径却未登记为交叉链接。`verified`
2. **目录与写法与现有三个官方技能一致**：frontmatter 仅 `name`+`description`，`SKILL.md`+`references/`，引用文件名 kebab-case；`agents/openai.yaml` 仅 integration 有、i18n/mcp 均无，新技能不提供它不构成破坏约定。`verified`；若要在 OpenAI 兼容宿主显示中文名可补一行 yaml。`preference`
3. **本仓自检边界不可执行**：设计未给「已知基线/例外清单」，而仓库内 `scripts/security-canary/electron-main.mjs:59` 故意 `webSecurity:false`、`docs/commands.md:204` 写死 `dev-render-key`，按 §1/§7.2 会被当发现，§4 又禁止把案例默认值当漏洞——两条规则在同一仓库内互斥。`verified`
4. **§7.0 客户端组触发条件用了不存在的依赖**：`@worm-print-platform/client` 是 `private` 工作区包（`clients/client/package.json:2`），接入方不会安装；真实信号是 `@worm-print-platform/core/client` 的 `PrintClient`（`skills/worm-print-platform-integration/references/silent-print.md:28`）。`verified`
5. **探测授权口径自相矛盾**：§2.3/§7.3 允许「用户显式授权后探测非回环」，§4 反目标与 §7.1 禁止项又写「非回环请求」一律禁止。`verified`
6. **安装器确实无需改动**：`packages/skills/src/install.ts` 用 `sparse-checkout set skills/${skill}`，无白名单。`verified`
7. **验收挡不住三类回归**：`runSync` 只比对工作区与源，不比 index；白名单漏登记时 `skills:sync:check` 会静默通过；pre-commit 的三条 `git add` 硬编码且无测试（`scripts/install-git-hooks.test.mjs` 只测 hooksPath）。`verified`
8. **§10 第 5 条不可机械核验**：「无高危误报」无基线、无期望输出，第 3/4 条也只能人工 grep；可接受，但需先定义基线。`assumption`

## 证据

- 文件/行号：`scripts/sync-agent-skills.mjs:19-23`（三项白名单）、`:79-101`（仅 fs 比对）、`scripts/sync-agent-skills.test.mjs:76-82`（数组字面量断言）、`.githooks/pre-commit:4-12`（仅 `skills/` 变更触发，硬编码三目录）、`scripts/install-git-hooks.test.mjs`（无 hook 内容断言）。`verified`
- 文件/行号：`README.md:289,294-296,300-305`、`skills/README.md:3,8,50`（`{integration,mcp,i18n}` 花括号字面量）、`packages/skills/README.md:74-79`（表，无计数词）、`docs/guide/01-getting-started.md:43-58`、`docs/guide/AGENTS.md:45-47`。`verified`
- 命令摘要：`find skills -type f` 得三技能均为 `SKILL.md`+`references/`，仅 integration 含 `agents/openai.yaml`；三份 SKILL.md frontmatter 均只有 `name`/`description`。`verified`
- 命令摘要：`grep -rn "dev-render-key" docs` 命中 `docs/commands.md:204`、`docs/print-benchmark-2026-11-21.md:22` 等示例；`rg` 探测模式自身写于 `docs/.../design.md:118`，若宿主把 `.agents/skills` 纳入范围会自命中。`verified`
- 文件/行号：`services/render/src/server.ts:38,42-49,53`、`clients/client/src/main/config.ts:35`、`security.ts:20-31`——§5 事实全部属实，设计的事实基础无需重审。`verified`
- 安装器无白名单：`packages/skills/src/install.ts`（`sparse-checkout`），`cli.ts` 只校验技能名格式。`verified`

## 风险

- 失败模式：白名单加了、hook 没加 → `sync` 写出四个镜像但只 stage 三个，第四个留在工作区未入库；干净 clone 上 `skills:sync:check` 才失败，问题延后暴露。`inferred`
- 反例：本仓自检把 `scripts/security-canary/electron-main.mjs:59` 的 `webSecurity:false` 报成高危，直接违反 §4 与 §10.5。`verified`
- 反例：宿主用 `core/client` 建 `PrintClient` 但从未依赖 `@worm-print-platform/client`，§7.0 判据不命中 → 客户端组整组跳过，漏报默认关闭鉴权。`verified`
- 边界：技能文本含探测模式字面量（`dev-render-key|pairingToken`），设计未写「扫描时排除 `.agents/skills/` 与报告自身」。`inferred`
- 边界：§7 的 references 篇幅未受「单次写入 ≤500 行」等仓规约束，`checklist.md` 易超长；验收未列编码/篇幅检查。`preference`

## 未决

- 是否把 `docs/guide/01-getting-started.md`、`docs/guide/AGENTS.md`、README 提示词与快捷安装块、`SECURITY.md` 一并纳入 §9 同步清单？（建议纳入，否则分发登记仍不完整）
- 非回环探测到底允不允许：以 §2.3/§7.3 为准，还是以 §4/§7.1 为准？
- 是否接受「已知基线清单」（render 默认密钥、客户端默认关闭在本仓记「提示」）作为 `checklist.md` 固定章节，以救活 §10.5？
- 是否在 `sync-agent-skills.test.mjs` 增加「`skills/worm-print-platform-*` 目录 ⊆ 白名单」守卫，防止漏登记静默通过？
- 是否把新技能登记进 `.agents/skills/multi-agent-requirements/references/agent-roles.json`（现仅 i18n 有 `extra_required_skills` 映射）？

```text
seat: architecture
role: monorepo-architect
agent: inline
dispatch_id: inline
phase: P3
time: 2026-12-08 15:28
skills_loaded: multi-agent-requirements（references/seat-report.md）
```
