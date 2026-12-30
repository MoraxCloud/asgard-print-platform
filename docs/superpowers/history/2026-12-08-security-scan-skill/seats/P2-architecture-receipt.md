[claude-code:unrecognized_model] {"model":"deepseek-v4.1-flash[1m]","query_source":"sdk"}
## 结论

**Q1（放哪里）**：源码唯一真源放 `skills/worm-print-platform-security/`，并镜像到 `.agents/skills/`。镜像不是自动的——新增技能必须同步登记 3 处白名单，否则镜像、预提交、测试都不会带上它。分发链无需改安装器代码。

**Q2（鉴权推荐写哪）**：主改 `references/silent-print.md` 的「### 安全配对」；`SKILL.md` 只在 §6/§7 各加一句指针；不要写进 `mcp-host-integration.md`（语义不同）。

**Q3（深度）**：推荐 **B 受限版**——默认静态（A），`--probe` 显式开启后才对本机回环做非破坏性探测；明确排除 C。

**Q4（门禁）**：必须登记三处白名单；建议 `AGENTS.md` 验收清单加 `skills:sync:check`，CI 加同一命令。但 CI 仅手动触发，真正的强制点仍是 pre-commit。

## 证据

- 镜像白名单硬编码三技能：`scripts/sync-agent-skills.mjs:18-23`；预提交 hook 硬编码 `git add` 三个目录：`.githooks/pre-commit:10-12`；测试断言「默认白名单为三个官方技能」：`scripts/sync-agent-skills.test.mjs:76-81`。`verified`
- 分发链与技能名解耦：安装器 `sparse-checkout set skills/${skill}` 并要求 `SKILL.md` 存在：`packages/skills/src/install.ts:69-77`；技能随 git 分发、不参与 npm 发布：`skills/README.md` 末段。`verified`
- 文档存在「三个技能」计数需同步：`README.md:291-296`、`skills/README.md:3-8`、`packages/skills/README.md` 技能表。`verified`
- 链路 C 的唯一详述文档：`references/silent-print.md:110-112`（安全配对）、`:119-135`（错误码）；验收与约束集中在 `SKILL.md` §6/§7。`verified`
- 客户端默认放行、开关关闭：`clients/client/src/main/security.ts:20`（`securityEnabled=false` 直接 `ok`）；MCP 恒要求 Bearer、与打印开关无关：`clients/client/src/main/mcp-host.ts:67`；`mcp-host-integration.md:114`。`verified`
- render 默认密钥兜底：`services/render/src/server.ts:38`（`RENDER_API_KEY || 'dev-render-key'`）、`:43` 取 `x-render-key`、`:65` 仅 PDF 路由挂鉴权；`/health` 无鉴权 `:53`。`verified`
- 已有主动利用类测试可复用而非重造：`services/render/security-canary/render-canary.test.ts`（XSS/SSRF/文件读取金丝雀）+ `scripts/security-canary/payloads.mjs`。`verified`
- 现有三个官方技能均为纯 Markdown（仅 `SKILL.md` + `references/`，无脚本）：`ls skills/worm-print-platform-*`。`verified`
- CI 仅 `workflow_dispatch` 手动触发，步骤仅 build/test/分页回归：`.github/workflows/ci.yml:3-6,22,41-50`；根 `test` 不含 `test:skills-sync`：`package.json:17-19,51`。`verified`
- 三档工程量/误报为基于上述文件的估算：A ≈ 1 文档+清单（半天）；B 额外 1 个 Node 探针脚本 200–300 行+回环/白名单守卫（1–2 天）；C ≥500 行且与 canary 重叠。`inferred`
- 推荐 B 受限版而非 A：用户原话要求「扫描核验」，只有发出无凭据请求才能核验鉴权是否真生效；但「只读审计+建议」定位排除利用验证。`preference`

## 风险

- **失败模式**：B 档若做成默认执行，会扫到用户生产服务；把「连接失败/服务未启动」判成「通过」；用默认密钥打 `/render/pdf` 实际发出 POST（非纯只读）。需三态结果（通过/失败/不可达）+ 显式 `--probe` + 仅 `127.0.0.1`。
- **反例**：demos 关闭鉴权是刻意测试便利；若扫描器把 demos 纳入，或文档把「推荐开启」写成「默认开启」，将与 `security.ts:20` 的实现和用户约定直接矛盾。文案必须写「生产推荐，demos 例外」。
- **边界与前提**：用户已声明 render 定位是案例，扫描结论措辞应按「示例实现的默认值风险」而非「生产承诺」；新增脚本会打破官方三技能「纯 Markdown」现状，增加信任面与维护面，需用户确认。
- **文档漂移**：三处白名单只改一处，会出现「源目录有、镜像无」或 hook 不 stage、测试红。

## 未决

- 新技能命名：`worm-print-platform-security` / `worm-print-platform-security-audit`？
- 扫描范围是否含 `marketplace/plugins/*` 与 `docs/`（用户仅明确排除 demos）？
- B 档是否允许随技能分发可执行脚本（当前官方技能均为纯文档）？

```text
seat: architecture
role: monorepo-architect
agent: inline
dispatch_id: inline
phase: P2
time: 2026-12-08 15:19
skills_loaded: none
```
