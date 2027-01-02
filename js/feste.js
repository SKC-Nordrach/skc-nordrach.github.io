// Geburtstage und Vereinsjubiläen: reine Rechenfunktionen (ohne DOM), damit sie testbar bleiben.
export const JUBILAEEN = [10, 20, 25, 30, 40, 50, 60, 70];

const tagStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const schaltjahr = j => (j % 4 === 0 && j % 100 !== 0) || j % 400 === 0;

// Nächstes Vorkommen von Monat/Tag eines ISO-Datums ab „heute“ (29.2. -> 28.2. in Nicht-Schaltjahren)
export function naechstesDatum(iso, heute = new Date()) {
  const [, m, t] = iso.split('-').map(Number);
  const h = tagStart(heute);
  for (const j of [h.getFullYear(), h.getFullYear() + 1]) {
    const tag = m === 2 && t === 29 && !schaltjahr(j) ? 28 : t;
    const d = new Date(j, m - 1, tag);
    if (d >= h) return d;
  }
}

export const tageBis = (d, heute = new Date()) => Math.round((tagStart(d) - tagStart(heute)) / 864e5);

// Jahre im Verein (volle Jahre bis heute)
export function jahreImVerein(eintritt, heute = new Date()) {
  if (!eintritt) return null;
  const [j, m, t] = eintritt.split('-').map(Number);
  let n = heute.getFullYear() - j;
  if (heute.getMonth() + 1 < m || (heute.getMonth() + 1 === m && heute.getDate() < t)) n--;
  return Math.max(0, n);
}

// Anstehende Geburtstage und runde Jubiläen in den nächsten `tage` Tagen, sortiert
export function anstehendeFeste(personen, tage = 30, heute = new Date()) {
  const liste = [];
  for (const p of personen) {
    if (p.geburtstag) {
      const d = naechstesDatum(p.geburtstag, heute), n = tageBis(d, heute);
      if (n <= tage) liste.push({ art: 'geburtstag', p, datum: d, inTagen: n });
    }
    if (p.eintritt) {
      const d = naechstesDatum(p.eintritt, heute), n = tageBis(d, heute);
      const jahre = d.getFullYear() - Number(p.eintritt.slice(0, 4));
      if (n <= tage && JUBILAEEN.includes(jahre)) liste.push({ art: 'jubilaeum', p, datum: d, inTagen: n, jahre });
    }
  }
  return liste.sort((a, b) => a.inTagen - b.inTagen || a.p.nachname.localeCompare(b.p.nachname, 'de'));
}

// Runde Vereinsjubiläen in einem Kalenderjahr, die längste Mitgliedschaft zuerst
export function jubilare(personen, jahr) {
  return personen.filter(p => p.eintritt).map(p => ({ p, jahr, jahre: jahr - Number(p.eintritt.slice(0, 4)) })).filter(j => JUBILAEEN.includes(j.jahre))
    .sort((a, b) => b.jahre - a.jahre || a.p.nachname.localeCompare(b.p.nachname, 'de'));
}
// Seit diesem Jahr merkt sich die App, wer seine Ehrung bekommen hat
export const EHRUNGEN_AB = 2026;
// Ehrungen früherer Jahre, die noch nicht überreicht sind; hat(profil, jahr): schon überreicht?
export const offeneEhrungen = (personen, jahr, hat) =>
  Array.from({ length: Math.max(0, jahr - EHRUNGEN_AB) }, (_, i) => jubilare(personen, EHRUNGEN_AB + i)).flat().filter(j => !hat(j.p.id, j.jahr));
