import test from 'node:test';
import assert from 'node:assert/strict';
import { punkteListe, gegnerVorschau, ZIELE, zielStand } from '../js/logic.js';
import { tickerFenster, meldeFenster, handDurchgaenge, liesTicker, duelleHtml } from '../js/liveticker.js';

test('Punktesammler: nur gewertete Spiele mit Punkten, gleiche Punkte teilen den Platz', () => {
  const e = (name, mp, sp, gewertet = true) => ({ name, mp, sp, gewertet });
  const l = punkteListe([e('A', 1, 3), e('A', 0.5, 2), e('B', 1, 4), e('B', '0.5', '2'), e('C', 1, 3), e('D', 1, 3, false), e('E', null, null), e('F', 0, 1)]);
  assert.deepEqual(l.map(z => [z.name, z.platz, z.wert, z.spiele, z.moeglich]), [['A', 1, 1.5, 2, 2], ['B', 1, 1.5, 2, 2], ['C', 3, 1, 1, 1], ['F', 4, 0, 1, 1]]);
  const sp = punkteListe([e('A', 1, 3), e('A', 0.5, 2), e('B', 1, 4)], 'sp');
  assert.deepEqual(sp.map(z => [z.name, z.wert, z.moeglich, z.quote]), [['A', 5, 8, 0.625], ['B', 4, 4, 1]]);
  assert.deepEqual(punkteListe([]), []);
});

test('Gegner-Vorschau: ohne Daten nichts, mit Tabelle Platz und Punkte', () => {
  assert.equal(gegnerVorschau({ gegner: 'KSC Beispiel 2', auswaerts: true }), null);
  const staende = [{ spieltag: 8, daten: { tabelle: [{ team: 'SKC Nordrach', pl: 2, gesamt: { tp: '10:6' } }, { team: 'KSC Beispiel 2', pl: 5, gesamt: { tp: '6:10' } }], begegnungen: [] } },
    { spieltag: 9, daten: { tabelle: [{ team: 'SKC Nordrach', pl: 1, gesamt: { tp: '12:6' } }, { team: 'KSC Beispiel 2', pl: 4, gesamt: { tp: '8:10' } }], begegnungen: [] } }];
  const v = gegnerVorschau({ gegner: 'KSC Beispiel 2', auswaerts: true, staende, ligaSpieler: [] });
  assert.equal(v.platz, 4); assert.equal(v.spieltag, 9); assert.equal(v.von, 2); assert.equal(v.punkte, '8:10');
});

test('Saisonziele: Balken und Rest', () => {
  assert.deepEqual(Object.keys(ZIELE), ['schnitt', 'trainings', 'fehlwuerfe']);
  assert.deepEqual(zielStand('schnitt', 520, null), { anteil: 0, erreicht: false, fehlt: null });
  assert.deepEqual(zielStand('schnitt', 520, 505), { anteil: 0.5, erreicht: false, fehlt: 15 });
  assert.equal(zielStand('schnitt', 520, 480).anteil, 0);
  assert.deepEqual(zielStand('schnitt', 520, 523.5), { anteil: 1, erreicht: true, fehlt: 0 });
  assert.deepEqual(zielStand('trainings', 20, 5), { anteil: 0.25, erreicht: false, fehlt: 15 });
  assert.deepEqual(zielStand('fehlwuerfe', 40, 30), { anteil: 0.75, erreicht: true, fehlt: 10 });
  assert.equal(zielStand('fehlwuerfe', 40, 44).erreicht, false);
  assert.deepEqual(zielStand('fehlwuerfe', 0, 0), { anteil: 0, erreicht: true, fehlt: 0 });
});

const JETZT = Date.parse('2027-01-09T13:35:00Z'), s = (std, heim = false) => ({ heim, anpfiff: new Date(JETZT - std * 36e5).toISOString() });
test('Auswärts-Ticker: Fenster zum Ansehen und zum Melden', () => {
  assert.deepEqual([s(-3.1), s(-2.9), s(11.9), s(12.1), s(1, true), { heim: false, anpfiff: null }].map(x => tickerFenster([x], JETZT).length), [0, 1, 1, 0, 1, 0]);
  assert.deepEqual([s(-1.1), s(-.9), s(11.9), s(12.1), s(1, true), { heim: false, anpfiff: null }].map(x => meldeFenster(x, JETZT)), [false, true, true, false, false, false]);
});
test('Auswärts-Ticker: von Hand gemeldeter Stand', () => {
  const fertig = (n, k, g, gk, mp) => ({ h: { n, k, w: 120 }, g: { n: g, k: gk, w: 120 }, z: 'fertig', mp }), offen = { z: 'offen' };
  const zeile = { aktualisiert: new Date(JETZT - 6e4).toISOString(), stand: { hand: true, von: 'abc', holz: [1050, 1031], punkte: [1.5, 0.5], ende: false,
    paare: [fertig('Muster, Max', 'Gegner 1', 530, 520, 1), fertig('Beispiel, Eva', 'Kraus', 520, 511, 0.5), offen, offen, offen, offen] } };
  const t = liesTicker(zeile, JETZT);
  assert.equal(t.hand, true); assert.equal(t.von, 'abc'); assert.deepEqual(t.paare.map(p => p.mp), [1, 0.5, null, null, null, null]);
  assert.deepEqual(t.punkte, [1.5, 0.5]);
  assert.deepEqual(handDurchgaenge(t), { zahl: 3, fertig: [1] });
  const html = duelleHtml(t);
  assert.match(html, /Punkt geholt/); assert.match(html, /halber Punkt/); assert.doesNotMatch(html, /Sätze|Satz /);
  // ohne „hand“ bleibt alles wie beim Streaming-PC
  const pc = liesTicker({ ...zeile, stand: { ...zeile.stand, hand: undefined } }, JETZT);
  assert.equal(pc.hand, false); assert.equal(pc.von, null); assert.equal(pc.paare[0].mp, null);
});
