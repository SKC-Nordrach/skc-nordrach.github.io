// Lesen ohne Netz: kleine Regeln ohne Oberfläche (Abruf und Vorrat stehen in js/app.js, das Ablegen in sw.js)
export const VORRAT_ALLE = 6 * 3600e3;   // so oft höchstens lädt ein Gerät den Vorrat (rund 100 KB) im Hintergrund nach

export const istNetzfehler = text => /Failed to fetch|Load failed|NetworkError|Kein Netz\.|nicht im Gerätespeicher/i.test(String(text ?? ''));

// Viele Abfragen grenzen mit „ab Datum X“ ein (gte/gt), und X ist jeden Tag ein anderes: Gestern gespeicherte Antworten passen dann trotzdem,
// sie enthalten höchstens ein paar ältere Zeilen mehr. Adressen, in denen ein Datum genau passen muss (eq, lte), sind nie austauschbar:
// Sonst stünden zum Beispiel die Trainingsplätze der vorigen Woche da.
const AB = /((?:=|\.)gte?\.)\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|%2B\d\d:\d\d|\+\d\d:\d\d)?)?/gi, DATUM = /\d{4}-\d\d-\d\d/;
const muster = url => { const m = decodeURIComponent(url).replace(AB, '$1DATUM'); return DATUM.test(m) ? null : m; };
// Die zuletzt gespeicherte passende Adresse oder null; vorhanden ist nach Alter sortiert, die neueste zuletzt
export function ersatzAdresse(url, vorhanden) {
  const m = muster(url); if (!m || !m.includes('.DATUM')) return null;
  return vorhanden.filter(v => muster(v) === m).at(-1) ?? null;
}
