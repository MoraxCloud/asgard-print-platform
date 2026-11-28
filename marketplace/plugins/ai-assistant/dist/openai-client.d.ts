export interface ChatMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    tool_call_id?: string;
    name?: string;
}
export interface ChatTool {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
}
export interface ToolCall {
    id: string;
    name: string;
    arguments: string;
}
export interface StreamChatOptions {
    baseUrl: string;
    model: string;
    messages: ChatMessage[];
    tools: ChatTool[];
    signal?: AbortSignal;
    headers?: Record<string, string>;
    fetch?: typeof fetch;
}
export interface StreamChatResult {
    content: string;
    toolCalls: ToolCall[];
}
export declare class OpenAIRequestError extends Error {
    readonly status: number;
    constructor(message: string, status: number);
}
export declare function streamChatCompletion(options: StreamChatOptions, onDelta: (delta: string) => void): Promise<StreamChatResult>;
