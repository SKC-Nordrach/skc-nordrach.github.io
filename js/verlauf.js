// Trainingsverlauf: fasst Trainingsdurchgänge je Kalenderwoche zusammen (ohne DOM, damit es testbar bleibt).
// Ein Wert: { datum: 'JJJJ-MM-TT', wert, n: Gewicht (Durchgänge oder Würfe) }
const TAG = 864e5, ms = iso => Date.parse(iso + 'T12:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 10);
export const WOCHEN = 12;
// Montag der Woche
export const montag = datum => iso(ms(datum) - ((new Date(ms(datum)).getUTCDay() + 6) % 7) * TAG);
const mittel = l => { const n = l.reduce((s, x) => s + x.n, 0); return n ? l.reduce((s, x) => s + x.wert * x.n, 0) / n : null; };

// Wochen mit Werten aus den letzten zwölf Kalenderwochen, älteste zuerst. i: Lage auf der Zeitachse (0 bis 11)
export function jeWoche(werte, heute) {
  const jetzt = ms(montag(heute)), je = new Map();
  for (const x of werte) { const w = montag(x.datum), i = WOCHEN - 1 - Math.round((jetzt - ms(w)) / (7 * TAG)); if (i >= 0 && i < WOCHEN) je.set(w, { w, i, l: [...(je.get(w)?.l ?? []), x] }); }
  return [...je.values()].sort((a, b) => a.i - b.i).map(({ w, i, l }) => ({ w, i, wert: mittel(l), durchgaenge: l.length }));
}
// Die letzten vier Wochen gegen die vier davor; null, wenn in einem der beiden Zeiträume nichts liegt
export function vergleich(werte, heute) {
  const jetzt = ms(montag(heute)), alter = x => Math.round((jetzt - ms(montag(x.datum))) / (7 * TAG));
  const neu = mittel(werte.filter(x => alter(x) >= 0 && alter(x) < 4)), alt = mittel(werte.filter(x => alter(x) >= 4 && alter(x) < 8));
  return neu == null || alt == null ? null : { neu, alt, diff: neu - alt };
}
