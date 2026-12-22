// Die Versionsnummer muss in index.html, js/app.js, js/logic.js und sw.js gleich sein,
// sonst laden Geräte alte Dateien aus dem Cache. Erhöhen mit: node tools/version.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { lies } from '../tools/version.mjs';

const text = datei => readFileSync(new URL(`../${datei}`, import.meta.url), 'utf8');

test('Versionsnummer an allen Stellen gleich', () => {
  const funde = lies();
  for (const datei of ['index.html', 'js/app.js', 'js/logic.js', 'sw.js']) assert.ok(funde.some(f => f.datei === datei), `keine Versionsnummer in ${datei}`);
  assert.equal(new Set(funde.map(f => f.v)).size, 1, `abweichend: ${JSON.stringify(funde)}`);
});

// Ohne Versionsnummer liefert der Service Worker der alten Version beim ersten Öffnen nach einem Update das alte Modul
// zur neuen js/app.js. Fehlt darin eine neue Funktion, startet die App nicht (nur das Logo ist zu sehen).
test('Alle eigenen Module werden mit Versionsnummer geladen', () => {
  const module = new Set();
  for (const datei of readdirSync(new URL('../js/', import.meta.url)).filter(d => d.endsWith('.js') && d !== 'supabase.js')) {
    for (const [, ziel] of text(`js/${datei}`).matchAll(/^\s*(?:import|\w[^'"]*)\sfrom\s+'(\.\/[^']+)'/gm)) {
      if (ziel === './supabase.js') continue;   // fremde Bibliothek, ändert sich nicht mit der App
      assert.match(ziel, /^\.\/\w+\.js\?v=\d+$/, `js/${datei}: Import ${ziel} ohne Versionsnummer`);
      module.add(ziel.match(/\w+(?=\.js)/)[0]);
    }
  }
  assert.ok(module.size >= 10, `nur ${module.size} Module gefunden`);
  const sw = text('sw.js').match(/const MODULE = \[([^\]]+)\]/)[1], index = text('index.html');
  for (const m of module) {
    assert.ok(sw.includes(`'${m}'`), `sw.js: ${m} fehlt in MODULE`);
    assert.ok(index.includes(`js/${m}.js?v=`), `index.html: ${m} wird nicht mit Versionsnummer vorausgeladen`);
  }
});

// Fehlt ein importierter Name im Modul, startet die App nicht. Die Syntaxprüfung merkt das nicht.
test('Alle importierten Namen gibt es in den Modulen', () => {
  const exporte = m => { const t = text(`js/${m}.js`); return new Set([
    ...[...t.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+(\w+)/gm)].map(x => x[1]),
    ...[...t.matchAll(/^export\s+(?:const|let)\s+([^\n]+)/gm)].flatMap(([, zeile]) => [...zeile.matchAll(/(?:^|[,\s])(\w+)\s*=(?![=>])/g)].map(x => x[1]))]); };
  let n = 0;
  for (const datei of readdirSync(new URL('../js/', import.meta.url)).filter(d => d.endsWith('.js') && d !== 'supabase.js')) {
    for (const [, namen, modul] of text(`js/${datei}`).matchAll(/^import\s*\{([^}]+)\}\s*from\s+'\.\/(\w+)\.js/gm)) {
      if (modul === 'supabase') continue;
      const da = exporte(modul);
      for (const name of namen.split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) { n++; assert.ok(da.has(name), `js/${datei}: ${modul}.js exportiert kein ${name}`); }
    }
  }
  assert.ok(n > 50, `nur ${n} Namen geprüft`);
});
