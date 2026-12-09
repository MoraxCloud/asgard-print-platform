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
      "version": "1.6.8",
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
          "version": "1.6.8",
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
      "id": "export-xlsx",
      "uniqueId": "allyn0303-export-xlsx",
      "type": "export",
      "name": "Excel 导出插件",
      "title": {
        "zh-CN": "Excel 导出插件",
        "en": "Excel Export Plugin"
      },
      "description": {
        "zh-CN": "基于 exceljs 的 .xlsx 导出插件：复用同构分页与表格模型，支持表头/表脚/小计数值输出、合并单元格、分 sheet 与连续行模式及非表格元素嵌入或告警。",
        "en": "Excel (.xlsx) export plugin based on exceljs: reuses isomorphic pagination and table model with merged cells, numeric subtotals, sheet-per-page or continuous mode."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-export-xlsx",
      "author": {
        "name": "allyn0303",
        "url": "https://gitee.com/allyn0303"
      },
      "collaborators": [
        {
          "name": "liulong_oschina",
          "url": "https://gitee.com/liulong_oschina"
        }
      ],
      "path": "plugins/export-xlsx",
      "entry": "dist/index.js",
      "kinds": [
        "export"
      ],
      "exportFormats": [
        "xlsx"
      ],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/export-xlsx",
      "license": "MIT",
      "minCoreVersion": "1.6.8",
      "engines": {
        "core": ">=1.6.8 <2"
      },
      "publishTimestamp": 1796722800,
      "metadata": {
        "category": "export",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1796722800
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1796722800,
          "engines": {
            "core": ">=1.6.8 <2"
          }
        }
      ]
    },
    {
      "id": "export-pdf",
      "uniqueId": "allyn0303-export-pdf",
      "type": "export",
      "name": "PDF 导出插件",
      "title": {
        "zh-CN": "PDF 导出插件",
        "en": "PDF Export Plugin"
      },
      "description": {
        "zh-CN": "纯前端矢量 PDF 导出插件：基于 pdf-lib 与 fontkit，支持字体子集嵌入、矢量条码/二维码/表格、按模板裁切与 A4 拼版模式及时间片防阻塞。",
        "en": "Pure frontend vector PDF export plugin using pdf-lib & fontkit: font subsetting, vector barcodes/QR/tables, crop & A4 tiling modes, non-blocking chunked rendering."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-export-pdf",
      "author": {
        "name": "allyn0303",
        "url": "https://gitee.com/allyn0303"
      },
      "collaborators": [
        {
          "name": "liulong_oschina",
          "url": "https://gitee.com/liulong_oschina"
        }
      ],
      "path": "plugins/export-pdf",
      "entry": "dist/index.js",
      "kinds": [
        "export"
      ],
      "exportFormats": [
        "pdf"
      ],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/export-pdf",
      "license": "MIT",
      "minCoreVersion": "1.6.8",
      "engines": {
        "core": ">=1.6.8 <2"
      },
      "publishTimestamp": 1796722800,
      "metadata": {
        "category": "export",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1796722800
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1796722800,
          "engines": {
            "core": ">=1.6.8 <2"
          }
        }
      ]
    },
    {
      "id": "export-ofd",
      "uniqueId": "allyn0303-export-ofd",
      "type": "export",
      "name": "OFD 版式文档导出插件",
      "title": {
        "zh-CN": "OFD 版式文档导出插件",
        "en": "OFD Document Export Plugin"
      },
      "description": {
        "zh-CN": "符合 GB/T 33190 的 OFD 版式文档导出插件：复用同构分页，优先矢量文字与路径对象，支持整页位图回退、字体嵌入与缺字告警。",
        "en": "GB/T 33190 OFD document export plugin: vector text & paths with optional bitmap fallback, font embedding, and missing glyph warnings."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-export-ofd",
      "author": {
        "name": "allyn0303",
        "url": "https://gitee.com/allyn0303"
      },
      "collaborators": [
        {
          "name": "liulong_oschina",
          "url": "https://gitee.com/liulong_oschina"
        }
      ],
      "path": "plugins/export-ofd",
      "entry": "dist/index.js",
      "kinds": [
        "export"
      ],
      "exportFormats": [
        "ofd"
      ],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/export-ofd",
      "license": "MIT",
      "minCoreVersion": "1.6.8",
      "engines": {
        "core": ">=1.6.8 <2"
      },
      "publishTimestamp": 1796722800,
      "metadata": {
        "category": "export",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1796722800
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1796722800,
          "engines": {
            "core": ">=1.6.8 <2"
          }
        }
      ]
    }
  ]
}
