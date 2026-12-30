export interface LegacyCellData {
  readonly [key: string]: unknown
  readonly cellType?: string
  readonly formatter?: string
  readonly src?: string
}

export interface ContentBox {
  readonly width: number
  readonly height: number
}

export interface MigratedChild {
  readonly id: string
  readonly type: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly options: Readonly<Record<string, unknown>>
}

export interface MigratedCell {
  readonly children: readonly MigratedChild[]
  readonly parent: Readonly<Record<string, unknown>>
}

interface MigrationSpec {
  readonly type: string
  readonly keys: readonly string[]
  readonly srcFallback?: boolean
}

const MIGRATION_SPECS: Readonly<Record<string, MigrationSpec>> = {
  text: {
    type: 'text',
    keys: ['formatter', 'fontSize', 'fontFamily', 'fontWeight', 'color', 'textAlign', 'verticalAlign'],
  },
  barcode: {
    type: 'barcode',
    keys: ['formatter', 'barcodeType', 'barWidth', 'barHeight', 'barQuietZone', 'showBarcodeText', 'printerDpi', 'fit', 'maxWidth', 'maxHeight'],
  },
  qrcode: {
    type: 'qrcode',
    keys: ['formatter', 'qrCodeLevel', 'qrQuietZone', 'fit', 'maxWidth', 'maxHeight'],
  },
  image: {
    type: 'image',
    keys: ['src', 'fit', 'fitScale', 'objectPosition', 'maxWidth', 'maxHeight'],
    srcFallback: true,
  },
}

export function cellToChildren(cell: LegacyCellData, contentBox: ContentBox, newId: () => string): MigratedCell {
  const parent: Record<string, unknown> = { ...cell }
  const spec = cell.cellType === undefined ? undefined : MIGRATION_SPECS[cell.cellType]
  const formatter = typeof cell.formatter === 'string' ? cell.formatter : ''
  const src = typeof cell.src === 'string' ? cell.src : ''

  if (spec === undefined) {
    delete parent.cellType
    return { children: [], parent }
  }

  const hasContent = spec.srcFallback === true ? src !== '' || formatter !== '' : formatter !== ''
  const options: Record<string, unknown> = {}

  if (hasContent) {
    for (const key of spec.keys) {
      if (key === 'src') {
        const srcValue = src !== '' ? src : formatter
        if (srcValue !== '') options.src = srcValue
      } else if (key === 'formatter') {
        if (formatter !== '') options.formatter = formatter
      } else if (cell[key] !== undefined) {
        options[key] = cell[key]
      }
    }
  }

  for (const key of spec.keys) delete parent[key]
  if (spec.srcFallback === true) delete parent.formatter
  delete parent.cellType

  const children: MigratedChild[] = hasContent
    ? [{ id: newId(), type: spec.type, left: 0, top: 0, width: contentBox.width, height: contentBox.height, options }]
    : []

  return { children, parent }
}

export interface DuplicableChild {
  readonly id: string
  readonly options?: Readonly<Record<string, unknown>>
  readonly children?: readonly DuplicableChild[]
}

export function duplicateChildren(children: readonly DuplicableChild[], newId: (oldId: string) => string): DuplicableChild[] {
  return children.map(child => {
    const options = child.options === undefined
      ? undefined
      : child.options.groupId === undefined
        ? child.options
        : { ...child.options, groupId: newId(String(child.options.groupId)) }
    return {
      ...child,
      id: newId(child.id),
      ...(options === undefined ? {} : { options }),
      ...(child.children === undefined ? {} : { children: duplicateChildren(child.children, newId) }),
    }
  })
}
