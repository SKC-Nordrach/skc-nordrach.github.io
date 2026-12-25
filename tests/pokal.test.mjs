import test from 'node:test';
import assert from 'node:assert/strict';
import { satzPunkte, liesPokal, pokalImFenster, platzText, punkteKegel, pokalAbstand, rangHtml, durchgaengeHtml, gegnerVon, gegnerHtml, teamText, rundeText, ligaMannschaften, ligaVon, neueProbe } from '../js/pokal.js';

const JETZT = Date.parse('2027-10-09T13:35:00Z'), vor = min => new Date(JETZT - min * 6e4).toISOString();
const sp = (n, sa, z = 'fertig', mehr = {}) => ({ n, sa, z, ...mehr });
const zeile = (vereine, mehr = {}, min = 1) => ({ aktualisiert: vor(min), stand: { v: 1, durchgang: 1, ende: false, vereine, ...mehr } });

test('Satzpunkte: 4, 3, 2, 1, bei Gleichstand gleich viele, bei drei Mannschaften ohne den einen Punkt', () => {
  assert.deepEqual(satzPunkte([146, 145, 144, 143]), [4, 3, 2, 1]);
  assert.deepEqual(satzPunkte([146, 145, 145, 144]), [4, 3, 3, 1]);
  assert.deepEqual(satzPunkte([140, 140, 140, 140]), [4, 4, 4, 4]);
  assert.deepEqual(satzPunkte([120, 150, 130]), [2, 4, 3]);
});

test('Rang: Punkte vor Kegeln vor dem schlechtesten Einzelergebnis', () => {
  const t = liesPokal(zeile([
    { n: 'A', s: [sp('a', [[100, 4]]), sp('b', [[120, 1]])] },
    { n: 'B', s: [sp('a', [[105, 3]]), sp('b', [[115, 2]])] },   // gleich viele Punkte und Kegel wie A, aber 105 statt 100
    { n: 'C', s: [sp('a', [[200, 2]]), sp('b', [[200, 2]])] },
    { n: 'D', s: [sp('a', [[111, 3]]), sp('b', [[110, 2]])] }]), JETZT);
  assert.deepEqual(t.rang.map(v => [v.platz, v.name]), [[1, 'D'], [2, 'B'], [3, 'A'], [4, 'C']]);
  const gleich = liesPokal(zeile([{ n: 'A', s: [sp('a', [[100, 4]])] }, { n: 'B', s: [sp('a', [[100, 4]])] }, { n: 'C', s: [sp('a', [[90, 2]])] }]), JETZT);
  assert.deepEqual(gleich.rang.map(v => v.platz), [1, 1, 3]);
});

test('Laufender Satz zählt bei den Kegeln, aber noch ohne Punkte', () => {
  const t = liesPokal(zeile([{ n: 'SKC Nordrach 1', s: [sp('Max', [[142, 4], [71, null]], 'jetzt', { wf: [6, 7, 'x', 12], wr: [2] })] }, { n: 'KSC Marlen 1', s: [sp('Tom', [[137, 3], [64, null]], 'jetzt')] }]), JETZT);
  assert.equal(platzText(t), 'Platz 1'); assert.equal(punkteKegel(t), '4 Punkte, 213 Kegel'); assert.equal(pokalAbstand(t), '1 Punkt vor KSC Marlen 1');
  assert.equal(t.satz, 2); assert.equal(t.live, true);
  assert.deepEqual(t.rang[0].spieler[0].wuerfe, [6, 7, null, null]);
});

test('Ohne Wertung steht kein Platz da, alte Stände sind nicht live', () => {
  const z = zeile([{ n: 'SKC Nordrach 1', s: [sp('Max', [[7, null]], 'jetzt')] }], {}, 6), t = liesPokal(z, JETZT);
  assert.equal(platzText(t), 'Pokal'); assert.equal(t.live, false);
  assert.equal(liesPokal(zeile([{ n: 'A', s: [sp('x', [], 'offen')] }]), JETZT), null);
  for (const kaputt of [null, {}, { stand: null }, zeile('x'), zeile([null, 3]), { stand: { vereine: [] }, aktualisiert: 'x' }]) assert.equal(liesPokal(kaputt, JETZT), null);
});

test('Namen werden maskiert', () => {
  const t = liesPokal(zeile([{ n: '<b>V', s: [sp('<img src=x>', [[100, 4]])] }, { n: 'SKC Nordrach', s: [sp('"M', [[90, 3]])] }]), JETZT);
  for (const h of [rangHtml(t), durchgaengeHtml(t), pokalAbstand(t)]) assert.ok(!/<img src=x|<b>V/.test(h), h);
});

test('Fenster: 3 Stunden vor bis 12 Stunden nach Beginn', () => {
  const p = std => ({ anpfiff: new Date(JETZT - std * 36e5).toISOString() });
  assert.deepEqual([-3.1, -2.9, 11.9, 12.1].map(s => pokalImFenster([p(s)], JETZT).length), [0, 1, 1, 0]);
});

test('Probe-Pokal: 480 Würfe, alle Sätze gewertet, Endstand', () => {
  const p = neueProbe(); let n = 0;
  while (!p.ende) { p.weiter(); n++; if (n % 50 === 0) assert.ok(liesPokal(p.zeile())); }
  assert.equal(n, 480);
  const t = liesPokal(p.zeile());
  assert.ok(t.ende && !t.live && t.rang.length === 4);
  assert.ok(t.rang.every(v => v.spieler.every(s => s.lage === 'fertig' && s.saetze.every(x => x.p >= 1))));
  for (let d = 0; d < 4; d++) for (let s = 0; s < 4; s++) { const x = t.rang.map(v => v.spieler[d].saetze[s]); assert.deepEqual(x.map(y => y.p), satzPunkte(x.map(y => y.k))); }
  const q = neueProbe(); for (let i = 0; i < 4; i++) q.durchgangEnde();
  assert.ok(q.ende);
});

test('Finale: beide Nordracher Mannschaften in einem Spiel', () => {
  const t = liesPokal(zeile([{ n: 'SKC Nordrach 2', s: [sp('a', [[130, 2]])] }, { n: 'KSC Marlen 1', s: [sp('b', [[135, 3]])] }, { n: 'SKC Nordrach 1', s: [sp('c', [[140, 4]])] }]), JETZT);
  assert.equal(platzText(t), 'Platz 1 und 3'); assert.equal(punkteKegel(t), '4 und 2 Punkte'); assert.equal(pokalAbstand(t), '1 Punkt vor KSC Marlen 1');
  assert.equal(rangHtml(t).match(/pkz wir/g).length, 2);
  assert.equal(teamText({ mannschaften: [1, 2] }), 'Pokal-Mannschaft 1 und 2'); assert.equal(teamText({ mannschaften: [2] }), 'Pokal-Mannschaft 2'); assert.equal(teamText({}), 'Pokal-Mannschaft 1');
  assert.deepEqual(['1. Runde', 'Pokal, 1. Runde', 'pokal', null].map(runde => rundeText({ runde })), ['1. Runde', '1. Runde', '', '']);
});

test('Gegner: eingetragen mit Liga, sonst die Namen vom Streaming-PC', () => {
  const stand = { vereine: [{ n: 'SKC Nordrach 1', s: [sp('a', [[130, 2]])] }, { n: 'ksc marlen 1', s: [sp('b', [[135, 3]])] }, { n: 'GSV Freiburg X1', s: [] }] }, gegner = [{ n: 'KSC Marlen 1', l: 'Landesliga Männer' }, { n: ' ' }, { n: 'GSV Freiburg 1', l: '<b>' }];
  assert.deepEqual(gegnerVon({ gegner, stand }), [{ name: 'KSC Marlen 1', liga: 'Landesliga Männer' }, { name: 'GSV Freiburg 1', liga: '<b>' }]);
  assert.deepEqual(gegnerVon({ gegner: [], stand }).map(g => g.name), ['ksc marlen 1', 'GSV Freiburg X1']);
  for (const kaputt of [null, {}, { gegner: 'x' }, { gegner: [null, 3, {}] }, { stand: { vereine: 'x' } }]) assert.deepEqual(gegnerVon(kaputt), []);
  const t = liesPokal({ aktualisiert: vor(1), stand, gegner }, JETZT);
  assert.deepEqual(t.rang.map(v => [v.name, v.liga]), [['ksc marlen 1', 'Landesliga Männer'], ['SKC Nordrach 1', ''], ['GSV Freiburg X1', '<b>']]);
  assert.ok(!/<b><|<small><b>/.test(gegnerHtml({ gegner }) + rangHtml(t)));
  assert.match(gegnerHtml({ gegner }), /ksc_marlen\.webp/); assert.equal(gegnerHtml({}), '');
});

test('Liga einer Mannschaft nur, wenn sie eindeutig ist', () => {
  const l = ligaMannschaften([{ liga: 'Landesliga Männer', tabelle: [{ team: 'SG Lahr 1' }, { team: 'KSC Önsbach 2' }, { team: 'SKC Nordrach 1' }] }, { liga: 'Bezirksklasse 4er', tabelle: [{ team: 'SG Lahr X1' }, { team: 'GSV Freiburg X1' }] }, { liga: 'leer' }]);
  assert.equal(l.length, 4);
  assert.deepEqual(['SG Lahr 1', 'SG Lahr X1', 'sg lahr 1', 'GSV Freiburg 1', 'ksc önsbach 2', 'KSC Marlen 1'].map(n => ligaVon(n, l)), ['Landesliga Männer', 'Bezirksklasse 4er', '', 'Bezirksklasse 4er', 'Landesliga Männer', '']);
});

test('Probe für beide Mannschaften mit eigenen Gegnern', () => {
  for (const n of [1, 2]) {
    const p = neueProbe(n); p.durchgangEnde(); const z = p.zeile(), t = liesPokal(z);
    assert.equal(z.id, `probe${n}`); assert.equal(teamText(z), `Pokal-Mannschaft ${n}`);
    assert.equal(t.rang.filter(v => v.name === `SKC Nordrach ${n}`).length, 1); assert.equal(t.rang.filter(v => v.liga).length, 3); assert.equal(gegnerVon(z).length, 3);
  }
});
