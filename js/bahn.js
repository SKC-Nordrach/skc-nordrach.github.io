// Bahnbelegung: rechnet aus Training, Heimspielen und Vermietungen die belegten Zeiten aus (ohne Oberfläche, Tests in tests/bahn.test.mjs)
// fest = { training: [{ tag, von, bis }], spiele: [{ tag, beginn }] } aus bahn_kalender(), Uhrzeiten „HH:MM“
export const BAHNEN = [1, 2, 3, 4];
export const VOR_SPIEL = 60, NACH_BEGINN = 195;   // Ein Heimspiel belegt die Bahnen ab 1 Stunde vor Beginn bis 3 Stunden 15 danach
export const MONATE_VORAUS = 12;

export const minuten = zeit => { const [h, m] = String(zeit).split(':').map(Number); return h * 60 + (m || 0); };
// 1020 → „17“, 1170 → „19:30“
export const uhr = min => `${Math.floor(min / 60)}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''}`;
export const plusTage = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// „2027-01“ plus n Monate
export const plusMonate = (monat, n) => { const [j, m] = monat.split('-').map(Number), x = j * 12 + m - 1 + n; return `${Math.floor(x / 12)}-${String(x % 12 + 1).padStart(2, '0')}`; };
export const bahnText = bahnen => bahnen.length === BAHNEN.length ? 'Alle Bahnen' : bahnen.length === 1 ? `Bahn ${bahnen[0]}` : `Bahn ${bahnen.slice(0, -1).join(', ')} und ${bahnen.at(-1)}`;

// Die Tage einer Vermietung zwischen von und bis (je einschließlich)
export function tageVon(e, von, bis) {
  if (!e.woechentlich) return e.datum >= von && e.datum <= bis ? [e.datum] : [];
  const ende = e.serie_bis && e.serie_bis < bis ? e.serie_bis : bis, tage = [];
  for (let t = e.datum; t <= ende; t = plusTage(t, 7)) if (t >= von && !(e.ausnahmen ?? []).includes(t)) tage.push(t);
  return tage;
}
const vermietung = (e, tag) => ({ art: 'V', tag, von: minuten(e.von), bis: minuten(e.bis), bahnen: e.bahnen, titel: e.anlass, id: e.id, woechentlich: e.woechentlich, notiz: e.notiz ?? '' });

// Heimspiele eines Tages, die sich berühren oder überschneiden, stehen als ein Block
function spielBloecke(spiele) {
  const bloecke = [];
  for (const s of [...spiele].sort((a, b) => a.tag.localeCompare(b.tag) || minuten(a.beginn) - minuten(b.beginn))) {
    const b = minuten(s.beginn), von = Math.max(0, b - VOR_SPIEL), bis = Math.min(1439, b + NACH_BEGINN), l = bloecke.at(-1);
    if (l && l.tag === s.tag && von <= l.bis) { l.bis = Math.max(l.bis, bis); l.beginn.push(b); }
    else bloecke.push({ art: 'H', tag: s.tag, von, bis, bahnen: BAHNEN, beginn: [b] });
  }
  return bloecke.map(b => ({ ...b, titel: b.beginn.length > 1 ? `${b.beginn.length} Heimspiele` : 'Heimspiel' }));
}
const sortiert = l => l.sort((a, b) => a.tag.localeCompare(b.tag) || a.von - b.von || a.bis - b.bis);
export const kreuzt = (a, b) => a.tag === b.tag && a.von < b.bis && b.von < a.bis && a.bahnen.some(x => b.bahnen.includes(x));

// Alles Belegte zwischen von und bis, nach Zeit sortiert; „mit“ nennt, womit sich eine Vermietung überschneidet
export function belegung(fest, vermietet, von, bis) {
  const alle = sortiert([...fest.training.filter(t => t.tag >= von && t.tag <= bis).map(t => ({ art: 'T', tag: t.tag, von: minuten(t.von), bis: minuten(t.bis), bahnen: BAHNEN, titel: 'Training' })),
    ...spielBloecke(fest.spiele.filter(s => s.tag >= von && s.tag <= bis)), ...vermietet.flatMap(e => tageVon(e, von, bis).map(t => vermietung(e, t)))]);
  return alle.map(a => a.art === 'V' ? { ...a, mit: alle.filter(b => b !== a && b.id !== a.id && kreuzt(a, b)).map(b => b.titel) } : a);
}
// Womit überschneidet sich dieser Eintrag (neu oder geändert)? Die eigene alte Fassung zählt nicht
export function konflikte(eintrag, fest, vermietet, bis) {
  const tage = tageVon(eintrag, eintrag.datum, eintrag.woechentlich ? bis : eintrag.datum);
  if (!tage.length) return [];
  const rest = belegung(fest, vermietet.filter(v => v.id !== eintrag.id), tage[0], tage.at(-1)), eigene = tage.map(t => vermietung(eintrag, t));
  return rest.filter(r => eigene.some(e => kreuzt(e, r)));
}
// Anfrage von der Homepage ({ datum, von, bis, bahnen: Anzahl }): welche Bahnen sind dann frei, was ist im Weg, reicht es?
export function pruefeAnfrage(a, fest, vermietet) {
  const weg = konflikte({ id: null, datum: a.datum, von: a.von, bis: a.bis, bahnen: BAHNEN, anlass: '', woechentlich: false }, fest, vermietet, a.datum);
  const frei = BAHNEN.filter(b => !weg.some(w => w.bahnen.includes(b)));
  return { frei, weg, reicht: frei.length >= a.bahnen };
}
// Kalenderblatt: Tage ab Montag vor dem Ersten bis Sonntag nach dem Letzten
export function blatt(monat) {
  const erster = `${monat}-01`, letzter = plusTage(`${plusMonate(monat, 1)}-01`, -1), wt = iso => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const tage = []; for (let t = plusTage(erster, -wt(erster)), e = plusTage(letzter, 6 - wt(letzter)); t <= e; t = plusTage(t, 1)) tage.push(t);
  return tage;
}
