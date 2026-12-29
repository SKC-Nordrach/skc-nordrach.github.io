// Auswertung einzelner Würfe, dieselbe Datei im Liveticker-Programm und in der Vereins-App.
// Ein Wurf: { n: Nummer im Satz (1–30), k: Kegel (null: nicht gesehen), s: Stand im Satz, vor: Kegel, die vorher standen, steht: die danach noch stehen, g: Gasse, kmh: Tempo }.
// vor und steht sind null, wenn das Kegelbild nicht zu sehen war. g (r, l, v, x) fehlt, solange die Gasse nicht erkannt wird, kmh, wenn das Tempo nicht zu messen war.
export const LINKS = [2, 4, 7], RECHTS = [3, 6, 8];
export const GASSEN = { r: 'Rechte Gasse', l: 'Linke Gasse', v: 'Voll auf den Vorderen', x: 'Am Vorderen vorbei' };
export const prozent = (a, b) => b ? Math.round(100 * a / b) : null;
const summe = (l, f) => l.reduce((s, x) => s + f(x), 0), schnitt = l => l.length ? summe(l, w => w.k) / l.length : null;
export const komma = x => x == null ? '–' : x.toFixed(1).replace('.', ',');
const nur = (bild, seite) => bild.length > 0 && bild.every(k => seite.includes(k));

// Räumt der Wurf im Abräumen das Bild, stehen danach wieder alle neun
export const raeumt = w => w.n > 15 && w.steht?.length === 0;

// Durchschnitt, höchstes und niedrigstes Tempo in km/h; null, wenn kein Wurf gemessen ist
export function tempo(saetze) {
  const l = saetze.flat().map(w => w?.kmh).filter(v => typeof v === 'number' && v > 0 && v < 100);
  return l.length ? { n: l.length, schnitt: summe(l, x => x) / l.length, max: Math.max(...l), min: Math.min(...l) } : null;
}

// Stand nach den Vollen; null, wenn der 15. Wurf eines weiter gespielten Satzes nicht gesehen wurde: dann ist nicht zu trennen, was Volle und was Abräumen war
const volleVon = s => s.at(-1).n > 15 && !s.some(w => w.n === 15) ? null : s.filter(w => w.n <= 15).at(-1)?.s ?? 0;

export function werte(saetze) {
  const gespielt = saetze.filter(s => s?.length), alle = gespielt.flat().filter(w => w.k != null);
  // Kegel nach dem Stand der Tafel, damit ein übersehener Wurf nicht fehlt
  const kegel = gespielt.map(s => s.at(-1).s), volle = gespielt.map(volleVon), alleVolle = volle.includes(null) ? null : summe(volle, x => x);
  const abr = alle.filter(w => w.n > 15);
  const neun = alle.filter(w => w.n <= 15 || w.vor?.length === 9);
  const rest = abr.filter(w => w.vor && w.vor.length < 9);
  const treffer = f => { const l = rest.filter(w => f(w.vor)); return { n: l.length, t: l.filter(w => w.k).length }; };
  const mitGasse = neun.filter(w => GASSEN[w.g]);
  return {
    wurf: summe(gespielt, s => s.at(-1).n), kegel: summe(kegel, x => x), volle: alleVolle, abr: alleVolle == null ? null : summe(kegel, x => x) - alleVolle,
    neuner: neun.filter(w => w.k === 9).length, fehl: alle.filter(w => !w.k).length,
    saetze: gespielt.map((s, i) => ({ wurf: s.at(-1).n, kegel: kegel[i] })),
    neun: neun.length, schnitt: schnitt(neun),
    geraeumt: abr.filter(raeumt).length, anwurf: schnitt(abr.filter(w => w.vor?.length === 9)),
    links: treffer(v => nur(v, LINKS)), rechts: treffer(v => nur(v, RECHTS)), andere: treffer(v => !nur(v, LINKS) && !nur(v, RECHTS)),
    gasse: mitGasse.length ? Object.fromEntries(Object.keys(GASSEN).map(g => { const l = mitGasse.filter(w => w.g === g); return [g, { n: l.length, anteil: prozent(l.length, mitGasse.length), neuner: l.filter(w => w.k === 9).length, schnitt: schnitt(l) }]; })) : null,
  };
}
