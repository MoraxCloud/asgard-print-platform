# 插件独立文档：数据源预览（`data-preview`）

## 1. 身份与元数据
- **插件 ID**：`data-preview`（`uniqueId`: `worm-data-preview`）
- **类别**：`functional`（功能插件，不注册模板元素 `kind`）
- **最低 Core 版本**：`>=1.5.3 <2`（`plugin.json` 声明 `peerDeps`: `@worm-print-platform/core@^1.6.10`）
- **源码唯一真源**：`marketplace/plugins/data-preview/`

## 2. 安装方式与源优先级（`npm → Gitee → GitHub`）
- 本插件未单独发布 npm，通过插件市场 CLI 安装（内置 `npm → Gitee → GitHub` 回退）：
  ```bash
  npx @worm-print-platform/marketplace install data-preview --force
  ```

## 3. 公开入口与能力契约
- **入口**：`dist/index.js`（由市场 CLI 写入宿主 `.worm-print/plugins/` 并登记至 `.worm-print/plugins.json`）
- **核心公开 API**：`openDataPreview(...)`，将模板关联的业务 JSON 数据以多标签表单/表格弹窗形式展示；**弹窗触发按钮与挂载入口由宿主应用自行提供**。
- **元素 `kind` / 导出格式**：均为空（`kinds: []`，`exportFormats: []`）。

## 4. 必需配置、默认值与约束
- 不内置业务数据拉取接口，宿主需将当前模板关联的真实业务数据或示例 JSON 传入 `openDataPreview`。
- 遵循单向依赖与零额外 UI 框架入侵原则，不强依赖宿主特定组件库。

## 5. 最小接入示例
```ts
import { openDataPreview } from '@worm-print-platform/plugin-data-preview'

function handlePreviewBusinessData(printData: Record<string, unknown>) {
  openDataPreview({ data: printData, title: '当前业务数据源预览' })
}
```

## 6. 验收步骤
1. 点击宿主挂载的「数据源预览」入口按钮，确认弹窗正常打开且样式不与宿主冲突；
2. 传入含嵌套对象与明细数组的真实业务 JSON，确认多标签表单与明细表正常切换展示；
3. 关闭弹窗后确认无 DOM 残留或事件泄漏。

## 7. 证据来源与待运行确认项
- 清单：`marketplace/plugins/data-preview/plugin.json`、`marketplace/marketplace.json`
- 待运行确认：在宿主存在自定义全局 z-index 体系时，需确认弹窗层级未被宿主顶栏遮挡。
