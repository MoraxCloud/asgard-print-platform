// 示例宿主字体配置（纯逻辑，供 export-plugins.js 与单元测试共用）。
// 字体文件本身在 demos/assets/fonts/，跑 demo 前拷进宿主 public/fonts/。

/** 示例正文中文字体：与 demo-ui.css 的 @font-face 同一文件 */
export const DEMO_FONT_FAMILY = 'Noto Sans SC'
export const DEMO_FONT_PATH = 'fonts/NotoSansSC-Regular.ttf'

export function isTrueTypeFont(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (data.byteLength < 4) return false
  const signature = ((data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3]) >>> 0
  return signature === 0x00010000 || signature === 0x74727565
}

/**
 * 示例模板里演示的系统字体与字体栈族名：
 * 浏览器拿不到本机字体时映射到示例字体，避免整页导出被字体校验阻断。
 */
export const DEMO_FONT_FAMILIES = [
  DEMO_FONT_FAMILY,
  'STHeiti',
  'STKaiti',
  'FontMissing Demo',
  'PingFang SC',
  'Microsoft YaHei',
  'Noto Sans CJK SC',
  'Songti SC',
  'SimSun',
  'Noto Serif CJK SC',
  'Kaiti SC',
  'KaiTi',
]

/** 收集模板中 fontFamily 引用的全部族名（字体栈按逗号拆分并去掉引号） */
export function collectReferencedFamilies(node, out = new Set()) {
  if (Array.isArray(node)) {
    for (const item of node) collectReferencedFamilies(item, out)
    return out
  }
  if (!node || typeof node !== 'object') return out
  for (const [key, value] of Object.entries(node)) {
    if (key === 'fontFamily' && typeof value === 'string') {
      for (const part of value.split(',')) {
        const family = part.trim().replace(/^['"]|['"]$/g, '')
        if (family) out.add(family)
      }
    } else {
      collectReferencedFamilies(value, out)
    }
  }
  return out
}

/** 模板是否自带 fonts 声明：有声明时默认字体交给插件按首个声明推导，不强制示例字体 */
export function hasTemplateFonts(template) {
  const pages = Array.isArray(template?.pages) && template.pages.length > 0 ? template.pages : [template]
  return pages.some(page => Array.isArray(page?.fonts) && page.fonts.length > 0)
}

/**
 * 构造导出插件的宿主字体表（族名 → 字节）：
 * 始终包含默认族；其余演示族名只映射模板真正引用到的，
 * 避免 OFD 这类“按声明全量嵌入”的格式把未使用字体也打进产物。
 */
export function buildHostFontMap(template, fontBytes) {
  const referenced = collectReferencedFamilies(template)
  const families = new Set([DEMO_FONT_FAMILY])
  for (const family of DEMO_FONT_FAMILIES) {
    if (family !== DEMO_FONT_FAMILY && referenced.has(family)) families.add(family)
  }
  return Object.fromEntries([...families].map(family => [family, fontBytes]))
}
