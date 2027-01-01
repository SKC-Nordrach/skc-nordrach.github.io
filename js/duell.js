// Trainings-Duelle: rechnet mit den Zeilen der Sicht duell_stand (Stand und Ergebnis kommen aus der Datenbank, siehe Migration trainings_duell)

// Ein Duell aus der Sicht von „ich“: Gegner, eigenes und fremdes Ergebnis, Ausgang 1 gewonnen, 0 unentschieden, -1 verloren, null ohne Ergebnis
export function ausSicht(d, ich) {
  const vorn = d.von === ich, eigen = vorn ? d.ges_von : d.ges_an, fremd = vorn ? d.ges_an : d.ges_von;
  return { ...d, gegner: vorn ? d.an : d.von, eigen, fremd, ausgang: d.stand === 'fertig' ? Math.sign(eigen - fremd) : null };
}
// Neueste zuerst: nach dem Spieltag, ohne Ergebnis nach der Anfrage
const zeit = d => d.tag ?? (d.angenommen ?? d.erstellt).slice(0, 10);
export const neueste = l => l.slice().sort((a, b) => zeit(b).localeCompare(zeit(a)) || b.id - a.id);

// Bilanz von „ich“ gegen eine Person, nur Duelle mit Ergebnis
export function bilanz(alle, ich, gegner) {
  const l = neueste(alle.filter(d => d.stand === 'fertig' && [d.von, d.an].includes(ich) && [d.von, d.an].includes(gegner)).map(d => ausSicht(d, ich)));
  const zahl = a => l.filter(d => d.ausgang === a).length, schnitt = f => l.length ? l.reduce((s, d) => s + d[f], 0) / l.length : null;
  return { l, siege: zahl(1), remis: zahl(0), niederlagen: zahl(-1), eigen: schnitt('eigen'), fremd: schnitt('fremd') };
}
// Mit wem gibt es schon Duelle? Zuletzt gespielte zuerst
export const gegnerVon = (alle, ich) => [...new Set(neueste(alle.filter(d => d.stand === 'fertig' && [d.von, d.an].includes(ich))).map(d => ausSicht(d, ich).gegner))];
// Offene Anfrage oder laufendes Duell zwischen zwei Personen: dann ist keine neue Anfrage möglich
export const offenMit = (alle, ich, gegner) => alle.find(d => ['angefragt', 'laeuft'].includes(d.stand) && [d.von, d.an].includes(ich) && [d.von, d.an].includes(gegner)) ?? null;
// „3:2 für dich“; ein Unentschieden zählt für keinen
export const standText = b => !b.l.length ? 'Noch kein Duell' : `Es steht ${b.siege}:${b.niederlagen}${b.siege > b.niederlagen ? ' für dich' : b.siege < b.niederlagen ? ' gegen dich' : ''}`;
// Saisonbericht: Siege je Person aus allen Duellen mit Ergebnis, gleich viele Siege heißt gleicher Platz
export function duellRang(alle) {
  const je = new Map();
  for (const d of alle.filter(d => d.stand === 'fertig')) for (const id of [d.von, d.an]) {
    const z = je.get(id) ?? { id, duelle: 0, siege: 0, remis: 0, niederlagen: 0 };
    z.duelle++; z[{ 1: 'siege', 0: 'remis', '-1': 'niederlagen' }[ausSicht(d, id).ausgang]]++; je.set(id, z);
  }
  const l = [...je.values()].sort((a, b) => b.siege - a.siege || a.niederlagen - b.niederlagen || b.duelle - a.duelle);
  return l.map(z => ({ ...z, platz: 1 + l.filter(x => x.siege > z.siege).length }));
}
