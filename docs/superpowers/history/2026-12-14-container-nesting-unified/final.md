# 最终全量验收（容器嵌套）

日期：2026-12-15
计划：`docs/superpowers/history/2026-12-14-container-nesting-unified/2026-12-14-container-nesting-unified-plan.md`（Task 21）
分支：master

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `npm run build` | 全工作区构建成功 | 0 |
| `npm test -w @worm-print-platform/core` | 148 文件 / 2005 用例通过 | 0 |
| `npm test -w @worm-print-platform/contract` | 14 文件 / 154 用例通过 | 0 |
| `npm test -w @worm-print-platform/plugin-kit` | 3 文件 / 14 用例通过 | 0 |
| `npm test -w @worm-print-platform/canvas` | 82 文件 / 684 用例通过 | 0 |
| `npm test -w @worm-print-platform/mcp` | 8 文件 / 101 用例通过 | 0 |
| `npm run test -w @worm-print-platform/render` | 19 文件 / 90 用例通过（真实 Chromium） | 0 |
| `npm test -w @worm-print-platform/client` | 33 文件 / 261 用例通过 | 0 |
| `npm run test:pagination` | 6 文件 / 18 用例通过 | 0 |
| `npm run test:table-compat` | A1×10 + A2–A6 共 15 项 PASS；`--suite=designer` D1 PASS | 0 |
| `npm run export:lab` | 22/22 PASS（PDF/OFD 双路径） | 0 |

总体结论：全部命令退出码 0，验收矩阵全绿。

## 规范逐条自检

- [x] 存量模板零迁移、HTML 逐字不变：A1 十个真实模板基线逐字一致（`table-compat.md`）。
- [x] 叶子白名单与组合常量只有 core 一份：canvas / plugin-kit 只消费 core 导出的能力与校验，未复制常量。
- [x] 三层注册：`defineElementPlugin`（core 容器能力）+ `defineElementUI`（plugin-kit 容器 UI）+ `element-definitions`（canvas 元素定义）。
- [x] 结构容量 3/3/4、路径两级上限、4 MiB 上限：core 结构校验与路径测试覆盖（core 全量通过）。
- [x] 深度固定、行列网格禁止 children：contract 语义校验用例通过（contract 154 用例）。
- [x] `_loopItems` 序列化前删除：`DesignerStore.getTemplateJson` 删除运行时字段，store 测试覆盖。
- [x] 单元克重、字号分组、密度倍率、网格选中样式保持原样：A1 逐字基线 + canvas 684 用例通过。

## 验收中修复的真实缺陷

见 `three-ends.md`：`layoutContainer` 缺 `binding.bind`、生产管线绑定前未注册容器插件、harness 文本表达式写成 `{{name}}`。
