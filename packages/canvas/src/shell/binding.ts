// 「内容」分组：移植 print-Vue 3 轨的 PropertyPanel.bindingDescriptors + BindingControl.vue
// + ImageContentUpload.vue。
// 每项由 core 的绑定注册表声明（getElementBindings / getTableCellBindings），
// 输入框双击打开表达式编辑器，写回统一走 parsePath → 路径末段赋值（与 Vue 3 轨同实现）。
import { tr } from './controls.js'
import {
  getElementBindings, getTableCellBindings, syncGridRows,
  formatDataSourceDisplay, normalizeDataSourceValue, dataSourceFieldPath,
} from '@worm-print-platform/core/designer'
import type { BindingDescriptor, RuntimeElement } from '@worm-print-platform/core/designer'
import { h, render } from '../core/h'
import type { El } from '../core/h'
import { field } from './controls'
import type { ShellCtx } from './controls'
import { group } from './prop-group'
import type { DesignerStore } from '../core/store'

/**
 * 统一解析带点分段与数组下标的 targetPath 为段/索引混排数组（与 Vue 3 轨的 parsePath 同实现）
 * 例：'options.formatter' → ['options','formatter']
 * 例：'options.tableRows[0].cells[1].formatter' → ['options','tableRows',0,'cells',1,'formatter']
 */
export function parseBindingPath(targetPath: string): (string | number)[] {
  return targetPath.split('.').flatMap(segment => {
    const match = segment.match(/^([^\[]+)((?:\[\d+\])*)$/)
    if (!match) return [segment]
    const baseName = match[1]!
    const indices = [...match[2]!.matchAll(/\[(\d+)\]/g)].map(m => Number(m[1]!))
    return [baseName, ...indices]
  })
}

export function readBindingValue(element: RuntimeElement, targetPath: string): string {
  const segments = parseBindingPath(targetPath)
  const result = segments.reduce<any>(
    (current, seg) => (current === null || current === undefined ? '' : current[seg]),
    element,
  )
  return result ?? ''
}

/** 写回：先记录历史快照再赋值，保证撤销能恢复旧值；grid 分支同样在 syncGridRows 前入历史 */
export function writeBindingValue(
  store: DesignerStore, element: RuntimeElement, targetPath: string, value: string,
): void {
  const segments = parseBindingPath(targetPath)
  const lastKey = segments.pop()!
  const obj = segments.reduce<any>(
    (current, seg) => {
      if (current[seg] === undefined || current[seg] === null) current[seg] = {}
      return current[seg]
    },
    element,
  )
  const [, key, r, , c] = segments
  if (key === 'tableRows' && typeof r === 'number' && typeof c === 'number' && element.options.tableRows?.[r]?.type === 'grid') {
    store.recordHistory()
    obj[lastKey] = value || undefined
    syncGridRows(element.options, { r1: r, r2: r, c1: c, c2: c })
    store.emit()
    return
  }
  store.recordHistory()
  obj[lastKey] = value || undefined
  store.emit()
}

/** 当前应渲染的绑定项：表格有选区时只出选中单元格，否则按注册表（与 Vue 3 轨同口径） */
export function bindingDescriptorsFor(ctx: ShellCtx, el: RuntimeElement): BindingDescriptor[] {
  const s = ctx.store
  if (el.printElementType.type === 'table' && s.tableSelection?.elementId === el.id) {
    const { r1, c1 } = s.tableSelection
    const row = (el.options.tableRows ?? [])[r1]
    const rawListField = el.options.dataSource ?? el.options.fields?.[0]?.dataSource
    const listField = typeof rawListField === 'string'
      ? (dataSourceFieldPath(rawListField) ?? rawListField)
      : rawListField
    if (row) return getTableCellBindings(row.type, r1, c1, listField, el.options.tableGridPrefixColumns)
  }
  return getElementBindings(el)
}

/** 图片上传（对照 ImageContentUpload.vue）：写回路径固定为 options.src */
function imageUpload(ctx: ShellCtx, el: RuntimeElement): HTMLElement {
  // 需要节点引用来切「上传中...」文案，故直接建真实 DOM 再交给 render 挂载
  const label = document.createElement('label')
  label.className = 'pd-button small upload-label'
  render(h('svg', { class: 'pd-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
    h('path', { fill: 'currentColor', d: 'M12 3l4 4h-3v7h-2V7H8zm-7 12h14v5H5Z' }),
  ]), label)
  const textNode = document.createTextNode(tr(ctx, 'binding.k1'))
  const input = document.createElement('input')
  input.className = 'visually-hidden'
  input.type = 'file'
  input.accept = 'image/*'
  label.append(textNode, input)

  const setDisabled = (disabled: boolean) => {
    label.className = `pd-button small upload-label${disabled ? ' disabled' : ''}`
    input.disabled = disabled
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      alert(tr(ctx, 'binding.k2'))
      input.value = ''
      return
    }
    const upload = ctx.host.uploadImage
    if (!upload) {
      alert(tr(ctx, 'binding.k3'))
      input.value = ''
      return
    }
    setDisabled(true)
    textNode.textContent = tr(ctx, 'binding.k4')
    try {
      const url = await upload(file)
      if (url) writeBindingValue(ctx.store, el, 'options.src', url)
      else alert(tr(ctx, 'binding.k5'))
    } catch (err) {
      alert(err instanceof Error ? err.message : tr(ctx, 'binding.k6'))
    } finally {
      textNode.textContent = tr(ctx, 'binding.k7')
      setDisabled(!ctx.host.uploadImage)
      input.value = ''
    }
  })
  if (!ctx.host.uploadImage) setDisabled(true)

  const wrap = document.createElement('div')
  wrap.className = 'image-content-upload'
  const tip = document.createElement('p')
  tip.className = 'upload-tip'
  tip.textContent = tr(ctx, 'binding.k8')
  wrap.append(label, tip)
  return wrap
}

export function bindingGroup(ctx: ShellCtx, el: RuntimeElement): El | '' {
  const descriptors = bindingDescriptorsFor(ctx, el)
  // 无任何绑定项（如 cell 只继承作用域）时不出空「内容」分组
  if (descriptors.length === 0 && el.printElementType.type !== 'image') return ''
  const displayValue = (d: BindingDescriptor): string => {
    const raw = readBindingValue(el, d.targetPath)
    return d.dataSourcePath ? formatDataSourceDisplay(raw) : raw
  }
  const commitValue = (d: BindingDescriptor, raw: string): string =>
    d.dataSourcePath ? normalizeDataSourceValue(raw) : raw
  const openEditor = (d: BindingDescriptor) => ctx.fire('open-expression', {
    elementId: el.id,
    targetPath: d.targetPath,
    value: displayValue(d),
  })

  // Vue 3 轨的「内容」分组把 BindingControl 列表直接放进 .group-content（没有 form.pd-form 壳）
  return group(ctx, 'binding', tr(ctx, 'binding.k9'), 'Document', [
    ...descriptors.map(d => field(
      d.labelKey ? tr(ctx, d.labelKey) : d.label,
      h('div', { class: 'pd-expression-picker' }, [
        h('input', {
          class: 'pd-input',
          type: 'text',
          dataset: { focusKey: `bind:${d.targetPath}` },
          value: displayValue(d),
          placeholder: d.placeholder || tr(ctx, 'binding.k10'),
          // Vue 3 轨用 @input 实时写回；本包整体重绘会打断输入，改为 change（提交时机不同，结果一致）
          onChange: (ev: Event) => writeBindingValue(ctx.store, el, d.targetPath, commitValue(d, (ev.target as HTMLInputElement).value)),
          onDblclick: () => openEditor(d),
        }),
        h('button', {
          type: 'button', class: 'pd-button small', text: tr(ctx, 'binding.k12'),
          onClick: () => openEditor(d),
        }),
      ]),
      undefined,
      d.clearable
        ? h('button', {
            type: 'button', class: 'pd-icon-btn', text: '×',
            title: tr(ctx, 'binding.k11'), 'aria-label': tr(ctx, 'binding.k11'),
            onClick: () => writeBindingValue(ctx.store, el, d.targetPath, ''),
          })
        : undefined,
    )),
    el.printElementType.type === 'image' ? imageUpload(ctx, el) : '',
  ].filter(Boolean))
}
