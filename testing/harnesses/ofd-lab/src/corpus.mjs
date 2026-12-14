import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const REPO_ROOT = resolve(import.meta.dirname, '../../../..')
export const TEMPLATES_DIR = resolve(REPO_ROOT, 'demos/templates')
export const FONTS_DIR = resolve(REPO_ROOT, 'demos/assets/fonts')

export const LAB_FONTS = {
  ZCOOLKuaiLe: {
    family: 'ZCOOL KuaiLe',
    file: 'ZCOOLKuaiLe-Regular.ttf',
    url: '/fonts/ZCOOLKuaiLe-Regular.ttf',
    aliases: ['站酷快乐体', 'SimSun', '宋体', '微软雅黑', 'Microsoft YaHei', 'PingFang SC', 'Helvetica', 'Arial', 'sans-serif', 'KaiTi', '楷体', 'FangSong', '仿宋', 'SimHei', '黑体', 'STSong', 'STKaiti', 'Courier New', 'monospace'],
  },
  ZCOOLQingKeHuangYou: {
    family: 'ZCOOL QingKe HuangYou',
    file: 'ZCOOLQingKeHuangYou-Regular.ttf',
    url: '/fonts/ZCOOLQingKeHuangYou-Regular.ttf',
    aliases: ['站酷庆科黄油体'],
  },
  MaShanZheng: {
    family: 'Ma Shan Zheng',
    file: 'MaShanZheng-Regular.ttf',
    url: '/fonts/MaShanZheng-Regular.ttf',
    aliases: ['马善政毛笔楷书'],
  },
}

export function buildDefaultFontDecl() {
  return {
    family: LAB_FONTS.ZCOOLKuaiLe.family,
    label: '站酷快乐体',
    aliases: LAB_FONTS.ZCOOLKuaiLe.aliases,
    files: [
      { url: LAB_FONTS.ZCOOLKuaiLe.url, weight: 400, style: 'normal' },
      { url: LAB_FONTS.ZCOOLKuaiLe.url, weight: 700, style: 'normal' },
    ],
  }
}

/** 1x1 蓝色 PNG（离线合成用例用） */
export const SAMPLE_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADklEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

export function normalizeTemplateFontsForOffline(tpl) {
  const clone = JSON.parse(JSON.stringify(tpl))
  const pages = Array.isArray(clone.pages) ? clone.pages : [clone]
  const defaultDecl = buildDefaultFontDecl()
  const knownAliases = new Set(defaultDecl.aliases)

  for (const page of pages) {
    const existing = Array.isArray(page.fonts) ? page.fonts : []
    // 将外链字体映射到仓库本地字体路径，保证 100% 离线可复现
    const remapped = existing.map(f => {
      const files = Array.isArray(f.files) ? f.files : []
      const mappedFiles = files.map(file => {
        const u = String(file.url ?? '')
        if (/ZCOOLKuaiLe/i.test(u)) return { ...file, url: '/fonts/ZCOOLKuaiLe-Regular.ttf' }
        if (/ZCOOLQingKeHuangYou/i.test(u)) return { ...file, url: '/fonts/ZCOOLQingKeHuangYou-Regular.ttf' }
        if (/MaShanZheng/i.test(u)) return { ...file, url: '/fonts/MaShanZheng-Regular.ttf' }
        return { ...file, url: '/fonts/ZCOOLKuaiLe-Regular.ttf' }
      })
      return {
        ...f,
        files: mappedFiles.length > 0 ? mappedFiles : [{ url: '/fonts/ZCOOLKuaiLe-Regular.ttf', weight: 400, style: 'normal' }],
      }
    })
    const hasDefault = remapped.some(f => f.family === defaultDecl.family)
    if (!hasDefault) {
      // 若已有字体占用了某些别名，避免 alias 冲突
      const usedFamilies = new Set(remapped.flatMap(f => [f.family, ...(f.aliases ?? [])]))
      const filteredAliases = [...knownAliases].filter(a => !usedFamilies.has(a))
      remapped.push({ ...defaultDecl, aliases: filteredAliases })
    }
    page.fonts = remapped

    const fallbackFamily = remapped[0]?.family ?? defaultDecl.family
    const patchElements = (els) => {
      for (const el of els ?? []) {
        const o = (el.options ??= {})
        const type = String(el.type ?? el.printElementType?.type ?? '')
        if (type === 'table') {
          if (!o.tableDefaultFontFamily) o.tableDefaultFontFamily = fallbackFamily
          for (const row of o.tableRows ?? []) {
            for (const cell of row?.cells ?? []) {
              if (cell && !cell.merged && !cell.fontFamily) cell.fontFamily = o.tableDefaultFontFamily
            }
          }
        } else if (!['hline', 'vline', 'rect', 'oval', 'image'].includes(type)) {
          if (!o.fontFamily) o.fontFamily = fallbackFamily
        }
      }
    }
    patchElements(page.header?.elements)
    patchElements(page.elements)
    patchElements(page.footer?.elements)
  }
  return clone
}

function loadDemoTemplate(filename) {
  const raw = readFileSync(resolve(TEMPLATES_DIR, filename), 'utf8')
  return normalizeTemplateFontsForOffline(JSON.parse(raw))
}

function makeSamplePrintData(id) {
  const baseItems = Array.from({ length: 8 }, (_, idx) => ({
    index: idx + 1,
    code: `SKU-20260${idx + 1}`,
    sku: `SKU-20260${idx + 1}`,
    name: idx % 2 === 0 ? `高精度工业传感器-${idx + 1}` : `高速接口模块 U${idx + 1}`,
    spec: idx % 2 === 0 ? '24V / IP67' : 'USB3.2 / 128G',
    unit: '件',
    qty: (idx + 1) * 5,
    price: 120 + idx * 15,
    amount: (idx + 1) * 5 * (120 + idx * 15),
    barcode: `69012345678${idx}`,
    qrcode: `https://worm.example.com/item/${idx + 1}`,
    image: SAMPLE_PNG_DATA_URI,
    remark: idx === 0 ? '优先发货' : '常规检验',
  }))

  if (id === 'template-sampling-form') {
    return {
      docNo: 'CY-2026-0088',
      projectName: '水质与环境监测采样登记',
      unitName: '华东环境检测中心',
      sampler: '张工 / 李工',
      sampleDate: '2026-12-10',
      samples: baseItems.slice(0, 5).map((it, i) => ({
        no: `S-0${i + 1}`,
        point: `监测点位 #${i + 1}`,
        type: '地表水',
        time: `09:${10 + i * 5}`,
        status: '正常',
        remark: it.remark,
      })),
    }
  }

  return {
    doc: { no: 'DOC-2026-1210', date: '2026-12-10', title: '测试业务单据' },
    orderNo: 'ORD-2026-1210',
    date: '2026-12-10',
    company: { name: '虫洞打印科技有限公司', address: '北京市海淀区中关村软件园' },
    supplier: { name: '北京测试供应商有限公司', address: '北京市朝阳区酒仙桥路 10 号', contact: '王经理 13800138000' },
    customer: { name: '上海示范客户公司', address: '上海市浦东新区张江高科' },
    applicant: '陈明',
    department: '研发部',
    reason: '年度测试设备采购款项支付',
    amountTotal: 15800,
    amountUpper: '壹万伍仟捌佰元整',
    items: baseItems,
    products: baseItems,
    rows: baseItems,
    list: baseItems,
  }
}

function buildSyntheticCorpus() {
  const fontDecl = buildDefaultFontDecl()
  const baseTpl = (name, extra = {}) => ({
    name,
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    fonts: [fontDecl],
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [],
    ...extra,
  })

  return [
    {
      id: 'synth-cjk-wrap-surrogate',
      category: 'synthetic',
      title: '合成1：中英混排自动换行与代理对码点',
      template: baseTpl('中英混排与码点测试', {
        elements: [
          {
            id: 'txt-title',
            type: 'text',
            options: {
              left: 0, top: 0, width: 190, height: 10,
              formatter: '中英混排 Mixed Text 2026 码点测试',
              fontFamily: 'ZCOOL KuaiLe', fontSize: 16, fontWeight: 'bold',
            },
          },
          {
            id: 'txt-wrap',
            type: 'text',
            options: {
              left: 0, top: 14, width: 85, height: 40,
              formatter: '这是一段较长的中英文混合自动换行验证文本，用于检测 OFD 导出与 PDF 导出在换行位置、字间距 DeltaX 与行高上的精确一致性（包含数字 1234567890 与英文 ABCDEFG）。',
              fontFamily: 'ZCOOL KuaiLe', fontSize: 10,
            },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-table-multipage-dashed',
      category: 'synthetic',
      title: '合成2：跨页表格与虚线/实线边框',
      template: baseTpl('跨页表格测试', {
        paperSize: 'A5',
        orientation: 'landscape',
        elements: [
          {
            id: 'tbl-1',
            type: 'table',
            options: {
              left: 0, top: 0, width: 190, height: 100,
              tableDefaultFontFamily: 'ZCOOL KuaiLe',
              tableDefaultFontSize: 9,
              tableColWidths: [20, 70, 35, 30, 35],
              tableRows: [
                {
                  id: 'hdr',
                  type: 'header',
                  height: 10,
                  cells: [
                    { id: 'h1', formatter: '序号', align: 'center', backgroundColor: '#eef2f7', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 1, style: 'solid', color: '#333333' }, bottom: { width: 1, style: 'solid', color: '#333333' }, left: { width: 1, style: 'solid', color: '#333333' }, right: { width: 1, style: 'solid', color: '#333333' } } },
                    { id: 'h2', formatter: '品名', align: 'center', backgroundColor: '#eef2f7', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 1, style: 'solid', color: '#333333' }, bottom: { width: 1, style: 'solid', color: '#333333' }, left: { width: 1, style: 'solid', color: '#333333' }, right: { width: 1, style: 'solid', color: '#333333' } } },
                    { id: 'h3', formatter: '规格', align: 'center', backgroundColor: '#eef2f7', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 1, style: 'solid', color: '#333333' }, bottom: { width: 1, style: 'solid', color: '#333333' }, left: { width: 1, style: 'solid', color: '#333333' }, right: { width: 1, style: 'solid', color: '#333333' } } },
                    { id: 'h4', formatter: '数量', align: 'right', backgroundColor: '#eef2f7', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 1, style: 'solid', color: '#333333' }, bottom: { width: 1, style: 'solid', color: '#333333' }, left: { width: 1, style: 'solid', color: '#333333' }, right: { width: 1, style: 'solid', color: '#333333' } } },
                    { id: 'h5', formatter: '金额', align: 'right', backgroundColor: '#eef2f7', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 1, style: 'solid', color: '#333333' }, bottom: { width: 1, style: 'solid', color: '#333333' }, left: { width: 1, style: 'solid', color: '#333333' }, right: { width: 1, style: 'solid', color: '#333333' } } },
                  ],
                },
                {
                  id: 'data',
                  type: 'data',
                  height: 10,
                  dataSource: 'items',
                  cells: [
                    { id: 'd1', formatter: '{index}', align: 'center', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 0.75, style: 'dashed', color: '#666666' }, bottom: { width: 0.75, style: 'dashed', color: '#666666' }, left: { width: 0.75, style: 'solid', color: '#333333' }, right: { width: 0.75, style: 'solid', color: '#333333' } } },
                    { id: 'd2', formatter: '{name}', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 0.75, style: 'dashed', color: '#666666' }, bottom: { width: 0.75, style: 'dashed', color: '#666666' }, left: { width: 0.75, style: 'solid', color: '#333333' }, right: { width: 0.75, style: 'solid', color: '#333333' } } },
                    { id: 'd3', formatter: '{spec}', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 0.75, style: 'dashed', color: '#666666' }, bottom: { width: 0.75, style: 'dashed', color: '#666666' }, left: { width: 0.75, style: 'solid', color: '#333333' }, right: { width: 0.75, style: 'solid', color: '#333333' } } },
                    { id: 'd4', formatter: '{qty}', align: 'right', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 0.75, style: 'dashed', color: '#666666' }, bottom: { width: 0.75, style: 'dashed', color: '#666666' }, left: { width: 0.75, style: 'solid', color: '#333333' }, right: { width: 0.75, style: 'solid', color: '#333333' } } },
                    { id: 'd5', formatter: '{amount}', align: 'right', fontFamily: 'ZCOOL KuaiLe', borders: { top: { width: 0.75, style: 'dashed', color: '#666666' }, bottom: { width: 0.75, style: 'dashed', color: '#666666' }, left: { width: 0.75, style: 'solid', color: '#333333' }, right: { width: 0.75, style: 'solid', color: '#333333' } } },
                  ],
                },
              ],
            },
          },
        ],
      }),
      printData: {
        items: Array.from({ length: 18 }, (_, i) => ({
          index: i + 1,
          name: `测试物料条目 #${i + 1}`,
          spec: `SPEC-${i + 1}`,
          qty: i + 2,
          amount: (i + 2) * 100,
        })),
      },
    },
    {
      id: 'synth-barcode-qrcode',
      category: 'synthetic',
      title: '合成3：条码与二维码 SVG 矢量化（检验 C 闭合）',
      template: baseTpl('条码与二维码测试', {
        elements: [
          {
            id: 'bc-label',
            type: 'text',
            options: { left: 0, top: 0, width: 120, height: 8, formatter: '条码与二维码矢量化验证', fontFamily: 'ZCOOL KuaiLe', fontSize: 13 },
          },
          {
            id: 'bc-1',
            type: 'barcode',
            options: { left: 0, top: 14, width: 70, height: 24, formatter: '6901234567890', fontFamily: 'ZCOOL KuaiLe', showText: true },
          },
          {
            id: 'qr-1',
            type: 'qrcode',
            options: { left: 85, top: 14, width: 32, height: 32, formatter: 'https://worm.example.com/ofd-check', fontFamily: 'ZCOOL KuaiLe' },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-svg-path-arcs',
      category: 'synthetic',
      title: '合成4：SVG 复杂路径（圆弧/贝塞尔/闭合）',
      template: baseTpl('SVG 路径测试', {
        elements: [
          {
            id: 'svg-title',
            type: 'text',
            options: { left: 0, top: 0, width: 120, height: 8, formatter: '复杂图形与线条验证', fontFamily: 'ZCOOL KuaiLe', fontSize: 12 },
          },
          {
            id: 'rect-1',
            type: 'rect',
            options: { left: 0, top: 14, width: 50, height: 24, borderWidth: 1.5, borderColor: '#1d4ed8', backgroundColor: '#eff6ff', borderRadius: 4 },
          },
          {
            id: 'oval-1',
            type: 'oval',
            options: { left: 60, top: 14, width: 30, height: 24, borderWidth: 1.5, borderColor: '#059669', backgroundColor: '#ecfdf5' },
          },
          {
            id: 'hl-1',
            type: 'hline',
            options: { left: 0, top: 48, width: 160, height: 1, borderWidth: 1, borderStyle: 'dashed', borderColor: '#6b7280' },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-images-opacity',
      category: 'synthetic',
      title: '合成5：PNG 图片与透明度 Alpha',
      template: baseTpl('图片与透明度测试', {
        elements: [
          {
            id: 'img-1',
            type: 'image',
            options: { left: 0, top: 0, width: 30, height: 30, src: SAMPLE_PNG_DATA_URI, opacity: 1 },
          },
          {
            id: 'img-2',
            type: 'image',
            options: { left: 40, top: 0, width: 30, height: 30, src: SAMPLE_PNG_DATA_URI, opacity: 0.45 },
          },
          {
            id: 'txt-alpha',
            type: 'text',
            options: { left: 0, top: 36, width: 120, height: 10, formatter: '半透明文字验证（opacity 0.5）', fontFamily: 'ZCOOL KuaiLe', fontSize: 12, opacity: 0.5 },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-rotation-watermark',
      category: 'synthetic',
      title: '合成6：旋转元素 90/180/270 与水印',
      template: baseTpl('旋转与水印测试', {
        elements: [
          {
            id: 'rot-0',
            type: 'text',
            options: { left: 10, top: 10, width: 50, height: 10, formatter: '0度正常文本', fontFamily: 'ZCOOL KuaiLe', fontSize: 11, rotation: 0 },
          },
          {
            id: 'rot-90',
            type: 'text',
            options: { left: 30, top: 40, width: 45, height: 10, formatter: '旋转90度', fontFamily: 'ZCOOL KuaiLe', fontSize: 11, rotation: 90 },
          },
          {
            id: 'rot-180',
            type: 'text',
            options: { left: 90, top: 40, width: 45, height: 10, formatter: '旋转180度', fontFamily: 'ZCOOL KuaiLe', fontSize: 11, rotation: 180 },
          },
          {
            id: 'rot-270',
            type: 'text',
            options: { left: 140, top: 40, width: 45, height: 10, formatter: '旋转270度', fontFamily: 'ZCOOL KuaiLe', fontSize: 11, rotation: 270 },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-rounded-dashed-card',
      category: 'synthetic',
      title: '合成7：圆角卡片与点虚线边框',
      template: baseTpl('圆角与虚线卡片测试', {
        elements: [
          {
            id: 'card-1',
            type: 'rect',
            options: { left: 5, top: 5, width: 80, height: 35, borderWidth: 1.2, borderStyle: 'dashed', borderColor: '#2563eb', backgroundColor: '#f8fafc', borderRadius: 6 },
          },
          {
            id: 'card-txt',
            type: 'text',
            options: { left: 10, top: 14, width: 70, height: 16, formatter: '圆角虚线卡片内容', fontFamily: 'ZCOOL KuaiLe', fontSize: 12 },
          },
        ],
      }),
      printData: {},
    },
    {
      id: 'synth-mixed-paper',
      category: 'synthetic',
      title: '合成8：多页混纸型宿主分页',
      template: baseTpl('混纸型测试', {
        paperSize: 'CUSTOM',
        customWidth: 100,
        customHeight: 100,
        elements: [
          {
            id: 'mix-t',
            type: 'text',
            options: { left: 5, top: 5, width: 80, height: 10, formatter: '混纸型页面文本', fontFamily: 'ZCOOL KuaiLe', fontSize: 11 },
          },
        ],
      }),
      hostPages: [
        {
          html: '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>@font-face{font-family:"ZCOOL KuaiLe";src:url("/fonts/ZCOOLKuaiLe-Regular.ttf") format("truetype");}body{margin:0;}</style></head><body><div class="print-page" style="position:relative;width:100mm;height:100mm;font-family:\'ZCOOL KuaiLe\';"><div style="position:absolute;left:8mm;top:8mm;font-size:12pt;">首页 100x100mm</div></div></body></html>',
          widthMm: 100,
          heightMm: 100,
        },
        {
          html: '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>@font-face{font-family:"ZCOOL KuaiLe";src:url("/fonts/ZCOOLKuaiLe-Regular.ttf") format("truetype");}body{margin:0;}</style></head><body><div class="print-page" style="position:relative;width:210mm;height:148mm;font-family:\'ZCOOL KuaiLe\';"><div style="position:absolute;left:12mm;top:12mm;font-size:12pt;">次页 A5 横向 210x148mm</div></div></body></html>',
          widthMm: 210,
          heightMm: 148,
        },
      ],
      printData: {},
    },
  ]
}

export function loadFullCorpus() {
  const realFiles = [
    ['template-comprehensive-showcase.json', '真实1：综合示例'],
    ['template-dot-matrix-triplicate.json', '真实2：针式三联单'],
    ['template-multipage-mixed-orientation.json', '真实3：多页混排'],
    ['template-pagination-edge.json', '真实4：分页边界'],
    ['template-payment-request.json', '真实5：付款申请单'],
    ['template-purchase-receipt.json', '真实6：采购收货单'],
    ['template-sampling-form.json', '真实7：采样登记表'],
    ['template-unified-font-pagination.json', '真实8：统一字体分页'],
    ['template-health-report.json', '真实9：健康体检报告'],
  ]

  const realCorpus = realFiles.map(([filename, title]) => {
    const id = filename.replace(/\.json$/, '')
    return {
      id,
      category: 'real',
      title,
      template: loadDemoTemplate(filename),
      // 体检报告有专属业务数据，复用 export-lab 的同源语料（不是通用示例数据）
      printData: id === 'template-health-report'
        ? JSON.parse(readFileSync(resolve(REPO_ROOT, 'testing/harnesses/export-lab/fixtures/health-report.data.json'), 'utf8'))
        : makeSamplePrintData(id),
    }
  })

  return [...realCorpus, ...buildSyntheticCorpus()]
}
