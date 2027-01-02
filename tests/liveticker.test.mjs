import test from 'node:test';
import assert from 'node:assert/strict';
import { kmhText, imFenster, imStream, liesTicker, holzText, punkteText, abstandText, marke, satzText, duelleHtml, mitNamen, plaetze, liesTraining, werteHtml, spielverlauf, verlaufText } from '../js/liveticker.js';

const JETZT = Date.parse('2027-01-09T13:35:00Z'), vor = min => new Date(JETZT - min * 6e4).toISOString();
const paar = (z, h = {}, g = {}) => ({ z, h: { n: 'Muster', k: 402, w: 84, sp: 2, ...h }, g: { n: 'Kraus', k: 371, w: 83, sp: 0, ...g } });
const zeile = (extra = {}, min = 1) => ({ aktualisiert: vor(min), stand: { holz: [1901, 1846], punkte: [4, 2], paare: [paar('jetzt')], ...extra } });

test('Fenster: Heimspiele ab 3 Stunden vor bis 12 Stunden nach Beginn', () => {
  const s = (std, heim = true) => ({ heim, anpfiff: new Date(JETZT - std * 36e5).toISOString() });
  assert.deepEqual([s(-3.1), s(-2.9), s(11.9), s(12.1), s(1, false), { heim: true, anpfiff: null }].map(x => imFenster([x], JETZT).length), [0, 1, 1, 0, 0, 0]);
});
test('Livestream: Knopf von 30 Minuten vor bis 4 Stunden nach dem Anpfiff, nur bei Heimspielen', () => {
  const s = (std, heim = true) => ({ heim, anpfiff: new Date(JETZT - std * 3600e3).toISOString() });
  assert.deepEqual([s(-.6), s(-.4), s(3.9), s(4.1), s(1, false), { heim: true, anpfiff: null }].map(x => imStream(x, JETZT)), [false, true, true, false, false, false]);
});
test('Live, Zwischenstand, Endstand', () => {
  assert.equal(liesTicker(zeile(), JETZT).live, true);
  const alt = liesTicker(zeile({}, 6), JETZT);
  assert.equal(alt.live, false); assert.match(marke(alt), /Zwischenstand/);
  assert.match(marke(liesTicker(zeile({ ende: true }), JETZT)), /Endstand/);
  assert.equal(liesTicker(zeile({}, 13 * 60), JETZT), null);
});
test('Unbrauchbare Meldungen zeigen nichts', () => {
  for (const z of [undefined, null, {}, { stand: {}, aktualisiert: vor(1) }, zeile({ holz: ['<b>', 1] }), zeile({ paare: [paar('offen')] }), zeile({ paare: 'x' }), { ...zeile(), aktualisiert: 'x' }]) assert.equal(liesTicker(z, JETZT), null);
  assert.equal(liesTicker(zeile({ punkte: null }), JETZT).punkte, null);
});
test('Texte', () => {
  const t = liesTicker(zeile({ punkte: [4.5, 1.5] }), JETZT);
  assert.equal(holzText(t), '1901 : 1846'); assert.equal(punkteText(t), '4,5:1,5'); assert.equal(abstandText(t), '55 Kegel Vorsprung');
  assert.equal(abstandText({ holz: [10, 12] }), '2 Kegel Rückstand'); assert.equal(abstandText({ holz: [5, 5] }), 'Gleichstand');
  assert.deepEqual([0, 1, 30, 31, 84, 120].map(satzText), ['', 'Satz 1, Wurf 1', 'Satz 1, Wurf 30', 'Satz 2, Wurf 1', 'Satz 3, Wurf 24', 'Satz 4, Wurf 30']);
});
test('Einzelne Würfe: nur im laufenden Satz, geprüft, ohne das Feld wie bisher', () => {
  const html = (...p) => duelleHtml(liesTicker(zeile({ paare: p }), JETZT)), felder = h => [...h.matchAll(/<i class="(\w*)">([^<]*)<\/i>/g)].map(m => m[1] + m[2]);
  const f = felder(html(paar('jetzt', { wf: [6, 9, 0, null, '<b>', 12, 4.5] })));
  assert.equal(f.length, 30); assert.deepEqual(f.slice(0, 8), ['6', 'neun9', 'null0', '–', '–', '–', '–', 'leer']);
  assert.equal(felder(html(paar('jetzt', { wf: Array(50).fill(5) }))).length, 30);
  assert.deepEqual(felder(html(paar('jetzt', { wf: [7, 2, 9, 0], wr: [2, 3, '<b>'] }))).slice(0, 4), ['7', 'raus2', 'neun9', 'null0']);
  assert.equal(felder(html(paar('jetzt', { wf: [7, 2], wr: 'x' })))[1], '2');
  for (const p of [paar('jetzt'), paar('jetzt', { wf: 'x' }), paar('jetzt', { wf: [] }), paar('jetzt', {}, { wf: [5] })]) assert.equal(felder(html(p)).length, 0);
  assert.equal(felder(html(paar('jetzt'), paar('fertig', { wf: [5] }), paar('offen', { wf: [5] }))).length, 0);
});
test('Duelle: Reihenfolge, eigener Name, Maskierung', () => {
  const html = duelleHtml(liesTicker(zeile({ paare: [paar('fertig', { n: 'Alt' }), paar('jetzt', {}, { n: '<img src=x>' }), paar('offen', { n: '' })] }), JETZT), { vorname: 'Max', nachname: 'Muster' });
  assert.ok(html.indexOf('Spielen gerade') < html.indexOf('Fertig') && html.indexOf('Fertig') < html.indexOf('Kommen noch'));
  assert.match(html, /class="n du">Muster/); assert.match(html, /Nordrach 3/); assert.ok(!html.includes('<img'));
  const du = (namen, ich) => (duelleHtml(liesTicker(zeile({ paare: namen.map(n => paar('jetzt', { n })) }), JETZT), ich).match(/n du/g) ?? []).length;
  assert.equal(du(['Muster Max', 'Muster Eva'], { vorname: 'Max', nachname: 'Muster' }), 1);
  assert.equal(du(['M. Muster'], { vorname: 'Max', nachname: 'Muster' }), 1);
  assert.equal(du(['Muster', 'Muster'], { vorname: 'Max', nachname: 'Muster' }), 0);
  assert.equal(du(['Muster Eva'], { vorname: 'Max', nachname: 'Muster' }), 0);
});
test('Namen aus der App: füllen nur leere Plätze', () => {
  const leute = { a: { vorname: 'Klaus', nachname: 'Wagner' } }, z = { ...zeile({ paare: [paar('jetzt', { n: '' }), paar('jetzt'), paar('offen', { n: '' })] }), namen: { 0: { p: 'a', v: 'b' }, 1: { p: 'a', v: 'b' }, 2: { p: 'weg', v: 'b' } } };
  const t = mitNamen(z, id => leute[id]);
  assert.deepEqual(liesTicker(t, JETZT).paare.map(p => p.wir.name), ['Wagner, Klaus', 'Muster', '']);
  assert.equal(z.stand.paare[0].h.n, '');
  for (const x of [undefined, null, {}, { stand: { paare: 'x' } }]) assert.equal(mitNamen(x, () => null), x);
  assert.equal(mitNamen({ ...zeile(), namen: undefined }, () => null).stand.paare[0].h.n, 'Muster');
});
test('Plätze zum Zuordnen: wer spielt, und Fertige ohne Namen', () => {
  const p = (z, h) => paar(z, { n: '', ...h }), l = x => plaetze(zeile({ paare: x }), JETZT);
  assert.deepEqual(l([p('fertig', { w: 120 }), paar('fertig'), p('jetzt', { w: 1 }), paar('jetzt'), p('offen')]).map(x => x.platz), [0, 2]);
  assert.deepEqual([1, 30, 31, 61, 91, 120].map(w => l([p('jetzt', { w }), p('jetzt', { w })]).map(x => x.wo.split(',')[0]).join('/')),
    ['Bahn 1/Bahn 3', 'Bahn 1/Bahn 3', 'Bahn 2/Bahn 4', 'Bahn 4/Bahn 2', 'Bahn 3/Bahn 1', 'Bahn 3/Bahn 1']);
  assert.equal(l([p('jetzt', { w: 5, b: 4 })])[0].wo, 'Bahn 4, Satz 1, Wurf 5'); assert.equal(l([p('jetzt', { w: 5, b: '<b>' })])[0].wo, 'Bahn 1, Satz 1, Wurf 5');
  assert.equal(l([p('jetzt', { w: 0 })])[0].wo, 'Bahn 1'); assert.equal(l([p('fertig', { w: 120 })])[0].wo, 'Fertig, 120 Wurf');
  assert.deepEqual(l([paar('jetzt', { n: 'Wagner, Klaus', profil: 'a', von: 'b', v: 180 })]).map(x => [x.profil, x.von, x.volle]), [['a', 'b', 180]]);
  assert.deepEqual(plaetze(undefined, JETZT), []);
});
test('Laufendes Training: Namen, Werte, Grenzen', () => {
  const leute = { a: { vorname: 'Klaus', nachname: 'Wagner' } }, b = x => ({ i: 0, b: 1, n: '', w: 54, k: 231, v: 180, rz: 31, e: 1.8e9, ...x });
  const z = (bahnen, min = 1, namen = {}) => ({ stand: { id: 'x-training', bahnen }, namen, aktualisiert: new Date(JETZT - min * 60e3).toISOString() }), l = (...a) => liesTraining(z(...a), id => leute[id], JETZT);
  const t = l([b(), b({ i: 5, b: 3, n: '<b>' }), b({ i: 7, b: 4, w: 120 })], 1, { 0: { p: 'a', v: 'c' }, 5: { p: 'a', v: 'c' }, 7: { p: 'weg', v: 'c' } });
  assert.deepEqual(t.bahnen.map(p => [p.platz, p.name, p.profil, p.wo]), [[0, 'Wagner, Klaus', 'a', 'Bahn 1, Satz 2, Wurf 24'], [5, '<b>', null, 'Bahn 3, Satz 2, Wurf 24'], [7, '', null, 'Bahn 4, fertig']]);
  assert.equal(t.live, true); assert.equal(l([b()], 6).live, false); assert.equal(l([b()], 61), null); assert.equal(l([]), null);
  for (const x of [undefined, null, {}, { stand: { bahnen: 'x' } }]) assert.equal(liesTraining(x, () => null, JETZT), null);
  assert.equal(l([b({ b: 9 }), b({ i: '<b>' }), null, b({ k: 'x' })]), null);
});
test('Live-Werte: Volle, Abräumen, Gesamt, Restzeit; Fehlendes fällt weg', () => {
  const w = p => werteHtml({ holz: 231, volle: 180, rest: 31, ende: 60, ...p }, ms => `t${ms}`).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(w({}), 'Volle 180 Abräumen 51 Gesamt 231 Noch 3 Min. im Satz, fertig gegen t60000 Uhr'); assert.equal(w({ rest: null, ende: null }), 'Volle 180 Abräumen 51 Gesamt 231');
  assert.match(w({ rest: null }), /231 Fertig gegen/); assert.match(w({ rest: 4 }), /Noch unter 1 Min\./); assert.equal(w({ volle: null }), '');
  const p = plaetze(zeile({ paare: [paar('jetzt', { v: 100, rz: '<b>', e: 5 }), paar('jetzt')] }), JETZT);
  assert.deepEqual(p.map(x => [x.platz, x.volle, x.rest, x.ende]), [[0, 100, null, 5]]);
});

test('Tempo der Kugel: Durchschnitt beim Namen, letzter Wurf im Training, nichts ohne Messung', () => {
  assert.equal(kmhText(24.94), 'Ø 24,9 km/h'); assert.equal(kmhText(25.1, 26.4), 'Ø 25,1 km/h, letzter Wurf 26'); assert.equal(kmhText(null, 26), '');
  const mit = duelleHtml(liesTicker(zeile({ paare: [paar('jetzt', { kmh: 24.9 })] }), JETZT)), ohne = duelleHtml(liesTicker(zeile({ paare: [paar('jetzt', { kmh: '<b>' })] }), JETZT));
  assert.match(mit, /<small>Ø 24,9 km\/h<\/small><small>\d/); assert.match(mit, /per Kamera gemessen/); assert.doesNotMatch(ohne, /km\/h|<b>/);
  const t = liesTraining({ stand: { id: 'x', bahnen: [{ i: 0, b: 1, n: '', w: 5, k: 30, v: 30, kmh: 25.1, kmh1: 26.4 }, { i: 1, b: 2, w: 5, k: 30, kmh: -1 }] }, aktualisiert: new Date(JETZT).toISOString() }, () => null, JETZT);
  assert.deepEqual(t.bahnen.map(b => [b.kmh, b.letzter]), [[25.1, 26.4], [null, null]]);
});
// Spielverlauf nach einem Heimspiel: Vorsprung nach jedem Satz, aus dem Protokoll des Streaming-PCs
const satz = k => k == null ? null : { k, f: 0, w: [], r: [] };
const spielteam = reihen => ({ spieler: reihen.map(r => ({ name: '', saetze: r.map(satz) })) });
test('Spielverlauf: je Durchgang spielen zwei Paare gleichzeitig, der Vorsprung läuft weiter', () => {
  const wir = spielteam([[130, 130, 130, 130], [120, 120, 120, 120], [140, 140, 140, 140], [120, 120, 120, 120]]);
  const sie = spielteam([[135, 125, 130, 130], [125, 120, 120, 120], [130, 130, 130, 130], [120, 120, 120, 125]]);
  assert.deepEqual(spielverlauf([wir, sie]), [0, -10, -5, -5, -5, 5, 15, 25, 30]);
});
test('Spielverlauf: fehlender Spieler zählt 0, eine Lücke mitten im Spiel ergibt keine Kurve', () => {
  const voll = [100, 100, 100, 100], leer = [null, null, null, null];
  assert.deepEqual(spielverlauf([spielteam([voll, voll]), spielteam([voll, leer])]), [0, 100, 200, 300, 400]);
  assert.equal(spielverlauf([spielteam([voll, [100, null, 100, 100]]), spielteam([voll, voll])]), null);
  assert.equal(spielverlauf([spielteam([voll, voll, leer, leer]), spielteam([voll, voll, leer, leer])]), null);
  assert.equal(spielverlauf([spielteam([]), spielteam([])]), null);
  assert.equal(spielverlauf(undefined), null);
});
test('Spielverlauf in Worten', () => {
  assert.equal(verlaufText([0, -8, -21, -34, -31, -19, -6, 5, 12]), 'Ab dem 3. Satz im 2. Durchgang vorn.');
  assert.equal(verlaufText([0, 4, 9, 3, 8]), 'Vom ersten Satz an vorn.');
  assert.equal(verlaufText([0, 4, 0, -3, -8]), 'Ab dem 3. Satz im 1. Durchgang in Rückstand.');
  assert.equal(verlaufText([0, 4, 2, 3, 0]), 'Am Ende gleich viele Kegel.');
});
test('Live-Werte: fehlen Würfe rund um den Wechsel zum Abräumen, steht ein Strich statt einer falschen Zahl', () => {
  const am = new Date(JETZT).toISOString(), html = b => werteHtml(liesTraining({ stand: { id: 'x', bahnen: [{ i: 0, b: 1, w: 20, k: 99, ...b }] }, aktualisiert: am }, () => null, JETZT).bahnen[0], () => '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(html({ v: null }), 'Volle – Abräumen – Gesamt 99');
  assert.equal(html({ v: 80 }), 'Volle 80 Abräumen 19 Gesamt 99');
  assert.equal(html({}), '');   // Programm, das noch keine Werte nennt
});
