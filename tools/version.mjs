// Versionsnummer der App an einer Stelle erhöhen.
// Die Nummer steht an drei Stellen: zweimal ?v=… in index.html und CACHE = 'skc-v…' in sw.js.
// Aufruf:  node tools/version.mjs          -> erhöht um 1
//          node tools/version.mjs 135      -> setzt auf 135
//          node tools/version.mjs --pruefen -> meldet nur, ob alle Stellen gleich sind
import { readFileSync, writeFileSync } from 'node:fs';

const DATEIEN = {
  index: new URL('../index.html', import.meta.url),
  sw: new URL('../sw.js', import.meta.url),
};
const MUSTER = { index: /\?v=(\d+)/g, sw: /'skc-v(\d+)'/g };

export function lies() {
  const funde = [];
  for (const [k, url] of Object.entries(DATEIEN)) {
    for (const m of readFileSync(url, 'utf8').matchAll(MUSTER[k])) funde.push({ datei: k, v: Number(m[1]) });
  }
  return funde;
}

function setze(neu) {
  for (const [k, url] of Object.entries(DATEIEN)) {
    const alt = readFileSync(url, 'utf8');
    writeFileSync(url, alt.replace(MUSTER[k], (m, n) => m.replace(n, String(neu))));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const funde = lies(), werte = [...new Set(funde.map(f => f.v))];
  if (funde.length !== 3) { console.error(`Erwartet 3 Stellen, gefunden ${funde.length}`); process.exit(1); }
  const arg = process.argv[2];
  if (arg === '--pruefen') {
    if (werte.length !== 1) { console.error('Versionsnummern weichen ab:', funde); process.exit(1); }
    console.log(`Version ${werte[0]} an allen 3 Stellen`); process.exit(0);
  }
  const neu = arg ? Number(arg) : Math.max(...werte) + 1;
  if (!Number.isInteger(neu) || neu <= Math.max(...werte)) { console.error(`Neue Version muss größer als ${Math.max(...werte)} sein`); process.exit(1); }
  setze(neu);
  console.log(`Version ${Math.max(...werte)} -> ${neu} (index.html 2x, sw.js 1x)`);
}
