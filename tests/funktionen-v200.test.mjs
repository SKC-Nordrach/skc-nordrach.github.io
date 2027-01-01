import test from 'node:test';
import assert from 'node:assert/strict';
import { ligaRangliste, spielerDesSpieltags, bahnFolge, bahnSaetze, bahnWerte } from '../js/logic.js';

test('Liga-Rangliste: nach Schnitt, Platz erst ab Mindestzahl, Heim und Auswärts getrennt', () => {
  const l = [
    { name: 'A', club: 'X', sp: 9, schnitt: 560, h_sp: 5, h_schnitt: 570, a_sp: 4, a_schnitt: 547.5 },
    { name: 'B', club: 'SKC Nordrach', sp: 8, schnitt: 565, h_sp: 4, h_schnitt: 560, a_sp: 4, a_schnitt: 570 },
    { name: 'C', club: 'Y', sp: 1, schnitt: 590, h_sp: 1, h_schnitt: 590, a_sp: 0, a_schnitt: null },
    { name: 'D', club: 'Y', sp: 5, schnitt: 560, h_sp: 0, h_schnitt: null, a_sp: 5, a_schnitt: 560 },
  ];
  const g = ligaRangliste(l);
  assert.deepEqual(g.zeilen.map(z => [z.name, z.platz]), [['B', 1], ['A', 2], ['D', 2], ['C', null]]);
  assert.equal(g.gewertet, 3);
  assert.deepEqual(ligaRangliste(l, 'heim').zeilen.map(z => [z.name, z.platz]), [['A', 1], ['B', 2], ['C', null]]);
  assert.deepEqual(ligaRangliste(l, 'ausw').zeilen.map(z => z.name), ['B', 'D', 'A']);
});

test('Spieler des Spieltags: Abstand zum Schnitt vor dem Tag, Wechsel und Neue zählen nicht', () => {
  const vor = (name, ...w) => w.map((ges, i) => ({ name, ges, gewertet: true, datum: `2026-10-0${i + 1}` }));
  const saison = [...vor('A', 500, 510, 520), ...vor('B', 560, 560, 560), ...vor('C', 540, 540), ...vor('D', 500, 500, 500), ...vor('E', 530, 530, 530),
    { name: 'A', ges: 400, gewertet: false, datum: '2026-10-04' }];
  const tag = [{ name: 'A', ges: 546, gewertet: true, datum: '2026-11-01', mannschaft: 2 }, { name: 'B', ges: 574, gewertet: true, datum: '2026-11-01', mannschaft: 1 },
    { name: 'C', ges: 600, gewertet: true, datum: '2026-11-01', mannschaft: 1 }, { name: 'D', ges: 590, gewertet: false, datum: '2026-11-01', mannschaft: 3 },
    { name: 'E', ges: 520, gewertet: true, datum: '2026-11-01', mannschaft: 3 }];
  const l = spielerDesSpieltags(tag, [...saison, ...tag]);
  assert.deepEqual(l.map(x => [x.name, x.plus, x.schnitt]), [['A', 36, 510], ['B', 14, 560]]);
  assert.deepEqual(spielerDesSpieltags(tag, []), []);
});

test('Deine Bahnen: Bahnwechsel, Sätze je Bahn, Auswertung erst ab Mindestzahl', () => {
  assert.deepEqual([1, 2, 3, 4].map(bahnFolge), [[1, 2, 4, 3], [2, 1, 3, 4], [3, 4, 2, 1], [4, 3, 1, 2]]);
  const satz = (volle, abr) => [{ n: 1, s: 5 }, { n: 15, s: volle }, { n: 30, s: volle + abr }];
  assert.deepEqual(bahnSaetze(3, [satz(90, 40), satz(92, 45), [{ n: 15, s: 80 }, { n: 22, s: 100 }], satz(88, 50)]),
    [{ bahn: 3, volle: 90, abr: 40 }, { bahn: 4, volle: 92, abr: 45 }, { bahn: 1, volle: 88, abr: 50 }]);
  assert.deepEqual(bahnSaetze(null, [satz(90, 40)]), []);
  const viele = n => Array.from({ length: n }, () => [{ bahn: 1, volle: 92, abr: 44 }, { bahn: 2, volle: 91, abr: 44 }, { bahn: 3, volle: 90, abr: 38 }, { bahn: 4, volle: 93, abr: 44 }]).flat();
  assert.equal(bahnWerte(viele(4)).genug, false);
  assert.equal(bahnWerte(viele(4)).fazit, null);
  const w = bahnWerte(viele(5));
  assert.equal(w.genug, true);
  assert.deepEqual(w.fazit, { abr: { bahn: 3, diff: 6 }, volle: null });
  assert.equal(w.bahnen[2].abr, 38);
});
