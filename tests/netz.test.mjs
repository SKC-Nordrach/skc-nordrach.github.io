// Lesen ohne Netz: welche gespeicherte Antwort eine Abfrage ersetzen darf
import test from 'node:test';
import assert from 'node:assert/strict';
import { ersatzAdresse, istNetzfehler } from '../js/netz.js';

const U = 'https://x.supabase.co/rest/v1/';
test('Untere Grenze darf von gestern sein, die neueste gewinnt', () => {
  const da = [`${U}termine?select=*&beginn=gte.2026-07-05`, `${U}termine?select=*&beginn=gte.2026-07-06`, `${U}news?select=*`];
  assert.equal(ersatzAdresse(`${U}termine?select=*&beginn=gte.2026-07-07`, da), da[1]);
});
test('Andere Spalten oder Tabellen passen nicht', () => {
  assert.equal(ersatzAdresse(`${U}termine?select=id&beginn=gte.2026-07-07`, [`${U}termine?select=*&beginn=gte.2026-07-06`]), null);
  assert.equal(ersatzAdresse(`${U}news?select=*`, [`${U}news?select=*`]), null);   // ohne Datum zählt nur der genaue Treffer
});
test('Woche und einzelner Tag müssen genau passen', () => {
  const woche = d => `${U}training?select=*&datum=gte.2027-01-0${d}&datum=lte.2027-01-0${d + 5}`;
  assert.equal(ersatzAdresse(woche(4), [woche(3)]), null);
  assert.equal(ersatzAdresse(`${U}training_tage?select=*&regeltag=eq.2027-01-12`, [`${U}training_tage?select=*&regeltag=eq.2027-01-05`]), null);
});
test('Netzfehler erkennen', () => {
  for (const t of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'Error: Kein Netz. Das wurde nicht gespeichert.']) assert.ok(istNetzfehler(t));
  assert.ok(!istNetzfehler('duplicate key value'));
});
