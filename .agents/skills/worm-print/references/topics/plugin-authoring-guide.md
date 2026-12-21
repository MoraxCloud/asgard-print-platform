# 插件独立文档编写与更新指南（L2）

在 `marketplace/plugins/` 新增或重大更新官方插件时，必须在 `skills/worm-print/references/plugins/<plugin-id>.md` 维护一份同名独立文档，并在 `skills/worm-print/SKILL.md` 的 L2 索引表补充一行路由。

## 事实依据要求（强制）

编写前必须直接阅读插件源码真源，禁止凭空推测：
1. `marketplace/plugins/<plugin-id>/plugin.json`（身份、`id`、`kinds`、`exportFormats`、`peerDeps`）
2. `marketplace/plugins/<plugin-id>/package.json`（`exports`、`dependencies`、兼容镜像说明）
3. `marketplace/plugins/<plugin-id>/src/index.ts` 与核心导出文件（公开 API、告警码、错误类型）
4. `marketplace/marketplace.json` 对应条目（分发来源与最低 core 版本）

所有非显然行为必须标注证据文件路径；未经运行验证的行为标注「静态推断」，需特定宿主/设备确认的标注「待运行确认」。

## 统一 7 节模板

1. **身份与元数据**：`id`、`uniqueId`、`type`、`minCoreVersion`、源码真源路径。
2. **安装方式与源优先级**：明确 `npm → Gitee → GitHub` 优先级及确切命令。
3. **公开入口与能力契约**：`import` 注册路径、导出符号、元素 `kind` 或 `exportFormats`。
4. **必需配置、默认值与约束**：如 `baseUrl`、`fontBaseUrl`、框架注意事项、告警码。
5. **最小接入示例**：≤ 30 行可运行代码片段，不耦合特定后端。
6. **验收步骤**：2~3 条可观测验证项。
7. **证据来源与待运行确认项**：列明核对过的清单与源码路径。

## 校验与同步

文档更新完成后必须运行：
- `npm run skills:sync`（同步到 `.agents/skills/` 镜像，严禁手改镜像）
- `npm run test:skills-sync`（校验镜像一致、L0 行数上限与 `marketplace.json` 1:1 插件文档覆盖）
