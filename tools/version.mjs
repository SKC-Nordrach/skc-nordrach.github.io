// Versionsnummer der App überall gemeinsam erhöhen.
// Sie steht hinter ?v=… in index.html und in den Importen von js/app.js, js/logic.js und js/pokal.js, in spiel.html mit js/kegelspiel/seite.js sowie als CACHE = 'skc-v…' in sw.js.
// Aufruf:  node tools/version.mjs          -> erhöht um 1
//          node tools/version.mjs 135      -> setzt auf 135
//          node tools/version.mjs --pruefen -> meldet nur, ob alle Stellen gleich sind
import { readFileSync, writeFileSync } from 'node:fs';

const IMPORT = /from '\.\/\w+\.js\?v=(\d+)'/g;
const STELLEN = { 'index.html': /\?v=(\d+)/g, 'js/app.js': IMPORT, 'js/logic.js': IMPORT, 'js/pokal.js': IMPORT,
  'spiel.html': /\?v=(\d+)/g, 'js/kegelspiel/seite.js': /from '\.\.?\/\w+\.js\?v=(\d+)'/g, 'sw.js': /'skc-v(\d+)'/g };
const adresse = datei => new URL(`../${datei}`, import.meta.url);

export function lies() {
  return Object.entries(STELLEN).flatMap(([datei, muster]) =>
    [...readFileSync(adresse(datei), 'utf8').matchAll(muster)].map(m => ({ datei, v: Number(m[1]) })));
}

function setze(neu) {
  for (const [datei, muster] of Object.entries(STELLEN)) {
    const alt = readFileSync(adresse(datei), 'utf8');
    writeFileSync(adresse(datei), alt.replace(muster, (m, n) => m.replace(n, String(neu))));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const funde = lies(), werte = [...new Set(funde.map(f => f.v))], hoechste = Math.max(...werte);
  const fehlt = Object.keys(STELLEN).filter(d => !funde.some(f => f.datei === d));
  if (fehlt.length) { console.error(`Keine Versionsnummer gefunden in: ${fehlt.join(', ')}`); process.exit(1); }
  const arg = process.argv[2];
  if (arg === '--pruefen') {
    if (werte.length !== 1) { console.error('Versionsnummern weichen ab:', funde); process.exit(1); }
    console.log(`Version ${werte[0]} an allen ${funde.length} Stellen`); process.exit(0);
  }
  const neu = arg ? Number(arg) : hoechste + 1;
  if (!Number.isInteger(neu) || neu <= hoechste) { console.error(`Neue Version muss größer als ${hoechste} sein`); process.exit(1); }
  setze(neu);
  console.log(`Version ${hoechste} -> ${neu} an ${funde.length} Stellen (${Object.keys(STELLEN).join(', ')})`);
}
