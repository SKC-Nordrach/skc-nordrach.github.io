// Neue Kapitel im Saisonbericht: Spieler der Spieltage und Trainings-Duelle
import test from 'node:test';
import assert from 'node:assert/strict';
import { spieltagsSieger } from '../js/logic.js';
import { duellRang } from '../js/duell.js';

test('Spieler der Spieltage: je Spieltag einer, erst mit Schnitt aus drei Spielen', () => {
  const e = (name, spieltag, ges, gewertet = true) => ({ name, spieltag, ges, gewertet, datum: `2026-10-${String(spieltag).padStart(2, '0')}`, mannschaft: 1 });
  const l = [1, 2, 3].flatMap(t => [e('A', t, 500), e('B', t, 520)]);
  assert.deepEqual(spieltagsSieger(l), { zeilen: [], oft: null });
  const r = spieltagsSieger([...l, e('A', 4, 530), e('B', 4, 540), e('A', 5, 560), e('B', 5, 500), e('A', 6, 400), e('B', 6, 400), e('B', 7, 600, false)]);
  assert.deepEqual(r.zeilen.map(z => [z.spieltag, z.name, z.datum]), [[4, 'A', '2026-10-04'], [5, 'A', '2026-10-05']]);
  assert.deepEqual(r.oft, { zahl: 2, namen: ['A'] });
});

test('Duell-Rangliste: nur Duelle mit Ergebnis, gleiche Siege gleicher Platz', () => {
  const d = (von, an, a, b, stand = 'fertig') => ({ von, an, ges_von: a, ges_an: b, stand });
  const l = duellRang([d('x', 'y', 540, 520), d('y', 'x', 530, 510), d('x', 'z', 500, 500), d('z', 'y', null, null, 'laeuft')]);
  assert.deepEqual(l.map(z => [z.id, z.platz, z.siege, z.remis, z.niederlagen, z.duelle]), [['y', 1, 1, 0, 1, 2], ['x', 1, 1, 1, 1, 3], ['z', 3, 0, 1, 0, 1]].sort((a, b) => a[1] - b[1] || b[5] - a[5]));
});
