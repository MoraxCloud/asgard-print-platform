# worm-print-platform 使用技能

仓库对外统一分发单一主技能 **`worm-print`**（采用 L0 路由 → L1 场景专题 → L2 插件独立文档三层渐进式披露），同时保留四个历史技能名作为薄兼容跳转入口：

| 技能 | 定位 | 说明 |
| --- | --- | --- |
| **`worm-print`**（推荐唯一入口） | 统一主技能 | 基于开源仓库地址只读探测宿主、逐个澄清需求，按需加载宿主接入、三条打印链路、MCP、国际化、安全体检专题以及每个官方插件的独立文档（`references/plugins/<plugin-id>.md`） |
| `worm-print-platform-integration` | 薄兼容入口 | 指向 `worm-print`（不复制正文） |
| `worm-print-platform-mcp` | 薄兼容入口 | 指向 `worm-print` 的 MCP 专题 |
| `worm-print-platform-i18n` | 薄兼容入口 | 指向 `worm-print` 的国际化专题 |
| `worm-print-platform-security` | 薄兼容入口 | 指向 `worm-print` 的安全体检专题 |

## 安装（一键安装唯一主技能）

```bash
# 默认 GitHub 优先、失败自动回退 Gitee
npx @worm-print-platform/skills worm-print --force

# 国内网络优先指定 Gitee 源
npx @worm-print-platform/skills worm-print --repo https://gitee.com/liulong_oschina/worm-print-platform.git --force

# 自定义目录（如 .claude/skills、.qoder/skills）
npx @worm-print-platform/skills worm-print --dir .claude/skills --force
```

## 插件独立文档（L2，1:1 对应 `marketplace/marketplace.json`）

- `skills/worm-print/references/plugins/echarts.md`
- `skills/worm-print/references/plugins/data-preview.md`
- `skills/worm-print/references/plugins/export-pdf.md`
- `skills/worm-print/references/plugins/export-ofd.md`

新增官方插件时同步补充同名插件独立文档，并执行 `npm run test:skills-sync` 校验覆盖。

## 本地 Agent 镜像同步

本仓 `.agents/skills/` 中对应目录由 `skills/` 生成，**严禁直接手改镜像**；内容变更只改 `skills/` 后同步：

```bash
npm run skills:sync        # 同步镜像到 .agents/skills/
npm run skills:sync:check  # 校验镜像一致性
npm run test:skills-sync   # 运行同步与渐进披露/插件1:1守卫测试
```
