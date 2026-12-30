# 实施记录：合并导出插件 PR + 水印字号/密度修复

- 实施日期：2026-12-08 ~ 2026-12-09
- 计划：`docs/superpowers/history/2026-12-08-merge-export-plugins-pr/2026-12-08-merge-export-plugins-pr-plan.md`
- 设计：`docs/superpowers/history/2026-12-08-merge-export-plugins-pr/2026-12-08-merge-export-plugins-pr-design.md`
- 合并对照点：`707d37a`（水印字号提交后取，用于校验插件合入的零变更约束）

## 一、提交清单

| 提交 | 类型 | 说明 |
| --- | --- | --- |
| `707d37a` | feat(core) | 水印支持配置字号（8–72pt，默认 12pt） |
| `fce504a` | feat(marketplace) | 合入 Excel / PDF / OFD 三款官方导出插件 (#IL1DEK #IL1DEL #IL1DHY) |
| `a86e5ed` | fix(canvas) | 水印自定义密度瓦片输入校验 |

约束复核：`git diff 707d37a fce504a -- packages/core packages/canvas services/render` 为空，插件合入对 core / canvas / render 零改动。

## 二、Task W：水印字号

`fontSize` 以 **pt** 表达（与密度以 mm 表达互不混淆），默认 12pt（等价历史 16 CSS px）。

- `packages/core/src/designer/types.ts`：`WatermarkOptions.fontSize?: number`
- `packages/core/src/render/watermark.ts`：`WATERMARK_DEFAULTS` 增 `minFontSize: 8` / `maxFontSize: 72`；新增导出 `resolveFontSize()`；`resolveWatermarkLayout` 由写死改为解析配置
- `packages/contract/src/schema/template.ts`：`watermarkSchema.fontSize`
- `packages/canvas/src/shell/watermark.ts`：「密度」上方新增字号步进器（min 8 / max 72 / step 1），支持恢复默认
- `packages/core/src/i18n/messages/shell-{zh,en,th}.ts` + `locale-keys.json`：补 `watermark.k553`

字号与瓦片尺寸相互独立：预设只改疏密，不随字号缩放。

> 注意：`packages/canvas` 经 `@worm-print-platform/core` 解析到 `packages/core/dist`，改 core 的 i18n 后必须先重建 core，否则 canvas 测试读旧产物并报 `[i18n] missing key`。

## 三、Task 1–6：合入三款导出插件

从 PR 仓 `/Users/worm/worm/worm-print-platform-pr-1` 分支 `pr-1-export-plugins` 挑取：

- 已提交内容：`git archive` 按白名单解包（marketplace 索引、三款插件目录、marketplace 解析层、文档、根配置）
- 未提交内容：`git diff HEAD -- <白名单文件>` 导出补丁后 `git apply`（本轮改动前的 PR 分支工作区改动，全部落在插件目录与文档内）

**明确排除的白名单外文件**：`packages/core/src/print/units.ts`、`packages/core/src/print/__tests__/exports.spec.ts`、`services/render/{README.md,package.json,src/export-pdf.pixel-parity.integration.test.ts}`、`package-lock.json`。core 侧所需的 `PT_PER_MM` / `mmToPoints` / `pointsToMm` / `PrintTemplateData` / `PrintTemplateElement` 在 master 已存在（`print/units.ts` 已是 `unit-system.ts` 的转发层，`PrintTemplateData` 是 `TemplateData` 的别名导出）。

产物由 master 现源码重建：`npm run build -w` 三款插件 + `node packages/marketplace/scripts/gen-catalog.mjs` + `@worm-print-platform/marketplace`。

> `verify:marketplace:release` 读取 **Git 暂存区**，新插件在 `git add` 之前必然报「白名单文件未纳入 Git」，需先暂存再校验。

## 四、Task 7：水印自定义密度

复现脚本结论（A~F 六条可疑点）：

| 编号 | 结论 | 处理 |
| --- | --- | --- |
| A 清空输入框落 0 | **复现**：`Number('') === 0`，面板回显 0，渲染兜到下限 | 修 |
| B 负数 / 巨值 / NaN | **复现**：`-5`、`1e9` 原样落盘；`NaN` 经 JSON 化为 `null` | 修 |
| C 预设判定 `< 0.01` 误判 | **未复现**：输入 68.79/47.63 仍识别为 medium | 不改 |
| D 改颜色把历史 px 模板就地迁移 | **未复现**：改颜色后模板水印原样保留 | 不改 |
| E 面板 min 与渲染下限不同源 | **未复现**：均为 37.0417 / 26.4583 | 不改（顺带显式给出 max=1000） |
| F 迁移只换算不夹取 | 与面板输入无关，本轮不动 | 不改 |

修复要点（仅 `packages/canvas/src/shell/watermark.ts`）：

1. `tileMm()` 对非有限数一律按缺省处理——否则非法值会被当成「已配置」传给求解，用户后续输入被钳在下限
2. 新增 `commitTile()`：空串视为未填不落盘；非有限数不落盘；有值夹到 core 同一下限并保留 4 位小数
3. 输入框 `step` 由 1 调为 0.1，并补 `max: 1000`

新增验收用例 `packages/canvas/src/shell/__tests__/watermark-custom-density.spec.ts`（5 条），渲染侧断言走公开的 `resolveWatermarkLayout`（`resolveTileSize` 为 core 内部函数，未导出）。

## 五、全量测试结果（最终一轮，均在提交后执行）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `npm run build` | 0 | 全部 workspace 构建通过 |
| `npm run test` | 0 | **307 文件 / 3207 用例全绿**，0 失败 |
| `npm run test:pagination` | 0 | 15 文件 / 248 用例全绿（core 9 文件 231 用例、render 6 文件 17 用例） |
| `npm run verify:marketplace:release` | 0 | 5 个插件门禁通过：echarts v1.6.7、data-preview v0.1.0、export-xlsx v0.1.0、export-pdf v0.1.0、export-ofd v0.1.0 |

分 workspace 用例数：core 1674（119 文件）、i18n 14、plugin-kit 14、contract 120、mcp 97、echarts 112、canvas 573（62 文件）、client 250、render 79、skills 38、marketplace 72、plugin-echarts 112、plugin-data-preview 24、plugin-export-xlsx 7、plugin-export-pdf 12、plugin-export-ofd 9。

## 六、实施中踩到的坑

1. **canvas 测试必须用对 vitest 版本**：仓库根目录的 `npx vitest` 是 v5.1.0 且不读包内 `vitest.config.ts`，`setupFiles` 中的 `setLocale('zh-CN')` 不执行，locale 停在 en-US，所有依赖中文标签的用例全红。正确姿势是 `cd packages/canvas && npx vitest run src/...`（v1.6.1）。
2. **canvas 读 core 的 dist**：改 core 源码后不重建，canvas 测试读到旧产物。
3. **`verify:marketplace:release` 读暂存区**：新插件必须先 `git add` 才能通过。

## 七、遗留与建议（未处理）

1. `docs/plugin-market-spec.md` §2.2、§4 与三款新插件事实冲突（写「export 类型当前无实例」「单文件 ESM dist/marketplace.js，external 仅 core 与 plugin-kit」；实际入口 `dist/index.js`、external 含 `exceljs` / `pdf-lib` / `@pdf-lib/fontkit` / `fflate`），建议单独提交修正。
2. 三款插件 `peerDeps` 与 `minCoreVersion` 均为 `1.6.7`，master 若继续改 core 行为而不升版本，已发布版本与仓库内行为会分叉。
3. `migrate.ts` 的 `migrateWatermarkTile` 只换算不夹取（上表 F 条），与面板下限口径不完全一致，建议单列处理。
