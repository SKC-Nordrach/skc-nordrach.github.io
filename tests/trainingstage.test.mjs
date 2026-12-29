import { test } from 'node:test';
import assert from 'node:assert/strict';
import { durchgangZeit, nachBeginn, trainingstage } from '../js/logic.js';

const T = '2026-12-28', e = (id, p, ges, datum = T) => ({ id, profile_id: p, datum, ges });
const d = (ergebnis_id, beginn, ende, bahn, datum = T) => ({ ergebnis_id, datum, beginn, ende, bahn, aktualisiert: ende });
const kurz = t => t.liste.map(x => [x.e.id, x.zeit ? x.zeit.bahn : x.stunde]);

test('Zeit eines Durchgangs: gemeldet, ungefähr aus der Meldung oder unbekannt', () => {
  const z = durchgangZeit(d(1, '2026-12-28T16:02:00Z', '2026-12-28T16:57:00Z', 3));
  assert.deepEqual([z.etwa, z.bahn, z.von.toISOString()], [false, 3, '2026-12-28T16:02:00.000Z']);
  const alt = durchgangZeit({ datum: T, aktualisiert: '2026-12-28T19:20:11Z' });
  assert.deepEqual([alt.etwa, alt.von, alt.bis.toISOString(), alt.bahn], [true, null, '2026-12-28T19:18:41.000Z', null]);
  assert.equal(durchgangZeit({ datum: T, aktualisiert: '2026-12-29T08:00:00Z' }).bis, null);
  assert.equal(durchgangZeit({ datum: T }).bis, null);
});

test('Tage absteigend, darin nach Uhrzeit und Bahn, ohne Uhrzeit am Ende', () => {
  const tage = trainingstage([e(1, 'a', 500), e(2, 'b', 510), e(3, 'c', 520), e(4, 'a', 530), e(5, 'd', 540, '2026-12-22')],
    [d(1, '2026-12-28T16:02:00Z', '2026-12-28T16:57:00Z', 4), d(2, '2026-12-28T16:02:10Z', '2026-12-28T16:57:00Z', 1), d(3, '2026-12-28T18:20:00Z', '2026-12-28T19:18:00Z', 2)],
    [{ profile_id: 'a', datum: T, uhrzeit: 17 }]);
  assert.deepEqual(tage.map(t => t.datum), [T, '2026-12-22']);
  assert.deepEqual(kurz(tage[0]), [[2, 1], [1, 4], [3, 2], [4, null]]);   // die Anmeldung von a ist mit dem ersten Durchgang verbraucht
  assert.deepEqual(tage[0].liste.at(-1).nr, 2); assert.equal(tage[0].liste.at(-1).mehrere, true); assert.equal(tage[0].bester, 530);
});

test('Von Hand Eingetragenes bekommt die Uhrzeit der Anmeldung, je Anmeldung eines', () => {
  const an = [19, 18].map(uhrzeit => ({ profile_id: 'a', datum: T, uhrzeit }));
  assert.deepEqual(kurz(trainingstage([e(1, 'a', 549), e(2, 'a', 568), e(3, 'a', 500)], [], an)[0]), [[1, 18], [2, 19], [3, null]]);
  // angemeldet für 18, gespielt ab 19:20: die Anmeldung gilt als verbraucht
  assert.deepEqual(kurz(trainingstage([e(1, 'a', 549), e(2, 'a', 568)], [d(1, '2026-12-28T18:20:00Z', '2026-12-28T19:18:00Z', 2)], [an[1]])[0]), [[1, 2], [2, null]]);
  // Beginn kurz vor der vollen Stunde zählt zu ihr
  assert.deepEqual(kurz(trainingstage([e(1, 'a', 549), e(2, 'a', 568)], [d(1, '2026-12-28T16:56:00Z', '2026-12-28T17:50:00Z', 2)], an)[0]), [[1, 2], [2, 19]]);
});

test('Sortierung beim Zuordnen: Unbekanntes zuletzt, ohne NaN', () => {
  const l = [{ datum: T }, { datum: T, aktualisiert: '2026-12-28T19:20:11Z' }, d(1, '2026-12-28T16:02:00Z', '2026-12-28T16:57:00Z', 1), { datum: T }].map((x, i) => ({ i, z: durchgangZeit(x) }));
  assert.deepEqual(l.sort((a, b) => nachBeginn(a.z, b.z)).map(x => x.i), [2, 1, 0, 3]);
});
