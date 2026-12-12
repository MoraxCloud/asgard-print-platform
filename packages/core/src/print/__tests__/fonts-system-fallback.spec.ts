import { describe, it, expect } from 'vitest'
import {
  collectFontIssues,
  escapeCssString,
  isBlockingFontIssue,
  pickDefaultSystemFontFamily,
  resolveEmbeddableSystemFontFamily,
  type PrintFontDeclaration,
} from '../fonts.js'
import type { TemplateData } from '../../render/types.js'

const SYS_FONT: PrintFontDeclaration = {
  family: 'PingFang SC',
  files: [],
}

function makeTemplate(overrides?: Partial<TemplateData>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] },
    footer: { height: 0, elements: [] },
    elements: [],
    ...overrides,
  }
}

describe('collectFontIssues system-fallback 策略', () => {
  it('fontFamily 留空时解析到本机已装默认字体并告警，不阻断', () => {
    const tpl = makeTemplate({
      elements: [
        { id: 'el-empty', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC', 'Arial'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const fallback = issues.find(i => i.code === 'FONT_SYSTEM_FALLBACK')
    expect(fallback?.severity).toBe('warning')
    expect(fallback?.fontFamily).toBe('PingFang SC')
    expect(fallback?.elementId).toBe('el-empty')
  })

  it('声明字体无在线 URL 但本机已装同名族时降级为告警', () => {
    const tpl = makeTemplate({
      fonts: [SYS_FONT],
      elements: [
        { id: 'el-sys', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'PingFang SC', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    expect(issues.some(i => i.code === 'FONT_SYSTEM_FALLBACK' && i.fontFamily === 'PingFang SC')).toBe(true)
  })

  it('声明字体未安装时回落到系统默认字体并告警，不阻断', () => {
    const tpl = makeTemplate({
      fonts: [{ family: 'MissingFont', files: [] }],
      elements: [
        { id: 'el-missing', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'MissingFont', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const fallback = issues.find(i => i.code === 'FONT_SYSTEM_FALLBACK' && i.elementId === 'el-missing')
    expect(fallback?.severity).toBe('warning')
    expect(fallback?.fontFamily).toBe('PingFang SC')
    expect(fallback?.message).toContain('MissingFont')
    expect(fallback?.message).toContain('PingFang SC')
  })

  it('声明字体未安装且本机无任何可用字体时仍阻断', () => {
    const tpl = makeTemplate({
      fonts: [{ family: 'MissingFont', files: [] }],
      elements: [
        { id: 'el-missing', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'MissingFont', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: [],
    })
    const blocking = issues.filter(isBlockingFontIssue)
    expect(blocking).toHaveLength(1)
    expect(blocking[0]!.fontFamily).toBe('MissingFont')
    expect(blocking[0]!.message).toContain('MissingFont')
  })

  it('未声明且本机未安装的字体族同样回落到系统默认字体，不阻断', () => {
    const tpl = makeTemplate({
      elements: [
        { id: 'el-undeclared', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'MissingFont', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const fallback = issues.find(i => i.code === 'FONT_SYSTEM_FALLBACK' && i.elementId === 'el-undeclared')
    expect(fallback?.fontFamily).toBe('PingFang SC')
    expect(fallback?.message).toContain('MissingFont')
  })

  it('多字体栈全部未安装时回落到系统默认字体并告警，不阻断', () => {
    const tpl = makeTemplate({
      elements: [
        {
          id: 'el-stack-missing',
          type: 'text',
          options: {
            left: 10, top: 10, width: 50, height: 10,
            fontFamily: '"Missing One", "Missing Two", sans-serif',
            testData: '中文',
          },
        },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const fallback = issues.find(i => i.code === 'FONT_SYSTEM_FALLBACK' && i.elementId === 'el-stack-missing')
    expect(fallback?.fontFamily).toBe('PingFang SC')
  })

  it('字体栈按顺序解析到第一个已装族，不回退到 sans-serif 字面名', () => {
    const tpl = makeTemplate({
      elements: [
        {
          id: 'el-stack',
          type: 'text',
          options: {
            left: 10, top: 10, width: 50, height: 10,
            fontFamily: '"Microsoft YaHei", "PingFang SC", Arial, sans-serif',
            testData: '中文',
          },
        },
      ],
    })
    const issues = collectFontIssues(tpl, {
      fontPolicy: 'system-fallback',
      availableSystemFonts: ['PingFang SC', 'Arial'],
    })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    expect(issues.find(i => i.code === 'FONT_SYSTEM_FALLBACK')?.fontFamily).toBe('PingFang SC')
  })

  it('无任何可用系统字体且 fontFamily 留空时仍阻断并提示', () => {
    const tpl = makeTemplate({
      elements: [{ id: 'el-empty', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, testData: '中文' } }],
    })
    const issues = collectFontIssues(tpl, { fontPolicy: 'system-fallback', availableSystemFonts: [] })
    const blocking = issues.filter(isBlockingFontIssue)
    expect(blocking).toHaveLength(1)
    expect(blocking[0]!.message).toMatch(/字体|安装/)
  })

  it('调用方未提供本机字体清单时按渲染端默认字体处理，不阻断', () => {
    const tpl = makeTemplate({
      elements: [{ id: 'el-no-list', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, testData: '中文' } }],
    })
    const issues = collectFontIssues(tpl, { fontPolicy: 'system-fallback' })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const undeclared = issues.find(i => i.code === 'FONT_UNDECLARED')
    expect(undeclared?.severity).toBe('warning')
    expect(undeclared?.message).toContain('渲染端默认字体')
  })

  it('声明字体无在线 URL 且调用方未提供清单时同样不阻断', () => {
    const tpl = makeTemplate({
      fonts: [{ family: 'MissingFont', files: [] }],
      elements: [
        { id: 'el-missing', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'MissingFont', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, { fontPolicy: 'system-fallback' })
    expect(issues.filter(isBlockingFontIssue)).toHaveLength(0)
    const issue = issues.find(i => i.code === 'FONT_NO_ONLINE_URL')
    expect(issue?.severity).toBe('warning')
    expect(issue?.message).toContain('渲染端默认字体')
  })

  it('默认 online-only 策略保持原有阻断行为', () => {
    const tpl = makeTemplate({
      fonts: [SYS_FONT],
      elements: [
        { id: 'el-sys', type: 'text', options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'PingFang SC', testData: '中文' } },
      ],
    })
    const issues = collectFontIssues(tpl, { availableSystemFonts: ['PingFang SC'] })
    expect(issues.some(i => i.code === 'FONT_NO_ONLINE_URL' && isBlockingFontIssue(i))).toBe(true)
  })

  it('默认族选择：显式默认优先，其次兜底栈顺序，最后首个已装族', () => {
    expect(pickDefaultSystemFontFamily(['Arial', 'PingFang SC'])).toBe('PingFang SC')
    expect(pickDefaultSystemFontFamily(['Arial', 'PingFang SC'], 'Arial')).toBe('Arial')
    expect(pickDefaultSystemFontFamily(['CustomFont'], 'Missing')).toBe('CustomFont')
    expect(pickDefaultSystemFontFamily([])).toBeUndefined()
    expect(pickDefaultSystemFontFamily([], 'TemplateFont')).toBe('TemplateFont')
  })
})

describe('resolveEmbeddableSystemFontFamily', () => {
  const bytes = new Uint8Array([1, 2, 3])
  const provider = (fsTypes: Record<string, number | undefined>) => ({
    load: async ({ family }: { family: string }) =>
      family in fsTypes ? { family, bytes, fsType: fsTypes[family] } : null,
  })

  it('跳过嵌入许可禁止的字体，命中下一个可嵌入族', async () => {
    const resolved = await resolveEmbeddableSystemFontFamily(
      provider({ 'PingFang SC': 4, 'Hiragino Sans GB': 8 }),
      ['PingFang SC', 'Hiragino Sans GB'],
    )
    expect(resolved?.family).toBe('Hiragino Sans GB')
  })

  it('显式默认可嵌入时优先使用', async () => {
    const resolved = await resolveEmbeddableSystemFontFamily(
      provider({ Arial: 8, 'PingFang SC': 4 }),
      ['PingFang SC', 'Arial'],
      'Arial',
    )
    expect(resolved?.family).toBe('Arial')
  })

  it('全部禁止或无 provider 时返回 undefined', async () => {
    expect(await resolveEmbeddableSystemFontFamily(undefined, ['Arial'])).toBeUndefined()
    expect(await resolveEmbeddableSystemFontFamily(provider({ 'PingFang SC': 4 }), ['PingFang SC'])).toBeUndefined()
  })

  it('fsType 未知按可嵌入处理', async () => {
    const resolved = await resolveEmbeddableSystemFontFamily(
      provider({ 'Custom Font': undefined }),
      ['Custom Font'],
      'Custom Font',
    )
    expect(resolved?.family).toBe('Custom Font')
  })
})

describe('escapeCssString', () => {
  it('转义引号、反斜杠、换行和控制字符', () => {
    expect(escapeCssString('A"B\\C\nD\u0001')).toBe('A\\"B\\\\C\\a D\\1 ')
  })
})
