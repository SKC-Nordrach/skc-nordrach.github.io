// Reine Rechenlogik ohne Oberfläche (wird auch in Tests benutzt)
import { EINSTELLUNGEN } from './config.js?v=222';

// Saison aus einem Datum: Juli bis Juni, z. B. 15.11.2026 -> "2026/2027"
// Gerechnet wird in deutscher Zeit, damit die Saison auch auf einem Gerät im Ausland stimmt
const SAISON_TEILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' });
export function saisonVon(datum) {
  const d = datum ? new Date(datum) : new Date();
  if (Number.isNaN(+d)) return 'NaN/NaN';   // wie bisher bei einem unlesbaren Datum
  const [y, m] = SAISON_TEILE.format(d).split('-').map(Number);
  return m >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

// Saisonwechsel: beginnt drei Wochen nach dem letzten Spiel aller Mannschaften laut Spielplan und läuft bis Ende September.
// neue: Saison, für die die Schritte gelten; offen: läuft gerade; ab: erster Tag des nächsten Saisonwechsels (null: kein Spielplan)
export const WECHSEL_NACH = 21;
export function saisonwechsel(spiele, heute) {   // heute: JJJJ-MM-TT
  const jetzt = saisonVon(heute + 'T12:00:00Z'), monat = +heute.slice(5, 7);
  const letztes = spiele.filter(s => s.anpfiff && saisonVon(s.anpfiff) === jetzt).map(s => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(s.anpfiff))).sort().at(-1);
  const ab = letztes ? new Date(Date.parse(letztes + 'T12:00:00Z') + WECHSEL_NACH * 864e5).toISOString().slice(0, 10) : null;
  const begonnen = !!ab && heute >= ab, y = +jetzt.slice(0, 4);
  return { neue: begonnen ? `${y + 1}/${y + 2}` : jetzt, offen: begonnen || (monat >= 7 && monat <= 9), ab };
}

export const MANNSCHAFTEN = { 1: 'Männer 1', 2: 'Mixed 1', 3: 'Mixed 2' };
// Beträge und Trainingsregeln: Vorgabe aus config.js, der Admin kann sie in der App ändern (Tabelle einstellungen, Schlüssel regeln).
// geld: je Eintrag gültig ab der Saison „ab“, bis ein späterer Eintrag übernimmt; frühere Saisons bleiben so unverändert.
export let UHRZEITEN = [17, 18, 19, 20];
export let MAX_PRO_UHRZEIT = 4;
export let GELD = EINSTELLUNGEN.geld;
export function setzeRegeln(r) {
  const z = r?.training?.zeiten, m = r?.training?.max;
  UHRZEITEN = Array.isArray(z) && z.length ? [...z].sort((a, b) => a - b) : [17, 18, 19, 20];
  MAX_PRO_UHRZEIT = m > 0 ? m : 4;
  GELD = Array.isArray(r?.geld) && r.geld.length ? [...r.geld].sort((a, b) => a.ab.localeCompare(b.ab)) : EINSTELLUNGEN.geld;
}
export const geldRegel = saison => GELD.filter(g => g.ab <= saison).at(-1) ?? GELD[0];
export const geldAm = datum => geldRegel(saisonVon(datum));

// Datum/Uhrzeit in deutscher Zeit zerlegen
function berlinTeile(d) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
  });
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute, wd };
}

// Dienstag der aktuellen Umfrage: der Dienstag nach dem letzten Sonntag 12:00 Uhr (gleich wie in der Datenbank)
export function trainingstag(jetzt = new Date()) {
  const t = berlinTeile(jetzt);
  const tag = new Date(Date.UTC(t.y, t.m - 1, t.d));
  const sonntag = (t.wd === 7 && t.h >= 12) ? tag : new Date(tag.getTime() - (t.wd === 7 ? 7 : t.wd) * 864e5);
  const di = new Date(sonntag.getTime() + 2 * 864e5);
  return di.toISOString().slice(0, 10);
}

// Ist die Umfrage noch offen (bis zur letzten Trainingszeit, normal Dienstag 20 Uhr)?
export function umfrageOffen(jetzt = new Date(), di = trainingstag(jetzt)) {
  const t = berlinTeile(jetzt);
  const heute = `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
  return heute < di || (heute === di && t.h < Math.max(...UHRZEITEN));
}

// Abfahrt = Anpfiff - 1 Stunde - Fahrtzeit, auf 15 Minuten abgerundet
export function abfahrt(anpfiff, minutenEinfach) {
  if (!anpfiff) return null;
  const ms = new Date(anpfiff).getTime() - (60 + minutenEinfach) * 60000;
  const viertel = 15 * 60000;
  return new Date(Math.floor(ms / viertel) * viertel);
}

export function ankunft(anpfiff) {
  return anpfiff ? new Date(new Date(anpfiff).getTime() - 60 * 60000) : null;
}

const rund = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

function schnitt(liste) {
  const n = liste.length;
  const s = f => liste.reduce((a, b) => a + b[f], 0);
  return n ? { spiele: n, volle: s('volle') / n, abr: s('abr') / n, fw: s('fw') / n, ges: s('ges') / n }
           : { spiele: 0, volle: 0, abr: 0, fw: 0, ges: 0 };
}

// Reihenfolge der Spiele: nach Datum, dann nach Bericht
const chrono = (a, b) => String(a.datum ?? '').localeCompare(String(b.datum ?? '')) || (a.bericht_id ?? 0) - (b.bericht_id ?? 0);

// ergebnisse: [{name, gewertet, volle, abr, fw, ges, heim, datum, bericht_id}]  profile: [{vorname, nachname, mannschaft}]
export function schnittliste(ergebnisse, profile = []) {
  const proName = new Map();
  for (const e of ergebnisse) {
    if (!proName.has(e.name)) proName.set(e.name, []);
    proName.get(e.name).push(e);
  }
  const mannschaftVon = new Map(profile.map(p => [`${p.nachname} ${p.vorname}`.trim(), p.mannschaft]));
  const zeilen = [...proName.entries()].map(([name, alle]) => {
    const gew = alle.filter(e => e.gewertet);
    const wechsel = alle.filter(e => !e.gewertet);
    const fwEuro = liste => liste.reduce((a, b) => a + b.fw * geldAm(b.datum).fehlwurf, 0);
    // Stammmannschaft aus dem Profil, sonst die Mannschaft, in der er am häufigsten gespielt hat
    const zaehl = {};
    for (const e of alle) if (e.mannschaft) zaehl[e.mannschaft] = (zaehl[e.mannschaft] ?? 0) + 1;
    const haeufigste = Object.entries(zaehl).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    // Trend: Gesamtschnitt jetzt gegenüber dem Schnitt vor seinem letzten gewerteten Spiel
    const sortiert = gew.slice().sort(chrono);
    const trend = sortiert.length >= 2 ? schnitt(sortiert).ges - schnitt(sortiert.slice(0, -1)).ges : null;
    return {
      name, mannschaft: mannschaftVon.get(name) ?? (haeufigste ? +haeufigste : null), trend,
      heim: schnitt(gew.filter(e => e.heim)), auswaerts: schnitt(gew.filter(e => !e.heim)), gesamt: schnitt(gew),
      fw_euro: rund(fwEuro(gew)),
      fw_wechsel_euro: rund(fwEuro(wechsel)),
    };
  });
  zeilen.sort((a, b) => b.gesamt.ges - a.gesamt.ges || b.gesamt.spiele - a.gesamt.spiele);
  zeilen.forEach((z, i) => {
    z.platz = i + 1;
    // Vorsprung auf den nächsten Platz (nur zwischen Spielern mit gewerteten Spielen)
    const naechster = zeilen[i + 1];
    z.vorsprung = z.gesamt.spiele && naechster?.gesamt.spiele ? z.gesamt.ges - naechster.gesamt.ges : null;
  });
  // Platzierung vor dem letzten Spielwochenende (alle Spiele der letzten 6 Tage vor dem neuesten Spiel weglassen)
  const daten = ergebnisse.map(e => e.datum).filter(Boolean).sort();
  if (daten.length) {
    const grenze = new Date(new Date(daten[daten.length - 1]).getTime() - 6 * 864e5).toISOString().slice(0, 10);
    const vorher = ergebnisse.filter(e => e.datum && e.datum <= grenze);
    const platzVorher = new Map();
    if (vorher.length) {
      const proN = new Map();
      for (const e of vorher) { if (!proN.has(e.name)) proN.set(e.name, []); proN.get(e.name).push(e); }
      [...proN.entries()].map(([name, l]) => ({ name, g: schnitt(l.filter(e => e.gewertet)) }))
        .sort((a, b) => b.g.ges - a.g.ges || b.g.spiele - a.g.spiele)
        .forEach((z, i) => platzVorher.set(z.name, i + 1));
    }
    for (const z of zeilen) {
      z.platzVorher = platzVorher.get(z.name) ?? null;
      z.platzDelta = vorher.length ? (z.platzVorher == null ? 'neu' : z.platzVorher - z.platz) : null;
    }
  }
  const summe = rund(zeilen.reduce((a, z) => a + z.fw_euro + z.fw_wechsel_euro, 0));
  return { zeilen, summe };
}

// Fahrgeld: jeder eingetragene Fahrer bekommt km hin und zurück x Kilometersatz bei Auswärtsspielen (Satz und erster Spieltag: geldRegel)
// fahrten: [{spiel_id, profile_id}]
// Hinrunde/Rückrunde: je Mannschaft die erste Hälfte der Spieltage der Saison (bei 18 Spieltagen 1–9) ist die Hinrunde
// Punktesammler: gewonnene Mannschaftspunkte (MP) und Satzpunkte (SP) je Spieler aus den Spielberichten.
// Es zählen nur gewertete Spiele mit eingelesenen Punkten (bei einer Auswechslung gehört der Punkt keinem allein).
// art 'mp' oder 'sp'; gleiche Zahl heißt gleicher Platz, bei Gleichstand zuerst, wer weniger Spiele dafür gebraucht hat.
export function punkteListe(ergebnisse, art = 'mp') {
  const je = new Map();
  for (const e of ergebnisse) {
    if (!e.gewertet || e.mp == null || e.sp == null) continue;
    const z = je.get(e.name) ?? { name: e.name, spiele: 0, mp: 0, sp: 0 };
    z.spiele++; z.mp += Number(e.mp); z.sp += Number(e.sp); je.set(e.name, z);
  }
  const zeilen = [...je.values()].map(z => ({ ...z, wert: z[art], moeglich: art === 'mp' ? z.spiele : z.spiele * 4 }))
    .map(z => ({ ...z, quote: z.wert / z.moeglich }))
    .sort((a, b) => b.wert - a.wert || a.spiele - b.spiele || a.name.localeCompare(b.name, 'de'));
  return zeilen.map(z => ({ ...z, platz: zeilen.findIndex(x => x.wert === z.wert) + 1 }));
}

// Liga-Rangliste: alle Spieler einer Liga aus der hochgeladenen Liga-Schnittliste, nach Schnitt geordnet.
// teil 'ges', 'heim' oder 'ausw'. Einen Platz bekommt, wer mindestens min Spiele hat (gesamt 3, daheim und auswärts 2),
// damit ein einzelnes gutes Spiel nicht oben steht; die anderen folgen ohne Platz. Gleicher Schnitt heißt gleicher Platz.
export function ligaRangliste(spieler, teil = 'ges', min = teil === 'ges' ? 3 : 2) {
  const [fSp, fSchnitt] = { heim: ['h_sp', 'h_schnitt'], ausw: ['a_sp', 'a_schnitt'] }[teil] ?? ['sp', 'schnitt'];
  const alle = spieler.map(x => ({ name: x.name, club: x.club, sp: Number(x[fSp]) || 0, schnitt: Number(x[fSchnitt]) || 0 })).filter(x => x.sp > 0 && x.schnitt > 0)
    .sort((a, b) => b.schnitt - a.schnitt || b.sp - a.sp || a.name.localeCompare(b.name, 'de'));
  const mit = alle.filter(x => x.sp >= min), ohne = alle.filter(x => x.sp < min);
  return { min, gewertet: mit.length, zeilen: [...mit.map(z => ({ ...z, platz: mit.findIndex(x => x.schnitt === z.schnitt) + 1 })), ...ohne.map(z => ({ ...z, platz: null }))] };
}

// Spieler des Spieltags: wer am weitesten über dem eigenen Schnitt lag. Ohne Abstimmung.
// tag: Ergebnisse des Spieltags, saison: alle Ergebnisse der Saison (je name, ges, gewertet, datum).
// Der Schnitt kommt aus den gewerteten Spielen vor diesem Tag; wer davon weniger als min hat, ist nicht dabei.
// Höchstens drei, nur wer über seinem Schnitt lag; bei gleichem Abstand zuerst das höhere Ergebnis.
export function spielerDesSpieltags(tag, saison, min = 3) {
  const l = [];
  for (const e of tag) {
    if (!e.gewertet) continue;
    const vor = saison.filter(x => x.gewertet && x.name === e.name && x.datum < e.datum);
    if (vor.length < min) continue;
    const schnitt = vor.reduce((s, x) => s + x.ges, 0) / vor.length;
    l.push({ name: e.name, ges: e.ges, mannschaft: e.mannschaft, schnitt, plus: e.ges - schnitt, spiele: vor.length });
  }
  l.sort((a, b) => b.plus - a.plus || b.ges - a.ges || a.name.localeCompare(b.name, 'de'));
  return l.filter((x, i) => x.plus > 0 && l.findIndex(y => y.name === x.name) === i).slice(0, 3);
}

// Saisonbericht: der Spieler jedes Spieltags (Regel wie oben), nur Spieltage, an denen jemand über dem eigenen Schnitt lag.
// ergebnisse: alle Ergebnisse der Saison mit spieltag. oft: wer es am häufigsten war, ab zweimal, bei Gleichstand mehrere
export function spieltagsSieger(ergebnisse) {
  const zeilen = [...new Set(ergebnisse.map(e => e.spieltag).filter(Boolean))].sort((a, b) => a - b).flatMap(st => {
    const tag = ergebnisse.filter(e => e.spieltag === st), x = spielerDesSpieltags(tag, ergebnisse)[0];
    return x ? [{ ...x, spieltag: st, datum: tag.find(e => e.name === x.name && e.ges === x.ges).datum }] : [];
  });
  const mal = new Map(); for (const z of zeilen) mal.set(z.name, (mal.get(z.name) ?? 0) + 1);
  const meist = Math.max(0, ...mal.values());
  return { zeilen, oft: meist < 2 ? null : { zahl: meist, namen: [...mal].filter(([, n]) => n === meist).map(([n]) => n) } };
}

// Deine Bahnen. Üblicher Bahnwechsel über 120 Wurf: erst auf die Nachbarbahn, dann auf die andere Seite (1, 2, 4, 3 oder 3, 4, 2, 1).
export const bahnFolge = start => { const nachbar = b => b % 2 ? b + 1 : b - 1, seite = b => b <= 2 ? b + 2 : b - 2, b2 = nachbar(start), b3 = seite(b2); return [start, b2, b3, nachbar(b3)]; };
// Ein Durchgang mit Startbahn: je vollständigem Satz (30 Wurf) die Bahn mit Vollen und Abräumen. saetze wie in wurf_details
// (je Wurf n: Nummer im Satz, s: Stand im Satz). Ein Satz ohne gesehenen 15. oder 30. Wurf zählt nicht.
export function bahnSaetze(startbahn, saetze) {
  if (!(startbahn >= 1 && startbahn <= 4)) return [];
  const folge = bahnFolge(startbahn);
  return (saetze ?? []).slice(0, 4).flatMap((s, i) => {
    const v = s?.find(w => w.n === 15)?.s, ende = s?.at(-1);
    return v == null || ende?.n !== 30 || ende.s == null ? [] : [{ bahn: folge[i], volle: v, abr: ende.s - v }];
  });
}
// Schnitt je Bahn aus solchen Sätzen. genug: jede Bahn hat mindestens min Sätze, vorher wird nichts ausgewertet.
// fazit je Teil: die schwächste Bahn, wenn sie mindestens ab Kegel unter dem Schnitt der anderen drei liegt, sonst null.
export function bahnWerte(saetze, min = 5, ab = 3) {
  const bahnen = [1, 2, 3, 4].map(b => { const l = saetze.filter(x => x.bahn === b), m = f => l.length ? l.reduce((s, x) => s + x[f], 0) / l.length : null;
    return { bahn: b, n: l.length, volle: m('volle'), abr: m('abr') }; });
  const genug = bahnen.every(x => x.n >= min);
  const schwach = f => { const x = bahnen.slice().sort((a, b) => a[f] - b[f])[0], rest = bahnen.filter(y => y !== x), diff = rest.reduce((s, y) => s + y[f], 0) / rest.length - x[f];
    return diff >= ab ? { bahn: x.bahn, diff } : null; };
  return { bahnen, min, genug, n: saetze.length, fazit: genug ? { abr: schwach('abr'), volle: schwach('volle') } : null };
}

// Gegner-Vorschau beim Spiel: Tabellenplatz und Form aus den hochgeladenen Liga-Tabellen, Spieler aus der Liga-Schnittliste.
// staende: Zeilen aus liga_tabellen dieser Mannschaft (daten.tabelle, daten.begegnungen), ligaSpieler: Zeilen der Liga dieser Saison.
// auswaerts: wir spielen bei ihnen, dann zählt ihr Heimschnitt, sonst ihr Auswärtsschnitt. Ohne Daten null.
export function gegnerVorschau({ gegner, auswaerts, staende = [], ligaSpieler = [] }) {
  const glatt = t => String(t ?? '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  const club = String(gegner ?? '').replace(/\s+(?:[XMFD]?\d+)$/i, '').trim(), ziel = glatt(gegner);
  const nachST = staende.slice().sort((a, b) => b.spieltag - a.spieltag);
  const stand = nachST.find(x => x.daten?.tabelle?.some(r => glatt(r.team) === ziel));
  const zeile = stand?.daten.tabelle.find(r => glatt(r.team) === ziel) ?? null;
  const team = zeile?.team, gesehen = new Set(), form = [];
  if (team) for (const x of nachST) for (const b of x.daten?.begegnungen ?? []) {
    if (!b.mp || (b.heim !== team && b.gast !== team)) continue;
    const k = b.heim + '|' + b.gast; if (gesehen.has(k)) continue; gesehen.add(k);
    const [h, g] = b.mp.split(':').map(v => parseFloat(v.replace(',', '.')));
    const w = b.heim === team ? h - g : g - h;
    form.push({ a: w > 0 ? 'S' : w < 0 ? 'N' : 'U', st: x.spieltag, txt: `${b.heim} – ${b.gast} ${b.mp}` });
  }
  const seite = auswaerts ? 'h' : 'a';
  const spieler = ligaSpieler.filter(z => z.club === club && z.sp > 0 && z.schnitt != null)
    .map(z => ({ name: z.name, sp: z.sp, schnitt: Number(z.schnitt), ort: z[seite + '_sp'] > 0 && z[seite + '_schnitt'] != null ? Number(z[seite + '_schnitt']) : null }))
    .sort((a, b) => b.schnitt - a.schnitt);
  if (!zeile && !spieler.length) return null;
  return { platz: zeile?.pl ?? null, von: stand?.daten.tabelle.length ?? null, spieltag: stand?.spieltag ?? null, punkte: zeile?.gesamt?.tp || null,
    ortPunkte: zeile?.[auswaerts ? 'heim' : 'ausw']?.tp || null, form: form.slice(0, 5).reverse(), spieler, seite };
}

// Saisonziele (nur für die Person selbst): Schnitt erreichen, so viele Trainings, höchstens so viele Fehlwürfe.
export const ZIELE = { schnitt: { titel: 'Schnitt', min: 200, max: 700, schritt: 0.5 }, trainings: { titel: 'Trainings', min: 1, max: 80, schritt: 1 }, fehlwuerfe: { titel: 'Höchstens Fehlwürfe', min: 0, max: 400, schritt: 1 } };
// Stand eines Ziels: anteil 0 bis 1 für den Balken, erreicht, und was noch fehlt. ist == null heißt: noch kein Wert.
export function zielStand(art, ziel, ist) {
  if (ist == null) return { anteil: 0, erreicht: false, fehlt: null };
  if (art === 'fehlwuerfe') return { anteil: ziel > 0 ? Math.min(1, ist / ziel) : ist > 0 ? 1 : 0, erreicht: ist <= ziel, fehlt: ziel - ist };
  // Beim Schnitt zählen die letzten 30 Kegel bis zum Ziel, sonst wäre der Balken immer fast voll
  const anteil = art === 'schnitt' ? (ist - (ziel - 30)) / 30 : ist / ziel;
  return { anteil: Math.max(0, Math.min(1, anteil)), erreicht: ist >= ziel, fehlt: Math.max(0, ziel - ist) };
}

export function rundeVon(spiele) {
  const max = new Map();
  for (const s of spiele) max.set(s.mannschaft, Math.max(max.get(s.mannschaft) ?? 0, s.spieltag));
  return s => s.spieltag <= Math.ceil((max.get(s.mannschaft) || 18) / 2) ? 'hin' : 'rueck';
}
export const RUNDEN = { hin: 'Hinrunde', rueck: 'Rückrunde' };

// Was von einem Betrag erledigt und was noch offen ist. haken = Zeile aus kasse_status mit dem Betrag vom Abhaken;
// was danach dazukam, ist wieder offen. Ältere Haken ohne Betrag gelten für alles.
export function kasseStand(summe, haken) {
  const erledigt = !haken ? 0 : haken.betrag == null ? summe : Math.min(+haken.betrag, summe);
  return { erledigt, offen: Math.round((summe - erledigt) * 100) / 100 };
}

// runde = 'hin' | 'rueck' | null (ganze Saison); spiele sollte die ganze Saison enthalten
export function fahrgeld(spiele, fahrten, spielorte, runde = null) {
  const inRunde = rundeVon(spiele);
  const ort = new Map(spielorte.map(o => [o.id, o]));
  const spiel = new Map(spiele.map(s => [s.id, s]));
  const proPerson = new Map();
  for (const f of fahrten) {
    const s = spiel.get(f.spiel_id);
    if (!s || s.heim || s.spieltag < geldAm(s.anpfiff).abSpieltag) continue;
    if (runde && inRunde(s) !== runde) continue;
    const o = ort.get(s.spielort_id);
    if (!o) continue;
    const km = o.km_einfach * 2;
    const p = proPerson.get(f.profile_id) ?? { fahrten: 0, km: 0, euro: 0 };
    p.fahrten += 1; p.km = rund(p.km + km, 1); p.euro = rund(p.euro + km * geldAm(s.anpfiff).km);
    proPerson.set(f.profile_id, p);
  }
  return proPerson;
}

// Spielplan-Import: "Spieltag;Datum;Uhrzeit;Mannschaft;H/A;Gegner;Spielort" pro Zeile
export function parseSpielplanCsv(text, spielorte) {
  const ortNachName = new Map(spielorte.map(o => [o.name.toLowerCase(), o.id]));
  const zeilen = [], fehler = [];
  text.split(/\r?\n/).forEach((roh, i) => {
    const z = roh.trim();
    if (!z || /^spieltag/i.test(z)) return;
    const t = z.split(/;|\t/).map(x => x.trim());
    if (t.length < 6) { fehler.push(`Zeile ${i + 1}: zu wenige Spalten`); return; }
    const [st, datum, zeit, mann, ha, gegner, ortName = ''] = t;
    const dm = datum.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    const zm = (zeit || '').match(/(\d{1,2}):(\d{2})/);
    const mannschaft = /^\d$/.test(mann) ? +mann : +Object.entries(MANNSCHAFTEN).find(([, n]) => n.toLowerCase() === mann.toLowerCase())?.[0];
    const heim = /^h/i.test(ha);
    let anpfiff = null;
    if (dm) anpfiff = berlinZeit(`${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}T${zm ? zm[1] : 0}:${zm ? zm[2] : '00'}`).toISOString();
    const spielort_id = heim ? spielorte.find(o => o.heim)?.id : ortNachName.get(ortName.toLowerCase());
    if (!(+st > 0)) fehler.push(`Zeile ${i + 1}: Spieltag "${st}" ist keine Zahl`);
    if (!dm) fehler.push(`Zeile ${i + 1}: Datum "${datum}" bitte als TT.MM.JJJJ`);
    if (!mannschaft) fehler.push(`Zeile ${i + 1}: Mannschaft "${mann}" unbekannt`);
    if (!spielort_id) fehler.push(`Zeile ${i + 1}: Spielort "${ortName}" nicht in der Spielort-Liste`);
    zeilen.push({ spieltag: +st, anpfiff, mannschaft, heim, gegner, spielort_id: spielort_id ?? null });
  });
  const schon = new Set();
  for (const z of zeilen) {
    const k = importSchluessel(z);
    if (z.anpfiff && schon.has(k)) fehler.push(`${MANNSCHAFTEN[z.mannschaft]}, Spieltag ${z.spieltag}: steht doppelt in der Liste`);
    schon.add(k);
  }
  return { zeilen, fehler };
}
// Ein Spiel ist dasselbe, wenn Saison, Mannschaft und Spieltag gleich sind
const importSchluessel = s => `${s.anpfiff ? saisonVon(s.anpfiff) : ''}|${s.mannschaft}|${s.spieltag}`;
// Vergleicht die Import-Zeilen mit dem vorhandenen Spielplan: neue Spiele, geänderte (mit id, damit Aufstellung, Fahrer und Tipps bleiben) und die Zahl der unveränderten
export function importAbgleich(zeilen, vorhanden) {
  const da = new Map(vorhanden.map(s => [importSchluessel(s), s])), neu = [], anders = []; let gleich = 0;
  for (const z of zeilen) {
    const alt = da.get(importSchluessel(z));
    if (!alt) { neu.push(z); continue; }
    const was = [Date.parse(alt.anpfiff) !== Date.parse(z.anpfiff) && 'Termin', alt.heim !== z.heim && 'Heim/Auswärts', alt.gegner !== z.gegner && 'Gegner', alt.spielort_id !== z.spielort_id && 'Spielort'].filter(Boolean);
    if (was.length) anders.push({ id: alt.id, mannschaft: z.mannschaft, spieltag: z.spieltag, was, werte: { anpfiff: z.anpfiff, heim: z.heim, gegner: z.gegner, spielort_id: z.spielort_id } });
    else gleich++;
  }
  return { neu, anders, gleich };
}

// Verlauf eines Spielers: alle Spiele chronologisch mit laufendem Schnitt (nur gewertete zählen)
export function verlauf(name, ergebnisse) {
  const alle = ergebnisse.filter(e => e.name === name).sort(chrono);
  let summe = 0, n = 0;
  return alle.map(e => {
    if (e.gewertet) { summe += e.ges; n += 1; }
    return { ...e, schnitt: n ? summe / n : null };
  });
}

// ----- Trainingsauswertung: vor der Runde (Vorbereitung), während der Runde, gesamt -----
export const TRAININGSPHASEN = { vor: 'Vor der Runde', waehrend: 'Während der Runde', gesamt: 'Gesamt' };

// umfrage: [{profile_id, datum}], ergebnisse: [{profile_id, datum, ges, volle, abr, fw}], alle aus einer Saison.
// start = Datum des ersten Spiels der Saison (JJJJ-MM-TT) oder null, heute = JJJJ-MM-TT.
// Ein Training zählt, wenn es in der Umfrage stand (ab dem Folgetag) oder ein Ergebnis eingetragen ist. Weichen beide
// Daten innerhalb einer Woche voneinander ab (Ergebnis am falschen Tag eingetragen), bleibt es ein Training.
export function trainingsAuswertung(umfrage, ergebnisse, phase, start, heute) {
  const passt = d => phase === 'gesamt' || (start ? (phase === 'vor' ? d < start : d >= start) : phase === 'vor');
  const woche = d => Math.floor((Date.parse(d + 'T00:00:00Z') / 864e5 + 3) / 7);
  const u = umfrage.filter(x => x.datum < heute && passt(x.datum)), e = ergebnisse.filter(x => passt(x.datum));
  const pro = new Map(), wochen = new Set();
  const hole = id => { if (!pro.has(id)) pro.set(id, { id, wochen: new Map(), erg: [] }); return pro.get(id); };
  const merke = (x, art) => {
    const w = woche(x.datum), m = hole(x.profile_id).wochen; wochen.add(w);
    if (!m.has(w)) m.set(w, { u: new Set(), e: new Set() });
    m.get(w)[art].add(x.datum);
  };
  u.forEach(x => merke(x, 'u'));
  e.forEach(x => { merke(x, 'e'); hole(x.profile_id).erg.push(x); });
  const avg = (l, f) => { const m = l.filter(x => x[f] != null); return m.length ? m.reduce((a, x) => a + x[f], 0) / m.length : null; };
  const spieler = [...pro.values()].map(p => ({
    id: p.id, trainings: [...p.wochen.values()].reduce((a, w) => a + Math.max(w.u.size, w.e.size), 0),
    beteiligung: p.wochen.size / wochen.size, durchgaenge: p.erg.length, wuerfe: p.erg.length * 120,
    volle: avg(p.erg, 'volle'), abr: avg(p.erg, 'abr'), fw: avg(p.erg, 'fw'), ges: avg(p.erg, 'ges'),
    bestes: p.erg.length ? Math.max(...p.erg.map(x => x.ges)) : null,
  })).sort((a, b) => b.trainings - a.trainings || b.durchgaenge - a.durchgaenge || (b.ges ?? 0) - (a.ges ?? 0));
  return { wochen: wochen.size, spieler, teilnahmen: spieler.reduce((a, x) => a + x.trainings, 0),
    durchgaenge: e.length, wuerfe: e.length * 120, schnitt: avg(e, 'ges'), beste: e.slice().sort((a, b) => b.ges - a.ges).slice(0, 5) };
}

// ----- Die Fleißigsten einer Saison: meiste Würfe im Training, meiste Trainings, meiste Spiele -----
// spiele: [{name, mannschaft}] aus allen Spielberichten, Einwechslungen zählen mit. nameVon(profile_id) = „Nachname Vorname“ wie im Spielbericht.
// Gleiche Zahl heißt gleicher Platz, danach geht es mit der übersprungenen Nummer weiter (1, 1, 3).
export function fleissigste({ umfrage, ergebnisse, spiele, nameVon, heute }) {
  const rang = l => { l.sort((a, b) => b.wert - a.wert || a.name.localeCompare(b.name, 'de')); return l.map(x => ({ ...x, platz: l.findIndex(y => y.wert === x.wert) + 1 })); };
  const a = trainingsAuswertung(umfrage, ergebnisse, 'gesamt', null, heute), je = new Map();
  for (const e of spiele) { if (!je.has(e.name)) je.set(e.name, { 1: 0, 2: 0, 3: 0 }); je.get(e.name)[e.mannschaft]++; }
  return { wochen: a.wochen, summe: a.wuerfe,
    wuerfe: rang(a.spieler.filter(x => x.durchgaenge).map(x => ({ name: nameVon(x.id), wert: x.wuerfe, durchgaenge: x.durchgaenge }))),
    trainings: rang(a.spieler.map(x => ({ name: nameVon(x.id), wert: x.trainings }))),
    spiele: rang([...je].map(([name, m]) => ({ name, wert: m[1] + m[2] + m[3], je: m }))) };
}

// Standard-Zeitpunkt der Erinnerung (deutsche Ortszeit, JJJJ-MM-TTTHH:MM), immer 18 Uhr:
// Termin zwei Tage vor „Zusagen bis“, ohne Frist drei Tage vor dem Termin; Arbeitseinsatz am Vorabend
export function erinnerungStandard({ tag, frist = null, einsatz = false }) {
  if (!tag) return null;
  const [basis, tage] = einsatz ? [tag, 1] : frist ? [frist, 2] : [tag, 3];
  return new Date(Date.parse(basis + 'T12:00:00Z') - tage * 864e5).toISOString().slice(0, 10) + 'T18:00';
}

// ----- Einsätze und Festspielen (SKVS-Durchführungsbestimmungen 2026/27, Punkte 2.2, 3.3.2 und 3.4) -----
// Bei neuen Bestimmungen hier und auf der Seite „Regeln kurz erklärt“ (js/app.js) anpassen.
export const REGELN = { saison: '2026/2027', maxSpiele: 22, maxAmTag: 2, stichtag: 12, fest: 4, ausOben: 2, mindestens: 5 };   // 22 Spiele gelten für Staffeln bis 10 Mannschaften
export const FEST_AB_EINSAETZE = Math.floor(REGELN.stichtag / 2) + 1;   // mehr als die Hälfte der Spiele bis zum Stichtag
const tagIn = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(d));

// einsaetze: [{name, mannschaft, spieltag, datum, gewertet, ges}] einer Saison, Einwechslungen zählen mit; spiele: Spielplan dieser Saison.
// Nur Männer 1 spielt in einer Liga mit Festspielregel (ab Landesliga). ab = Montag nach dem Stichtag oder null ohne Termin.
// stand: 'fest' (unter den vier Besten mit genug Einsätzen), 'offen' (kann noch auf genug Einsätze kommen), 'frei'
export function festspielen(einsaetze, spiele) {
  const alle = einsaetze.filter(e => e.mannschaft === 1), bis = alle.filter(e => e.spieltag <= REGELN.stichtag), je = new Map();
  for (const e of bis) { if (!je.has(e.name)) je.set(e.name, []); je.get(e.name).push(e); }
  const spieltag = Math.max(0, ...alle.map(e => e.spieltag)), uebrig = Math.max(0, REGELN.stichtag - spieltag);
  const zeilen = [...je].map(([name, l]) => { const g = l.filter(e => e.gewertet); return { name, einsaetze: l.length, schnitt: g.length ? g.reduce((a, e) => a + e.ges, 0) / g.length : 0 }; })
    .sort((a, b) => b.schnitt - a.schnitt || b.einsaetze - a.einsaetze);
  const fest = new Set(zeilen.filter(z => z.einsaetze >= FEST_AB_EINSAETZE).slice(0, REGELN.fest).map(z => z.name));
  for (const z of zeilen) { z.fehlt = Math.max(0, FEST_AB_EINSAETZE - z.einsaetze); z.stand = fest.has(z.name) ? 'fest' : z.fehlt && z.fehlt <= uebrig ? 'offen' : 'frei'; }
  const s = spiele.find(x => x.mannschaft === 1 && x.spieltag === REGELN.stichtag && x.anpfiff);
  let ab = null;
  if (s) { const d = new Date(tagIn(s.anpfiff) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 8 - (d.getUTCDay() || 7)); ab = d.toISOString().slice(0, 10); }
  return { zeilen, fest, ab, spieltag, endgueltig: !uebrig };
}

// Wer in diesem Spiel nicht mehr spielen darf, weil er sich in Männer 1 festgespielt hat. Vor dem Stichtag und in Männer 1 niemand.
export function festFuer(spiel, einsaetze, spiele) {
  const f = festspielen(einsaetze, spiele), gilt = spiel.mannschaft !== 1 && spiel.anpfiff && f.ab && tagIn(spiel.anpfiff) >= f.ab;
  return { fest: gilt ? f.fest : new Set(), endgueltig: f.endgueltig };
}

// Prüft eine Aufstellung vor dem Speichern und nennt mögliche Verstöße als [{ text, regel }]. Sie sind Hinweise, gespeichert werden kann trotzdem.
// spiel: das Spiel; stamm: Namen auf den Startplätzen; ersatz: Namen der Ersatzspieler; einsaetze und spiele wie oben;
// geplant: [{name, spiel}] aus den Aufstellungen aller Spiele der Saison; nichtAngetreten: Mannschaften, die schon einmal nicht angetreten sind
export function pruefeAufstellung({ spiel, stamm, ersatz = [], einsaetze, spiele, geplant = [], nichtAngetreten = [] }) {
  const leute = [...new Set([...stamm, ...ersatz])], hinweise = [], melde = (text, regel) => hinweise.push({ text, regel });
  const wort = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} und ${l.at(-1)}`, schoen = n => { const [nach, ...vor] = n.split(' '); return `${vor.join(' ')} ${nach}`.trim(); };
  const nenne = l => wort(l.map(schoen)), m = spiel.mannschaft, tag = spiel.anpfiff && tagIn(spiel.anpfiff);
  const key = (a, b) => `${a}|${b}`, gespielt = new Set(einsaetze.map(e => key(e.mannschaft, e.spieltag)));
  // Alle Einsätze außer in diesem Spiel: gespielte aus den Berichten, die übrigen aus den Aufstellungen
  const andere = [...einsaetze.map(e => ({ name: e.name, mannschaft: e.mannschaft, spieltag: e.spieltag })),
    ...geplant.filter(g => !gespielt.has(key(g.spiel.mannschaft, g.spiel.spieltag))).map(g => ({ name: g.name, mannschaft: g.spiel.mannschaft, spieltag: g.spiel.spieltag }))]
    .filter(e => key(e.mannschaft, e.spieltag) !== key(m, spiel.spieltag));
  const spielZu = e => spiele.find(s => s.mannschaft === e.mannschaft && s.spieltag === e.spieltag);

  if (m !== 3 && stamm.length < REGELN.mindestens && (stamm.length || nichtAngetreten.includes(m)))
    melde(`${stamm.length ? `Erst ${stamm.length} Spieler eingetragen, mindestens fünf müssen antreten.` : 'Noch niemand eingetragen.'}${nichtAngetreten.includes(m) ? ` ${MANNSCHAFTEN[m]} ist diese Saison schon einmal nicht angetreten. Beim nächsten Mal oder mit weniger als fünf Spielern wird die Mannschaft ausgeschlossen.` : ''}`, '2.2');

  const voll = leute.filter(n => andere.filter(e => e.name === n).length >= REGELN.maxSpiele);
  if (voll.length) melde(`${nenne(voll)} ${voll.length === 1 ? 'hat' : 'haben'} schon ${REGELN.maxSpiele} Spiele in dieser Saison. Mehr sind nicht erlaubt.`, '3.3.2');

  if (tag) {
    const heute = n => andere.filter(e => e.name === n).map(spielZu).filter(s => s?.anpfiff && tagIn(s.anpfiff) === tag);
    const zuViel = leute.filter(n => heute(n).length >= REGELN.maxAmTag);
    if (zuViel.length) melde(`${nenne(zuViel)} ${zuViel.length === 1 ? 'spielt' : 'spielen'} an diesem Tag schon zweimal. Mehr als 240 Wurf am Tag sind nicht erlaubt.`, '3.3.2');
    // Spieldauer: sechs Spieler rund drei Stunden, vier Spieler rund zwei
    const dauer = s => (s.mannschaft === 3 ? 2 : 3) * 36e5, zeit = s => +new Date(s.anpfiff);
    for (const s of new Set(leute.flatMap(heute))) {
      const [a, b] = zeit(s) <= zeit(spiel) ? [s, spiel] : [spiel, s];
      if (zeit(b) - zeit(a) < dauer(a)) { const wer = leute.filter(n => heute(n).includes(s)); melde(`${nenne(wer)} ${wer.length === 1 ? 'steht' : 'stehen'} am selben Tag auch in ${MANNSCHAFTEN[s.mannschaft]}, die Spiele überschneiden sich.`, '3.3.2'); }
    }
  }

  if (m !== 1 && tag) {
    // Wer in einem der letzten beiden Spiele von Männer 1 dabei war, gilt noch als Spieler von Männer 1
    const oben = andere.filter(e => e.mannschaft === 1).map(e => ({ ...e, spiel: spielZu(e) })).filter(e => e.spiel?.anpfiff && new Date(e.spiel.anpfiff) < new Date(spiel.anpfiff));
    const letzte = [...new Set(oben.map(e => e.spiel))].sort((a, b) => new Date(b.anpfiff) - new Date(a.anpfiff)).slice(0, 2);
    const f = festFuer(spiel, einsaetze, spiele), fest = leute.filter(n => f.fest.has(n));
    if (fest.length) melde(`${nenne(fest)} ${fest.length === 1 ? 'hat' : 'haben'} sich ${f.endgueltig ? '' : 'nach heutigem Stand '}in ${MANNSCHAFTEN[1]} festgespielt und ${fest.length === 1 ? 'darf' : 'dürfen'} nicht mehr in ${MANNSCHAFTEN[m]} spielen.`, '3.4');
    const aus = leute.filter(n => !fest.includes(n) && oben.some(e => e.name === n && letzte.includes(e.spiel)));
    if (m === 2 && aus.length > REGELN.ausOben) melde(`${nenne(aus)} haben zuletzt in ${MANNSCHAFTEN[1]} gespielt. Im nächsten Spiel von ${MANNSCHAFTEN[2]} sind höchstens zwei erlaubt.`, '3.3.2');
    if (m === 3 && aus.length) melde(`${nenne(aus)} ${aus.length === 1 ? 'hat' : 'haben'} zuletzt in ${MANNSCHAFTEN[1]} gespielt. In ${MANNSCHAFTEN[3]} geht das erst nach zwei ausgelassenen Spielen von ${MANNSCHAFTEN[1]} in Folge.`, '3.3.2');
  }
  return hinweise;
}

// Name eines Liedes, wie ihn die Datenbank annimmt: eine Zeile, höchstens 100 Zeichen. Eingefügte Links ergeben nichts
export const liedName = t => String(t ?? '').replace(/https?:\/\/\S+|spotify:\S+/gi, ' ').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, 100).trim();

// ----- Trainingsergebnisse nach Tag und Uhrzeit -----
// Beginn, Ende und Startbahn eines Durchgangs vom Streaming-PC. Bis Fassung 8 meldet er keine Zeiten: dann gilt als ungefähres Ende
// die Meldung selbst, die frühestens 90 Sekunden nach dem letzten Wurf kommt. Kam sie erst an einem anderen Tag, sagt sie nichts
export function durchgangZeit(d) {
  if (d.beginn && d.ende) return { von: new Date(d.beginn), bis: new Date(d.ende), etwa: false, bahn: d.bahn ?? null };
  const am = d.aktualisiert ? new Date(new Date(d.aktualisiert) - 90e3) : null, t = am && berlinTeile(am);
  const passt = t && d.datum === `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
  return { von: null, bis: passt ? am : null, etwa: true, bahn: d.bahn ?? null };
}
const DAUER = 55 * 60e3;   // ungefähr ein Durchgang mit 120 Wurf, nur zum Einordnen, wenn der Beginn fehlt
const anfang = z => z.von ?? (z.bis && new Date(z.bis - DAUER));
export const nachBeginn = (a, b) => (anfang(a) ?? Infinity) - (anfang(b) ?? Infinity) || (a.bahn ?? 9) - (b.bahn ?? 9);
// Ergebnisse je Trainingstag, der neueste zuerst, darin nach Uhrzeit. Reihenfolge der Quellen: gemessene Zeit, sonst die Uhrzeit, für die
// sich die Person angemeldet hat (je Anmeldung ein Ergebnis, ohne die schon gemessenen), sonst keine (stunde und zeit leer, am Ende)
export function trainingstage(ergebnisse, durchgaenge, anmeldungen) {
  const zu = new Map(durchgaenge.filter(d => d.ergebnis_id != null).map(d => [d.ergebnis_id, d])), tage = new Map(), nr = {};
  const frei = {};
  for (const a of [...anmeldungen].sort((x, y) => x.uhrzeit - y.uhrzeit)) (frei[a.profile_id + a.datum] ??= []).push(a.uhrzeit);
  const alle = [...ergebnisse].sort((a, b) => a.id - b.id).map(e => {
    const k = e.profile_id + e.datum, d = zu.get(e.id), zeit = d ? durchgangZeit(d) : null;
    return { e, k, nr: nr[k] = (nr[k] ?? 0) + 1, gelesen: !!d, zeit: zeit?.bis ? zeit : null, stunde: null };
  });
  for (const x of alle.filter(x => x.zeit)) {
    // Beginn kurz vor der vollen Stunde gehört schon zu ihr
    const h = berlinTeile(new Date(+anfang(x.zeit) + 15 * 60e3)).h, l = frei[x.k] ?? [];
    // auch wer später drankommt als angemeldet, hat diese Anmeldung damit verbraucht
    const i = l.includes(h) ? l.indexOf(h) : l.findLastIndex(u => u < h);
    if (i >= 0) l.splice(i, 1);
  }
  for (const x of alle) if (!x.zeit) x.stunde = frei[x.k]?.shift() ?? null;
  for (const x of alle) { if (!tage.has(x.e.datum)) tage.set(x.e.datum, []); tage.get(x.e.datum).push({ ...x, mehrere: nr[x.k] > 1 }); }
  const minute = x => { if (!x.zeit) return x.stunde == null ? Infinity : x.stunde * 60; const t = berlinTeile(anfang(x.zeit)); return t.h * 60 + t.min; };
  return [...tage].sort((a, b) => b[0].localeCompare(a[0])).map(([datum, l]) => ({ datum, bester: Math.max(...l.map(x => x.e.ges)),
    liste: l.sort((a, b) => { const [m, n] = [minute(a), minute(b)]; return (m === n ? 0 : m - n) || (a.zeit?.bahn ?? 9) - (b.zeit?.bahn ?? 9) || a.e.id - b.e.id; }) }));
}

// Von Hand gelöste Kegel ab einem Tag: je Bahn Anzahl und Würfe, dazu alle einzeln, das Neueste zuerst.
// tage: [{ datum, wuerfe: [4 Zahlen], haenger: [{ b, z (Unixzeit), d (Sekunden), n (Wurf), hand, a: 't' Training oder 'w' Wettkampf, s: Spiel }] }]
export function haengerStand(tage, ab) {
  const l = tage.filter(t => t.datum >= ab), liste = l.flatMap(t => t.haenger).sort((a, b) => b.z - a.z).map(h => ({ ...h, am: h.z * 1000 }));
  return { liste, bahnen: [1, 2, 3, 4].map(b => ({ b, anzahl: liste.filter(h => h.b === b).length, wuerfe: l.reduce((s, t) => s + (t.wuerfe[b - 1] ?? 0), 0) })) };
}
// Hänger eines Heimspiels in der Reihenfolge des Spiels. Hat der PC kein Spiel vermerkt, zählen sie, wenn es an dem Tag das einzige Heimspiel war
export const haengerImSpiel = (tag, spielId, heimspiele) => tag.haenger.filter(h => h.a === 'w' && (h.s === spielId || h.s == null && heimspiele === 1)).sort((a, b) => a.z - b.z);

// ----- Training im Video -----
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
// So viele Sekunden früher anfangen: Die Wurfzahl springt erst um, wenn die Kegel gefallen sind
const VIDEO_DAVOR = 20;
// Adresse bei YouTube; mit sek (Uhrzeit in Sekunden) im passenden Video an der Stelle, null, wenn es da kein Video gab
export function videoLink(videos, sek = null) {
  const s = v => new Date(v) / 1000, v = sek == null ? videos[0] : videos.filter(v => s(v.beginn) <= sek && (!v.ende || sek < s(v.ende))).sort((a, b) => s(b.beginn) - s(a.beginn))[0];
  if (!v || !VIDEO.test(v.id)) return null;
  return `https://www.youtube.com/watch?v=${v.id}${sek == null ? '' : `&t=${Math.max(0, Math.floor(sek - s(v.beginn) - VIDEO_DAVOR))}s`}`;
}
// Das laufende Video von heute; elf Stunden sind die Grenze des Streaming-PCs
export const videoLive = (videos, heute, jetzt = Date.now()) => videos.findLast(v => !v.ende && v.datum === heute && jetzt - new Date(v.beginn) < 11 * 3600e3) ?? null;

// ----- Eingaben in deutscher Zeit, auch wenn das Gerät auf eine andere Zeitzone gestellt ist -----
const BERLIN_TEILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const berlinFeld = t => Object.fromEntries(BERLIN_TEILE.formatToParts(new Date(t)).map(x => [x.type, x.value]));
// „2027-01-09T14:00“ (Feld für Datum und Uhrzeit) als deutsche Zeit lesen; ohne Uhrzeit 0 Uhr
export function berlinZeit(text) {
  const m = String(text ?? '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{1,2}):(\d{2}))?/);
  if (!m) return new Date(NaN);
  const wand = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  const versatz = t => { const p = berlinFeld(t); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - t; };
  return new Date(wand - versatz(wand - versatz(wand)));   // zweimal, damit es auch am Tag der Zeitumstellung stimmt
}
// Zeitpunkt -> Wert für ein Feld mit Datum und Uhrzeit, in deutscher Zeit
export function berlinInput(d) {
  if (!d) return '';
  const p = berlinFeld(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// Meldungen von Supabase beim Anmelden, Registrieren und beim neuen Passwort auf Deutsch
const ANMELDEFEHLER = {
  invalid_credentials: 'E-Mail oder Passwort stimmt nicht. Bitte prüfe beides.',
  email_not_confirmed: 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Mail.',
  user_already_exists: 'Mit dieser E-Mail-Adresse gibt es schon ein Konto. Bitte melde dich an.',
  email_exists: 'Mit dieser E-Mail-Adresse gibt es schon ein Konto. Bitte melde dich an.',
  email_address_invalid: 'Diese E-Mail-Adresse ist ungültig. Bitte prüfe sie.',
  weak_password: 'Das Passwort ist zu einfach. Bitte wähle ein längeres.',
  same_password: 'Das ist dein bisheriges Passwort. Bitte wähle ein anderes.',
  signup_disabled: 'Neue Konten sind gerade nicht möglich. Bitte melde dich beim Vorstand.',
  user_banned: 'Dieses Konto ist gesperrt. Bitte melde dich beim Vorstand.',
  over_request_rate_limit: 'Zu viele Versuche. Bitte warte ein paar Minuten.',
  over_email_send_rate_limit: 'Zu viele Versuche. Bitte warte eine Stunde oder melde dich beim Vorstand.',
};
export function anmeldeFehler(e) {
  if (ANMELDEFEHLER[e?.code]) return ANMELDEFEHLER[e.code];
  if (e?.status === 429) return ANMELDEFEHLER.over_request_rate_limit;
  if (e?.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e?.message ?? '')) return 'Keine Verbindung. Bitte prüfe dein Internet und versuche es noch einmal.';
  return `Das hat nicht geklappt. Bitte versuche es noch einmal oder melde dich beim Vorstand. (${e?.code ?? e?.message ?? 'unbekannt'})`;
}
