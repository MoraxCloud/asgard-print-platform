---
name: worm-print-platform-integration
description: 兼容跳转入口（已整合至统一主技能 worm-print）：请安装并使用 worm-print，按渐进式披露加载宿主集成专题与插件独立文档。
---

# worm-print-platform-integration（薄兼容入口 → `worm-print`）

本技能已统一整合至主技能 **`worm-print`**（不再在旧目录复制正文）。

## 立即切换

```bash
npx @worm-print-platform/skills worm-print --force
```

## 路由指引

- 主流程（只读探测 → 逐个澄清 → 自动接入 → 真实验收）：读取 `.agents/skills/worm-print/SKILL.md`
- 宿主框架 / API / 三条打印链路专题：按需读取 `.agents/skills/worm-print/references/topics/` 对应文件
- 官方插件（`echarts` / `data-preview` / `export-pdf` / `export-ofd`）：按需读取 `.agents/skills/worm-print/references/plugins/<plugin-id>.md`
