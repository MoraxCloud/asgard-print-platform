import { describe, it, expect } from 'vitest'
import {
  collectFontIssues,
  isBlockingFontIssue,
  isOnlineFontUrl,
  mergeHostAndTemplateFonts,
  resolveFontDeclaration,
  selectNearestFontFile,
  type PrintFontDeclaration,
} from '../fonts.js'
import { generateHtml } from '../../render/html-generator.js'
import type { TemplateData } from '../../render/types.js'

const ONLINE_FONT: PrintFontDeclaration = {
  family: 'NotoSansSC',
  label: '思源黑体',
  aliases: ['Microsoft YaHei', '微软雅黑'],
  files: [
    { url: 'https://cdn.example.com/NotoSansSC-Regular.ttf', weight: 400 },
    { url: 'https://cdn.example.com/NotoSansSC-Bold.ttf', weight: 700 },
  ],
}

function makeTemplate(overrides?: Partial<TemplateData>): TemplateData {
  return {
    paper: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements: [],
    ...overrides,
  }
}

describe('fonts validation & alias resolution', () => {
  it('resolves exact family and aliases case-insensitively', () => {
    expect(resolveFontDeclaration('NotoSansSC', [ONLINE_FONT])?.family).toBe('NotoSansSC')
    expect(resolveFontDeclaration('notosanssc', [ONLINE_FONT])?.family).toBe('NotoSansSC')
    expect(resolveFontDeclaration('Microsoft YaHei', [ONLINE_FONT])?.family).toBe('NotoSansSC')
    expect(resolveFontDeclaration('微软雅黑', [ONLINE_FONT])?.family).toBe('NotoSansSC')
    expect(resolveFontDeclaration('SimSun', [ONLINE_FONT])).toBeUndefined()
  })

  it('merges host and template fonts with host overriding same family, template-unique preserved, aliases unioned', () => {
    const tplFonts: PrintFontDeclaration[] = [
      {
        family: 'NotoSansSC',
        label: '旧黑体',
        aliases: ['SimHei'],
        files: [{ url: 'https://old.example.com/regular.ttf', weight: 400 }],
      },
      {
        family: 'CustomMono',
        files: [{ url: 'https://tpl.example.com/mono.ttf', weight: 400 }],
      },
    ]
    const hostFonts: PrintFontDeclaration[] = [
      {
        family: 'NotoSansSC',
        label: '新黑体',
        aliases: ['Microsoft YaHei'],
        files: [{ url: 'https://host.example.com/regular.ttf', weight: 400 }],
      },
      {
        family: 'HostSerif',
        files: [{ url: 'https://host.example.com/serif.ttf', weight: 400 }],
      },
    ]
    const merged = mergeHostAndTemplateFonts(tplFonts, hostFonts)
    expect(merged.map(f => f.family)).toEqual(['NotoSansSC', 'CustomMono', 'HostSerif'])
    expect(merged[0]!.label).toBe('新黑体')
    expect(merged[0]!.files[0]!.url).toBe('https://host.example.com/regular.ttf')
    expect(merged[0]!.aliases).toEqual(['SimHei', 'Microsoft YaHei'])
  })

  it('identifies online font URLs with and without fontBaseUrl', () => {
    expect(isOnlineFontUrl('https://cdn.example.com/a.ttf')).toBe(true)
    expect(isOnlineFontUrl('http://cdn.example.com/a.ttf')).toBe(true)
    expect(isOnlineFontUrl('data:font/ttf;base64,AAA')).toBe(true)
    expect(isOnlineFontUrl('/fonts/a.ttf')).toBe(false)
    expect(isOnlineFontUrl('/fonts/a.ttf', 'https://cdn.example.com')).toBe(true)
    expect(isOnlineFontUrl('file:///C:/Windows/Fonts/simsun.ttf')).toBe(false)
  })

  it('flags FONT_UNDECLARED for missing or undeclared fontFamily (no ASCII exemption)', () => {
    const tpl = makeTemplate({
      elements: [
        {
          id: 'el-1',
          type: 'text',
          options: { left: 10, top: 10, width: 50, height: 10, testData: 'Hello World' },
        },
        {
          id: 'el-2',
          type: 'text',
          options: { left: 10, top: 25, width: 50, height: 10, fontFamily: 'Arial', testData: 'ABC' },
        },
      ],
    })
    const issues = collectFontIssues(tpl)
    expect(issues.filter(i => i.code === 'FONT_UNDECLARED')).toHaveLength(2)
    expect(issues.every(i => isBlockingFontIssue(i))).toBe(true)
  })

  it('flags FONT_STACK_NOT_SUPPORTED for comma-separated fontFamily', () => {
    const tpl = makeTemplate({
      fonts: [ONLINE_FONT],
      elements: [
        {
          id: 'el-stack',
          type: 'text',
          options: {
            left: 10, top: 10, width: 50, height: 10,
            fontFamily: 'NotoSansSC, Arial, sans-serif',
            testData: 'Test',
          },
        },
      ],
    })
    const issues = collectFontIssues(tpl)
    expect(issues.some(i => i.code === 'FONT_STACK_NOT_SUPPORTED' && i.elementId === 'el-stack')).toBe(true)
  })

  it('flags FONT_NO_ONLINE_URL when declared font only has relative URL without fontBaseUrl', () => {
    const tpl = makeTemplate({
      fonts: [{ family: 'LocalRel', files: [{ url: '/fonts/a.ttf', weight: 400 }] }],
      elements: [
        {
          id: 'el-rel',
          type: 'text',
          options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'LocalRel', testData: 'Hi' },
        },
      ],
    })
    expect(collectFontIssues(tpl).some(i => i.code === 'FONT_NO_ONLINE_URL')).toBe(true)
    expect(collectFontIssues(tpl, { fontBaseUrl: 'https://cdn.example.com' })).toHaveLength(0)
  })

  it('flags FONT_WEIGHT_MISSING as warning by default and blocking when strictWeights=true', () => {
    const tpl = makeTemplate({
      fonts: [{ family: 'LightOnly', files: [{ url: 'https://cdn.example.com/r.ttf', weight: 400 }] }],
      elements: [
        {
          id: 'el-bold',
          type: 'text',
          options: {
            left: 10, top: 10, width: 50, height: 10,
            fontFamily: 'LightOnly', fontWeight: 'bold', testData: 'Bold',
          },
        },
      ],
    })
    const issues = collectFontIssues(tpl)
    const weightIssue = issues.find(i => i.code === 'FONT_WEIGHT_MISSING')
    expect(weightIssue).toBeDefined()
    expect(isBlockingFontIssue(weightIssue!)).toBe(false)

    const strictIssues = collectFontIssues(tpl, { strictWeights: true })
    const strictWeightIssue = strictIssues.find(i => i.code === 'FONT_WEIGHT_MISSING')
    expect(strictWeightIssue).toBeDefined()
    expect(isBlockingFontIssue(strictWeightIssue!)).toBe(true)
  })

  it('flags FONT_ALIAS_CONFLICT when two families claim the same alias', () => {
    const tpl = makeTemplate({
      fonts: [
        { family: 'FontA', aliases: ['SharedAlias'], files: [{ url: 'https://cdn.example.com/a.ttf', weight: 400 }] },
        { family: 'FontB', aliases: ['SharedAlias'], files: [{ url: 'https://cdn.example.com/b.ttf', weight: 400 }] },
      ],
      elements: [
        {
          id: 'el-a',
          type: 'text',
          options: { left: 10, top: 10, width: 50, height: 10, fontFamily: 'SharedAlias', testData: 'A' },
        },
      ],
    })
    const issues = collectFontIssues(tpl)
    expect(issues.some(i => i.code === 'FONT_ALIAS_CONFLICT')).toBe(true)
    expect(issues.some(i => i.code === 'FONT_UNDECLARED')).toBe(false)
  })

  it('checks table cells with tableDefaultFontFamily fallback and flowList', () => {
    const tpl = makeTemplate({
      fonts: [ONLINE_FONT],
      elements: [
        {
          id: 'tbl-1',
          type: 'table',
          options: {
            left: 10, top: 10, width: 100, height: 40,
            tableDefaultFontFamily: '微软雅黑',
            tableRows: [
              {
                height: 10,
                cells: [
                  { content: 'ok' },
                  { content: 'bad', fontFamily: 'UnknownFont' },
                ],
              },
            ],
          },
        },
      ],
    })
    const issues = collectFontIssues(tpl)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.code).toBe('FONT_UNDECLARED')
    expect(issues[0]!.elementId).toBe('tbl-1')
  })

  it('selectNearestFontFile picks exact weight/style or nearest distance', () => {
    const decl: PrintFontDeclaration = {
      family: 'Test',
      files: [
        { url: 'https://cdn.example.com/400.ttf', weight: 400, style: 'normal' },
        { url: 'https://cdn.example.com/700.ttf', weight: 700, style: 'normal' },
      ],
    }
    expect(selectNearestFontFile(decl, 700, 'normal')?.url).toBe('https://cdn.example.com/700.ttf')
    expect(selectNearestFontFile(decl, 600, 'normal')?.url).toBe('https://cdn.example.com/700.ttf')
    expect(selectNearestFontFile(decl, 500, 'normal')?.url).toBe('https://cdn.example.com/400.ttf')
  })

  it('normalizes aliased fontFamily to canonical family in generateHtml', () => {
    const tpl = makeTemplate({
      fonts: [ONLINE_FONT],
      elements: [
        {
          id: 'el-alias',
          type: 'text',
          options: { left: 10, top: 10, width: 50, height: 10, fontFamily: '微软雅黑', testData: '你好' },
        },
      ],
    })
    const html = generateHtml(tpl, [{ pageIndex: 0, sections: [{ type: 'element', elementId: 'el-alias', renderTop: 10 }] }])
    expect(html).toContain('&quot;NotoSansSC&quot;')
  })
})
