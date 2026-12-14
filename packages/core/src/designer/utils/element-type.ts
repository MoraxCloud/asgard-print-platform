// 元素类型统一判定：设计器模型（printElementType.type）与运行时/顶层 type 同 JSON，
// 出纸与设计器各端用同一函数判断，避免顶层 type 模板被漏判。

/** 判定所需的最小结构：顶层 type 与嵌套 printElementType.type 可能同时存在 */
export interface ElementTypeFields {
  readonly type?: string
  readonly printElementType?: { readonly type?: string } | undefined
}

/** 元素类型：顶层 type 优先，printElementType.type 兜底，缺省 'text' */
export function resolveElementType(el: ElementTypeFields | null | undefined): string {
  return el?.type || el?.printElementType?.type || 'text'
}
