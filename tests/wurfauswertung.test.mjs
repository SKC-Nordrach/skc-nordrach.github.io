import test from 'node:test';
import assert from 'node:assert/strict';
import { tempo, werte, raeumt } from '../js/wurfauswertung.js';

const ALLE = [1, 2, 3, 4, 5, 6, 7, 8, 9];
// Baut einen Satz aus den Kegeln, die je Wurf fallen
function satz(wuerfe, gasse = {}) {
  let steht = ALLE, s = 0;
  return wuerfe.map((fallen, i) => {
    const n = i + 1, vor = n <= 16 || !steht.length ? ALLE : steht;
    steht = vor.filter(k => !fallen.includes(k)); s += vor.length - steht.length;
    return { n, k: vor.length - steht.length, s, vor, steht, ...(gasse[n] ? { g: gasse[n] } : {}) };
  });
}
const volle = Array(15).fill([1, 2, 3, 5, 6, 8, 9]);   // links bleiben 4 und 7 stehen

test('Summen, Neuner, Fehlwürfe und Kegelbild', () => {
  const s = satz([ALLE, ...volle.slice(1), [1, 2, 3, 5, 6, 8, 9], [], [4], [7], ALLE], { 1: 'r', 2: 'l' }), a = werte([s]);
  assert.deepEqual([a.wurf, a.volle, a.abr, a.kegel], [20, 107, 18, 125]);
  assert.deepEqual([a.neuner, a.fehl, a.geraeumt], [2, 1, 2]);
  assert.deepEqual(a.links, { n: 3, t: 2 });
  assert.deepEqual([a.gasse.r.anteil, a.gasse.l.anteil], [50, 50]);
});

test('Nicht gesehene Würfe zählen nicht als Fehlwurf', () => {
  const s = satz(volle); s[3] = { ...s[3], k: null, vor: null, steht: null };
  assert.equal(werte([s]).fehl, 0);
  assert.equal(werte([[], s]).kegel, 105);
});

test('Räumwurf: 7 und danach 2, nicht in den Vollen, nicht ohne Kegelbild', () => {
  const s = satz([ALLE, ...volle.slice(1), [1, 2, 3, 5, 6, 8, 9], [4, 7], [1], [], ALLE]);
  assert.deepEqual(s.filter(raeumt).map(w => [w.n, w.k]), [[17, 2], [20, 8]]);
  assert.equal(raeumt({ n: 17, k: 2, steht: null }), false);
  assert.equal(raeumt({ n: 17, k: 2 }), false);
});

test('Tempo: Durchschnitt, höchster und niedrigster Wert, nicht gemessene Würfe zählen nicht', () => {
  assert.deepEqual(tempo([[{ n: 1, k: 5, kmh: 24 }, { n: 2, k: 5 }, { n: 3, k: 0, kmh: 27.5 }], [{ n: 1, k: 9, kmh: 20 }]]), { n: 3, schnitt: 71.5 / 3, max: 27.5, min: 20 });
  assert.equal(tempo([[{ n: 1, k: 5 }], []]), null); assert.equal(tempo([[{ kmh: '<b>' }, { kmh: 0 }, { kmh: null }, null]]), null);
});
