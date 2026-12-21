// Evaluación reproducible: extractor anterior (hce.ts, analyzeClinicalText) frente al adaptador del CMO Clinical Extractor.
// Se ejecuta con `npm run eval:extractor` (vitest; imprime la tabla con EVAL_PRINT=1).
import {extract} from '../cmo-ds/cmo-clinical-extractor.js';
import {analyzeClinicalText} from './hce';
import {adapter, toAnswers, variables} from './extractor-adapter';
import {determineFinalPriority, pointsFor} from './scoring';
import {GOLD, REFERENCE_DATE, type GoldCase} from '../../tests/fixtures/extractor-gold';

export const VARS = variables.map((v) => v.id);
type Out = {kind: 'none'} | {kind: 'review'} | {kind: 'firm'; value: string};
// Correspondencia entre las variables del extractor y las opciones del modelo (variables multi).
const LEGACY_MAP: Record<string, string> = {'comorbidities_joint:comorbidities': 'comorbidities', 'comorbidities_joint:degenerative_joint': 'degenerative_joint', 'lifestyle:intense': 'lifestyle_intense', 'lifestyle:cv_risk': 'lifestyle_cv'};
/** Extractor anterior. Se le da la patología de la referencia (como si el usuario la hubiera seleccionado antes), lo cual le favorece. */
export const legacy = (c: Pick<GoldCase, 'text' | 'gold'>): Record<string, Out> => {
  const g = c.gold.pathology; const path = g === 'ha' || g === 'hb' || g === 'vw' ? g : undefined;
  const out: Record<string, Out> = {};
  for (const s of analyzeClinicalText(c.text, path)) {
    const id = LEGACY_MAP[`${s.variableId}:${s.value}`] ?? s.variableId;
    const value = LEGACY_MAP[`${s.variableId}:${s.value}`] ? 'yes' : s.value;
    out[id] = s.confidence === 'review' ? {kind: 'review'} : {kind: 'firm', value};
  }
  return out;
};
export const current = (c: Pick<GoldCase, 'text'>): Record<string, Out> => {
  const res = extract(c.text, adapter, {referenceDate: REFERENCE_DATE});
  return Object.fromEntries(Object.values(res.variables).map((v: any) => [v.id, v.status === 'green' && v.value !== null ? {kind: 'firm', value: v.value} : v.status === 'grey' && !v.excluded.length ? {kind: 'none'} : {kind: 'review'}])) as Record<string, Out>;
};
const goldOf = (g: string | undefined): Out => g === undefined ? {kind: 'none'} : g === 'review' ? {kind: 'review'} : {kind: 'firm', value: g};
/** Puntuación y prioridad con el motor ORIGINAL (scoring.ts). recs = [[id, valor]] del extractor. */
export const levelOf = (recs: [string, string][]) => { const {answers, pathology} = toAnswers(Object.fromEntries(recs)); const r = determineFinalPriority(answers, pathology as any); return {score: r.score, final: r.final}; };
const weight = (id: string, value: string) => {
  if (id === 'advanced_therapy') return value === 'yes' ? 1000 : 0;
  if (id === 'pathology') return value === 'ha' ? 1 : value === 'hb' ? 2 : 3; // un cambio de patología cambia las variables aplicables
  if (id === 'comorbidities') return value === 'yes' ? pointsFor('comorbidities_joint', ['comorbidities']) : 0;
  if (id === 'degenerative_joint') return value === 'yes' ? pointsFor('comorbidities_joint', ['degenerative_joint']) : 0;
  if (id === 'lifestyle_intense') return value === 'yes' ? pointsFor('lifestyle', ['intense']) : 0;
  if (id === 'lifestyle_cv') return value === 'yes' ? pointsFor('lifestyle', ['cv_risk']) : 0;
  return pointsFor(id, value);
};

export function evaluate(fn: (c: GoldCase) => Record<string, Out>, cases: GoldCase[] = GOLD) {
  const t = {tp: 0, fn: 0, fp: 0, correct: 0, goldFirm: 0, conservative: 0, unsafe: 0, wrongValue: 0, scoring: 0, priorityDiff: 0};
  const t0 = performance.now(); const detail: {id: string; errs: string[]}[] = [];
  for (const c of cases) {
    const ext = fn(c), errs: string[] = [], recG: [string, string][] = [], recE: [string, string][] = [];
    for (const id of VARS) {
      const g = goldOf(c.gold[id]), e: Out = ext[id] || {kind: 'none'};
      if (g.kind !== 'none' && e.kind !== 'none') t.tp++; else if (g.kind !== 'none') { t.fn++; errs.push(`${id}: no detectado`); } else if (e.kind !== 'none') { t.fp++; errs.push(`${id}: detección sin información en la referencia`); }
      if (g.kind === 'firm') { t.goldFirm++; if (e.kind === 'firm' && e.value === g.value) t.correct++; else if (e.kind === 'firm') { t.wrongValue++; errs.push(`${id}: ${e.value} ≠ ${g.value}`); } else if (e.kind === 'review') t.conservative++; }
      else if (e.kind === 'firm') { t.unsafe++; errs.push(`${id}: propuesta firme donde la referencia exige revisión o no hay dato`); }
      if (g.kind === 'firm') recG.push([id, g.value]);
      if (e.kind === 'firm') { recE.push([id, e.value]); if (g.kind !== 'firm' || weight(id, e.value) !== weight(id, g.value)) t.scoring++; }
    }
    const a = levelOf(recG), b = levelOf(recE);
    if (b.final < a.final) t.priorityDiff++; // prioridad menor = más urgente (sobreestimación)
    detail.push({id: c.id, errs});
  }
  return {t, ms: (performance.now() - t0) / cases.length, detail};
}
const f1 = (t: any) => { const d = 2 * t.tp + t.fp + t.fn; return d ? (200 * t.tp / d).toFixed(1) : '—'; };
const pct = (a: number, b: number) => b ? (100 * a / b).toFixed(1) : '—';
export function reportTable(verbose = false) {
  const nd = GOLD.filter((c) => c.set === 'dev').length, ne = GOLD.filter((c) => c.set === 'eval').length;
  const sets: [string, GoldCase[]][] = [[`Dev (${nd})`, GOLD.filter((c) => c.set === 'dev')], [`Eval (${ne})`, GOLD.filter((c) => c.set === 'eval')], [`Total (${GOLD.length})`, GOLD]];
  const lines = ['| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const [n, cs] of sets) for (const [l, fn] of [['extractor anterior (hce.ts)', legacy], ['CMO Clinical Extractor', current]] as const) { const r = evaluate(fn as any, cs), t = r.t;
    lines.push(`| ${n} | ${l} | ${pct(t.tp, t.tp + t.fn)} % (${t.tp}/${t.tp + t.fn}) | ${pct(t.tp, t.tp + t.fp)} % | ${f1(t)} | ${t.fn} | ${t.fp} | ${t.correct}/${t.goldFirm} | ${t.unsafe} | ${t.wrongValue} | ${t.scoring} | ${t.priorityDiff} | ${r.ms.toFixed(2)} |`); }
  if (verbose) for (const [n, cs] of sets.slice(0, 2)) evaluate(current as any, cs).detail.filter((d) => d.errs.length).forEach((d) => lines.push(`${n} ${d.id} ${d.errs.join('; ')}`));
  return lines.join('\n');
}
