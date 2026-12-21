export interface ExtractorPanelHandle { reset(): void; destroy(): void }
/** Panel común «Extracción asistida de información clínica» (DS 0.4.0). La configuración se documenta en cmo-extractor-panel.js. */
export function mountExtractorPanel(root: HTMLElement, cfg: Record<string, any>): ExtractorPanelHandle;
