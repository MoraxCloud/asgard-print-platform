
<template>
  <div class="fonts-mask" @click.self="close">
    <div class="fonts-panel" role="dialog" aria-modal="true" aria-label="宿主端字体查询">
      <div class="fonts-head">
        <span class="fonts-title">宿主端字体查询</span>
        <span class="fonts-subtitle">三列均为全量清单，按「三端都有 → 两端 → 单端」排序</span>
        <button type="button" class="fonts-refresh-all" title="重新查询三列" @click="loadAll">全部刷新</button>
        <button type="button" class="fonts-close" aria-label="关闭" @click="close">×</button>
      </div>

      <div class="fonts-toolbar">
        <input
          class="fonts-search"
          type="search"
          :value="keyword"
          placeholder="搜索字体族名（三列联动过滤，大小写与空格不敏感）"
          @input="onKeywordInput"
        />
        <button v-if="keyword" type="button" class="fonts-search-clear" @click="resetSearch">清空</button>
        <span class="fonts-legend">
          <i class="mark yes">✔</i> 已安装
          <i class="mark no">✘</i> 未安装
          <i class="mark unknown">—</i> 未知
        </span>
      </div>

      <section class="fonts-template">
        <div class="fonts-template-head">
          <h3>模板字体</h3>
          <span class="fonts-template-summary">{{ templateSummaryText }}</span>
          <span v-if="distributedCount" class="fonts-badge">其中 {{ distributedCount }} 个随模板分发</span>
        </div>
        <p v-if="!templateFamilies.length" class="fonts-empty">当前模板未使用任何字体族（走全局兜底字体栈）。</p>
        <table v-else class="fonts-table">
          <thead>
            <tr>
              <th>字体族</th>
              <th v-for="meta in SOURCE_META" :key="meta.id">{{ meta.title }}</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in templateFamilies" :key="item.key">
              <td class="fonts-family">{{ item.family }}</td>
              <td v-for="meta in SOURCE_META" :key="meta.id" class="fonts-mark-cell">
                <i class="mark" :class="markOf(meta.id, item.family)"
                   :title="MARK_TITLE[markOf(meta.id, item.family)]">{{ MARK_GLYPH[markOf(meta.id, item.family)] }}</i>
              </td>
              <td class="fonts-origin">{{ item.declared ? 'fonts[] 声明' : '元素 fontFamily' }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div class="fonts-columns">
        <section v-for="meta in SOURCE_META" :key="meta.id" class="fonts-column">
          <header class="fonts-col-head">
            <svg class="fonts-col-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="meta.icon" />
            </svg>
            <div class="fonts-col-title">
              <strong>{{ meta.title }}</strong>
              <small>{{ meta.desc }}</small>
            </div>
            <span class="fonts-col-state" :class="describeFontSourceState(sources[meta.id]).tone">
              {{ describeFontSourceState(sources[meta.id]).text }}
            </span>
          </header>

          <p v-if="sources[meta.id].status !== 'ready'" class="fonts-col-message">
            {{ sources[meta.id].message || '暂无可用清单' }}
          </p>
          <p v-else-if="!visibleFamilies(meta.id).length" class="fonts-col-message">
            {{ keyword ? `没有匹配「${keyword}」的字体族` : emptyHint(meta.id) }}
          </p>

          <ul v-else class="fonts-list" @scroll="onColumnScroll($event, meta.id)">
            <li v-for="row in visibleFamilies(meta.id)" :key="row.id" class="fonts-row">
              <span class="fonts-row-name" :title="row.family">{{ row.family }}</span>
              <span class="fonts-row-marks">
                <i v-for="mark in otherMarks(meta.id, row.family)" :key="mark.id"
                   class="mark" :class="mark.mark" :title="`${mark.label}：${MARK_TITLE[mark.mark]}`">
                  {{ MARK_GLYPH[mark.mark] }}
                </i>
              </span>
            </li>
          </ul>

          <footer class="fonts-col-foot">
            <span v-if="hasMore(meta.id)">已显示 {{ limits[meta.id] }} / 共 {{ totalOf(meta.id) }}</span>
            <span v-else-if="totalOf(meta.id)">共 {{ totalOf(meta.id) }} 个</span>
            <button type="button" class="fonts-col-retry" :disabled="!!refreshing" @click="refreshOne(meta.id)">
              {{ refreshing === meta.id ? '查询中…' : '重试' }}
            </button>
          </footer>
        </section>
      </div>
    </div>
  </div>
</template>
<script setup>
// 宿主端字体查询弹框：三列分别展示浏览器 / 桌面打印客户端 / 服务端的字体，并以模板字体为核心做三端对照。
// 口径说明：三列都是「全量」清单，模板字体区只做严格族名比对（normalizeFontQuery 口径），不做别名与模糊匹配。
import { computed, ref, shallowRef } from 'vue'
import { normalizeFontQuery } from '@worm-print-platform/core'
import {
  FONT_SOURCE_IDS,
  describeFontSourceState,
  pendingFontSource,
  queryBrowserFonts,
  queryClientFonts,
  queryServerFonts,
} from './font-sources.js'

const props = defineProps({
  /** 打印客户端实例（与「打印输出」弹窗同一条 WebSocket），离线时客户端列显示对应状态 */
  client: { type: Object, default: null },
  /** 取当前画布模板 JSON 的函数；模板字体区据此列出 fonts[] / pages[].fonts[] / 元素 fontFamily */
  readTemplate: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const SOURCE_META = [
  {
    id: 'browser',
    title: '浏览器',
    desc: 'Local Font Access；仅 Chromium 且需授权',
    icon: 'M4 5.5h16v13H4z M4 9h16 M8 5.5v3',
  },
  {
    id: 'client',
    title: '桌面打印客户端',
    desc: '客户端 fonts.query（本机内核枚举）',
    icon: 'M4 6h16v9H4z M8 15v4h8v-4 M4 11h4',
  },
  {
    id: 'server',
    title: '服务端',
    desc: 'render 服务 GET /fonts（fontconfig fc-list）',
    icon: 'M5 4h14v5H5z M5 15h14v5H5z M9 6.5h.01 M9 17.5h.01',
  },
]

/** CSS 通用族名：渲染器按规则替补，不对应任何可安装字体 */
const GENERIC_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui',
  'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong',
])

const PAGE_SIZE = 300
const SEARCH_DEBOUNCE_MS = 220

/** 状态与清单用 shallowRef 存：清单动辄上千条，不需要深层响应 */
const sources = shallowRef({
  browser: pendingFontSource(),
  client: pendingFontSource(),
  server: pendingFontSource(),
})
const summary = shallowRef({ loading: true, families: [], error: '' })
const keyword = ref('')
const appliedKeyword = ref('')
const limits = ref({ browser: PAGE_SIZE, client: PAGE_SIZE, server: PAGE_SIZE })
const refreshing = ref('')
let searchTimer = null

/** 族名集合：normalizeFontQuery 口径，用于三端命中判定与差异排序 */
const familySets = computed(() => {
  const map = {}
  for (const id of FONT_SOURCE_IDS) {
    map[id] = new Set(sources.value[id].families.map(name => normalizeFontQuery(name)))
  }
  // 三端是否全部就绪：只有全部就绪时，「另一端没有」才是确定结论；否则显示为「未知」
  map.__complete = FONT_SOURCE_IDS.every(id => sources.value[id].status === 'ready')
  return map
})

/** 单端命中状态：ready 且命中 → 'yes'；ready 未命中 → 'no'；未就绪 → 'unknown' */
function markOf(sourceId, family) {
  const source = sources.value[sourceId]
  if (!source || source.status !== 'ready') return 'unknown'
  return familySets.value[sourceId].has(normalizeFontQuery(family)) ? 'yes' : 'no'
}

const MARK_GLYPH = { yes: '✔', no: '✘', unknown: '—' }
const MARK_TITLE = { yes: '该端已安装', no: '该端未安装', unknown: '该端未就绪，无法判断' }

/** 模板字体区：{@link collectTemplateFontFamilies} 的并集，带上「随模板分发」标记 */
const templateFamilies = computed(() => {
  let tpl
  try {
    tpl = props.readTemplate()
  } catch {
    return []
  }
  const declared = new Set()
  const addDeclared = fonts => {
    if (!Array.isArray(fonts)) return
    for (const font of fonts) {
      const family = typeof font?.family === 'string' ? font.family.trim() : ''
      if (family) declared.add(normalizeFontQuery(family))
    }
  }
  addDeclared(tpl?.fonts)
  addDeclared(tpl?.bundledFonts)
  const pages = Array.isArray(tpl?.pages) ? tpl.pages : []
  for (const page of pages) addDeclared(page?.fonts)

  const result = []
  const seen = new Set()
  const push = (family, declaredInTemplate) => {
    const key = normalizeFontQuery(family)
    if (!key || seen.has(key)) return
    seen.add(key)
    result.push({ family, key, declared: declaredInTemplate || declared.has(key) })
  }
  const walk = value => {
    if (Array.isArray(value)) {
      value.forEach(walk)
      return
    }
    if (!value || typeof value !== 'object') return
    const options = value.options
    if (options && typeof options === 'object' && typeof options.fontFamily === 'string') {
      const family = options.fontFamily.trim()
      // 全局兜底字体栈（Microsoft YaHei, PingFang SC, ...）会把整串塞进 fontFamily，按逗号拆开逐个列；
      // 通用族名（serif/sans-serif/monospace）不是可安装字体，不参与三端对照
      for (const piece of family.split(',')) {
        const name = piece.replace(/^["']|["']$/g, '').trim()
        if (GENERIC_FAMILIES.has(name.toLowerCase())) continue
        push(name, false)
      }
    }
    for (const child of Object.values(value)) walk(child)
  }
  walk(tpl)
  return result
})

/** 模板字体统计：分发给本端的字体越多，三端差异的排障价值越低 */
const distributedCount = computed(() => templateFamilies.value.filter(item => item.declared).length)
/** 差异排序：三端都有 → 两端 → 单端；组内按字母序（localeCompare）。未就绪时不排序，避免把「未知」当成「没有」 */
function rankOf(sourceId, family) {
  if (!familySets.value.__complete) return 99
  const key = normalizeFontQuery(family)
  let hits = 0
  for (const id of FONT_SOURCE_IDS) if (familySets.value[id].has(key)) hits++
  return 3 - hits
}

/** 单列筛选后的全量行（不截断）：搜索过滤 → 差异分组排序 */
function filteredRows(sourceId) {
  const source = sources.value[sourceId]
  if (!source || source.status !== 'ready') return []
  const typed = appliedKeyword.value
  const rows = source.families.map(family => ({ family, rank: rankOf(sourceId, family), id: sourceId + ':' + family }))
  const matched = typed ? rows.filter(row => normalizeFontQuery(row.family).includes(typed)) : rows
  // 先过滤再排序最后截断：截断必须作用在命中集合上，否则搜索会漏掉排在原序号之后的命中项
  matched.sort((a, b) => (a.rank - b.rank) || a.family.localeCompare(b.family))
  return matched
}

/** 单列可见清单：在筛选结果上按当前列已展开数量截断 */
function visibleFamilies(sourceId) {
  return filteredRows(sourceId).slice(0, limits.value[sourceId])
}

/** 空清单提示：不同端的「空」含义不同，不能统一说成「没有字体」 */
function emptyHint(sourceId) {
  if (sourceId === 'browser') return '浏览器返回空清单：未授权或内核未提供字体数据（不等于本机没有字体）'
  if (sourceId === 'server') return '服务端未探测到字体：容器内通常需要 fontconfig 与已安装字体'
  return '该端未探测到任何字体族（不等于本机没有字体）'
}

/** 当前筛选条件下的条目总数（未搜索时等于该端全量） */
function totalOf(sourceId) {
  return filteredRows(sourceId).length
}

function hasMore(sourceId) {
  return totalOf(sourceId) > limits.value[sourceId]
}

function loadMore(sourceId) {
  limits.value = { ...limits.value, [sourceId]: limits.value[sourceId] + PAGE_SIZE }
}

function onColumnScroll(event, sourceId) {
  const el = event.target
  if (!hasMore(sourceId)) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadMore(sourceId)
}

/** 其余两端的命中徽标：本端列内天然存在，只标另外两端 */
function otherMarks(sourceId, family) {
  return FONT_SOURCE_IDS
    .filter(id => id !== sourceId)
    .map(id => ({ id, label: SOURCE_META.find(meta => meta.id === id).title, mark: markOf(id, family) }))
}

const templateSummaryText = computed(() => {
  const items = templateFamilies.value
  if (!items.length) return '当前模板未设置任何 font-family'
  const yes = items.filter(item => FONT_SOURCE_IDS.every(id => markOf(id, item.family) === 'yes')).length
  const unknown = items.some(item => FONT_SOURCE_IDS.some(id => markOf(id, item.family) === 'unknown'))
  return `共 ${items.length} 个字体族 · 三端均可用 ${yes} 个${unknown ? '（含未就绪端，部分结论待定）' : ''}`
})

/** 三列独立加载：任何一路失败只影响自己那一列 */
async function refreshSource(sourceId) {
  refreshing.value = sourceId
  sources.value = { ...sources.value, [sourceId]: pendingFontSource() }
  let next
  try {
    if (sourceId === 'browser') next = await queryBrowserFonts()
    else if (sourceId === 'client') next = await queryClientFonts(props.client)
    else next = await queryServerFonts()
  } catch (err) {
    next = { status: 'error', families: [], message: err?.message || '查询失败' }
  }
  sources.value = { ...sources.value, [sourceId]: next }
  limits.value = { ...limits.value, [sourceId]: PAGE_SIZE }
  refreshing.value = ''
}

function refreshOne(sourceId) {
  if (refreshing.value) return
  void refreshSource(sourceId)
}

function loadAll() {
  for (const id of FONT_SOURCE_IDS) void refreshSource(id)
}

let debounceTimer = null
function onKeywordInput(event) {
  const value = event.target.value
  keyword.value = value
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    appliedKeyword.value = normalizeFontQuery(value)
    limits.value = { browser: PAGE_SIZE, client: PAGE_SIZE, server: PAGE_SIZE }
  }, SEARCH_DEBOUNCE_MS)
}

function resetSearch() {
  keyword.value = ''
  appliedKeyword.value = ''
  limits.value = { browser: PAGE_SIZE, client: PAGE_SIZE, server: PAGE_SIZE }
}

function close() {
  emit('close')
}

loadAll()
</script>

<style scoped>
.fonts-mask {
  /* 设计器 Shadow DOM 内工具栏 z-index 为 100，遮罩必须更高才能完整盖住 */
  position: fixed; inset: 0; z-index: 9000;
  background: rgba(15, 23, 42, .45);
  display: flex; align-items: center; justify-content: center;
  padding: 16px;
}
.fonts-panel {
  width: min(1440px, calc(100vw - 32px));
  height: min(860px, calc(100vh - 32px));
  background: #fff; border-radius: 12px; overflow: hidden;
  display: flex; flex-direction: column;
  box-shadow: 0 24px 64px rgba(15, 23, 42, .28);
}
.fonts-head {
  display: flex; align-items: center; gap: 12px;
  padding: 14px 18px; border-bottom: 1px solid #e5e7eb;
}
.fonts-title { font-size: 16px; font-weight: 600; color: #111827; }
.fonts-subtitle { font-size: 12px; color: #6b7280; }
.fonts-refresh-all, .fonts-close, .fonts-col-retry, .fonts-search-clear {
  border: 1px solid #d1d5db; background: #fff; color: #374151;
  border-radius: 6px; font-size: 12px; padding: 4px 10px; cursor: pointer;
}
.fonts-refresh-all { margin-left: auto; }
.fonts-close { border: none; font-size: 20px; line-height: 1; padding: 2px 8px; color: #6b7280; }
.fonts-close:hover, .fonts-col-retry:hover, .fonts-refresh-all:hover { background: #f3f4f6; }
.fonts-toolbar {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 18px; border-bottom: 1px solid #e5e7eb; background: #fafafa;
}
.fonts-search {
  flex: 1; min-width: 240px; height: 32px; padding: 0 10px;
  border: 1px solid #d1d5db; border-radius: 6px; font-size: 13px;
}
.fonts-legend { font-size: 12px; color: #6b7280; display: flex; align-items: center; gap: 4px; }
.mark { font-style: normal; font-size: 13px; padding: 0 4px; }
.mark.yes { color: #059669; }
.mark.no { color: #dc2626; }
.mark.unknown { color: #9ca3af; }
.fonts-template {
  padding: 10px 18px 4px; border-bottom: 1px solid #e5e7eb;
  max-height: 32vh; overflow: auto;
}
.fonts-template-head { display: flex; align-items: baseline; gap: 10px; }
.fonts-template-head h3 { margin: 0; font-size: 13px; color: #111827; }
.fonts-template-summary { font-size: 12px; color: #6b7280; }
.fonts-badge {
  font-size: 11px; color: #1d4ed8; background: #eff6ff;
  border: 1px solid #bfdbfe; border-radius: 10px; padding: 1px 8px;
}
.fonts-empty { font-size: 12px; color: #9ca3af; margin: 6px 0; }
.fonts-table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
.fonts-table th {
  text-align: left; font-weight: 500; color: #6b7280;
  padding: 4px 8px; border-bottom: 1px solid #e5e7eb; white-space: nowrap;
}
.fonts-table td { padding: 3px 8px; border-bottom: 1px solid #f3f4f6; }
.fonts-family { color: #111827; }
.fonts-mark-cell { text-align: center; width: 92px; }
.fonts-origin { color: #9ca3af; white-space: nowrap; }
.fonts-columns {
  flex: 1; min-height: 0; display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: #e5e7eb;
}
.fonts-column {
  display: flex; flex-direction: column; min-height: 0; background: #fff;
}
.fonts-col-head {
  display: flex; align-items: center; gap: 8px;
  padding: 10px 12px; border-bottom: 1px solid #f3f4f6;
}
.fonts-col-icon { width: 18px; height: 18px; color: #4b5563; flex: none; }
.fonts-col-title { display: flex; flex-direction: column; min-width: 0; }
.fonts-col-title strong { font-size: 13px; color: #111827; }
.fonts-col-title small { font-size: 11px; color: #9ca3af; }
.fonts-col-state {
  margin-left: auto; font-size: 11px; padding: 1px 8px; border-radius: 10px;
  background: #f3f4f6; color: #4b5563; white-space: nowrap;
}
.fonts-col-state.ready { background: #ecfdf5; color: #047857; }
.fonts-col-state.loading { background: #eff6ff; color: #1d4ed8; }
.fonts-col-state.warn { background: #fffbeb; color: #b45309; }
.fonts-col-state.offline { background: #f3f4f6; color: #6b7280; }
.fonts-col-state.error { background: #fef2f2; color: #b91c1c; }
.fonts-col-message { margin: 0; padding: 16px 12px; font-size: 12px; color: #6b7280; }
.fonts-list { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 4px 0; list-style: none; }
.fonts-row {
  display: flex; align-items: center; gap: 8px;
  padding: 3px 12px; font-size: 12px;
}
.fonts-row:hover { background: #f9fafb; }
.fonts-row-name {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: #111827;
}
.fonts-row-marks { display: flex; flex: none; gap: 2px; }
.fonts-col-foot {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border-top: 1px solid #f3f4f6;
  font-size: 11px; color: #9ca3af;
}
.fonts-col-foot .fonts-col-retry { margin-left: auto; }
</style>