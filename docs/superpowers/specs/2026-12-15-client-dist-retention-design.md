# 客户端打包产物版本保留设计

## 意图
`clients/client/dist` 每次打包都会累积各版本安装包。要求每次构建客户端后只保留最近 3 个版本，历史版本全部删除。

## 目标 / 非目标
- 目标：打包结束后自动清理 `clients/client/dist` 中旧版本产物；可手动 `prune:client`；可 `--keep N` / `--dry-run`。
- 非目标：不清理 `out/`（只存当前构建）、不清理绿色目录（`mac-arm64/` 等每次覆盖）、不清理 `node_modules` 缓存、不涉及 CI artifact 保留策略。

## 约束
- 版本号来自产物文件名：`WormPrintClient-${version}-${os}-${arch}.${ext}`（同版本还可能有 `.blockmap`、`latest-*.yml`）。
- 只删 `dist/` 下按版本命名的文件；目录与非版本文件不动。
- 保留策略：semver 最新的 3 个版本，**包含本次刚构建的版本**。

## 方案（已选定）
独立脚本 `clients/client/scripts/prune-dist.mjs` + 在根 `package.json` 的 4 个 pack 脚本末尾追加调用；配 Vitest 单测（临时目录造 5 个版本验证删除边界）。

## 留给实现者
- 文件名解析失败的条目一律跳过并告警，不删除。
- 版本比较用纯数字分段比较（不引第三方 semver 依赖）。
