# 合并 export 插件 PR 到 master 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `worm-print-platform-pr-1` 仓 `pr-1-export-plugins` 分支的 Excel / PDF / OFD 三款导出插件合入 master，core、canvas、render 保持 master 原样。

**Architecture:** master 分支上按路径白名单从 PR 仓（含工作区未提交状态）挑取插件目录与 marketplace 索引/解析改动，随后在 master 工作区重装依赖、重新生成 `catalog.generated.ts`、重建全部 dist，最后按根脚本跑全量构建与测试。

**Tech Stack:** npm workspaces、tsup、vitest、Node.js 脚本（`gen-catalog.mjs`、`verify-marketplace-release.mjs`）。

**Spec:** `docs/superpowers/history/2026-12-08-merge-export-plugins-pr/2026-12-08-merge-export-plugins-pr-design.md`

## Global Constraints

- core / canvas / render 零变更：`git diff <对照点> -- packages/core packages/canvas services/render` 必须为空。对照点在 **Task W 合并提交之后**取，Task W 自身对 core / canvas / contract 的改动不计入本次合并。
- Task W（水印字号）与本次合并**分两个提交**，不得混提。
- 插件内 `mmToPoints` / `pointsToMm` / `PT_PER_MM` 一律用 master 已有导出，不新增 core 代码，也不在插件里重写换算。
- `services/render` 不得依赖任何插件包；PR 的 `export-pdf.pixel-parity.integration.test.ts` 与 render `package.json` 改动不带入。
- 产物（`catalog.generated.ts`、各 `dist`、`package-lock.json`）必须由 master 工作区重新生成，不得直接沿用 PR 仓产物。
- 文件 UTF-8 无 BOM；提交信息中文。
- **前置阻塞**：master 工作区当前有 15 个未提交文件（分页安全余量、canvas、contract、i18n），是用户在另一会话中的在飞改动。Task 0 必须等其完成并落库后才能开始。

## Review Focus

1. 挑取后 `packages/core`、`packages/canvas`、`services/render` 的 diff 相对对照点为空 —— 这是本次合并唯一硬边界。
2. `catalog.generated.ts` 必须来自 `gen-catalog.mjs`，不得手工编辑；插件 dist 与 lock 同理。
3. 根 `package.json` 只追加 `build` / `test` 的 workspace 段，其余脚本不动。
4. `npm install` 的 lock 变更需确认没有引入与 master 不兼容的依赖升级。
5. 慢用例（`parity.slow.spec.ts`）失败必须如实报告，不得跳过或删除。

---

### Task W: 水印文字大小配置（独立前置任务）

**范围**：给水印新增可配置字号，默认 12pt，可调 8–72pt，步进 1。密度预设只改平铺疏密、不随之缩放瓦片尺寸。
**独立提交**：本任务单独一个提交，不与合并混提；完成后 Task 0 记录的对照点即包含本次改动。

**Files:**
- Modify: `packages/core/src/designer/types.ts`（`WatermarkOptions` 加 `fontSize?: number`）
- Modify: `packages/core/src/render/watermark.ts`（`WATERMARK_DEFAULTS` 加 `fontSizeMin/fontSizeMax`，`resolveWatermarkLayout` 读配置值并夹取）
- Modify: `packages/core/src/render/watermark.test.ts`（新增字号用例）
- Modify: `packages/contract/src/schema/template.ts`（`watermarkSchema` 加 `fontSize`）
- Modify: `packages/canvas/src/shell/watermark.ts`（面板加字号 stepper + reset）
- Modify: `packages/core/src/i18n/messages/shell-{zh,en,th}.ts`、`packages/core/src/i18n/locale-keys.json`（新增一个 key）

**Interfaces:**
- Consumes: `WatermarkOptions`、`WATERMARK_DEFAULTS`、`ResolvedWatermark.fontSizePt`（字段已存在，只是当前恒为默认值）
- Produces: 模板 JSON `watermark.fontSize`（pt，可缺省）；`resolveWatermarkLayout` 返回的 `fontSizePt` 取配置值并夹取到 `[fontSizeMin, fontSizeMax]`

- [ ] **core 类型 + 默认值**：`WatermarkOptions` 加
      `/** 字号（pt，默认 12，范围 8–72） */ fontSize?: number`；
      `WATERMARK_DEFAULTS` 保留 `fontSize: 12`，新增 `fontSizeMin: 8`、`fontSizeMax: 72`；
      **同步修正该常量上方注释**「瓦片字号固定 12pt…密度只改变平铺疏密，不改字体大小」——改为「字号缺省 12pt，可在 8–72pt 内配置；密度只改变平铺疏密」。
- [ ] **core 解析**：`resolveWatermarkLayout` 里把
      `fontSizePt: WATERMARK_DEFAULTS.fontSize` 换成
      `fontSizePt: clampFontSize(wm?.fontSize)`，
      新增私有 `clampFontSize(v)`：非有限数 → 默认 12；否则 `Math.min(72, Math.max(8, round4(v)))`。
      不改 `renderWatermarkTileSvg`——它已经读 `layout.fontSizePt` 输出 `font-size="N pt"`。
- [ ] **core 测试**：`watermark.test.ts` 新增三条：
      ① `fontSize: 24` → `fontSizePt === 24` 且 SVG 含 `font-size="24pt"`；
      ② 越界 `fontSize: 200` / `1` 分别夹到 72 / 8；
      ③ 现有 `expect(dense.fontSizePt).toBe(WATERMARK_DEFAULTS.fontSize)` 保留原意（密度预设不传字号即仍是 12）。
- [ ] **契约**：`watermarkSchema` 加 `fontSize: z.number().finite().positive().optional()`，位置紧挨 `tileUnit`。
- [ ] **设计器面板**：`packages/canvas/src/shell/watermark.ts`
      —— `commit()` 的 `base` 加 `fontSize: wm?.fontSize ?? WATERMARK_DEFAULTS.fontSize`（漏了会被浅合并清空）；
      —— `view` 加 `fontSize: wm?.fontSize ?? WATERMARK_DEFAULTS.fontSize`；
      —— 在「密度」字段**之前**插入字号字段：`field(tr(ctx, 'watermark.k553'), stepper({ value: wm?.fontSize ?? 12, min: 8, max: 72, step: 1, onCommit: v => commit({ fontSize: v }) }), undefined, wmReset('fontSize'))`。
      `stepper` 从 `./controls` 导入（该文件已导入 `colorTrigger, divider, field, resetButton`）。
- [ ] **i18n**：`shell-zh` 加 `'watermark.k553': "字号"`，`shell-en` 加 `"Font size"`，`shell-th` 加对应泰文，`locale-keys.json` 的 watermark 段补 `"watermark.k553"`。
- [ ] **验证**：
      `npm run test -w @worm-print-platform/core`（含 watermark.test.ts）、
      `npm run test -w @worm-print-platform/canvas`（水印面板两个既有 spec 不得回归）、
      `npm run test -w @worm-print-platform/contract`、
      `npm run build -w @worm-print-platform/core`。
- [ ] 单独提交：`feat(core): 水印支持配置字号（8–72pt，默认 12pt）`。

---

### Task 0: 等待 master 在飞改动落库

**Files:** 无（只做状态确认）

- [ ] `cd /Users/worm/worm/worm-print-platform && git status --short --untracked-files=all`，除本计划与设计文档外无其他改动。
- [ ] `git log -1 --format='%h %s'` 记录对照点 HASH，写入后续任务的比对基准。
- [ ] 若在飞改动包含分页行为变更，`npm run test:pagination` 全绿后由用户自行提交，本任务不代提交。

**Interfaces:**
- Consumes: 无
- Produces: 对照点 HASH（后续 Task 3、Task 5 比对基准）

---

### Task 1: 按路径白名单挑取 PR 内容

**Files:**
- Copy from PR 仓: `marketplace/plugins/export-xlsx/`、`marketplace/plugins/export-pdf/`、`marketplace/plugins/export-ofd/`（整目录，含 README 与 dist）、`marketplace/marketplace.json`、`packages/marketplace/src/resolve.ts`、`packages/marketplace/src/resolve.test.ts`、`packages/marketplace/src/index-data.test.ts`、`docs/guide/08-plugin-dev.md`、`.gitignore`、`package.json`

- [ ] 在 PR 仓 `git status --short --untracked-files=all` 确认可带入的改动集合：13 个插件目录内改动 + 5 个市场/文档改动；不得出现 `packages/core`、`services/render`。
- [ ] **已提交部分**在 master 执行（PR 仓分支 = `origin/pr-1` = `a66af21`）：
      `git -C /Users/worm/worm/worm-print-platform-pr-1 archive pr-1-export-plugins -- \
        marketplace/plugins/export-xlsx marketplace/plugins/export-pdf marketplace/plugins/export-ofd \
        marketplace/marketplace.json packages/marketplace/src/resolve.ts packages/marketplace/src/resolve.test.ts \
        packages/marketplace/src/index-data.test.ts docs/guide/08-plugin-dev.md .gitignore package.json \
        | tar -x -C /Users/worm/worm/worm-print-platform`
- [ ] **未提交部分**（archive 不含）只在插件目录内，对 13 个文件用
      `git -C <pr 仓> diff HEAD -- <path>` 导出补丁，在 master `git apply`；应用失败即停下排查，不 `--force`、不 `-3`。
      白名单内的 `docs/guide/08-plugin-dev.md` 与 `marketplace/plugins/export-*/README.md` 的未提交改动一并带上。
- [ ] `git apply --check` 全部通过后再统一应用。
- [ ] 应用后执行 `git status --short --untracked-files=all` 核对：改动路径集合 ⊆ 白名单，且不出现 `packages/core`、`packages/canvas`、`services/render`。

**Interfaces:**
- Consumes: Task 0 的对照点 HASH
- Produces: 工作区中的插件目录与 marketplace 索引改动（未提交）

---

### Task 2: 修正插件内的 core 符号引用

**Files:**
- Modify（如需）: `marketplace/plugins/export-{xlsx,pdf,ofd}/src/*.ts`、`dist/index.d.ts`

- [ ] `grep -rn "mmToPoints\|pointsToMm\|PT_PER_MM\|PT_PER_INCH" marketplace/plugins/export-*/src`，确认全部符号在 `packages/core/src/unit-system.ts` 中已导出。
- [ ] `npm run build -w @worm-print-platform/core` 后执行 `npx tsc --noEmit -p marketplace/plugins/export-pdf/tsconfig.json` 与另外两个插件同款命令；有类型错误说明符号缺失，回到用户决策，不自行加 core 代码。
- [ ] 若校验通过则本任务无代码改动，记录结论。

**Interfaces:**
- Consumes: master `packages/core/src/unit-system.ts` 导出的 `mmToPoints` / `pointsToMm` / `PT_PER_MM` / `PT_PER_INCH`
- Produces: 三个插件可直接依赖 master core 的结论

---

### Task 3: 重装依赖并重建索引与产物

**Files:**
- Modify: `package-lock.json`、`packages/marketplace/src/catalog.generated.ts`、各包 `dist/`

- [ ] `npm install`，观察新增依赖（`exceljs`、`pdf-lib`、`@pdf-lib/fontkit`、`fflate`）以及是否有无关版本跃迁。
- [ ] `node packages/marketplace/scripts/gen-catalog.mjs`，`git diff packages/marketplace/src/catalog.generated.ts` 应只含三条新插件条目。
- [ ] `npm run build -w @worm-print-platform/plugin-export-xlsx -w …-pdf -w …-ofd -w @worm-print-platform/marketplace`（分开执行），确认 `dist/index.js`、`dist/index.d.ts`、`dist/i18n/*.json` 全部生成。
- [ ] 核对 `packages/marketplace/dist/*.js` 中的 chunk 引用与 `dist/` 实际文件一致。

**Interfaces:**
- Consumes: Task 1 的插件源码、Task 2 的符号结论
- Produces: 可入库的 lock、catalog、dist

---

### Task 4: 零变更自检

**Files:** 无

- [ ] `git diff <对照点 HASH> --stat -- packages/core packages/canvas services/render` 输出为空，否则立即回滚该路径的意外改动。
- [ ] `git status --short` 中 `package.json` 的 diff 只含 `build` / `test` 两行变化（`git diff package.json`）。

**Interfaces:**
- Consumes: Task 0 对照点、Task 1~3 工作区状态
- Produces: 边界证明

---

### Task 5: 全量构建与测试

**Files:** 无（只跑命令）

- [ ] `npm run build` 全绿。
- [ ] `npm test` 全绿；记录耗时与慢用例。
- [ ] `npm run test:pagination` 全绿。
- [ ] `npm run verify:marketplace:release` 全绿（三款插件 `files` 均已入库）。
- [ ] 任一项失败：记录具体用例与报错原文，不跳过、不删用例，回到用户决策。

**Interfaces:**
- Consumes: Task 3 产物
- Produces: 验收证据（命令、退出码、用例统计）

---

### Task 6: 中文提交

**Files:** 无

- [ ] `git add -A` 后 `git diff --cached --stat` 复核改动面；确认无 `packages/core`、`packages/canvas`、`services/render`。
- [ ] 提交信息：`feat(marketplace): 合入 Excel / PDF / OFD 三款官方导出插件 (#IL1DEK #IL1DEL #IL1DHY)`，正文说明「产物由 master 重建、core/canvas 零变更」。
- [ ] 不 push，等用户确认。

**Interfaces:**
- Consumes: Task 5 验收证据
- Produces: 单个提交

---

### Task 7: 排查并修复水印「自定义密度」异常

**定位**：用户报告当前设计器里水印的**自定义瓦片宽高设置存在异常**，要求放到所有任务最后排查修复。此时 Task W 已落库、合并已提交，core / canvas 的零变更冻结解除。

**已知可疑点（尚未复现，逐条验证，不得先改后猜）：**

| # | 位置 | 可疑行为 |
| --- | --- | --- |
| A | `packages/canvas/src/shell/watermark.ts:150-165` | 自定义瓦片宽/高用裸 `<input type="number">`，`onChange` 写 `commit({ tileWidth: Number(value) })`。**清空输入框**时 `Number('') === 0`，0 会被直接落盘；渲染侧 `clampTile` 会兜到下限，但**面板回显会是 0**，看起来像「设置没生效」。 |
| B | 同上 | 只设了 `min`、没设 `max`，也没做有限性校验；输入 `-5`、`1e9`、`abc` 时分别落盘负数 / 巨值 / `NaN`。`NaN` 落盘后 JSON 序列化为 `null`，模板里出现脏值。 |
| C | `watermark.ts:37-41` | `density` 判定用 `Math.abs(preset - w) < 0.01` 严格匹配。用户输入 `68.7917` 的四舍五入值（如 `68.79`）就会被判为 `custom`，**明明和 medium 预设等价却显示自定义**。 |
| D | `watermark.ts:58-59` | `commit()` 把 `tileMm()` 换算后的值整体写回。历史模板（`tileUnit` 缺省、px 语义）一旦触发任意一次 `commit`（改颜色也算），瓦片就被**就地换算成 mm 并打上 `tileUnit:'mm'`**——这原本是 `migrate.ts` 迁移的职责，面板侧偷偷迁移了。 |
| E | `packages/core/src/render/watermark.ts:60-72` | `resolveTileSize` 对 `tileUnit:'mm'` 走 `clampTile(value, fallback, minMm)`，但 `minMm` 传的是 `WATERMARK_DEFAULTS.minTileWidth`(37.0417)/`minTileHeight`(26.4583)。**输入框 `min` 提示的值与渲染夹取值同源吗**——需确认面板 min 与 core 下限是否一致，不一致就会出现「面板说合法、渲染偷偷改」。 |
| F | `packages/core/src/designer/utils/migrate.ts:51-58` | `migrateWatermarkTile` 只在 `tileUnit !== 'mm'` 时换算，但**不夹取到下限**；260×180px → 68.79×47.63mm 没问题，但若历史模板存了小于下限的 px 值，迁移后仍小于 mm 下限，两处口径不一致。 |

- [ ] **复现**：先用现有 `packages/canvas/src/shell/__tests__/watermark-*.spec.ts` 的 `paintPanel` 夹具写一次性复现用例（或直接在 `npm run dev` 下打开属性台手动试），按 A→F 逐条确认「是 / 不是」。**没有复现成功的一律不改**。
- [ ] **列结论**：把每条的可复现性、根因、影响面（是否改变存量模板出纸）记录在实施日志里，再按用户确认的范围修。
- [ ] **修复**（仅针对确认复现的条目；以下为各条的建议改法，未经确认不外扩）：
      —— A/B：抽 `readTileMm(input, fallback)`：空串 / 非有限数字 → 直接 return 不落盘（保持原值）；否则夹到 `[min, max]` 后 `round4` 再 `commit`。
      —— C：预设判定改为「与某预设相差 < 0.01 即视为该预设」，同时输入框 `step` 从 `1` 改为 `0.0001` 以上精度，避免用户输入被 step 吸附到粗糙值。
      —— D：明确「面板不该承担迁移」——若确认是有意为之，就在 `commit()` 上方补注释说明并加用例锁定；若确认是 bug，改为仅在用户主动改密度时才写 `tileUnit`。
      —— E/F：统一到单一常量源，`WATERMARK_DEFAULTS.minTileWidth/minTileHeight` 既做面板 `min` 也做渲染夹取；`migrate` 换算后同样夹取。
- [ ] **回归**：`npm run test -w @worm-print-platform/core`、`-w @worm-print-platform/canvas`、`-w @worm-print-platform/contract` 全绿；若触及分页无关的渲染输出，另跑 `npm run test:pagination` 确认无牵连。
- [ ] 单独提交：`fix(canvas): 水印自定义密度输入异常`（正文逐条列出 A–F 的复现结论与改法）。

**Interfaces:**
- Consumes: Task W 的水印字号改动、Task 0~6 的合并结果
- Produces: 水印自定义密度行为结论 + 修复提交

---

## 附：待用户拍板的范围外发现

以下三项不在白名单内，实施时不动，仅记录：

1. **`docs/plugin-market-spec.md` 与新插件事实冲突**：§2.2 写 `export` 类型「当前无实例，为规划预留」（:88），§4 写插件产物「单文件 ESM `dist/marketplace.js`，external 白名单仅 core 与 plugin-kit」（:120）；三款新插件入口是 `dist/index.js` 且 external 含 `exceljs` / `pdf-lib` / `@pdf-lib/fontkit` / `fflate`。合并后规范失真，建议单独提交修正。
2. **core 版本与市场门槛**：插件 `peerDeps` 与 `minCoreVersion` 均为 `1.6.7`，若 master 后续改动 core 行为而不升版本，已发布 1.6.7 与仓库内行为会分叉。
3. **`verify:marketplace:release`**：已纳入 Task 5 验收，要求三个插件 `files`（`dist`、`plugin.json`、`README.md`）全部入库。
