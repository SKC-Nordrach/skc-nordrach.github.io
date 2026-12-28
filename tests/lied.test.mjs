// Eigenes Lied für die Probewürfe: nur der Name
import test from 'node:test';
import assert from 'node:assert/strict';
import { liedName } from '../js/logic.js';

test('Name des Liedes', () => {
  assert.equal(liedName('  Thunderstruck,\n AC/DC '), 'Thunderstruck, AC/DC');
  assert.equal(liedName('Jump https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x'), 'Jump');
  for (const t of ['', '  ', null, 'https://spotify.link/x', 'spotify:track:4uLU6hMCjMI75M1A2tKUQC']) assert.equal(liedName(t), '');
  assert.equal(liedName('a'.repeat(99) + ' b'), 'a'.repeat(99));
});
