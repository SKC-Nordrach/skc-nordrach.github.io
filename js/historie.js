// Vereins-Historie: Saisonwerte aus den Einzelschnittlisten (kegel-sport.info) plus Saisons aus den Spielberichten der App.
export const MIN_SPIELE = 10; // Mindestanzahl Spiele für die Wertung (kegel-sport.info nimmt 9, der Verein 10)

const rund = x => Math.round(x * 100) / 100;

function block(l) {
  if (!l.length) return { sp: 0, schnitt: null, min: null, max: null };
  const g = l.map(e => e.ges);
  return { sp: l.length, schnitt: rund(g.reduce((a, b) => a + b, 0) / l.length), min: Math.min(...g), max: Math.max(...g) };
}

// erg: [{name, gewertet, ges, heim}] einer Saison -> Zeilen im Format der Tabelle vereins_historie
export function saisonAusErgebnissen(saison, erg) {
  const proName = new Map();
  for (const e of erg.filter(e => e.gewertet)) {
    if (!proName.has(e.name)) proName.set(e.name, []);
    proName.get(e.name).push(e);
  }
  const zeilen = [...proName.entries()].map(([name, l]) => {
    const g = block(l), h = block(l.filter(e => e.heim)), a = block(l.filter(e => !e.heim));
    return { saison, name, platz: null, ...g, h_sp: h.sp, h_schnitt: h.schnitt, h_min: h.min, h_max: h.max,
      a_sp: a.sp, a_schnitt: a.schnitt, a_min: a.min, a_max: a.max, laufend: true };
  });
  return platziere(zeilen);
}

export function platziere(zeilen) {
  zeilen.sort((a, b) => (b.sp >= MIN_SPIELE) - (a.sp >= MIN_SPIELE) || (b.schnitt ?? 0) - (a.schnitt ?? 0));
  let p = 0;
  for (const z of zeilen) z.platz = z.sp >= MIN_SPIELE ? ++p : null;
  return zeilen;
}

// Die laufende Saison kommt aus den Spielberichten der App. Eine schon hochgeladene Schnittliste dieser Saison zählt nur, solange es keine gibt.
export const ohneLaufende = (hist, laufende, hatBerichte) => hatBerichte ? hist.filter(h => h.saison !== laufende) : hist;

// Zeilen einer Saison sortiert: gewertete nach Platz, danach die übrigen nach Schnitt
export function saisonListe(alle, saison) {
  return alle.filter(z => z.saison === saison)
    .sort((a, b) => (a.platz ?? 999) - (b.platz ?? 999) || (b.schnitt ?? 0) - (a.schnitt ?? 0));
}

export const saisons = alle => [...new Set(alle.map(z => z.saison))].sort().reverse();

export function spielerSaisons(alle, name) {
  return alle.filter(z => z.name === name && z.sp > 0).sort((a, b) => a.saison.localeCompare(b.saison));
}

export function spielerNamen(alle) {
  return [...new Set(alle.map(z => z.name))].sort((a, b) => a.localeCompare(b, 'de'));
}

// Meiste Neuner in Folge: der beste Durchgang je Person, bei Gleichstand der frühere; gleiche Zahl, gleicher Platz
export function neunerListe(durchgaenge) {
  const beste = new Map();
  for (const d of durchgaenge.filter(d => d.profile_id && d.serie >= 2).sort((a, b) => b.serie - a.serie || a.datum.localeCompare(b.datum)))
    if (!beste.has(d.profile_id)) beste.set(d.profile_id, d);
  const l = [...beste.values()];
  return l.map(d => ({ ...d, platz: 1 + l.filter(x => x.serie > d.serie).length }));
}

const top = (l, n = 10) => l.slice(0, n);

export function bestenliste(alle) {
  const gewertet = alle.filter(z => z.platz != null && z.schnitt != null);
  const proName = new Map();
  for (const z of alle.filter(z => z.sp > 0)) {
    const p = proName.get(z.name) ?? { name: z.name, spiele: 0, saisons: 0, titel: 0, bestes: 0, schnitte: [] };
    p.spiele += z.sp; p.saisons += 1;
    if (z.platz === 1) p.titel += 1;
    if (z.max != null) p.bestes = Math.max(p.bestes, z.max);
    proName.set(z.name, p);
  }
  const personen = [...proName.values()];
  return {
    saisonschnitt: top(gewertet.slice().sort((a, b) => b.schnitt - a.schnitt)),
    heim: top(alle.filter(z => z.platz != null && z.h_sp >= 4 && z.h_schnitt != null).sort((a, b) => b.h_schnitt - a.h_schnitt)),
    auswaerts: top(alle.filter(z => z.platz != null && z.a_sp >= 4 && z.a_schnitt != null).sort((a, b) => b.a_schnitt - a.a_schnitt)),
    einzel: top(alle.filter(z => z.max != null).sort((a, b) => b.max - a.max || a.saison.localeCompare(b.saison))),
    spiele: top(personen.slice().sort((a, b) => b.spiele - a.spiele)),
    saisons: top(personen.slice().sort((a, b) => b.saisons - a.saisons || b.spiele - a.spiele)),
    titel: personen.filter(p => p.titel).sort((a, b) => b.titel - a.titel || a.name.localeCompare(b.name, 'de')),
  };
}
