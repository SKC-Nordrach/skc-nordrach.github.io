import test from 'node:test';
import assert from 'node:assert/strict';
import { ausSicht, neueste, bilanz, gegnerVon, offenMit, standText } from '../js/duell.js';

const d = (id, von, an, tag, ges_von, ges_an, stand = 'fertig') => ({ id, von, an, tag, ges_von, ges_an, stand, erstellt: '2026-12-01T10:00:00Z', angenommen: '2026-12-02T10:00:00Z' });
const alle = [d(1, 'a', 'b', '2026-12-08', 540, 530), d(2, 'b', 'a', '2026-12-15', 550, 545), d(3, 'a', 'c', '2026-12-10', 500, 500), d(4, 'b', 'c', '2026-12-10', 500, 510), d(5, 'a', 'b', null, null, null, 'laeuft')];

test('Duell aus eigener Sicht, auch als Herausgeforderter', () => {
  assert.deepEqual([ausSicht(alle[1], 'a')].map(x => [x.gegner, x.eigen, x.fremd, x.ausgang]), [['b', 545, 550, -1]]);
  assert.equal(ausSicht(alle[4], 'a').ausgang, null);
});
test('Bilanz zählt nur Duelle mit Ergebnis zwischen beiden, neueste zuerst', () => {
  const b = bilanz(alle, 'a', 'b');
  assert.deepEqual([b.l.map(x => x.id), b.siege, b.remis, b.niederlagen, b.eigen, b.fremd], [[2, 1], 1, 0, 1, 542.5, 540]);
  assert.equal(standText(b), 'Es steht 1:1');
  assert.equal(bilanz(alle, 'a', 'c').remis, 1);
  assert.equal(standText(bilanz(alle, 'c', 'b')), 'Es steht 1:0 für dich');
  assert.equal(standText(bilanz(alle, 'b', 'c')), 'Es steht 0:1 gegen dich');
  assert.equal(standText(bilanz(alle, 'a', 'x')), 'Noch kein Duell');
});
test('Gegner in der Reihenfolge des letzten Duells, laufendes Duell wird gefunden', () => {
  assert.deepEqual(gegnerVon(alle, 'a'), ['b', 'c']);
  assert.equal(offenMit(alle, 'b', 'a').id, 5);
  assert.equal(offenMit(alle, 'a', 'c'), null);
  assert.deepEqual(neueste(alle).map(x => x.id), [2, 4, 3, 1, 5]);
});
