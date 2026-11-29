import { resolveSystemVariables } from '../render/data-binder.js'
import type { ElementScriptRequest, ElementScriptResult } from '../render/dynamic-rules.js'
import type { DynamicDiagnostic, TemplateData, TemplateElement } from '../render/types.js'
import type { PrintSession } from './ports.js'

export interface ElementScriptRunResult {
  patches: Map<string, ElementScriptResult>
  diagnostics: DynamicDiagnostic[]
}

export function collectElementScriptRequests(
  template: TemplateData,
  printData: Record<string, unknown>,
): ElementScriptRequest[] {
  const data = { ...resolveSystemVariables(), ...printData }
  const requests: ElementScriptRequest[] = []
  const collect = (elements: TemplateElement[] | undefined): void => {
    for (const element of elements ?? []) {
      const source = element.options?.script
      if (typeof source !== 'string' || source.length === 0) continue
      requests.push({
        elementId: element.id,
        source,
        data,
        options: { ...element.options },
      })
    }
  }
  collect(template.header?.elements)
  collect(template.footer?.elements)
  collect(template.elements)
  return requests
}

export async function runElementScripts(
  session: PrintSession,
  template: TemplateData,
  printData: Record<string, unknown>,
  allow: boolean,
): Promise<ElementScriptRunResult> {
  const requests = collectElementScriptRequests(template, printData)
  const patches = new Map<string, ElementScriptResult>()
  const diagnostics: DynamicDiagnostic[] = []
  for (const request of requests) {
    if (!allow) {
      diagnostics.push({
        code: 'SCRIPT_NOT_ALLOWED', elementId: request.elementId,
        message: '元素脚本未放行，已跳过',
      })
      continue
    }
    if (!session.runScript) {
      diagnostics.push({
        code: 'SCRIPT_FAILED', elementId: request.elementId,
        message: '当前宿主不支持元素脚本',
      })
      continue
    }
    try {
      patches.set(request.elementId, await session.runScript(request))
    } catch (error) {
      diagnostics.push({
        code: 'SCRIPT_FAILED', elementId: request.elementId,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { patches, diagnostics }
}
