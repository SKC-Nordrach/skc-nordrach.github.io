import test from 'node:test';
import assert from 'node:assert/strict';
import { imFenster, liesTicker, holzText, punkteText, abstandText, marke, satzText, duelleHtml } from '../js/liveticker.js';

const JETZT = Date.parse('2027-01-09T13:35:00Z'), vor = min => new Date(JETZT - min * 6e4).toISOString();
const paar = (z, h = {}, g = {}) => ({ z, h: { n: 'Muster', k: 402, w: 84, sp: 2, ...h }, g: { n: 'Kraus', k: 371, w: 83, sp: 0, ...g } });
const zeile = (extra = {}, min = 1) => ({ aktualisiert: vor(min), stand: { holz: [1901, 1846], punkte: [4, 2], paare: [paar('jetzt')], ...extra } });

test('Fenster: Heimspiele ab 3 Stunden vor bis 12 Stunden nach Beginn', () => {
  const s = (std, heim = true) => ({ heim, anpfiff: new Date(JETZT - std * 36e5).toISOString() });
  assert.deepEqual([s(-3.1), s(-2.9), s(11.9), s(12.1), s(1, false), { heim: true, anpfiff: null }].map(x => imFenster([x], JETZT).length), [0, 1, 1, 0, 0, 0]);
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
  assert.equal(holzText(t), '1901 : 1846'); assert.equal(punkteText(t), '4,5:1,5'); assert.equal(abstandText(t), '55 Holz Vorsprung');
  assert.equal(abstandText({ holz: [10, 12] }), '2 Holz Rückstand'); assert.equal(abstandText({ holz: [5, 5] }), 'Gleichstand');
  assert.deepEqual([0, 1, 30, 31, 84, 120].map(satzText), ['', 'Satz 1, Wurf 1', 'Satz 1, Wurf 30', 'Satz 2, Wurf 1', 'Satz 3, Wurf 24', 'Satz 4, Wurf 30']);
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
