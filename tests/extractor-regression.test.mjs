import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { GOLD } from './fixtures/extractor-gold.ts';
import { levelOf } from '../src/domain/extractor-eval.ts';

const SNAP = new URL('./fixtures/calc-snapshot.json', import.meta.url);
const snapshotOf = () => Object.fromEntries(GOLD.map((c) => [c.id, levelOf(Object.entries(c.gold).filter(([, g]) => g !== 'review'))]));
describe('regresión del motor original con el banco sintético', () => {
  it('scoring.ts da lo mismo para las respuestas de referencia (instantánea; UPDATE_SNAPSHOT=1 solo para regenerar con un motor sin cambios)', () => {
    if (process.env.UPDATE_SNAPSHOT) fs.writeFileSync(SNAP, JSON.stringify(snapshotOf(), null, 1) + '\n');
    expect(snapshotOf()).toEqual(JSON.parse(fs.readFileSync(SNAP, 'utf8')));
  });
});
describe('privacidad del adaptador', () => {
  it('sin red, almacenamiento persistente, consola ni reloj', () => {
    for (const f of ['extractor-adapter.ts', 'extractor-eval.ts']) {
      const src = fs.readFileSync(new URL(`../src/domain/${f}`, import.meta.url), 'utf8');
      const code = f === 'extractor-eval.ts' ? src.replace(/performance\.now\(\)/g, '') : src;
      expect(code).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|new Date\(|Date\.now|innerHTML/);
      if (f === 'extractor-adapter.ts') expect(code).not.toMatch(/console\./);
    }
  });
});
