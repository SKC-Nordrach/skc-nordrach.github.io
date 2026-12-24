// Auswertung einzelner Würfe, dieselbe Datei im Liveticker-Programm und in der Vereins-App.
// Ein Wurf: { n: Nummer im Satz (1–30), k: Kegel (null: nicht gesehen), s: Stand im Satz, vor: Kegel, die vorher standen, steht: die danach noch stehen, g: Gasse }.
// vor und steht sind null, wenn das Kegelbild nicht zu sehen war. g (r, l, v, x) fehlt, solange die Gasse nicht erkannt wird.
export const LINKS = [2, 4, 7], RECHTS = [3, 6, 8];
export const GASSEN = { r: 'Rechte Gasse', l: 'Linke Gasse', v: 'Voll auf den Vorderen', x: 'Am Vorderen vorbei' };
export const prozent = (a, b) => b ? Math.round(100 * a / b) : null;
const summe = (l, f) => l.reduce((s, x) => s + f(x), 0), schnitt = l => l.length ? summe(l, w => w.k) / l.length : null;
export const komma = x => x == null ? '–' : x.toFixed(1).replace('.', ',');
const nur = (bild, seite) => bild.length > 0 && bild.every(k => seite.includes(k));

export function werte(saetze) {
  const gespielt = saetze.filter(s => s?.length), alle = gespielt.flat().filter(w => w.k != null);
  // Kegel nach dem Stand der Tafel, damit ein übersehener Wurf nicht fehlt
  const kegel = gespielt.map(s => s.at(-1).s), volle = gespielt.map(s => s.filter(w => w.n <= 15).at(-1)?.s ?? 0);
  const abr = alle.filter(w => w.n > 15);
  const neun = alle.filter(w => w.n <= 15 || w.vor?.length === 9), gesehen = neun.filter(w => w.steht);
  const rest = abr.filter(w => w.vor && w.vor.length < 9);
  const treffer = f => { const l = rest.filter(w => f(w.vor)); return { n: l.length, t: l.filter(w => w.k).length }; };
  const mitGasse = neun.filter(w => GASSEN[w.g]);
  return {
    wurf: summe(gespielt, s => s.at(-1).n), kegel: summe(kegel, x => x), volle: summe(volle, x => x), abr: summe(kegel, x => x) - summe(volle, x => x),
    neuner: neun.filter(w => w.k === 9).length, fehl: alle.filter(w => !w.k).length,
    saetze: gespielt.map((s, i) => ({ wurf: s.at(-1).n, kegel: kegel[i] })),
    neun: neun.length, gesehen: gesehen.length, schnitt: schnitt(neun),
    // Anteil, mit dem ein Kegel nach einem Wurf auf neun Kegel stehen bleibt
    bleibt: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => [k, prozent(gesehen.filter(w => w.steht.includes(k)).length, gesehen.length)])),
    geraeumt: abr.filter(w => w.steht && !w.steht.length).length, anwurf: schnitt(abr.filter(w => w.vor?.length === 9)),
    links: treffer(v => nur(v, LINKS)), rechts: treffer(v => nur(v, RECHTS)), andere: treffer(v => !nur(v, LINKS) && !nur(v, RECHTS)),
    gasse: mitGasse.length ? Object.fromEntries(Object.keys(GASSEN).map(g => { const l = mitGasse.filter(w => w.g === g); return [g, { n: l.length, anteil: prozent(l.length, mitGasse.length), neuner: l.filter(w => w.k === 9).length, schnitt: schnitt(l) }]; })) : null,
  };
}
