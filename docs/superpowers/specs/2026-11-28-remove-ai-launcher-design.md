# 移除 AI 助手悬浮按钮设计（2026-11-28）

## 意图

插件自带悬浮 `.wpa-ai-launcher` 与宿主顶部「AI 助手」按钮功能重复。用户要求只保留宿主端定义的顶部入口。

## 目标

- 从插件 UI 中彻底移除悬浮按钮：DOM、样式、`open()/close()` 中的显隐切换、点击监听。
- 面板关闭后仅通过宿主顶部按钮（`mountAIAssistant` 返回的 `handle.open()`）重新打开。
- 更新测试并重建、提交插件 dist；浏览器验证顶部入口的打开/关闭/再打开链路。

## 非目标

- 不改变面板行为、消息交互、自动写回逻辑或宿主 API。
- 不改动代理服务与 demo 的 Vite 配置。

## 约束

- 中文回复/文档/提交信息；UTF-8 无 BOM；单次写入不超过 500 行。
- `marketplace/plugins/ai-assistant/dist/**` 需入库，源码改动后必须重建 dist。
- 最小改动，不重构无关逻辑。

## 方案取舍

| 方案 | 做法 | 取舍 |
| --- | --- | --- |
| **A 彻底删除（已选）** | 移除 launcher 相关 DOM/样式/状态/监听 | 干净无残留；关闭后只能用顶部入口，符合需求 |
| B 仅默认隐藏 | 保留 DOM 与监听但永不显示 | 留死代码，无必要 |

## 设计

- `ui.ts`：删除 `<button class="wpa-ai-launcher">`、对应 query、`open()`/`close()` 中 `launcher.hidden` 赋值、launcher click 监听。
- `styles.ts`：删除 `.wpa-ai-launcher` 规则。
- `ui.spec.ts`：「关闭后可重新打开」测试改为调用 `mounted.open()`，并断言 `.wpa-ai-launcher` 为 null。
- 重建 dist，确认 dist 中 `wpa-ai-launcher` 计数为 0。

## 验证

1. `npm test -w @worm-print-platform/plugin-ai-assistant` 全部通过。
2. 重建 dist 后 `grep -c 'wpa-ai-launcher' dist/ui.js` 为 0；`npm run build --prefix demos/apps/vue3` 通过。
3. 浏览器实测：顶部按钮打开面板 → 关闭 → 顶部按钮再次打开，页面无悬浮按钮。
