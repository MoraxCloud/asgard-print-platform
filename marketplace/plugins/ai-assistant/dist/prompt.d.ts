import type { DesignerSnapshot } from '@worm-print-platform/canvas';
import type { ChatTool } from './openai-client';
import type { AIContext, CanvasAnnotation } from './types';
export declare const TEMPLATE_CHANGE_TOOL: ChatTool;
export declare function buildSystemPrompt(): string;
interface TurnContextInput {
    instruction: string;
    snapshot: DesignerSnapshot;
    annotations: readonly CanvasAnnotation[];
    context: AIContext;
}
export declare function buildTurnContext(input: TurnContextInput): string;
export {};
