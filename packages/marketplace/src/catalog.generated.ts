// 由 scripts/gen-catalog.mjs 从 marketplace/marketplace.json 生成，请勿手改
import type { MarketIndex } from './types.js'

export const BUNDLED_CATALOG: MarketIndex = {
  "schemaVersion": 1,
  "format": "worm-market-v1",
  "title": {
    "zh-CN": "Worm 插件市场",
    "en": "Worm Plugin Market"
  },
  "description": {
    "zh-CN": "worm-print-platform 官方插件索引：元素、功能与导出插件。",
    "en": "Official plugin index for worm-print-platform: element, functional and export plugins."
  },
  "metadata": {
    "categories": {
      "element": {
        "title": {
          "zh-CN": "元素插件",
          "en": "Element"
        }
      },
      "functional": {
        "title": {
          "zh-CN": "功能插件",
          "en": "Functional"
        }
      },
      "export": {
        "title": {
          "zh-CN": "导出插件",
          "en": "Export"
        }
      }
    },
    "labels": {
      "official": {
        "title": {
          "zh-CN": "官方",
          "en": "Official"
        }
      }
    },
    "sortKeys": {
      "publishedAt": {
        "title": {
          "zh-CN": "发布时间",
          "en": "Published"
        },
        "order": "desc"
      }
    }
  },
  "plugins": [
    {
      "id": "echarts",
      "uniqueId": "worm-echarts",
      "type": "element",
      "name": "百度图表元素",
      "title": {
        "zh-CN": "百度图表元素",
        "en": "ECharts Charts"
      },
      "description": {
        "zh-CN": "基于 ECharts 的十类打印图表元素，浏览器与服务端同构出图。本插件通过插件市场 CLI 分发，不再单独发布 npm；兼容库 @worm-print-platform/echarts 继续独立发布。",
        "en": "Ten print chart elements based on ECharts, rendered isomorphically in browser and server. Distributed via the plugin marketplace CLI."
      },
      "version": "1.6.6",
      "npmName": "@worm-print-platform/plugin-echarts",
      "path": "plugins/echarts",
      "entry": "dist/marketplace.js",
      "kinds": [
        "barChart",
        "barHChart",
        "lineChart",
        "areaChart",
        "pieChart",
        "doughnutChart",
        "scatterChart",
        "radarChart",
        "funnelChart",
        "gaugeChart"
      ],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/echarts",
      "license": "MIT",
      "minCoreVersion": "1.5.2",
      "engines": {
        "core": ">=1.5.2 <2"
      },
      "publishTimestamp": 1795530080,
      "metadata": {
        "category": "element",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1795530080
        }
      },
      "versions": [
        {
          "version": "1.6.6",
          "publishTimestamp": 1795530080,
          "engines": {
            "core": ">=1.5.2 <2"
          }
        }
      ]
    },
    {
      "id": "data-preview",
      "uniqueId": "worm-data-preview",
      "type": "functional",
      "name": "数据源预览",
      "title": {
        "zh-CN": "数据源预览",
        "en": "Data Source Preview"
      },
      "description": {
        "zh-CN": "把 designData 按 JSON 形态解析为多 tab 表单/表格预览，由宿主按需挂载入口。",
        "en": "Parses designData as JSON into multi-tab form/table previews; the host mounts the entry point."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-data-preview",
      "path": "plugins/data-preview",
      "entry": "dist/index.js",
      "kinds": [],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/data-preview",
      "license": "MIT",
      "minCoreVersion": "1.5.3",
      "engines": {
        "core": ">=1.5.3 <2"
      },
      "publishTimestamp": 1763700000,
      "metadata": {
        "category": "functional",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1763700000
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1763700000,
          "source": {
            "type": "npm",
            "name": "@worm-print-platform/plugin-data-preview"
          },
          "engines": {
            "core": ">=1.5.3 <2"
          }
        }
      ]
    },
    {
      "id": "ai-assistant",
      "uniqueId": "worm-ai-assistant",
      "type": "functional",
      "name": "AI 助手",
      "title": {
        "zh-CN": "AI 助手",
        "en": "AI Assistant"
      },
      "description": {
        "zh-CN": "在打印设计器外挂对话面板，支持画布批注、OpenAI 兼容模型、修改预览确认与一次撤销。",
        "en": "Floating assistant with canvas annotations, OpenAI-compatible models, previewed changes, and one-step undo."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-ai-assistant",
      "path": "plugins/ai-assistant",
      "entry": "dist/index.js",
      "kinds": [],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/ai-assistant",
      "license": "MIT",
      "minCoreVersion": "1.6.6",
      "engines": {
        "core": ">=1.6.6 <2"
      },
      "publishTimestamp": 1795900000,
      "metadata": {
        "category": "functional",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1795900000
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1795900000,
          "source": {
            "type": "npm",
            "name": "@worm-print-platform/plugin-ai-assistant"
          },
          "engines": {
            "core": ">=1.6.6 <2"
          }
        }
      ]
    }
  ]
}
