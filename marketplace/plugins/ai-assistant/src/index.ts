export {
  streamChatCompletion,
  OpenAIRequestError,
} from './openai-client.js'
export type {
  ChatMessage,
  ChatTool,
  ToolCall,
  StreamChatOptions,
  StreamChatResult,
} from './openai-client.js'
export { mountAIAssistant } from './ui.js'
export { TEMPLATE_CHANGE_TOOL, buildSystemPrompt, buildTurnContext } from './prompt.js'
export {
  annotationPaperPoint,
  annotationViewportPoint,
  clientToPaper,
  createAnnotation,
  hitTestElement,
} from './annotations.js'
export type {
  AIAssistantHandle,
  AIAssistantOptions,
  AIContext,
  AnnotationAnchor,
  CanvasAnnotation,
} from './types.js'
export {
  applyTemplateChanges,
  parseTemplateChangeProposal,
  summarizeTemplateChanges,
} from './template-changes.js'
export type {
  TemplateChangeOperation,
  TemplateChangeProposal,
  TemplateChangeSummary,
} from './template-changes.js'
