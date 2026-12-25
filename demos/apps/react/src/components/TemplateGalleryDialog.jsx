// 示例模板库弹窗：版式与 demo 的 TemplateGalleryDialog 一致，点击「加载示例」唤出，选中后覆盖当前画布。
import { useEffect, useMemo, useRef, useState } from 'react'
import { SAMPLES } from '../templates'
import { CHART_SAMPLES } from '../templates-chart'
import { createSampleMatcher } from '../sample-search'
import { initSampleTip } from '../sample-tip'
import SampleThumb from '../SampleThumb'

const SAMPLE_LIBRARY = [...SAMPLES, ...CHART_SAMPLES]
const sampleMatcher = createSampleMatcher(SAMPLE_LIBRARY)
const GROUPS = ['全部', '单据', '标签', '小票', '图表', '字体']
const countOf = group => (group === '全部' ? SAMPLE_LIBRARY.length : SAMPLE_LIBRARY.filter(s => s.group === group).length)

export default function TemplateGalleryDialog({ visible, currentSample, onClose, onApply }) {
  const maskRef = useRef(null)
  const [activeGroup, setActiveGroup] = useState('全部')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')

  // 每次打开：默认选中当前示例（或第一个），避免「确定」按钮空态
  useEffect(() => {
    if (!visible) return
    setActiveGroup('全部')
    setSearchQuery('')
    setSelectedId(currentSample?.id || SAMPLE_LIBRARY[0].id)
  }, [visible, currentSample])

  const visibleSamples = useMemo(
    () => sampleMatcher.filter(searchQuery, activeGroup),
    [searchQuery, activeGroup],
  )

  // 过滤后选中项可能已不在结果中，收敛到首条，避免「使用该模板」作用于隐藏项
  useEffect(() => {
    if (!visibleSamples.some(s => s.id === selectedId)) setSelectedId(visibleSamples[0]?.id ?? '')
  }, [visibleSamples, selectedId])

  // 浮层挂在遮罩下，不进滚动区，避免被弹窗裁切；弹窗卸载时一并清理
  useEffect(() => {
    if (!visible) return undefined
    return initSampleTip(maskRef.current)
  }, [visible])

  if (!visible) return null

  const confirmGallery = () => {
    const sample = SAMPLE_LIBRARY.find(s => s.id === selectedId)
    if (sample) onApply(sample)
  }

  return (
    <div className="gallery-mask" ref={maskRef} onClick={onClose}>
      <div className="gallery-panel" onClick={e => e.stopPropagation()}>
        <div className="gallery-head">
          <span className="gallery-title">选择示例模板</span>
          <span className="gallery-subtitle">{SAMPLE_LIBRARY.length} 个示例 · 全部使用静态数据</span>
          <button type="button" className="gallery-close" onClick={onClose}>×</button>
        </div>

        <div className="gallery-search">
          <input
            className="gallery-search-input"
            type="text"
            placeholder="搜索名称或简介（支持拼音）"
            aria-label="搜索示例"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          {searchQuery
            ? <button type="button" className="gallery-search-clear" title="清空" onClick={() => setSearchQuery('')}>×</button>
            : null}
          <span className="gallery-search-count">{searchQuery ? `命中 ${visibleSamples.length} 项` : `共 ${visibleSamples.length} 项`}</span>
        </div>

        <div className="gallery-tabs">
          {GROUPS.map(g => (
            <button
              key={g}
              type="button"
              className={`gallery-tab${activeGroup === g ? ' on' : ''}`}
              onClick={() => setActiveGroup(g)}
            >
              {g}<span className="gallery-tab-count">{countOf(g)}</span>
            </button>
          ))}
        </div>

        <div className="gallery-body">
          {visibleSamples.map(s => (
            <div
              key={s.id}
              className={`sample-card${selectedId === s.id ? ' selected' : ''}${s.id === currentSample?.id ? ' current' : ''}`}
              data-tip={s.desc}
              onClick={() => setSelectedId(s.id)}
              onDoubleClick={confirmGallery}
            >
              <SampleThumb template={s.template} data={s.data} />
              <div className="sample-meta">
                <div className="sample-name">
                  {s.name}
                  {s.id === currentSample?.id ? <span className="sample-flag">当前</span> : null}
                  {s.template.tiling?.enabled ? <span className="sample-flag tiling">拼版</span> : null}
                </div>
                <div className="sample-paper">{s.paper}</div>
                <div className="sample-desc">{s.desc}</div>
              </div>
            </div>
          ))}
          {visibleSamples.length === 0
            ? <div className="gallery-empty">没有匹配的示例，换个关键词试试</div>
            : null}
        </div>

        <div className="gallery-foot">
          <span className="gallery-tip">选中后将覆盖当前画布内容（可撤销）</span>
          <div className="gallery-actions">
            <button type="button" className="gallery-btn ghost" onClick={onClose}>取消</button>
            <button type="button" className="gallery-btn" disabled={!selectedId} onClick={confirmGallery}>使用该模板</button>
          </div>
        </div>
      </div>
    </div>
  )
}
