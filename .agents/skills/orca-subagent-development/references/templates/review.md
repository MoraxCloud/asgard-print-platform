# T<n> 盲审

## 范围

- 需求条目：<引用 plan/design 的条目>
- 审阅对象：`<base_sha>..<head_sha>` 的 diff
- 输入：需求条目、diff、验收清单、原始证据（不含实施者结论）

## 判定

`PASS`（只允许 PASS / BLOCK / ENV-FAIL / UNKNOWN 之一）

## 阻塞项

- 文件:行 — 问题 — 证据 — 建议动作

## 复跑命令

- `<命令>` → 退出码 `<n>`，输出摘要：
- 优先复跑 brief `done` 中的定向命令；包内改动至少复跑对应 workspace 的 build/test

## 证据缺口

- 无法自行复跑的项目，标注「名义独立」
