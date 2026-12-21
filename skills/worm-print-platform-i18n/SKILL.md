---
name: worm-print-platform-i18n
description: 兼容跳转入口（已整合至统一主技能 worm-print）：请安装并使用 worm-print，并按需加载国际化专题。
---

# worm-print-platform-i18n（薄兼容入口 → `worm-print`）

本技能已统一整合至主技能 **`worm-print`**（不再在旧目录复制正文）。

## 立即切换

```bash
npx @worm-print-platform/skills worm-print --force
```

## 路由指引

- 主技能入口：`.agents/skills/worm-print/SKILL.md`
- 国际化语言包生成、校验与三端注入专题：`.agents/skills/worm-print/references/topics/i18n.md`
