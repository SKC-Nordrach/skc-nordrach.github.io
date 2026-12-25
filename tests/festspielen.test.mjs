// Einsätze, Festspielen und Prüfung der Aufstellung nach den Durchführungsbestimmungen 2026/27
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { festspielen, festFuer, pruefeAufstellung } from '../js/logic.js';

// Spielplan: je Mannschaft 18 Spieltage, Spieltag 12 von Männer 1 am Samstag, 23.01.2027
const START = { 1: '13:00', 2: '16:15', 3: '16:00' };
const spiele = [1, 2, 3].flatMap(m => Array.from({ length: 18 }, (_, i) => {
  const d = new Date(Date.UTC(2027, 0, 23) + (i - 11) * 7 * 864e5).toISOString().slice(0, 10);
  return { id: m * 100 + i + 1, mannschaft: m, spieltag: i + 1, anpfiff: new Date(`${d}T${START[m]}:00+01:00`).toISOString() };
}));
const spiel = (m, st) => spiele.find(s => s.mannschaft === m && s.spieltag === st);
const E = (name, mannschaft, tage, ges = 500, gewertet = true) => tage.map(spieltag => ({ name, mannschaft, spieltag, ges, gewertet }));
const bis = n => Array.from({ length: n }, (_, i) => i + 1);
const pruefe = (m, st, stamm, einsaetze, mehr = {}) => pruefeAufstellung({ spiel: spiel(m, st), stamm, einsaetze, spiele, ...mehr });
const FUELL = ['F Eins', 'F Zwei', 'F Drei', 'F Vier', 'F Fuenf'];   // damit die Mannschaft vollzählig ist

test('Festspielen: die vier Schnittbesten mit mindestens 7 Einsätzen, ab dem Montag nach Spieltag 12', () => {
  const e = [...E('A A', 1, bis(12), 560), ...E('B B', 1, bis(7), 550), ...E('C C', 1, bis(6), 600), ...E('D D', 1, bis(12), 540), ...E('E E', 1, bis(12), 530), ...E('F F', 1, bis(12), 520)];
  const f = festspielen(e, spiele);
  assert.equal(f.ab, '2027-01-25');
  assert.deepEqual([...f.fest], ['A A', 'B B', 'D D', 'E E']);
  assert.equal(f.zeilen.find(z => z.name === 'C C').stand, 'frei', '6 von 12 sind nicht mehr als die Hälfte');
  assert.equal(f.endgueltig, true);
});
test('Festspielen: vor dem Stichtag offen, solange genug Spiele übrig sind; Mixed und spätere Spieltage zählen nicht', () => {
  const e = [...E('A A', 1, bis(9)), ...E('B B', 1, [1, 2, 3, 4]), ...E('C C', 1, [1, 2, 3]), ...E('A A', 2, bis(9), 100)];
  const z = Object.fromEntries(festspielen(e, spiele).zeilen.map(x => [x.name, x]));
  assert.equal(z['B B'].stand, 'offen'); assert.equal(z['B B'].fehlt, 3);
  assert.equal(z['C C'].stand, 'frei', '3 Einsätze und 3 übrige Spiele reichen nicht für 7');
  assert.equal(z['A A'].schnitt, 500);
  const spaeter = festspielen([...E('A A', 1, bis(6)), ...E('A A', 1, [13, 14])], spiele);
  assert.equal(spaeter.zeilen[0].einsaetze, 6); assert.equal(spaeter.fest.size, 0);
});
test('Einwechslung zählt als Einsatz, aber nicht zum Schnitt', () => {
  const f = festspielen([...E('A A', 1, bis(6), 550), ...E('A A', 1, [7], 240, false)], spiele);
  assert.equal(f.zeilen[0].einsaetze, 7); assert.equal(f.zeilen[0].schnitt, 550); assert.equal(f.fest.has('A A'), true);
});

test('Mixed 1: höchstens zwei aus Männer 1, nach zwei ausgelassenen Spielen wieder frei', () => {
  const e = [...E('A A', 1, bis(9)), ...E('B B', 1, bis(9)), ...E('C C', 1, bis(8)), ...E('D D', 1, bis(7))];
  assert.deepEqual(pruefe(2, 9, ['A A', 'B B', ...FUELL], e.filter(x => x.spieltag < 9)), []);
  const h = pruefe(2, 10, ['A A', 'B B', 'C C', 'D D', 'F Eins'], e);
  assert.equal(h.length, 1); assert.match(h[0].text, /A A, B B und C C/); assert.doesNotMatch(h[0].text, /D D/);
});
test('Mixed 1: die Aufstellung von Männer 1 am selben Tag zählt schon mit, Mixed 2 nur nach zwei ausgelassenen Spielen', () => {
  const e = E('Z Z', 1, bis(9)), geplant = ['A A', 'B B', 'C C'].map(name => ({ name, spiel: spiel(1, 10) }));
  assert.equal(pruefe(2, 10, ['A A', 'B B', 'C C', 'F Eins', 'F Zwei'], e, { geplant }).length, 1);
  assert.match(pruefe(3, 10, ['Z Z'], e)[0].text, /Mixed 2 geht das erst nach zwei ausgelassenen Spielen/);
  assert.deepEqual(pruefe(3, 12, ['Y Y'], [...e, ...E('Y Y', 2, bis(9))]), [], 'zwischen den Mixed-Mannschaften frei');
});
test('Nach dem Stichtag: festgespielt in Mixed, in Männer 1 kein Hinweis', () => {
  const e = E('A A', 1, bis(12));
  assert.deepEqual(pruefe(2, 12, ['A A', ...FUELL], e), [], 'gleiche Spielwoche noch erlaubt');
  assert.match(pruefe(2, 13, ['A A', ...FUELL], e)[0].text, /^A A hat sich in Männer 1 festgespielt/);
  assert.match(pruefe(2, 13, ['A A', ...FUELL], e.slice(0, 9))[0].text, /nach heutigem Stand/);
  assert.deepEqual(pruefe(1, 13, ['A A', ...FUELL], e), []);
});
test('Markierung in der Auswahl: nur in den Mixed-Mannschaften und erst ab dem Montag nach Spieltag 12', () => {
  const e = E('A A', 1, bis(12)), wer = (m, st, l = e) => [...festFuer(spiel(m, st), l, spiele).fest];
  assert.deepEqual(wer(2, 13), ['A A']); assert.deepEqual(wer(3, 13), ['A A']);
  assert.deepEqual(wer(2, 12), []); assert.deepEqual(wer(1, 13), []);
  assert.equal(festFuer(spiel(2, 13), e.slice(0, 9), spiele).endgueltig, false);
});
test('Höchstens 22 Spiele, das Spiel selbst zählt beim Bearbeiten nicht mit', () => {
  const e = [...E('A A', 2, bis(12)), ...E('A A', 3, bis(9))];
  assert.deepEqual(pruefe(2, 14, ['A A', ...FUELL], e), []);
  assert.match(pruefe(2, 14, ['A A', ...FUELL], [...e, ...E('A A', 3, [10])])[0].text, /schon 22 Spiele/);
  assert.deepEqual(pruefe(2, 12, ['A A', ...FUELL], [...e, ...E('A A', 3, [10])]), []);
});
test('Am selben Tag: überschneidende Spiele und drittes Spiel', () => {
  const g = (m, name) => ({ name, spiel: spiel(m, 10) });
  assert.match(pruefe(2, 10, ['A A', ...FUELL], [], { geplant: [g(3, 'A A')] })[0].text, /überschneiden/);
  assert.deepEqual(pruefe(2, 10, ['A A', ...FUELL], [], { geplant: [g(1, 'A A')] }), [], '13 Uhr und 16:15 Uhr geht');
  assert.ok(pruefe(2, 10, ['A A', ...FUELL], [], { geplant: [g(1, 'A A'), g(3, 'A A')] }).some(h => /240 Wurf/.test(h.text)));
});
test('Weniger als fünf Spieler, mit Warnung nach einem Nichtantritt; Mixed 2 spielt zu viert', () => {
  assert.deepEqual(pruefe(1, 10, [], []), []);
  assert.match(pruefe(1, 10, ['A A'], [])[0].text, /mindestens fünf/);
  assert.match(pruefe(1, 10, [], [], { nichtAngetreten: [1] })[0].text, /ausgeschlossen/);
  assert.deepEqual(pruefe(1, 10, FUELL, [], { nichtAngetreten: [1] }), []);
  assert.deepEqual(pruefe(3, 10, ['A A', 'B B', 'C C', 'D D'], []), []);
});
