# 代码索引

> 业务词 → 代码坐标的路由表，人工维护。`node scripts/memory.mjs check` 会校验每条引用的仓库相对路径真实存在。
> 路径一律相对仓库根书写（如 `packages/core/src/render/pagination-engine.ts`）；目录引用以 `/` 结尾可豁免存在性校验。

## 关键词路由

| 领域 | 域文件 | 覆盖 |
| --- | --- | --- |
| 模板 / 表达式 / 单位 / 渲染 / 分页 / 打印链路 | ./core.md | core 内核与同构渲染 |
| 设计器外壳 / 属性台 / 状态 / 插件 UI | ./designer.md | canvas 与 plugin-kit |
| 市场插件 / 安装器 / ECharts | ./plugins.md | marketplace |
| render 服务 / 桌面客户端 / 验收 harness / demos / 脚本 | ./delivery.md | 交付与测试 |

## 多义词消歧

| 词 | 含义 A | 含义 B |
| --- | --- | --- |
| canvas | `packages/canvas`：Web Components 设计器权威实现 | `<canvas>` HTML 元素：普通绘制画布 |
| render | `packages/core/src/render`：同构渲染管线 | `services/render`：Playwright 出 PDF 微服务 |
| client | `clients/client`：Electron 静默打印客户端 | `packages/core` 的 `/client` 子路径导出 |
| plugin | `packages/plugin-kit`：插件 UI 契约 | `marketplace/plugins`：市场插件源码 |
| index | `scripts/memory.mjs index`：重建检索索引 | `packages/core/src/index.ts`：公共导出入口 |
