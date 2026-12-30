# SDD ledger — plan: docs/superpowers/history/2026-12-13-migration-entry-from-worm-vue3-print/2026-12-13-migration-entry-from-worm-vue3-print-plan.md
Setup: 按 AGENTS.md「默认在 master 分支直接开发」在 master 执行，不建 worktree（用户既有指令优先于技能 worktree 要求）；纯文档改动。
Pre-flight (Task 1 ↔ Task 2 接口)：Task 1 消费迁移文档 §8 标题锚点 `8-ai-迁移提示词复制给-ai-编程工具即可`；已核对 docs/migration-worm-vue3-print.md:152 标题原文与 slug 算法一致，Task 2 改 §8 内容时不得动该标题行。无冲突。
Task 1: Ruling: 计划校验脚本两处与仓库现状冲突 — (a) 正则 `\./[^)\s]+` 把 `#锚点` 吞进 target，任何带锚点链接都会误报「坏链」，GREEN 不可达；(b) `else if (mustContainAnchor && ...)` 语义是「每条带锚点链接都必须指向迁移文档」，而 README.md:46/:277 已有两条合法带锚点链接，GREEN 同样不可达。改法：`#` 不入 target、锚点独立捕获，mustContainAnchor 改为「README 至少存在一条指向 migration-worm-vue3-print.md 且带锚点的链接」；期望输出（RED：迁移入口链接缺失；GREEN：退出 0）与计划一致。成本：脚本代码偏离计划文本，验证意图（锚点真实性 + 入口存在）不变，正是 Review Focus 的要求。
Task 2 (预裁决): Ruling: 计划 Step 3 替换文案「版本以仓库根 `package.json` 与 README 徽标为准」不含 Step 1 校验正则要求的「以仓库当前版本为准」子串，照抄 GREEN 不过。按 Global Constraints/Review Focus 的动态口径短语改写为「**版本以仓库当前版本为准**（见仓库根 `package.json` 与 README 徽标；旧文中的 1.5.x / 1.6.x 描述均已过时）」。成本：措辞与计划文本略有出入，但正满足规格的动态口径要求。
Task 1: Ruling: RED 阶段暴露存量坏链 — docs/guide/09-migration-faq.md:44 引用的 ../../skills/worm-print-platform-integration/references/troubleshooting.md 已随技能统一重组（worm-print-platform-integration/references/ 已空）失效。按 Global Constraints「相对链接必须能解析到真实文件」修正为 ../../skills/worm-print/references/topics/troubleshooting.md（server-render/silent-print 同目录仍在），措辞同步为「统一官方技能 worm-print」。成本：Task 1 触碰计划 Files 清单外的一行，属校验范围内必要修复，单独提交。
Task 1: complete (commits 497d542..7bb6176, tests: node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-links.mjs → (no output))
Task 2: Ruling: 计划内容校验脚本对 skills/render/print-client 的检查作用全文档，§2 映射表（原 31–33 行）已含三个包名，检查恒真、无法 RED；按 Review Focus「提示词漏掉旧包」意图将三项作用域改为 §8 提示词块。RED 实测报全部 6 项（计划预期为其子集），GREEN 全过。
Task 2: 链接回归 check-migration-links.mjs 亦退出码 0（§8 标题未动，锚点有效）。
Task 2: complete (commits 7bb6176..a7743d1, tests: node /private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/check-migration-content.mjs → (no output))
Final: fixed 评审 Important 2（迁移文档两处指向已重组废弃的 integration 技能 references 结构：§5 安装方式改相对链接 ../skills/worm-print/references/topics/installation.md，§8 第 0 步改统一官方技能 npx 安装命令与路由式降级）— check-skill-refs.mjs RED(4 项失败)→GREEN，links + content 套件回归全绿。
Final: Ruling: 评审 Important 1（7bb6176 夹带 README 赞赏行 wechat·程****已）— 会话开始时 git status 无 README 修改，首次编辑前文件被外部进程改动（Edit 工具警告 file changed since last read），随 git add README.md 并入提交；同名昵称已有抖音渠道记录，疑似用户并行登记。保留不删：删除可能毁掉用户并行工作，提交未推送、回退窗口完整，是否移除由用户定夺。成本：该提交内容与提交信息不完全对应。
Final: minor (deferred): 链接校验脚本不查 docs/migration-worm-vue3-print.md 自身（计划划定三文件范围）；本轮新增内容不含链接故未回归。建议后续把迁移文档纳入校验。
Final: minor (deferred): 迁移文档 §2 skills 行存量死锚点 ./README.md#技能安装方法提示词第-0-步的通用说明（docs/README.md 无对应标题）；新提示词引导老用户到 §2 会路过。建议单独任务修复（可指向 guide/01 §3）。
Final: minor (deferred): guide 系列多处写死「当前稳定主线 1.6.9」（09-faq:6、guide/README:5、01:6、02:13、08:11/185），当前属实、下次发版即过期，与本轮动态口径不一致。建议单独任务统一口径。
Final: Ruling: 评审搁置项 — (a) 校验脚本 CI 化：维持计划「临时脚本不落库」决策，工程化超出规格；(b) master 直开不建 worktree：AGENTS.md 明文授权；(c) 新文案「1.5.x / 1.6.x 描述均已过时」与 FAQ「当前 1.6.9」字面冲突：语义为「写死版本号不可信」，不改。成本：各自为计划边界内的已知取舍。
Final: Ruling: 保留并提交本计划工作区与计划文件，而非按 executing-plans 技能默认删除 — 本仓 docs/superpowers/ 同代工作区（2026-12-05…2026-12-10）均为 git 追踪状态，台账与裁决是本次执行唯一持久记录，删除即丢失。成本：仓库多一个已提交文档目录，符合本仓既有惯例。master 直开、无独立分支，finishing-a-development-branch（分支合并决策）不适用，未推送远端。
