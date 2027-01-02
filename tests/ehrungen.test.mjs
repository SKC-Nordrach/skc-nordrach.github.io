// Ehrungsliste: runde Jahre je Kalenderjahr und was aus früheren Jahren offen ist
import test from 'node:test';
import assert from 'node:assert/strict';
import { jubilare, offeneEhrungen, EHRUNGEN_AB } from '../js/feste.js';

const L = [['a', 'Zeller', '1987-09-01'], ['b', 'Auer', '1987-01-01'], ['c', 'Braun', '2017-12-31'], ['d', 'Ohne', null], ['e', 'Krumm', '1994-05-01'], ['f', 'Vorjahr', '1996-06-01']].map(([id, nachname, eintritt]) => ({ id, nachname, eintritt }));
const ids = l => l.map(j => `${j.p.id}${j.jahre}`);

test('Nur runde Jahre, längste zuerst, bei Gleichstand nach Nachname', () => {
  assert.deepEqual(ids(jubilare(L, 2027)), ['b40', 'a40', 'c10']);
  assert.deepEqual(jubilare(L, 2018), []);
});
test('Offen bleibt, was seit Beginn der Liste nicht überreicht ist', () => {
  assert.deepEqual(ids(offeneEhrungen(L, 2027, () => false)), ['f30']);
  assert.deepEqual(offeneEhrungen(L, 2027, (id, j) => id === 'f' && j === 2026), []);
  assert.deepEqual(ids(offeneEhrungen(L, 2028, id => id === 'f')), ['b40', 'a40', 'c10']);
  assert.deepEqual(offeneEhrungen(L, EHRUNGEN_AB, () => false), []);
});
