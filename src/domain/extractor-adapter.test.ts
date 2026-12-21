import {describe, expect, it} from 'vitest';
import {extract, buildInterview, analyzeUncertainty} from '../cmo-ds/cmo-clinical-extractor.js';
import {adapter, withCase, variables} from './extractor-adapter';
import {evaluate, legacy, current, levelOf, reportTable} from './extractor-eval';
import {GOLD, REFERENCE_DATE} from '../../tests/fixtures/extractor-gold';
import {determineFinalPriority, calculateScore} from './scoring';
import {MODEL} from '../data/stratificationModel';

const run = (t: string) => extract(t, adapter, {referenceDate: REFERENCE_DATE});

describe('banco sintético y evaluación', () => {
  it('≥30 casos, conjuntos dev/eval separados, ids únicos', () => {
    expect(GOLD.length).toBeGreaterThanOrEqual(30); expect(new Set(GOLD.map((c) => c.id)).size).toBe(GOLD.length);
    expect(GOLD.filter((c) => c.set === 'dev').length).toBeGreaterThanOrEqual(10); expect(GOLD.filter((c) => c.set === 'eval').length).toBeGreaterThanOrEqual(15);
  });
  for (const set of ['dev', 'eval'] as const) it(`(${set}) sin firmes indebidas ni errores de valor/puntuación, y mejor sensibilidad que el extractor anterior`, () => {
    const cs = GOLD.filter((c) => c.set === set), a = evaluate(legacy, cs).t, b = evaluate(current, cs).t;
    expect(b.unsafe).toBe(0); expect(b.wrongValue).toBe(0); expect(b.scoring).toBe(0); expect(b.priorityDiff).toBe(0);
    expect(b.tp).toBeGreaterThanOrEqual(a.tp); expect(b.tp / (b.tp + b.fn)).toBeGreaterThanOrEqual(0.9);
  });
  it('tabla de resultados (EVAL_PRINT=1 la escribe en la consola)', () => { const t = reportTable(true); expect(t).toContain('CMO Clinical Extractor'); if ((globalThis as any).process?.env?.EVAL_PRINT) (globalThis as any).process.stdout.write('\n' + t + '\n'); });
});

describe('regresión: motor original sin cambios', () => {
  it('el adaptador no reimplementa el cálculo: usa determineFinalPriority (pesos, cortes y regla obligatoria intactos)', () => {
    const adv = levelOf([['advanced_therapy', 'yes']]); expect(adv.final).toBe(1); // regla obligatoria del modelo
    expect(levelOf([['pathology', 'ha'], ['hemophilia_severity', 'severe']])).toEqual({score: calculateScore({hemophilia_severity: 'severe'}, 'ha'), final: determineFinalPriority({hemophilia_severity: 'severe'}, 'ha').final});
    expect(levelOf([])).toEqual({score: 0, final: 3});
  });
  it('cobertura: el adaptador declara las 22 variables del modelo (las multi, por opción) y la regla de terapia avanzada', () => {
    const ids = new Set(variables.map((v) => v.id));
    for (const v of MODEL) if (!v.multi) expect(ids.has(v.id), v.id).toBe(true);
    for (const id of ['comorbidities', 'degenerative_joint', 'lifestyle_intense', 'lifestyle_cv', 'advanced_therapy', 'pathology']) expect(ids.has(id), id).toBe(true);
  });
});

describe('comportamiento clínico del adaptador', () => {
  it('las propuestas usan solo valores del modelo', () => {
    const allowed: Record<string, string[]> = Object.fromEntries(MODEL.filter((v) => !v.multi).map((v) => [v.id, v.options.map((o) => o.value)]));
    for (const c of GOLD) for (const v of Object.values(run(c.text).variables) as any[]) for (const p of v.proposals) if (p.value != null && typeof p.value !== 'object') {
      if (v.id === 'pathology') expect(['ha', 'hb', 'vw']).toContain(p.value); else if (allowed[v.id]) expect(allowed[v.id], `${c.id}/${v.id}`).toContain(p.value); else expect(['yes', 'no'], `${c.id}/${v.id}`).toContain(p.value);
    }
  });
  it('antecedentes familiares no se atribuyen al paciente', () => {
    expect((run('Hermano con hemofilia A.').variables as any).pathology.status).not.toBe('green');
    expect((run('Madre con depresión.').variables as any).psychological.status).not.toBe('green');
    expect((run('Padre con inhibidores.').variables as any).inhibitors.status).not.toBe('green');
  });
  it('la ausencia de información nunca es un valor seguro', () => { const r = run('Paciente en seguimiento.').variables as any; for (const id of Object.keys(r)) expect(r[id].status, id).toBe('grey'); });
  it('cortes del propio modelo: IMC ≥30, actividad <1 % / 1–5 % / >5 %, >2 hemorragias espontáneas', () => {
    const v = (t: string) => run(t).variables as any;
    expect(v('IMC 30.').obesity.value).toBe('yes'); expect(v('IMC 29,9.').obesity.value).toBe('no');
    expect(v('Hemofilia A. FVIII 0,5%.').hemophilia_severity.value).toBe('severe'); expect(v('FVIII 5%.').hemophilia_severity.value).toBe('moderate'); expect(v('FVIII 6%.').hemophilia_severity.value).toBe('mild');
    expect(v('FVIII 45%.').hemophilia_severity.status).not.toBe('green'); expect(v('FVIII >5%.').hemophilia_severity.status).not.toBe('green');
    expect(v('3 hemartrosis espontáneas al año que requirieron tratamiento.').bleeds.value).toBe('yes'); expect(v('2 hemartrosis espontáneas al año.').bleeds.value).toBe('no');
    expect(v('5 hemartrosis al año.').bleeds.status).not.toBe('green'); // sin precisar espontáneas
  });
  it('edad: tramos 18–50 / >50; menores de 18 no se proponen (modelo solo adulto)', () => {
    const v = (t: string) => run(t).variables as any;
    expect(v('Varón de 50 años.').age.value).toBe('18-50'); expect(v('Varón de 51 años.').age.value).toBe('over50'); expect(v('Paciente de 16 años.').age.status).not.toBe('green');
    expect(v('Hemofilia desde hace 20 años.').age.status).toBe('grey');
  });
  it('terapia génica (regla obligatoria → Prioridad 1): firme solo si consta que se ha recibido', () => {
    const v = (t: string) => run(t).variables as any;
    expect(v('Recibió terapia génica en 2024.').advanced_therapy.value).toBe('yes');
    expect(v('Candidato a terapia génica.').advanced_therapy.status).not.toBe('green');
    expect(v('Se plantea terapia génica.').advanced_therapy.status).not.toBe('green');
    expect(v('No es candidato a terapia génica.').advanced_therapy.status).not.toBe('green');
    expect(v('Terapia génica.').advanced_therapy.status).not.toBe('green');
  });
  it('negación en enumeración no se extiende a la profilaxis como valor firme «No»', () => {
    expect((run('Sin inhibidores, en profilaxis con factor VIII.').variables as any).prophylaxis.value).not.toBe('no');
    expect((run('No recibe profilaxis.').variables as any).prophylaxis.value).toBe('no');
  });
  it('vía de administración inferida del fármaco: solo ámbar; con vía expresa, firme', () => {
    expect((run('Emicizumab.').variables as any).route.status).toBe('amber');
    expect((run('Factor VIII intravenoso.').variables as any).route.value).toBe('iv');
    expect((run('Actividad de FVIII 3%. Inhibidores frente a FVIII.').variables as any).route.status).toBe('grey');
  });
  it('no se confunde el cambio de pauta sin referencia con la última dispensación', () => {
    expect((run('Cambio de dosis.').variables as any).regimen_changes.status).not.toBe('green');
    expect((run('Cambio de dosis desde la última dispensación.').variables as any).regimen_changes.value).toBe('dose');
  });
  it('determinismo', () => { const t = 'Varón de 40 años con hemofilia A grave en profilaxis.'; expect(run(t).variables).toEqual(run(t).variables); });
  it('entrevista local y análisis de incertidumbre con el motor original', () => {
    const res = run('Varón de 40 años con hemofilia A grave en profilaxis.'); expect(buildInterview(res, adapter).items.length).toBeGreaterThan(0);
    const confirmed = Object.fromEntries((Object.values(res.variables) as any[]).filter((v) => v.status === 'green').map((v) => [v.id, v.value]));
    const u = analyzeUncertainty(withCase({determineFinalPriority: determineFinalPriority as any}), confirmed);
    expect(typeof u.reliable).toBe('boolean'); if (!u.reliable) expect(u.reason).toBeTruthy();
  });
});
