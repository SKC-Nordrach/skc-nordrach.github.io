// Bahnbelegung: Wiederholungen, Überschneidungen je Bahn, zusammengefasste Heimspiele
import test from 'node:test';
import assert from 'node:assert/strict';
import { pruefeAnfrage, belegung, konflikte, tageVon, blatt, bahnText, uhr, plusMonate } from '../js/bahn.js';

const fest = { training: [{ tag: '2027-01-12', von: '17:00', bis: '21:00' }], spiele: [{ tag: '2027-01-09', beginn: '16:15' }, { tag: '2027-01-09', beginn: '13:00' }, { tag: '2027-01-16', beginn: '16:00' }] };
const v = (x = {}) => ({ id: 1, datum: '2027-01-15', von: '18:00', bis: '22:00', bahnen: [2], anlass: 'Geburtstag', woechentlich: false, serie_bis: null, ausnahmen: [], ...x });

test('Zwei Heimspiele am selben Tag stehen als ein Block', () => {
  const l = belegung(fest, [], '2027-01-01', '2027-01-31');
  assert.deepEqual(l.map(x => [x.tag, x.titel, uhr(x.von), uhr(x.bis)]), [['2027-01-09', '2 Heimspiele', '12', '19:30'], ['2027-01-12', 'Training', '17', '21'], ['2027-01-16', 'Heimspiel', '15', '19:15']]);
});
test('Wöchentlich mit Ende und ausgefallenem Tag, auch über die Zeitumstellung', () => {
  const e = v({ woechentlich: true, datum: '2027-03-18', serie_bis: '2027-04-08', ausnahmen: ['2027-04-01'] });
  assert.deepEqual(tageVon(e, '2027-01-01', '2027-12-31'), ['2027-03-18', '2027-03-25', '2027-04-08']);
  assert.deepEqual(tageVon(e, '2027-03-20', '2027-03-31'), ['2027-03-25']);
  assert.deepEqual(tageVon(v(), '2027-01-16', '2027-01-31'), []);
});
test('Zwei Gruppen auf verschiedenen Bahnen sind keine Überschneidung', () => {
  const a = v();
  assert.deepEqual(konflikte(v({ id: null, bahnen: [3, 4] }), fest, [a], '2027-12-31'), []);
  assert.deepEqual(konflikte(v({ id: null, bahnen: [2, 3] }), fest, [a], '2027-12-31').map(x => x.titel), ['Geburtstag']);
  assert.deepEqual(konflikte(v({ id: null, von: '22:00', bis: '23:00' }), fest, [a], '2027-12-31'), [], 'direkt danach ist frei');
  assert.deepEqual(konflikte(a, fest, [a], '2027-12-31'), [], 'nicht mit sich selbst');
});
test('Training und Heimspiel belegen jede Bahn', () => {
  assert.deepEqual(konflikte(v({ id: null, datum: '2027-01-16', bahnen: [1] }), fest, [], '2027-12-31').map(x => x.art), ['H']);
  assert.deepEqual(konflikte(v({ id: null, datum: '2027-01-05', woechentlich: true }), fest, [], '2027-12-31').map(x => x.tag), ['2027-01-12']);
  assert.deepEqual(belegung(fest, [v({ datum: '2027-01-12' })], '2027-01-12', '2027-01-12').find(x => x.art === 'V').mit, ['Training'], 'auch wenn das Training später dorthin verlegt wird');
});
test('Kalenderblatt beginnt montags und endet sonntags', () => {
  const b = blatt('2027-01'); assert.equal(b[0], '2026-12-28'); assert.equal(b.at(-1), '2027-01-31'); assert.equal(b.length % 7, 0);
  assert.equal(blatt('2027-02').length, 28); assert.equal(plusMonate('2026-12', 1), '2027-01'); assert.equal(plusMonate('2027-01', -1), '2026-12');
});
test('Text zu den Bahnen', () => assert.deepEqual([[3], [1, 2], [1, 2, 4], [1, 2, 3, 4]].map(bahnText), ['Bahn 3', 'Bahn 1 und 2', 'Bahn 1, 2 und 4', 'Alle Bahnen']));

test('Anfrage von der Homepage: freie Bahnen und Überschneidung', () => {
  const fest = { training: [{ tag: '2027-01-26', von: '17:00', bis: '21:00' }], spiele: [{ tag: '2027-01-16', beginn: '16:00' }] };
  const miete = [{ id: 7, datum: '2027-01-22', von: '18:00', bis: '20:00', bahnen: [1, 2, 3], anlass: 'Feier', woechentlich: false, serie_bis: null, ausnahmen: [] }];
  const a = (datum, von, bis, bahnen) => pruefeAnfrage({ datum, von, bis, bahnen }, fest, miete);
  assert.deepEqual(a('2027-01-23', '18:00', '22:00', 4), { frei: [1, 2, 3, 4], weg: [], reicht: true });
  assert.deepEqual([a('2027-01-22', '19:00', '22:00', 1).frei, a('2027-01-22', '19:00', '22:00', 1).reicht, a('2027-01-22', '19:00', '22:00', 2).reicht], [[4], true, false]);
  assert.equal(a('2027-01-22', '20:00', '22:00', 4).reicht, true, 'direkt danach ist frei');
  assert.deepEqual([a('2027-01-26', '19:00', '21:00', 1).reicht, a('2027-01-26', '19:00', '21:00', 1).weg[0].titel], [false, 'Training']);
  assert.equal(a('2027-01-16', '18:00', '22:00', 1).reicht, false, 'Heimspiel bis etwa 19:15 Uhr');
});
