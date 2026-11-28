import type { PrintBusinessField } from '@worm-print-platform/core/designer';
import type { DesignerSnapshot, PrintDesignerElement } from '@worm-print-platform/canvas';
export interface AIContext {
    templateName?: string;
    fields?: readonly PrintBusinessField[];
    data?: readonly Record<string, unknown>[];
}
export type AnnotationAnchor = {
    kind: 'element';
    elementId: string;
    offsetX: number;
    offsetY: number;
} | {
    kind: 'point';
    x: number;
    y: number;
};
export interface CanvasAnnotation {
    id: string;
    pageIndex: number;
    anchor: AnnotationAnchor;
    text: string;
    resolved: boolean;
    createdAt: number;
}
export interface AIAssistantOptions {
    designer: PrintDesignerElement;
    baseUrl: string;
    model: string;
    headers?: Record<string, string>;
    container?: HTMLElement;
    title?: string;
    getContext?: () => AIContext;
    onTemplateApplied?: (template: DesignerSnapshot['template']) => void;
    fetch?: typeof fetch;
}
export interface AIAssistantHandle {
    open(): void;
    close(): void;
    startAnnotation(): void;
    dispose(): void;
}
