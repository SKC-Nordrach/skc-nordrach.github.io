import test from 'node:test';
import assert from 'node:assert/strict';
import { werte, tipps } from '../js/wurfauswertung.js';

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
  assert.equal(a.bleibt[4], Math.round(100 * 15 / 17));
  assert.deepEqual([a.gasse.r.anteil, a.gasse.l.anteil], [50, 50]);
});

test('Nicht gesehene Würfe zählen nicht als Fehlwurf', () => {
  const s = satz(volle); s[3] = { ...s[3], k: null, vor: null, steht: null };
  assert.equal(werte([s]).fehl, 0);
  assert.equal(werte([[], s]).kegel, 105);
});

test('Tipps erst ab 60 Würfen, höchstens drei', () => {
  const abr = Array.from({ length: 5 }, () => [[1, 2, 3, 5, 6, 8, 9], [], [4, 7]]).flat(), s = satz([...volle, ...abr]);
  assert.match(tipps([s]).hinweis, /ab 60/);
  const t = tipps([s, s, s, s]).tipps;
  assert.ok(t.length >= 1 && t.length <= 3);
  assert.ok(t.some(x => /nach links/.test(x.titel)));
});
