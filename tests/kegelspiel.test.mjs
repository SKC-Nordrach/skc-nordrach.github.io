// Handyseite für Gäste (spiel.html): Liste der Spiele, Bahnen je Team, Namen
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPIELE, bahnenJeTeam, bahnHinweis, namenListe } from '../js/kegelspiel/spiele.js';

test('Jedes Spiel ist vollständig beschrieben', () => {
  for (const s of SPIELE) {
    assert.match(s.id, /^[a-z0-9_-]{1,30}$/); assert.ok(s.name && s.satz && s.regeln.length && s.tasten.length);
    assert.ok(['voll', 'abr'].includes(s.programm)); assert.ok(s.teams.length >= 1 && s.teams.length <= 4);
    for (const n of s.bahnen) assert.ok(n === 1 || n === s.teams.length, `${s.id}: ${n} Bahnen passen nicht zu ${s.teams.length} Teams`);
  }
  assert.equal(new Set(SPIELE.map(s => s.id)).size, SPIELE.length);
});
test('Bahnen auf Teams verteilen', () => {
  const t = SPIELE.find(s => s.id === 'tannenbaum');
  assert.deepEqual(bahnenJeTeam(t, [3]), [3, 3]); assert.deepEqual(bahnenJeTeam(t, [4, 2]), [2, 4]);
  assert.equal(bahnHinweis(t, [1, 2]), ''); assert.match(bahnHinweis(t, [1, 2, 3]), /eine Bahn oder zwei Bahnen/);
});
test('Namen: leere weg, höchstens zwölf, 20 Zeichen', () => {
  assert.deepEqual(namenListe([' Anna  Lena ', '', 'x'.repeat(30)]), ['Anna Lena', 'x'.repeat(20)]);
  assert.equal(namenListe(Array(20).fill('a')).length, 12);
});
test('Die Seite spricht nur mit der Datenbank und steht nicht in Suchmaschinen', () => {
  const s = readFileSync(new URL('../spiel.html', import.meta.url), 'utf8');
  assert.match(s, /name="robots" content="noindex"/); assert.match(s, /connect-src https:\/\/\w+\.supabase\.co;/); assert.doesNotMatch(s, /<script(?![^>]*src=)/);
});
