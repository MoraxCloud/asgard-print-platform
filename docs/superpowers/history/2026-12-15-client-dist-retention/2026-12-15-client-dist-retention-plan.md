# 客户端打包产物版本保留 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 每次构建客户端后，`clients/client/dist` 只保留最近 3 个版本的产物。

**Architecture:** 独立脚本按文件名版本号分组、semver 降序保留前 3 组并删除其余；根 pack 脚本在 electron-builder 之后调用它。脚本纯函数化（`planPrune(entries, keep)`），便于单测。

**Tech Stack:** Node ESM、Vitest。

**Spec:** `docs/superpowers/history/2026-12-15-client-dist-retention/2026-12-15-client-dist-retention-design.md`

## Global Constraints

- 只删 `clients/client/dist` 下按版本命名的文件；目录与非版本文件不动。
- 保留最新 3 个版本（含本次构建）；`--keep N` 可覆盖，`--dry-run` 只打印。
- 不新增第三方依赖；版本比较用数字分段。
- 文件名解析失败跳过并告警，绝不删除。

## Review Focus

1. **预发布版本**（`1.7.0-beta.1`）：数字分段比较要能排序且不与 `1.7.0` 混淆。
2. **同版本多文件**（dmg/zip/blockmap/yml）：整组一起保留或删除，不能只删一半。
3. **非版本文件**（`mac-arm64/` 目录、`builder-debug.yml`）：必须原地不动。
4. **不足 3 个版本 / 空目录 / dist 不存在**：静默成功，不报错。
5. **解析失败的文件名**：保留并告警。

---

### Task 1: prune 计划函数与删除执行（TDD）

**Files:**
- Create: `clients/client/scripts/prune-dist.mjs`
- Test: `clients/client/scripts/prune-dist.test.mjs`

**Interfaces:**
- `parseVersion(fileName: string): string | null` — 从 `WormPrintClient-<version>-<os>-<arch>.<ext>`（及同级 `.blockmap`/`.yml` 关联文件）解析版本。
- `planPrune(fileNames: string[], keep: number): { keep: string[]; remove: string[]; skipped: string[] }`
- CLI：`node scripts/prune-dist.mjs [--keep N] [--dry-run] [--dir <path>]`

- [ ] **Step 1: 写失败测试**

```js
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseVersion, planPrune, pruneDir } from './prune-dist.mjs'

describe('prune-dist', () => {
  it('按版本分组保留最新 3 个（含预发布）', () => {
    const files = ['WormPrintClient-1.7.0-mac-arm64.dmg','WormPrintClient-1.7.0-mac-arm64.zip','WormPrintClient-1.7.0-mac-arm64.dmg.blockmap','WormPrintClient-1.7.0-beta.1-mac-arm64.dmg','WormPrintClient-1.6.10-mac-arm64.dmg','WormPrintClient-1.5.0-mac-arm64.dmg','WormPrintClient-1.4.0-mac-arm64.dmg','latest-mac.yml','builder-debug.yml']
    const plan = planPrune(files, 3)
    expect(plan.keep).toEqual(['1.7.0','1.7.0-beta.1','1.6.10'])
    expect(plan.remove).toEqual(['WormPrintClient-1.5.0-mac-arm64.dmg','WormPrintClient-1.4.0-mac-arm64.dmg'])
    expect(plan.skipped).toEqual(['latest-mac.yml','builder-debug.yml'])
  })
  it('同版本整组保留/删除', () => { /* 1.6.10 的两个文件都保留或都删除 */ })
  it('dist 不存在或不足 keep 个版本时静默成功', () => { /* pruneDir 不抛错 */ })
  it('真实删除：5 个版本只留 3 个', () => { /* 临时目录 + pruneDir(dir, 3) */ })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test -w @worm-print-platform/client -- prune-dist`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

- `parseVersion`：正则 `^WormPrintClient-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-`，兼容后缀 `.dmg`/`.zip`/`.exe`/`.AppImage`/`.deb`/`.rpm`/`.blockmap`。
- 比较：先比三段数字，再按 prerelease 规则（有 prerelease < 同号正式版）。
- `planPrune`：分组 → 版本降序 → 前 `keep` 组保留 → 其余组内全部文件进 `remove` → 未解析的进 `skipped`。
- `pruneDir(dir, keep, dryRun)`：读目录（不存在直接返回），对文件执行计划，`unlinkSync` 删除，打印 `[prune-dist] 删除 …`。
- CLI 解析 `--keep`（默认 3）、`--dry-run`、`--dir`（默认 `clients/client/dist`，相对仓库根解析）。

- [ ] **Step 4: 运行确认通过**

Run: `npm run test -w @worm-print-platform/client -- prune-dist`
Expected: PASS；再跑 `npm run test -w @worm-print-platform/client` 全绿。

- [ ] **Step 5: 提交**

```bash
git add clients/client/scripts/prune-dist.mjs clients/client/scripts/prune-dist.test.mjs
git commit -m "feat(client): 打包产物只保留最近三个版本"
```

---

### Task 2: 接入打包脚本

**Files:**
- Modify: `package.json`（根，`pack:client*` 与新增 `prune:client`）

- [ ] **Step 1: 改脚本**

`pack:client`、`pack:client:mac`、`pack:client:win`、`pack:client:linux` 末尾追加 `&& node clients/client/scripts/prune-dist.mjs`；新增 `"prune:client": "node clients/client/scripts/prune-dist.mjs"`。

- [ ] **Step 2: 验证**

Run: `npm run prune:client -- --dry-run`
Expected: 输出计划（dist 不存在时静默成功）。

- [ ] **Step 3: 提交**

```bash
git add package.json
git commit -m "chore(build): 客户端打包后自动清理旧版本产物"
```
