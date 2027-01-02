// Changelog: Jede Version braucht einen Eintrag in js/neues.js, sonst fehlt sie unter „Was ist neu?“ und im Hinweis auf das Update.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEUES, NUR_ADMIN, neuste, seit, kurzfassung, fuerStart, heuteDran } from '../js/neues.js';
import { lies } from '../tools/version.mjs';

test('Lückenlos ab Version 1 bis zur aktuellen Version', () => {
  const alle = [...NEUES.map(e => e[0]), ...NUR_ADMIN].sort((a, b) => a - b);
  assert.deepEqual(alle, alle.map((_, i) => i + 1), 'jede Version genau einmal, in NEUES oder in NUR_ADMIN');
  assert.equal(alle.at(-1), lies()[0].v, 'Eintrag für die aktuelle Version in js/neues.js fehlt');
});

test('Tage gültig und aufsteigend, Titel vorhanden', () => {
  NEUES.forEach(([nr, tag, titel, text], i) => {
    assert.match(tag, /^\d{4}-\d\d-\d\d$/, `Version ${nr}`);
    assert.ok(!Number.isNaN(Date.parse(tag)) && (!i || tag >= NEUES[i - 1][1]), `Version ${nr}: Tag`);
    assert.ok(titel && titel.length <= 70, `Version ${nr}: Titel fehlt oder ist zu lang`);
    assert.ok(text === undefined || text.length > 20, `Version ${nr}: Beschreibung`);
  });
});

// Die letzte Zeile gilt als neueste Version und wird als gesehen gemerkt: Steht sie nicht am Ende, bleibt „Neu in der App“ für immer auf der Startseite
test('Aufsteigend nach Nummer, nach dem Ansehen ist nichts mehr neu', () => {
  NEUES.forEach(([nr], i) => assert.ok(!i || nr > NEUES[i - 1][0], `Version ${nr} steht in js/neues.js an der falschen Stelle`));
  assert.deepEqual(fuerStart(neuste(NEUES), lies()[0].v, NEUES.at(-1)[1]), []);
});

const L = [[1, '2026-12-01', 'Alt', 'Text'], [2, '2026-12-20', 'Neu A', 'Text'], [3, '2026-12-21', 'Klein'], [4, '2026-12-22', 'Neu B', 'Text'], [5, '2026-12-23', 'Neu C', 'Text']];
test('Kurzfassung nennt Neues zuerst und zählt den Rest', () => {
  assert.equal(kurzfassung(seit(4, L)), 'Neu C');
  assert.equal(kurzfassung(seit(2, L)), 'Neu C · Neu B und eine weitere Änderung');
  assert.equal(kurzfassung(seit(1, L)), 'Neu C · Neu B und 2 weitere Änderungen');
  assert.equal(kurzfassung([L[2]]), 'Klein');
  assert.equal(kurzfassung([]), '');
});

test('Startseite: nur Beschriebenes, Ungesehenes und höchstens 14 Tage alt', () => {
  const nr = (...a) => fuerStart(...a, L).map(e => e[0]);
  assert.deepEqual(nr(0, 5, '2026-12-23'), [2, 4, 5]);
  assert.deepEqual(nr(4, 5, '2026-12-23'), [5]);
  assert.deepEqual(nr(5, 5, '2026-12-23'), []);
  assert.deepEqual(nr(null, 5, '2026-12-23'), [5]);   // neues Gerät: nur die aktuelle Version
  assert.deepEqual(nr(null, 3, '2026-12-23'), []);
  assert.deepEqual(nr(null, 6, '2026-12-23'), [5]);   // Version 6 nur für den Admin: Hinweis auf die letzte sichtbare bleibt
  assert.deepEqual(nr(5, 6, '2026-12-23'), []);
  assert.deepEqual(nr(0, 5, '2027-01-10'), []);
});

test('Hinweis höchstens einmal am Tag', () => {
  assert.equal(heuteDran(null, undefined, '2027-01-02'), true);           // noch nie gezeigt
  assert.equal(heuteDran('2027-01-02', '2027-01-02', '2027-01-02'), true);   // gleicher Start: bleibt stehen
  assert.equal(heuteDran('2027-01-02', undefined, '2027-01-02'), false);     // App am selben Tag neu geöffnet
  assert.equal(heuteDran('2027-01-02', '2027-01-02', '2027-01-03'), true);   // nächster Tag
});
