import type { DesignerSnapshot } from '@worm-print-platform/canvas';
import type { CanvasAnnotation } from './types';
export declare function hitTestElement(snapshot: DesignerSnapshot, x: number, y: number): import("@worm-print-platform/canvas").DesignerSnapshotElement | null;
export declare function clientToPaper(snapshot: DesignerSnapshot, clientX: number, clientY: number): {
    x: number;
    y: number;
} | null;
export declare function createAnnotation(snapshot: DesignerSnapshot, clientX: number, clientY: number, id: string, createdAt?: number): CanvasAnnotation | null;
export declare function annotationPaperPoint(annotation: CanvasAnnotation, snapshot: DesignerSnapshot): {
    x: number;
    y: number;
} | null;
export declare function annotationViewportPoint(annotation: CanvasAnnotation, snapshot: DesignerSnapshot): {
    x: number;
    y: number;
} | null;
