export { streamChatCompletion, OpenAIRequestError, } from './openai-client.js';
export { mountAIAssistant } from './ui.js';
export { TEMPLATE_CHANGE_TOOL, buildSystemPrompt, buildTurnContext } from './prompt.js';
export { annotationPaperPoint, annotationViewportPoint, clientToPaper, createAnnotation, hitTestElement, } from './annotations.js';
export { applyTemplateChanges, parseTemplateChangeProposal, summarizeTemplateChanges, } from './template-changes.js';
