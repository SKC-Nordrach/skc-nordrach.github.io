// Hilfe je Seite: kurze Texte, und jede Seite der App hat entweder eine Hilfe oder steht in OHNE_HILFE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HILFE, OHNE_HILFE, hilfeFuer, hilfeSchluessel } from '../js/hilfe.js';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');

test('Höchstens vier kurze Sätze, mit Zusatz für Ämter höchstens fünf', () => {
  for (const [k, [titel, saetze, mehr = {}]] of Object.entries(HILFE)) {
    assert.ok(titel.length <= 32, `${k}: Überschrift zu lang`);
    assert.ok(saetze.length >= 1 && saetze.length <= 4, `${k}: ${saetze.length} Sätze`);
    for (const t of [...saetze, ...Object.values(mehr)]) {
      assert.ok(t.length <= 150, `${k}: zu lang: ${t}`);
      assert.equal((t.match(/\*/g) ?? []).length % 2, 0, `${k}: Sternchen offen: ${t}`);
    }
    for (const r of Object.keys(mehr)) assert.ok(['vorstand', 'sport'].includes(r), `${k}: Recht ${r}`);
  }
});

test('Jede Unterseite unter Verein und Statistik ist bedacht', () => {
  const pseiten = app.match(/const PSEITEN = \{([\s\S]*?)\};/)[1], namen = [...pseiten.matchAll(/(\w+): \['/g)].map(m => `profil/${m[1]}`);
  const mehr = app.match(/const GRUPPEN = ([\s\S]*?);\n/)[1], stat = [...mehr.matchAll(/\['(\w+)', '\w+', '/g)].map(m => `schnitt/${m[1]}`);
  assert.ok(namen.length >= 15 && stat.length >= 7);
  for (const k of [...namen, ...stat]) assert.ok(HILFE[k] || OHNE_HILFE.includes(k), `${k}: Hilfe in js/hilfe.js fehlt`);
});

test('Schlüssel zur offenen Seite', () => {
  assert.equal(hilfeSchluessel('spiele', {}), 'spiele');
  assert.equal(hilfeSchluessel('spiele', { spiel: 7 }), 'spiele/spiel');
  assert.equal(hilfeSchluessel('spiele', { spiel: 7, bearbeite: 7 }), 'spiele/aufstellung');
  assert.equal(hilfeSchluessel('schnitt', {}), 'schnitt/liste');
  assert.equal(hilfeSchluessel('schnitt', { schnitt: 'tabelle', spieler: 'x' }), 'schnitt/tabelle');
  assert.equal(hilfeSchluessel('training', { training: 'umfrage' }), 'training');
  assert.equal(hilfeSchluessel('kasse', {}), 'kasse/konto');
});

test('Startseite und Admin ohne Hilfe, Zusatz nur mit Recht', () => {
  for (const t of ['news', 'absage', 'admin']) assert.equal(hilfeFuer(t, {}), null);
  assert.equal(hilfeFuer('spiele', {})[1].length, 3);
  assert.equal(hilfeFuer('spiele', {}, { sport: true })[1].length, 4);
});
