import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haengerStand } from '../js/logic.js';

const tage = [
  { datum: '2026-11-20', wuerfe: [100, 100, 100, 100], haenger: [{ b: 1, z: 1000 }] },
  { datum: '2026-12-28', wuerfe: [120, 120, 90, 60], haenger: [{ b: 3, z: 3000, d: 26, n: 10 }, { b: 3, z: 5000, hand: true }] },
  { datum: '2026-12-29', wuerfe: [30, 0, 0, 0], haenger: [{ b: 1, z: 9000, d: 40, n: 4 }] },
];

test('Hänger je Bahn mit Würfen, Neuestes zuerst', () => {
  const { bahnen, liste } = haengerStand(tage, '2026-12-01');
  assert.deepEqual(bahnen, [{ b: 1, anzahl: 1, wuerfe: 150 }, { b: 2, anzahl: 0, wuerfe: 120 }, { b: 3, anzahl: 2, wuerfe: 90 }, { b: 4, anzahl: 0, wuerfe: 60 }]);
  assert.deepEqual(liste.map(h => [h.b, h.am]), [[1, 9000000], [3, 5000000], [3, 3000000]]);
  assert.equal(haengerStand(tage, '2026-07-01').liste.length, 4);
});

test('Ohne Daten bleiben alle vier Bahnen bei null', () => {
  assert.deepEqual(haengerStand([], '2026-12-01'), { liste: [], bahnen: [1, 2, 3, 4].map(b => ({ b, anzahl: 0, wuerfe: 0 })) });
});
