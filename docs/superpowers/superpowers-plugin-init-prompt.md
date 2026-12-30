# Superpowers 统一插件初始化提示词

> 用途：在任意新电脑或新环境初始化/刷新统一的 Superpowers 插件（产物统一落到 `docs/superpowers/YYYY-MM-DD-<feature>/`）。
> 用法：把下方代码块全文复制给编码代理执行；路径按本机实际情况替换。

```text
请在本机初始化或刷新统一的 Superpowers 插件，使 Superpowers 的 design、plan 及 SDD 过程产物统一落到项目的 docs/superpowers/YYYY-MM-DD-<feature>/ 目录，而不是上游默认的 docs/superpowers/specs/、docs/superpowers/plans/ 和 .superpowers/sdd/。

先读取真源文档，不要凭记忆或猜测执行：
1. 定位本机的 worm-skills 仓库，默认路径 ~/worm-skills；如果不存在，从 https://codeup.aliyun.com/6535c5345aabb5a01d7605e9/ai/worm-skills.git 克隆。
2. 阅读 worm-skills/plugins/worm-superpowers-output/ 下的 README.md、skills/superpowers-output-layout/SKILL.md、skills/superpowers-output-layout/references/handoff.md。
3. 核对 upstream/VERSION 中记录的 version、revision、url、sha256，不要擅自改动上游版本。

按真源执行构建与分发（在 worm-skills/plugins/worm-superpowers-output/ 目录下）：
python3 scripts/fetch_upstream.py
python3 scripts/customize_superpowers.py --check --dir build/dist
python3 scripts/install_agents.py --dry-run
python3 scripts/install_agents.py --publish
如需同时更新喜鹊本地源与库副本，把最后一条改为：
python3 scripts/install_agents.py --publish --with-magpie

然后按本机使用的编码代理安装或刷新市场插件，统一安装标识为 superpowers@worm-skills：
- Codex：确保已注册本地市场（codex plugin marketplace add <worm-skills 绝对路径>），然后安装或更新 superpowers@worm-skills。
- Claude Code：确保已注册本地市场（claude plugin marketplace add <worm-skills 绝对路径>），安装或更新 superpowers@worm-skills，并卸载官方同名插件 superpowers@claude-plugins-official 以避免双加载。
- 其他代理：只使用真源构建链分发的副本，不要手动复制粘贴技能目录来替代构建。

完成后逐项验证并报告结果（附命令、退出码与关键文件路径）：
1. customize_superpowers.py --check --dir plugins/worm-superpowers-runtime 通过，runtime 内两个插件清单版本为 <上游版本>-worm.<revision>。
2. writing-plans/SKILL.md 的保存位置为 docs/superpowers/YYYY-MM-DD-<feature>/...-plan.md，含 7 天保留说明，且全文无 docs/superpowers/plans/ 残留；brainstorming/SKILL.md 为日期功能目录下的 ...-design.md，无 docs/superpowers/specs/ 残留。
3. sdd-workspace 对三种 plan 位置（已在日期功能目录、plans/ 平铺目录、仓库根）都能解析到日期功能目录或回退目录，且不在 docs/superpowers/ 下生成自忽略 .gitignore。
4. ~/.agents/skills 下存在 15 个定制技能目录；~/.codex/skills 与 ~/.claude/skills 不再残留这 15 个技能的旧 symlink（无关技能保留）。
5. 在目标项目根目录运行 python3 <worm-skills 绝对路径>/plugins/worm-superpowers-output/scripts/superpowers_doc_output.py check，确认无超期日期目录（有则说明待归档列表，不擅自删改业务文件）。

约束：
- 唯一真源是 worm-skills 的 plugins/worm-superpowers-output/；不得手改 plugins/worm-superpowers-runtime/、~/.agents/skills、喜鹊 custom/library 或插件缓存等生成/分发副本，改动会被下次构建覆盖。
- 同一上游版本重新定制时必须递增 upstream/VERSION 的 revision，再重新 publish；否则 Codex/Claude 插件缓存可能不刷新。
- 上游升级或锚点漂移时，按 README 更新 customize_superpowers.py 的锚点与校验标记并刷新 patches/，不要绕过校验。
- 项目内自带的旧副本（如某项目 .agents/plugins/superpowers）不受 worm-skills 管理，发现并存时只报告，不要擅自删除。
- 若因网络、权限或缺少 Codex/Claude CLI 无法完成某一步，明确列出未完成项、原因和手动命令，不要声称已成功。
```
