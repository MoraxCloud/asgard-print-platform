# 采样登记表统一设计 · 独立验证工作区

对 `docs/superpowers/history/2026-12-10-sample-registration-unified/2026-12-10-sample-registration-unified-design.md` 做 10 轮独立验证迭代。原始设计稿只读，任何迭代都不修改它。

## 基线

- 原始文件 SHA-256 记录在 `baseline.sha256`。
- 每轮开始前的完整文档快照保存在 `iterations/iter-NN/design.before.md`，结束后的快照保存在 `iterations/iter-NN/design.after.md`。
- `working/design.md` 是唯一可写的演进副本，从原始文档复制而来。

## 定稿提升

- 第 10 轮结束后的设计（`working/design.md`，与 `iterations/iter-10/design.after.md` 逐字相同）已定稿并提升为正式 spec：`docs/superpowers/history/2026-12-10-sample-registration-unified/2026-12-10-sample-registration-unified-design.md`。
- `baseline.sha256` 与 `iterations/*` 下的历史快照、evidence 继续作为验证证据保留，不随定稿改写。
- 2026-12-11 范围收窄（v1.1）：正式 spec 已将 D（流式列表复合项）正文迁出存档至 `docs/superpowers/history/2026-12-11-flow-list-composite-item-archive/2026-12-11-flow-list-composite-item-archive-design.md`；本期实现范围收窄为 A/B/C，D 未获 owner 批准不得开发。10 轮 188 例证据（含 D 的第 8、9 轮）继续保留。

## 验证口径

1. 每轮只验证一组可判定的设计主张（算法、契约、迁移、组合规则）。
2. 先写失败的 vitest 用例，确认失败原因，再写最小原型实现使其通过。
3. 只有用例通过的方案才在 `ledger.md` 中标记为「可用」；未覆盖或无法在隔离环境验证的部分标记为「未验证」，并写明原因。
4. 每轮结束后把新增/修改的源码与测试复制到 `iterations/iter-NN/harness/`，把测试输出写入 `iterations/iter-NN/evidence/`，保证每轮结果独立留存。
5. 发现设计缺陷时只修改 `working/design.md` 与后续快照，不改原始文件；在 `ledger.md` 和该轮 `notes.md` 记录差异。

## 目录

```text
baseline.sha256                 原始文档哈希
ledger.md                       10 轮总账与文档变化记录
working/design.md               演进中的设计副本
harness/                        可执行原型的累积工作区
  vitest.config.ts
  tsconfig.json
  src/                          记录网格、复选框、单元格容器、流式复合项原型
  tests/                        与项目同风格的 *.test.ts
iterations/iter-NN/
  design.before.md              本轮开始前快照
  design.after.md               本轮结束后快照
  notes.md                      本轮假设、发现、文档改动
  harness/                      本轮新增/修改的源码与测试副本
  evidence/                     本轮测试命令与输出
```

## 运行

在仓库根目录执行：

```bash
npx vitest run --config docs/superpowers/history/2026-12-10-sample-registration-unified/harness/vitest.config.ts
```

单轮证据同时保存到对应 `iterations/iter-NN/evidence/`。

## 边界

- 本工作区只验证纯逻辑、数据契约、迁移映射与组合规则，不修改 `packages/`、`services/`、`clients/` 的产品代码。
- 设计器 UI、三端真实出纸、字体与手工验收不在隔离环境内验证，除非某轮明确建立可执行的替代检查。
