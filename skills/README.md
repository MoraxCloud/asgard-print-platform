# worm-print-platform 使用技能

仓库分发以下四个技能：

| 技能 | 用途 |
| --- | --- |
| `worm-print-platform-integration` | 全形态宿主集成：NPM 宿主的跨框架 Custom Element 契约 + **Vue 3 组件写法**（`canvas/vue3` 正式门面，兼容原 `@worm-vue3-print/canvas` 用法，迁移零业务改动）、浏览器直挂 / 无打包器（jQuery、原生 JS）与 Vue 2 / React 等非 Vue 3 宿主（`window.WormPrintCanvas` 全局、框架生命周期）、三条打印链路、全栈宿主最小清单、宿主 MCP 实时画布 |
| `worm-print-platform-mcp` | 桌面 MCP 工具：实时画布模板生成、校验、视觉回读、参考图比对与会话写回 |
| `worm-print-platform-i18n` | 自定义语言包：从已 npm 安装的项目导出全量骨架、翻译与 `validate`/`update` 校验，三端注入方式，并生成中文在最左、含使用位置、按模块分组的多语对照表 |
| `worm-print-platform-security` | 只读安全体检：桌面客户端鉴权、render 密钥、静态设计器与宿主、dev server 四个 web 暴露面；分级报告、证据与最小修复；默认静态，回环探测需确认；demos 不扫 |

设计器权威实现是 `@worm-print-platform/canvas`（零框架 Custom Elements + Shadow DOM），
设计器契约的机器可读单一真源在 `packages/canvas/src/host-contract.ts`。**Vue 3 宿主是一等支持路径**：
`@worm-print-platform/canvas/vue3` 兼容门面与原 `@worm-vue3-print/canvas` 组件同形（props / 事件 /
ref 方法一致），原 Vue 3 项目只换依赖与 import 即可迁移，模板与业务逻辑不动。
本仓没有 `common` 包（那是拆仓前 worm-vue3-print 的旧包），零框架 / 非 Vue 3 宿主统一消费
canvas 主入口或其 UMD 产物。框架接入操作方法与 AI 集成提示词见 [docs](../docs/README.md)。

## 规则来源与示例校准

技能中的面单二维码净空（`LINE_OVER_CODE`）、动态表格展开态高度与保存往返验收等判据，取自本仓
四宿主同源示例 `demos/apps/vue3/src/templates.js` 的 `express-waybill` 与 `thermal-receipt`。
改动这两个示例或相关校验器时，同步核对 `worm-print-platform-mcp` 的 `SKILL.md` / `references/`
与 `worm-print-platform-integration` 的 `SKILL.md` / `references/troubleshooting.md`，避免文档与示例漂移。

## 安装

在目标项目根目录用命令行安装器（`@worm-print-platform/skills`，随仓库 `packages/skills` 维护），**Gitee 优先**（国内网络快）：

```bash
# Gitee 优先（推荐，国内网络快）
npx @worm-print-platform/skills worm-print-platform-integration --repo https://gitee.com/liulong_oschina/worm-print-platform.git --force
npx @worm-print-platform/skills worm-print-platform-mcp           --repo https://gitee.com/liulong_oschina/worm-print-platform.git --force
npx @worm-print-platform/skills worm-print-platform-security      --repo https://gitee.com/liulong_oschina/worm-print-platform.git --force

# GitHub 自动回退：不带 --repo 时默认 GitHub 优先、失败自动回退 Gitee
npx @worm-print-platform/skills worm-print-platform-integration --force

# 自定义目录：--dir 指定目标（默认 .agents/skills）
#   Claude Code → .claude/skills · Qoder → .qoder/skills · 用户级 → ~/.agents/skills
npx @worm-print-platform/skills worm-print-platform-integration \
  --repo https://gitee.com/liulong_oschina/worm-print-platform.git \
  --dir .claude/skills --force
```

默认装到当前项目 `.agents/skills/<技能名>/`（OpenAI 规范位置）。可用 `--repo` 指定任意
GitHub/Gitee 仓库、`--dir` 指定技能目录、`--force` 覆盖已有目录；离线时也可直接从仓库手动下载本目录。
完整说明见 [docs/README.md 技能安装方法](../docs/README.md#技能安装方法提示词第-0-步的通用说明)。

## 本地 Agent 镜像同步

本仓 `.agents/skills/worm-print-platform-{integration,mcp,i18n,security}/` 由上表四个技能源目录生成，
是给本机 AI Agent 读取的镜像，**不要手改**；内容变更只改 `skills/`。

```bash
npm run skills:sync        # 全量镜像同步（会删除目标端多余文件）
npm run skills:sync:check  # 只校验一致性，不一致时退出码 1
npm run hooks:install      # 手动启用仓库自带 git 钩子
```

启用钩子后（`npm install` 时 `prepare` 会自动尝试启用），暂存区出现 `skills/` 变更时，
pre-commit 会先同步镜像并自动 stage，同步失败则中止提交。已有自定义 `core.hooksPath` 时安装器不会覆盖。

两个技能由 [worm-vue3-print](https://github.com/worm-longliu/worm-vue3-print) 的同名分发技能迁移而来
（原 `common` 直挂技能已并入 `integration`），已按当前仓库的包名（`@worm-print-platform/*`）、
包结构（`packages/core` / `canvas` / `contract` / `mcp` / `plugin-kit`、`services/render`、
`clients/client`）与真实组件契约改造。随仓库源码维护，不参与 npm 发布。
