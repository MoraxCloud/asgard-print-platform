# 构建与交付验收

## 1. 提交前

```bash
npm run build                                  # 全量构建，必须成功
git status --short                             # 只应含本次改动，构建产物不得漂移
npm test -w @worm-print-platform/core           # 命中 core 时
npm run test:pagination                        # 命中分页时（另需 core 全量）
```

判据：构建后 `git status` 仍干净——说明 dist 由源码生成且可复现。

## 2. 推送前确认远端

GitHub 侧状态查询走 `gh`（直连 https 常 443 超时）：

```bash
gh api repos/<owner>/<repo>/git/ref/heads/master --jq '.object.sha'
git rev-parse HEAD
git ls-remote --heads gitee master
```

三方 sha 一致才算同步完成。

## 3. PR 来源必须查

合并他人 PR 前先看 head 仓库：

```bash
gh api repos/<owner>/<repo>/pulls/<n> --jq '{head: .head.repo.full_name, headSha: .head.sha, base: .base.ref, mergeable: .mergeable}'
```

- `head.repo.full_name` 不是本仓 → PR 来自 fork。对本仓同名分支有写权限**不代表**对 fork 有写权限，向 fork 推会 `403 Access denied`。
- 此时正确做法：把本地提交 rebase 到最新 base，另开本仓分支推送，或在 base 合并后接续，而不是往上推同名分支。

## 4. 合并方式

- **选 Merge commit**，不要 squash：squash 会把分支上多个提交压成新提交，本地分支再接续时全部冲突。
- 合并后用 `rebase --onto` 接续：

```bash
git fetch gitee
git checkout master && git merge --ff-only gitee/master
git rebase --onto master <prHeadSha> <localBranch>
git checkout master && git merge --ff-only <localBranch>
```

`<prHeadSha>` 是合并前 PR 的 head；这一条命令把「PR 里已有的提交」剔除，只接续后续提交。

## 5. 推送

```bash
git push gitee master
git push origin master
```

推送回执里的 `old..new` 范围是唯一可信证据；遇到 443 超时重试即可（多为代理抖动），不要改协议或关闭校验。

## 6. 清理

```bash
git push gitee --delete <临时分支>
git branch -d <本地临时分支>
git remote prune gitee
```

## 7. 已知坑

1. `git add a b c` 里含不存在的路径 → 整条命令失败且**静默**，一个文件都没加。add 后必须 `git status --short` 复核。
2. 误往上推同名分支会产生「幽灵分支」：PR 看不到提交，还以为推成功了。先查 `head.repo`。
3. 提交信息写「修复 X」但没写影响面，回滚时无法判断范围；中文信息里带上模块与行为变化。
4. 构建产物与源码一起提交时，先确认 dist 目录确实受版本管理（core 的 dist 不提交）。

## 8. 交付说明模板

- 改了什么（模块 + 行为）
- 跑了什么（命令 + 结果）
- 没跑什么，以及为什么
- 证据位置（测试汇总行、PDF 字节输出、远端 sha）
