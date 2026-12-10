# 合并 export 插件 PR 到 master 设计

- 日期：2026-12-08
- 状态：待用户确认
- 关联：`/Users/worm/worm/worm-print-platform-pr-1` 分支 `pr-1-export-plugins`（= `origin/pr-1`，提交 `a66af21`，基于 `1773f75`）

## 意图与为什么

把 PR 仓上的 Excel / PDF / OFD 三款导出插件合入 master，**core 与 canvas 保持 master 原样**，渲染与分页行为不得因本次合并变化。

PR 在 `1773f75` 分叉，此后 master 前进 5 个提交，含 `9d41290` 全量 mm/pt 单位制重构。PR 已提交部分没有触碰 core / canvas，但其工作区残留了一批未提交改动，其中 `packages/core/src/print/units.ts`（+14 行）与 `services/render/**` 违反「core 不变、render 不依赖插件」的边界。

## 目标与非目标

目标：

1. 三款插件源码、测试、索引条目、marketplace CLI 名称解析合入 master。
2. 插件直接使用 master 已有的单位导出，不新增任何 core 改动。
3. 合并后产物（`catalog.generated.ts`、各包 dist、lock）全部由 master 工作区重新生成。

非目标：不在本次合并里改任何 core / canvas / render 代码；不处理 PR 历史提交里的无关文档；不改插件版本号（`peerDependencies` 的 `^1.6.7` 与 master core 版本 1.6.7 一致）。

反目标：把 PR 里的 dist 构建产物或手改的 `catalog.generated.ts` 直接带入形成「以 PR 为准」的事实。

## 约束

- 单位规范：除 `packages/core/src/unit-system.ts` 外，生产代码不得重新声明单位常量。
- 分层：`render` / `client` 只依赖 core（+ echarts / contract / mcp），插件包不得进入渲染服务的依赖图谱。
- 市场插件 dist 必须入库（Git 源稀疏检出只拿跟踪文件），因此合并后需在本地重建再提交。
- 提交信息、文档一律简体中文。

## 方案对比

### 方案 A：按路径挑取 + 重建产物（已选）

master 分支上执行 `git checkout pr-1-export-plugins -- <白名单路径>`，从 PR 仓（含工作区未提交状态）挑出指定路径，然后重新 `npm install`、重跑 `gen-catalog.mjs`、重建 dist，单提交落库。

- 优点：路径白名单即边界，core / canvas / render 的 diff 可证为空；产物全部来自当前代码。
- 缺点：需人工维护路径清单。

### 方案 B：`git merge pr-1-export-plugins` 后回滚 core

- 缺点：`package-lock.json` 三方合并冲突 11466 行；携带无关历史；回滚 core 后仍需清理散落改动。

### 方案 C：只 cherry-pick `feat(marketplace)` 提交

- 缺点：git 只携带已提交内容，插件目录里未提交的 bug 修复与新增测试会丢失，与用户的合并范围选择（"已提交 + 插件目录内未提交修复"）不符；dist 同样要重做。

用户选择：方案 A。插件内 core 符号：直接使用 master 已有导出。

## 路径白名单

带入：

| 路径 | 内容 | 来源 |
| --- | --- | --- |
| `marketplace/plugins/export-xlsx/` | 整目录（含 `src/__tests__` 与未提交的 +283 行测试） | 已提交 + 工作区 |
| `marketplace/plugins/export-pdf/` | 整目录（exporter +88、types、`fonts.ts`、`svg-vector.ts`、`parity.slow.spec.ts`） | 已提交 + 工作区 |
| `marketplace/plugins/export-ofd/` | 整目录（exporter、`ofd-xml.ts`、`export-ofd.spec.ts` +105） | 已提交 + 工作区 |
| `marketplace/marketplace.json` | 三款插件索引条目 | 已提交 |
| `packages/marketplace/src/resolve.ts`、`resolve.test.ts` | `plugin-<id>` 短名解析 | 已提交 |
| `packages/marketplace/src/index-data.test.ts` | 类型 `export` 与三个 id 断言 | 已提交 |
| `docs/guide/08-plugin-dev.md` | 3.3 导出插件章节 | 已提交 + 工作区 |
| `.gitignore` | 三个插件 `dist/` 白名单 | 已提交 |
| `package.json`（根） | `build` / `test` 追加三个 workspace | 已提交 |

不带入：`packages/core/**`、`packages/canvas/**`、`services/render/**`、`package-lock.json`（master 侧重装）、`packages/marketplace/dist/*` 与插件 `dist/*` 的旧产物（master 侧重构）。

## 冲突点与决策

1. **插件内的 `mmToPoints` / `pointsToMm` / `PT_PER_MM`**：master `packages/core/src/unit-system.ts` 与 `packages/core/src/print/units.ts` 已导出同名符号，插件源码不改；PR 的 `packages/core/src/print/units.ts` 与 `packages/core/src/print/__tests__/exports.spec.ts` 改动全部丢弃。
2. **marketplace 侧非插件改动**：`resolve.ts` 一行扩展与 `index-data.test.ts` 断言是插件可被 `npx worm-print-marketplace install plugin-export-xlsx` 识别/安装的必要最小改动，保留。
3. **render 像素对齐测试**：`export-pdf.pixel-parity.integration.test.ts` 与 `services/render/package.json` 的 `pretest`、devDependency 属渲染服务边界，丢弃。

## 执行顺序

1. master 工作区确认干净，记录 `git rev-parse HEAD` 为对照点。
2. 按白名单 `git checkout` 出 PR 内容。
3. `npm install` 重装并重写 lock（新插件引入 exceljs / pdf-lib / @pdf-lib/fontkit / fflate）。
4. `node packages/marketplace/scripts/gen-catalog.mjs` 重新生成 `packages/marketplace/src/catalog.generated.ts`。
5. 重建三个插件与 `packages/marketplace` 的 dist，确认产物中的 chunk 引用与 catalog 一致。
6. 自检 `git diff --stat HEAD -- packages/core packages/canvas services/render` 为空。
7. 中文提交信息落库。

## 验收

| 项 | 判据 |
| --- | --- |
| core / canvas / render 零变更 | `git diff master -- packages/core packages/canvas services/render` 为空 |
| 构建 | 根 `npm run build` 退出码 0 |
| 全量测试 | 根 `npm test` 退出码 0 |
| 分页回归 | `npm run test:pagination` 全绿 |
| 插件测试 | 三个插件 `vitest run` 全绿 |
| 产物一致性 | `catalog.generated.ts` 由脚本生成；dist 由当前源码重建 |

## 风险

- `marketplace/plugins/export-pdf/src/__tests__/parity.slow.spec.ts` 等慢用例会拉长全量测试时长；失败时如实报告具体用例，不擅自跳过。
- `npm install` 会产生较大的 lock 变更（含 Playwright 版本浮动），需确认没有引入与 master 不兼容的依赖升级。
