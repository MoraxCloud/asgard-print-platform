
- 内置容器 UI 不登记 core 插件 kind（否则素材台凭空多出布局/循环卡片，并让既有 12 项断言失效）：画布与属性台统一走 `getCanvasElementUI(type) = getPluginElement(type)?.ui ?? getElementUI(type)` 回落；属性行按容器真实 options 出（dataSource/itemWidth/itemHeight/itemGapX/itemGapY/padding/wrap/autoHeight），容量只是 `computeLoopCapacity` 的只读提示。
