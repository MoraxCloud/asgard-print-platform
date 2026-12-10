---
name: worm-print-platform-mcp
description: 兼容跳转入口（已整合至统一主技能 worm-print）：请安装并使用 worm-print，并按需加载 MCP 专题与命中插件独立文档。
---

# worm-print-platform-mcp（薄兼容入口 → `worm-print`）

本技能已统一整合至主技能 **`worm-print`**（不再在旧目录复制正文）。

## 立即切换

```bash
npx @worm-print-platform/skills worm-print --force
```

## 路由指引

- 主技能入口：`.agents/skills/worm-print/SKILL.md`
- MCP 模板生成、校验与视觉回读专题：`.agents/skills/worm-print/references/topics/mcp.md`（及按需 `mcp-*.md`）
- 运行时先调用 `print_element_kinds`，仅按返回 `kind` 加载对应的 `.agents/skills/worm-print/references/plugins/<plugin-id>.md`
