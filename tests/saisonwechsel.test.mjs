import test from 'node:test';
import assert from 'node:assert/strict';
import { saisonwechsel } from '../js/logic.js';
const s = (...l) => l.map(anpfiff => ({ anpfiff })), plan = s('2026-09-12T11:00:00Z', '2027-04-17T11:30:00Z', '2027-04-18T09:00:00Z', null);

test('Beginnt genau drei Wochen nach dem letzten Spiel aller Mannschaften', () => {
  assert.deepEqual(saisonwechsel(plan, '2027-05-08'), { neue: '2026/2027', offen: false, ab: '2027-05-09' });
  assert.deepEqual(saisonwechsel(plan, '2027-05-09'), { neue: '2027/2028', offen: true, ab: '2027-05-09' });
});
test('Verlegtes letztes Spiel verschiebt den Beginn', () => assert.equal(saisonwechsel([...plan, ...s('2027-04-24T12:00:00Z')], '2027-05-09').ab, '2027-05-15'));
test('Neuer Spielplan im Juni ändert nichts, ab Juli läuft es für dieselbe Saison weiter', () => {
  const neu = [...plan, ...s('2027-09-11T11:00:00Z', '2028-04-08T11:00:00Z')];
  assert.deepEqual(saisonwechsel(neu, '2027-06-20'), { neue: '2027/2028', offen: true, ab: '2027-05-09' });
  assert.deepEqual(saisonwechsel(neu, '2027-08-01'), { neue: '2027/2028', offen: true, ab: '2028-04-29' });
  assert.equal(saisonwechsel(neu, '2027-10-01').offen, false);
});
test('Ohne Spielplan kein Datum, offen erst ab Juli', () => {
  assert.deepEqual(saisonwechsel([], '2027-05-20'), { neue: '2026/2027', offen: false, ab: null });
  assert.equal(saisonwechsel([], '2027-07-01').offen, true);
});
