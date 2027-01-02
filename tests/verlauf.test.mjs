import test from 'node:test';
import assert from 'node:assert/strict';
import { montag, jeWoche, vergleich } from '../js/verlauf.js';
import { zeilen } from '../js/teilbild.js';

test('Montag der Woche, auch am Sonntag und über den Jahreswechsel', () => {
  assert.equal(montag('2027-01-03'), '2026-12-28'); assert.equal(montag('2026-12-28'), '2026-12-28'); assert.equal(montag('2027-01-04'), '2027-01-04');
});
test('jeWoche: gewichtetes Mittel, nur die letzten zwölf Wochen, älteste zuerst', () => {
  const l = jeWoche([{ datum: '2026-12-30', wert: 560, n: 1 }, { datum: '2026-12-28', wert: 500, n: 3 }, { datum: '2026-10-12', wert: 540, n: 1 }, { datum: '2026-10-11', wert: 1, n: 1 }], '2027-01-03');
  assert.deepEqual(l, [{ w: '2026-10-12', i: 0, wert: 540, durchgaenge: 1 }, { w: '2026-12-28', i: 11, wert: 515, durchgaenge: 2 }]);
  assert.deepEqual(jeWoche([], '2027-01-03'), []);
});
test('jeWoche rechnet über die Zeitumstellung richtig', () => assert.deepEqual(jeWoche([{ datum: '2026-10-19', wert: 1, n: 1 }, { datum: '2026-10-26', wert: 2, n: 1 }], '2026-11-01').map(x => x.i), [10, 11]));
test('vergleich: letzte vier Wochen gegen die vier davor', () => {
  const w = (datum, wert) => ({ datum, wert, n: 1 });
  assert.deepEqual(vergleich([w('2026-12-28', 560), w('2026-12-07', 540), w('2026-12-06', 530), w('2026-11-09', 510), w('2026-11-08', 1)], '2027-01-03'), { neu: 550, alt: 520, diff: 30 });
  assert.equal(vergleich([w('2026-12-28', 560)], '2027-01-03'), null);
});
test('Vereinsnamen für das Bild auf höchstens zwei Zeilen', () => {
  assert.deepEqual(zeilen('SKC Lahr'), ['SKC Lahr']); assert.deepEqual(zeilen('SKC RW Unterkirnach'), ['SKC RW', 'Unterkirnach']);
  assert.deepEqual(zeilen('SG ESV FR/Buggingen 1'), ['SG ESV FR/', 'Buggingen 1']); assert.deepEqual(zeilen('Nordrach\nMannschaft 1'), ['Nordrach', 'Mannschaft 1']);
});
