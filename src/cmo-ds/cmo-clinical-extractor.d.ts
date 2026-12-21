// Declaraciones mínimas (sin tipado estricto) del CMO Clinical Extractor para esta aplicación TypeScript.
export const EXTRACTOR_VERSION: string;
export function extract(text: string, adapter: any, opts?: {referenceDate?: string | null}): {variables: Record<string, any>; [k: string]: any};
export function buildInterview(result: any, adapter: any): {items: any[]; note: string | null};
export function analyzeUncertainty(adapter: any, confirmed: Record<string, any>): {reliable: boolean; reason?: string; [k: string]: any};
export const PRIVACY_NOTICE: string;
export const escapeHtml: (s: unknown) => string;
