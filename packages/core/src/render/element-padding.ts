// 元素内容内边距单点：模板字段 contentPadding*（mm）在此收口，
// 出纸、画布、OFD 与测量探针只认这一份解析，禁止各自再拼一套扣减/拼接逻辑。

/** 元素内容内边距，mm */
export interface ContentPadding {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

/** 解析所需的结构下界：ElementOptions 与出纸侧宽松 opts 记录都能直接传入 */
export interface ContentPaddingFields {
  readonly contentPaddingTop?: number
  readonly contentPaddingRight?: number
  readonly contentPaddingBottom?: number
  readonly contentPaddingLeft?: number
}

function nonNegativeMm(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** 四边内边距；未设 / 负数 / 非有限数一律按 0 */
export function resolveContentPadding(o: ContentPaddingFields | undefined): ContentPadding {
  return {
    top: nonNegativeMm(o?.contentPaddingTop),
    right: nonNegativeMm(o?.contentPaddingRight),
    bottom: nonNegativeMm(o?.contentPaddingBottom),
    left: nonNegativeMm(o?.contentPaddingLeft),
  }
}

/** 是否有任一非 0 边（决定是否向样式输出 padding、是否强制复选框下沉） */
export function hasContentPadding(p: ContentPadding): boolean {
  return p.top > 0 || p.right > 0 || p.bottom > 0 || p.left > 0
}

/** 内容盒尺寸（mm）；内边距超过盒尺寸时夹到 0，不出现负值 */
export function contentBoxSize(
  width: number,
  height: number,
  p: ContentPadding,
): { width: number; height: number } {
  const w = Number.isFinite(width) ? width : 0
  const h = Number.isFinite(height) ? height : 0
  return {
    width: Math.max(0, w - p.left - p.right),
    height: Math.max(0, h - p.top - p.bottom),
  }
}

/** CSS 四值简写（top right bottom left），mm 进纸面 */
export function contentPaddingCss(p: ContentPadding): string {
  return `${p.top}mm ${p.right}mm ${p.bottom}mm ${p.left}mm`
}
