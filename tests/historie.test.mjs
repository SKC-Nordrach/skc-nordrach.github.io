// Die laufende Saison kommt aus den Spielberichten, auch wenn ihre Schnittliste schon hochgeladen ist
import test from 'node:test';
import assert from 'node:assert/strict';
import { ohneLaufende } from '../js/historie.js';

const hist = [{ name: 'A', saison: '2025/2026' }, { name: 'A', saison: '2026/2027' }];

test('Hochgeladene Liste der laufenden Saison zählt nicht neben den Spielberichten', () => {
  assert.deepEqual(ohneLaufende(hist, '2026/2027', true).map(h => h.saison), ['2025/2026']);
});
test('Ohne Spielberichte bleibt die hochgeladene Liste', () => assert.equal(ohneLaufende(hist, '2026/2027', false).length, 2));
