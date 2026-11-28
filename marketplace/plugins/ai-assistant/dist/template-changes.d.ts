import type { ElementOptions, ElementType, ElementZone, MultiPageTemplateData, TemplateData } from '@worm-print-platform/core/designer';
export type TemplateChangeOperation = {
    type: 'updateElement';
    pageIndex?: number;
    id: string;
    changes: Partial<ElementOptions>;
} | {
    type: 'addElement';
    pageIndex?: number;
    id?: string;
    elementType: ElementType;
    zone: ElementZone;
    left: number;
    top: number;
    width: number;
    height: number;
    options?: Partial<ElementOptions>;
} | {
    type: 'deleteElement';
    pageIndex?: number;
    id: string;
} | {
    type: 'moveElement';
    pageIndex?: number;
    id: string;
    left: number;
    top: number;
    zone?: ElementZone;
} | {
    type: 'updatePage';
    pageIndex?: number;
    changes: Partial<Omit<TemplateData, 'elements' | 'header' | 'footer'>>;
};
export interface TemplateChangeProposal {
    summary: string;
    operations: TemplateChangeOperation[];
}
export interface TemplateChangeSummary {
    added: number;
    updated: number;
    moved: number;
    deleted: number;
    pages: number;
    total: number;
}
type TemplateInput = TemplateData | MultiPageTemplateData;
export declare function parseTemplateChangeProposal(value: unknown): TemplateChangeProposal;
export declare function summarizeTemplateChanges(operations: readonly TemplateChangeOperation[]): TemplateChangeSummary;
export declare function applyTemplateChanges(template: TemplateInput, operations: readonly TemplateChangeOperation[]): TemplateInput;
export {};
