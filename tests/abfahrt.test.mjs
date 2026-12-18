// Die Abfahrtsformel steht dreimal: App (js/logic.js), Push-Funktion und Kalender-Funktion.
// Die Serverfunktionen werden getrennt veröffentlicht und teilen keinen Code mit der App.
// Dieser Test holt die Formel aus beiden Funktionen und prüft, dass sie wie die App rechnen.
// Regel: Spielbeginn minus 1 Stunde minus Fahrtzeit, auf 15 Minuten abgerundet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abfahrt } from '../js/logic.js';

function ausFunktion(pfad) {
  const src = readFileSync(new URL(pfad, import.meta.url), 'utf8');
  const m = src.match(/const abfahrt = \(anpfiff: string, minuten: number\) => \{[\s\S]*?\n\};/);
  assert.ok(m, `Abfahrtsformel in ${pfad} nicht gefunden`);
  const js = m[0].replace('(anpfiff: string, minuten: number)', '(anpfiff, minuten)').replace(/^const abfahrt = /, '');
  return (0, eval)(js);
}

const FAELLE = [
  ['2026-12-12T13:00:00+01:00', 0], ['2026-12-12T16:00:00+01:00', 52], ['2027-01-16T12:00:00+01:00', 61],
  ['2027-01-24T11:00:00+01:00', 14], ['2027-03-20T16:00:00+01:00', 97], ['2027-04-17T13:30:00+02:00', 75],
  ['2027-03-28T12:00:00+02:00', 33], // Tag der Zeitumstellung
];

for (const pfad of ['../supabase/functions/push/index.ts', '../supabase/functions/kalender/index.ts']) {
  test(`Abfahrt in ${pfad.split('/').at(-2)} rechnet wie die App`, () => {
    const f = ausFunktion(pfad);
    for (const [anpfiff, min] of FAELLE) assert.equal(f(anpfiff, min).getTime(), abfahrt(anpfiff, min).getTime(), `${anpfiff} / ${min} Min.`);
  });
}

test('Abfahrt: Beispiel 16:00 Uhr, 52 Minuten Fahrt -> 14:00 Uhr', () => {
  assert.equal(abfahrt('2026-12-12T16:00:00+01:00', 52).toISOString(), '2026-12-12T13:00:00.000Z');
});
