// Die Versionsnummer muss in index.html (2x) und sw.js (1x) gleich sein,
// sonst laden Geräte alte Dateien aus dem Cache. Erhöhen mit: node tools/version.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { lies } from '../tools/version.mjs';

test('Versionsnummer an allen drei Stellen gleich', () => {
  const funde = lies();
  assert.equal(funde.length, 3, 'erwartet: zweimal ?v= in index.html, einmal skc-v in sw.js');
  assert.equal(new Set(funde.map(f => f.v)).size, 1, `abweichend: ${JSON.stringify(funde)}`);
});
