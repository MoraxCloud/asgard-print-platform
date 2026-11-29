import { renderHtmlPages } from '@worm-print-platform/core/browser'
import { DYNAMIC_OPTION_KEYS, safeEval } from '@worm-print-platform/core'
import { createTemplate, DEMO_DATA, SCHEME_INFO, type DemoData } from './fixture'
import './styles.css'

type Scheme = keyof typeof SCHEME_INFO

const scheme = document.body.dataset.scheme as Scheme
const info = SCHEME_INFO[scheme]
const preview = document.querySelector<HTMLElement>('#preview')!
const shadow = preview.attachShadow({ mode: 'open' })
const urgent = document.querySelector<HTMLInputElement>('#urgent')!
const negative = document.querySelector<HTMLInputElement>('#negative')!
const hideRow = document.querySelector<HTMLInputElement>('#hide-row')!
const ruleEditor = document.querySelector<HTMLTextAreaElement>('#rule-editor')
const ruleError = document.querySelector<HTMLElement>('#rule-error')
const allowedRuleKeys = new Set<string>(DYNAMIC_OPTION_KEYS)
let customRules: Record<string, string> | null = null
let lastDiagnostics: Array<{ code: string; message: string }> = []
let lastHtml = ''

const defaultRules = {
  visible: 'urgent',
  color: "negative ? '#d0021b' : '#008000'",
  fontSize: 'urgent ? 18 : 10',
}

const ruleExamples = {
  logic: {
    visible: 'urgent && not blocked',
    color: "negative ? '#d0021b' : '#008000'",
    fontSize: 'urgent ? (negative ? 18 : 14) : 10',
  },
  nullish: {
    visible: 'urgent or negative',
    color: "themeColor ?? '#008000'",
    fontSize: 'urgent ? 18 : 10',
  },
  nested: {
    visible: 'items.length > 0 ? urgent : false',
    color: "amount < 0 ? '#d0021b' : (themeColor ?? '#008000')",
    fontSize: 'urgent ? (negative ? 18 : 14) : 10',
  },
}

document.querySelector('#title')!.textContent = info.title
const source = document.querySelector('#source')
if (source) source.textContent = info.source
const note = document.querySelector('#note')
if (note) note.textContent = info.note
if (ruleEditor) ruleEditor.value = JSON.stringify(defaultRules, null, 2)
urgent.checked = DEMO_DATA.urgent
negative.checked = DEMO_DATA.negative
hideRow.checked = scheme !== 'a'

function badgeDynamic(_data: DemoData) {
  return defaultRules
}

function resolve(schemeName: Scheme, data: DemoData) {
  const template = createTemplate()
  const badge = template.elements.find(element => element.id === 'badge')!
  const table = template.elements.find(element => element.id === 'tbl')!
  if (schemeName === 'a') {
    badge.options.dynamic = customRules ?? badgeDynamic(data)
  } else if (schemeName === 'd') {
    badge.options.script = `return {
      visible: data.urgent,
      props: { color: data.negative ? '#d0021b' : '#008000', fontSize: data.urgent ? 18 : 10 }
    }`
    table.options.script = `const rows = []
      for (let index = 0; index < data.items.length; index++) {
        if (index === 6) rows.push({ index, visible: false })
        else if (data.items[index].amount < 0) rows.push({ index, cells: { 1: { color: '#d0021b' } } })
      }
      return { rows }`
  } else {
    if (schemeName === 'b') {
      const style = safeEval("{ display: data.urgent ? 'block' : 'none', color: data.negative ? '#d0021b' : '#008000' }", { data })
      badge.options.color = style.color
      badge.options.fontSize = data.urgent ? 18 : 10
    } else {
      badge.options.color = data.negative ? '#d0021b' : '#008000'
      badge.options.fontSize = data.urgent ? 18 : 10
    }
    badge.options.dynamic = { visible: data.urgent ? 'true' : 'false' }
    if (hideRow.checked) data.items = data.items.filter((_item, index) => index !== 6)
  }
  return template
}

function parseRuleConfig(source: string): Record<string, string> {
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    throw new Error('规则必须是合法 JSON')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('规则必须是 JSON 对象')
  }
  for (const [key, expression] of Object.entries(value)) {
    if (!allowedRuleKeys.has(key)) throw new Error(`不支持的属性：${key}`)
    if (typeof expression !== 'string') throw new Error(`${key} 的规则必须是字符串`)
  }
  return value as Record<string, string>
}

function applyRuleConfig() {
  if (!ruleEditor || !ruleError) return
  try {
    customRules = parseRuleConfig(ruleEditor.value)
    ruleError.textContent = ''
    void render()
  } catch (error) {
    ruleError.textContent = error instanceof Error ? error.message : String(error)
  }
}

function resetRuleConfig() {
  if (!ruleEditor || !ruleError) return
  customRules = null
  ruleEditor.value = JSON.stringify(defaultRules, null, 2)
  ruleError.textContent = ''
  void render()
}

async function render() {
  document.body.dataset.ready = 'false'
  const data: DemoData = {
    urgent: urgent.checked,
    negative: negative.checked,
    blocked: false,
    themeColor: null,
    items: DEMO_DATA.items.map(item => ({ ...item })),
  }
  try {
    const result = await renderHtmlPages(
      resolve(scheme, data) as never,
      data,
      undefined,
      undefined,
      { allowElementScript: scheme === 'd' },
    )
    shadow.innerHTML = result.html
    lastHtml = result.html
    updateMetrics(result.pageCount, result.diagnostics ?? [])
    lastDiagnostics = result.diagnostics ?? []
    document.body.dataset.ready = 'true'
  } catch (error) {
    document.querySelector('#error')!.textContent = error instanceof Error ? error.message : String(error)
    document.body.dataset.ready = 'error'
  }
}

function updateMetrics(pageCount: number, diagnostics: Array<{ code: string; message: string }>) {
  const badge = shadow.querySelector<HTMLElement>('[data-element-id="badge"]')
  const probe = shadow.querySelector<HTMLElement>('[data-element-id="probe"]')
  const rows = shadow.querySelectorAll<HTMLElement>('tr[data-row-index]')
  const metrics = {
    pageCount,
    pageDomCount: shadow.querySelectorAll('.print-page').length,
    visibleRows: Math.max(0, rows.length - 1),
    hiddenRowText: shadow.textContent?.includes('隐藏行条目07') ?? true,
    badgePresent: badge !== null,
    badgeColor: badge ? getComputedStyle(badge).color : null,
    badgeFontSize: badge ? getComputedStyle(badge).fontSize : null,
    probeTop: probe ? Number.parseFloat(probe.style.top) : null,
    diagnostics,
  }
  document.querySelector('#metrics')!.textContent = JSON.stringify(metrics, null, 2)
}

function snapshot() {
  const badge = shadow.querySelector<HTMLElement>('[data-element-id="badge"]')
  const probe = shadow.querySelector<HTMLElement>('[data-element-id="probe"]')
  return {
    pageCount: shadow.querySelectorAll('.print-page').length,
    visibleRows: Math.max(0, shadow.querySelectorAll('tr[data-row-index]').length - 1),
    hiddenRowText: shadow.textContent?.includes('隐藏行条目07') ?? true,
    badgePresent: badge !== null,
    badgeColor: badge ? getComputedStyle(badge).color : null,
    badgeFontSize: badge ? getComputedStyle(badge).fontSize : null,
    probeTop: probe ? Number.parseFloat(probe.style.top) : null,
    diagnostics: lastDiagnostics,
  }
}

;(window as any).__dynamicDemo = { snapshot, rerender: render, getHtml: () => lastHtml }
for (const control of [urgent, negative, hideRow]) control.addEventListener('change', render)
document.querySelector('#apply-rules')?.addEventListener('click', applyRuleConfig)
document.querySelector('#reset-rules')?.addEventListener('click', resetRuleConfig)
document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach(button => {
  button.addEventListener('click', () => {
    const example = ruleExamples[button.dataset.example as keyof typeof ruleExamples]
    if (ruleEditor && example) ruleEditor.value = JSON.stringify(example, null, 2)
  })
})
void render()
