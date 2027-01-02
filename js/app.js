import { createClient } from './supabase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, TURNSTILE_KEY, VAPID_PUBLIC_KEY, VEREIN, KONTAKT_MAIL, HOMEPAGE_URL, STREAM_URL, SHOP_URL, TREFF_HEIM, TREFF_AUSW } from './config.js?v=222';
import { anmeldeFehler, MANNSCHAFTEN, UHRZEITEN, MAX_PRO_UHRZEIT, GELD, setzeRegeln, geldRegel, geldAm, trainingstag, umfrageOffen, abfahrt, ankunft,
         schnittliste, punkteListe, ligaRangliste, spielerDesSpieltags, spieltagsSieger, bahnSaetze, bahnWerte, gegnerVorschau, ZIELE, zielStand, fahrgeld, kasseStand, rundeVon, RUNDEN, parseSpielplanCsv, importAbgleich, saisonVon, berlinZeit, berlinInput, verlauf, TRAININGSPHASEN, trainingsAuswertung, fleissigste, erinnerungStandard, REGELN, FEST_AB_EINSAETZE, festspielen, festFuer, pruefeAufstellung, liedName, durchgangZeit, nachBeginn, trainingstage, haengerStand, haengerImSpiel, videoLink, videoLive, saisonwechsel } from './logic.js?v=222';
import { parseSpielbericht, mannschaftAusTeamname } from './spielbericht.js?v=222';
import { parseLigaTabelle } from './ligatabelle.js?v=222';
import { parseLigaliste } from './ligaliste.js?v=222';
import { hilfeFuer } from './hilfe.js?v=222';
import { ersatzAdresse, istNetzfehler, VORRAT_ALLE } from './netz.js?v=222';
import { anstehendeFeste, jahreImVerein, naechstesDatum, tageBis, JUBILAEEN, jubilare, offeneEhrungen } from './feste.js?v=222';
const alterVon = geb => jahreImVerein(geb);
import { MIN_SPIELE, ohneLaufende, platziere, saisonAusErgebnissen, saisonListe, saisons as histSaisons, spielerSaisons, spielerNamen, bestenliste, neunerListe } from './historie.js?v=222';
import { LIGA_VON, spielerZahl, clubAusGegner, modellAusLiga, modellAusErgebnissen, bewerte, simuliere, besteAufstellung, unbekannterGegner } from './taktik.js?v=222';
import { imFenster, tickerFenster, meldeFenster, handDurchgaenge, imStream, liesTicker, mitNamen, plaetze, holzText, punkteText, abstandText, marke, aktivMarke, liesTraining, werteHtml, duelleHtml, spielverlauf, verlaufText, verlaufHtml, kmhText, TOLERANZ } from './liveticker.js?v=222';
import { NORDRACH, pokalImFenster, liesPokal, platzText, punkteKegel, pokalAbstand, rangHtml, durchgaengeHtml, pokalKopfHtml, gegnerVon, gegnerHtml, teamText, rundeText, ligaMannschaften, ligaVon, neueProbe } from './pokal.js?v=222';
import { ausSicht, neueste, bilanz, gegnerVon as duellGegner, offenMit, standText, duellRang } from './duell.js?v=222';
import { werte, tempo, raeumt, prozent, komma, GASSEN } from './wurfauswertung.js?v=222';
import { captcha, istCaptchaFehler } from './captcha.js?v=222';
import { symbol, symboleAn, gegnerLogo, zu, ab, rz, standBalken, seitenkopf, kegelBild, restBild, gasseBild } from './design.js?v=222';
import { belegung, konflikte, pruefeAnfrage, minuten, blatt, bahnText, uhr, plusTage, plusMonate, BAHNEN, MONATE_VORAUS } from './bahn.js?v=222';
import { NEUES, neuste, seit, kurzfassung, fuerStart, heuteDran } from './neues.js?v=222';
import { pdf, bild, ueberschrift, absatz, kennzahlen, angaben, tabelle, namensliste, aufstellung, spielPdf, wurflisteWahl, platz, KASTEN } from './pdf.js?v=222';
import { jeWoche, vergleich, WOCHEN } from './verlauf.js?v=222';
import { teilBild } from './teilbild.js?v=222';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ----- Schnellstart: erste Anzeige aus den zuletzt geladenen Daten dieses Geräts -----
// Der Service Worker legt gelesene Daten in diesem Cache ab (Name muss zu DATEN in sw.js passen).
// Solange SCHNELL.an gilt, kommen Abfragen nur von dort; fehlt etwas, wird normal geladen.
const DATEN_CACHE = 'skc-daten-2', NICHT_DA = 'nicht im Gerätespeicher';
const SCHNELL = { an: false };
// Ohne Netz kommen Abfragen ebenfalls von dort (Auswahl der Antwort in js/netz.js). Nicht über sb.auth gehen: Ist die Anmeldung
// abgelaufen, versucht Supabase bis zu 30 Sekunden lang, sie zu erneuern, und jede Seite würde so lange warten.
const KEIN_NETZ = 'Kein Netz. Das wurde nicht gespeichert.', LANGSAM = 6000;
let aeltester = null, letzterStand = null;   // ältester gespeicherter Stand auf der offenen Seite; Stand der letzten Abfrage
const ohneNetz = () => navigator.onLine === false;
{ const normal = sb.rest.fetch;
  const ausSpeicher = async url => {
    const lager = await caches.open(DATEN_CACHE), genau = await lager.match(url, { ignoreVary: true });
    if (genau) return genau;
    const ersatz = ersatzAdresse(url, (await lager.keys()).map(k => k.url));
    return ersatz ? lager.match(ersatz, { ignoreVary: true }) : undefined;
  };
  sb.rest.fetch = async (url, opt) => {
    url = String(url);
    const lesen = (opt?.method ?? 'GET') === 'GET';
    if (SCHNELL.an && lesen) { const r = await ausSpeicher(url); if (!r) throw new Error(NICHT_DA); return r; }
    if (!lesen) { if (ohneNetz()) throw new Error(KEIN_NETZ); return normal(url, opt); }
    const gespeichert = async () => { const r = await ausSpeicher(url).catch(() => null); if (r) zeigeStand(r.headers.get('x-skc-stand')); return r; };
    if (ohneNetz()) { const r = await gespeichert(); if (!r) throw new Error(NICHT_DA); return r; }
    const netz = normal(url, opt); netz.catch(() => {});
    // Liefert der Service Worker den alten Stand, meldet er das über zeigeStand
    try { const r = await Promise.race([netz, new Promise((_, nein) => setTimeout(() => nein(new Error('langsam')), LANGSAM))]); letzterStand = r.headers.get('x-skc-stand') ?? new Date().toISOString(); return r; }
    catch { return await gespeichert() ?? netz; }
  }; }

// ----- Fehlerprotokoll: Abstürze landen (ohne persönliche Inhalte) in der Tabelle fehler_log -----
const FEHLER_GEMELDET = new Set();
function fehlerMelden(meldung, stack = '') {
  try {
    if (S?.ansicht) return;
    const m = String(meldung ?? '').slice(0, 300);
    if (!m || FEHLER_GEMELDET.has(m) || FEHLER_GEMELDET.size >= 5) return;   // je Sitzung höchstens 5, keine Doppelten
    if (istNetzfehler(m) || /Ansicht gewechselt|ResizeObserver|Script error\.?$|AbortError|Load failed|Failed to fetch|NetworkError/i.test(m)) return; // harmlos bzw. nur Funkloch
    FEHLER_GEMELDET.add(m);
    const v = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) ?? [])[1] ?? '';
    sb.from('fehler_log').insert({ meldung: m, stack: String(stack ?? '').slice(0, 1500), seite: `${S?.tab ?? ''}${S?.sub?.profil ? '/' + S.sub.profil : ''}`,
      version: v, geraet: navigator.userAgent.slice(0, 200), profile_id: S?.ich?.id ?? null }).then(() => {}, () => {});
  } catch { /* Fehler beim Melden ignorieren */ }
}
window.addEventListener('error', e => fehlerMelden(e.message, e.error?.stack));
window.addEventListener('unhandledrejection', e => fehlerMelden(e.reason?.message ?? e.reason, e.reason?.stack));

const geraetKurz = ua => /iPhone|iPad/.test(ua ?? '') ? 'iPhone/iPad' : /Android/.test(ua ?? '') ? 'Android' : /Windows/.test(ua ?? '') ? 'Windows' : /Mac/.test(ua ?? '') ? 'Mac' : 'sonstiges';

// ----- Zwischenspeicher für große, selten geänderte Abfragen -----
// Jeder Eintrag merkt sich, aus welchen Tabellen er stammt. Schreibt die App in eine dieser Tabellen,
// wird er sofort verworfen; sonst gilt er höchstens ttl Millisekunden (Änderungen anderer Mitglieder).
const ZWISCHEN = new Map();
async function zwischen(schluessel, tabellen, laden, ttl = 120000) {
  const e = ZWISCHEN.get(schluessel);
  if (e && Date.now() - e.zeit < ttl) return e.wert;
  const p = laden();
  ZWISCHEN.set(schluessel, { zeit: Date.now(), tabellen, wert: p });
  try { return await p; } catch (err) { ZWISCHEN.delete(schluessel); throw err; }
}
const zwischenWeg = tabelle => { for (const [k, e] of ZWISCHEN) if (!tabelle || e.tabellen.includes(tabelle)) ZWISCHEN.delete(k); };
{ const from = sb.from.bind(sb);
  sb.from = t => { const q = from(t);
    for (const m of ['insert', 'update', 'upsert', 'delete']) { const o = q[m].bind(q); q[m] = (...a) => { if (S.ansicht) return gesperrt(); zwischenWeg(t); return o(...a); }; }
    return q; };
  // Ansicht als Mitglied (Admin): nichts speichern, keine schreibenden Funktionen, keine Pushs
  const rpc = sb.rpc.bind(sb); sb.rpc = (n, ...a) => S.ansicht && !['tipp_sieger', 'bahn_kalender'].includes(n) ? gesperrt() : rpc(n, ...a); }
const NUR_ANSICHT = 'Nur Ansicht: Es wird nichts gespeichert.';
function gesperrt() {   // verhält sich wie eine Abfrage, die mit einer Meldung endet
  const p = new Proxy(() => p, { get: (_, k) => k === 'then' ? (ja, nein) => Promise.resolve({ data: null, error: { message: NUR_ANSICHT } }).then(ja, nein) : () => p });
  return p;
}
const funktion = (n, o) => S.ansicht ? Promise.resolve({ data: null, error: { message: NUR_ANSICHT } }) : sb.functions.invoke(n, o);
const S = { session: null, ich: null, mitglieder: [], tab: 'news', sub: {}, cache: {}, entwurf: null, sieger: new Map(), update: false, ansicht: null, echt: null, banner: null, vorab: null, geladen: 0 };

// ---------- Darstellung (hell/dunkel) ----------
const THEMA_KEY = 'skc-thema';
const themaWahl = () => { try { return localStorage.getItem(THEMA_KEY) || 'auto'; } catch { return 'auto'; } };
function wendeThemaAn() {
  const w = themaWahl();
  const dunkel = w === 'dunkel' || (w === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.thema = dunkel ? 'dunkel' : 'hell';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dunkel ? '#050f24' : '#0a1f44');
}
// Schriftgröße pro Gerät: normal, groß, sehr groß
const SCHRIFT_KEY = 'skc-schrift';
const schriftWahl = () => { try { return localStorage.getItem(SCHRIFT_KEY) || 'normal'; } catch { return 'normal'; } };
const schriftGefragt = () => { try { return !!localStorage.getItem(SCHRIFT_KEY); } catch { return true; } };
const setzeSchrift = w => { try { localStorage.setItem(SCHRIFT_KEY, w); } catch { /* privat */ } wendeSchriftAn(); };
const SCHRIFTEN = [['normal', 'Normal'], ['gross', 'Groß'], ['sehrgross', 'Sehr groß']];
const wendeSchriftAn = () => { document.documentElement.dataset.schrift = schriftWahl(); };
wendeSchriftAn();
wendeThemaAn();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', wendeThemaAn);

// ---------- Hinweis auf neue Version ----------
const VERSION = new URL(import.meta.url).searchParams.get('v');
// Sanftes Scrollen nur, wenn das Gerät nicht „Bewegung reduzieren“ eingestellt hat
const SANFT = matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
// Die laufende App kennt nur ihre eigenen Änderungen: S.neues ist der Changelog der neuen Version, frisch vom Server
const updateHtml = () => { if (!S.update) return '';
  const text = S.neues ? kurzfassung(seit(+VERSION, S.neues)) : '';
  return `<div class="updatebanner" id="updateBanner"><p><b>${text ? `Version ${neuste(S.neues)} ist da` : 'Neue Version verfügbar'}</b>${text ? `Neu: ${esc(text)}` : ''}</p>
    <div>${text ? '<button type="button" class="zweit" id="updateNeues">Was ist neu?</button>' : ''}<button type="button" id="updateKnopf">Jetzt aktualisieren</button></div></div>`; };
function bindeUpdate() {
  const k = document.getElementById('updateKnopf'), n = document.getElementById('updateNeues');
  if (k) k.onclick = () => location.reload();
  if (n) n.onclick = () => geheZu('profil', { profil: 'neues' });
}
let updateLaeuft = false;
async function pruefeUpdate() {
  if (!VERSION || S.update || updateLaeuft) return;
  updateLaeuft = true;
  try {
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
    const t = await (await fetch('./index.html?pruef=' + Date.now(), { cache: 'no-store' })).text();
    const m = t.match(/app\.js\?v=(\d+)/);
    if (m && m[1] !== VERSION) {
      S.neues = await import(`./neues.js?v=${m[1]}`).then(x => x.NEUES, () => null);   // ohne Changelog steht nur „Neue Version verfügbar“ da
      S.update = true;
      const h = document.querySelector('#app header');
      if (h && !document.getElementById('updateBanner')) { h.insertAdjacentHTML('beforebegin', updateHtml()); bindeUpdate(); }
    }
  } catch { /* offline */ } finally { updateLaeuft = false; }
}
// Bis zu welcher Version der Changelog auf diesem Gerät schon angesehen wurde
const NEUES_KEY = 'skc-neues';
// Höchstens einmal am Tag (Wunsch vom 02.01.2027): Beim ersten Öffnen steht der Hinweis da und bleibt, bis die App neu startet; danach erst wieder am nächsten Tag, mit allem, was bis dahin dazukam
const NEUES_TAG_KEY = 'skc-neues-tag';
function neuesHeute() {
  const heute = heuteIso(); let zuletzt = null;
  try { zuletzt = localStorage.getItem(NEUES_TAG_KEY); } catch { /* privat */ }
  if (!heuteDran(zuletzt, S.neuesTag, heute)) return false;
  S.neuesTag = heute; try { localStorage.setItem(NEUES_TAG_KEY, heute); } catch { /* privat */ }
  return true;
}
const neuesGesehen = () => { try { return +localStorage.getItem(NEUES_KEY) || null; } catch { return +VERSION; } };
const neuesZeile = () => {
  const l = VERSION && !S.ansicht ? fuerStart(neuesGesehen(), +VERSION, heuteIso()) : [];
  if (l.length && !neuesHeute()) return '';
  return l.length ? ab('', rz('Neu in der App', { sym: 'stern', unter: esc(kurzfassung(l)), ziel: zu('profil', { profil: 'neues' }) })) : '';
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; pruefeUpdate(); zwischenWeg(); if (S.ich?.freigegeben) { nutzungMelden(); ladeEinstellungen().then(zeigeHinweis).catch(() => {}); } });
setInterval(pruefeUpdate, 30 * 60e3);

// ---------- Helfer ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Ämter: alle außer Kassenprüfer haben Verwaltungsrechte, Aufstellung nur Vorstände und Sportwarte.
// rolle 'vorstand' ist Altbestand, bis ein Amt vergeben ist.
const AEMTER = { vorstand1: '1. Vorstand', vorstand2: '2. Vorstand', sportwart1: '1. Sportwart', sportwart2: '2. Sportwart',
  kassierer: 'Kassierer', schriftfuehrer: 'Schriftführer', eventmanager: 'Eventmanager', kassenpruefer1: '1. Kassenprüfer', kassenpruefer2: '2. Kassenprüfer', paechter: 'Pächter Kegelstüble' };
// „Pächter“ ist kein Vereinsamt: gibt keine Rechte im Verein, nur die Pflege des Kegelstüble für die Homepage
const istPaechter = p => !!p && (p.amt === 'paechter' || !!p.paechter);
const hatAmt = (p, liste) => !!p && (p.admin || p.rolle === 'vorstand' || liste.includes(p.amt));
const AEMTER_V = ['vorstand1', 'vorstand2', 'sportwart1', 'sportwart2', 'kassierer', 'schriftfuehrer', 'eventmanager'];
const vorstand = () => hatAmt(S.ich, AEMTER_V);
// Alle Beträge (Fehlwurf-Geld, Fahrgeld, Bezahlt-Haken) sehen nur Amtsträger inkl. Kassenprüfer und Admin
const kassenSicht = () => vorstand() || hatAmt(S.ich, ['kassenpruefer1', 'kassenpruefer2']);
const sportleitung = () => hatAmt(S.ich, ['vorstand1', 'vorstand2', 'sportwart1', 'sportwart2']);
const darfAemter = () => hatAmt(S.ich, ['vorstand1', 'vorstand2']);
// weibliche Amtsbezeichnungen (Geschlecht pflegt der Vorstand bei „Im Verein“)
const AEMTER_W = { ...AEMTER, sportwart1: '1. Sportwartin', sportwart2: '2. Sportwartin', kassierer: 'Kassiererin', schriftfuehrer: 'Schriftführerin', eventmanager: 'Eventmanagerin', kassenpruefer1: '1. Kassenprüferin', kassenpruefer2: '2. Kassenprüferin', paechter: 'Pächterin Kegelstüble' };
const amtName = (amt, p) => (p?.geschlecht === 'w' ? AEMTER_W : AEMTER)[amt];
const amtText = p => [p.amt ? amtName(p.amt, p) : p.rolle === 'vorstand' ? 'Vorstand (Amt noch offen)' : '', p.admin ? 'Admin' : ''].filter(Boolean).join(', ');
const name = p => p ? `${p.vorname} ${p.nachname}`.trim() : '?';
const person = id => S.mitglieder.find(m => m.id === id);
// Pokal für Tippspiel-Sieger früherer Saisons
const pokal = id => { const l = S.sieger.get(id); return l?.length ? ` <span class="pokal" title="Tippspiel-Sieger ${l.join(', ')}">🏆${l.length > 1 ? '×' + l.length : ''}</span>` : ''; };
const nameP = id => esc(name(person(id))) + pokal(id);
// Treffpunkte und Links: Vorgaben aus config.js, der Admin kann sie unter Vorstand → Admin ändern
const ORTE_VORGABE = { heim: TREFF_HEIM, auswaerts: TREFF_AUSW, stream: STREAM_URL, shop: SHOP_URL };
let ORTE = { ...ORTE_VORGABE };
const setzeOrte = w => { ORTE = Object.fromEntries(Object.entries(ORTE_VORGABE).map(([k, v]) => [k, String(w?.[k] ?? '').trim() || v])); };
const kurzDatum = d => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
const teamBadge = m => `<span class="team t${m}">${MANNSCHAFTEN[m]}</span>`;
const TZ = { timeZone: 'Europe/Berlin' };
const fDatum = d => d ? new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–';
const fZeit = d => d ? new Date(d).toLocaleTimeString('de-DE', { ...TZ, hour: '2-digit', minute: '2-digit' }) : '–';
const fTag = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' });
const n2 = x => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euro = x => `${n2(x)} €`;
const zahl1 = x => x == null ? '–' : Number(x).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const lokalInput = berlinInput;   // Felder mit Datum und Uhrzeit zeigen und lesen deutsche Zeit, auch auf einem Gerät im Ausland

// art: true = Fehler (rot), 'ok' = große grüne Bestätigung nach dem Speichern, sonst kleiner Hinweis unten
function toast(text, art = false) {
  if (art === true && (istNetzfehler(text) || ohneNetz() && /nicht (gespeichert|hochgeladen) werden|Speichern hat nicht/.test(text))) text = KEIN_NETZ;
  document.querySelectorAll('.toast.ok').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast' + (art === true ? ' fehler' : art === 'ok' ? ' ok' : ''); t.textContent = text;
  if (art === 'ok') t.onclick = () => t.remove();
  document.body.append(t); setTimeout(() => t.remove(), art === 'ok' ? 2200 : 3500);
}
async function pruef(res, ok) {
  const { error, data } = await res;
  if (error) { if (!error.message?.includes(NICHT_DA)) toast(error.message, true); throw error; }
  if (ok) toast(ok, 'ok');
  return data;
}
// Der Server liefert höchstens 1000 Zeilen je Abfrage: Tabellen, die über die Jahre wachsen, seitenweise ganz laden.
// bau: erzeugt die Abfrage neu, mit eindeutiger Reihenfolge, sonst können zwischen den Seiten Zeilen fehlen
async function alleZeilen(bau, seite = 1000) {
  const alle = [];
  for (let ab = 0; ; ab += seite) {
    const teil = await pruef(bau().range(ab, ab + seite - 1));
    alle.push(...teil); if (teil.length < seite) return alle;
  }
}
// kat: Kategorie, die jeder unter Verein → Einstellungen → Push-Nachrichten abschalten kann (ohne kat geht die Nachricht immer raus)
const PUSH_KATEGORIEN = [['training', 'Trainingsumfrage am Sonntag'], ['training_ergebnis', 'Erinnerung, das Trainingsergebnis einzutragen'], ['wuerfe', 'Deine Würfe nach dem Durchgang'], ['duell', 'Trainings-Duelle: Anfragen und Ergebnisse'], ['erinnerung', 'Erinnerung am Vortag eines Spiels'], ['rueckmeldung', 'Erinnerung zum Zu-/Absagen (Montag)'],
  ['news', 'Nachrichten und Abstimmungen'], ['ergebnisse', 'Ergebnisse und Bestleistungen'], ['termine', 'Vereinstermine'], ['geburtstag', 'Geburtstage und Jubiläen'], ['stau', 'Stau-Hinweis vor Auswärtsfahrten'], ['kegelstueble', 'Neues aus dem Kegelstüble'], ['aufgaben', 'Erinnerung an fällige Aufgaben (nur Vorstandschaft)']];
// Push-Arten, die der Admin im Admin-Tab vereinsweit abschalten kann (einstellungen.push_aus)
const PUSH_ARTEN = [
  ['Automatisch', [['training', 'Trainingsumfrage (Sonntag 12 Uhr)'], ['training_ergebnis', 'Trainingsergebnis eintragen (1 Stunde nach Trainingsbeginn)'], ['wuerfe', 'Würfe nach dem Durchgang (Training und Heimspiel)'], ['duell', 'Trainings-Duelle (Anfrage, Zusage, Ergebnis)'], ['erinnerung', 'Erinnerung am Vortag eines Spiels'], ['rueckmeldung', 'Montags-Erinnerung zum Zu-/Absagen'],
    ['spieltag', 'Spieltags-Ansage um 7 Uhr (Wetter, Fahrzeit)'], ['stau', 'Stau-Hinweis vor Auswärtsfahrten'], ['geburtstag', 'Geburtstage und Jubiläen'], ['aufgaben', 'Erinnerung an fällige Aufgaben'],
    ['termin_erinnerung', 'Erinnerung an Termine ohne Antwort und an Arbeitseinsätze']]],
  ['Vom Vorstand ausgelöst', [['aufstellung', 'Aufstellung an die Eingeteilten'], ['spielaenderung', 'Geändertes Spiel an die Mannschaft'], ['news', 'Nachrichten und Abstimmungen'], ['termine', 'Vereinstermine'],
    ['ergebnisse', 'Ergebnisse und Wochenend-Rückblick'], ['bestleistung', 'Bestleistungen'], ['arbeitseinsatz', 'Einteilung zum Arbeitseinsatz'],
    ['fehlwurf', 'Erinnerung an offenes Fehlwurf-Geld'], ['aufgabe_neu', 'Neue Aufgabe an die Vorstandschaft'], ['bahn_erledigt', 'Bahnmeldung erledigt (an den Melder)']]],
  ['Von Mitgliedern ausgelöst', [['absage', 'Absage-Alarm an Vorstand und Sportwarte'], ['notiz', 'Notiz eines Aufgestellten'], ['bahnmeldung', 'Problem an der Bahn gemeldet'], ['kegelstueble', 'Neues aus dem Kegelstüble (Pächterin)'],
    ['registrierung', 'Neue Registrierung an den Vorstand']]],
];
async function pushSchalterHtml() {
  if (!S.ich.admin) return '';
  const aus = new Set((await sb.from('einstellungen').select('wert').eq('schluessel', 'push_aus').maybeSingle()).data?.wert ?? []);
  return `<div class="karte" id="pushSchalter">
    <p class="klein">Abgeschaltete Arten verschickt die App an niemanden mehr, egal was der Einzelne in seinen Einstellungen gewählt hat. Der Test-Push geht immer.</p>
    ${PUSH_ARTEN.map(([g, l]) => `<h3 class="abstand">${g}</h3>${l.map(([k, t]) => `<div class="pushzeile"><label class="check"><input type="checkbox" data-pushart="${k}" ${aus.has(k) ? '' : 'checked'}> ${t}</label>${PUSH_MANUELL.includes(k) ? `<button type="button" class="btn zweit klein" data-pushjetzt="${k}">Jetzt senden</button>` : ''}</div>`).join('')}`).join('')}
    <p class="klein">„Jetzt senden“ löst die automatische Nachricht sofort aus, mit dem Inhalt, den sie zur geplanten Zeit hätte, auch wenn sie oben abgeschaltet ist. Trainingsumfrage: für den nächsten Dienstag; Erinnerung: Spiele von morgen; Spieltags-Ansage: Spiele von heute.</p></div>`;
}
const PUSH_MANUELL = ['training', 'erinnerung', 'rueckmeldung', 'spieltag', 'geburtstag', 'aufgaben'];
function bindePushSchalter() {
  document.querySelectorAll('[data-pushjetzt]').forEach(b => b.onclick = async () => {
    const name = PUSH_ARTEN.flatMap(([, l]) => l).find(([k]) => k === b.dataset.pushjetzt)[1];
    if (!confirm(`„${name}“ jetzt an alle Empfänger senden?`)) return;
    b.disabled = true; b.textContent = 'Wird gesendet …';
    const { data, error } = await funktion('push', { body: { typ: b.dataset.pushjetzt, jetzt: true } });
    // Anzahl gesendeter Nachrichten aus der (je nach Art verschachtelten) Antwort zusammenzählen
    const zaehle = o => !o || typeof o !== 'object' ? 0 : (typeof o.gesendet === 'number' ? o.gesendet : 0) + Object.values(o).reduce((a, v) => a + (typeof v === 'object' ? zaehle(v) : 0), 0);
    if (error || data?.fehler) toast('Fehler: ' + (data?.fehler ?? error.message), true);
    else { const n = zaehle(data); toast(n ? `Gesendet an ${n} ${n === 1 ? 'Gerät' : 'Geräte'}` : data?.kein_spieltag ? 'Kein Spieltag in den nächsten 7 Tagen' : 'Keine Empfänger für diese Nachricht (z. B. kein Spiel, niemand fällig)', !n); }
    b.disabled = false; b.textContent = 'Jetzt senden';
  });
  document.querySelectorAll('[data-pushart]').forEach(c => c.onchange = async () => {
    const aus = [...document.querySelectorAll('[data-pushart]')].filter(x => !x.checked).map(x => x.dataset.pushart);
    await pruef(sb.from('einstellungen').upsert({ schluessel: 'push_aus', wert: aus, geaendert: new Date().toISOString(), geaendert_von: S.ich.id }), c.checked ? 'Eingeschaltet' : 'Abgeschaltet');
  });
}
// art: Push-Art (PUSH_ARTEN)
async function sendePush(titel, text, url = '/', an = null, kat = null, art = null) {
  const { error } = await funktion('push', { body: { titel, text, url, an, kat, art } });
  if (error) toast('Push konnte nicht gesendet werden: ' + error.message, true);
}
async function ladeMitglieder() {
  const [leute, geb] = await Promise.all([pruef(sb.from('profiles').select('*').order('nachname')), pruef(sb.from('geburtstage').select('*'))]);
  const g = new Map((geb ?? []).map(x => [x.profile_id, x])), ich = S.session?.user?.id;
  // m.geb: der Eintrag, soweit man ihn lesen darf (eigener, freigegebene, als Vorstand alle)
  // m.geburtstag: nur für Anzeigen an alle, also eigener oder mit Einwilligung
  for (const m of leute ?? []) { m.geb = g.get(m.id) ?? null; m.geburtstag = m.geb && (m.geb.sichtbar || m.id === ich) ? m.geb.datum : null; }
  S.mitglieder = leute ?? [];
}
// Geburtstag speichern oder löschen; sichtbar/gefragt kann nur das Mitglied selbst setzen (Datenbank-Trigger)
async function gebSpeichern(pid, datum, extra = {}, ok = 'Geburtstag gespeichert') {
  if (!datum) return pruef(sb.from('geburtstage').delete().eq('profile_id', pid), ok);
  return pruef(sb.from('geburtstage').upsert({ profile_id: pid, datum, ...extra }, { onConflict: 'profile_id' }), ok);
}
const eigenerGeb = () => S.mitglieder.find(m => m.id === S.ich?.id)?.geb ?? null;
const aktiv = () => S.mitglieder.filter(m => m.freigegeben);
// Für Aufstellung, Fahrer und Einsätze: freigeschaltete Mitglieder und Spieler ohne App-Konto
const waehlbar = () => S.mitglieder.filter(m => m.freigegeben || !m.konto)
  .sort((a, b) => (a.nachname + a.vorname).localeCompare(b.nachname + b.vorname, 'de'));
// Für Aufstellung, Zu-/Absagen, Fahrer und Taktik: ohne passive Mitglieder
const spielend = () => waehlbar().filter(m => m.rolle !== 'passiv');
const ROLLEN = { spieler: 'Aktiv', passiv: 'Passiv', vorstand: 'Aktiv' };
const ZEICHEN = { ja: '✅ ', nein: '❌ ' };
// Rückmeldungen: alle Aktiven sind eingeplant, solange sie nicht (mit Grund) abgesagt haben
const standardZusage = m => !!m && m.rolle !== 'passiv';
// Absage nur für einen Tag (nur_tag, JJJJ-MM-TT): für Spiele an anderen Tagen gilt man als eingeplant
const statusAm = (row, tag) => row?.status === 'nein' && row.nur_tag && tag && row.nur_tag !== tag ? 'ja' : row?.status;
// Spieltage (Kalendertage, deutsche Zeit) der Spiele eines Spieltags, sortiert
const spieltagDaten = (spiele, saison, st) => [...new Set(spiele.filter(s => s.anpfiff && s.spieltag === st && saisonVon(s.anpfiff) === saison).map(s => berlinIso(s.anpfiff)))].sort();
const tagKurz = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('de-DE', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.,', '');
function rueckMitStandard(liste, tag = null) {
  const r = new Map(liste.map(x => [x.profile_id, statusAm(x, tag)]));
  for (const m of spielend()) if (!r.has(m.id) && standardZusage(m)) r.set(m.id, 'ja');
  return r;
}
// Aufstellung, Fahrer, Spielberichte, Schnittlisten und Arbeitseinsätze in einem Schritt speichern (Datenbank-Funktion): entweder ganz oder gar nicht, der alte Stand bleibt sonst
async function inEinemSchritt(name_, werte, tabelle, was) {
  const { error } = await sb.rpc(name_, werte);
  if (error) { toast(/fetch|network|load failed/i.test(error.message) ? `Kein Netz: ${was} nicht gespeichert. Der bisherige Stand bleibt, bitte nochmal speichern.` : error.message, true); return false; }
  zwischenWeg(tabelle); return true;
}
// Absage nur mit Grund (Datenbank-Funktion absage_melden); der Grund ist nur für den Betroffenen und Vorstände/Sportwarte sichtbar
async function absagen(saison, spieltag, pid, grund, tag = null, alarmTag = null) {
  const { error } = await sb.rpc('absage_melden', { saison_: saison, spieltag_: spieltag, pid, grund_: grund, tag_: tag || null });
  if (error) { toast(error.message, true); return false; }
  zwischenWeg('verfuegbarkeit');
  // Absage-Alarm: die Push-Funktion prüft selbst, ob er schon aufgestellt war
  funktion('push', { body: { typ: 'absage', saison, spieltag, profile_id: pid, ...(alarmTag ? { tag: alarmTag } : {}) } }).catch(() => {});
  toast(tag ? `Für ${wochentag(isoTag(tag))} abgesagt` : 'Abgesagt', 'ok'); return true;
}
// Absage für andere (nur Vorstände und Sportwarte, auf der Seite „Spieltag“); bei mehr als einem Spieltag wählt man den Tag
const absageFormHtml = (key, wer, tage = []) => `<form class="absageform" data-absage="${key}">${tage.length > 1 ? `<p>An welchem Tag kann ${esc(wer)} nicht?</p>
  <div class="tagwahl">${[...tage.map(t => [t, tagKurz(t)]), ['', 'Beide']].map(([w, t]) => `<label><input type="radio" name="tag" value="${w}" required><span>${t}</span></label>`).join('')}</div>` : ''}<label>Grund für die Absage von ${esc(wer)}<input name="grund" required minlength="2" maxlength="120" placeholder="z. B. Arbeit, Urlaub, privat"></label>
  <p class="klein">Bitte keine Angaben zur Gesundheit, „privat“ oder „verhindert“ reicht.</p>
  <div class="knopfzeile"><button type="button" class="btn zweit" data-absagezu>Abbrechen</button><button class="btn rot">Absagen</button></div></form>`;
function bindeAbsageForm(nachher) {
  document.querySelectorAll('form.absageform').forEach(f => { f.onsubmit = async e => {
    e.preventDefault(); const [sa, st, pid] = f.dataset.absage.split('|');
    if (await absagen(sa, +st, pid, f.elements.grund.value, f.elements.tag?.value || null)) { S.sub.absageFuer = null; nachher(); }
  }; });
  document.querySelectorAll('[data-absagezu]').forEach(b => b.onclick = () => { S.sub.absageFuer = null; nachher(); });
}
// Eigene Absage: „Wann kannst du nicht?“ (Tag, Grund, roter Knopf). S.sub.absageTag: „Saison|Spieltag“, S.sub.absageVon: Seite davor
const GRUENDE = ['Arbeit', 'Urlaub', 'Privat'];
async function absageSeite() {
  const [saison, st_] = String(S.sub.absageTag ?? '').split('|'), st = +st_, von = S.sub.absageVon === 'spiele' ? 'spiele' : 'news';
  const [{ spiele: alle }, row, grund] = await Promise.all([ladeSpiele(),
    pruef(sb.from('verfuegbarkeit').select('*').eq('saison', saison).eq('spieltag', st || 0).eq('profile_id', S.ich.id).maybeSingle()),
    sb.from('absage_gruende').select('grund').eq('saison', saison).eq('spieltag', st || 0).eq('profile_id', S.ich.id).maybeSingle().then(r => r.data?.grund ?? '')]);
  const sp = alle.filter(s => s.anpfiff && s.spieltag === st && saisonVon(s.anpfiff) === saison).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff));
  const tage = spieltagDaten(sp, saison, st), zurueck = von === 'spiele' ? { aufst: 'spieltag', spiel: null } : {};
  if (!tage.length) return geheZu(von);
  const weg = row?.status === 'nein' ? row.nur_tag && tage.length > 1 ? row.nur_tag : 'alle' : null;
  const wt = t => wochentag(isoTag(t)), we = tage.every(t => [6, 0].includes(isoTag(t).getUTCDay())), beide = we ? 'Das ganze Wochenende' : 'Alle Spieltage';
  const zeitTeam = t => sp.filter(s => berlinIso(s.anpfiff) === t).map(s => `${fZeit(s.anpfiff)} ${MANNSCHAFTEN[s.mannschaft]}`).join(', ');
  const anzahl = { 2: 'beide Spiele', 3: 'alle drei Spiele' }[sp.length] ?? `alle ${sp.length} Spiele`;
  let wahl = tage.length === 1 ? 'alle' : weg ?? (tage.includes(S.sub.absageWahl) ? S.sub.absageWahl : null), warum = GRUENDE.includes(grund) ? grund : '';
  const tag = (id, titel, unter) => `<label class="wahlz"><input type="radio" name="tag" value="${id}" ${wahl === id ? 'checked' : ''}><span class="t"><b>${titel}</b><small>${unter}</small></span></label>`;
  zeigeFuer('absage')(`${seitenkopf('Wann kannst du nicht?', 'Abbrechen', von, zurueck)}
    <section class="ab wahl">${tage.length > 1 ? tage.map(t => tag(t, `${wt(t)}, ${tagMonat(isoTag(t))}`, zeitTeam(t))).join('') + tag('alle', beide, anzahl)
      : `<div class="wahlz"><span class="t"><b>${wt(tage[0])}, ${tagMonat(isoTag(tage[0]))}</b><small>${zeitTeam(tage[0])}</small></span></div>`}</section>
    <section class="ab warum"><h2>Warum?</h2><p class="hinw">Das sehen nur Vorstände und Sportwarte. Bitte nichts zur Gesundheit schreiben.</p>
      <div class="gruende">${GRUENDE.map(g => `<button type="button" data-grund="${g}" aria-pressed="${g === warum}">${g}</button>`).join('')}</div>
      <input type="text" id="grundText" maxlength="120" placeholder="Anderer Grund" aria-label="Anderer Grund" value="${esc(warum ? '' : grund)}">
      <button type="button" class="btn rot voll" id="absagen">Absagen</button>
      ${weg ? `<button type="button" class="link mittig" data-doch="${saison}|${st}">${tage.length > 1 ? 'Ich kann doch an beiden Tagen' : 'Ich kann doch'}</button>` : ''}
      <button type="button" class="link mittig" ${zu('profil', { profil: 'abwesenheit' })}>Länger weg? Urlaub eintragen</button></section>`);
  const text = $('#grundText'), knopf = $('#absagen');
  const neu = () => {
    document.querySelectorAll('[data-grund]').forEach(b => b.setAttribute('aria-pressed', b.dataset.grund === warum));
    knopf.textContent = !wahl ? 'Absagen' : wahl === 'alle' ? (tage.length > 1 ? `${we ? 'Wochenende' : 'Alle Tage'} absagen` : `${wt(tage[0])} absagen`) : `${wt(wahl)} absagen`;
  };
  document.querySelectorAll('[name=tag]').forEach(r => r.onchange = () => { wahl = r.value; neu(); });
  document.querySelectorAll('[data-grund]').forEach(b => b.onclick = () => { warum = b.dataset.grund; text.value = ''; neu(); });
  text.oninput = () => { if (text.value.trim()) { warum = ''; neu(); } };
  bindeDoch(() => geheZu(von, zurueck));
  knopf.onclick = async () => {
    const g = warum || text.value.trim();
    if (!wahl) return toast('Bitte wählen, an welchem Tag du nicht kannst.', true);
    if (g.length < 2) return toast('Bitte einen Grund wählen oder eintragen.', true);
    knopf.disabled = true;
    // Absage-Alarm nur für den neuen Tag: War ein Tag schon abgesagt und jetzt sind es beide, zählt der andere
    const tag = wahl === 'alle' ? null : wahl, alarm = tag ?? (weg && weg !== 'alle' ? tage.find(t => t !== weg) : null);
    if (await absagen(saison, st, S.ich.id, g, tag, tage.length > 1 ? alarm : null)) return geheZu(von, zurueck);
    knopf.disabled = false;
  };
  neu();
}
const personOptionen = (sel, leer = '– frei –', rueck = null, leute = spielend()) =>
  `<option value="">${leer}</option>` + leute.map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${rueck ? (ZEICHEN[rueck.get(m.id)] ?? '❔ ') : ''}${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('');

// PDF-Knopf: zeigt Ladezustand und fängt Fehler ab
const pdfKnopf = id => `<button type="button" class="btn zweit voll" id="${id}">Als PDF</button>`;
function bindePdf(id, erstellen) {
  const k = document.getElementById(id); if (!k) return;
  k.onclick = async () => {
    k.disabled = true; const t = k.innerHTML; k.textContent = 'PDF wird erstellt …';
    try { await erstellen(); } catch (e) { console.error(e); toast('PDF fehlgeschlagen: ' + e.message, true); }
    k.disabled = false; k.innerHTML = t;
  };
}
// Spalte „Bezahlt“ in den Kassenlisten: Datum des Hakens, sonst ein Kästchen zum Abhaken auf Papier
const kassenHaken = (status, wer, summe) => {
  const k = status.get(wer), { offen } = kasseStand(summe, k);
  return !k ? KASTEN : offen ? `Rest ${euro(offen)}` : new Date(k.erledigt_am).toLocaleDateString('de-DE', { ...TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
};
const pdfZahl = x => Number(x).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const APP_LINK = 'https://skc-nordrach.github.io/';
const TEILEN_TEXT = `Die App vom ${VEREIN}: Aufstellung, Schnittliste, Training und News.`;
const dateiDatum = () => heuteIso();
const dateiName = t => t.replace(/[^\wäöüÄÖÜß-]+/g, '_'), saisonZeile = s => `Saison ${s.replace('/20', '/')}`;

// ---------- Start / Login ----------
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  const q = new URLSearchParams(location.search), tab = q.get('tab'), sub = q.get('sub');
  if (tab) S.tab = tab;
  const subKey = { training: 'training', schnitt: 'schnitt', kasse: 'kasse', einsatz: 'termine', vorstand: 'vorstand', kegelstueble: 'ks' }[tab];
  if (sub && subKey) S.sub[subKey] = sub;
  if (tab === 'profil' && q.get('seite')) S.sub.profil = q.get('seite');
  // Ohne Netz lässt sich eine abgelaufene Anmeldung nicht erneuern: dann mit der gespeicherten weiter, gelesen wird nur aus dem Gerätespeicher
  const alteSitzung = gespeicherteSitzung(), weiter = { data: { session: alteSitzung } };
  const sitzung = ohneNetz() && alteSitzung ? weiter : Promise.race([sb.auth.getSession(), ...(alteSitzung ? [new Promise(ja => setTimeout(ja, LANGSAM, weiter))] : [])]);
  const [schnell, { data, error }] = await Promise.all([zeigeSchnell(), sitzung]);
  S.session = data.session ?? (error?.name === 'AuthRetryableFetchError' ? alteSitzung : null);
  sb.auth.onAuthStateChange((ev, session) => {
    S.session = session;
    if (ev === 'PASSWORD_RECOVERY') return zeigePasswortNeu();
    if (ev === 'SIGNED_OUT') {   // zwischengespeicherte Daten gehören zum Konto
      S.ich = null; zwischenWeg();
      navigator.serviceWorker?.controller?.postMessage('daten-leeren'); globalThis.caches?.delete(DATEN_CACHE).catch(() => {}); try { localStorage.removeItem(VORRAT_KEY); } catch { /* egal */ }
      return starteApp();
    }
    // Supabase meldet SIGNED_IN auch jedes Mal, wenn die App wieder in den Vordergrund kommt: dann nur leise auffrischen
    const gleich = !!session && S.ich?.id === session.user.id || !!S.ansicht;
    if (gleich && (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED')) { if (Date.now() - S.geladen > 30000) starteApp(true); }
    else if (ev === 'SIGNED_IN') starteApp();
  });
  starteApp(schnell);
}
function gespeicherteSitzung() {
  try { const s = JSON.parse(localStorage.getItem(sb.auth.storageKey)); return s?.user?.id ? s : null; } catch { return null; }
}
// ----- Vorrat: Was unterwegs und in der Halle wichtig ist, liegt immer auf dem Gerät -----
// Ruft höchstens alle paar Stunden im Hintergrund dieselben Abfragen ab wie die Seiten selbst; der Service Worker legt die Antworten ab.
// Neue Abfrage auf Spieltag, Spiel, Ergebnisse, Tabelle, Schnittliste, Training oder Termine: hier mit aufnehmen, sonst fehlt die Seite ohne Netz.
const VORRAT_KEY = 'skc-vorrat';
async function vorratLaden() {
  if (ohneNetz() || S.ansicht || !S.ich?.freigegeben || !navigator.serviceWorker?.controller) return;
  // Jede neue Version lädt neu, weil mit ihr auch die gespeicherten Vereinslogos wegfallen
  try { const [v, zeit] = (localStorage.getItem(VORRAT_KEY) ?? '').split('|'); if (v === String(VERSION) && Date.now() - zeit < VORRAT_ALLE) return; } catch { return; }
  const regel = trainingstag(), naechste = isoPlus(regel, 7), id = S.ich.id;
  try {
    const { spiele } = await ladeSpiele(), saison = saisonVon(), jetzt = Date.now();
    const sp = spiele.filter(s => inSaison(s.anpfiff, saison)), tage = [...new Set(sp.filter(s => new Date(s.anpfiff) > jetzt - 864e5).sort((a, b) => a.anpfiff.localeCompare(b.anpfiff)).map(s => s.spieltag))].slice(0, 2);
    for (const gruppe of [   // nacheinander, damit die offene Seite nicht warten muss
      () => tage.map(st => ladeSpieltag(saison, st, spieleAm(sp, st).map(x => x.id))),
      () => [ladeBerKurz(), ladeErgGewertet(), ladeForm(), ladeGvTabellen(saison), ladeLigaSpieler(saison), ladeLieder(), ladePokale()],
      () => [...ladeTermine(regel), ladeVereinstermine(), ladeArbeitseinsaetze(), ...ladeNaechstes(), ladeKsNeues()],
      () => [ladeTraining(regel, id), ladeTraining(naechste, id), ladeTrainingStart(naechste), ladeTrainingTag(naechste), ladeMeinTraining(naechste), bahnmeldungenHtml(), ladeFleiss(), wurfOffene()],
      () => [ladeErgebnisse(), ladeSaisonTage(), ladeTabellen(saison), ...[1, 2, 3].map(ladeVerlauf), ladeBerichte(), ladeBestwerte(), ladeHistorie()],
    ]) await Promise.all(gruppe().flat());
    await Promise.all([...new Set(sp.map(s => gegnerLogo(s.gegner)).filter(Boolean))].map(u => fetch(u)));
    localStorage.setItem(VORRAT_KEY, `${VERSION}|${Date.now()}`);
  } catch { /* beim nächsten Öffnen wieder */ }
}
// Netz wieder da: Seite frisch zeigen, außer jemand füllt gerade etwas aus. Netz weg: Hinweis gleich zeigen
addEventListener('online', () => { document.body.classList.remove('ohnenetz'); if (!S.ich?.freigegeben || !$('#inhalt')) return; zwischenWeg(); if (inBearbeitung()) $('#standbanner')?.remove(); else render(); vorratLaden(); });
addEventListener('offline', () => { if (S.ich?.freigegeben) zeigeOhneNetz(); });
// Startseite sofort aus dem Gerätespeicher zeigen; true, wenn das geklappt hat
async function zeigeSchnell() {
  if (S.tab !== 'news' || location.hash.includes('access_token')) return false;
  try {
    const u = JSON.parse(localStorage.getItem(sb.auth.storageKey))?.user;
    if (!u?.id || u.user_metadata?.pw_neu) return false;
    SCHNELL.an = true;
    const { data } = await ladeProfil(u.id);
    if (!data?.freigegeben) return false;
    const [vorab] = await Promise.all([ladeStart(u.id), ladeMitglieder(), ladeSieger(), ladeEinstellungen()]);
    S.ich = S.echt = data; S.vorab = vorab;
    await render();
    return true;
  } catch { S.ich = S.echt = null; return false; }
  finally { SCHNELL.an = false; S.vorab = null; zwischenWeg(); }
}
const ladeProfil = id => sb.from('profiles').select('*').eq('id', id).single();

// leise: Die App ist schon zu sehen, nur die Daten werden aufgefrischt (ohne „Lädt …“)
async function starteApp(leise = false) {
  leise = leise === true;   // wird auch direkt als Klick-Funktion benutzt
  if (!S.session) return zeigeLogin();
  S.geladen = Date.now();
  const id = S.session.user.id, tab = S.tab;
  // Alles gleichzeitig laden statt nacheinander
  const vorab = tab === 'news' && !S.ansicht ? ladeStart(id) : null;
  vorab?.catch(() => {});
  const rest = Promise.all([ladeMitglieder(), ladeSieger(), ladeEinstellungen()]);
  rest.catch(() => {});
  const { data, error } = await ladeProfil(id);
  if (leise && !data) return;   // Funkloch: Anzeige stehen lassen
  if (!data && error?.code !== 'PGRST116') return zeigeKeinNetz();   // PGRST116: Profil gibt es nicht, alles andere ist ein Ladefehler
  const rechte = p => [p?.admin, p?.rolle, p?.amt, p?.freigegeben, p?.paechter].join('|'), vorher = rechte(S.echt);
  S.ich = data; S.echt = data;
  if (S.session.user.user_metadata?.pw_neu && data) return zeigePasswortNeu('Der Admin hat dein Passwort zurückgesetzt. Wähle jetzt ein eigenes.');
  if (!S.ich?.freigegeben && istPaechter(S.ich)) return zeigePaechter();   // Zugang nur fürs Kegelstüble, sieht nichts vom Verein
  if (!S.ich?.freigegeben) {
    // Vorstand per Push informieren; die Funktion verhindert Wiederholungen
    funktion('push', { body: { typ: 'registrierung' } }).catch(() => {});
    return zeigeWarten();
  }
  try { await rest; } catch (e) { if (leise) return; throw e; }
  if (S.ansicht) S.ich = ansichtPerson(S.ansicht);   // Sitzung wurde erneuert, Ansicht beibehalten
  nutzungMelden();
  if (S.tab === tab) S.vorab = vorab;
  if (!leise || vorher !== rechte(data)) render();
  else if (S.tab === tab && !inBearbeitung()) { zeigeHinweis(); if (tab === 'news') news({ leise: true }).catch(() => {}); else zeigeAnsicht(); }
  else S.vorab = null;
  pruefeUpdate(); setTimeout(vorratLaden, 4000);
  const einfuehrung = () => { if (!S.ich.einfuehrung_gesehen) zeigeEinfuehrung(); };
  if (!S.ansicht && !schriftGefragt()) frageSchrift(einfuehrung);
  else if (!S.ich.einfuehrung_gesehen && !S.ansicht) zeigeEinfuehrung();
  else if (!S.ansicht && eigenerGeb() && !eigenerGeb().gefragt) frageGeburtstag();
}
// Schriftgröße einmal je Gerät fragen: gleich beim ersten Start, danach unter Verein → Einstellungen → Schrift und Farben
function frageSchrift(danach = () => {}) {
  if (document.querySelector('.einfuehrung')) return;
  const el = document.createElement('div'); el.className = 'einfuehrung';
  el.innerHTML = `<div class="einf-karte"><h2>Wie groß soll die Schrift sein?</h2>
    <div class="schriftfrage">${SCHRIFTEN.map(([id, t]) => `<button type="button" data-schriftfrage="${id}" class="${schriftWahl() === id ? 'an' : ''}">${t}<span>Training am Dienstag</span></button>`).join('')}</div>
    <p class="klein grau">Später änderbar unter Verein → Einstellungen.</p>
    <button class="btn voll" id="schriftFertig">Weiter</button></div>`;
  document.body.appendChild(el);
  el.querySelectorAll('[data-schriftfrage]').forEach(b => b.onclick = () => {
    setzeSchrift(b.dataset.schriftfrage); el.querySelectorAll('[data-schriftfrage]').forEach(x => x.classList.toggle('an', x === b));
  });
  $('#schriftFertig').onclick = () => { setzeSchrift(schriftWahl()); el.remove(); danach(); };
}
// Einmal fragen, ob andere den schon eingetragenen Geburtstag sehen dürfen
function frageGeburtstag() {
  if (document.querySelector('.einfuehrung')) return;
  const g = eigenerGeb(), el = document.createElement('div'); el.className = 'einfuehrung';
  el.innerHTML = `<div class="einf-karte"><div class="einf-ic">🎂</div><h2>Dein Geburtstag</h2>
    <p>In der App ist dein Geburtstag eingetragen (${tTMJ(g.datum)}). Dürfen die anderen Mitglieder ihn mit Alter sehen und dir per App gratulieren?</p>
    <p class="klein grau">Ohne Zustimmung sehen ihn nur du und der Vorstand. Ändern kannst du das jederzeit unter Verein → Einstellungen → Meine Daten.</p>
    <div class="knopfzeile"><button class="btn zweit" data-gebja="0">Nein, nur Vorstand</button><button class="btn" data-gebja="1">Ja, zeigen</button></div></div>`;
  document.body.appendChild(el);
  el.querySelectorAll('[data-gebja]').forEach(b => b.onclick = async () => {
    const ja = b.dataset.gebja === '1'; el.remove();
    await gebSpeichern(S.ich.id, g.datum, { sichtbar: ja, gefragt: true }, ja ? 'Dein Geburtstag ist jetzt für alle sichtbar' : 'Dein Geburtstag bleibt beim Vorstand');
    await ladeMitglieder(); if (!inBearbeitung()) render();
  });
}
// Hat jemand auf der Seite gerade etwas angefangen? Dann nicht neu zeichnen.
let beruehrt = false;
for (const ev of ['input', 'change']) document.addEventListener(ev, e => { if (e.target.closest?.('#inhalt')) beruehrt = true; }, true);
const inBearbeitung = () => beruehrt || !!document.activeElement?.closest?.('#inhalt input, #inhalt textarea, #inhalt select')
  || !!document.querySelector('#inhalt .vpanel:not([hidden]), #inhalt details.mehr[open]');
// Vereinsweite Einstellungen des Admins: Regeln (Beträge, Trainingszeiten) und Hinweisbanner
async function ladeEinstellungen() {
  const { data } = await sb.from('einstellungen').select('schluessel, wert, geaendert').in('schluessel', ['regeln', 'banner', 'orte']);
  if (!data) return;
  setzeRegeln(data.find(e => e.schluessel === 'regeln')?.wert);
  setzeOrte(data.find(e => e.schluessel === 'orte')?.wert);
  const b = data.find(e => e.schluessel === 'banner');
  S.banner = b?.wert?.text ? { ...b.wert, id: b.geaendert } : null;
}
// Letzter Aufruf mit Version, höchstens einmal pro Stunde (nur der Admin sieht das, Hinweis steht unter „Einstellungen“)
let nutzungZuletzt = 0;
function nutzungMelden() {
  if (S.ansicht || !S.ich?.freigegeben || Date.now() - nutzungZuletzt < 3600e3) return;
  nutzungZuletzt = Date.now();
  sb.rpc('nutzung_melden', { version_: VERSION ?? '', geraet_: geraetKurz(navigator.userAgent) }).then(() => {}, () => {});
}
const BANNER_KEY = 'skc-banner-weg';
function hinweisHtml() {
  const b = S.banner; if (!b || (b.bis && new Date(b.bis) < new Date())) return '';
  try { if (localStorage.getItem(BANNER_KEY) === b.id) return ''; } catch { /* privat */ }
  return `<div class="hinweisbanner ${b.art === 'wichtig' ? 'wichtig' : ''}" id="hinweisBanner"><span>${b.art === 'wichtig' ? '⚠️' : 'ℹ️'} ${esc(b.text)}</span><button id="hinweisWeg" aria-label="Hinweis ausblenden">×</button></div>`;
}
function zeigeHinweis() {
  document.getElementById('hinweisBanner')?.remove();
  const ziel = document.getElementById('inhalt'); if (!ziel) return;
  ziel.insertAdjacentHTML('beforebegin', hinweisHtml());
  const k = document.getElementById('hinweisWeg');
  if (k) k.onclick = () => { try { localStorage.setItem(BANNER_KEY, S.banner.id); } catch { /* privat */ } document.getElementById('hinweisBanner').remove(); };
}
// Ansicht als Mitglied: „person:<id>“ oder „amt:<schlüssel>“, „spieler“, „passiv“
function ansichtPerson(a) {
  if (a.startsWith('person:')) { const p = person(a.slice(7)); if (p) return { ...p, einfuehrung_gesehen: true }; }
  return { ...S.echt, admin: false, einfuehrung_gesehen: true, rolle: a === 'passiv' ? 'passiv' : 'spieler', amt: a.startsWith('amt:') ? a.slice(4) : null };
}
const ansichtName = a => a.startsWith('person:') ? name(person(a.slice(7))) : a.startsWith('amt:') ? AEMTER[a.slice(4)] : a === 'passiv' ? 'passives Mitglied' : 'normaler Spieler';
function setzeAnsicht(a) {
  S.ansicht = a; S.ich = a ? ansichtPerson(a) : S.echt; S.sub = a ? {} : { admin: 'ansicht' }; S.tab = a ? 'news' : 'admin'; zwischenWeg(); render();
}
// Kurze Einführung beim ersten Öffnen nach der Freischaltung
const EINFUEHRUNG = () => [
  ['👋', 'Willkommen beim SKC Nordrach!', 'Hier findest du alles rund um Spiele, Training und Verein. Vier kurze Hinweise, dann geht es los.'],
  ['🏠', 'Start', 'Ganz oben steht dein nächstes Spiel. Kannst du nicht, tippst du im Balken darunter auf „Ich kann nicht“. Darunter steht, was noch eine Antwort von dir braucht.'],
  ['🎳', 'Training', 'Ab Sonntag 12 Uhr trägst du dich für Dienstag ein, auf der Startseite oder unter „Training“. Die Plätze je Uhrzeit sind begrenzt.'],
  ['👥', 'Verein', 'Unter „Verein“ findest du Termine, dein Konto, Mitglieder und die Einstellungen. Bist du im Urlaub, trag es dort unter „Urlaub und Abwesenheit“ ein, dann bist du automatisch abgesagt.'],
  ['🔔', 'Push einschalten', 'Damit du nichts verpasst: Schalte die Benachrichtigungen ein. Welche du bekommst, kannst du unter Verein → Einstellungen einzeln wählen.'],
];
function zeigeEinfuehrung(schritt = 0) {
  document.querySelector('.einfuehrung')?.remove();
  const schritte = EINFUEHRUNG(), [ic, titel, text] = schritte[schritt], letzter = schritt === schritte.length - 1;
  const el = document.createElement('div'); el.className = 'einfuehrung';
  el.innerHTML = `<div class="einf-karte"><div class="einf-ic">${ic}</div><h2>${titel}</h2><p>${text}</p>
    <div class="einf-punkte">${schritte.map((_, i) => `<i class="${i === schritt ? 'an' : ''}"></i>`).join('')}</div>
    <div class="knopfzeile">${letzter ? '<button class="btn zweit" id="einfFertig">Später</button><button class="btn" id="einfPush">Push einschalten</button>'
      : '<button class="btn zweit" id="einfFertig">Überspringen</button><button class="btn" id="einfWeiter">Weiter</button>'}</div></div>`;
  document.body.appendChild(el);
  const fertig = async () => { el.remove(); S.ich.einfuehrung_gesehen = true; await sb.from('profiles').update({ einfuehrung_gesehen: true }).eq('id', S.ich.id); };
  $('#einfWeiter')?.addEventListener('click', () => zeigeEinfuehrung(schritt + 1));
  $('#einfFertig').onclick = fertig;
  $('#einfPush')?.addEventListener('click', async () => { await fertig(); S.tab = 'profil'; S.sub.profil = 'push'; render(); });
}
async function ladeSieger() {
  const { data } = await sb.rpc('tipp_sieger', {}, { get: true });   // GET, damit der Service Worker es zwischenspeichert
  S.sieger = new Map();
  for (const r of data ?? []) { if (!S.sieger.has(r.profile_id)) S.sieger.set(r.profile_id, []); S.sieger.get(r.profile_id).push(r.saison); }
}

let pruefung = null;   // Sicherheitsprüfung der gerade gezeigten Anmeldeseite
function zeigeLogin(modus = 'login') {
  pruefung?.weg(); pruefung = null;
  // Passwort vergessen: ohne Mailversand nur Hinweis, an wen man sich wendet (Zurücksetzen macht der Admin)
  const formular = modus === 'vergessen' ? `
    <div class="karte vergessen"><div class="vg-ic">🔑</div><h2>Passwort vergessen?</h2>
      <p>Kein Problem. Melde dich beim <b>Vorstand</b> oder per E-Mail an <a href="mailto:${KONTAKT_MAIL}">${KONTAKT_MAIL}</a>.</p>
      <p>Du bekommst ein <b>Startpasswort</b>. Damit meldest du dich an und wählst danach in der App ein eigenes.</p>
      <button class="btn voll" type="button" data-modus="login">Zurück zur Anmeldung</button></div>` : `
    <form id="loginForm" class="karte">
      ${modus === 'registrieren' ? `
        <div class="namenshinweis">Bitte den Namen <b>genau so</b> schreiben, wie er im Spielbericht steht.<br>Beispiel: Vorname <b>Peter</b>, Nachname <b>Becker</b>.</div>
        <label>Vorname<input name="vorname" required autocomplete="given-name"></label>
        <label>Nachname<input name="nachname" required autocomplete="family-name"></label>` : ''}
      <label>E-Mail<input name="email" type="email" required autocomplete="email"></label>
      <label class="pwfeld">Passwort<input name="pw" type="password" minlength="8" required autocomplete="${modus === 'login' ? 'current-password' : 'new-password'}"><button type="button" class="pwzeigen" aria-label="Passwort anzeigen">👁 Anzeigen</button></label>
      ${modus === 'registrieren' ? `<p class="klein pwtipp">Mindestens 8 Zeichen. <b>Tipp:</b> Passwort auf einen Zettel schreiben und gut aufheben.</p>
        <p class="klein">Welche Daten die App speichert und wer sie sieht, steht in den <a href="datenschutz.html">Datenschutzhinweisen</a>.</p>` : ''}
      <div class="pruefung"></div>
      <p class="pruefhinweis" role="alert" hidden>Die Sicherheitsprüfung hat nicht geklappt. Bitte prüfe dein Internet und versuche es noch einmal. Klappt es weiter nicht, melde dich beim <b>Vorstand</b>.</p>
      <button class="btn voll">${modus === 'login' ? 'Anmelden' : 'Konto erstellen'}</button>
    </form>`;
  $('#app').innerHTML = `
  <div class="login">
    <img src="icons/icon-192.png" alt="" class="logo">
    <h1>${esc(VEREIN)}</h1>
    ${formular}
    ${modus === 'login' ? `<p class="loginlinks"><a href="#" data-modus="registrieren">Neues Konto anlegen</a><a href="#" data-modus="vergessen">Passwort vergessen?</a></p>`
      : modus === 'registrieren' ? `<p class="klein"><a href="#" data-modus="login">Zurück zur Anmeldung</a></p>` : ''}
    <p class="klein"><a href="datenschutz.html">Datenschutzhinweise</a></p>
  </div>`;
  document.querySelectorAll('[data-modus]').forEach(a => a.onclick = e => { e.preventDefault(); zeigeLogin(a.dataset.modus); });
  document.querySelectorAll('.pwzeigen').forEach(b => b.onclick = () => {
    const i = b.previousElementSibling, zu = i.type === 'password';
    i.type = zu ? 'text' : 'password'; b.textContent = zu ? 'Verbergen' : '👁 Anzeigen';
    b.setAttribute('aria-label', zu ? 'Passwort verbergen' : 'Passwort anzeigen');
  });
  if (modus === 'vergessen') return;
  const form = $('#loginForm'), knopf = form.querySelector('.btn.voll'), hinweis = form.querySelector('.pruefhinweis'), knopfText = knopf.textContent;
  const p = pruefung = captcha(form.querySelector('.pruefung'), { schluessel: TURNSTILE_KEY, dunkel: document.documentElement.dataset.thema === 'dunkel' });
  form.onsubmit = async e => {
    e.preventDefault();
    if (knopf.disabled) return;
    const f = Object.fromEntries(new FormData(form));
    knopf.disabled = true; knopf.textContent = 'Einen Moment …'; hinweis.hidden = true;
    let text = knopfText;
    try {
      const { token: captchaToken, haken } = await p.hole();
      if (!form.isConnected) return;
      if (haken) return toast('Bitte setze zuerst den Haken über dem Knopf.', true);
      const { data, error } = modus === 'login'
        ? await sb.auth.signInWithPassword({ email: f.email, password: f.pw, options: { captchaToken } })
        : await sb.auth.signUp({ email: f.email, password: f.pw,
          options: { captchaToken, data: { vorname: f.vorname.trim(), nachname: f.nachname.trim() }, emailRedirectTo: location.origin + location.pathname } });
      if (error) {
        p.neu();
        if (istCaptchaFehler(error)) { hinweis.hidden = false; text = 'Noch einmal versuchen'; }
        else toast(anmeldeFehler(error), true);
      } else if (!data.session) { p.neu(); toast('Bitte bestätige deine E-Mail-Adresse über den Link in der Mail.'); }
    } finally { knopf.disabled = false; knopf.textContent = text; }
  };
}

function zeigePasswortNeu(hinweis = '') {
  $('#app').innerHTML = `<div class="login"><h1>Neues Passwort</h1>
    <form id="pwForm" class="karte">${hinweis ? `<p>${esc(hinweis)}</p>` : ''}<label>Neues Passwort (mindestens 8 Zeichen)<input name="pw" type="password" minlength="8" required autocomplete="new-password"></label>
    <button class="btn">Speichern</button></form></div>`;
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    const { data: u, error } = await sb.auth.updateUser({ password: new FormData(e.target).get('pw'), data: { pw_neu: false } });
    if (error) return toast(anmeldeFehler(error), true);
    toast('Passwort geändert', 'ok');
    if (u?.user && S.session) S.session = { ...S.session, user: u.user };
    starteApp();
  };
}

function zeigeKeinNetz() {
  $('#app').innerHTML = `<div class="login"><h1>${esc(VEREIN)}</h1>
    <div class="karte"><p>Die App konnte deine Daten nicht laden.</p>
    <p>Bitte prüfe deine Internetverbindung und versuche es noch einmal.</p>
    <button class="btn" id="neu">Nochmal versuchen</button></div></div>`;
  $('#neu').onclick = starteApp;
}
function zeigeWarten() {
  $('#app').innerHTML = `<div class="login"><h1>${esc(VEREIN)}</h1>
    <div class="karte"><p>Hallo ${esc(S.ich?.vorname || '')}, dein Konto ist angelegt.</p>
    <p>Ein Vorstandsmitglied muss dich noch freischalten, der Vorstand wurde benachrichtigt. Danach siehst du hier alle Bereiche.</p>
    <button class="btn" id="neu">Nochmal prüfen</button>
    <button class="btn zweit" id="raus">Abmelden</button></div></div>`;
  $('#neu').onclick = starteApp;
  $('#raus').onclick = abmelden;
}

// Zugang „Pächter“: kein Mitglied, sieht die Bahnbelegung und pflegt die Angaben des Kegelstüble für die Homepage
function zeigePaechter() {
  $('#app').innerHTML = `<div class="paechter"><div class="login" style="padding-bottom:0"><h1>Kegelstüble</h1><p>Angemeldet als ${esc(name(S.ich))}.</p></div>
    <div id="inhalt"><div class="umschalter"><button type="button" data-ksteil="anfragen">Anfragen</button><button type="button" data-ksteil="bahn">Bahnbelegung</button><button type="button" data-ksteil="seite">Homepage</button></div><div id="ksPflege"></div><div class="karte"><button class="btn zweit voll" id="raus">Abmelden</button></div></div></div>`;
  $('#raus').onclick = abmelden;
  const zeige = (teil, ziel = null) => {
    document.querySelectorAll('[data-ksteil]').forEach(b => b.classList.toggle('an', b.dataset.ksteil === teil));
    const el = document.createElement('div'); el.id = 'ksPflege'; $('#ksPflege').replaceWith(el);   // neues Element: eine noch ladende Seite schreibt ins Leere
    if (teil === 'seite') return kegelstuebleFormular(el);
    const oeffne = ziel => { bahnSeite(el, { ziel, oeffne }); scrollTo(0, 0); };
    if (teil === 'anfragen') return bahnAnfragen(el, { eintragen: () => { zeige('bahn', 'neu'); scrollTo(0, 0); } });
    bahnSeite(el, { ziel, oeffne });
  };
  document.querySelectorAll('[data-ksteil]').forEach(b => b.onclick = () => zeige(b.dataset.ksteil));
  zeige(S.tab === 'kegelstueble' && S.sub.ks === 'anfragen' ? 'anfragen' : 'bahn');
  anfragenZahl();
}

// ---------- Rahmen ----------
// Gliederung: fünf gleiche Punkte für alle. Die Ansichten dahinter (S.tab, S.sub) heißen weiter wie früher,
// damit Links aus alten Push-Nachrichten und der Verlauf des Handys gültig bleiben.
const MENUE = [['start', 'Start', 'start', 'news'], ['spiele', 'Spiele', 'liste', 'spiele', { aufst: 'spieltag', spiel: null, spieltag: null }],
  ['training', 'Training', 'kegel', 'training', { training: 'umfrage' }], ['statistik', 'Statistik', 'balken', 'schnitt', { schnitt: 'liste', spieler: null }],
  ['verein', 'Verein', 'leute', 'verein']];
// Reiter im Kopf: Name, Ansicht, Unteransicht
const REITER = {
  spiele: [['Spieltag', 'spiele', { aufst: 'spieltag', spiel: null }], ['Ergebnisse', 'schnitt', { schnitt: 'ergebnisse', bericht: null }], ['Tabelle', 'schnitt', { schnitt: 'tabelle', tabTeil: null }]],
  training: [['Eintragen', 'training', { training: 'umfrage' }], ['Live', 'training', { training: 'live' }], ['Ergebnisse', 'training', { training: 'schnitt', wurf: null, wer: null }], ['Duell', 'training', { training: 'duell', duell: null }]],
  statistik: [['Schnitt', 'schnitt', { schnitt: 'liste', spieler: null }], ['Training', 'training', { training: 'liste' }], ['Mehr', 'schnitt', { schnitt: 'mehr' }]],
  kegelstueble: [['Anfragen', 'kegelstueble', { ks: 'anfragen', bahn: null }], ['Bahnbelegung', 'kegelstueble', { ks: 'bahn', bahn: null }], ['Homepage', 'kegelstueble', { ks: 'seite', bahn: null }]],
  kasse: [['Fehlwurf-Geld', 'kasse', { kasse: 'fwgeld' }], ['Fahrgeld', 'kasse', { kasse: 'fahrgeld' }]],
};
const reiterHtml = (punkt, klasse = '') => `<div class="kreiter ${klasse}" data-punkt="${punkt}">${REITER[punkt].map(([t, tab, mit]) => `<button type="button" ${zu(tab, mit)}>${t}</button>`).join('')}</div>`;
// Zu welchem der fünf Punkte gehört die gerade gewählte Ansicht?
function haupt() {
  const s = S.sub;
  if (S.tab === 'news' || S.tab === 'absage') return 'start';
  if (S.tab === 'spiele') return 'spiele';
  if (S.tab === 'training') return s.training === 'liste' ? 'statistik' : 'training';
  if (S.tab === 'schnitt') return s.schnitt === 'rekorde' && s.rekordeVon === 'mehr' ? 'statistik' : ['ergebnisse', 'tabelle', 'tipp', 'rekorde'].includes(s.schnitt) ? 'spiele' : s.schnitt === 'berichte' ? 'verein' : 'statistik';
  return 'verein';
}
const reiterAn = ([, tab, mit]) => S.tab === tab && Object.entries(mit).every(([k, v]) => v == null || (S.sub[k] ?? VORGABE[k]) === v);
const VORGABE = { ks: 'bahn', aufst: 'spieltag', training: 'umfrage', schnitt: 'liste' };
// Eine Seite öffnen; jedes Element mit data-zu (siehe zu() in js/design.js) führt hierher
function geheZu(tab, mit = {}) { S.tab = tab; Object.assign(S.sub, mit); render(); }
document.addEventListener('click', e => {
  const z = e.target.closest?.('[data-zu]'); if (!z || z.disabled) return;
  e.preventDefault(); geheZu(z.dataset.zu, z.dataset.mit ? JSON.parse(z.dataset.mit) : {});
});

// Beim Wechsel bleibt die bisherige Seite stehen, bis die neue fertig ist (kein Ladetext dazwischen).
let rahmen = '', ansichtNr = 0, wartet = false;
const ABBRUCH = 'Ansicht gewechselt';
// Hinweis, wenn der Service Worker bei Funkloch gespeicherte Daten geliefert hat (sw.js, Nachricht „aus-speicher“)
function zeigeStand(stand) {
  if (stand && !(aeltester < stand && aeltester)) aeltester = stand;
  if (SCHNELL.an || !$('#kopf')) return;   // beim Schnellstart nicht: dort wird gleich danach frisch geladen
  stand = aeltester;
  const d = stand ? new Date(stand) : null, heute = d && d.toDateString() === new Date().toDateString();
  const text = !d ? 'älterer Stand' : `Stand ${heute ? 'heute' : d.toLocaleDateString('de-DE', { ...TZ, day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('de-DE', { ...TZ, hour: '2-digit', minute: '2-digit' })}`;
  let el = $('#standbanner');
  if (!el) { el = document.createElement('div'); el.id = 'standbanner'; el.className = 'standbanner'; $('#kopf').before(el); }
  el.innerHTML = `<span>Kein Netz, ${text}<small>Eintragen geht erst wieder mit Netz.</small></span><button type="button">Neu laden</button>`;
  el.querySelector('button').onclick = () => { zwischenWeg(); render(); };
}
// Auch wenn die Seite ohne neue Abfrage auskommt, muss zu sehen sein, dass nichts gesendet werden kann
function zeigeOhneNetz() { document.body.classList.toggle('ohnenetz', ohneNetz()); if (ohneNetz() && !$('#standbanner')) zeigeStand(aeltester ?? letzterStand); }
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.typ === 'aus-speicher') zeigeStand(e.data.stand); });

async function render() {
  $('#standbanner')?.remove(); letzterStand = aeltester ?? letzterStand; aeltester = null;
  const alt = $('#inhalt'), altKopf = $('#kopf'), art = [S.ansicht, S.ich.admin].join('|');
  wartet = true;
  if (alt && rahmen === art) zeigeHinweis();
  else { zeichneRahmen(); if (alt) { $('#inhalt').replaceWith(alt); $('#kopf').replaceWith(altKopf); } rahmen = art; }
  zeigeMenue();
  $('#inhalt').classList.add('wartet');   // alte Seite nicht mehr antippbar
  await zeigeAnsicht();
}
function zeichneRahmen() {
  $('#app').innerHTML = `
    ${S.ansicht ? `<div class="ansichtbanner">👁️ Ansicht: ${esc(ansichtName(S.ansicht))}<button id="ansichtEnde">Beenden</button></div>` : ''}${updateHtml()}
    <header id="kopf"></header><main id="inhalt"></main>
    <nav aria-label="Hauptmenü">${MENUE.map(([id, t, i, tab, mit]) => `<button type="button" data-punkt="${id}" ${zu(tab, mit)}><span>${symbol(i)}</span>${t}<i class="offenzahl" hidden></i></button>`).join('')}</nav>`;
  bindeUpdate(); zeigeHinweis();
  const ae = $('#ansichtEnde'); if (ae) ae.onclick = () => setzeAnsicht(null);
}
// Gewählten Punkt und Reiter markieren; an „Start“ steht auf anderen Seiten, wie viele Antworten noch fehlen
function zeigeMenue() {
  const h = haupt();
  document.querySelectorAll('nav [data-punkt]').forEach(b => { const an = b.dataset.punkt === h; b.classList.toggle('an', an); an ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  document.querySelectorAll('#kopf .kreiter button').forEach((b, i) => { const r = REITER[b.parentElement.dataset.punkt]?.[i], an = !!r && reiterAn(r); b.classList.toggle('an', an); an ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    if (an) b.parentElement.scrollLeft = b.offsetLeft + b.offsetWidth / 2 - b.parentElement.clientWidth / 2; });   // bei großer Schrift passen nicht alle Reiter nebeneinander
  const z = $('nav .offenzahl'); if (!z) return;
  z.hidden = h === 'start' || !S.offen; z.textContent = S.offen || '';
}
async function zeigeAnsicht() {
  const views = { news, absage: absageSeite, training, spiele, schnitt, kasse: schnitt, einsatz: termineTab, verein, profil, mitglieder, ...(vorstand() ? { vorstand: vorstandSeite } : {}), ...(istPaechter(S.ich) ? { kegelstueble: kegelstuebleSeite } : {}), ...(S.ich.admin ? { admin: adminTab } : {}) };
  const nr = ++ansichtNr;
  if (!views[S.tab]) S.tab = 'news';
  try { await views[S.tab](); if (nr === ansichtNr) zeigeOhneNetz(); } catch (e) {
    if (e.message === ABBRUCH || nr !== ansichtNr) return;   // inzwischen ist ein anderer Reiter gewählt
    if (istNetzfehler(e.message)) { inhalt(ab('', '<div class="brauchtnetz"><h3>Diese Seite braucht Netz</h3><p>Sie liegt auf diesem Handy noch nicht bereit. Sobald du wieder Netz hast, lädt sie von selbst.</p></div>')); return zeigeOhneNetz(); }
    console.error(e); inhalt(`<p class="fehlertext">Fehler: ${esc(e.message)}</p>`);
  }
}
// Zurück-Taste (Android) und Zurückwischen (iPhone): Jede geöffnete Seite wird im Verlauf gemerkt, „Zurück“ öffnet die vorige.
// Je Ansicht die Felder aus S.sub, die eine eigene Seite ausmachen, mit ihrer Vorgabe
const WEGE = { training: { training: 'umfrage', wurf: null, wer: null, duell: null }, spiele: { aufst: 'spieltag', spiel: null, pokal: null }, schnitt: { schnitt: 'liste', spieler: null, bericht: null, tabTeil: null }, kasse: { kasse: 'konto' },
  einsatz: { termine: 'uebersicht' }, profil: { profil: null }, mitglieder: { mitglied: null }, vorstand: { vorstand: null }, kegelstueble: { ks: 'bahn', bahn: null }, admin: { admin: null }, absage: { absageTag: null } };
let ersterWeg = true, gehtZurueck = false, bildOffen = null;
function wegMerken() {
  if (gehtZurueck) return;
  const weg = { tab: S.tab, sub: Object.fromEntries(Object.entries(WEGE[S.tab] ?? {}).map(([k, vorgabe]) => [k, S.sub[k] ?? vorgabe])) };
  const key = JSON.stringify(weg), jetzt = history.state;
  if (ersterWeg) { ersterWeg = false; history.replaceState({ weg, key }, ''); }
  else if (jetzt?.key === key) return;
  else if (jetzt?.vorher === key) { gehtZurueck = true; history.back(); }   // „‹ Verein“ u. Ä. führt auf die vorige Seite: kein neuer Eintrag
  else history.pushState({ weg, key, vorher: jetzt?.key }, '');
}
window.addEventListener('popstate', e => {
  if (gehtZurueck) { gehtZurueck = false; return; }   // Seite ist schon gezeichnet
  if (bildOffen) return bildOffen();   // Zurück schließt nur das Bild, die Seite bleibt
  const weg = e.state?.weg;
  if (!weg || !S.ich?.freigegeben || !$('#inhalt')) return;
  geheZu(weg.tab, { ...weg.sub, absageFuer: null });
});
// Eine Seite, die erst nach dem Wechsel auf einen anderen Reiter fertig wird, darf dessen Inhalt nicht überschreiben
const zeigeFuer = (...tabs) => html => { if (!tabs.includes(S.tab)) throw new Error(ABBRUCH); inhalt(html); };
const inhalt = html => {
  beruehrt = false;
  const el = $('#inhalt'); el.innerHTML = html;
  zeigeKopf(el);
  if (wartet) { wartet = false; el.classList.remove('wartet'); scrollTo(0, 0); }
  wegMerken();
};
// Dunkler Kopf: Er bekommt aus der Seite „.kopfteil“ (Startfeld, Paarung, dein Stand), „.zurueck“ und „.seitentitel“.
// Ohne eigene Überschrift stehen dort Name und Reiter des Hauptpunkts. Der Kopf scrollt mit der Seite weg.
function zeigeKopf(el) {
  const k = $('#kopf'), h = haupt(), teile = [...el.querySelectorAll(':scope > .kopfteil')];
  const zurueck = el.querySelector(':scope > .zurueck'), titel = el.querySelector(':scope > .seitentitel');
  k.replaceChildren();
  k.classList.toggle('mitzurueck', !!zurueck);
  document.body.classList.toggle('ohneleiste', S.tab === 'absage');
  if (zurueck) k.append(zurueck);
  if (titel) k.append(titel);
  else if (!zurueck && h !== 'start') k.insertAdjacentHTML('beforeend', `<h1>${MENUE.find(m => m[0] === h)[1]}</h1>${REITER[h] ? reiterHtml(h) : ''}`);
  k.append(...teile);
  document.querySelector('.hilfeblatt')?.close();
  if (hilfeFuer(S.tab, S.sub)) k.insertAdjacentHTML('beforeend', `<button type="button" class="hilfek" data-hilfe aria-haspopup="dialog">${symbol('frage')}Hilfe</button>`);
  zeigeMenue();
}
// Hilfe zur offenen Seite als Blatt von unten (Texte in js/hilfe.js). <dialog>: Zurück-Taste und Esc schließen es, der Rest der Seite ist solange gesperrt.
function zeigeHilfe() {
  const h = hilfeFuer(S.tab, S.sub, { vorstand: vorstand(), sport: sportleitung() }); if (!h || document.querySelector('.hilfeblatt')) return;
  const d = document.createElement('dialog'); d.className = 'hilfeblatt'; d.setAttribute('aria-labelledby', 'hilfeTitel');
  d.innerHTML = `<div><h2 id="hilfeTitel">Hilfe: ${esc(h[0])}</h2><ol>${h[1].map(t => `<li>${esc(t).replace(/\*([^*]+)\*/g, '<b>$1</b>')}</li>`).join('')}</ol><button type="button" class="btn voll" autofocus>Verstanden</button></div>`;
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('.btn')) d.close(); });   // daneben tippen schließt auch
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}
document.addEventListener('click', e => { if (e.target.closest?.('[data-hilfe]')) zeigeHilfe(); });
const formDaten = f => Object.fromEntries(new FormData(f));

// ---------- Fotos zu Nachrichten ----------
// Ein Foto je Nachricht im Supabase-Speicher „news-fotos“ (news.foto = Dateiname). Jedes Gerät lädt ein Foto nur einmal
// und hebt es im Cache „skc-fotos“ auf, das spart Datenverkehr im kostenlosen Tarif.
const FOTOS = 'news-fotos', fotoAdressen = new Map();
async function fotoAdresse(datei) {
  if (fotoAdressen.has(datei)) return fotoAdressen.get(datei);
  const lager = await caches.open('skc-fotos').catch(() => null), schluessel = `/foto/${datei}`;
  let bild = await (await lager?.match(schluessel))?.blob();
  if (!bild) {
    const { data, error } = await sb.storage.from(FOTOS).download(datei);
    if (error || !data) return null;
    bild = data; lager?.put(schluessel, new Response(bild, { headers: { 'Content-Type': 'image/jpeg' } })).catch(() => {});
  }
  const adresse = URL.createObjectURL(bild); fotoAdressen.set(datei, adresse); return adresse;
}
// Füllt alle <img data-foto="Dateiname"> der Seite; was nicht lädt, bleibt unsichtbar
const zeigeFotos = () => document.querySelectorAll('img[data-foto]').forEach(async b => { const a = await fotoAdresse(b.dataset.foto).catch(() => null); if (a) { b.src = a; b.hidden = false; } });
// Verkleinert ein Foto im Handy auf höchstens 1600 px und rund 300 KB (JPEG). Dabei verschwinden Standort und andere Angaben aus der Datei.
async function fotoKlein(datei, grenze = 300000) {
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  let f = Math.min(1, 1600 / Math.max(bild.width, bild.height)), q = .82, blob;
  for (let i = 0; i < 8; i++) {
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bild.width * f), height: Math.round(bild.height * f) });
    c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
    blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (!blob || blob.size <= grenze) break;
    if (q > .6) q -= .1; else f *= .8;
  }
  bild.close?.();
  if (!blob) throw new Error('Das Foto lässt sich nicht lesen.');
  return blob;
}
const fotoWeg = datei => datei ? sb.storage.from(FOTOS).remove([datei]).catch(() => {}) : null;

// ---------- News ----------
// Reaktionen unter Nachrichten: wenige feste Zeichen mit Anzahl, darunter für alle sichtbar, wer reagiert hat
const REAKTIONEN = ['👍', '🎉', '💪', '😂'];
// du zuerst, dann nach Nachnamen
const reakNamen = l => l.map(x => x.profile_id === S.ich.id ? ['', 'du'] : [person(x.profile_id)?.nachname ?? '', name(person(x.profile_id))])
  .sort((a, b) => a[0].localeCompare(b[0], 'de')).map(x => esc(x[1]));
// Unbenutzte Zeichen stecken hinter dem Plus, ab fünf Namen stehen erst einmal nur drei da
function reaktionHtml(nid, reak) {
  const r = reak.filter(x => x.news_id === nid), da = e => r.some(x => x.emoji === e);
  const leer = REAKTIONEN.filter(e => !da(e)), zu = leer.length && !S.reakAuf?.has(nid);
  const wer = e => {
    const n = reakNamen(r.filter(x => x.emoji === e)), kurz = n.length > 4 && !S.reakAlle?.has(nid + e);
    return `<p class="reakwer">${e} ${(kurz ? n.slice(0, 3) : n).join(', ')}${kurz ? ` <button class="link" data-reakalle="${e}">und ${n.length - 3} weitere</button>` : ''}</p>`;
  };
  return `<div data-reakbox="${nid}"><div class="reaktionen">${[...REAKTIONEN.filter(da), ...leer].map(e => {
    const l = r.filter(x => x.emoji === e), ich = l.some(x => x.profile_id === S.ich.id);
    return `<button class="reak ${ich ? 'an' : ''}" ${zu && !l.length ? 'hidden' : ''} data-reak="${e}" aria-pressed="${ich}">${e}<i>${l.length || ''}</i></button>`;
  }).join('')}${zu ? '<button class="reak plus" data-reakplus aria-label="Reagieren">＋ 👍</button>' : ''}</div>${REAKTIONEN.filter(da).map(wer).join('')}</div>`;
}
// Antippen ändert die Anzeige sofort und speichert danach; reak ist die Liste aller Reaktionen der Startseite
function bindeReaktionen(box, reak) {
  const nid = +box.dataset.reakbox;
  const neu = () => { box.insertAdjacentHTML('afterend', reaktionHtml(nid, reak)); const n = box.nextElementSibling; box.remove(); bindeReaktionen(n, reak); };
  box.querySelectorAll('[data-reakplus]').forEach(b => b.onclick = () => { (S.reakAuf ??= new Set()).add(nid); neu(); });
  box.querySelectorAll('[data-reakalle]').forEach(b => b.onclick = () => { (S.reakAlle ??= new Set()).add(nid + b.dataset.reakalle); neu(); });
  box.querySelectorAll('[data-reak]').forEach(b => b.onclick = async () => {
    const emoji = b.dataset.reak, i = reak.findIndex(x => x.news_id === nid && x.profile_id === S.ich.id && x.emoji === emoji);
    if (i < 0) reak.push({ news_id: nid, profile_id: S.ich.id, emoji }); else reak.splice(i, 1);
    neu();
    const { error } = await (i < 0 ? sb.from('reaktionen').insert({ news_id: nid, profile_id: S.ich.id, emoji })
      : sb.from('reaktionen').delete().eq('news_id', nid).eq('profile_id', S.ich.id).eq('emoji', emoji));
    if (error) { toast('Konnte nicht gespeichert werden.', true); news(); }
  });
}
// Alle Daten der Startseite in einer Runde, nichts wartet aufeinander
const ladeTrainingTag = regel => sb.from('training_tage').select('*').eq('regeltag', regel);
const ladeTrainingStart = regel => pruef(sb.from('training').select('uhrzeit, datum, profile_id').gte('datum', isoPlus(regel, -1)).lte('datum', isoPlus(regel, 4)));   // verlegt wird auf Mo–Sa
async function ladeStart(id) {
  const regel = trainingstag();
  const [liste, umfragen, stimmen, termine, antworten, trTage, sp, verf, trAlle, tabs, tipps, aufgaben, rb, meinErg, unterwegs, fehlt, wuensche, lieder, duelle] = await Promise.all([
    pruef(sb.from('news').select('*, reaktionen(news_id, profile_id, emoji)').order('created_at', { ascending: false }).limit(50)),
    pruef(sb.from('umfragen').select('*').order('created_at', { ascending: false }).limit(20)),
    pruef(sb.from('umfrage_stimmen').select('*')),
    // nur das Datum, damit die Adresse den Tag über gleich bleibt und zwischengespeichert werden kann
    pruef(sb.from('termine').select('*').gte('beginn', new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10)).order('beginn')),
    pruef(sb.from('termin_antworten').select('*')),
    ladeTrainingTag(regel),
    ladeSpiele().then(async sp => { await Promise.all([ladeTicker(sp.spiele), ladePokale()]); return sp; }),
    pruef(sb.from('verfuegbarkeit').select('*').eq('profile_id', id)),
    ladeTrainingStart(regel),
    pruef(sb.from('liga_tabellen').select('mannschaft, spieltag, daten').eq('saison', saisonVon()).order('spieltag', { ascending: false })),
    pruef(sb.from('tipps').select('spiel_id').eq('profile_id', id)),
    // Aufgaben gehören der ganzen Vorstandschaft; Bahnmeldungen (🔧) stehen auf der Seite Aufgaben
    sb.from('aufgaben').select('id, titel, faellig').eq('erledigt', false).not('titel', 'like', '🔧 %').order('faellig'),
    rueckblick(),
    // für „dein Schnitt“ und das eigene Ergebnis nach dem Spieltag (nur Aktive)
    // (beim Schnellstart ist das Profil noch nicht geladen, dann parallel holen)
    (async () => {
      const p = S.ich?.id === id ? S.ich : (await sb.from('profiles').select('vorname, nachname, rolle').eq('id', id).maybeSingle()).data;
      if (!p || p.rolle === 'passiv') return [];
      return pruef(sb.from('ergebnisse').select('name, gewertet, fw, ges, volle, abr, bahnen, spielberichte(heim, mannschaft, spieltag, datum)').eq('name', `${p.nachname} ${p.vorname}`.trim()).limit(500));
    })().catch(() => []),
    heuteUnterwegs(id).catch(() => ({ verkehr: [], mit: [] })),
    ladeSpiele().then(x => ohneBericht(x.spiele)),
    offeneWuensche(id),
    ladeSpiele().then(x => liedSpiel(x, id) ? ladeLieder() : null),
    ladeDuelle(),
  ]);
  if (trTage.error?.message?.includes(NICHT_DA) || aufgaben.error?.message?.includes(NICHT_DA)) throw trTage.error ?? aufgaben.error;
  const tr = trainingAus(regel, trTage.data?.[0]);
  const ergSaison = meinErg.filter(e => e.spielberichte && inSaison(e.spielberichte.datum, saisonVon()))
    .map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum, spieltag: e.spielberichte.spieltag }));
  const meinSchnitt = ergSaison.length ? schnittliste(ergSaison, S.mitglieder).zeilen[0]?.gesamt : null;
  return { liste, umfragen, stimmen, termine, antworten, tr, sp, verf, training: trAlle.filter(t => t.datum === tr.tag), tabs, tipps, aufgaben: aufgaben.data ?? [], rb, meinSchnitt, ergSaison, unterwegs, fehlt, wuensche, lieder, duelle };
}
// Nur am Tag eines Auswärtsspiels: Verkehrslage und bei wem man mitfährt
async function heuteUnterwegs(id) {
  const heute = (await ladeSpiele()).spiele.filter(s => !s.heim && s.anpfiff && berlinIso(s.anpfiff) === heuteIso()).map(s => s.id);
  if (!heute.length) return { verkehr: [], mit: [] };
  const [v, m] = await Promise.all([sb.from('verkehr').select('*').in('spiel_id', heute), sb.from('mitfahrer').select('spiel_id, fahrer_id').eq('profile_id', id).in('spiel_id', heute)]);
  return { verkehr: v.data ?? [], mit: m.data ?? [] };
}
let newsLauf = 0;
async function news({ leise = false } = {}) {
  const tab = S.tab, lauf = ++newsLauf, laden = S.vorab ?? ladeStart(S.ich.id);
  S.vorab = null;
  const d = await laden;
  if (S.tab !== tab || lauf !== newsLauf || (leise && !wartet && inBearbeitung())) return;   // inzwischen woanders oder mitten in einer Eingabe
  const { umfragen, stimmen } = d, liste = d.liste.filter(n => !n.geplant);
  const reak = liste.flatMap(n => n.reaktionen ?? []);
  const start = startHtml(d);
  // Neue Bestleistungen der letzten 7 Tage zuerst
  const bestNeu = liste.filter(n => n.art === 'bestleistung' && Date.now() - new Date(n.created_at) < 7 * 864e5);
  const neues = [...bestNeu, ...liste.filter(n => !bestNeu.includes(n))];
  const mehr = inhalt => vorstand() ? `<details class="mehr"><summary aria-label="Mehr">···</summary><div class="mehrmenue">${inhalt}</div></details>` : '';
  const artikel = n => { const best = bestNeu.includes(n); return `<article class="eintrag ${best ? 'best' : ''}">
      ${mehr(`<button class="link" data-nedit="${n.id}">Nachricht bearbeiten</button><button class="link rot" data-del="${n.id}">Nachricht löschen</button>`)}
      <h3>${esc(n.titel)}</h3>${n.foto ? `<img class="nfoto" data-foto="${esc(n.foto)}" alt="" hidden>` : ''}<p class="text">${esc(best ? n.text.replace(/\n\nHerzlichen Glückwunsch!$/, '') : n.text).replace(/\n/g, '<br>')}</p>
      <div class="meta">${best ? '' : `${nameP(n.erstellt_von)}, `}${vorTagen(n.created_at)}</div>${reaktionHtml(n.id, reak)}</article>`; };
  inhalt(`${start.html}
    ${ab('Neues aus dem Verein', `${umfragenHtml(umfragen.filter(u => !wartetAufStimme(u, stimmen) || S.umfrageAuf?.has(u.id)), stimmen)}${neues.map(artikel).join('') || '<p class="leer">Noch keine Neuigkeiten.</p>'}`, { klasse: 'neues' })}`);
  start.binde();
  bindePushHinweis();
  bindeUmfragen(umfragen, stimmen);
  document.querySelectorAll('[data-reakbox]').forEach(b => bindeReaktionen(b, reak));
  zeigeFotos();
  document.querySelectorAll('[data-nedit]').forEach(b => b.onclick = () => geheZu('vorstand', { vorstand: 'nachricht', newsEdit: liste.find(n => n.id === +b.dataset.nedit) }));
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Nachricht löschen?')) return;
    await pruef(sb.from('news').delete().eq('id', b.dataset.del), 'Gelöscht'); fotoWeg(liste.find(n => n.id === +b.dataset.del)?.foto); news();
  });
}
// „heute“, „gestern“, sonst „30. Dezember“ (mit Jahr, wenn es länger als ein halbes Jahr her ist)
function vorTagen(d) {
  const t = -tageBisDatum(d);
  return t === 0 ? 'heute' : t === 1 ? 'gestern' : new Date(d).toLocaleDateString('de-DE', { ...TZ, day: 'numeric', month: 'long', ...(t > 180 ? { year: 'numeric' } : {}) });
}

// ---------- Startseite: alles Wichtige auf einen Blick ----------
const wochentag = d => new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'long' });
const tagText = d => new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).replace('.,', '');   // Sa 09.01.2027
const tagMonat = d => new Date(d).toLocaleDateString('de-DE', { ...TZ, day: 'numeric', month: 'long' });   // 9. Januar
const tagLang = d => new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });   // Samstag, 9. Januar 2027
const isoTag = iso => new Date(iso + 'T12:00:00Z');
const gegnerBild = (g, px = 40, klasse = '') => { const l = gegnerLogo(g); return l ? `<img class="wappen ${klasse}" src="${l}" alt="" width="${px}" height="${px}">` : ''; };
const wieder = g => esc(g).replace(/\//g, '/<wbr>');   // lange Spielgemeinschaften dürfen hinter „/“ umbrechen
const berlinIso = d => new Intl.DateTimeFormat('sv-SE', TZ).format(new Date(d));
const tageBisDatum = d => Math.round((Date.parse(berlinIso(d)) - Date.parse(heuteIso())) / 864e5);
// Termin-Zeitraum: „Fr., 05.12.2026, 19:00 Uhr“, gleicher Tag „… 19:00–23:00 Uhr“, mehrtägig „… bis So., 07.12.2026, 14:00 Uhr“
const tagGleich = (a, b) => fDatum(a) === fDatum(b);
function terminZeit(t, tag = fDatum) {
  if (!t.ende) return `${tag(t.beginn)}, ${fZeit(t.beginn)} Uhr`;
  if (tagGleich(t.beginn, t.ende)) return `${tag(t.beginn)}, ${fZeit(t.beginn)}–${fZeit(t.ende)} Uhr`;
  return `${tag(t.beginn)}, ${fZeit(t.beginn)} Uhr bis ${tag(t.ende)}, ${fZeit(t.ende)} Uhr`;
}
const terminEnde = t => new Date(t.ende ?? t.beginn).getTime();
const kurzTag = d => new Date(d).toLocaleDateString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit' });
// ----- Wochenend-Rückblick: Ergebnisse des letzten Spieltags (bis 4 Tage danach auf der Startseite) -----
async function rueckblick(tage = 4) {
  const ab = new Date(Date.now() - tage * 864e5).toISOString().slice(0, 10);
  const ber = (await pruef(sb.from('spielberichte').select('*, ergebnisse(bericht_id, name, ges, gewertet)').gte('datum', ab).order('datum'))).filter(b => b.spieltag);
  if (!ber.length) return null;
  const letzter = ber[ber.length - 1], sa = saisonVon(letzter.datum);
  const tag = ber.filter(b => b.spieltag === letzter.spieltag && saisonVon(b.datum) === sa).sort((a, b) => a.mannschaft - b.mannschaft);
  const zeilen = tag.map(({ ergebnisse: erg, ...b }) => {
    const best = (erg ?? []).filter(e => e.gewertet).sort((x, y) => y.ges - x.ges)[0];
    const st = b.mp_wir > b.mp_gegner ? 'S' : b.mp_wir < b.mp_gegner ? 'N' : 'U';
    return { ...b, st, best, erg: erg ?? [] };
  });
  // Spieler des Spieltags: dafür die Ergebnisse der Saison, nur in den Tagen nach einem Spieltag und zehn Minuten gemerkt
  const y = +sa.slice(0, 4);
  const saisonErg = await zwischen(`sds-${sa}`, ['ergebnisse', 'spielberichte'], () => alleZeilen(() => sb.from('ergebnisse').select('name, ges, gewertet, spielberichte!inner(datum)').gte('spielberichte.datum', `${y}-07-01`).lte('spielberichte.datum', `${y + 1}-06-30`).order('id')), 600000).catch(() => []);
  const helden = spielerDesSpieltags(tag.flatMap(b => (b.ergebnisse ?? []).map(e => ({ ...e, datum: b.datum, mannschaft: b.mannschaft }))), saisonErg.map(e => ({ name: e.name, ges: e.ges, gewertet: e.gewertet, datum: e.spielberichte.datum })));
  return { saison: sa, spieltag: letzter.spieltag, zeilen, helden };
}
const rueckblickKurz = rb => rb.zeilen.map(x => `${MANNSCHAFTEN[x.mannschaft]} ${zahl1(x.mp_wir)}:${zahl1(x.mp_gegner)} ${{ S: 'Sieg', U: 'Unentschieden', N: 'Niederlage' }[x.st]}${x.best ? ` (⭐ ${schoenerName(x.best.name).split(' ')[0]} ${x.best.ges})` : ''}`).join(' · ');

// Dein Stand zu einem Spieltag: eingeplant, aufgestellt oder abgesagt. fuerTag: nur dieser Tag zählt (Startfeld), sonst der ganze Spieltag.
// row: eigene Zeile aus „verfuegbarkeit“, spiele: Spiele des Spieltags, meine: eigene Einträge in deren Aufstellungen
function meinStandHtml({ saison, st, spiele, auf, row, fuerTag = null, nurSpiel = null }) {
  if (S.ich.rolle === 'passiv') return '';
  const tage = [...new Set(spiele.filter(s => s.anpfiff).map(s => berlinIso(s.anpfiff)))].sort(), wt = t => wochentag(isoTag(t));
  const aendern = { ziel: zu('absage', { absageTag: `${saison}|${st}`, absageVon: S.tab, absageWahl: fuerTag }) }, doch = `data-doch="${saison}|${st}"`;
  const teil = row?.status === 'nein' && row.nur_tag ? row.nur_tag : null;   // auch wenn von zwei Tagen nur noch einer kommt
  if (row?.status === 'nein' && (!teil || fuerTag === teil || tage.every(t => t === teil))) return standBalken('Du hast abgesagt',
    row.abwesenheit_id ? 'wegen deiner Abwesenheit' : teil || tage.length === 1 ? `für ${wt(teil ?? tage[0])}` : 'für das Wochenende', { sym: 'kreuz', art: 'abgesagt', knopf: 'Ich kann doch', ziel: doch });
  const an = auf.filter(a => a.profile_id === S.ich.id && spiele.some(s => s.id === a.spiel_id && (nurSpiel ? s.id === nurSpiel : !fuerTag || berlinIso(s.anpfiff) === fuerTag))).map(a => ({ ...a, s: spiele.find(s => s.id === a.spiel_id) }));
  const nicht = teil ? `${wt(teil)} abgesagt` : '';
  if (an.length) {
    const fest = an.filter(a => a.position < 7), a = fest[0] ?? an[0], platz = fest.length ? `Position ${a.position} von ${a.s.mannschaft === 3 ? 4 : 6}` : MANNSCHAFTEN[a.s.mannschaft];
    return standBalken(fest.length > 1 ? 'Du spielst zweimal' : fest.length ? 'Du spielst' : 'Du bist Ersatz',
      nicht || (fest.length > 1 ? fest.map(x => MANNSCHAFTEN[x.s.mannschaft]).join(' und ') : fuerTag ? platz : `${MANNSCHAFTEN[a.s.mannschaft]}${fest.length ? `, Position ${a.position}` : ''}`), { knopf: teil ? 'Ändern' : 'Ich kann nicht', ...aendern });
  }
  const steht = spiele.length && spiele.every(s => auf.some(a => a.spiel_id === s.id));
  if (nurSpiel && auf.some(a => a.spiel_id === nurSpiel)) return '';   // andere sind aufgestellt
  return standBalken(steht ? 'Nicht aufgestellt' : teil ? `${wt(tage.find(t => t !== teil))} eingeplant` : 'Du bist eingeplant', nicht || (steht ? 'die Aufstellung steht' : fuerTag ? 'Aufstellung folgt' : tage.length > 1 ? 'an beiden Tagen' : 'Aufstellung folgt'), { knopf: teil ? 'Ändern' : 'Ich kann nicht', ...aendern });
}
// „Ich kann doch“: nimmt die Absage für den Spieltag zurück
function bindeDoch(nachher) {
  document.querySelectorAll('[data-doch]').forEach(b => b.onclick = async () => {
    const [saison, st] = b.dataset.doch.split('|'); b.disabled = true;
    await pruef(sb.from('verfuegbarkeit').delete().eq('saison', saison).eq('spieltag', +st).eq('profile_id', S.ich.id), 'Du bist wieder eingeplant').catch(() => {});
    zwischenWeg('verfuegbarkeit'); nachher();
  });
}
// Ohne Start nimmt Google Maps den eigenen Standort und beginnt gleich mit der Navigation. Immer die Adresse, der Hallenname allein führt manchmal an einen anderen Ort
const routeUrl = o => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(o.adresse)}&travelmode=driving&dir_action=navigate`;
const treffText = (s, o) => s.heim ? `Treffpunkt ${fZeit(ankunft(s.anpfiff))}` : o ? `Abfahrt ${fZeit(abfahrt(s.anpfiff, o.minuten_einfach))}` : 'auswärts';
const ZEILE_ZEIT = (gross, klein) => `<span class="lz"><b>${gross}</b><small>${klein}</small></span>`;

// Was gerade eine Antwort braucht. Beantwortete Vereinstermine verschwinden sofort (ändern unter Verein → Termine),
// das Training bleibt nach dem Eintragen bis zum Schließen der App mit „Ändern“ stehen (S.beantwortet).
function offeneAntworten({ termine, antworten, tr, training, umfragen, stimmen, tipps, sp, lieder, duelle }) {
  const jetzt = Date.now(), fertig = S.beantwortet ??= new Set(), zeilen = [];
  let n = 0;
  const erledigt = (titel, unter, attr) => `<div class="rz erl"><span class="ok">${symbol('haken')}</span><span class="t"><b>${titel}</b><small>${unter}</small></span><button type="button" class="link" ${attr}>Ändern</button></div>`;
  // Training: freie Plätze je Uhrzeit, ein Tipp trägt ein
  if (S.ich.rolle !== 'passiv' && !tr.ausfall && umfrageOffen(new Date(), tr.tag)) {
    const mein = training.filter(t => t.profile_id === S.ich.id), titel = `Training am ${wochentag(isoTag(tr.tag))}`;
    if (!mein.length) {
      n++;
      zeilen.push(`<div class="frage"><button type="button" class="kopflink" ${zu('training', { training: 'umfrage' })}><b>${titel}, ${tagMonat(isoTag(tr.tag))}</b>${symbol('rechts', 'pf')}</button>${tr.hinweis ? `<small>${esc(tr.hinweis)}</small>` : ''}
        <div class="zeiten">${UHRZEITEN.map(h => { const frei = MAX_PRO_UHRZEIT - training.filter(t => t.uhrzeit === h).length; return `<button type="button" data-trein="${h}" ${frei > 0 ? '' : 'disabled'}><b>${h} Uhr</b><small>${frei > 0 ? `${frei} frei` : 'voll'}</small></button>`; }).join('')}</div></div>`);
    } else if (fertig.has('training')) zeilen.push(erledigt(titel, `du kommst um ${mein.map(m => m.uhrzeit).join(' und ')} Uhr`, zu('training', { training: 'umfrage' })));
  }
  const lied = liedFrage(sp, lieder);
  if (lied) { n++; zeilen.push(lied); }
  // Trainings-Duell: Anfragen an mich
  for (const d of duelle ?? []) if (d.stand === 'angefragt' && d.an === S.ich.id) { n++; zeilen.push(duellFrageHtml(d, duelle)); }
  // Vereinstermine
  for (const t of termine) {
    if (new Date(t.beginn) <= jetzt || (t.zusage_bis && new Date(t.zusage_bis + 'T23:59:59') < jetzt)) continue;
    if (antworten.some(a => a.termin_id === t.id && a.profile_id === S.ich.id)) continue;
    const ziel = zu('einsatz', { termine: 'termine', springe: `[data-termin-karte="${t.id}"]` });
    n++;
    zeilen.push(`<div class="frage"><button type="button" class="terminlink" ${ziel}><b>${esc(t.titel)} am ${wochentag(t.beginn)}, ${tagMonat(t.beginn)}</b>${symbol('rechts', 'pf')}<small>${fZeit(t.beginn)} Uhr${t.ort ? `, ${esc(t.ort)}` : ''}${t.zusage_bis ? `, Antwort bis ${tagMonat(isoTag(t.zusage_bis))}` : ''}</small>${t.beschreibung ? `<span class="tx">${esc(t.beschreibung)}</span>` : ''}</button>
      <div class="zweik"><button type="button" class="btn" data-startantwort="${t.id}" data-status="ja">Ich komme</button><button type="button" class="btn zweit" data-startantwort="${t.id}" data-status="nein">Ich komme nicht</button></div></div>`);
  }
  // Abstimmungen: hier abstimmen. Unter „Neues aus dem Verein“ stehen sie erst mit der eigenen Stimme oder nach einem Tipp auf die Frage (Zwischenstand)
  for (const u of umfragen) if (wartetAufStimme(u, stimmen)) {
    n++; if (S.umfrageAuf?.has(u.id)) { zeilen.push(rz(esc(u.frage), { unter: 'Abstimmung, steht unten bei „Neues aus dem Verein“', ziel: `data-zeig="#umfrage-${u.id}"` })); continue; }
    const lang = u.optionen.length > 4 || u.optionen.some(o => o.length > (u.optionen.length === 3 ? 11 : 16));   // lange Antworten untereinander
    zeilen.push(`<div class="frage"><button type="button" class="terminlink" data-umfauf="${u.id}"><b>${esc(u.frage)}</b>${symbol('rechts', 'pf')}<small>Abstimmung${u.ende ? ` bis ${wochentag(u.ende)}, ${tagMonat(u.ende)}` : ''}${u.mehrfach ? ', mehrere Antworten möglich' : ''}</small></button>
      <div class="zeiten wahlen ${lang ? 'lang' : ''}" style="--n:${lang ? 1 : u.optionen.length === 4 ? 2 : u.optionen.length}">${u.optionen.map((o, i) => `<button type="button" data-u="${u.id}" data-o="${i}"><b>${esc(o)}</b></button>`).join('')}</div></div>`);
  }
  // Tippspiel: frühestens zwei Kalendertage vor dem ersten offenen Spiel (Samstag: ab Donnerstag), tippen geht schon vorher
  const getippt = new Set(tipps.map(x => x.spiel_id));
  const tipp = tippWochenende(sp.spiele.filter(s => s.anpfiff && new Date(s.anpfiff) > jetzt).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))).filter(s => !getippt.has(s.id));
  if (tipp.length && berlinIso(tipp[0].anpfiff) <= isoPlus(heuteIso(), 2)) { n++; zeilen.push(rz(`Tippspiel, ${tipp.length === 1 ? 'ein Spiel' : `${tipp.length} Spiele`} offen`, { unter: `bis ${wochentag(tipp[0].anpfiff)}, ${fZeit(tipp[0].anpfiff)} Uhr`, ziel: zu('schnitt', { schnitt: 'tipp' }) })); }
  return { n, html: zeilen.join('') };
}
// Was Amtsträger gerade erledigen müssen: Freigaben, fehlende Aufstellungen der nächsten 7 Tage, Aufgaben (fällig oder ohne Datum)
// Gespielte Ligaspiele der Saison ohne Spielbericht, ab dem Tag nach dem Spiel. „Nicht angetreten“ zählt als eingetragen.
async function ohneBericht(spiele) {
  const sa = saisonVon(), alt = spiele.filter(s => s.anpfiff && saisonVon(s.anpfiff) === sa && berlinIso(s.anpfiff) < heuteIso());
  if (!alt.length) return [];
  const { data, error } = await sb.from('spielberichte').select('mannschaft, spieltag, datum').gte('datum', `${sa.slice(0, 4)}-07-01`);
  if (error) return [];
  return alt.filter(s => !data.some(b => b.mannschaft === s.mannschaft && b.spieltag === s.spieltag)).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff));
}
// Nur Admin: Wünsche an die App, die noch auf eine Antwort warten, älteste zuerst. Beim Schnellstart ist das Profil noch nicht geladen, dann entscheidet zuErledigen
async function offeneWuensche(id = S.ich?.id) {
  if (S.ich?.id === id && !S.ich.admin) return [];
  const { data, error } = await sb.from('wuensche').select('id, profile_id, text').eq('status', 'offen').is('antwort', null).order('erstellt');
  return error ? [] : data;
}
function zuErledigen(spiele, auf, aufgaben, fehlt = [], wuensche = []) {
  if (!vorstand()) return [];
  const bis7 = isoPlus(heuteIso(), 7);
  return [...S.mitglieder.filter(m => m.konto && !m.freigegeben && !istPaechter(m)).map(m => ({ art: 'frei', m, kurz: 'Freigabe' })),
    ...(sportleitung() ? spiele.filter(s => s.anpfiff && new Date(s.anpfiff) > Date.now() && berlinIso(s.anpfiff) <= bis7 && !auf.some(a => a.spiel_id === s.id)).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))
      .map(s => ({ art: 'auf', s, kurz: `Aufstellung ${MANNSCHAFTEN[s.mannschaft]}` })) : []),
    ...fehlt.map(s => ({ art: 'ber', s, kurz: `Spielbericht ${MANNSCHAFTEN[s.mannschaft]}` })),
    ...(S.ich.admin ? wuensche.map(w => ({ art: 'wunsch', w, kurz: wuensche.length > 1 ? `${wuensche.length} Wünsche an die App` : 'Wunsch an die App' })) : []),
    ...aufgaben.filter(a => !a.faellig || a.faellig <= bis7).map(a => ({ art: 'aufg', a, kurz: a.titel }))];
}

// Startfeld: großes Feld im dunklen Kopf mit deinem nächsten Spiel (oder dem letzten Ergebnis), darunter der Balken mit deinem Stand
const heldHtml = ({ ueber, gross, z1, z2, logo, ziel = '' }) => `<div class="held" ${ziel ? `role="link" tabindex="0" ${ziel}` : ''}><p class="ue">${ueber}</p><h1 style="--n:${Math.max(13, gross.length)}">${gross}</h1>
  <div class="hz"><div><p class="z1">${z1}</p><p class="z2">${z2}</p></div>${logo ?? ''}</div></div>`;
function startHtml(d) {
  const { tr, sp: { spiele: sp, orte, auf }, verf, tabs, aufgaben, rb, meinSchnitt, ergSaison, unterwegs, fehlt, wuensche } = d;
  const jetzt = Date.now(), passiv = S.ich.rolle === 'passiv', ort = s => orte.find(x => x.id === s.spielort_id), team = S.ich.mannschaft;
  // Zwischenstand der Heimspiele, bis der Spielbericht da ist
  zeigeTicker(sp.filter(s => !rb?.zeilen.some(b => b.mannschaft === s.mannschaft && b.spieltag === s.spieltag && s.anpfiff && b.datum === berlinIso(s.anpfiff))));
  const kommend = sp.filter(s => s.anpfiff && (new Date(s.anpfiff) > jetzt - 3 * 3600e3 || ticker(s))).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff));
  const naechst = kommend[0], saison = naechst ? saisonVon(naechst.anpfiff) : saisonVon();
  const tagSp = naechst ? kommend.filter(s => s.spieltag === naechst.spieltag && saisonVon(s.anpfiff) === saison) : [];
  const row = naechst && verf.find(v => v.saison === saison && v.spieltag === naechst.spieltag);
  const binDrin = s => auf.find(a => a.spiel_id === s.id && a.profile_id === S.ich.id);
  // Dein Spiel: wo du aufgestellt bist, sonst deine Mannschaft, sonst das erste (Passive: das erste Heimspiel)
  const mein = tagSp.find(s => binDrin(s)?.position < 7) ?? tagSp.find(binDrin) ?? (passiv ? tagSp.find(s => s.heim) : tagSp.find(s => s.mannschaft === team)) ?? naechst;
  const zumSpiel = s => zu('spiele', { aufst: 'spieltag', saison: saisonVon(s.anpfiff), spieltag: s.spieltag, spiel: s.id });
  const paar = s => `${MANNSCHAFTEN[s.mannschaft]} ${s.heim ? 'gegen' : 'bei'}<br>${wieder(s.gegner)}`;
  let held = '', stand = '';
  if (mein) {
    const o = ort(mein), t = tageBisDatum(mein.anpfiff), heute = t <= 0, los = !mein.heim && o ? abfahrt(mein.anpfiff, o.minuten_einfach) : null;
    const lage = verkehrLage(mein, o, unterwegs.verkehr.find(v => v.spiel_id === mein.id)), ab_ = lage?.stau && lage.frueher ? lage.neu : los;
    const deins = passiv ? (mein.heim ? 'Nächstes Heimspiel' : 'Nächstes Spiel') : binDrin(mein) || mein.mannschaft === team ? 'Dein nächstes Spiel' : 'Nächstes Spiel';
    const min = ab_ ? Math.round((ab_ - jetzt) / 6e4) : 0;
    const inZeit = min >= 60 ? `${Math.floor(min / 60)} Std.${min % 60 ? ` ${min % 60} Min.` : ''}` : `${min} Min.`;
    held = heldHtml(heute && ab_ && min > -30 ? { ueber: min > 0 ? `Heute, Abfahrt in ${inZeit}` : 'Heute, jetzt geht es los', gross: `Abfahrt ${fZeit(ab_)}`, z1: paar(mein),
      z2: `Beginn ${fZeit(mein.anpfiff)} Uhr${lage ? lage.stau ? `, <strong>Stau: ${lage.mehr} Minuten länger</strong>` : ', derzeit kein Stau' : ''}`, logo: gegnerBild(mein.gegner, 60), ziel: zumSpiel(mein) }
      : { ueber: heute ? 'Heute wird gekegelt' : `${deins} ${t === 1 ? 'ist morgen' : `am ${tagMonat(mein.anpfiff)}`}`, gross: `${heute ? 'Heute' : wochentag(mein.anpfiff)} ${fZeit(mein.anpfiff)}`, z1: paar(mein),
        z2: `${mein.heim ? 'Heimspiel' : 'Auswärts'}, ${treffText(mein, o)}${mein.heim || o ? ' Uhr' : ''}`, logo: gegnerBild(mein.gegner, 60), ziel: zumSpiel(mein) });
    if (ticker(mein)) held = tick('start', mein);
    const fahrer = unterwegs.mit.find(m => m.spiel_id === mein.id);
    stand = heute && los && o?.adresse && statusAm(row, berlinIso(mein.anpfiff)) !== 'nein' && (fahrer || binDrin(mein))
      ? standBalken(fahrer ? 'Du fährst mit' : binDrin(mein).position < 7 ? 'Du spielst' : 'Du bist Ersatz', fahrer ? `bei ${esc(name(person(fahrer.fahrer_id)))}, ab Halle` : MANNSCHAFTEN[mein.mannschaft], { sym: 'auto', knopf: 'Route', href: esc(routeUrl(o)), ziel: 'target="_blank" rel="noopener"' })
      : meinStandHtml({ saison, st: mein.spieltag, spiele: tagSp, auf, row, fuerTag: berlinIso(mein.anpfiff) });
  } else held = heldHtml({ ueber: 'Gerade steht kein Spiel im Plan', gross: 'Spielpause', z1: 'Der nächste Spielplan', z2: 'erscheint hier, sobald er eingetragen ist' });
  // Bis zwei Tage nach dem Spieltag steht dein letztes Ergebnis oben, außer heute oder morgen wird schon wieder gespielt
  const letzte = rb?.zeilen ?? [], frisch = letzte.length && -tageBisDatum(letzte.at(-1).datum + 'T12:00:00Z') <= 2 && !(naechst && tageBisDatum(naechst.anpfiff) <= 1);
  const ich = `${S.ich.nachname} ${S.ich.vorname}`.trim(), zumBericht = b => zu('schnitt', { schnitt: 'ergebnisse', bericht: b.id });
  const wort = { S: 'gewonnen', U: 'unentschieden', N: 'verloren' };
  const naechsterStand = stand;
  let meinLetztes = null;
  if (frisch) {
    const x = meinLetztes = letzte.find(b => b.erg.some(e => e.name === ich)) ?? letzte.find(b => b.mannschaft === team) ?? letzte[0], e = x.erg.find(r => r.name === ich);
    held = heldHtml({ ueber: `${e ? 'Dein letztes Spiel' : 'Letztes Spiel'} am ${tagMonat(isoTag(x.datum))}`, gross: x.mp_wir == null ? 'Ergebnis' : `${zahl1(x.mp_wir)}:${zahl1(x.mp_gegner)} ${wort[x.st]}`, z1: paar(x),
      z2: x.holz_wir ? `${x.holz_wir}${x.holz_gegner ? ` zu ${x.holz_gegner}` : ''} Kegel` : esc(x.hinweis ?? ''), logo: gegnerBild(x.gegner, 60), ziel: zumBericht(x) });
    const werte = letzte.flatMap(b => b.erg).filter(r => r.gewertet).map(r => r.ges), meineWerte = ergSaison.filter(r => r.gewertet).map(r => r.ges);
    stand = e ? standBalken(`${e.ges} Kegel`, !e.gewertet ? 'Wechsel, zählt nicht zum Schnitt' : e.ges >= Math.max(...werte) ? 'Bestwert am Spieltag' : e.ges >= Math.max(...meineWerte) ? 'dein Bestwert der Saison' : meinSchnitt?.spiele ? `dein Schnitt ist ${n2(meinSchnitt.ges)}` : '', { sym: 'kegel', knopf: 'Alle Werte', ziel: zu('schnitt', { schnitt: 'liste', spieler: ich }) }) : '';
  }
  // Pokal steht statt des Ligaspiels im Kopf, je Mannschaft ein Feld. Das Ligaspiel rückt dann unter „Als Nächstes“
  const pokalOben = pokalStart(mein, frisch);
  if (pokalOben.length) { held = pokalOben.map(p => pokalTeil('start', p, 'pkstart')).join(''); stand = ''; meinLetztes = null; }
  const offen = offeneAntworten(d);
  S.offen = offen.n;
  const amt = zuErledigen(sp, auf, aufgaben, fehlt, wuensche);
  const vorstandZeile = !vorstand() ? '' : ab('', rz(`Vorstand${amt.length ? `, ${amt.length === 1 ? 'eine Sache' : `${amt.length} Dinge`} zu erledigen` : ''}`, { sym: 'schild', unter: amt.length ? esc([...new Set(amt.filter(x => x.art !== 'aufg').map(x => x.kurz)), amt.filter(x => x.art === 'aufg').length > 1 ? `${amt.filter(x => x.art === 'aufg').length} Aufgaben` : amt.find(x => x.art === 'aufg')?.kurz].filter(Boolean).join(', ')) : 'Eintragen, Kasse, Verwalten', klasse: 'einzeilig', ziel: zu('vorstand', { vorstand: null }) }));
  // Die übrigen Spiele des Spieltags
  const spielZeile = s => { const o = ort(s), a = binDrin(s); return rz(wieder(s.gegner), { links: ZEILE_ZEIT(fZeit(s.anpfiff), wochentag(s.anpfiff)), unter: ticker(s) ? `${MANNSCHAFTEN[s.mannschaft]} ${tick('kurz', s, 'span')}` : `${MANNSCHAFTEN[s.mannschaft]} ${s.heim ? 'daheim' : 'auswärts'}, ${treffText(s, o)}`, rechts: a ? `<span class="marke du">${a.position < 7 ? 'du spielst' : 'du bist Ersatz'}</span>` : '', ziel: zumSpiel(s) }); };
  const andere = tagSp.filter(s => s !== mein), we = andere.every(s => [6, 0].includes(isoTag(berlinIso(s.anpfiff)).getUTCDay())), nurHeute = tagSp.every(s => tageBisDatum(s.anpfiff) <= 0);
  const weitere = andere.length ? ab(nurHeute ? 'Heute spielen auch' : we ? 'Am Wochenende spielen auch' : `Am Spieltag ${naechst.spieltag} spielen auch`, andere.map(spielZeile).join('')) : '';
  const ergebnisse = letzte.filter(b => b !== meinLetztes);
  const letzteHtml = ergebnisse.length ? ab(frisch && !pokalOben.length ? 'So spielten die anderen' : `Ergebnisse vom Spieltag ${rb.spieltag}`, ergebnisse.map(b => rz(`${MANNSCHAFTEN[b.mannschaft]} ${b.heim ? 'gegen' : 'bei'} ${wieder(b.gegner)}`, {
    unter: b.best ? `${esc(schoenerName(b.best.name))} ${b.best.ges} Kegel` : esc(b.hinweis ?? ''), rechts: b.mp_wir == null ? '' : `<span class="erg ${b.st}">${zahl1(b.mp_wir)}:${zahl1(b.mp_gegner)}</span>`, ziel: zumBericht(b) })).join('')) : '';
  // Spieler des Spieltags: ohne Abstimmung, wer am weitesten über dem eigenen Schnitt lag
  const sds = rb?.helden ?? [], zurListe = x => zu('schnitt', { schnitt: 'liste', spieler: x.name }), plus = x => `+${Math.max(1, Math.round(x.plus))}`;
  const sdsHtml = sds.length ? ab('Spieler des Spieltags', `<button type="button" class="sds1" ${zurListe(sds[0])}><b>${esc(schoenerName(sds[0].name))}</b><strong>${plus(sds[0])}</strong><small>${sds[0].ges} Kegel bei einem Schnitt von ${Math.round(sds[0].schnitt)}, ${MANNSCHAFTEN[sds[0].mannschaft]}</small></button>
    ${sds.slice(1).map((x, i) => `<button type="button" class="sdsz" ${zurListe(x)}><span class="nr">${i + 2}</span><span class="t"><b>${esc(schoenerName(x.name))}</b><small>${x.ges} bei Schnitt ${Math.round(x.schnitt)}</small></span><b class="plus">${plus(x)}</b></button>`).join('')}
    <p class="fussz">Ohne Abstimmung: wer am weitesten über dem eigenen Schnitt lag. Dabei ist, wer in dieser Saison schon drei gewertete Spiele hatte.</p>`, { rechts: `Spieltag ${rb.spieltag}`, klasse: 'sds' }) : '';
  const alsNaechstes = (frisch || pokalOben.length) && naechst ? ab('Als Nächstes', `${spielZeile(mein)}${naechsterStand}${andere.map(spielZeile).join('')}`, { klasse: 'mitstand' }) : '';
  // Drei Zahlen: Tabellenplatz, eigener Schnitt, nächster Geburtstag
  const tm = team && tabs.some(x => x.mannschaft === team) ? team : tabs[0]?.mannschaft, wir = tabs.find(x => x.mannschaft === tm)?.daten.tabelle.find(r => istWir(r.team));
  const fest = anstehendeFeste(S.mitglieder.filter(m => m.freigegeben || !m.konto), 366)[0];
  const zahl = (gross, klein, ziel) => `<button type="button" ${ziel}><b>${gross}</b><small>${klein}</small></button>`;
  const zahlen = [wir ? zahl(`${wir.pl}.`, `Platz ${MANNSCHAFTEN[tm]}`, zu('schnitt', { schnitt: 'tabelle', tabM: tm, tabST: null, tabTeil: null })) : '',
    meinSchnitt?.spiele ? zahl(n2(meinSchnitt.ges), 'dein Schnitt', zu('schnitt', { schnitt: 'liste', spieler: ich })) : '',
    fest ? zahl(fest.inTagen === 0 ? 'Heute' : fest.inTagen === 1 ? 'Morgen' : fest.datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }), `${esc(fest.p.vorname)} ${esc(fest.p.nachname)} ${fest.art === 'geburtstag' ? 'hat Geburtstag' : `ist ${fest.jahre} Jahre dabei`}`, zu('einsatz', { termine: 'geburtstage' })) : ''].filter(Boolean);
  const zahlenHtml = zahlen.length ? `<section class="ab zahlen">${zahlen.join('')}</section>` : '';
  const binde = () => {
    bindeDoch(news);
    $('#liedStart')?.addEventListener('submit', e => speichereLied(e, news));
    document.querySelector('[data-liednein]')?.addEventListener('click', async e => {
      e.target.disabled = true;
      const error = await merkeLied();
      toast(error ? error.message : 'Erledigt, beim nächsten Heimspiel fragen wir wieder', !!error);
      news();
    });
    document.querySelectorAll('[data-trein]').forEach(b => b.onclick = async () => {
      document.querySelectorAll('[data-trein]').forEach(x => { x.disabled = true; });
      await pruef(sb.from('training').insert({ uhrzeit: +b.dataset.trein, profile_id: S.ich.id, datum: tr.tag }), `Eingetragen für ${b.dataset.trein} Uhr`).then(() => S.beantwortet.add('training'), () => {});
      news();
    });
    document.querySelectorAll('[data-startantwort]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      const id = +b.dataset.startantwort, alt = d.antworten.find(a => a.termin_id === id && a.profile_id === S.ich.id);
      await pruef(sb.from('termin_antworten').upsert({ termin_id: id, profile_id: S.ich.id, status: b.dataset.status, personen: alt?.personen ?? 1,
        kommentar: alt?.kommentar ?? '', geaendert: new Date().toISOString() }, { onConflict: 'termin_id,profile_id' }), `${b.dataset.status === 'ja' ? 'Du kommst' : 'Du kommst nicht'}. Ändern unter Verein → Termine`).catch(() => {});
      news();
    });
    bindeDuelle(news);
    document.querySelectorAll('[data-zeig]').forEach(b => b.onclick = () => { S.sub.springe = b.dataset.zeig; springe(); });
  };
  const amtKnopf = S.ich.admin ? `<button type="button" class="adminknopf" ${zu('admin', { admin: null })}>${symbol('schild')}Admin</button>` : istPaechter(S.ich) ? `<button type="button" class="adminknopf" ${zu('kegelstueble', { ks: 'bahn', bahn: null })}>${symbol('kegel')}Kegelstüble</button>` : '';
  return { html: `<div class="kopfteil"><div class="vzeile ${amtKnopf ? 'mitamt' : ''}"><img src="icons/icon-192.png" alt="" width="36" height="36"><span>${esc(VEREIN)}</span><div class="vkn"><a class="adminknopf" href="${HOMEPAGE_URL}" ${neuesFenster} aria-label="Zur Homepage des Vereins">Homepage${symbol('rechts')}</a>${amtKnopf}</div></div>${held}${streamKnopf(sp)}${stand}</div>
    ${neuesZeile()}${offen.html ? ab('Wartet auf deine Antwort', offen.html, { zahl: offen.n, klasse: 'fragen' }) : ''}
    ${festeHtml()}${vorstandZeile}${alsNaechstes}${sdsHtml}${letzteHtml}${frisch || pokalOben.length ? '' : weitere}${zahlenHtml}
    <div id="pushHinweis">${pushHinweisHtml()}</div>`, binde };
}

// ---------- Geburtstage und Jubiläen ----------
// Glückwunsch auf der Startseite, nur am Tag selbst (alle anderen stehen unter Termine)
function festeHtml() {
  const heute = anstehendeFeste(S.mitglieder.filter(m => m.freigegeben || !m.konto), 1).filter(f => f.inTagen === 0);
  const zeile = f => f.art === 'geburtstag' ? `🎂 <strong>${esc(name(f.p))}</strong> wird heute ${f.datum.getFullYear() - Number(f.p.geburtstag.slice(0, 4))}!` : `🎉 <strong>${esc(name(f.p))}</strong> ist seit ${f.jahre} Jahren im Verein!`;
  return heute.length ? `<div class="karte feste heute">${heute.map(f => `<p>${zeile(f)} Herzlichen Glückwunsch!</p>`).join('')}</div>` : '';
}

// ---------- Erinnerung an Termine und Arbeitseinsätze ----------
// erinnerung_am: Zeitpunkt der Push (null = keine), erinnert_am: zuletzt verschickt. Versand: Push-Funktion, Typ „termin_erinnerung“, alle 15 Minuten
const lokal = d => new Intl.DateTimeFormat('sv-SE', { ...TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(d)).replace(' ', 'T');
const erinnerungText = d => `${kurzTag(d)}, ${fZeit(d)} Uhr`;
// x: gespeicherter Eintrag oder Entwurf (erin/erin_zeit aus dem Formular); std: Standard-Zeitpunkt als Ortszeit
function erinnerungWahl(x, std) {
  if (x?.erin) return [x.erin, x.erin_zeit ?? ''];
  if (!x?.id) return ['standard', ''];
  if (!x.erinnerung_am) return [std && berlinZeit(std) <= new Date() ? 'standard' : 'keine', ''];
  return lokal(x.erinnerung_am) === std ? ['standard', ''] : ['eigen', lokal(x.erinnerung_am)];
}
function erinnerungHtml(x, std) {
  const [wahl, zeit] = erinnerungWahl(x, std);
  return `<div class="erinnerung"><label>Erinnerung per Push<select name="erin">${[['standard', 'Standard'], ['eigen', 'Eigener Zeitpunkt'], ['keine', 'Keine Erinnerung']].map(([w, t]) => `<option value="${w}" ${w === wahl ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="erinzeit" ${wahl === 'eigen' ? '' : 'hidden'}>Erinnern am<input type="datetime-local" name="erin_zeit" value="${zeit}"></label>
    <p class="klein grau erinhinweis"></p></div>`;
}
// std(): Standard-Zeitpunkt aus den aktuellen Formularfeldern; an: wer die Erinnerung bekommt
function bindeErinnerung(form, std, an, regel) {
  if (!form) return;
  const zeige = () => {
    const w = form.erin.value, s = std(), feld = form.erin_zeit;
    if (w === 'eigen' && !feld.value && s && berlinZeit(s) > new Date()) feld.value = s;   // mit dem Vorschlag beginnen
    feld.closest('label').hidden = w !== 'eigen'; feld.required = w === 'eigen';
    form.querySelector('.erinhinweis').textContent = w === 'keine' ? 'Es wird keine Erinnerung verschickt.'
      : w === 'eigen' ? `Geht an ${an}. Auf etwa 15 Minuten genau.`
      : !s ? `${regel} Geht an ${an}.`
      : berlinZeit(s) <= new Date() ? 'Der Standard-Zeitpunkt ist schon vorbei, es wird keine Erinnerung verschickt. Bei Bedarf „Eigener Zeitpunkt“ wählen.'
      : `${erinnerungText(berlinZeit(s))} an ${an}.`;
  };
  form.addEventListener('input', zeige); form.addEventListener('change', zeige); zeige();
}
// Zeitpunkt zum Speichern; undefined = Eingabe passt nicht (Meldung ist schon gezeigt)
function erinnerungAus(form, std, beginn, alt) {
  const w = form.erin.value;
  if (w === 'keine') return null;
  const d = w === 'eigen' ? berlinZeit(form.erin_zeit.value) : berlinZeit(std), bleibt = alt?.erinnerung_am && +new Date(alt.erinnerung_am) === +d;
  if (w === 'standard') return d > new Date() || bleibt ? d.toISOString() : null;
  if (!bleibt && d <= new Date()) { toast('Der Zeitpunkt für die Erinnerung liegt in der Vergangenheit.', true); return undefined; }
  if (d >= beginn) { toast('Die Erinnerung muss vor dem Beginn liegen.', true); return undefined; }
  return d.toISOString();
}
const schonErinnert = x => !!x.erinnert_am && !!x.erinnerung_am && new Date(x.erinnert_am) >= new Date(x.erinnerung_am);
const erinnerungZeile = x => vorstand() && x.erinnerung_am ? `<p class="klein grau">🔔 ${schonErinnert(x) ? `Erinnert am ${erinnerungText(x.erinnert_am)}` : `Erinnerung ${erinnerungText(x.erinnerung_am)}`}</p>` : '';

// ---------- Vereinstermine ----------
const STATUS_TERMIN = { ja: ['✅', 'Ich komme'], vielleicht: ['🤔', 'Vielleicht'], nein: ['❌', 'Ich kann nicht'] };
function termineHtml(termine, antworten) {
  const jetzt = Date.now();
  const kommend = termine.filter(t => terminEnde(t) > jetzt - 6 * 3600000);
  const vorbei = termine.filter(t => terminEnde(t) <= jetzt - 6 * 3600000).reverse();
  const mitglieder = S.mitglieder.filter(m => m.freigegeben && m.konto);
  const karte = (t, aktiv) => {
    const an = antworten.filter(a => a.termin_id === t.id);
    const meine = an.find(a => a.profile_id === S.ich.id);
    const ja = an.filter(a => a.status === 'ja'), vl = an.filter(a => a.status === 'vielleicht'), nein = an.filter(a => a.status === 'nein');
    const personen = ja.reduce((x, a) => x + a.personen, 0);
    const offen = mitglieder.filter(m => !an.some(a => a.profile_id === m.id));
    const fristVorbei = t.zusage_bis && new Date(t.zusage_bis + 'T23:59:59') < jetzt;
    const darf = aktiv && !fristVorbei;
    const nameMit = a => `${esc(name(person(a.profile_id)))}${a.personen > 1 ? ` <span class="klein">(+${a.personen - 1})</span>` : ''}${a.kommentar ? ` <span class="kommentar">„${esc(a.kommentar)}“</span>` : ''}`;
    return `<div class="karte feed termin ${aktiv ? '' : 'beendet'}" data-termin-karte="${t.id}">
      ${vorstand() ? `<details class="mehr"><summary aria-label="Mehr">···</summary><div class="mehrmenue"><button class="link" data-tedit="${t.id}">Bearbeiten</button><button class="link rot" data-tdel="${t.id}">Termin löschen</button></div></details>` : ''}
      <h3>${esc(t.titel)}</h3>
      <p class="termininfo">${terminZeit(t)}${t.ort ? `, ${esc(t.ort)}` : ''}${t.zusage_bis && aktiv ? `<br>Zusagen bis ${wochentag(isoTag(t.zusage_bis))}, ${tagMonat(isoTag(t.zusage_bis))}` : ''}</p>
      ${t.beschreibung ? `<p class="text">${esc(t.beschreibung).replace(/\n/g, '<br>')}</p>` : ''}
      ${darf ? `<div class="drei">${Object.entries(STATUS_TERMIN).map(([st, [z]]) =>
        `<button class="${meine?.status === st ? 'an ' + st : ''}" data-tantwort="${t.id}" data-status="${st}">${z} ${{ ja: 'Komme', vielleicht: 'Vielleicht', nein: 'Nein' }[st]}</button>`).join('')}</div>
        ${meine && meine.status !== 'nein' ? `<form class="terminExtra" data-termin="${t.id}"><label>Personen inkl. dir<input type="number" name="personen" min="1" max="10" value="${meine.personen}"></label>
          <label>Kommentar<input name="kommentar" maxlength="120" value="${esc(meine.kommentar)}" placeholder="z. B. komme später"></label><button class="btn zweit klein">Speichern</button></form>` : ''}`
        : meine ? `<p class="klein">Deine Antwort: ${STATUS_TERMIN[meine.status][0]} ${STATUS_TERMIN[meine.status][1]}</p>` : ''}
      ${aktiv ? erinnerungZeile(t) : ''}
      <details class="hilfe wer"><summary><strong>${personen}</strong> ${personen === 1 ? 'kommt' : 'kommen'}${vl.length ? `, ${vl.length} vielleicht` : ''}${nein.length ? `, ${nein.length} nein` : ''}, ${offen.length} offen</summary>
        ${ja.length ? `<p class="klein"><strong>✅ Zusagen:</strong> ${ja.map(nameMit).join(', ')}</p>` : ''}
        ${vl.length ? `<p class="klein"><strong>🤔 Vielleicht:</strong> ${vl.map(nameMit).join(', ')}</p>` : ''}
        ${nein.length ? `<p class="klein"><strong>❌ Absagen:</strong> ${nein.map(nameMit).join(', ')}</p>` : ''}
        ${offen.length ? `<p class="klein grau"><strong>Noch keine Antwort:</strong> ${offen.map(m => esc(name(m))).join(', ')}</p>` : ''}
      </details>
      <div class="einsatzfuss"><button type="button" class="btn zweit klein" data-tpdf="${t.id}">Als PDF</button></div>
    </div>`;
  };
  return `${kommend.map(t => karte(t, true)).join('')}
    ${vorbei.length ? `<details class="karte"><summary>Vergangene Termine (${vorbei.length})</summary>${vorbei.map(t => karte(t, false)).join('')}</details>` : ''}`;
}

// Ein Vereinstermin als PDF: Angaben, Zusagen mit Personen und Kommentar, Vielleicht, Absagen, noch offen
function terminPdf(t, antworten) {
  const nm = a => name(person(a.profile_id)), alle = antworten.filter(a => a.termin_id === t.id).sort((a, b) => nm(a).localeCompare(nm(b), 'de'));
  const [ja, vielleicht, nein] = ['ja', 'vielleicht', 'nein'].map(x => alle.filter(a => a.status === x)), personen = ja.reduce((x, a) => x + a.personen, 0);
  const offen = S.mitglieder.filter(m => m.freigegeben && m.konto && !alle.some(a => a.profile_id === m.id)).map(name).sort((a, b) => a.localeCompare(b, 'de'));
  return pdf({ titel: t.titel, unter: 'Vereinstermin', rechts: tagText(t.beginn), datei: `Termin_${dateiName(t.titel)}_${berlinIso(t.beginn)}.pdf` }, doc => {
    angaben(doc, [['Wann', terminZeit(t, tagLang)], ['Ort', t.ort], ['Zusagen bis', t.zusage_bis ? tagLang(t.zusage_bis) : '']], t.beschreibung);
    kennzahlen(doc, [[personen, personen === 1 ? 'Person kommt' : 'Personen kommen'], [vielleicht.length, 'vielleicht'], [nein.length, 'abgesagt'], [offen.length, 'ohne Antwort']]);
    if (ja.length) tabelle(doc, { titel: 'Zusagen', spalten: [{ kopf: 'Nr.', breite: 12, rechts: true, grau: true }, { kopf: 'Name', breite: 62, fett: true }, { kopf: 'Personen', breite: 22, mitte: true }, { kopf: 'Kommentar' }],
      zeilen: ja.map((a, i) => [i + 1, nm(a), a.personen, a.kommentar]) });
    // Listen ohne Kommentar brauchen keine Tabelle, da reichen die Namen
    const namen = (was, l) => { if (l.length) { ueberschrift(doc, was); absatz(doc, l.join(', ')); } };
    for (const [was, l] of [['Vielleicht', vielleicht], ['Abgesagt', nein]]) {
      if (l.some(a => a.kommentar)) tabelle(doc, { titel: was, spalten: [{ kopf: 'Name', breite: 74, fett: true }, { kopf: 'Kommentar' }], zeilen: l.map(a => [nm(a), a.kommentar]) }); else namen(was, l.map(nm));
    }
    namen('Noch ohne Antwort', offen);
  });
}

function bindeTermine(termine, antworten, neu = termineTab) {
  document.querySelectorAll('[data-tpdf]').forEach(b => bindePdf(b.id = 'tpdf' + b.dataset.tpdf, () => terminPdf(termine.find(x => x.id === +b.dataset.tpdf), antworten)));
  const tf = $('#terminForm'), tStd = () => erinnerungStandard({ tag: tf.datum.value, frist: tf.zusage_bis.value || null });
  bindeErinnerung(tf, tStd, 'alle, die noch nicht geantwortet haben', '2 Tage vor „Zusagen bis“ um 18 Uhr, ohne Frist 3 Tage vor dem Termin.');
  tf?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formDaten(e.target);
    const beginn = berlinZeit(`${f.datum}T${f.zeit}`);
    const ende = f.ende_datum ? berlinZeit(`${f.ende_datum}T${f.ende_zeit || '23:59'}`) : f.ende_zeit ? berlinZeit(`${f.datum}T${f.ende_zeit}`) : null;
    if (ende && ende < beginn) return toast('Das Ende liegt vor dem Beginn.', true);
    const t = { beginn: beginn.toISOString(), ende: ende?.toISOString() ?? null };
    const alt = S.sub.terminEdit, erinnerung_am = erinnerungAus(tf, tStd(), beginn, alt);
    if (erinnerung_am === undefined) return;
    const felder = { titel: f.titel.trim(), ...t, ort: f.ort.trim(), beschreibung: f.beschreibung.trim(), zusage_bis: f.zusage_bis || null, erinnerung_am };
    if (alt) await pruef(sb.from('termine').update(felder).eq('id', alt.id), 'Termin gespeichert');
    else await pruef(sb.from('termine').insert({ ...felder, erstellt_von: S.ich.id }), 'Termin angelegt');
    if (f.push) await sendePush(`📅 ${alt ? 'Geändert: ' : ''}${f.titel.trim()}`, `${terminZeit(t)}${f.ort ? ', ' + f.ort.trim() : ''}. ${alt ? 'Bitte die neuen Angaben in der App ansehen.' : 'Bitte in der App zu- oder absagen.'}`, '?tab=einsatz&sub=termine', null, 'termine', 'termine');
    if (alt) S.sub.springe = `[data-termin-karte="${alt.id}"]`;
    S.sub.terminEdit = null;
    neu();
  });
  document.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => {
    S.sub.terminEdit = termine.find(x => x.id === +b.dataset.tedit); S.sub.termine = 'termine'; S.sub.springe = '#terminNeuBox'; neu();
  });
  $('#terminAbbruch')?.addEventListener('click', () => { S.sub.terminEdit = null; S.sub.terminNeu = false; neu(); });
  document.querySelectorAll('[data-tantwort]').forEach(b => b.onclick = async () => {
    const tid = +b.dataset.tantwort, st = b.dataset.status;
    const alt = antworten.find(a => a.termin_id === tid && a.profile_id === S.ich.id);
    if (alt?.status === st) await pruef(sb.from('termin_antworten').delete().eq('termin_id', tid).eq('profile_id', S.ich.id));
    else await pruef(sb.from('termin_antworten').upsert({ termin_id: tid, profile_id: S.ich.id, status: st, personen: alt?.personen ?? 1,
      kommentar: alt?.kommentar ?? '', geaendert: new Date().toISOString() }, { onConflict: 'termin_id,profile_id' }));
    neu();
  });
  document.querySelectorAll('.terminExtra').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f);
    await pruef(sb.from('termin_antworten').update({ personen: Math.min(10, Math.max(1, +d.personen || 1)), kommentar: d.kommentar.trim(), geaendert: new Date().toISOString() })
      .eq('termin_id', +f.dataset.termin).eq('profile_id', S.ich.id), 'Gespeichert');
    neu();
  });
  document.querySelectorAll('[data-tdel]').forEach(b => b.onclick = async () => {
    if (!confirm('Termin mit allen Antworten löschen?')) return;
    await pruef(sb.from('termine').delete().eq('id', b.dataset.tdel), 'Gelöscht'); neu();
  });
}

// ---------- Abstimmungen ----------
const wartetAufStimme = (u, stimmen) => (!u.ende || new Date(u.ende) > Date.now()) && !stimmen.some(x => x.umfrage_id === u.id && x.profile_id === S.ich.id);
function umfragenHtml(umfragen, stimmen) {
  const jetzt = Date.now();
  const karte = u => {
    const offen = !u.ende || new Date(u.ende) > jetzt;
    const st = stimmen.filter(x => x.umfrage_id === u.id);
    const teilnehmer = new Set(st.map(x => x.profile_id)).size;
    const max = Math.max(1, ...u.optionen.map((_, i) => st.filter(x => x.option === i).length));
    return `<article class="eintrag umfrage ${offen ? '' : 'beendet'}" id="umfrage-${u.id}">
      ${vorstand() ? `<details class="mehr"><summary aria-label="Mehr">···</summary><div class="mehrmenue"><button class="link rot" data-udel="${u.id}">Abstimmung löschen</button></div></details>` : ''}
      <h3>${esc(u.frage)}</h3>
      <div class="meta">Abstimmung${offen ? (u.ende ? ` bis ${wochentag(u.ende)}, ${tagMonat(u.ende)}, ${fZeit(u.ende)} Uhr` : '') : ', beendet'}</div>
      ${u.optionen.map((o, i) => {
        const wer = st.filter(x => x.option === i);
        const ich = wer.some(x => x.profile_id === S.ich.id);
        return `<button class="option ${ich ? 'gewaehlt' : ''}" data-u="${u.id}" data-o="${i}" ${offen ? '' : 'disabled'}>
          <span class="balken" style="width:${Math.round(wer.length / max * 100)}%"></span>
          <span class="otext">${ich ? '✔ ' : ''}${esc(o)}</span><span class="ozahl">${wer.length}</span></button>
`;
      }).join('')}
      <details class="hilfe wer"><summary><strong>${teilnehmer}</strong> ${teilnehmer === 1 ? 'Mitglied hat' : 'Mitglieder haben'} abgestimmt${u.mehrfach ? ', mehrere Antworten möglich' : ''}</summary>
        ${u.optionen.map((o, i) => `<p class="klein"><strong>${esc(o)}:</strong> ${st.filter(x => x.option === i).map(x => esc(name(person(x.profile_id)))).join(', ') || '–'}</p>`).join('')}${offen ? '<p class="klein grau">Nochmal tippen nimmt die Antwort zurück.</p>' : ''}</details>
    </article>`;
  };
  const offene = umfragen.filter(u => !u.ende || new Date(u.ende) > jetzt), alte = umfragen.filter(u => u.ende && new Date(u.ende) <= jetzt);
  return `${offene.map(karte).join('')}
    ${alte.length ? `<details class="eintrag klappz"><summary>Beendete Abstimmungen (${alte.length})</summary>${alte.map(karte).join('')}</details>` : ''}`;
}

function bindeUmfragen(umfragen, stimmen) {
  document.querySelectorAll('[data-umfauf]').forEach(b => b.onclick = async () => {
    (S.umfrageAuf ??= new Set()).add(+b.dataset.umfauf); S.sub.springe = `#umfrage-${b.dataset.umfauf}`;
    await news(); springe();
  });
  document.querySelectorAll('[data-u]').forEach(b => b.onclick = async () => {
    const uid = +b.dataset.u, opt = +b.dataset.o, u = umfragen.find(x => x.id === uid);
    const meine = stimmen.filter(x => x.umfrage_id === uid && x.profile_id === S.ich.id);
    if (meine.some(x => x.option === opt)) {
      await pruef(sb.from('umfrage_stimmen').delete().eq('umfrage_id', uid).eq('profile_id', S.ich.id).eq('option', opt));
    } else {
      if (!u.mehrfach && meine.length) await pruef(sb.from('umfrage_stimmen').delete().eq('umfrage_id', uid).eq('profile_id', S.ich.id));
      await pruef(sb.from('umfrage_stimmen').insert({ umfrage_id: uid, profile_id: S.ich.id, option: opt }), b.closest('.wahlen') ? `Danke. ${u.mehrfach ? 'Weitere Antworten und das' : 'Das'} Ergebnis unter „Neues aus dem Verein“` : undefined);
    }
    news();
  });
  document.querySelectorAll('[data-udel]').forEach(b => b.onclick = async () => {
    if (!confirm('Abstimmung samt Stimmen löschen?')) return;
    await pruef(sb.from('umfragen').delete().eq('id', b.dataset.udel), 'Gelöscht'); news();
  });
}

// ---------- Training ----------
// Eintragen (umfrage): wann komme ich. Live (live): wer spielt gerade und wer hat gespielt, für alle. Ergebnisse (schnitt): eigener Schnitt,
// einzelne Würfe und Saison. Duell (duell): Trainings-Duelle. Dazu die Trainings-Schnittliste unter Statistik (liste)
// Woche um den Regeltag: verlegt wird auf Mo–Sa
const ladeTraining = (regel, id) => Promise.all([
  pruef(sb.from('training_tage').select('*').gte('regeltag', regel).order('regeltag')),
  pruef(sb.from('training').select('*').gte('datum', isoPlus(regel, -1)).lte('datum', isoPlus(regel, 4)).order('created_at')),
  pruef(sb.from('training_ergebnisse').select('id, datum, ges').eq('profile_id', id).gte('datum', `${saisonVon().slice(0, 4)}-07-01`).order('id')),
]);
async function training() {
  if (S.sub.training === 'wuerfe') { S.sub.training = 'schnitt'; zeigeMenue(); }   // Adresse aus der Nachricht „Deine Würfe sind da“
  const sub = S.sub.training ?? 'umfrage';
  if (sub === 'duell') return duellSeite();
  if (sub === 'verlauf') return verlaufSeite();
  if (sub === 'schnitt') {
    zeigeFuer('training')(await meineTrainingsHtml()); bindeTrainingErgebnisse();
    if (S.sub.trForm) { S.sub.trForm = false; $('#trErgForm')?.closest('.ab').scrollIntoView(); }
    return;
  }
  if (sub === 'liste') { zeigeFuer('training')(await trainingsListeHtml()); bindeTrainingErgebnisse(); return; }
  if (sub === 'live') { const [zuordnen, videos] = await Promise.all([wurfKarte(), videoListe()]); zeigeFuer('training')(videos + werSpieltKarte(['training']) + zuordnen); bindeWuerfe(); return; }
  const regel = trainingstag();
  const [[planAlle, woche, ergMein], bahnHtml, fleissHtml, wurfListe] = await Promise.all([ladeTraining(regel, S.ich.id), bahnmeldungenHtml(), fleissKarte(), wurfOffene()]);
  const ohneNamen = wurfListe.filter(d => !d.profile_id).length;
  // Ist der Trainingstag vorbei, steht schon das nächste Training da; eintragen geht erst ab Sonntag 12 Uhr
  const planTag = r => trainingAus(r, planAlle.find(t => t.regeltag === r));
  const letztes = planTag(regel), warten = heuteIso() > letztes.tag, tr = warten ? planTag(isoPlus(regel, 7)) : letztes, plan = vorstand() ? planAlle : [];
  const tag = tr.tag, eintraege = woche.filter(e => e.datum === tag), wt = wochentag(isoTag(tag));
  const offen = !warten && !tr.ausfall && umfrageOffen(new Date(), tag);
  const startAm = iso => `${wochentag(isoTag(iso))}, ${tagMonat(isoTag(iso)).replace(' ', '&nbsp;')}`;
  const meine = woche.filter(e => e.datum === letztes.tag && e.profile_id === S.ich.id);
  // Nach der Trainingszeit: Ergebnis gleich hier eintragen, solange für den Tag noch keins da ist
  const jetztStd = +new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()).replace(/\D/g, '');
  const vorbei = meine.length && (warten || heuteIso() === tag && jetztStd >= Math.min(...meine.map(m => m.uhrzeit)) + 1);
  const ergebnisKarte = vorbei && !ergMein.some(e => e.datum === letztes.tag) ? ab(`Dein Ergebnis vom ${wochentag(isoTag(letztes.tag))}`, `
      <form id="trErgForm"><input type="hidden" name="datum" value="${letztes.tag}"><div id="trDa"></div>
        <div id="durchgaenge">${durchgangKurz(0)}</div>
        <div class="knopfzeile"><button type="button" class="btn zweit" id="dgPlus">+ Durchgang</button><button class="btn">Speichern</button></div></form>`, { klasse: 'polster' }) : '';
  const hinweise = `${tr.verlegt ? `<p class="hinw">${warten ? 'Nächste' : 'Diese'} Woche verlegt, sonst ${wochentag(isoTag(tr.regel))}.</p>` : ''}${tr.hinweis ? `<p class="hinw stark">${esc(tr.hinweis)}</p>` : ''}`;
  const uhr = h => {
    const da = eintraege.filter(e => e.uhrzeit === h), ich = da.some(e => e.profile_id === S.ich.id), voll = da.length >= MAX_PRO_UHRZEIT;
    const andere = da.filter(e => e.profile_id !== S.ich.id), plaetze = Math.max(MAX_PRO_UHRZEIT, da.length);
    const knopf = ich ? (offen ? `<button type="button" class="btn zweit" data-aus="${h}">Austragen</button>` : '') : voll ? '<span class="voll">voll</span>' : !offen || !UHRZEITEN.includes(h) ? ''
      : meine.length ? `<button type="button" class="btn zweit" data-wechsel="${h}">Wechseln</button>` : `<button type="button" class="btn" data-ein="${h}">Eintragen</button>`;
    return `<div class="uhr ${ich ? 'ich' : ''}"><div class="uk"><b>${h} Uhr</b>${plaetze <= 6 ? `<span class="kegelr" role="img" aria-label="${da.length} von ${MAX_PRO_UHRZEIT} Plätzen belegt">${Array.from({ length: plaetze }, (_, i) =>
        kegelBild(ich && i === andere.length ? 'du' : i < da.length ? 'belegt' : 'frei')).join('')}</span>` : `<span>${da.length} von ${MAX_PRO_UHRZEIT}</span>`}${knopf}</div>
      <p class="${da.length ? '' : 'grau'}">${da.length ? [ich ? '<strong>Du</strong>' : '', ...andere.map(e => nameP(e.profile_id).replace(' ', '&nbsp;'))].filter(Boolean).join(', ') : `Noch alle ${MAX_PRO_UHRZEIT === 4 ? 'vier ' : ''}Plätze frei`}</p></div>`;
  };
  const uhren = [...new Set([...UHRZEITEN, ...eintraege.map(e => e.uhrzeit)])].sort((x, y) => x - y);
  const schnittTr = ergMein.length ? n2(ergMein.reduce((s, e) => s + e.ges, 0) / ergMein.length) : '', andereDa = eintraege.filter(e => e.profile_id !== S.ich.id);
  zeigeFuer('training')(`<div data-trlive>${trainingLiveZeile()}</div>${ohneNamen ? ab('', rz('Wer hat das gespielt?', { sym: 'ziel', unter: `${ohneNamen} ${ohneNamen === 1 ? 'Durchgang' : 'Durchgänge'} noch ohne Namen`, ziel: zu('training', { training: 'live' }) })) : ergebnisKarte}
    <section class="ab trtagk"><h2 class="gross">${tr.ausfall ? 'Kein Training' : `${wt}, ${tagMonat(isoTag(tag))}`}</h2>
      ${tr.ausfall ? `<p class="hinw">Das Training am ${fTag(tr.regel)} fällt aus. Die nächste Umfrage startet am ${startAm(isoPlus(tr.regel, 5))}, 12 Uhr.</p>${hinweise}`
        : warten ? `${hinweise}<p class="hinw stark">Eintragen kannst du dich ab ${startAm(isoPlus(tr.regel, -2))}, 12 Uhr.</p><p class="hinw">Zeiten: ${UHRZEITEN.join(', ').replace(/, (\d+)$/, ' und $1')} Uhr, je ${MAX_PRO_UHRZEIT} Plätze.</p>`
        : `${hinweise}<p class="hinw">${offen ? `Eintragen geht bis ${wt}, ${Math.max(...UHRZEITEN)} Uhr.` : 'Die Umfrage ist geschlossen. Die nächste startet am Sonntag um 12 Uhr.'}</p>${uhren.map(uhr).join('')}`}</section>
    ${fleissHtml}
    ${ab('Nach dem Training', `${ergebnisKarte && !ohneNamen ? '' : rz('Ergebnis eintragen', { sym: 'stift', unter: schnittTr ? `Dein Schnitt im Training liegt bei ${schnittTr}` : 'Gesamt je Durchgang, der Rest ist freiwillig', ziel: zu('training', { training: 'schnitt', wurf: null, wer: null, trForm: true }) })}
      <details class="klappz bahnmeld"><summary>${symbol('werkzeug', 'l')}Problem an der Bahn melden</summary>${BAHN_FORM}</details>`)}
    ${bahnHtml}
    ${vorstand() ? ab('Für den Vorstand', `${offen && andereDa.length ? `<details class="klappz"><summary>${symbol('leute', 'l')}Andere austragen</summary>${andereDa.sort((x, y) => x.uhrzeit - y.uhrzeit).map(e => `<div class="verfzeile"><span><b>${nameP(e.profile_id)}</b><small>${e.uhrzeit} Uhr</small></span><button type="button" class="btn klein zweit" data-raus="${e.id}">Austragen</button></div>`).join('')}</details>` : ''}
      ${trainingsplanHtml(tr, plan)}`) : ''}`);
  bindeTrainingsplan(); bindeWuerfe();
  bindeTrainingErgebnisse(durchgangKurz);
  bindeBahn(training);
  document.querySelectorAll('[data-ein]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').insert({ uhrzeit: +b.dataset.ein, profile_id: S.ich.id, datum: tag }), 'Eingetragen').catch(() => {});
    training();
  });
  // Wechseln: austragen und neu eintragen; klappt das Eintragen nicht (gerade voll geworden), kommt der alte Platz zurück
  document.querySelectorAll('[data-wechsel]').forEach(b => b.onclick = async () => {
    const alt = meine[0].uhrzeit, neu = +b.dataset.wechsel, platz = uhrzeit => sb.from('training').insert({ uhrzeit, profile_id: S.ich.id, datum: tag });
    document.querySelectorAll('[data-wechsel], [data-aus]').forEach(x => { x.disabled = true; });
    const weg = await sb.from('training').delete().eq('datum', tag).eq('uhrzeit', alt).eq('profile_id', S.ich.id);
    if (weg.error) toast(weg.error.message, true);
    else {
      const { error } = await platz(neu);
      if (!error) toast(`Gewechselt auf ${neu} Uhr`, 'ok');
      else {
        const zurueck = await platz(alt);
        toast(zurueck.error ? 'Wechsel nicht möglich. Bitte neu eintragen.' : `Wechsel nicht möglich. Du bleibst um ${alt} Uhr eingetragen.`, true);
      }
    }
    training();
  });
  document.querySelectorAll('[data-aus]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').delete().eq('datum', tag).eq('uhrzeit', +b.dataset.aus).eq('profile_id', S.ich.id), 'Ausgetragen');
    training();
  });
  document.querySelectorAll('[data-raus]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('training').delete().eq('id', b.dataset.raus), 'Entfernt'); training();
  });
}

// ----- Trainingstag verlegen / ausfallen lassen (Tabelle training_tage, nur Vorstand ändert) -----
function trainingAus(regel, data) {
  S.tr = { regel, tag: data && !data.ausfall ? data.datum : regel, ausfall: !!data?.ausfall, hinweis: data?.hinweis ?? '', verlegt: !!data && !data.ausfall && data.datum !== regel };
  return S.tr;
}
const isoPlus = (iso, tage) => new Date(Date.parse(iso + 'T12:00:00Z') + tage * 864e5).toISOString().slice(0, 10);
const kurzWT = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.,', '');
function trainingsplanHtml(tr, plan) {
  const wochen = Array.from({ length: 10 }, (_, i) => isoPlus(tr.regel, 7 * i));
  return `<details class="klappz trplan" ${S.sub.trplanAuf ? 'open' : ''}><summary>${symbol('kalender', 'l')}Trainingstage verlegen oder absagen</summary>
    <p class="klein">Pro Woche kann das Training auf einen anderen Tag (Mo–Sa) gelegt werden oder ausfallen. Schon Eingetragene ziehen mit um; bei „fällt aus“ werden die Eintragungen gelöscht. Der Hinweis erscheint bei der Umfrage.</p>
    ${wochen.map(di => {
      const a = plan.find(x => x.regeltag === di);
      const wert = a ? (a.ausfall ? 'aus' : a.datum) : di;
      return `<form class="trtag ${a ? 'geaendert' : ''}" data-regel="${di}">
        <span class="trwoche">Woche ${kurzWT(di)}</span>
        <select name="tag">${[-1, 0, 1, 2, 3, 4].map(n => { const d = isoPlus(di, n); return `<option value="${d}" ${wert === d ? 'selected' : ''}>${kurzWT(d)}${n === 0 ? ' (regulär)' : ''}</option>`; }).join('')}
          <option value="aus" ${wert === 'aus' ? 'selected' : ''}>❌ fällt aus</option></select>
        <input name="hinweis" maxlength="120" placeholder="Hinweis (optional), z. B. Halle belegt" value="${esc(a?.hinweis ?? '')}">
        <button class="btn zweit klein">Speichern</button></form>`;
    }).join('')}</details>`;
}
function bindeTrainingsplan() {
  document.querySelector('.trplan')?.addEventListener('toggle', e => { S.sub.trplanAuf = e.target.open; });
  document.querySelectorAll('form.trtag').forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    const d = formDaten(f), regel = f.dataset.regel, aus = d.tag === 'aus';
    if (aus && !confirm(`Training der Woche ${kurzWT(regel)} absagen? Schon eingetragene Spieler werden ausgetragen.`)) return;
    await pruef(sb.rpc('training_tag_setzen', { p_regeltag: regel, p_datum: aus ? null : d.tag, p_ausfall: aus, p_hinweis: d.hinweis.trim() }),
      aus ? 'Training abgesagt' : d.tag === regel && !d.hinweis.trim() ? 'Zurück auf Dienstag' : `Training auf ${kurzWT(d.tag)} gelegt`);
    training();
  });
}

// ----- Trainingsergebnisse: eigene Schnittliste fürs Training -----
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
// Letzter Trainingstag bis heute; verlegte Trainings zählen mit ihrem neuen Datum, ausgefallene gar nicht
async function letztesTraining() {
  const heute = heuteIso(), naechster = isoPlus(trainingstag(), 7);
  const regel = Array.from({ length: 12 }, (_, i) => isoPlus(naechster, -7 * i));
  const { data } = await sb.from('training_tage').select('regeltag, datum, ausfall').in('regeltag', regel);
  const plan = new Map((data ?? []).map(t => [t.regeltag, t]));
  const tage = regel.filter(r => !plan.get(r)?.ausfall).map(r => ({ tag: plan.get(r)?.datum ?? r, verlegt: !!plan.get(r) && plan.get(r).datum !== r }));
  return tage.filter(t => t.tag <= heute).sort((a, b) => b.tag.localeCompare(a.tag))[0] ?? { tag: heute, verlegt: false };
}

function trainingsListe(eintraege) {
  const pro = new Map();
  for (const e of eintraege) { if (!pro.has(e.profile_id)) pro.set(e.profile_id, []); pro.get(e.profile_id).push(e); }
  const zeilen = [...pro.entries()].map(([id, l]) => {
    // Jeder Eintrag ist ein Durchgang mit 120 Wurf. Volle, Abräumen und Fehlwürfe sind optional:
    // Schnitt nur über die Durchgänge, die sie haben
    const avg = f => { const m = l.filter(e => e[f] != null); return m.length ? m.reduce((a, e) => a + e[f], 0) / m.length : null; };
    return { id, name: S.mitglieder.find(m => m.id === id) ? `${person(id).nachname} ${person(id).vorname}` : '?',
      tage: new Set(l.map(e => e.datum)).size, n: l.length,
      volle: avg('volle'), abr: avg('abr'), fw: avg('fw'), ges: avg('ges'), bestes: Math.max(...l.map(e => e.ges)) };
  }).sort((a, b) => b.ges - a.ges);
  zeilen.forEach((z, i) => { z.platz = i + 1; });
  return zeilen;
}

const durchgangHtml = i => `<div class="durchgang" data-dg="${i}"><h4>${i + 1}. Durchgang${i ? ' <button type="button" class="link rot dgweg">entfernen</button>' : ''}</h4>
  <label>Gesamt (Kegel)<input type="number" name="ges${i}" min="0" max="1200" inputmode="numeric" required class="gross"></label>
  <div class="drei"><label>Volle<input type="number" name="volle${i}" min="0" inputmode="numeric"></label>
  <label>Abräumen<input type="number" name="abr${i}" min="0" inputmode="numeric"></label>
  <label>Fehlwürfe<input type="number" name="fw${i}" min="0" inputmode="numeric"></label></div></div>`;

// Kurzform für die Umfrage-Seite: nur das Gesamtergebnis, der Rest zum Aufklappen
const durchgangKurz = i => durchgangHtml(i).replace('<div class="drei">', '<details class="mehrwerte"><summary>Volle, Abräumen, Fehlwürfe (freiwillig)</summary><div class="drei">').replace(/<\/div><\/div>$/, '</div></details></div>');

async function ladeTrainings() {
  const saison = saisonVon(), [y1] = saison.split('/').map(Number);
  const daten = await alleZeilen(() => sb.from('training_ergebnisse').select('*').gte('datum', `${y1}-07-01`).lte('datum', `${y1 + 1}-06-30`).order('datum', { ascending: false }).order('id'));
  S.cache.trainingErg = { saison, daten };
  return { saison, daten };
}
// Überschrift eines Trainingstags in einer Liste
const tagKopf = (datum, rechts) => `<div class="tagk"><b>${wochentag(isoTag(datum))}, ${tagMonat(isoTag(datum))}</b><small>${rechts}</small></div>`;
async function meineTrainingsHtml() {
  const [{ saison, daten }, letztes, wuerfe, haenger] = await Promise.all([ladeTrainings(), letztesTraining(), wurfSeite(), ladeHaenger()]);
  const zeigeAlle = vorstand() && daten.length > 0 && !(S.sub.wer && S.sub.wer !== S.ich.id), ab1 = zeigeAlle && daten.at(-1).datum;
  // Uhrzeiten für „Alle Trainingsergebnisse“; ohne sie steht die Liste trotzdem da
  const [gelesen, angemeldet] = zeigeAlle ? await Promise.all([
    alleZeilen(() => sb.from('wurf_durchgaenge').select('*').eq('art', 'training').gte('datum', ab1).order('id')),
    alleZeilen(() => sb.from('training').select('id, datum, uhrzeit, profile_id').gte('datum', ab1).order('id'))]) : [[], []];
  if (S.sub.wer && S.sub.wer !== S.ich.id) return wuerfe;   // freigegebene Würfe eines anderen, für den Admin alle
  const meine = daten.filter(e => e.profile_id === S.ich.id), ich = trainingsListe(meine)[0];
  // Nummer des Durchgangs je Spieler und Tag für die Übersicht
  const nr = new Map(); const zaehl = {};
  for (const e of daten.slice().sort((x, y) => x.id - y.id)) { const k = e.profile_id + e.datum; zaehl[k] = (zaehl[k] ?? 0) + 1; nr.set(e.id, zaehl[k]); }
  const werte = e => [e.volle != null ? `Volle ${e.volle}` : '', e.abr != null ? `Abräumen ${e.abr}` : '', e.fw != null ? `Fehlwürfe&nbsp;${e.fw}` : ''].filter(Boolean).join(', ');
  const rechts = e => `<b class="wert">${e.ges}</b><button type="button" class="weg" data-trdel="${e.id}" aria-label="Ergebnis löschen">${symbol('kreuz')}</button>`;
  const zeile = e => rz(`${wochentag(isoTag(e.datum))}, ${tagMonat(isoTag(e.datum))}`, { unter: [`${nr.get(e.id)}. Durchgang`, werte(e)].filter(Boolean).join(', '), rechts: rechts(e) });
  // Links die Uhrzeit: gemessener Beginn mit Startbahn, ungefähres Ende, Uhrzeit der Anmeldung oder ein Strich
  const uhr = ({ zeit: z, stunde }) => z?.von ? [fZeit(z.von), z.bahn ? `Bahn ${z.bahn}` : ''] : z ? [fZeit(z.bis), 'fertig'] : stunde != null ? [`${stunde} Uhr`, ''] : ['–', ''];
  const alleZeile = x => { const [oben, unten] = uhr(x);
    return rz(esc(name(person(x.e.profile_id))), { links: `<span class="zsp"><b>${oben}</b>${unten ? `<small>${unten}</small>` : ''}</span>`, rechts: rechts(x.e),
      unter: [x.zeit ? '' : [x.gelesen ? '' : x.stunde != null ? 'Von Hand' : 'Von Hand eingetragen', x.stunde != null ? `angemeldet für ${x.stunde}&nbsp;Uhr` : ''].filter(Boolean).join(', '), x.mehrere && !x.zeit ? `${x.nr}.&nbsp;Durchgang` : '', werte(x.e)].filter(Boolean).join(', ') }); };
  const hTag = datum => { const n = haenger?.find(t => t.datum === datum)?.haenger.filter(h => h.a !== 'w').length; return n ? `, ${n} Hänger` : ''; };
  const alle = zeigeAlle ? trainingstage(daten, gelesen, angemeldet).map(t => `${tagKopf(t.datum, `${t.liste.length} ${t.liste.length === 1 ? 'Durchgang' : 'Durchgänge'}${hTag(t.datum)}`)}${t.liste.map(alleZeile).join('')}`).join('') : '';
  return `${ich ? `<section class="ab zahlen"><div><b>${n2(ich.ges)}</b><small>dein Schnitt im Training</small></div><div><b>${ich.bestes}</b><small>bester Durchgang</small></div><div><b>${ich.n}</b><small>${ich.n === 1 ? 'Durchgang' : 'Durchgänge'} an ${ich.tage} ${ich.tage === 1 ? 'Tag' : 'Tagen'}</small></div></section>${ab('', rz('Trainingsverlauf', { sym: 'kurve', unter: 'Schnitt, Fehlwürfe, Gasse und km/h über die Wochen', ziel: zu('training', { training: 'verlauf', verlauf: null }) }))}` : ''}
    ${wuerfe}
    ${ab(`Saison ${saison.replace('/20', '/')}`, meine.length ? meine.map(e => zeile(e)).join('') : '<p class="leerz">Noch kein Trainingsergebnis in dieser Saison.</p>')}
    ${trainingHaenger(haenger)}
    ${ab('Ergebnis eintragen', `<form id="trErgForm">
        ${vorstand() ? `<label>Spieler<select name="profile_id">${waehlbar().map(m => `<option value="${m.id}" ${m.id === S.ich.id ? 'selected' : ''}>${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('')}</select></label>` : ''}
        <label>Trainingstag<input type="date" name="datum" value="${letztes.tag}" max="${heuteIso()}" required></label>
        ${letztes.verlegt ? `<p class="klein">Das letzte Training war verlegt auf ${fTag(letztes.tag)}.</p>` : ''}
        <div id="trDa"></div>
        <div id="durchgaenge">${durchgangKurz(0)}</div>
        <p class="klein">Ein Durchgang hat 120 Wurf.</p>
        <div class="knopfzeile"><button type="button" class="btn zweit" id="dgPlus">+ Durchgang</button><button class="btn">Speichern</button></div>
      </form>`, { klasse: 'polster' })}
    ${zeigeAlle ? `<details class="karte tralle"><summary>Alle Trainingsergebnisse (${daten.length})</summary>${alle}</details>` : ''}`;
}
// ----- Trainingsverlauf: eigene Werte je Kalenderwoche, sieht nur das Mitglied selbst (Regeln: js/verlauf.js) -----
// Gasse und Tempo je Durchgang merkt sich das Gerät, damit die einzelnen Würfe nur einmal geladen werden
const VERLAUF_KEY = 'skc-verlauf', GASSE_AB = 10;   // ab so vielen erkannten Würfen zählt ein Durchgang
const VERLAUF = {
  schnitt: { knopf: 'Schnitt', titel: 'Kegel je 120 Wurf', zahl: x => String(Math.round(x)), gut: 1, schritt: 10 },
  fehl: { knopf: 'Fehlwürfe', titel: 'Fehlwürfe je 120 Wurf', zahl: zahl1, gut: -1, schritt: 2, null: true },
  gasse: { knopf: 'Gasse', titel: 'Rechte oder linke Gasse getroffen', zahl: x => `${Math.round(x)} %`, gut: 1, schritt: 10, kamera: true },
  kmh: { knopf: 'km/h', titel: 'Geschwindigkeit in km/h', zahl: komma, gut: 0, schritt: 1, kamera: true },
};
async function kameraWerte(ab1) {
  const dg = await pruef(sb.from('wurf_durchgaenge').select('id, datum, ges').eq('profile_id', S.ich.id).eq('art', 'training').gte('datum', ab1).order('id'));
  let merk = {}; try { merk = JSON.parse(localStorage.getItem(VERLAUF_KEY)) ?? {}; } catch { /* privat */ }
  const key = d => `${d.id}:${d.ges}`, fehlt = dg.filter(d => !merk[key(d)]);
  if (fehlt.length) {
    const det = await pruef(sb.from('wurf_details').select('durchgang_id, saetze').in('durchgang_id', fehlt.map(d => d.id)));
    for (const d of fehlt) { const x = det.find(y => y.durchgang_id === d.id); if (!x) continue;
      const g = werte(x.saetze).gasse, n = g ? Object.values(g).reduce((s, y) => s + y.n, 0) : 0, t = tempo(x.saetze);
      merk[key(d)] = [n, n ? 100 * (g.r.n + g.l.n) / n : 0, t?.n ?? 0, t?.schnitt ?? 0]; }
    try { localStorage.setItem(VERLAUF_KEY, JSON.stringify(Object.fromEntries(dg.filter(d => merk[key(d)]).map(d => [key(d), merk[key(d)]])))); } catch { /* privat */ }
  }
  const l = dg.filter(d => merk[key(d)]).map(d => ({ datum: d.datum, m: merk[key(d)] }));
  return { gasse: l.filter(x => x.m[0] >= GASSE_AB).map(x => ({ datum: x.datum, wert: x.m[1], n: x.m[0] })), kmh: l.filter(x => x.m[2]).map(x => ({ datum: x.datum, wert: x.m[3], n: x.m[2] })) };
}
async function verlaufSeite() {
  const art = VERLAUF[S.sub.verlauf] ? S.sub.verlauf : 'schnitt', v = VERLAUF[art], heute = heuteIso(), ab1 = isoPlus(heute, -7 * WOCHEN);
  const daten = v.kamera ? (await kameraWerte(ab1))[art]
    : (await pruef(sb.from('training_ergebnisse').select('datum, ges, fw').eq('profile_id', S.ich.id).gte('datum', ab1).order('id'))).filter(e => art === 'schnitt' || e.fw != null).map(e => ({ datum: e.datum, wert: art === 'schnitt' ? e.ges : e.fw, n: 1 }));
  const w = jeWoche(daten, heute), vg = vergleich(daten, heute), besser = vg && Math.sign(vg.diff) * v.gut, tag = iso => tagMonat(isoTag(iso));
  const wort = !vg || v.zahl(Math.abs(vg.diff)) === v.zahl(0) ? 'gleich geblieben' : v.gut ? besser > 0 ? 'besser' : 'schwächer' : vg.diff > 0 ? 'schneller' : 'langsamer';
  const leer = v.kamera ? 'Hier steht etwas, sobald die Kamera an der Bahn Würfe von dir aufgezeichnet hat.' : `In den letzten ${WOCHEN} Wochen gibt es dazu kein Trainingsergebnis von dir.`;
  zeigeFuer('training')(`${seitenkopf('Trainingsverlauf', 'Ergebnisse', 'training', { training: 'schnitt' })}
    <div class="chips">${Object.entries(VERLAUF).map(([k, x]) => `<button type="button" data-verlauf="${k}" class="${k === art ? 'an' : ''}">${x.knopf}</button>`).join('')}</div>
    ${ab(v.titel, !w.length ? `<p class="leerz">${leer}</p>` : `${w.length > 1 ? wochenKurve(w, v) : '<p class="leerz">Die Kurve erscheint ab zwei Trainingswochen.</p>'}
      ${vg ? `<div class="vgl"><div><b>${v.zahl(vg.neu)}</b><small>letzte 4 Wochen</small></div><div><b>${v.zahl(vg.alt)}</b><small>4 Wochen davor</small></div><div class="${besser > 0 && wort === 'besser' ? 'gut' : ''}"><b>${wort === 'gleich geblieben' ? '=' : `${vg.diff > 0 ? '+' : '−'}${v.zahl(Math.abs(vg.diff))}`}</b><small>${wort}</small></div></div>` : ''}`)}
    ${w.length ? ab('Woche für Woche', w.slice().reverse().map(x => rz(`Woche ab ${tag(x.w)}`, { unter: `${x.durchgaenge} ${x.durchgaenge === 1 ? 'Durchgang' : 'Durchgänge'}`, rechts: `<b class="wert">${v.zahl(x.wert)}</b>` })).join('')) : ''}
    <p class="ab fussz">Die letzten ${WOCHEN} Wochen, nur aus dem Training. Diese Seite siehst nur du.${v.kamera ? ' Gemessen von der Kamera an der Bahn.' : ''}</p>`);
  document.querySelectorAll('[data-verlauf]').forEach(b => b.onclick = () => { S.sub.verlauf = b.dataset.verlauf; verlaufSeite(); });
}
// Große Kurve: Wochen nach ihrem Abstand auf der Zeitachse, gestrichelt der Mittelwert, orange die letzte Woche
function wochenKurve(w, v) {
  const W = 340, H = 190, L = 34, R = 16, T = 26, B = 24, y0 = w.map(x => x.wert), m = y0.reduce((a, b) => a + b, 0) / w.length;
  let min = Math.floor(Math.min(...y0) / v.schritt - .3) * v.schritt, max = Math.ceil(Math.max(...y0) / v.schritt + .3) * v.schritt;
  while ((max - min) / v.schritt % 3) max += v.schritt;   // drei gleiche Abstände mit glatten Zahlen
  if (v.null && min < 0) { max -= min; min = 0; while ((max - min) / v.schritt % 3) max += v.schritt; }
  const a = w[0].i, e = w.at(-1).i, x = i => L + 6 + (i - a) * (W - L - R - 6) / (e - a), y = z => T + (max - z) * (H - T - B) / (max - min);
  const marken = []; for (const q of w) if (!marken.length || x(q.i) - x(marken.at(-1).i) >= 52) marken.push(q);
  return `<svg class="grafik wk" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kurve über ${w.length} Trainingswochen, zuletzt ${v.zahl(w.at(-1).wert)}">
    ${[0, 1, 2, 3].map(i => min + i * (max - min) / 3).map(z => `<line x1="${L}" x2="${W - R}" y1="${y(z)}" y2="${y(z)}" class="gitter"/><text x="${L - 5}" y="${y(z) + 4}" class="achse" text-anchor="end">${Math.round(z)}</text>`).join('')}
    <line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" class="mitte"/>
    <polyline class="linie" points="${w.map(q => `${x(q.i)},${y(q.wert)}`).join(' ')}"/>
    ${w.map((q, i) => `<circle cx="${x(q.i)}" cy="${y(q.wert)}" r="4.5" class="${i === w.length - 1 ? 'jetzt' : ''}"/>`).join('')}
    <text x="${W - R + 6}" y="${y(w.at(-1).wert) + (w.length > 1 && w.at(-2).wert > w.at(-1).wert && y(w.at(-1).wert) < H - B - 26 ? 24 : -10)}" class="zahl" text-anchor="end">${v.zahl(w.at(-1).wert)}</text>
    ${marken.map(q => `<text x="${q.i === e ? W - R + 10 : x(q.i)}" y="${H - 5}" class="achse" text-anchor="${q.i === e ? 'end' : 'middle'}">${+q.w.slice(8)}.${+q.w.slice(5, 7)}.</text>`).join('')}</svg>`;
}
// ----- Trainings-Duelle: zwei fordern sich heraus, es zählt der erste Trainingstag, an dem beide 120 Wurf spielen (Sicht duell_stand) -----
// null, solange nichts geladen werden kann
const ladeDuelle = async () => (await sb.from('duell_stand').select('*').order('id', { ascending: false }).limit(1000)).data ?? null;
const DUELL_REGEL = 'Es zählt der erste Trainingstag, an dem ihr beide 120 Wurf spielt. Ihr habt dafür 14 Tage Zeit. Spielt nur einer, gibt es keine Wertung.';
const duellTag = iso => `${tagMonat(isoTag(iso))}${saisonVon(iso) === saisonVon() ? '' : ` ${iso.slice(0, 4)}`}`;
const zurDuellseite = duell => zu('training', { training: 'duell', duell });
const duellWort = a => a > 0 ? 'gewonnen' : a < 0 ? 'verloren' : 'unentschieden';
const duellFrageHtml = (d, alle) => `<div class="frage"><button type="button" class="terminlink" ${zurDuellseite(d.von)}><b>${nameP(d.von)} fordert dich heraus</b>${symbol('rechts', 'pf')}<small>Trainings-Duell, Antwort bis ${duellTag(d.frist)}. ${standText(bilanz(alle, S.ich.id, d.von))}</small><span class="tx">${DUELL_REGEL}</span></button>
      <div class="zweik"><button type="button" class="btn" data-duellja="${d.id}">Annehmen</button><button type="button" class="btn zweit" data-duellnein="${d.id}">Nein danke</button></div></div>`;
// Offene Anfragen und laufende Duelle von mir
function meineOffenenDuelle(alle, nur = null) {
  return neueste(alle.filter(d => ['angefragt', 'laeuft'].includes(d.stand) && [d.von, d.an].includes(S.ich.id) && (!nur || [d.von, d.an].includes(nur)))).map(d => {
    const g = d.von === S.ich.id ? d.an : d.von;
    if (d.stand === 'angefragt' && d.an === S.ich.id) return duellFrageHtml(d, alle);
    const titel = nur ? d.stand === 'laeuft' ? 'Duell läuft' : 'Anfrage verschickt' : nameP(g);
    return d.stand === 'laeuft' ? rz(titel, { unter: `Zeit bis ${duellTag(d.frist)}`, rechts: '<span class="marke du">läuft</span>', ziel: nur ? '' : zurDuellseite(g) })
      : `<div class="rz"><span class="t"><b>${titel}</b><small>Antwort offen bis ${duellTag(d.frist)}</small></span><button type="button" class="link" data-duellweg="${d.id}">Zurückziehen</button></div>`;
  }).join('');
}
// Der Reiter „Duell“: Laufendes, dann je Gegner die Bilanz
function duelleKarte(alle) {
  const offen = meineOffenenDuelle(alle), gegner = duellGegner(alle, S.ich.id).filter(person);
  return ab('Deine Duelle', `${offen}${gegner.map(g => { const b = bilanz(alle, S.ich.id, g), d = b.l[0];
    return rz(nameP(g), { unter: `Zuletzt ${d.eigen}:${d.fremd} ${duellWort(d.ausgang)}`, rechts: `<b class="wert">${b.siege}:${b.niederlagen}</b>`, ziel: zurDuellseite(g) }); }).join('')}
    ${offen || gegner.length ? '' : `<p class="hinw">Fordere jemanden zu einem Durchgang heraus. ${DUELL_REGEL}</p>`}
    <div class="duellk"><button type="button" class="btn voll" ${zurDuellseite('neu')}>Jemanden herausfordern</button></div>
    ${alle.some(d => ['laeuft', 'fertig'].includes(d.stand)) ? rz('Alle Duelle im Verein', { sym: 'leute', ziel: zurDuellseite('alle') }) : ''}`);
}
// Ohne Angabe der Reiter selbst, sonst eine Unterseite: 'neu' (wen herausfordern), 'alle' (Verein) oder die Bilanz gegen eine Person
async function duellSeite() {
  const alle = await ladeDuelle(), art = S.sub.duell, zeige = zeigeFuer('training'), kopf = titel => seitenkopf(titel, 'Duell', 'training', { training: 'duell', duell: null });
  if (!alle) return zeige(`${art ? kopf('Trainings-Duell') : ''}<p class="ab leer">Die Duelle lassen sich gerade nicht laden.</p>`);
  if (!art) { zeige(duelleKarte(alle)); return bindeDuelle(training); }
  if (art === 'neu') return duellNeu(alle, kopf);
  if (art === 'alle') {
    const l = neueste(alle.filter(d => ['laeuft', 'fertig', 'ohne'].includes(d.stand) && person(d.von) && person(d.an))), laeuft = l.filter(d => d.stand === 'laeuft'), rest = l.filter(d => d.stand !== 'laeuft');
    const ich = d => [d.von, d.an].includes(S.ich.id) ? 'ez ich' : '';
    const paar = d => { const vorn = d.stand !== 'fertig' || d.ges_von >= d.ges_an; return [vorn ? d.von : d.an, vorn ? d.an : d.von, vorn ? d.ges_von : d.ges_an, vorn ? d.ges_an : d.ges_von]; };   // Sieger zuerst
    const zeile = d => { const [a, b, x, y] = paar(d); return rz(`${nameP(a)} gegen ${nameP(b)}`, { klasse: ich(d), unter: d.stand === 'fertig' ? `${duellTag(d.tag)}${x === y ? ', unentschieden' : ''}` : d.stand === 'laeuft' ? `Zeit bis ${duellTag(d.frist)}` : `bis ${duellTag(d.frist)}, nicht am selben Tag gespielt`, rechts: d.stand === 'fertig' ? `<b class="wert">${x}:${y}</b>` : `<span class="marke still">${d.stand === 'laeuft' ? 'läuft' : 'ohne Wertung'}</span>` }); };
    return zeige(`${kopf('Alle Duelle')}${laeuft.length ? ab('Laufen gerade', laeuft.map(zeile).join('')) : ''}${rest.length ? ab('Gespielt', rest.map(zeile).join('')) : ''}${l.length ? '' : '<p class="ab leer">Noch keine Duelle.</p>'}`);
  }
  const p = person(art); if (!p) return geheZu('training', { training: 'duell', duell: null });
  const b = bilanz(alle, S.ich.id, art), offen = meineOffenenDuelle(alle, art), eins = x => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const seite = m => `<span class="ps"><b>${esc(m.vorname)}<br>${esc(m.nachname)}</b></span>`;
  zeige(`${kopf('')}<div class="kopfteil paarfeld duellkopf"><div class="paarung">${seite(S.ich)}<span class="pm"><b>${b.siege}:${b.niederlagen}</b><small>${b.siege > b.niederlagen ? 'für dich' : b.siege < b.niederlagen ? 'gegen dich' : 'ausgeglichen'}</small></span>${seite(p)}</div>
      ${b.l.length ? `<div class="pfakten"><span><b>${b.l.length}</b><small>${b.l.length === 1 ? 'Duell' : 'Duelle'}</small></span><span><b>${eins(b.eigen)}</b><small>dein Schnitt</small></span><span><b>${eins(b.fremd)}</b><small>Schnitt ${esc(p.vorname)}</small></span></div>` : ''}</div>
    ${offen ? ab('', offen) : ''}
    ${b.l.length ? ab('Eure Duelle', b.l.map(d => rz(duellTag(d.tag), { unter: duellWort(d.ausgang), rechts: `<b class="wert">${d.eigen}:${d.fremd}</b>` })).join('')) : '<p class="ab leer">Noch kein gewertetes Duell.</p>'}
    ${offen || !duellMoeglich(p) ? '' : ab('', `<div class="duellk"><button type="button" class="btn voll" data-duellneu="${p.id}">${b.l.length ? 'Revanche anbieten' : `${esc(p.vorname)} herausfordern`}</button></div>`)}`);
  bindeDuelle(training);
}
const duellMoeglich = m => m.konto && m.freigegeben && m.id !== S.ich.id;
// Zur Wahl stehen alle Aktiven mit App-Konto und Passive, die diese Saison trainiert haben. Wer schon Duelle mit mir hatte, steht oben
async function duellNeu(alle, kopf) {
  const { daten } = await ladeTrainings(), trainiert = new Set(daten.map(e => e.profile_id)), bekannt = duellGegner(alle, S.ich.id);
  const rang = m => { const i = bekannt.indexOf(m.id); return i < 0 ? bekannt.length : i; };
  const leute = waehlbar().filter(m => duellMoeglich(m) && (m.rolle !== 'passiv' || trainiert.has(m.id)) && !offenMit(alle, S.ich.id, m.id)).sort((a, b) => rang(a) - rang(b));
  zeigeFuer('training')(`${kopf('Wen forderst du heraus?')}
    ${leute.length ? `<section class="ab wahl">${leute.map(m => `<label class="wahlz"><input type="radio" name="gegner" value="${m.id}"><span class="t"><b>${nameP(m.id)}</b><small>${standText(bilanz(alle, S.ich.id, m.id))}</small></span></label>`).join('')}</section>
    <section class="ab warum"><h2>So läuft es</h2><p class="hinw">${DUELL_REGEL} Alle Mitglieder sehen angenommene Duelle.</p>
      <div class="duellunten"><button type="button" class="btn voll" id="duellLos" disabled>Bitte jemanden auswählen</button></div></section>` : '<p class="ab leer">Gerade ist niemand frei zum Herausfordern.</p>'}`);
  const k = $('#duellLos');
  document.querySelectorAll('[name=gegner]').forEach(r => r.onchange = () => { k.disabled = false; k.dataset.duellneu = r.value; k.textContent = `${person(r.value).vorname} ${person(r.value).nachname} herausfordern`; k.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  if (k) bindeDuelle(() => geheZu('training', { training: 'duell', duell: null }), k.parentElement);
}
// Knöpfe Annehmen, Nein danke, Zurückziehen und Herausfordern; nachher zeichnet die Seite neu
function bindeDuelle(nachher, wo = document) {
  const los = (b, name, werte, text) => { b.disabled = true; return pruef(sb.rpc(name, werte), text).then(() => nachher(), () => nachher()); };
  wo.querySelectorAll('[data-duellja]').forEach(b => b.onclick = () => los(b, 'duell_antworten', { duell: +b.dataset.duellja, ja: true }, 'Angenommen. Viel Spaß im Training'));
  wo.querySelectorAll('[data-duellnein]').forEach(b => b.onclick = () => los(b, 'duell_antworten', { duell: +b.dataset.duellnein, ja: false }, 'Abgelehnt'));
  wo.querySelectorAll('[data-duellweg]').forEach(b => b.onclick = () => los(b, 'duell_zurueckziehen', { duell: +b.dataset.duellweg }, 'Anfrage zurückgezogen'));
  wo.querySelectorAll('.duellk [data-duellneu], #duellLos').forEach(b => b.onclick = () => los(b, 'duell_fordern', { gegner: b.dataset.duellneu }, `${person(b.dataset.duellneu)?.vorname ?? 'Dein Gegner'} bekommt deine Anfrage`));
}
async function trainingsListeHtml() {
  const [{ saison, daten }, beteiligung] = await Promise.all([ladeTrainings(), trainingStatistik()]);
  const liste = trainingsListe(daten);
  const kurz = rangliste(['Bester', 'Schnitt'], liste.map(z => ({ platz: z.platz, name: nameP(z.id), unter: `${z.n} ${z.n === 1 ? 'Durchgang' : 'Durchgänge'} an ${z.tage} ${z.tage === 1 ? 'Tag' : 'Tagen'}`, werte: [z.bestes, n2(z.ges)], ich: z.id === S.ich.id })));
  const alle = `<div class="tabelle"><table class="schnitt eng trliste"><thead><tr><th>Pl.</th><th class="links">Name</th><th>Ges.</th><th>Bestes</th><th>Dg.</th><th>Voll</th><th>Abr.</th><th>F</th><th>Tage</th></tr></thead>
      <tbody>${liste.map(z => `<tr class="${z.id === S.ich.id ? 'ich' : ''}"><td>${z.platz}</td><td class="links name">${esc(z.name)}</td><td class="fett">${n2(z.ges)}</td><td>${z.bestes}</td><td>${z.n}</td><td>${z.volle == null ? '–' : n2(z.volle)}</td><td>${z.abr == null ? '–' : n2(z.abr)}</td><td>${z.fw == null ? '–' : n2(z.fw)}</td><td>${z.tage}</td></tr>`).join('')}</tbody></table></div>`;
  return `${ab('Trainings-Schnittliste', liste.length ? (S.sub.trAlle ? alle : kurz) : '<p class="leerz">Noch keine Trainingsergebnisse in dieser Saison.</p>', { rechts: `Saison ${saison.replace('/20', '/')}` })}
    ${ab('', `${liste.length ? rz(S.sub.trAlle ? 'Kurze Liste zeigen' : 'Volle, Abräumen und Fehlwürfe zeigen', { sym: 'balken', ziel: 'data-tralle', pfeil: '' }) + rz('Liste als PDF', { sym: 'laden', ziel: 'id="pdfTraining"', pfeil: '' }) : ''}
      <p class="fussz">Zählt nur das Training, Schnitt je Durchgang mit 120 Wurf.</p>`)}
    ${beteiligung}
    ${trainingsAuswertungKarte()}`;
}

// ----- Würfe von der Kegelbahn: das Programm am Streaming-PC liest die Anzeigetafeln mit und meldet jeden Durchgang (Tabelle wurf_durchgaenge) -----
const wurfTag = d => `${wochentag(isoTag(d.datum))}, ${tagMonat(isoTag(d.datum))}`;
// Ein Strich heißt: Rund um den Wechsel zum Abräumen fehlen Würfe, die Aufteilung ist nicht bekannt
const wurfWerte = d => `Volle ${d.volle ?? '–'}, Abräumen ${d.abr ?? '–'}, Fehlwürfe ${d.fw}`;
// Durchgänge aus Training und Heimspielen, die noch keinem Namen zugeordnet sind, und eigene Zuordnungen für andere zum Zurücknehmen
const wurfKarte = async () => zuordnenHtml(await wurfOffene());
async function wurfOffene() {
  const [{ data }] = await Promise.all([sb.from('wurf_durchgaenge').select('*').gte('datum', isoPlus(heuteIso(), -14)).order('datum', { ascending: false }).order('id').limit(200), ladeTrainingLive()]);
  const tl = trainingLive(), laeuft = new Set((tl?.live ? tl.bahnen : []).map(b => `${tl.id}/${b.platz}`));   // steht noch unter „Wer spielt gerade?“
  return (data ?? []).filter(d => !laeuft.has(d.quelle));
}
function zuordnenHtml(data) {
  const offen = data.filter(d => !d.profile_id), fuerAndere = data.filter(d => d.zugeordnet_von === S.ich.id && d.profile_id && d.profile_id !== S.ich.id);
  if (!offen.length && !fuerAndere.length) return '';
  const wahl = waehlbar().filter(m => m.id !== S.ich.id).map(m => `<option value="${m.id}">${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('');
  // Nach Tagen, darin nach Uhrzeit: so findet sich der eigene Durchgang am schnellsten
  const tage = [...new Set(offen.map(d => d.datum))].sort().reverse().map(t => [t, offen.filter(d => d.datum === t).map(d => ({ d, z: durchgangZeit(d) })).sort((a, b) => nachBeginn(a.z, b.z))]);
  const eintrag = ({ d, z }) => { const zeit = z.von ? `${fZeit(z.von)} bis ${fZeit(z.bis)} Uhr` : z.bis ? `Fertig gegen ${fZeit(z.bis)} Uhr` : 'Uhrzeit unbekannt', wo = z.bahn ? `Start auf Bahn ${z.bahn}` : '', spiel = d.art === 'spiel' ? esc(d.titel || 'Heimspiel') : '';
    return `<div class="wurfz"><div class="wk"><span class="t"><b>${zeit}</b>${wo || spiel ? `<small class="wwo">${[spiel, wo].filter(Boolean).join(', ')}</small>` : ''}<small>${wurfWerte(d)}${d.wurf < 120 ? `, nur ${d.wurf}&nbsp;Wurf` : ''}${d.name ? `, am PC „${esc(d.name)}“` : ''}</small></span><b class="erg">${d.ges}</b></div>
      <div class="wknopf"><button type="button" class="btn" data-wzu="${d.id}">Das war ich</button><select data-wwer="${d.id}" aria-label="Anderer Name, ${zeit}, ${d.ges} Kegel"><option value="">Anderer Name</option>${wahl}</select></div>${
      S.ich.admin ? `<button type="button" class="link rot wdel" data-wdel="${d.id}" aria-label="Löschen, ${d.ges} Kegel">Löschen</button>` : ''}</div>`; };
  return ab('Wer hat das gespielt?', `${offen.length ? '<p class="hinw">Von den Anzeigetafeln gelesen. Du kannst auch für andere zuordnen.</p>' : ''}${tage.map(([t, l]) => tagKopf(t, `${l.length} offen`) + l.map(eintrag).join('')).join('')}${
    fuerAndere.map(d => `<div class="rz"><span class="t"><b>${nameP(d.profile_id)}: ${d.ges}</b><small>${wurfTag(d)}, von dir zugeordnet</small></span><button type="button" class="link" data-wweg="${d.id}">Zurücknehmen</button></div>`).join('')}`, { zahl: offen.length });
}
// ----- „Wer spielt gerade?“: Namen schon während des Trainings oder Heimspiels zuordnen, für jeden durch jeden. Der PC übernimmt sie, die Würfe kommen danach zu diesem Namen -----
// Laufendes Training (Tabelle training_live), gemeldet vom Programm am Streaming-PC
async function ladeTrainingLive() {
  const { data, error } = await sb.from('training_live').select('*').eq('datum', heuteIso()).maybeSingle();
  if (!error) S.trainingLive = data;   // ohne Netz bleibt der letzte Stand stehen und gilt nach fünf Minuten als aus
}
const trainingLive = () => liesTraining(S.trainingLive, person);
const werName = p => esc(p.profil ? name(person(p.profil)) : p.name);
// Unter „Eintragen“: dass gerade trainiert wird; ein Tipp führt zu „Live“
function trainingLiveZeile() {
  const t = trainingLive();
  return t?.live ? ab('', rz('Training läuft', { unter: `${marke(t)} ${t.bahnen.map(p => werName(p) || p.wo.split(',')[0]).join(', ')}`, ziel: zu('training', { training: 'live' }) })) : '';
}
// Der Rahmen bleibt auch leer stehen, damit die Karte mit dem ersten Wurf von selbst erscheint. s: Heimspiel oder 'training'
const werSpieltKarte = spiele => spiele.map(s => `<div data-werspielt="${s.id ?? s}">${werSpieltHtml(s)}</div>`).join('');
function werSpieltHtml(s) {
  const training = s === 'training', t = training ? trainingLive() : liesTicker(S.ticker?.get(s.id)), l = training ? t?.bahnen ?? [] : plaetze(S.ticker?.get(s.id));
  const stand = t && !(t.ende ?? false) ? `<div class="lzeile">${aktivMarke(t.live)}<small>Stand ${fZeit(t.am)} Uhr</small></div>` : '';
  if (training && !t?.live) return ab('Wer spielt gerade?', `${stand || `<div class="lzeile">${aktivMarke(false)}</div>`}<p class="hinw">Wird beim Training gekegelt und läuft der Streaming-PC, stehen hier Volle, Abräumen, Gesamt und Restzeit, und du kannst Namen zuordnen.</p>`);
  if (!l.length) return '';
  const vergeben = new Set(training ? l.map(p => p.profil) : Object.values(S.ticker.get(s.id).namen ?? {}).map(n => n.p));
  const wahl = waehlbar().filter(m => m.id !== S.ich.id && !vergeben.has(m.id)).map(m => `<option value="${m.id}">${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('');
  return ab('Wer spielt gerade?', `${stand}<p class="hinw">${training ? 'Du kannst auch für andere zuordnen.' : `${MANNSCHAFTEN[s.mannschaft]} gegen ${esc(s.gegner)}.`} Die Würfe kommen nach dem Durchgang von selbst zu diesem Namen.</p>${training && l.some(p => p.kmh) ? `<p class="hinw">km/h per Kamera gemessen: ein Wurf auf etwa ${TOLERANZ.wurf} km/h genau, der Durchschnitt auf etwa ${TOLERANZ.schnitt}.</p>` : ''}${l.map(p => {
    const live = t.live && p.jetzt ? werteHtml(p, fZeit) : '';
    const kopf = (titel, unter) => `<div class="wk"><span class="t"><b>${titel}</b>${p.kmh ? `<small class="wkmh">${kmhText(p.kmh, p.letzter)}</small>` : ''}<small>${unter}</small></span>${live ? '' : `<b class="erg">${p.holz}</b>`}</div>${live}`, [bahn, ...rest] = p.wo.split(', ');
    return `<div class="wurfz">${p.profil ? `${kopf(werName(p), p.wo)}${[p.profil, p.von].includes(S.ich.id) || sportleitung() ? `<button type="button" class="link" data-platz="${p.platz}">Zurücknehmen</button>` : ''}`
      : p.name ? kopf(werName(p), p.wo)   // am PC eingetragen, der gilt
      : `${kopf(bahn, rest.join(', '))}<div class="wknopf">${vergeben.has(S.ich.id) ? '' : `<button type="button" class="btn" data-platz="${p.platz}" data-ich>${p.jetzt ? 'Das bin ich' : 'Das war ich'}</button>`}<select data-platz="${p.platz}" aria-label="Anderer Name, ${p.wo}"><option value="">Anderer Name</option>${wahl}</select></div>`}</div>`; }).join('')}`, { zahl: l.filter(p => !p.name).length || '' });
}
function bindeWerSpielt() {
  document.querySelectorAll('[data-werspielt]').forEach(box => {
    const training = box.dataset.werspielt === 'training', spiel = +box.dataset.werspielt;
    const setze = async (platz, profil, ok) => {
      box.querySelectorAll('button, select').forEach(e => { e.disabled = true; });
      const { error } = await (training ? sb.rpc('training_name_setzen', { platz: +platz, profil }) : sb.rpc('spiel_name_setzen', { spiel, platz: +platz, profil }));
      toast(error ? error.message : ok, !!error);
      if (training) { await ladeTrainingLive(); return zeigeWerSpielt(true); }
      await ladeTicker(S.tickerSpiele); zeigeWerSpielt(true); erneuereTickerFelder();
    };
    box.querySelectorAll('button[data-platz]').forEach(b => b.onclick = () => 'ich' in b.dataset ? setze(b.dataset.platz, S.ich.id, 'Bei dir eingetragen')
      : confirm('Zuordnung zurücknehmen?') && setze(b.dataset.platz, null, 'Zurückgenommen'));
    box.querySelectorAll('select').forEach(s => s.onchange = () => s.value && setze(s.dataset.platz, s.value, `Eingetragen für ${name(person(s.value))}`));
  });
}
// Neuer Stand für die Karte; nicht, während jemand darin gerade einen Namen wählt
function zeigeWerSpielt(sofort = false) {
  document.querySelectorAll('[data-werspielt]').forEach(box => {
    const s = box.dataset.werspielt === 'training' ? 'training' : S.tickerSpiele?.find(x => x.id === +box.dataset.werspielt);
    if (s && (sofort || !box.contains(document.activeElement))) box.innerHTML = werSpieltHtml(s);
  });
  bindeWerSpielt();
}
// Längste Folge von Neunern je Durchgang (Spalte serie, berechnet die Datenbank); ohne wer alle Mitglieder
async function ladeSerien(wer = null) {
  return await alleZeilen(() => {
    const q = sb.from('wurf_durchgaenge').select('profile_id, datum, art, titel, serie').gte('serie', 2);
    return (wer ? q.eq('profile_id', wer) : q).order('serie', { ascending: false }).order('datum').order('id');
  });
}
const wurfWo = d => `${d.art === 'spiel' ? esc(d.titel || 'Heimspiel') : 'Training'}, ${tTMJ(d.datum)}`;
// Beim Heimspiel: ein Tipp führt zu den Würfen (eigene, freigegebene, für den Admin alle); ohne Namen lässt sich gleich hier zuordnen
async function spielWuerfe(spielId, karte = false) {
  if (!spielId) return '';
  const oben = new Set(karte ? plaetze(S.ticker?.get(spielId)).map(p => String(p.platz)) : []);   // stehen schon in „Wer spielt gerade?“
  const [dg, frei] = await Promise.all([pruef(sb.from('wurf_durchgaenge').select('*').eq('spiel_id', spielId).order('ges', { ascending: false })), pruef(sb.from('wurf_freigaben').select('profile_id'))]);
  const offen = new Set(frei.map(f => f.profile_id)), l = dg.filter(d => d.profile_id && (d.profile_id === S.ich.id || S.ich.admin || offen.has(d.profile_id)));
  return `${l.length ? ab('Würfe ansehen', l.sort((a, b) => (b.profile_id === S.ich.id) - (a.profile_id === S.ich.id)).map(d => rz(d.profile_id === S.ich.id ? 'Deine Würfe' : esc(name(person(d.profile_id))), { sym: 'ziel', unter: `${d.wurf} Wurf, ${d.fw} Fehlwürfe`, rechts: `<b class="erg">${d.ges}</b>`, ziel: zu('training', { training: 'schnitt', wer: d.profile_id, wurf: d.id }) })).join('')) : ''}${zuordnenHtml(dg.filter(d => !oben.has(d.quelle.split('/')[1])))}`;
}
// Spielbericht und Wurfliste eines Heimspiels als PDF: der Streaming-PC meldet nach dem Spiel beide Mannschaften mit allen Würfen (Tabelle spiel_protokolle)
async function spielPdfKarte(s) {
  S.protokoll = null;
  if (!s?.heim) return '';
  const { data } = await sb.from('spiel_protokolle').select('daten').eq('spiel_id', s.id).maybeSingle(), teams = data?.daten?.teams;
  if (teams?.length !== 2) return '';
  S.protokoll = { teams, mannschaft: MANNSCHAFTEN[s.mannschaft], gegner: s.gegner, logo: gegnerLogo(s.gegner), wann: `Spieltag ${s.spieltag}, ${tagText(s.anpfiff)}`, tag: berlinIso(s.anpfiff) };
  return ab('Spiel als PDF', `${rz('Spielbericht', { sym: 'laden', unter: 'Beide Mannschaften mit allen Sätzen', ziel: 'id="pdfSpiel"', pfeil: '' })}
    <div class="polster wwahl"><label>Wurfliste von<select id="wlWer">${wurflisteWahl(S.protokoll)}</select></label><button type="button" class="btn voll" id="pdfWuerfe" style="margin-top:12px">Wurfliste erstellen</button></div>`);
}
function bindeSpielPdf() {
  if (!S.protokoll) return;
  bindePdf('pdfSpiel', () => spielPdf(S.protokoll));
  bindePdf('pdfWuerfe', () => spielPdf(S.protokoll, $('#wlWer').value));
}
// wer: Profil oder „offen“ für Durchgänge ohne Namen
async function wuerfeVon(wer) {
  const q = sb.from('wurf_durchgaenge').select('*');
  return await pruef((wer === 'offen' ? q.is('profile_id', null) : q.eq('profile_id', wer)).order('datum', { ascending: false }).order('id', { ascending: false }).limit(200));
}
const wurfName = wer => wer === 'offen' ? 'Noch ohne Namen' : `${person(wer)?.nachname ?? '?'} ${person(wer)?.vorname ?? ''}`.trim();
// Zeilen unter „Gasse“ und „Abräumen“ klappen auf und zeigen im Bild, was die Zahl bedeutet; nur erklärt, ohne Tipps
const werkl = (titel, { links = '', unter = '', wert = '' }, inhalt) => `<details class="klappz werkl"><summary>${links}<span class="t">${titel}${unter ? `<small>${unter}</small>` : ''}</span>${wert ? `<b class="wert">${wert}</b>` : ''}</summary>${inhalt}</details>`;
const GASSE_WO = { r: 'Die Kugel kommt zwischen Kegel 1 und 3 an.', l: 'Die Kugel kommt zwischen Kegel 1 und 2 an.', v: 'Die Kugel trifft Kegel 1 (den Vorderen) in der Mitte.', x: 'Die Kugel berührt Kegel 1 (den Vorderen) nicht, rechts oder links.' };
const gasseZeile = (g, x) => werkl(GASSEN[g], { links: `<i class="gpunkt g${g}"></i>`, ...(x && { unter: `${x.n} Würfe, ${x.neuner} Neuner, im Schnitt ${komma(x.schnitt)}`, wert: `${x.anteil} %` }) },
  `<p>${GASSE_WO[g]} Blick von oben, du wirfst von unten. Es zählen nur Würfe auf alle neun Kegel.</p>${gasseBild(g)}`);
const GETROFFEN = 'Getroffen heißt: Mindestens ein Kegel ist gefallen.';
const restZeile = (titel, x, text, bilder) => werkl(titel, x ? { unter: `${x.t} von ${x.n} Würfen getroffen`, wert: x.n ? `${prozent(x.t, x.n)} %` : '–' } : {},
  `<p>${text} ${GETROFFEN}</p><div class="rbilder">${bilder.map(restBild).join('')}</div>`);
const abraeumZeilen = a => werkl('Bild ganz abgeräumt', { wert: a && `${a.geraeumt} mal` }, `<p>So oft ist der letzte Kegel gefallen, danach kommt ein neues Bild. Eine Neun zählt mit.</p>
    <div class="rbilder">${[[[1, 2, 3, 4, 5, 6, 7, 8, 9], 'Neues Bild'], [[2, 4], 'Rest'], [[], 'Abgeräumt']].map(([steht, text]) => `<figure>${restBild(steht)}<figcaption>${text}</figcaption></figure>`).join('')}</div>`)
  + restZeile('Reste links (2, 4, 7)', a?.links, 'Es stehen nur noch Kegel der linken Seite, einer, zwei oder alle drei.', [[2, 4, 7], [4, 7], [2]])
  + restZeile('Reste rechts (3, 6, 8)', a?.rechts, 'Es stehen nur noch Kegel der rechten Seite, einer, zwei oder alle drei.', [[3, 6, 8], [6, 8], [3]])
  + restZeile('Alle anderen Reste', a?.andere, 'Es stehen noch Kegel in der Mitte (1, 5, 9) oder auf beiden Seiten.', [[1, 2, 4], [5, 9], [4, 6]]);
// Solange von einem Mitglied keine Würfe da sind: dieselben Erklärungen ohne Zahlen, damit alle sie finden
const wurfErklaerung = () => `<details class="karte werklalle"><summary>Gasse und Abräumen erklärt</summary><p class="klein">Deine eigenen Zahlen stehen hier, sobald die Kamera Würfe von dir aufgezeichnet hat.</p>
    <h3>Gasse</h3>${Object.keys(GASSEN).map(g => gasseZeile(g)).join('')}<h3>Abräumen</h3>${abraeumZeilen()}</details>`;
// Ein Satz: Gesamt neben der Satznummer, darunter Volle und Abräumen mit eigener Summe, jede direkt über ihren Würfen.
// Ein Strich als Summe heißt: Der 15. Wurf wurde nicht gesehen, Volle und Abräumen sind nicht zu trennen
function wurfSatz(satz, nr, mitTempo) {
  const w = werte([satz]), nachNr = new Map(satz.map(x => [x.n, x])), letzter = satz.at(-1).n;
  const wurf = n => {
    const x = nachNr.get(n), k = x?.k, feld = `<span class="${k === 9 ? 'neun' : k === 0 ? 'null' : x && raeumt(x) ? 'raus' : ''}">${k ?? '–'}</span>`;
    return mitTempo ? `<div>${feld}<small>${x?.kmh ? Math.round(x.kmh) : '–'}</small></div>` : feld;
  };
  const teil = (titel, summe, von, bis) => letzter < von ? '' : `<div class="wteil"><span>${titel}</span><b>${summe ?? '–'}</b></div>
    <div class="wreihe ${mitTempo ? 'mitkmh' : ''}">${Array.from({ length: Math.min(letzter, bis) - von + 1 }, (_, i) => wurf(von + i)).join('')}</div>`;
  return `<div class="wkopf"><b>Satz ${nr}</b><b>Gesamt ${w.kegel}</b></div>${teil('Volle', w.volle, 1, 15)}${teil('Abräumen', w.abr, 16, 30)}`;
}
// Das Wichtigste ganz oben: Volle, Abräumen, Gesamt und Fehlwürfe je Satz und zusammen, bei mehreren Durchgängen nur der Schnitt
function wurfTabelle(saetze, a, durchgaenge) {
  const zeile = (titel, w, klasse = '') => `<tr class="${klasse}"><th scope="row">${titel}</th><td>${w.volle ?? '–'}</td><td>${w.abr ?? '–'}</td><td>${w.kegel}</td><td>${w.fehl}</td></tr>`;
  const kegel = Math.round(a.kegel / durchgaenge), volle = a.volle == null ? null : Math.round(a.volle / durchgaenge);
  const alle = durchgaenge === 1 ? a : { kegel, volle, abr: volle == null ? null : kegel - volle, fehl: komma(a.fehl / durchgaenge) };
  return `<table class="wtab"><thead><tr><td></td><th scope="col">Volle</th><th scope="col">Abräumen</th><th scope="col">Gesamt</th><th scope="col" aria-label="Fehlwürfe">Fehl</th></tr></thead>
    <tbody>${durchgaenge === 1 ? saetze.map((s, i) => zeile(`Satz ${i + 1}`, werte([s]))).join('') : ''}${zeile(durchgaenge === 1 ? 'Gesamt' : 'Schnitt', alle, 'sum')}</tbody></table>`;
}
const wurfFelder = (titel, felder, text = '') => `<div class="wtempo">${titel ? `<b>${titel}</b>` : ''}<div class="wlive">${felder.map(([t, z]) => `<div><small>${t}</small><b>${z}</b></div>`).join('')}</div>${text ? `<p>${text}</p>` : ''}</div>`;
function wurfNeuner(saetze, a, titel, text) {
  const volle = saetze.flat().filter(w => w.n <= 15 && w.k === 9).length;
  return wurfFelder(titel, [['Volle', volle], ['Abräumen', a.neuner - volle], ['Gesamt', a.neuner]], text);
}
const wurfTempo = (v, wurf) => wurfFelder('Geschwindigkeit in km/h', [['Durchschnitt', komma(v.schnitt)], ['Höchste', Math.round(v.max)], ['Niedrigste', Math.round(v.min)]],
  `Per Kamera gemessen. Ein Wurf kann um etwa ${TOLERANZ.wurf} km/h abweichen, der Durchschnitt um etwa ${TOLERANZ.schnitt}.${v.n < wurf ? ' Ein Strich heißt: nicht gemessen.' : ''}`);
// ----- Bahnen: Abräumen und Volle je Bahn aus den Trainingsdurchgängen mit Startbahn (Regeln: js/logic.js) -----
// Die Sätze je Durchgang merkt sich das Gerät, damit die einzelnen Würfe nur einmal geladen werden
const BAHN_KEY = 'skc-bahnen';
async function bahnenKarte(dg) {
  const mit = dg.filter(d => d.bahn).slice(0, 40);
  if (!mit.length) return '';
  let merk = {}; try { merk = JSON.parse(localStorage.getItem(BAHN_KEY)) ?? {}; } catch { /* privat */ }
  const key = d => `${d.id}:${d.ges}`, fehlt = mit.filter(d => !merk[key(d)]);
  if (fehlt.length) {
    const det = (await sb.from('wurf_details').select('durchgang_id, saetze').in('durchgang_id', fehlt.map(d => d.id))).data ?? [];
    if (Object.keys(merk).length > 400) merk = {};
    for (const d of fehlt) { const x = det.find(y => y.durchgang_id === d.id); if (x) merk[key(d)] = bahnSaetze(d.bahn, x.saetze).map(s => [s.bahn, s.volle, s.abr]); }
    try { localStorage.setItem(BAHN_KEY, JSON.stringify(merk)); } catch { /* privat */ }
  }
  const w = bahnWerte(mit.flatMap(d => merk[key(d)] ?? []).map(([bahn, volle, abr]) => ({ bahn, volle, abr })));
  if (!w.genug) return ab('Bahnen', `<p class="leerz">Ab ${w.min} Sätzen je Bahn steht hier, wie viel im Schnitt auf welcher Bahn fällt. Bisher sind es ${w.bahnen.slice(0, 3).map(b => b.n).join(', ')} und ${w.bahnen[3].n} Sätze auf Bahn 1 bis 4.</p>`);
  const balken = f => { const max = Math.max(...w.bahnen.map(b => b[f])) || 1; return w.bahnen.map(b => `<div class="haengerz bahnz"><b>Bahn ${b.bahn}</b><span class="hb" aria-hidden="true"><i style="width:${Math.round(100 * b[f] / max)}%"></i></span><strong>${komma(b[f])}</strong></div>`).join(''); };
  const satz = (f, x) => x ? `Auf Bahn ${x.bahn} ${f === 'abr' ? 'fallen beim Abräumen' : 'fallen in die Vollen'} ${komma(x.diff)} Kegel weniger als auf den anderen.` : f === 'abr' ? 'Beim Abräumen ist es auf allen Bahnen etwa gleich.' : 'In die Vollen ist es auf allen Bahnen etwa gleich.';
  const fz = w.fazit, zuerst = fz.volle && (!fz.abr || fz.volle.diff > fz.abr.diff) ? 'volle' : 'abr', dann = zuerst === 'abr' ? 'volle' : 'abr';
  return `${ab('Abräumen je Bahn', `${balken('abr')}<p class="bfazit"><b>${satz(zuerst, fz[zuerst])}</b> ${satz(dann, fz[dann])}</p>`, { rechts: `${w.n} Sätze` })}
    ${ab('Volle je Bahn', balken('volle'))}<p class="ab fussz">Kegel je Satz (30 Wurf) im Schnitt, aus dem Training. Die Bahn je Satz ist mit dem üblichen Bahnwechsel ab der Startbahn gerechnet.</p>`;
}
// Teil von „Ergebnisse“: oben Person und Durchgang wählen, dann gleich die einzelnen Würfe, darunter Gasse und Abräumen.
// Zur Wahl stehen man selbst und wer freigegeben hat; der Admin sieht alle, um Erkennungsfehler zu prüfen (die Datenbank gibt anderen nichts heraus)
async function wurfSeite() {
  const [alle, frei] = await Promise.all([alleZeilen(() => sb.from('wurf_durchgaenge').select('id, datum, profile_id').order('datum', { ascending: false }).order('id', { ascending: false })), pruef(sb.from('wurf_freigaben').select('profile_id'))]);
  const offen = new Set(frei.map(f => f.profile_id)), leute = [...new Set(alle.map(d => d.profile_id ?? 'offen'))].filter(w => w === S.ich.id || S.ich.admin || offen.has(w));
  const eigene = leute.includes(S.ich.id); if (!eigene) leute.push(S.ich.id);
  if (!leute.includes(S.sub.wer)) S.sub.wer = null;
  const wer = S.sub.wer ?? S.ich.id, ich = wer === S.ich.id;
  leute.sort((a, b) => (b === S.ich.id) - (a === S.ich.id) || (b === 'offen') - (a === 'offen') || wurfName(a).localeCompare(wurfName(b), 'de'));
  const spieler = leute.length > 1 ? `<label>Würfe von<select id="wWer">${leute.map(w => `<option value="${w}" ${w === wer ? 'selected' : ''}>${esc(wurfName(w))}</option>`).join('')}</select></label>` : '';
  if (ich && !eigene) return `${spieler ? `<section class="ab polster wwahl">${spieler}</section>` : ''}${wurfErklaerung()}`;   // von der Kamera ist noch nichts da
  const [dg, serien] = await Promise.all([wuerfeVon(wer), wer === 'offen' ? [] : ladeSerien(wer)]);
  const zusammen = S.sub.wurf === 'letzte' && dg.length > 1 && wer !== 'offen';
  const d = zusammen ? null : dg.find(x => x.id === +S.sub.wurf) ?? dg[0], l = d ? [d] : dg.slice(0, 5);
  const details = await pruef(sb.from('wurf_details').select('*').in('durchgang_id', l.map(x => x.id)));
  const saetze = l.flatMap(x => details.find(y => y.durchgang_id === x.id)?.saetze ?? []).filter(s => s.length);
  const wahl = `<section class="ab polster wwahl">${spieler}
    <label>Durchgang<select id="wDg">${dg.map(x => `<option value="${x.id}" ${x === d ? 'selected' : ''}>${x.ges} am ${tTMJ(x.datum)}, ${x.art === 'spiel' ? esc(x.titel || 'Heimspiel') : 'Training'}</option>`).join('')}${dg.length > 1 && wer !== 'offen' ? `<option value="letzte" ${zusammen ? 'selected' : ''}>Die letzten ${Math.min(5, dg.length)} zusammen</option>` : ''}</select></label></section>`;
  const best = neunerListe(serien)[0], bahnen = wer === 'offen' ? '' : await bahnenKarte(dg).catch(() => '');
  const unten = `${bahnen}${best ? ab('', rz('Meiste Neuner in Folge', { sym: 'pokal', unter: `${wurfWo(best)}, zur Bestenliste`, rechts: `<b class="erg">${best.serie}</b>`, ziel: zu('schnitt', { schnitt: 'historie', hist: 'besten', spieler: null }) })) : ''}
    ${ich ? ab('', `<label class="check wfrei"><input type="checkbox" id="wFrei" ${offen.has(wer) ? 'checked' : ''}> Für alle Mitglieder freigeben</label>
      <p class="fussz">${offen.has(wer) ? 'Alle Mitglieder können hier deine einzelnen Würfe ansehen.' : 'Deine einzelnen Würfe sehen nur du und der Admin, falls etwas falsch erkannt wurde.'}</p>`) : ''}
    ${d?.profile_id && (ich || S.ich.admin) ? `<p class="ab leerz"><button type="button" class="link" data-wweg="${d.id}">${ich ? 'Das war nicht ich' : 'Zuordnung zurücknehmen'}</button></p>` : ''}`;
  if (!saetze.length) return `${wahl}<p class="ab leerz">Zu diesem Durchgang gibt es keine einzelnen Würfe mehr.</p>${unten}`;
  const a = werte(saetze), g = a.gasse, v = tempo(saetze), video = await videoKarte(d, saetze);
  return `${wahl}${ab(d ? 'Ergebnis' : 'Ergebnis im Schnitt', wurfTabelle(saetze, a, d ? 1 : l.length))}${video}
    ${d ? ab('Jeder Wurf', `<div class="wsaetze"><p><b>Volle:</b> Wurf 1 bis 15, immer auf alle neun Kegel.<br><b>Abräumen:</b> Wurf 16 bis 30, auf die Kegel, die noch stehen. Sind alle weg, kommen neue neun.</p>${saetze.map((s, i) => wurfSatz(s, i + 1, !!v)).join('')}</div><p class="fussz">Dunkel ist eine Neun, rot umrandet ein Fehlwurf, grün unterstrichen ein geräumtes Bild.${v ? ' Darunter steht die Geschwindigkeit.' : ''}${saetze.some(s => werte([s]).volle == null) ? ' Steht bei Volle und Abräumen ein Strich statt der Summe, wurde Wurf 15 nicht erkannt.' : ''}</p>`) : ''}
    ${ab(v && d ? 'Neuner und Geschwindigkeit' : 'Neuner', wurfNeuner(saetze, a, v && d ? 'Neuner' : '', d ? '' : `Aus ${l.length} Durchgängen zusammen`) + (v && d ? wurfTempo(v, a.wurf) : ''))}
    ${ab('Gasse', g ? `<div class="wbalken" aria-hidden="true">${Object.keys(GASSEN).map(k => g[k].n ? `<i class="g${k}" style="flex:${g[k].n}">${g[k].anteil >= 8 ? g[k].anteil : ''}</i>` : '').join('')}</div>${Object.keys(GASSEN).map(k => gasseZeile(k, g[k])).join('')}` : '<p class="leerz">In diesen Würfen war die Kugel nicht klar genug zu sehen.</p>')}
    ${ab('Abräumen', abraeumZeilen(a))}
    ${unten}`;
}
// ----- Training im Video: nicht gelistete YouTube-Videos der letzten 14 Tage (Tabelle training_videos), gemeldet vom Streaming-PC -----
// Ohne Tabelle oder ohne Netz fehlt nur dieser Teil
const ladeVideos = async () => (await sb.from('training_videos').select('*').order('beginn')).data ?? [];
const neuesFenster = 'target="_blank" rel="noopener"';
// Zu einem Durchgang: ab dem ersten Wurf oder ab einem der vier Sätze
async function videoKarte(d, saetze) {
  if (d?.art !== 'training' || !d.beginn) return '';
  const videos = (await ladeVideos()).filter(v => v.datum === d.datum), anfang = videoLink(videos, new Date(d.beginn) / 1000);
  const je = saetze.map(s => s[0]?.z && videoLink(videos, s[0].z));
  if (!anfang && !je.some(Boolean)) return '';
  return ab('Video vom Durchgang', `${anfang ? rz('Ab dem ersten Wurf ansehen', { sym: 'film', unter: `${fZeit(d.beginn)} Uhr${d.bahn ? `, Start auf Bahn ${d.bahn}` : ''}, bei YouTube`, href: anfang, ziel: neuesFenster }) : ''}${
    je.some(Boolean) ? `<div class="vsatz">${je.map((l, i) => l ? `<a class="btn zweit" href="${l}" ${neuesFenster}>Satz ${i + 1}</a>` : '').join('')}</div>` : ''}`);
}
// Unter „Live“: der laufende Stream und die letzten Videos
async function videoListe() {
  const videos = await ladeVideos(), live = videoLive(videos, heuteIso()), rest = videos.filter(v => v !== live).reverse();
  return `${live ? ab('Livestream', rz('Training live ansehen', { sym: 'film', unter: `Seit ${fZeit(live.beginn)} Uhr, ohne Ton`, href: videoLink([live]), ziel: neuesFenster })) : ''}${
    rest.length ? ab('Videos vom Training', rest.map(v => rz(`${wochentag(isoTag(v.datum))}, ${tagMonat(isoTag(v.datum))}`, { sym: 'film', unter: `Ab ${fZeit(v.beginn)} Uhr`, href: videoLink([v]), ziel: neuesFenster })).join('')
      + '<p class="fussz">Nur für Mitglieder, bitte die Links nicht weitergeben. Nach 14 Tagen werden die Videos gelöscht.</p>') : ''}`;
}
function bindeWuerfe() {
  bindeSpielPdf(); bindeWerSpielt();
  const ordne = async (id, profil, ok) => {
    const { error } = await sb.rpc('wurf_zuordnen', { durchgang: +id, profil });
    toast(error ? error.message : ok, !!error);
    if (S.tab !== 'training') return render();
    S.sub.wurf = null;
    training();
  };
  $('#wFrei')?.addEventListener('change', async e => {
    const an = e.target.checked, t = sb.from('wurf_freigaben'); e.target.disabled = true;
    const { error } = await (an ? t.insert({ profile_id: S.ich.id }) : t.delete().eq('profile_id', S.ich.id));
    toast(error ? error.message : an ? 'Für alle freigegeben' : 'Freigabe zurückgenommen', !!error); training();
  });
  $('#wWer')?.addEventListener('change', e => { Object.assign(S.sub, { wer: e.target.value, wurf: null }); training(); });
  $('#wDg')?.addEventListener('change', e => { S.sub.wurf = e.target.value; training(); });
  document.querySelectorAll('[data-wzu]').forEach(b => b.onclick = () => { b.disabled = true; ordne(b.dataset.wzu, S.ich.id, 'Bei dir eingetragen'); });
  document.querySelectorAll('[data-wwer]').forEach(s => s.onchange = () => { if (s.value) { s.disabled = true; ordne(s.dataset.wwer, s.value, `Eingetragen für ${name(person(s.value))}`); } });
  // Nur Admin und nur ohne Namen, das prüft auch die Datenbank
  document.querySelectorAll('[data-wdel]').forEach(b => b.onclick = async () => {
    if (!confirm(`${b.closest('.wurfz').querySelector('.erg').textContent} Kegel endgültig löschen? Der Durchgang und seine Würfe sind dann weg.`)) return;
    b.disabled = true;
    const { error } = await sb.rpc('wurf_loeschen', { durchgang: +b.dataset.wdel });
    toast(error ? error.message : 'Gelöscht', !!error);
    if (S.tab === 'training') training(); else render();
  });
  document.querySelectorAll('[data-wweg]').forEach(b => b.onclick = () => { if (confirm('Zuordnung zurücknehmen?')) ordne(b.dataset.wweg, null, 'Zurückgenommen'); });
}

// Was für Spieler und Tag schon gespeichert ist (immer frisch geladen, damit nichts doppelt eingetragen wird)
const trainingVomTag = (datum, pid) => pruef(sb.from('training_ergebnisse').select('*').eq('datum', datum).eq('profile_id', pid).order('id'));
const DG_FELDER = ['volle', 'abr', 'fw'];
// Gleiches Gesamt, aber neue Angaben zu bisher leeren Feldern: dann lässt sich der vorhandene Eintrag ergänzen
const ergaenzbar = (alt, neu) => alt.ges === neu.ges && DG_FELDER.some(k => alt[k] == null && neu[k] != null)
  && DG_FELDER.every(k => alt[k] == null || neu[k] == null || alt[k] === neu[k]);

function bindeTrainingErgebnisse(vorlage = durchgangKurz) {
  bindeWuerfe();
  document.querySelectorAll('[data-trdel]').forEach(b => b.onclick = async () => {
    if (!confirm('Trainingsergebnis löschen?')) return;
    await pruef(sb.from('training_ergebnisse').delete().eq('id', b.dataset.trdel), 'Gelöscht'); training();
  });
  $('[data-tralle]')?.addEventListener('click', () => { S.sub.trAlle = !S.sub.trAlle; training(); });
  for (const phase of Object.keys(TRAININGSPHASEN)) bindePdf(`trAus_${phase}`, () => trainingsAuswertungPdf($('#trAusSaison').value, phase));
  bindePdf('pdfTraining', trainingsListePdf);
  const f = $('#trErgForm'); if (!f) return;
  const box = $('#durchgaenge');
  // Sind Volle und Abräumen eingetragen und Gesamt noch leer, füllt die App Gesamt vor
  const bindeDg = dg => {
    const i = dg.dataset.dg, g = f[`ges${i}`], v = f[`volle${i}`], a = f[`abr${i}`];
    let auto = true;
    g.oninput = () => { auto = !g.value; };
    v.oninput = a.oninput = () => { if (auto && v.value && a.value) g.value = +v.value + +a.value; };
    dg.querySelector('.dgweg')?.addEventListener('click', () => dg.remove());
  };
  box.querySelectorAll('.durchgang').forEach(bindeDg);
  let naechste = 1;
  $('#dgPlus').onclick = () => {
    box.insertAdjacentHTML('beforeend', vorlage(naechste));
    const neu = box.lastElementChild; bindeDg(neu); neu.querySelector('input').focus(); naechste++;
  };
  const zeigeVorhandene = async () => {
    const d = formDaten(f), pid = d.profile_id || S.ich.id, ziel = $('#trDa');
    if (!ziel) return;
    const da = d.datum ? await trainingVomTag(d.datum, pid).catch(() => []) : [];
    const jetzt = formDaten(f);
    if (jetzt.datum !== d.datum || (jetzt.profile_id || S.ich.id) !== pid) return; // inzwischen anderer Tag oder Spieler gewählt
    ziel.innerHTML = da.length ? `<p class="hinweis">✅ Für ${fTag(d.datum)} schon gespeichert: <b>${da.map(x => x.ges).join(', ')}</b><br>Nur eintragen, wenn es ein weiterer Durchgang ist.</p>` : '';
  };
  for (const n of ['datum', 'profile_id']) f[n]?.addEventListener('change', zeigeVorhandene);
  zeigeVorhandene();
  const speichern = async () => {
    const d = formDaten(f);
    const opt = x => x === '' || x == null ? null : +x;
    const zeilen = [...box.querySelectorAll('.durchgang')].map(dg => dg.dataset.dg).map(i => ({
      datum: d.datum, profile_id: d.profile_id || S.ich.id,
      ges: +d[`ges${i}`], volle: opt(d[`volle${i}`]), abr: opt(d[`abr${i}`]), fw: opt(d[`fw${i}`]) }));
    for (const [k, z] of zeilen.entries())
      if (z.volle != null && z.abr != null && z.volle + z.abr !== z.ges && !confirm(`${k + 1}. Durchgang: Volle + Abräumen ergibt ${z.volle + z.abr}, eingetragen ist ${z.ges}. Trotzdem speichern?`)) return;
    // Steht das gleiche Gesamt an dem Tag schon drin? Dann nachfragen, bevor es doppelt zählt
    const da = await trainingVomTag(d.datum, d.profile_id || S.ich.id);
    const neu = [], ergaenzen = [], tagText = d.datum === heuteIso() ? 'heute' : fTag(d.datum);
    for (const z of zeilen) {
      const alt = da.find(a => ergaenzbar(a, z) && !ergaenzen.some(x => x.id === a.id));
      if (alt && confirm(`Für ${tagText} ist ${z.ges} schon eingetragen.\n\nOK: Volle, Abräumen und Fehlwürfe beim vorhandenen Ergebnis ergänzen.\nAbbrechen: nicht ergänzen.`)) {
        ergaenzen.push({ id: alt.id, werte: Object.fromEntries(DG_FELDER.filter(k => z[k] != null).map(k => [k, z[k]])) }); continue;
      }
      const gleich = da.filter(a => a.ges === z.ges).length;
      if (gleich && !confirm(`Für ${tagText} ist ${z.ges} schon ${gleich > 1 ? `${gleich}-mal ` : ''}eingetragen.\n\nWirklich noch ein Durchgang mit ${z.ges}?`)) {
        toast(`Nichts gespeichert, ${z.ges} steht schon drin`); return;
      }
      neu.push(z);
    }
    if (neu.length) await pruef(sb.from('training_ergebnisse').insert(neu), neu.length > 1 ? `${neu.length} Durchgänge gespeichert` : 'Ergebnis gespeichert');
    for (const x of ergaenzen) await pruef(sb.from('training_ergebnisse').update(x.werte).eq('id', x.id), 'Ergebnis ergänzt');
    training();
  };
  // Knopf sperren, solange gespeichert wird: ein Doppeltipp speichert nicht zweimal
  let laeuft = false;
  f.onsubmit = async e => {
    e.preventDefault(); if (laeuft) return;
    const k = f.querySelector('button.btn:not([type="button"])'); laeuft = true; k.disabled = true;
    try { await speichern(); } finally { laeuft = false; k.disabled = false; }
  };
}
function trainingsListePdf() {
  const { saison, daten } = S.cache.trainingErg, letztes = daten.map(e => e.datum).sort().at(-1), z = x => x == null ? '–' : pdfZahl(x);
  return pdf({ titel: 'Trainings-Schnittliste', unter: saisonZeile(saison), rechts: letztes ? `bis ${tagText(isoTag(letztes))}` : '', datei: `Trainings-Schnittliste_${saison.replace('/', '-')}_${dateiDatum()}.pdf` }, doc => tabelle(doc, {
    spalten: [{ kopf: 'Platz', breite: 14, rechts: true, grau: true }, { kopf: 'Name', fett: true }, ...[['Trainings', 20], ['Durchgänge', 24], ['Volle', 19], ['Abräumen', 21], ['Fehlwürfe', 21], ['Bestes', 17]].map(([kopf, breite]) => ({ kopf, breite, rechts: true })), { kopf: 'Schnitt', breite: 20, rechts: true, fett: true }],
    zeilen: trainingsListe(daten).map(e => [e.platz, schoenerName(e.name), e.tage, e.n, z(e.volle), z(e.abr), z(e.fw), e.bestes, pdfZahl(e.ges)]),
    hinweis: 'Nur Training, ohne Spiele. Der Schnitt gilt je Durchgang mit 120 Wurf. Volle, Abräumen und Fehlwürfe sind freiwillige Angaben und zählen nur, wo sie eingetragen sind.' }));
}

// ----- Trainingsauswertung als PDF: vor der Runde, während der Runde, gesamt (jede Saison beginnt am 1. Juli neu) -----
function trainingsAuswertungKarte() {
  // Trainingsdaten gibt es erst seit der Saison 2026/2027
  const saisons = [0, 1, 2, 3].map(i => { const y = +saisonVon().slice(0, 4) - i; return `${y}/${y + 1}`; }).filter(x => x >= '2026/2027');
  return `<details class="karte"><summary>Trainingsauswertung als PDF</summary>
    <p class="klein">Wer hat wie oft trainiert, wie viele Würfe und mit welchem Schnitt. Jede Auswertung gibt es einzeln.</p>
    <label>Saison<select id="trAusSaison">${saisons.map(x => `<option>${x}</option>`).join('')}</select></label>
    <div class="traus">${Object.entries(TRAININGSPHASEN).map(([k, t]) => `<button type="button" class="btn zweit" id="trAus_${k}">${t}</button>`).join('')}</div>
    <p class="klein">„Vor der Runde“ ist die Vorbereitung ab 1. Juli bis zum ersten Spiel laut Spielplan. Mit jeder neuen Saison beginnt die Zählung von vorn.</p></details>`;
}

async function trainingsAuswertungPdf(saison, phase) {
  const [y1] = saison.split('/').map(Number), von = `${y1}-07-01`, bis = `${y1 + 1}-06-30`;
  const [umfrage, ergebnisse, spiele, ergRoh] = await Promise.all([
    alleZeilen(() => sb.from('training').select('profile_id, datum').gte('datum', von).lte('datum', bis).order('id')),
    alleZeilen(() => sb.from('training_ergebnisse').select('*').gte('datum', von).lte('datum', bis).order('id')),
    alleZeilen(() => sb.from('spiele').select('anpfiff').order('id')),
    alleZeilen(() => sb.from('ergebnisse').select('*, spielberichte!inner(heim, mannschaft, datum, spieltag, gegner)').gte('spielberichte.datum', von).lte('spielberichte.datum', bis).order('id')),
  ]);
  const tag = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(d));
  const datum = d => d.split('-').reverse().join('.');
  // Rundenbeginn: erstes Spiel laut Spielplan; ist der alte Spielplan schon ersetzt, zählt der erste Spielbericht
  const start = [...spiele.filter(x => x.anpfiff && inSaison(x.anpfiff, saison)).map(x => tag(x.anpfiff)), ...ergRoh.map(x => x.spielberichte.datum)].sort()[0] ?? null;
  if (phase !== 'gesamt' && !start) return toast(`Für ${saison} ist noch kein Spielplan da, deshalb ist der Rundenbeginn unbekannt. „Gesamt“ geht schon.`, true);
  const a = trainingsAuswertung(umfrage, ergebnisse, phase, start, heuteIso());
  if (!a.spieler.length) return toast(`${TRAININGSPHASEN[phase]} ${saison}: noch kein Training eingetragen.`, true);
  const erg = ergRoh.map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum, spieltag: e.spielberichte.spieltag, gegner: e.spielberichte.gegner }));
  const spielSchnitt = new Map(schnittliste(erg, S.mitglieder).zeilen.filter(z => z.gesamt.spiele).map(z => [z.name, z.gesamt.ges]));
  const nn = id => { const p = S.mitglieder.find(m => m.id === id); return p ? `${p.nachname} ${p.vorname}`.trim() : '?'; };
  const z = x => x == null ? '–' : pdfZahl(x), ganz = x => x.toLocaleString('de-DE'), beste = a.beste[0];
  const plusminus = d => d == null ? '–' : `${d < 0 ? '−' : '+'}${pdfZahl(Math.abs(d))}`;
  await pdf({ titel: { vor: 'Training vor der Runde', waehrend: 'Training während der Runde', gesamt: 'Training gesamt' }[phase], unter: saisonZeile(saison), quer: true,
    rechts: phase === 'vor' ? `bis zum ersten Spiel am ${datum(start)}` : phase === 'waehrend' ? `ab dem ersten Spiel am ${datum(start)}` : `${datum(von)} bis ${datum(bis)}`,
    datei: `Trainingsauswertung_${saison.replace('/', '-')}_${{ vor: 'vor-der-Runde', waehrend: 'waehrend-der-Runde', gesamt: 'gesamt' }[phase]}_${dateiDatum()}.pdf` }, doc => {
    kennzahlen(doc, [[a.wochen, a.wochen === 1 ? 'Trainingswoche' : 'Trainingswochen'], [a.spieler.length, 'Spieler'], [a.teilnahmen, 'Teilnahmen'], [a.durchgaenge, 'Durchgänge'], [ganz(a.wuerfe), 'Würfe'], [z(a.schnitt), 'Schnitt je Durchgang'],
      ...(beste ? [[beste.ges, `Bestes, ${schoenerName(nn(beste.profile_id))}`]] : [])]);
    tabelle(doc, {
      spalten: [{ kopf: 'Name', fett: true }, ...[['Trainings', 20], ['Beteiligung', 24], ['Durchgänge', 24], ['Würfe', 18], ['Volle', 21], ['Abräumen', 22], ['Fehlwürfe', 21], ['Bestes', 18]].map(([kopf, breite]) => ({ kopf, breite, rechts: true })),
        { kopf: 'Ø Training', breite: 23, rechts: true, fett: true }, { kopf: 'Ø Spiele', breite: 21, rechts: true }, { kopf: 'Differenz', breite: 21, rechts: true }],
      zeilen: a.spieler.map(x => {
        const n = nn(x.id), sp = spielSchnitt.get(n) ?? null;
        return [schoenerName(n), x.trainings, `${Math.round(x.beteiligung * 100)} %`, x.durchgaenge || '–', x.durchgaenge ? ganz(x.wuerfe) : '–', z(x.volle), z(x.abr), z(x.fw), x.bestes ?? '–', z(x.ges), z(sp), plusminus(x.ges != null && sp != null ? x.ges - sp : null)];
      }),
      hinweis: 'Trainings: Termine laut Trainingsumfrage oder mit eingetragenem Ergebnis. Beteiligung: Anteil an den Trainingswochen des Zeitraums. Ein Durchgang hat 120 Wurf; Würfe zählen nur, wenn ein Ergebnis eingetragen ist. Volle, Abräumen und Fehlwürfe sind freiwillig, der Schnitt kommt nur aus Durchgängen mit Angabe. Ø Spiele: Spielschnitt der ganzen Saison. Differenz: Trainingsschnitt gegenüber dem Spielschnitt.' });
    // Einzelne Durchgänge anderer sieht wie im Reiter Training nur der Vorstand
    if (beste && vorstand()) tabelle(doc, { titel: 'Beste Durchgänge', breit: 170,
      spalten: [{ kopf: 'Platz', breite: 14, rechts: true, grau: true }, { kopf: 'Name', fett: true }, { kopf: 'Datum', breite: 28 }, ...[['Volle', 20], ['Abräumen', 22], ['Fehlwürfe', 21]].map(([kopf, breite]) => ({ kopf, breite, rechts: true })), { kopf: 'Kegel', breite: 20, rechts: true, fett: true }],
      zeilen: a.beste.map((x, i) => [i + 1, schoenerName(nn(x.profile_id)), datum(x.datum), x.volle ?? '–', x.abr ?? '–', x.fw ?? '–', x.ges]) });
  });
}

// ----- Die Fleißigsten: meiste Würfe, Trainings und Spiele einer Saison, alle Mannschaften zusammen -----
const FLEISS = { wuerfe: ['Würfe', 'Meiste Würfe', 'Würfe', 'Zählt jeden eingetragenen Durchgang im Training mit 120 Wurf. Ohne eingetragenes Ergebnis zählen keine Würfe.'],
  trainings: ['Trainings', 'Meiste Trainings', 'Anzahl', 'Zählt jedes Training, zu dem jemand eingetragen war oder ein Ergebnis gespeichert hat.'],
  spiele: ['Spiele', 'Meiste Spiele', 'Spiele', 'Alle Mannschaften zusammen, Einwechslungen zählen mit.'] };
const profilName = id => { const p = S.mitglieder.find(m => m.id === id); return p ? `${p.nachname} ${p.vorname}`.trim() : '?'; };
async function ladeFleiss() {
  const saison = saisonVon(), y = +saison.slice(0, 4), von = `${y}-07-01`, bis = `${y + 1}-06-30`;
  const [umfrage, ergebnisse, spiele] = await Promise.all([
    alleZeilen(() => sb.from('training').select('profile_id, datum').gte('datum', von).lte('datum', bis).order('id')),
    alleZeilen(() => sb.from('training_ergebnisse').select('*').gte('datum', von).lte('datum', bis).order('id')),
    alleZeilen(() => sb.from('ergebnisse').select('name, spielberichte!inner(mannschaft, datum)').gte('spielberichte.datum', von).lte('spielberichte.datum', bis).order('id')),
  ]);
  return { saison, ...fleissigste({ umfrage, ergebnisse, spiele: spiele.map(e => ({ name: e.name, mannschaft: e.spielberichte.mannschaft })), nameVon: profilName, heute: heuteIso() }) };
}
async function fleissAnsicht(kopf) {
  const f = await ladeFleiss(), art = FLEISS[S.sub.fleiss] ? S.sub.fleiss : 'wuerfe', [, titel, spalte, hinweis] = FLEISS[art], ich = profilName(S.ich.id);
  const unter = { wuerfe: x => `${x.durchgaenge} ${x.durchgaenge === 1 ? 'Durchgang' : 'Durchgänge'} mit Ergebnis`, trainings: () => `in ${f.wochen} ${f.wochen === 1 ? 'Trainingswoche' : 'Trainingswochen'}`,
    spiele: x => [1, 2, 3].filter(m => x.je[m]).map(m => `${x.je[m]} in ${MANNSCHAFTEN[m]}`).join(', ') }[art];
  zeigeFuer('schnitt', 'kasse')(`${kopf}<div class="umschalter">${Object.entries(FLEISS).map(([k, [t]]) => `<button type="button" class="${k === art ? 'an' : ''}" ${zu('schnitt', { fleiss: k })}>${t}</button>`).join('')}</div>
    ${ab(titel, f[art].length ? rangliste([spalte], f[art].map(x => ({ platz: x.platz, name: esc(schoenerName(x.name)), unter: unter(x), werte: [x.wert.toLocaleString('de-DE')], ich: x.name === ich })))
      : '<p class="leerz">In dieser Saison noch nichts eingetragen.</p>', { rechts: `Saison ${f.saison.replace('/20', '/')}` })}
    <p class="ab fussz">${hinweis}</p>`);
}
// ----- Punktesammler: Mannschaftspunkte und Satzpunkte je Spieler -----
function punkteAnsicht(kopf, saison, erg) {
  const art = S.sub.punkte === 'sp' ? 'sp' : 'mp', l = punkteListe(erg, art), ich = profilName(S.ich.id);
  const ART = { mp: ['Mannschaftspunkte', 'Punkte'], sp: ['Satzpunkte', 'Sätze'] };
  const fehlt = erg.some(e => e.gewertet && e.mp == null);
  zeigeFuer('schnitt', 'kasse')(`${kopf}<div class="umschalter">${Object.entries(ART).map(([k, [t]]) => `<button type="button" class="${k === art ? 'an' : ''}" ${zu('schnitt', { punkte: k })}>${t}</button>`).join('')}</div>
    ${ab(ART[art][0], l.length ? rangliste([ART[art][1]], l.map(z => ({ platz: z.platz, name: esc(schoenerName(z.name)), ich: z.name === ich, werte: [zahl1(z.wert)],
        unter: `${z.spiele} ${z.spiele === 1 ? 'Spiel' : 'Spiele'}, ${Math.round(z.quote * 100)} %${art === 'sp' ? ` von ${z.moeglich} Sätzen` : ''}`, ziel: zu('schnitt', { schnitt: 'liste', spieler: z.name }) })))
      : '<p class="leerz">In dieser Saison noch keine Punkte eingelesen.</p>', { rechts: `Saison ${saison.replace('/20', '/')}` })}
    <p class="ab fussz">${art === 'mp' ? 'Einen Mannschaftspunkt holt, wer sein Duell gewinnt: mehr Satzpunkte, bei 2:2 mehr Kegel. Bei Gleichstand gibt es einen halben.' : 'Einen Satzpunkt gibt es für jeden gewonnenen Satz (30 Wurf), einen halben bei gleicher Kegelzahl.'} Die Prozentzahl zeigt, wie viele der möglichen Punkte das sind. Spiele mit Auswechslung zählen nicht.${fehlt ? ' Bei einzelnen Spielen fehlen die Punkte noch.' : ''}</p>`);
}
// ----- Liga-Rangliste: alle Spieler der Liga aus der hochgeladenen Liga-Schnittliste -----
const ladeLigaSpieler = saison => zwischen(`gv-liga-${saison}`, ['liga_spieler'], () => alleZeilen(() => sb.from('liga_spieler').select('saison, liga, name, club, sp, schnitt, h_sp, h_schnitt, a_sp, a_schnitt').eq('saison', saison).order('liga').order('name').order('club')), 300000);
async function ligaAnsicht(kopf, saison) {
  const alle = await ladeLigaSpieler(saison), ich = profilName(S.ich.id), wir = x => /nordrach/i.test(x.club ?? '');
  // Vorgabe: die Liga, in der man selbst am häufigsten gespielt hat, sonst die der eigenen Mannschaft
  const meine = alle.filter(x => x.name === ich && wir(x)).sort((a, b) => b.sp - a.sp)[0]?.liga;
  const vorgabe = +Object.keys(LIGA_VON).find(m => LIGA_VON[m] === meine) || (LIGA_VON[S.ich.mannschaft] ? S.ich.mannschaft : 1);
  const m = LIGA_VON[S.sub.ligaM] ? +S.sub.ligaM : vorgabe, teil = ['heim', 'ausw'].includes(S.sub.ligaTeil) ? S.sub.ligaTeil : 'ges';
  const l = ligaRangliste(alle.filter(x => x.liga === LIGA_VON[m]), teil);
  const TEIL = { ges: 'Gesamt', heim: 'Heim', ausw: 'Auswärts' };
  zeigeFuer('schnitt', 'kasse')(`${kopf}<div class="chips">${Object.keys(LIGA_VON).map(k => `<button type="button" class="${+k === m ? 'an' : ''}" ${zu('schnitt', { ligaM: +k })}>${MANNSCHAFTEN[k]}</button>`).join('')}</div>
    <div class="umschalter">${Object.entries(TEIL).map(([k, t]) => `<button type="button" class="${k === teil ? 'an' : ''}" ${zu('schnitt', { ligaTeil: k })}>${t}</button>`).join('')}</div>
    ${ab(esc(LIGA_VON[m]), l.zeilen.length ? rangliste(['Sp.', 'Ø'], l.zeilen.map(z => ({ platz: z.platz ?? '–', name: esc(wir(z) ? schoenerName(z.name) : z.name), unter: esc(z.club ?? ''), werte: [z.sp, n2(z.schnitt)],
        ich: z.name === ich && wir(z), klasse: wir(z) ? 'wirz' : 'fremd' })))
      : '<p class="leerz">Für diese Liga ist noch keine Schnittliste hochgeladen.</p>', { rechts: l.zeilen.length ? `${l.zeilen.length} Spieler` : '', klasse: 'ligarl' })}
    <p class="ab fussz">Alle Spieler der Liga nach ihrem Schnitt${teil === 'heim' ? ' daheim' : teil === 'ausw' ? ' auswärts' : ''}, Nordracher fett. Einen Platz bekommt, wer mindestens ${l.min} Spiele hat, die anderen stehen ohne Platz am Ende. Stand ist die zuletzt hochgeladene Liga-Schnittliste.</p>`);
}
// ----- Einsätze und Festspielen (Regeln: js/logic.js) -----
const ladeEinsaetze = async saison => { const y = +saison.slice(0, 4);
  return (await alleZeilen(() => sb.from('ergebnisse').select('name, gewertet, ges, spielberichte!inner(mannschaft, datum, spieltag)').gte('spielberichte.datum', `${y}-07-01`).lte('spielberichte.datum', `${y + 1}-06-30`).order('id')))
    .map(e => ({ name: e.name, gewertet: e.gewertet, ges: e.ges, ...e.spielberichte })); };
async function einsaetzeAnsicht(kopf) {
  const saison = saisonVon(), ich = profilName(S.ich.id), [einsaetze, { spiele }] = await Promise.all([ladeEinsaetze(saison), ladeSpiele()]);
  const f = festspielen(einsaetze, spiele.filter(s => inSaison(s.anpfiff, saison))), je = new Map(), schon = f.endgueltig && (!f.ab || heuteIso() >= f.ab);
  for (const e of einsaetze) { if (!je.has(e.name)) je.set(e.name, { 1: 0, 2: 0, 3: 0 }); je.get(e.name)[e.mannschaft]++; }
  const alle = [...je].map(([name, m]) => ({ name, m, n: m[1] + m[2] + m[3] })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de'));
  const marke = { fest: `<span class="marke du">${f.endgueltig ? 'fest' : 'wäre fest'}</span>`, frei: '<span class="marke still">nicht fest</span>' };
  const ab_ = f.ab ? `Ab ${wochentag(isoTag(f.ab))}, ${tagMonat(isoTag(f.ab))},` : `Nach Spieltag ${REGELN.stichtag}`;
  zeigeFuer('schnitt', 'kasse')(`${kopf}
    ${ab(`Festspielen in ${MANNSCHAFTEN[1]}`, `<p class="erkl">${schon ? 'Die vier Besten aus Männer 1 dürfen' : `${ab_} dürfen die vier Besten aus Männer 1`} nicht mehr in Mixed 1 oder Mixed 2 spielen. Es zählt, wer bis Spieltag ${REGELN.stichtag} mindestens ${FEST_AB_EINSAETZE} Einsätze in Männer 1 und den besten Schnitt hat.</p>
      ${f.zeilen.map(z => rz(esc(schoenerName(z.name)), { klasse: z.name === ich ? 'wir' : '', unter: `${z.einsaetze} ${z.einsaetze === 1 ? 'Einsatz' : 'Einsätze'}${z.schnitt ? `, Schnitt ${zahl1(Math.round(z.schnitt * 10) / 10)}` : ''}`,
        rechts: marke[z.stand] ?? `<span class="marke still">noch ${z.fehlt} bis ${FEST_AB_EINSAETZE}</span>` })).join('') || '<p class="leerz">In dieser Saison noch keine Spielberichte.</p>'}`, { rechts: f.spieltag ? `nach Spieltag ${Math.min(f.spieltag, REGELN.stichtag)}` : '' })}
    ${alle.length ? ab('Einsätze in dieser Saison', rangliste([`von ${REGELN.maxSpiele}`], alle.map(z => ({ platz: alle.findIndex(x => x.n === z.n) + 1, name: esc(schoenerName(z.name)), unter: [1, 2, 3].filter(m => z.m[m]).map(m => `${z.m[m]} in ${MANNSCHAFTEN[m]}`).join(', '), werte: [z.n], ich: z.name === ich })))) : ''}
    <p class="ab fussz">Jeder Einsatz zählt, auch eine Einwechslung. Mehr als ${REGELN.maxSpiele} Spiele sind in einer Saison nicht erlaubt. Zwischen Mixed 1 und Mixed 2 darf frei gewechselt werden.</p>
    ${ab('', rz('Regeln kurz erklärt', { sym: 'blatt', ziel: zu('profil', { profil: 'regeln' }) }))}`);
}
// Eigener Stand beim Eintragen fürs Training; wer noch nichts hat (z. B. passive Mitglieder), sieht nur den Weg zur Liste
async function fleissKarte() {
  const f = await ladeFleiss(), ich = profilName(S.ich.id), mein = Object.fromEntries(Object.keys(FLEISS).map(k => [k, f[k].find(x => x.name === ich)]));
  const vor = mein.wuerfe && f.wuerfe.filter(x => x.wert > mein.wuerfe.wert).at(-1), fehlt = vor ? (vor.wert - mein.wuerfe.wert) / 120 : 0;
  const unter = vor ? `Noch ${fehlt === 1 ? 'ein Durchgang' : `${fehlt} Durchgänge`} bis Platz ${vor.platz} bei den Würfen` : mein.wuerfe ? 'Bei den Würfen liegst du vorn' : 'Meiste Würfe, Trainings und Spiele';
  const zahlen = Object.values(mein).some(Boolean) ? `<div class="zahlen">${Object.entries(FLEISS).map(([k, [t]]) => `<div><b>${(mein[k]?.wert ?? 0).toLocaleString('de-DE')}</b><small>${t}${mein[k] ? `<br>Platz ${mein[k].platz}` : ''}</small></div>`).join('')}</div>` : '';
  return ab(zahlen ? 'Dein Fleiß' : '', `${zahlen}${rz('Die Fleißigsten der Saison', { sym: 'pokal', unter, ziel: zu('schnitt', { schnitt: 'fleiss' }) })}`, zahlen ? { rechts: `Saison ${f.saison.replace('/20', '/')}` } : {});
}

// Trainingsbeteiligung, gezählt wie bei „Die Fleißigsten“: ab dem Tag nach dem Training, laut Umfrage oder Ergebnis
async function trainingStatistik() {
  const saison = saisonVon(), y = +saison.slice(0, 4), laden = t => alleZeilen(() => sb.from(t).select('datum, profile_id').gte('datum', `${y}-07-01`).lte('datum', `${y + 1}-06-30`).order('id'));
  const { wochen, spieler } = trainingsAuswertung(await laden('training'), await laden('training_ergebnisse'), 'gesamt', null, heuteIso());
  if (!spieler.length) return '';
  const ich = spieler.find(x => x.id === S.ich.id)?.trainings ?? 0;
  return `<details class="karte"><summary>Trainingsbeteiligung</summary>
    <p class="klein">${wochen} ${wochen === 1 ? 'Trainingswoche' : 'Trainingswochen'} in der Saison ${saison}. Du warst ${ich}-mal dabei.</p>
    <div class="tabelle"><table><thead><tr><th>Pl.</th><th class="links">Name</th><th>Trainings</th><th>Wochen</th></tr></thead>
    <tbody>${spieler.map((z, i) => `<tr class="${z.id === S.ich.id ? 'ich' : ''}"><td>${i + 1}</td><td class="links">${esc(name(person(z.id)))}</td><td>${z.trainings}</td><td>${Math.round(z.beteiligung * 100)} %</td></tr>`).join('')}</tbody></table></div>
  </details>`;
}

// ---------- Saison ----------
// Gewählte Saison: Standard ist die aktuelle, sonst die neueste mit Daten
function saisonAuswahl(daten) {
  const liste = [...new Set([saisonVon(), ...daten.filter(Boolean).map(saisonVon)])].sort().reverse();
  if (!S.sub.saison || !liste.includes(S.sub.saison)) S.sub.saison = saisonVon();
  const html = liste.length > 1
    ? `<label class="kopfteil saisonwahl"><select id="saisonSel" aria-label="Saison">${liste.map(x => `<option value="${x}" ${x === S.sub.saison ? 'selected' : ''}>${x.replace('/20', '/')}</option>`).join('')}</select>${symbol('rechts')}</label>`
    : '';
  return { saison: S.sub.saison, html };
}
function bindeSaison(neuZeichnen) {
  $('#saisonSel')?.addEventListener('change', e => { S.sub.saison = e.target.value; S.sub.spieltag = null; neuZeichnen(); });
}
// Rangliste über die volle Breite: Platz, Name mit Unterzeile, rechts bis zu drei Werte (der letzte fett). Die eigene Zeile ist grau mit orangem Strich.
// Es stehen immer alle Zeilen da. Texte kommen maskiert.
function rangliste(spalten, zeilen) {
  const el = z => { const tag = z.ziel ? 'button' : 'div'; return `<${tag} ${z.ziel ? `type="button" ${z.ziel}` : ''} class="rlz ${z.ich ? 'ich' : ''} ${z.klasse ?? ''}"><span class="pl"><b>${z.platz}</b>${z.trend ?? ''}</span><span class="t"><b>${z.name}</b><small>${z.unter}</small></span>${z.werte.map(w => `<span class="w">${w}</span>`).join('')}</${tag}>`; };
  return `<div class="rl s${spalten.length}"><div class="rlk"><span></span><span>Name</span>${spalten.map(s => `<span class="w">${s}</span>`).join('')}</div>${zeilen.map(el).join('')}</div>`;
}
const inSaison = (datum, saison) => saisonVon(datum) === saison;

// ---------- Aufstellung ----------
async function ladeSpiele() {
  return zwischen('spiele', ['spiele', 'spielorte', 'aufstellung', 'fahrten'], ladeSpieleFrisch, 60000);
}
async function ladeSpieleFrisch() {
  const [spiele, orte, auf, fahrten] = await Promise.all([
    alleZeilen(() => sb.from('spiele').select('*').order('spieltag').order('mannschaft').order('id')),
    pruef(sb.from('spielorte').select('*').order('name')),
    alleZeilen(() => sb.from('aufstellung').select('*').order('spiel_id').order('position')),
    alleZeilen(() => sb.from('fahrten').select('*').order('spiel_id').order('profile_id')),
  ]);
  return { spiele, orte, auf, fahrten };
}

// ----- Liveticker: Zwischenstand der Heimspiele, gemeldet vom Programm am Streaming-PC -----
// S.ticker: spiel_id -> Zeile der Tabelle, S.tickerFuer: Spiele, bei denen er auf dieser Seite stehen darf (noch kein Spielbericht)
async function ladeTicker(alle) {
  S.tickerSpiele = alle;
  const ids = tickerFenster(alle).map(s => s.id);
  if (!ids.length) { S.ticker = new Map(); return; }
  const { data } = await sb.from('liveticker').select('spiel_id, stand, aktualisiert, namen').in('spiel_id', ids);
  if (data) S.ticker = new Map(data.map(z => [z.spiel_id, mitNamen(z, person)]));   // ohne Netz bleibt der letzte Stand stehen
}
const tickerIds = () => (S.tickerFuer ?? []).filter(s => liesTicker(S.ticker?.get(s.id))).map(s => s.id).join();
function zeigeTicker(spiele) { S.tickerFuer = spiele; S.tickerGezeigt = tickerIds(); }
const ticker = s => S.tickerFuer?.some(x => x.id === s.id) ? liesTicker(S.ticker?.get(s.id)) : null;
// Knopf zum Livestream, solange eines dieser Spiele läuft: weg, sobald der Endstand oder der Spielbericht da ist
const streamKnopf = spiele => spiele.some(s => S.tickerFuer?.some(x => x.id === s.id) && imStream(s) && !ticker(s)?.ende)
  ? `<div class="streamk"><a class="btn" href="${esc(ORTE.stream)}" target="_blank" rel="noopener">${symbol('film')}Livestream ansehen</a></div>` : '';
const TICKER = {
  start: (t, s) => heldHtml({ ueber: `${marke(t)} ${MANNSCHAFTEN[s.mannschaft]}, Stand ${fZeit(t.am)} Uhr`, gross: holzText(t), z1: `${t.punkte ? `${punkteText(t)} Punkte ` : ''}gegen<br>${wieder(s.gegner)}`,
    z2: `${abstandText(t)}, antippen für alle`, logo: gegnerBild(s.gegner, 60), ziel: zu('spiele', { aufst: 'spieltag', saison: saisonVon(s.anpfiff), spieltag: s.spieltag, spiel: s.id }) }),
  kurz: t => `${marke(t)} ${holzText(t)}`,
  zeile: t => `<span class="lsum">${marke(t)}<b>${holzText(t)}</b></span><small>${t.punkte ? `${punkteText(t)} Punkte, ` : ''}Stand ${fZeit(t.am)} Uhr</small>`,
  // auswärts steht der Gegner links, dann auch seine Zahl
  mitte: (t, s) => `<b${t.punkte?.some(x => x % 1) ? ' class="halb"' : ''}>${punkteText(s.heim ? t : { punkte: t.punkte?.slice().reverse() }, ' : ') || '–'}</b><small>${marke(t)}</small>`,
  fakten: (t, s) => `<span><b>${holzText(s.heim ? t : { holz: t.holz.slice().reverse() })}</b><small>${abstandText(t)}, Stand ${fZeit(t.am)} Uhr</small></span>`,
  duelle: t => (t.hand ? `<p class="hinw">Von Hand gemeldet${t.von && person(t.von) ? ` von ${nameP(t.von)}` : ''}, ${t.ende ? 'Endstand' : `nach Durchgang ${handDurchgaenge(t).fertig.length} von ${handDurchgaenge(t).zahl}`}. Es gilt der Spielbericht.</p>` : '') + duelleHtml(t, S.ich),
};
// ----- Auswärtsspiel von Hand melden: je Durchgang zwei Paare mit Kegeln und Mannschaftspunkt (Funktion auswaerts_melden) -----
// Melden dürfen die Aufgestellten des Spiels und die Sportleitung, ab einer Stunde vor dem Anpfiff, bis der Spielbericht da ist
function meldeBox(s, leute) {
  if (!meldeFenster(s) || !(sportleitung() || leute.some(x => x.profile_id === S.ich.id))) return '';
  const t = ticker(s), hand = t?.hand ? t : null, dz = spielerZahl(LIGA_VON[s.mannschaft]) / 2, fertig = hand ? handDurchgaenge(hand).fertig : [];
  const naechster = Array.from({ length: dz }, (_, i) => i + 1).find(d => !fertig.includes(d)) ?? dz;
  const d = S.sub.melde?.spiel === s.id && S.sub.melde.dg <= dz ? S.sub.melde.dg : naechster;
  const reihe = leute.slice().sort((a, b) => a.position - b.position), tn = x => { const p = person(x.profile_id); return p ? `${p.nachname}, ${p.vorname}` : ''; };
  const paar = j => { const i = (d - 1) * 2 + j, alt = hand?.paare[i]?.lage === 'fertig' ? hand.paare[i] : null, vor = alt?.wir.name || tn(reihe[i] ?? {});
    const namen = [...new Set([vor, ...reihe.map(tn)].filter(Boolean))];
    return `<fieldset class="meldep"><legend>Paar ${j + 1}</legend>
      <label>Von uns${namen.length ? `<select name="n${j}">${namen.map(n => `<option ${n === vor ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : `<input name="n${j}" maxlength="40" required placeholder="Name">`}</label>
      <label>Gegner (Name freiwillig)<input name="g${j}" maxlength="40" value="${esc(alt?.sie.name ?? '')}" placeholder="Gegner ${i + 1}"></label>
      <div class="zweik"><label>Kegel Nordrach<input name="k${j}" type="number" inputmode="numeric" min="0" max="999" required value="${alt?.wir.holz ?? ''}"></label>
        <label>Kegel Gegner<input name="gk${j}" type="number" inputmode="numeric" min="0" max="999" required value="${alt?.sie.holz ?? ''}"></label></div>
      <div class="pkt" role="radiogroup" aria-label="Wer hat den Mannschaftspunkt?">${[[1, 'Punkt für uns'], [.5, 'Geteilt'], [0, 'Gegner']].map(([w, text]) => `<label><input type="radio" name="p${j}" value="${w}" required ${alt?.mp === w ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`; };
  return `<section class="ab"><details class="klappz" id="meldeBox" ${S.sub.melde?.spiel === s.id ? 'open' : ''}><summary>${symbol('stift', 'l')}Ergebnis melden${fertig.length ? `, ${fertig.length} von ${dz} ${dz === 1 ? 'Durchgang' : 'Durchgängen'} da` : ''}</summary>
    <form id="meldeForm" class="meldeform" data-spiel="${s.id}">
      <label>Durchgang<select name="dg" id="meldeDg">${Array.from({ length: dz }, (_, i) => `<option value="${i + 1}" ${i + 1 === d ? 'selected' : ''}>Durchgang ${i + 1}${fertig.includes(i + 1) ? ' (gemeldet, ändern)' : ''}</option>`).join('')}</select></label>
      ${paar(0)}${paar(1)}
      <p class="klein grau">Einmal je Durchgang: Kegel beider Spieler und wer den Mannschaftspunkt hat. Alle Mitglieder sehen den Zwischenstand sofort. Sobald der Spielbericht hochgeladen ist, gilt der.</p>
      <button class="btn voll">Durchgang speichern</button></form></details></section>`;
}
document.addEventListener('change', e => { if (e.target.id !== 'meldeDg') return; S.sub.melde = { spiel: +e.target.form.dataset.spiel, dg: +e.target.value }; spiele(); });
document.addEventListener('toggle', e => { if (e.target.id === 'meldeBox' && !e.target.open && S.sub.melde) S.sub.melde = null; }, true);
document.addEventListener('submit', async e => {
  if (e.target.id !== 'meldeForm') return;
  e.preventDefault(); const f = e.target, d = formDaten(f), spiel = +f.dataset.spiel;
  const paare = [0, 1].map(j => ({ n: String(d['n' + j] ?? '').trim(), g: String(d['g' + j] ?? '').trim(), k: +d['k' + j], gk: +d['gk' + j], p: +d['p' + j] }));
  if (paare[0].n && paare[0].n === paare[1].n) return toast('In beiden Paaren steht derselbe Name.', true);
  const knopf = f.querySelector('button'); knopf.disabled = true;
  try {
    await pruef(sb.rpc('auswaerts_melden', { spiel, durchgang: +d.dg, paare }), 'Gemeldet, danke');
    S.sub.melde = null; await ladeTicker(S.tickerSpiele); spiele();
  } catch { knopf.disabled = false; }
});
// Baustein, der sich alle 20 Sekunden selbst erneuert
const tick = (art, s, el = 'div', klasse = '') => `<${el} class="${klasse}" data-tick="${art}" data-spiel="${s.id}">${TICKER[art](ticker(s), s)}</${el}>`;
let tickerTakt = 0;
async function erneuereTicker() {
  const tab = S.tab;
  if (document.visibilityState !== 'visible' || !S.ich?.freigegeben || !['news', 'spiele'].includes(tab) || !S.tickerSpiele || !tickerFenster(S.tickerSpiele).length) return;
  // Nur Auswärtsspiele im Fenster: Der Stand kommt von Hand und höchstens je Durchgang, dann reicht eine Abfrage in der Minute
  if (!imFenster(S.tickerSpiele).length && ++tickerTakt % 3) return;
  await ladeTicker(S.tickerSpiele);
  if (S.tab !== tab || wartet) return;
  zeigeWerSpielt();
  // Ticker beginnt oder endet: Seite neu aufbauen, außer jemand gibt gerade etwas ein
  if (tickerIds() !== S.tickerGezeigt) { if (!inBearbeitung() && !S.sub.bearbeite && !$('#inhalt details[open]')) await (tab === 'news' ? news({ leise: true }) : spiele()); return; }
  erneuereTickerFelder();
}
async function erneuereTraining() {
  if (document.visibilityState !== 'visible' || !S.ich?.freigegeben || !document.querySelector('[data-trlive], [data-werspielt=training]')) return;
  await ladeTrainingLive();
  if (wartet) return;
  zeigeWerSpielt();
  const z = $('[data-trlive]'), neu = z && trainingLiveZeile();
  if (z && z.dataset.neu !== neu) { z.innerHTML = neu; z.dataset.neu = neu; }
}
function erneuereTickerFelder() {
  document.querySelectorAll('[data-tick]').forEach(e => {
    const s = S.tickerFuer.find(x => x.id === +e.dataset.spiel), t = s && ticker(s), neu = t && TICKER[e.dataset.tick](t, s);
    if (neu && e.dataset.neu !== neu) { e.innerHTML = neu; e.dataset.neu = neu; }
  });
}
setInterval(() => { erneuereTicker().catch(() => {}); erneuereTraining().catch(() => {}); erneuerePokal().catch(() => {}); }, 20e3);
document.addEventListener('visibilitychange', () => { erneuereTicker().catch(() => {}); erneuereTraining().catch(() => {}); erneuerePokal().catch(() => {}); });
// ----- Pokal (Tabelle pokalspiele): eigene Spiele, getrennt von Liga, Schnitt und Einsätzen -----
S.pokale = [];
async function ladePokale() {
  const { data } = await sb.from('pokalspiele').select('*').order('anpfiff');   // ohne Netz bleibt der letzte Stand stehen
  if (data) S.pokale = data;
  S.pokalLive = pokalLive();
}
S.pokalTeams = [];
async function ladePokalTeams() {
  const { data } = await sb.from('liga_tabellen').select('liga, spieltag, tabelle:daten->tabelle').eq('saison', saisonVon());
  if (data) S.pokalTeams = ligaMannschaften(data);
}
const pokale = () => S.pokale.filter(p => !p.test || S.ich?.admin);   // auch in der „Ansicht als Mitglied“
const pokalName = p => `Pokal${rundeText(p) ? `, ${rundeText(p)}` : ''}`;
// Nummern der Pokalspiele, die gerade laufen
const pokalLive = () => pokalImFenster(pokale()).filter(p => { const t = liesPokal(p); return t && (t.live || !t.ende); }).map(p => p.id).join();
// Pokalspiele im Kopf der Startseite, höchstens eines je Mannschaft: ab 14 Tage vorher, wenn vorher kein Ligaspiel kommt, und bis zum Tag danach
function pokalStart(mein, frisch) {
  if (S.probe) return S.probe.map(x => x.zeile());
  const tag = p => tageBisDatum(p.anpfiff), l = pokale().filter(p => liesPokal(p) ? tag(p) >= -1 : tag(p) <= 14 && Date.now() - new Date(p.anpfiff) < 6 * 3600e3);
  const erst = l[0]; if (!erst || mein && ticker(mein)) return [];
  if (!l.some(p => tag(p) <= 0) && (mein && tageBisDatum(mein.anpfiff) <= 0 || tag(erst) > 1 && (frisch || mein && new Date(mein.anpfiff) < new Date(erst.anpfiff)))) return [];
  const zweit = l.find(p => !p.mannschaften.some(m => erst.mannschaften.includes(m)) && new Date(p.anpfiff) - new Date(erst.anpfiff) < 7 * 864e5);
  return zweit ? [erst, zweit] : [erst];
}
const pokalZeile = p => {
  const t = liesPokal(p);
  return `<div class="pkeintrag">${rz(`${esc(pokalName(p))}${p.test ? ' <i class="marke">Test</i>' : ''}`, { sym: 'pokal', ziel: zu('spiele', { aufst: 'pokal', pokal: p.id }),
    unter: `${teamText(p)}<br>${t ? `${marke(t)} ${[platzText(t), punkteKegel(t)].filter(Boolean).join(', ')}` : `${wochentag(p.anpfiff)}, ${tagMonat(p.anpfiff)}, ${fZeit(p.anpfiff)} Uhr${p.ort ? `, ${esc(p.ort)}` : ''}`}` })}${gegnerHtml(p)}</div>`;
};
const pokalListe = l => l.length ? ab('Pokal', l.map(pokalZeile).join('')) : '';
const POKAL = {
  start: (t, p) => `<div class="pkfeld" role="link" tabindex="0" ${zu('spiele', { aufst: 'pokal', pokal: p.id })}><div class="pkzeit"><span><small>${t ? `${marke(t)} ` : ''}${teamText(p)}${rundeText(p) ? `, ${esc(rundeText(p))}` : ''}${p.test && !S.probe ? ' (Test)' : ''}</small>
    <h2>${t ? platzText(t) : `${tageBisDatum(p.anpfiff) === 0 ? 'Heute' : wochentag(p.anpfiff).slice(0, 2)} ${fZeit(p.anpfiff)}`}</h2><small>${t ? punkteKegel(t) : `${tagMonat(p.anpfiff)}${p.ort ? `, ${esc(p.ort)}` : ''}`}</small></span>${symbol('rechts', 'pf')}</div>${gegnerHtml(p)}</div>`,
  kopf: (t, p) => pokalKopfHtml(t, fZeit(t.am), p),
  rang: t => rangHtml(t),
  durchgaenge: (t, p, el) => durchgaengeHtml(t, [...(el?.querySelectorAll('details[open]') ?? [])].map(d => +d.dataset.dg)),
};
const pokalTeil = (art, p, klasse = '') => `<div class="${klasse}" data-pokal="${art}" data-id="${p.id}">${POKAL[art](liesPokal(p), p)}</div>`;
function zeichnePokal(p) {
  const t = liesPokal(p); if (!t) return;
  document.querySelectorAll(`[data-pokal][data-id="${p.id}"]`).forEach(e => { const neu = POKAL[e.dataset.pokal](t, p, e); if (e.dataset.neu !== neu) { e.innerHTML = neu; e.dataset.neu = neu; } });
}
async function erneuerePokal() {
  const tab = S.tab, l = pokalImFenster(S.pokale), vorher = S.pokalLive;
  if (document.visibilityState !== 'visible' || !S.ich?.freigegeben || !['news', 'spiele'].includes(tab) || !l.length) return;
  const { data } = await sb.from('pokalspiele').select('id, stand, aktualisiert').in('id', l.map(p => p.id));
  if (!data || S.tab !== tab || wartet) return;
  const neu = [];
  for (const z of data) { const p = S.pokale.find(x => x.id === z.id); if (!p) continue; if (!p.stand && z.stand) neu.push(p.id); Object.assign(p, z); }
  S.pokalLive = pokalLive();
  // Der erste Zwischenstand ist da oder das Pokalspiel ist vorbei: Seite neu aufbauen, außer jemand gibt gerade etwas ein
  if ((neu.length || S.pokalLive !== vorher) && !inBearbeitung() && !$('#inhalt details[open]')) { await (tab === 'news' ? news({ leise: true }) : spiele()); return; }
  l.forEach(zeichnePokal);
}
// Ein Wurf alle 0,3 Sekunden, ein ganzer Probe-Pokal dauert so etwa 2,5 Minuten. S.probe: je Mannschaft ein Pokalspiel
setInterval(() => {
  if (!S.probe || S.probe.pause || S.probe.every(x => x.ende) || wartet || document.visibilityState !== 'visible' || !(S.tab === 'news' || S.tab === 'spiele' && String(S.sub.pokal).startsWith('probe'))) return;
  S.probe.forEach(x => { x.weiter(); zeichnePokal(x.zeile()); }); if (S.probe.every(x => x.ende) && S.tab === 'spiele') spiele();
}, 300);
const probeNeu = () => { S.probe = [neueProbe(1), neueProbe(2)]; S.probe.forEach(x => x.weiter()); };
const LIGEN = ['Bundesliga', 'Baden-Württemberg-Liga', 'Verbandsliga Männer', 'Verbandsliga Frauen', 'Landesliga Männer', 'Bezirksliga', 'Bezirksklasse A', 'Bezirksklasse B', 'Bezirksklasse 4er'];
const pokalFormular = p => `<form id="pokalForm">
  <label>Beginn<input name="anpfiff" type="datetime-local" value="${lokalInput(p?.anpfiff)}" required></label>
  <label>Runde<input name="runde" value="${esc(p?.runde ?? '')}" maxlength="40" placeholder="z. B. 1. Runde" required></label>
  <label>Unsere Mannschaft<select name="team">${[['1', 'Pokal-Mannschaft 1'], ['2', 'Pokal-Mannschaft 2'], ['1,2', 'Beide, nur im Finale möglich']].map(([w, n]) => `<option value="${w}" ${String(p?.mannschaften ?? 1) === w ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>Ort<input name="ort" value="${esc(p?.ort ?? '')}" maxlength="60" placeholder="z. B. Kegelstüble Nordrach"></label>
  ${[0, 1, 2].map(i => { const g = p ? gegnerVon({ gegner: p.gegner })[i] : null; return `<div class="pkgegner"><label>${i + 1}. Gegner<input name="g${i}" value="${esc(g?.name ?? '')}" maxlength="40" list="pkTeams" placeholder="z. B. KSC Marlen 1"></label><label>Liga<input name="l${i}" value="${esc(g?.liga ?? '')}" maxlength="40" list="pkLigen"></label></div>`; }).join('')}
  <datalist id="pkTeams">${S.pokalTeams.map(x => `<option value="${esc(x.name)}">${esc(x.liga)}</option>`).join('')}</datalist><datalist id="pkLigen">${[...new Set([...S.pokalTeams.map(x => x.liga), ...LIGEN])].map(l => `<option value="${esc(l)}"></option>`).join('')}</datalist>
  ${!p && S.ich.admin ? '<label class="check"><input type="checkbox" name="test"> Test, nur für Admins sichtbar</label>' : ''}
  <button class="btn">Speichern</button> ${p ? '<button type="button" class="btn rot" id="pokalLoeschen">Löschen</button>' : ''}</form>`;
async function pokalSeite() {
  const wahl = S.sub.pokal, probe = String(wahl).startsWith('probe');
  if (probe && !S.ich.admin || wahl == null && !sportleitung()) return geheZu('spiele', { aufst: 'spieltag', spiel: null, pokal: null });
  if (probe) { if (!S.probe) probeNeu(); }
  else await Promise.all([ladePokale(), sportleitung() && ladePokalTeams()]);
  const p = probe ? S.probe[wahl === 'probe2' ? 1 : 0].zeile() : wahl != null && pokale().find(x => x.id === wahl), t = p && liesPokal(p);
  if (wahl != null && !p) return geheZu('spiele', { aufst: 'spieltag', spiel: null, pokal: null });
  const kopf = p => seitenkopf(p ? '' : 'Pokal', p && !sportleitung() ? 'Spiele' : p ? 'Pokal' : 'Vorstand', p ? 'spiele' : 'vorstand', !p ? { vorstand: null } : sportleitung() ? { aufst: 'pokal', pokal: null } : { aufst: 'spieltag', spiel: null, pokal: null });
  const regeln = ab('', rz('Pokalregeln', { sym: 'info', unter: 'Wertung und Ablauf, kurz erklärt', ziel: zu('profil', { profil: 'regeln' }) }));
  zeigeFuer('spiele')(!p ? `${kopf()}
    ${ab('Pokalspiele', pokale().reverse().map(pokalZeile).join('') || '<p class="leerz">Noch keines eingetragen.</p>')}
    ${S.ich.admin ? ab('Ausprobieren', rz('Probe-Pokal starten', { sym: 'zauber', unter: 'Zwei Mannschaften, ausgedachte Zahlen, nur auf diesem Handy', ziel: 'id="probeStart"' })) : ''}
    <details class="karte"><summary>Pokalspiel eintragen</summary>${pokalFormular()}</details>${regeln}`
    : `${kopf(p)}
    <div class="kopfteil">${t ? pokalTeil('kopf', p, 'held') : `<div class="held"><p class="ue">${teamText(p)}${rundeText(p) ? `, ${esc(rundeText(p))}` : ''}</p><h1 style="--n:13">${wochentag(p.anpfiff).slice(0, 2)} ${fZeit(p.anpfiff)}</h1><p class="z1">${tagMonat(p.anpfiff)}${p.ort ? `, ${esc(p.ort)}` : ''}</p><p class="z2">Der Zwischenstand steht hier, sobald gespielt wird</p></div>`}</div>
    ${p.test ? `<p class="ab hinweisz">${symbol('info')}${probe ? 'Probe mit ausgedachten Zahlen, nichts wird gespeichert. Bis du sie beendest, steht sie auch auf der Startseite.' : 'Test, nur Admins sehen dieses Pokalspiel.'}</p>` : ''}
    ${probe ? ab('', `<div class="knopfzeile">${S.probe.every(x => x.ende) ? '' : `<button type="button" class="btn zweit" id="probePause">${S.probe.pause ? 'Weiter' : 'Pause'}</button><button type="button" class="btn zweit" id="probeVor">Durchgang zu Ende</button>`}<button type="button" class="btn zweit" id="probeNeu">Von vorn</button><button type="button" class="btn zweit" id="probeEnde">Probe beenden</button></div>`, { klasse: 'polster pkprobe' }) + ab('', rz(`Pokal-Mannschaft ${wahl === 'probe2' ? 1 : 2} ansehen`, { sym: 'pokal', ziel: zu('spiele', { aufst: 'pokal', pokal: wahl === 'probe2' ? 'probe1' : 'probe2' }) })) : ''}
    ${gegnerVon(p).length && !t ? ab('Gegner', gegnerVon(p).map(g => rz(esc(g.name), { links: gegnerBild(g.name, 34) || symbol('leute', 'l'), unter: esc(g.liga) })).join('')) : ''}
    ${t ? ab('Rangliste', pokalTeil('rang', p), { rechts: 'Kegel, Punkte' }) + ab('', pokalTeil('durchgaenge', p), { klasse: 'duelle' }) : ''}${regeln}
    ${!probe && sportleitung() ? ab('Für Vorstand und Sportwarte', `<details class="klappz"><summary>${symbol('regler', 'l')}Zeit, Ort oder Gegner ändern</summary>${pokalFormular(p)}</details>
      <details class="klappz" id="streamBox"><summary>${symbol('link', 'l')}Liveticker: Streaming-PC verbinden</summary><div id="streamInhalt"></div></details>`) : ''}`);
  bindeStreamPc();
  $('#probeStart')?.addEventListener('click', () => { probeNeu(); geheZu('spiele', { aufst: 'pokal', pokal: 'probe1' }); });
  $('#probeNeu')?.addEventListener('click', () => { probeNeu(); spiele(); });
  $('#probeEnde')?.addEventListener('click', () => { S.probe = null; geheZu('spiele', { aufst: 'pokal', pokal: null }); });
  $('#probePause')?.addEventListener('click', e => { S.probe.pause = !S.probe.pause; e.target.textContent = S.probe.pause ? 'Weiter' : 'Pause'; });
  $('#probeVor')?.addEventListener('click', () => { S.probe.forEach(x => { if (!x.ende) x.durchgangEnde(); zeichnePokal(x.zeile()); }); if (S.probe.every(x => x.ende)) spiele(); });
  // Steht die Mannschaft in einer unserer Ligatabellen, trägt sich die Liga selbst ein
  [0, 1, 2].forEach(i => $(`#pokalForm [name=g${i}]`)?.addEventListener('change', e => { const l = ligaVon(e.target.value.trim(), S.pokalTeams); if (l) $(`#pokalForm [name=l${i}]`).value = l; }));
  $('#pokalForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formDaten(e.target);
    const row = { anpfiff: berlinZeit(f.anpfiff).toISOString(), runde: f.runde.trim(), ort: f.ort.trim(), mannschaften: f.team.split(',').map(Number),
      gegner: [0, 1, 2].map(i => ({ n: f[`g${i}`].trim(), l: f[`l${i}`].trim() })).filter(g => g.n) };
    if (p) await pruef(sb.from('pokalspiele').update(row).eq('id', p.id), 'Gespeichert');
    else await pruef(sb.from('pokalspiele').insert({ ...row, test: f.test === 'on' }), 'Pokalspiel angelegt');
    spiele();
  });
  $('#pokalLoeschen')?.addEventListener('click', async () => {
    if (!confirm('Pokalspiel samt Ergebnis löschen?')) return;
    await pruef(sb.from('pokalspiele').delete().eq('id', p.id), 'Gelöscht'); geheZu('spiele', { aufst: 'pokal', pokal: null });
  });
}

// Code für das Programm am Streaming-PC (nur Vorstände und Sportwarte)
function bindeStreamPc() {
  const box = $('#streamBox'), el = $('#streamInhalt'); if (!box) return;
  const zeige = async code => {
    const { data, error } = await sb.from('liveticker_geraet').select('erzeugt, zuletzt').maybeSingle();
    if (error) { el.innerHTML = '<p class="klein grau">Der Liveticker ist noch nicht eingerichtet.</p>'; return; }
    el.innerHTML = `${code ? `<p>Diesen Code im Programm am Streaming-PC unter „App“ eintragen. Er wird nur jetzt angezeigt.</p><p class="streamcode">${esc(code)}</p>` : `<p>${!data ? 'Es ist kein PC verbunden.' : data.zuletzt ? `Verbunden, zuletzt gemeldet am ${tagMonat(data.zuletzt)} um ${fZeit(data.zuletzt)} Uhr.` : 'Der Code ist erzeugt, aber der PC hat sich noch nicht gemeldet.'}</p>`}
      ${code ? '' : `<button type="button" class="btn" id="streamNeu">${data ? 'Neuen Code erzeugen' : 'Code erzeugen'}</button>`}${data && !code ? '<button type="button" class="btn zweit" id="streamWeg">Verbindung trennen</button>' : ''}`;
    $('#streamNeu')?.addEventListener('click', async () => {
      if (data && !confirm('Der bisherige Code gilt dann nicht mehr. Neuen Code erzeugen?')) return;
      const neu = await pruef(sb.rpc('liveticker_code')).catch(() => null); if (neu) zeige(neu);
    });
    $('#streamWeg')?.addEventListener('click', async () => {
      if (!confirm('Danach kommt kein Zwischenstand mehr in die App, bis ein neuer Code eingetragen ist. Verbindung trennen?')) return;
      await pruef(sb.from('liveticker_geraet').delete().eq('id', true), 'Verbindung getrennt').catch(() => {}); zeige();
    });
  };
  box.addEventListener('toggle', () => { if (box.open) zeige(); });
}

// ----- Letzte Duelle gegen den Gegner und Schnitt unserer Spieler in der Halle -----
function spielStatistik(alleSpiele, berichte, ergebnisse, staende = [], ligaSpieler = []) {
  // Spielort jedes Berichts über das passende Spiel (Mannschaft, Spieltag, Saison)
  const ortVon = new Map();
  for (const b of berichte) {
    const sp = alleSpiele.find(x => x.mannschaft === b.mannschaft && x.spieltag === b.spieltag && x.anpfiff && saisonVon(x.anpfiff) === saisonVon(b.datum));
    if (sp?.spielort_id) ortVon.set(b.id, sp.spielort_id);
  }
  const kurzDatum = d => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  return (s, leute) => {
    const vor = s.anpfiff ? berlinIso(s.anpfiff) : '9999';
    const duelle = berichte.filter(b => b.gegner === s.gegner && b.datum < vor && b.mp_wir != null).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 4);
    const halle = !s.heim && s.spielort_id ? ergebnisse.filter(e => ortVon.get(e.bericht_id) === s.spielort_id) : [];
    // Der Gegner: Platz und Form aus den Liga-Tabellen, seine Spieler aus der Liga-Schnittliste (beides nur, soweit hochgeladen)
    const saison = s.anpfiff ? saisonVon(s.anpfiff) : saisonVon(), liga = LIGA_VON[s.mannschaft];
    const gv = gegnerVorschau({ gegner: s.gegner, auswaerts: !s.heim, staende: staende.filter(x => x.mannschaft === s.mannschaft && x.saison === saison),
      ligaSpieler: ligaSpieler.filter(z => z.saison === saison && z.liga === liga) });
    if (!duelle.length && !halle.length && !gv) return '';
    const ortWort = s.heim ? 'auswärts' : 'daheim';
    const gegnerHtml_ = !gv ? '' : `<h3>${wieder(s.gegner)}</h3>
      ${gv.platz ? `<div class="gvkopf"><b>Platz ${gv.platz} von ${gv.von}</b>${gv.form.length ? `<span class="formb">${gv.form.map(f => `<i class="${f.a}" title="${esc(f.txt)}">${f.a}</i>`).join('')}</span>` : ''}
        <small>${[gv.punkte ? `${gv.punkte} Punkte` : '', gv.ortPunkte ? `${ortWort} ${gv.ortPunkte}` : '', `Stand nach Spieltag ${gv.spieltag}`].filter(Boolean).join(', ')}</small></div>` : ''}
      ${gv.spieler.length ? `<h3>Ihre Spieler</h3>
        <div class="tabelle"><table><thead><tr><th class="links">Spieler</th><th>Sp.</th><th>Ø</th><th>${ortWort}</th></tr></thead>
        <tbody>${gv.spieler.map(z => `<tr><td class="links">${esc(z.name)}</td><td>${z.sp}</td><td class="fett">${zahl1(Math.round(z.schnitt * 10) / 10)}</td><td>${z.ort == null ? '–' : zahl1(Math.round(z.ort * 10) / 10)}</td></tr>`).join('')}</tbody></table></div>
        <p class="klein grau">Aus der Liga-Schnittliste. S Sieg, U unentschieden, N Niederlage, das neueste Spiel steht rechts.</p>` : ''}`;
    const zeile = b => rz(`${b.heim ? 'Daheim' : 'Auswärts'} am ${kurzDatum(b.datum)}`, { unter: b.holz_wir ? `${b.holz_wir}${b.holz_gegner ? ` zu ${b.holz_gegner}` : ''} Kegel` : '', rechts: ergZahl(b) });
    const aufgestellt = new Set(leute.map(a => { const p = person(a.profile_id); return p ? `${p.nachname} ${p.vorname}`.trim() : ''; }));
    const proName = new Map();
    for (const e of halle) { const z = proName.get(e.name) ?? { name: e.name, n: 0, summe: 0, best: 0 }; z.n++; z.summe += e.ges; z.best = Math.max(z.best, e.ges); proName.set(e.name, z); }
    const hallenListe = [...proName.values()].map(z => ({ ...z, schnitt: z.summe / z.n }))
      .sort((a, b) => aufgestellt.has(b.name) - aufgestellt.has(a.name) || b.schnitt - a.schnitt);
    const titel = [gv ? 'Der Gegner' : '', duelle.length ? (gv ? 'letzte Duelle' : 'Letzte Duelle') : '', hallenListe.length ? 'Schnitt in dieser Halle' : ''].filter(Boolean);
    return `<details class="karte"><summary>${titel.length > 2 ? `${titel[0]}, ${titel[1]} und ${titel[2]}` : titel.join(' und ')}</summary>
      ${gegnerHtml_}${gv && duelle.length ? '<h3>Letzte Duelle</h3>' : ''}
      ${duelle.map(zeile).join('')}
      ${hallenListe.length ? `<h3>Unsere Spieler in dieser Halle</h3>
        <div class="tabelle"><table><thead><tr><th class="links">Name</th><th>Sp.</th><th>Ø</th><th>Bestes</th></tr></thead>
        <tbody>${hallenListe.map(z => `<tr class="${aufgestellt.has(z.name) ? 'ich' : ''}"><td class="links">${esc(z.name)}${aufgestellt.has(z.name) ? ' ★' : ''}</td><td>${z.n}</td><td class="fett">${zahl1(Math.round(z.schnitt * 10) / 10)}</td><td>${z.best}</td></tr>`).join('')}</tbody></table></div>
        <p class="klein grau">★ = aufgestellt. Nur Spiele seit es Spielberichte in der App gibt.</p>` : ''}
    </details>`;
  };
}

// Ergebnis aus unserer Sicht, blau gewonnen, grau verloren
const spielAusgang = b => b.mp_wir == null ? '' : +b.mp_wir > +b.mp_gegner ? 'S' : +b.mp_wir < +b.mp_gegner ? 'N' : 'U';
const ergZahl = b => b.mp_wir == null ? '' : `<span class="erg ${spielAusgang(b)}">${zahl1(b.mp_wir)}:${zahl1(b.mp_gegner)}</span>`;
const ERG_WORT = { S: 'gewonnen', U: 'unentschieden', N: 'verloren' };

// Verkehrslage zur Halle (schreibt die Stau-Prüfung in die Tabelle „verkehr“), nur am Spieltag bis Spielbeginn
const VERKEHR_AB = 10;
function verkehrLage(s, o, v) {
  const beginn = new Date(s.anpfiff).getTime();
  if (!v || s.heim || !o || !s.anpfiff || Date.now() > beginn || beginn - new Date(v.stand) > 12 * 3600e3) return null;   // alter Stand, z. B. nach einer Spielverlegung
  const mehr = v.minuten - o.minuten_einfach, plan = abfahrt(s.anpfiff, o.minuten_einfach), neu = abfahrt(s.anpfiff, v.minuten);
  const sofort = neu <= new Date(v.stand);   // die frühere Abfahrtszeit war bei der Prüfung schon vorbei
  return { mehr, stau: mehr >= VERKEHR_AB, plan, neu, sofort, frueher: neu < plan && !sofort, min: v.minuten, stand: v.stand };
}

// Kopf eines Auswärtsspiels: Abfahrt und Ankunft, dazwischen Fahrzeit und Kilometer, am Spieltag mit Verkehrslage, darunter die Route
function anfahrtHtml(s, o, lage, mitRoute) {
  const los = abfahrt(s.anpfiff, o.minuten_einfach), stau = lage?.stau, min = lage?.min ?? o.minuten_einfach, km = Math.round(o.km_einfach);
  const rat = !stau ? '' : lage.sofort ? ' Am besten sofort losfahren.' : !lage.frueher ? ' Lieber etwas früher losfahren.' : '';
  return `<div class="anf"><div class="anfz"><b>${stau && lage.frueher ? `<s>${fZeit(los)}</s>${fZeit(lage.neu)}` : fZeit(los)}</b>
      <span class="anfl ${stau ? 'stau' : ''}">${min ? `<em>${min} Min.</em>` : ''}${symbol('auto')}${km ? `<em>${km} km</em>` : ''}</span><b>${fZeit(ankunft(s.anpfiff))}</b></div>
    <div class="anfo"><span>Abfahrt<br>${esc(ORTE.auswaerts)}</span><span>${stau && lage.sofort ? 'Ankunft geplant' : 'Ankunft'}<br>${esc(o.name)}</span></div>
    ${lage ? `<div class="anfh ${stau ? 'stau' : ''}">${symbol(stau ? 'warnung' : 'haken')}<span>${stau ? `Stau, ${lage.mehr} Minuten länger als sonst.${rat}` : 'Zurzeit kein Stau.'}<br>Verkehrslage: TomTom, ${fZeit(lage.stand)} Uhr</span></div>` : ''}
    ${mitRoute && o.adresse ? `<a class="anfk" href="${esc(routeUrl(o))}" target="_blank" rel="noopener">${symbol('ort')}<span><b>Route in Google Maps</b><small>${esc(o.adresse)}</small></span>${symbol('rechts')}</a>` : ''}</div>`;
}

let festNamen = new Set();   // wer im gerade bearbeiteten Spiel festgespielt ist
let regelnPruefen = () => {};   // Hinweis zu den Durchführungsbestimmungen in der offenen Aufstellung
const spieleAm = (liste, st) => liste.filter(x => x.spieltag === st).sort((a, b) => (a.anpfiff ?? '9').localeCompare(b.anpfiff ?? '9') || a.mannschaft - b.mannschaft);
const ladeSpieltag = (saison, st, ids) => Promise.all([
  pruef(sb.from('verfuegbarkeit').select('*').eq('saison', saison).eq('spieltag', st)),
  ids.length ? pruef(sb.from('mitfahrt_angebote').select('*').in('spiel_id', ids)) : [],
  ids.length ? pruef(sb.from('mitfahrer').select('*').in('spiel_id', ids)) : [],
  ids.length ? pruef(sb.from('verkehr').select('*').in('spiel_id', ids)) : [],
  pruef(sb.from('absage_gruende').select('profile_id, grund').eq('saison', saison).eq('spieltag', st)),
]);
const ladeBerKurz = () => zwischen('ber-kurz', ['spielberichte'], () => pruef(sb.from('spielberichte').select('id, datum, spieltag, mannschaft, heim, gegner, mp_wir, mp_gegner, holz_wir, holz_gegner, hinweis')), 300000);
const ladeErgGewertet = () => zwischen('erg-gewertet', ['ergebnisse', 'spielberichte'], () => alleZeilen(() => sb.from('ergebnisse').select('bericht_id, name, gewertet, ges, sp, mp').eq('gewertet', true).order('id')), 300000);
const ladeForm = () => pruef(sb.from('training_ergebnisse').select('profile_id, wurf, ges').gte('datum', new Date(Date.now() - 42 * 864e5).toISOString().slice(0, 10)));
const ladeGvTabellen = saison => zwischen('gv-tabellen', ['liga_tabellen'], () => pruef(sb.from('liga_tabellen').select('saison, mannschaft, spieltag, daten').eq('saison', saison)), 300000);
async function spiele() {
  if (S.sub.aufst === 'taktik') return taktik();
  if (S.sub.aufst === 'pokal') return pokalSeite();
  if (S.sub.aufst === 'abwesenheit') return geheZu('profil', { aufst: 'spieltag', profil: 'abwesenheit' });   // alter Reiter
  const { spiele: alleSpiele, orte, auf, fahrten } = await ladeSpiele();
  await Promise.all([ladeTicker(alleSpiele), ladePokale()]);
  const gewaehlt = S.sub.spiel && alleSpiele.find(s => s.id === S.sub.spiel);
  if (gewaehlt?.anpfiff) { S.sub.saison = saisonVon(gewaehlt.anpfiff); S.sub.spieltag = gewaehlt.spieltag; }
  const sw = saisonAuswahl(alleSpiele.map(s => s.anpfiff));
  const spListe = alleSpiele.filter(s => inSaison(s.anpfiff, sw.saison));
  const tage = [...new Set(spListe.map(s => s.spieltag))].sort((a, b) => a - b);
  if (S.sub.spieltag == null) {
    const bald = spListe.filter(s => s.anpfiff && new Date(s.anpfiff) > Date.now() - 864e5).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))[0];
    S.sub.spieltag = bald?.spieltag ?? tage[tage.length - 1] ?? 1;
  }
  const st = S.sub.spieltag;
  const ort = id => orte.find(o => o.id === id);
  const tagSpiele = spieleAm(spListe, st), tagesSpiele = tagSpiele.map(x => x.id);
  const [[rueckListe, angebote, mitfahrer, verkehr, absGruende], berAlle, ergAlle, trForm] = await Promise.all([
    ladeSpieltag(sw.saison, st, tagesSpiele), ladeBerKurz(), ladeErgGewertet(), ladeForm()]);
  formBerechnen(berAlle, ergAlle, trForm, sw.saison);
  const lieder = gewaehlt?.heim ? await ladeLieder() : null;
  const rueck = rueckMitStandard(rueckListe);
  const abwGruende = await (
    rueckListe.some(r => r.abwesenheit_id) ? pruef(sb.from('abwesenheit_gruende').select('*').in('abwesenheit_id', rueckListe.filter(r => r.abwesenheit_id).map(r => r.abwesenheit_id))) : []);
  const [gvStaende, gvLiga] = await Promise.all([
    ladeGvTabellen(sw.saison),
    ladeLigaSpieler(sw.saison),
  ]).catch(() => [[], []]);
  const statistik = spielStatistik(alleSpiele, berAlle, ergAlle, gvStaende, gvLiga);
  const jetzt = Date.now(), spieltage = spieltagDaten(spListe, sw.saison, st);
  const berichtZu = s => berAlle.find(b => b.mannschaft === s.mannschaft && b.spieltag === s.spieltag && s.anpfiff && inSaison(b.datum, saisonVon(s.anpfiff)));
  zeigeTicker(tagSpiele.filter(s => !berichtZu(s)));
  const freiePlaetze = s => angebote.filter(a => a.spiel_id === s.id).reduce((n, a) => n + a.plaetze - mitfahrer.filter(x => x.spiel_id === s.id && x.fahrer_id === a.fahrer_id).length, 0);
  const leuteVon = s => auf.filter(a => a.spiel_id === s.id).sort((a, b) => a.position - b.position);
  const stand = tagSpiele.some(s => s.anpfiff && new Date(s.anpfiff) > jetzt)
    ? meinStandHtml({ saison: sw.saison, st, spiele: tagSpiele, auf, row: rueckListe.find(r => r.profile_id === S.ich.id) }) : '';

  // ----- Ein Spiel mit allem, was dazugehört -----
  const spielSeite = async s => {
    const o = ort(s.spielort_id), leute = leuteVon(s);
    const lage = verkehrLage(s, o, verkehr.find(x => x.spiel_id === s.id)), bearbeiten = S.sub.bearbeite === s.id && sportleitung();
    const vorbei = s.anpfiff && new Date(s.anpfiff) < jetzt, deinSpiel = s.anpfiff && !vorbei && (S.ich.mannschaft === s.mannschaft || leute.some(x => x.profile_id === S.ich.id));
    const offenTipp = !vorbei && tippWochenende(alleSpiele.filter(x => x.anpfiff && new Date(x.anpfiff) > jetzt).sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))).some(x => x.id === s.id);
    const tipp = offenTipp ? (await sb.from('tipps').select('wir, gegner').eq('spiel_id', s.id).eq('profile_id', S.ich.id).maybeSingle()).data : null;
    const hin = berAlle.filter(b => b.mannschaft === s.mannschaft && b.gegner === s.gegner && s.anpfiff && inSaison(b.datum, saisonVon(s.anpfiff)) && b.datum < berlinIso(s.anpfiff)).at(-1);
    const wir = `<span class="ps"><img class="rund" src="icons/icon-192.png" alt="" width="60" height="60"><b>Nordrach<br>${MANNSCHAFTEN[s.mannschaft]}</b></span>`;
    const sie = `<span class="ps">${gegnerBild(s.gegner, 60) || '<i class="ohnebild"></i>'}<b>${wieder(s.gegner)}</b></span>`;
    // Auswärts ohne Uhrzeit oder Ort lässt sich keine Fahrt anzeigen
    const fakten = s.heim ? [[s.anpfiff ? fZeit(ankunft(s.anpfiff)) : '–', `Treffpunkt ${esc(ORTE.heim)}`]]
      : [['–', `Abfahrt ${esc(ORTE.auswaerts)}`], [s.anpfiff ? fZeit(ankunft(s.anpfiff)) : '–', 'Ankunft'], [o ? `${Math.round(o.km_einfach)} km` : '–', 'je Strecke']];
    const anfahrt = !s.heim && o && s.anpfiff ? anfahrtHtml(s, o, lage, !vorbei) : '';
    const angS = angebote.filter(x => x.spiel_id === s.id), mitS = mitfahrer.filter(x => x.spiel_id === s.id), fahrerS = fahrten.filter(f => f.spiel_id === s.id).map(f => f.profile_id);
    // Gibt es ein Hinspiel, steht bei jedem Aufgestellten sein Ergebnis von damals statt der letzten drei Ergebnisse
    const hinErg = hin ? new Map(ergAlle.filter(e => e.bericht_id === hin.id).map(e => [e.name, e])) : null;
    const hinSpalten = p => { const h = hinErg.get(profilName(p.profile_id)); return `<span class="hs"><b>${h ? h.ges : '–'}</b><i>${h?.sp != null ? zahl1(h.sp) : '–'}</i><i>${h?.mp != null ? zahl1(h.mp) : '–'}</i></span>`; };
    const mann = p => { const f = FORM.get(p.profile_id)?.letzte ?? []; return `<li class="${p.position >= 7 ? 'ersatz' : ''} ${p.profile_id === S.ich.id ? 'ich' : ''}"><span class="nr">${p.position >= 7 ? 'E' : p.position}</span><span class="t"><b>${nameP(p.profile_id)}</b>${p.notiz ? `<small>${esc(p.notiz)}</small>` : ''}${s.heim ? liedLink(lieder?.von.get(p.profile_id)) : ''}${eigeneNotiz(s, p)}</span>${hinErg ? hinSpalten(p) : `<span class="f3">${f.slice().reverse().map(x => x.ges).join(', ')}</span>`}</li>`; };
    const links = [
      o && !(anfahrt && o.adresse && !vorbei) ? rz(esc(o.name), { sym: 'ort', unter: esc(o.adresse ?? ''), ...(o.adresse && !s.heim ? { href: esc(routeUrl(o)), ziel: 'target="_blank" rel="noopener"' } : {}) }) : '',
      o?.telefon && !s.heim ? rz('Halle anrufen', { sym: 'telefon', unter: esc(o.telefon), href: `tel:${esc(o.telefon.replace(/[^\d+]/g, ''))}` }) : '',
      offenTipp ? rz(tipp ? `Dein Tipp: ${mp(tipp.wir)}:${mp(tipp.gegner)} für uns` : 'Dein Tipp fehlt noch', { sym: 'ziel', unter: `bis ${wochentag(s.anpfiff)}, ${fZeit(s.anpfiff)} Uhr`, ziel: zu('schnitt', { schnitt: 'tipp' }) }) : '',
      hin ? rz(`Hinspiel ${zahl1(hin.mp_wir)}:${zahl1(hin.mp_gegner)} ${ERG_WORT[spielAusgang(hin)] ?? ''}`, { sym: 'balken', unter: hin.holz_wir ? `${hin.holz_wir}${hin.holz_gegner ? ` zu ${hin.holz_gegner}` : ''} Kegel` : '', ziel: zu('schnitt', { schnitt: 'ergebnisse', bericht: hin.id }) }) : '',
      !s.heim && !vorbei ? rz('Taktik', { sym: 'regler', unter: 'Aufstellungen durchrechnen', ziel: zu('spiele', { aufst: 'taktik', tk: { spiel: s.id, club: null, zettel: [], kader: null, wahl: null } }) }) : ''].join('');
    return `${seitenkopf('', `Spieltag ${st}`, 'spiele', { aufst: 'spieltag', spiel: null, bearbeite: null, spielForm: null, fahrer: null })}
      <div class="kopfteil paarfeld"><div class="paarung">${s.heim ? wir : sie}${ticker(s) ? tick('mitte', s, 'span', 'pm') : `<span class="pm"><b>${s.anpfiff ? fZeit(s.anpfiff) : '–'}</b><small>${s.anpfiff ? `${wochentag(s.anpfiff).slice(0, 2)}, ${tagMonat(s.anpfiff)}` : 'Zeit offen'}</small></span>`}${s.heim ? sie : wir}</div>
        ${ticker(s) ? tick('fakten', s, 'div', 'pfakten') : anfahrt || `<div class="pfakten">${fakten.map(([w, t]) => `<span><b>${w}</b><small>${t}</small></span>`).join('')}</div>`}${streamKnopf([s])}${deinSpiel ? meinStandHtml({ saison: sw.saison, st, spiele: tagSpiele, auf, row: rueckListe.find(r => r.profile_id === S.ich.id), fuerTag: berlinIso(s.anpfiff), nurSpiel: s.id }) : ''}</div>
      ${sportleitung() && S.spielPush?.id === s.id ? verlegtKarte(S.spielPush) : ''}
      ${s.hinweis ? `<p class="ab hinweisz">${symbol('info')}${esc(s.hinweis)}</p>` : ''}
      ${lieder && !bearbeiten ? liedKarte(s, leute, lieder, ticker(s)) : ''}
      ${bearbeiten ? ab(`Aufstellung ${MANNSCHAFTEN[s.mannschaft]}`, aufstellungEditor(s, leute, rueckMitStandard(rueckListe, s.anpfiff ? berlinIso(s.anpfiff) : null)), { klasse: 'polster' })
        : ticker(s) ? ab('Duelle', tick('duelle', s), { rechts: 'Kegel', klasse: 'duelle' }) + liederListe(leute, lieder, ticker(s)) + werSpieltKarte([s]) : ab('Aufstellung', leute.length ? `${hinErg ? '<div class="aufstk"><span>Hinspiel</span><span>Sätze</span><span>MP</span></div>' : ''}<ol class="aufst">${leute.map(mann).join('')}</ol>${hinErg ? '<p class="fussz">Ergebnis, Satzpunkte und Mannschaftspunkt aus dem Hinspiel. Strich: hat im Hinspiel nicht gespielt oder wurde gewechselt.</p>' : ''}` : '<p class="leerz">Die Aufstellung folgt noch.</p>', { rechts: !leute.length ? '' : hinErg ? `Hinspiel ${zahl1(hin.mp_wir)}:${zahl1(hin.mp_gegner)}` : 'letzte 3 Ergebnisse' })}
      ${s.heim || berichtZu(s) ? '' : meldeBox(s, leute)}
      ${s.heim ? '' : ab('Mitfahren', mitfahrBlock(s, angS, mitS))}
      ${s.heim && vorbei ? await spielHaenger(s) + await spielPdfKarte(s) + await spielWuerfe(s.id, !!ticker(s)) : ''}
      ${ab('', links)}
      ${statistik(s, leute)}
      ${s.heim ? '' : fahrerS.length && !sportleitung() ? ab('', rz(`Gefahren ${fahrerS.length === 1 ? 'ist' : 'sind'} ${esc(fahrerS.map(id => person(id)?.vorname ?? '?').join(', '))}`, { sym: 'auto' })) : ''}
      ${sportleitung() && !bearbeiten ? `${ab('Für Vorstand und Sportwarte', `${rz(leute.length ? 'Aufstellung ändern' : 'Aufstellung eintragen', { sym: 'liste', ziel: `data-bearb="${s.id}"` })}
        ${s.heim ? '' : fahrerBlock(s, o, fahrerS, angS.map(x => x.fahrer_id))}
        <details class="klappz" id="spielFormBox" ${S.sub.spielForm?.id === s.id ? 'open' : ''}><summary>${symbol('regler', 'l')}Gegner, Zeit oder Ort ändern</summary>${spielFormular(s, orte, st)}</details>
        ${s.heim && (!vorbei || imFenster([s]).length) ? '<details class="klappz" id="streamBox"><summary>' + symbol('link', 'l') + 'Liveticker: Streaming-PC verbinden</summary><div id="streamInhalt"></div></details>' : ''}`)}` : ''}`;
  };

  // ----- Der Spieltag im Überblick -----
  const spielZeile = s => {
    const o = ort(s.spielort_id), b = berichtZu(s), leute = leuteVon(s), lage = verkehrLage(s, o, verkehr.find(x => x.spiel_id === s.id)), frei = freiePlaetze(s), vorbei = s.anpfiff && new Date(s.anpfiff) < jetzt;
    const deins = leute.some(x => x.profile_id === S.ich.id) ? 'du spielst' : S.ich.mannschaft === s.mannschaft ? 'deine Mannschaft' : '';
    const nachname = x => esc(person(x.profile_id)?.nachname ?? '?'), stamm = leute.filter(x => x.position < 7), ersatz = leute.filter(x => x.position >= 7);
    return `<button type="button" class="spielz" ${b ? zu('schnitt', { schnitt: 'ergebnisse', bericht: b.id, berichtVon: 'spiele' }) : zu('spiele', { aufst: 'spieltag', spiel: s.id })}>
      <span class="zeit">${b ? ergZahl(b) : `<b>${s.anpfiff ? fZeit(s.anpfiff) : '–'}</b>`}<small class="${s.heim ? 'heim' : ''}">${s.heim ? 'Heim' : 'Auswärts'}</small></span>
      <span class="t"><span class="tm">${MANNSCHAFTEN[s.mannschaft]}${deins ? ` <i class="marke du">${deins}</i>` : ''}</span><b>${wieder(s.gegner)}</b>
        ${ticker(s) ? tick('zeile', s, 'span') : `<small>${b ? (b.holz_wir ? `${b.holz_wir}${b.holz_gegner ? ` zu ${b.holz_gegner}` : ''} Kegel` : ERG_WORT[spielAusgang(b)] ?? '') : `${treffText(s, o)}${s.heim ? `, ${esc(ORTE.heim)}` : o ? `, ${esc(ORTE.auswaerts)}` : ''}`}</small>`}
        ${b || ticker(s) ? '' : `<span class="wer">${stamm.length ? `${stamm.map(nachname).join(', ')}${ersatz.length ? `, Ersatz ${ersatz.map(nachname).join(', ')}` : ''}` : vorbei ? 'Der Spielbericht fehlt noch' : 'Aufstellung folgt noch'}</span>`}
        ${s.hinweis && !b ? `<span class="wer">${esc(s.hinweis)}</span>` : ''}
        ${lage?.stau ? `<span class="fahrt stau">${symbol('warnung')}Stau, ${lage.mehr} Minuten länger${lage.frueher ? `, Abfahrt ${fZeit(lage.neu)}` : ''}</span>` : frei > 0 && !vorbei ? `<span class="fahrt">${symbol('auto')}Noch ${frei === 1 ? 'ein Platz' : `${frei} Plätze`} frei</span>` : ''}</span>
      ${gegnerBild(s.gegner, 40)}</button>`;
  };
  const frei = tagSpiele.length ? [1, 2, 3].filter(m => !tagSpiele.some(s => s.mannschaft === m) && spListe.some(s => s.mannschaft === m)).map(m => MANNSCHAFTEN[m]) : [];
  const gruppen = [...new Set(tagSpiele.map(s => s.anpfiff ? berlinIso(s.anpfiff) : ''))];
  const i = tage.indexOf(st), pfeil = (d, sy, t) => `<button type="button" class="pfeilk" data-st="${d}" aria-label="${t}" ${tage[i + d] == null ? 'disabled' : ''}>${symbol(sy)}</button>`;
  const uebersicht = () => `
    <section class="stwahl">${pfeil(-1, 'links', 'Voriger Spieltag')}<label><b>Spieltag ${st}</b><small>${tageText(spieltage)}</small>
      <select id="stSel" aria-label="Spieltag wählen">${(tage.length ? tage : [st]).map(t => `<option value="${t}" ${t === st ? 'selected' : ''}>Spieltag ${t}${spieltagDaten(spListe, sw.saison, t).length ? `, ${tageText(spieltagDaten(spListe, sw.saison, t))}` : ''}</option>`).join('')}</select></label>${pfeil(1, 'rechts', 'Nächster Spieltag')}</section>
    ${stand}
    ${gruppen.map(g => ab(g ? `${wochentag(isoTag(g))}, ${tagMonat(isoTag(g))}` : 'Noch ohne Termin', tagSpiele.filter(s => (s.anpfiff ? berlinIso(s.anpfiff) : '') === g).map(spielZeile).join(''), { klasse: 'tagesspiele' })).join('')}
    ${frei.length ? `<p class="ab leerz">${frei.join(' und ')} ${frei.length === 1 ? 'ist' : 'sind'} spielfrei.</p>` : ''}
    ${!spListe.length ? `<p class="ab leer">Noch kein Spielplan eingetragen.${sportleitung() ? ' Importieren kannst du ihn unter Verein → Vorstand → Spielplan, Orte, Saisonbericht.' : ''}</p>` : ''}
    ${pokalListe(pokale().filter(p => inSaison(p.anpfiff, sw.saison)))}
    ${tagSpiele.length ? ab('', `${rz('Aufstellung als PDF', { sym: 'laden', ziel: 'id="pdfAufst"', pfeil: '' })}${rz('Tippen und Rangliste', { sym: 'ziel', ziel: zu('schnitt', { schnitt: 'tipp' }) })}`) : ''}
    ${tagSpiele.length ? werKannHtml(sw.saison, st, rueck, rueckListe, absGruende, abwGruende, spieltage) : ''}
    ${sportleitung() ? `<details class="karte" id="spielFormBox"><summary>Spiel hinzufügen</summary>${spielFormular(null, orte, st)}</details>` : ''}
    ${sw.html}`;
  const offenes = gewaehlt && tagSpiele.find(s => s.id === gewaehlt.id);
  if (!offenes) S.sub.spiel = null;
  zeigeFuer('spiele')(offenes ? await spielSeite(offenes) : uebersicht());
  bindeWuerfe();

  bindeStreamPc();
  bindeSaison(spiele);
  bindeDoch(spiele);
  bindePdf('pdfAufst', async () => {
    const tagSp = spListe.filter(x => x.spieltag === st), logos = {};
    await Promise.all([null, ...tagSp].map(async s => { const pf = s ? gegnerLogo(s.gegner) : 'icons/icon-192.png'; if (pf) try { logos[s?.id ?? 'wir'] = await bild(pf, !!s); } catch { /* ohne Logo */ } }));
    const karte = m => {
      const s = tagSp.find(x => x.mannschaft === m), kopfz = { name: MANNSCHAFTEN[m], nr: m }; if (!s) return kopfz;
      const o = ort(s.spielort_id), leute = auf.filter(a => a.spiel_id === s.id).sort((a, b) => a.position - b.position), faehrt = new Set(fahrten.filter(f => f.spiel_id === s.id).map(f => f.profile_id));
      const zeile = (nr, a) => ({ nr, name: a ? name(person(a.profile_id)) : '', info: a ? [a.notiz, faehrt.has(a.profile_id) ? 'Fahrer' : ''].filter(Boolean).join(', ') : '' });
      const stamm = Math.max(m === 3 ? 4 : 6, ...leute.filter(a => a.position < 7).map(a => a.position)), ersatz = leute.filter(a => a.position >= 7);   // Mixed 2 spielt mit 4 Spielern
      const da = s.anpfiff && ankunft(s.anpfiff), los = s.anpfiff && o && abfahrt(s.anpfiff, o.minuten_einfach);
      return { ...kopfz, heim: s.heim, gegner: s.gegner, logos: { wir: logos.wir, sie: logos[s.id] }, zeit: s.anpfiff ? fZeit(s.anpfiff) : '', tag: s.anpfiff ? `${wochentag(s.anpfiff).slice(0, 2)}, ${tagMonat(s.anpfiff)}` : '', hinweis: s.hinweis,
        zeiten: !s.anpfiff ? [] : s.heim ? [[fZeit(da), `Treffpunkt ${ORTE.heim}`]] : [...(los ? [[fZeit(los), `Abfahrt ${ORTE.auswaerts}`]] : []), [fZeit(da), 'Ankunft']],
        ort: [o?.name, o?.adresse, o && !s.heim ? `${zahl1(o.km_einfach * 2)} km hin und zurück, einfache Fahrt ${o.minuten_einfach} Minuten` : ''],
        leute: [...Array.from({ length: stamm }, (_, i) => zeile(i + 1, leute.find(a => a.position === i + 1))), zeile('Ersatz', ersatz[0]), zeile('Ersatz', ersatz[1])] };
    };
    const karten = [1, 2, 3].map(karte), jahr = spieltage.at(-1)?.slice(0, 4) ?? '';
    await pdf({ titel: `Aufstellung Spieltag ${st}`, unter: saisonZeile(sw.saison), rechts: `${tageText(spieltage)} ${jahr}`.trim(), datei: `Aufstellung_Spieltag-${st}_${sw.saison.replace('/', '-')}.pdf` },
      doc => aufstellung(doc, karten));
  });
  // Absagen gehen nur mit Grund (Formular); zusagen nimmt eine Absage zurück. Wer kein App-Konto hat, bekommt ein ausdrückliches „ja“.
  const melde = async (pid, status) => {
    if (status === 'nein') { S.sub.absageFuer = `${sw.saison}|${st}|${pid}`; return spiele(); }
    await pruef(sb.from('verfuegbarkeit').delete().eq('saison', sw.saison).eq('spieltag', st).eq('profile_id', pid), 'Absage zurückgenommen');
    zwischenWeg('verfuegbarkeit'); S.sub.absageFuer = null; spiele();
  };
  document.querySelectorAll('[data-melde]').forEach(b => b.onclick = () => melde(b.dataset.pid, b.dataset.melde));
  bindeAbsageForm(spiele);
  $('details.werkann')?.addEventListener('toggle', e => { S.sub.werKann = e.target.open; });
  document.querySelectorAll('.angebotForm').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f);
    await pruef(sb.from('mitfahrt_angebote').insert({ spiel_id: +f.dataset.spiel, fahrer_id: S.ich.id, plaetze: +d.plaetze, hinweis: d.hinweis.trim() }), 'Fahrt angeboten');
    spiele();
  });
  document.querySelectorAll('.mitForm').forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    await pruef(sb.from('mitfahrer').update({ kommentar: formDaten(f).kommentar.trim() }).eq('spiel_id', +f.dataset.spiel).eq('profile_id', S.ich.id), 'Nachricht gespeichert').catch(() => {});
    spiele();
  });
  document.querySelectorAll('[data-mitfahren]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    await pruef(sb.from('mitfahrer').insert({ spiel_id: +b.dataset.mitfahren, fahrer_id: b.dataset.fahrerid, profile_id: S.ich.id, kommentar: '' }), 'Du fährst mit').catch(() => {});
    spiele();
  });
  document.querySelectorAll('[data-mitraus]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('mitfahrer').delete().eq('spiel_id', +b.dataset.mitraus).eq('profile_id', S.ich.id), 'Ausgestiegen'); spiele();
  });
  document.querySelectorAll('[data-angebotweg]').forEach(b => b.onclick = async () => {
    if (!confirm('Angebot löschen? Eingetragene Mitfahrer werden mit entfernt.')) return;
    await pruef(sb.from('mitfahrt_angebote').delete().eq('spiel_id', +b.dataset.angebotweg).eq('fahrer_id', b.dataset.fahrerid), 'Gelöscht'); spiele();
  });
  $('#stSel')?.addEventListener('change', e => { S.sub.spieltag = +e.target.value; spiele(); });
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    S.sub.spieltag = tage[tage.indexOf(st) + +b.dataset.st]; spiele();
  });
  document.querySelectorAll('[data-bearb]').forEach(b => b.onclick = async () => { S.sub.bearbeite = +b.dataset.bearb; await spiele(); $('#aufForm')?.closest('.ab').scrollIntoView({ behavior: SANFT, block: 'start' }); });
  $('#abbrechen')?.addEventListener('click', () => { S.sub.bearbeite = null; spiele(); });
  document.querySelectorAll('[data-fahrer]').forEach(b => b.onclick = () => { S.sub.fahrer = +b.dataset.fahrer; spiele(); });
  $('#fahrerAbbr')?.addEventListener('click', () => { S.sub.fahrer = null; spiele(); });
  $('#fahrerForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const sid = S.sub.fahrer;
    const ids = [...e.target.querySelectorAll('input[name=fahrer]:checked')].map(i => i.value);
    if (!await inEinemSchritt('fahrten_speichern', { spiel: sid, fahrer: ids }, 'fahrten', 'Fahrer')) return;
    toast('Fahrer gespeichert'); S.sub.fahrer = null; spiele();
  });
  // Vorschlag: Zusagen der Stammmannschaft nach Saisonschnitt; Lücken mit Spielern ohne Stammmannschaft
  // bzw. mit Überzähligen anderer Mannschaften füllen. ❔ und ❌ werden nicht eingeplant.
  bindeLied();
  document.querySelectorAll('[data-eignotiz]').forEach(b => b.onclick = () => { S.sub.notizOffen = +b.dataset.eignotiz; spiele(); });
  document.querySelector('[data-notizzu]')?.addEventListener('click', () => { S.sub.notizOffen = null; spiele(); });
  document.querySelectorAll('form.eignotiz').forEach(f => { f.querySelector('input').focus(); f.onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.rpc('aufstellung_notiz', { spiel: +f.dataset.sid, text_: f.elements.t.value });
    if (error) return toast(error.message, true);
    if (f.elements.t.value.trim()) funktion('push', { body: { typ: 'notiz', spiel: +f.dataset.sid } }).catch(() => {});
    zwischenWeg('aufstellung'); S.sub.notizOffen = null; toast('Notiz gespeichert, Mitspieler und Sportwarte sind informiert'); spiele();
  }; });
  $('#aufVorschlag')?.addEventListener('click', () => {
    const sid = S.sub.bearbeite, s = spListe.find(x => x.id === sid), anz = m => m === 3 ? 4 : 6;
    const heute = spListe.filter(x => x.spieltag === st);
    const woanders = new Set(auf.filter(a => heute.some(x => x.id === a.spiel_id) && a.spiel_id !== sid).map(a => a.profile_id));
    const sn = id => FORM.get(id)?.schnitt ?? 0, nach = l => l.sort((a, b) => sn(b.id) - sn(a.id));
    const rueckTag = rueckMitStandard(rueckListe, s.anpfiff ? berlinIso(s.anpfiff) : null);
    const zugesagt = spielend().filter(m => rueckTag.get(m.id) === 'ja' && !woanders.has(m.id) && !festNamen.has(profilName(m.id)));
    const stamm = nach(zugesagt.filter(m => m.mannschaft === s.mannschaft));
    const ohne = nach(zugesagt.filter(m => !m.mannschaft));
    const ueber = nach(zugesagt.filter(m => {
      if (!m.mannschaft || m.mannschaft === s.mannschaft) return false;
      if (!heute.some(x => x.mannschaft === m.mannschaft)) return true;      // eigene Mannschaft spielt heute nicht
      const eigene = nach(zugesagt.filter(x => x.mannschaft === m.mannschaft));
      return eigene.indexOf(m) >= anz(m.mannschaft) + 1;                      // mehr Zusagen als Plätze + Ersatz
    }));
    const wahl = [...stamm, ...ohne, ...ueber], f = $('#aufForm'), n = anz(s.mannschaft);
    for (let p = 1; p <= 7; p++) f.elements['p' + p].value = '';
    wahl.slice(0, n).forEach((m, i) => f.elements['p' + (i + 1)].value = m.id);
    if (wahl[n]) f.elements.p7.value = wahl[n].id;
    regelnPruefen();
    const fehlt = n - Math.min(wahl.length, n);
    toast(fehlt ? `Vorschlag eingesetzt, ${fehlt} ${fehlt === 1 ? 'Platz' : 'Plätze'} noch frei. Bitte prüfen und speichern.` : 'Vorschlag eingesetzt. Bitte prüfen und speichern.', !!fehlt);
  });
  if ($('#aufForm')) {
    const s = spListe.find(x => x.id === S.sub.bearbeite), ids = new Set(spListe.map(x => x.id));
    const geplant = auf.filter(a => a.spiel_id !== s.id && ids.has(a.spiel_id)).map(a => ({ name: profilName(a.profile_id), spiel: spListe.find(x => x.id === a.spiel_id) }));
    const nichtAngetreten = berAlle.filter(b => inSaison(b.datum, sw.saison) && /nordrach nicht angetreten/i.test(b.hinweis ?? '')).map(b => b.mannschaft);
    regelnPruefen = () => {}; festNamen = new Set();
    ladeEinsaetze(sw.saison).then(einsaetze => {
      // Festgespielte in der Auswahl mit Schloss statt Haken, wählbar bleiben sie
      const f = festFuer(s, einsaetze, spListe); festNamen = f.fest;
      document.querySelectorAll('#aufForm option').forEach(o => { const p = o.value && person(o.value); if (p && f.fest.has(profilName(p.id))) o.textContent = `🔒 ${p.nachname} ${p.vorname} (${f.endgueltig ? 'festgespielt' : 'wäre festgespielt'})`; });
      regelnPruefen = () => {
      const f = $('#aufForm'), feld = $('#regelHinweis'); if (!f || !feld) return;
      const namen = [1, 2, 3, 4, 5, 6, 7].map(p => f.elements['p' + p].value).map(id => id && profilName(id));
      const h = pruefeAufstellung({ spiel: s, stamm: namen.slice(0, 6).filter(Boolean), ersatz: namen.slice(6).filter(Boolean), einsaetze, spiele: spListe, geplant, nichtAngetreten });
      feld.innerHTML = h.length ? `<div class="regelh">${symbol('warnung')}<div><b>Bitte prüfen</b>${h.map(x => `<p>${esc(x.text)} <small>Regel ${x.regel}</small></p>`).join('')}<small>Speichern geht trotzdem.</small></div></div>` : '';
    }; regelnPruefen(); }).catch(() => {});   // ohne Netz fehlt nur der Hinweis
    $('#aufForm').addEventListener('change', () => regelnPruefen());
  }
  $('#aufForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const sid = S.sub.bearbeite, fd = new FormData(e.target);
    const zeilen = [];
    for (let p = 1; p <= 7; p++) {
      const id = fd.get('p' + p);
      if (id) zeilen.push({ spiel_id: sid, position: p, profile_id: id, notiz: String(fd.get('n' + p) ?? '').trim().slice(0, 60) });
    }
    if (new Set(zeilen.map(z => z.profile_id)).size !== zeilen.length) return toast('Ein Spieler ist doppelt eingetragen.', true);
    // Nachricht nur an die, für die sich etwas geändert hat: neu dabei, oder Wechsel zwischen Stamm und Ersatz
    const vorher = new Map(leuteVon(spListe.find(x => x.id === sid)).map(a => [a.profile_id, a.position === 7]));
    const geaendert = zeilen.filter(z => vorher.get(z.profile_id) !== (z.position === 7)).map(z => z.profile_id);
    if (!await inEinemSchritt('aufstellung_speichern', { spiel: sid, zeilen }, 'aufstellung', 'Aufstellung')) return;
    toast('Aufstellung gespeichert');
    if (fd.get('push') === 'on' && geaendert.length) {
      const s = spListe.find(x => x.id === sid), o = ort(s.spielort_id);
      const ab = !s.heim && o ? ` Abfahrt ${fZeit(abfahrt(s.anpfiff, o.minuten_einfach))} Uhr, ${ORTE.auswaerts}.` : s.heim ? ` Treffpunkt ${fZeit(ankunft(s.anpfiff))} Uhr, ${ORTE.heim}.` : '';
      await sendePush(`Aufstellung ${MANNSCHAFTEN[s.mannschaft]}`, `Du bist eingeteilt: ${s.heim ? 'Heimspiel' : 'Auswärts'} gegen ${s.gegner}, ${fDatum(s.anpfiff)} ${fZeit(s.anpfiff)} Uhr.${ab}`, '?tab=spiele', geaendert, null, 'aufstellung');
    }
    S.sub.bearbeite = null; spiele();
  });
  $('#spielForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formDaten(e.target);
    const row = { spieltag: +f.spieltag, mannschaft: +f.mannschaft, heim: f.heim === '1', gegner: f.gegner.trim(),
      anpfiff: f.anpfiff ? berlinZeit(f.anpfiff).toISOString() : null, hinweis: f.hinweis ?? '',
      spielort_id: f.heim === '1' ? orte.find(o => o.heim)?.id ?? null : (+f.spielort || null) };
    const alt = f.id && spListe.find(x => x.id === +f.id);
    // Je Saison, Mannschaft und Spieltag gibt es nur ein Spiel (die Datenbank lehnt ein zweites auch ab)
    if (row.anpfiff && spListe.some(x => x.id !== +f.id && x.anpfiff && x.mannschaft === row.mannschaft && x.spieltag === row.spieltag && saisonVon(x.anpfiff) === saisonVon(row.anpfiff)))
      return toast(`${MANNSCHAFTEN[row.mannschaft]} hat in dieser Saison schon ein Spiel am Spieltag ${row.spieltag}. Bitte das vorhandene Spiel ändern.`, true);
    if (f.id) await pruef(sb.from('spiele').update(row).eq('id', +f.id), 'Gespeichert');
    else await pruef(sb.from('spiele').insert(row), 'Spiel angelegt');
    S.sub.spieltag = row.spieltag; S.spielPush = alt ? verlegtPush(alt, { ...alt, ...row }, orte, auf) : null; spiele();
  });
  $('#vpSenden')?.addEventListener('click', async e => {
    const v = S.spielPush; e.target.disabled = true; S.spielPush = null;
    await sendePush(v.titel, v.text, '?tab=spiele', v.an, null, 'spielaenderung'); toast('Mannschaft benachrichtigt', 'ok'); spiele();
  });
  $('#vpNicht')?.addEventListener('click', () => { S.spielPush = null; spiele(); });
  $('#spielLoeschen')?.addEventListener('click', async () => {
    if (!confirm('Spiel samt Aufstellung löschen?')) return;
    await pruef(sb.from('spiele').delete().eq('id', offenes.id), 'Gelöscht'); S.sub.spiel = null; geheZu('spiele');
  });
}
// „9. und 10. Januar“, „31. Januar und 1. Februar“, bei einem Tag „Samstag, 9. Januar“
function tageText(tage) {
  if (!tage.length) return 'noch ohne Termin';
  const [a, b] = [tage[0], tage.at(-1)].map(isoTag);
  if (tage.length === 1) return `${wochentag(a)}, ${tagMonat(a)}`;
  return `${a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}.` : tagMonat(a)} ${tage.length > 2 ? 'bis' : 'und'} ${tagMonat(b)}`;
}

// ----- Abwesenheiten: Urlaub o. Ä. als Zeitraum, sagt alle Spieltage darin automatisch ab -----
function abwesenheitenKarte(abw, gruende = new Map()) {
  const passiv = S.ich.rolle === 'passiv' && sportleitung();   // Passive mit Amt tragen nur für andere ein, sie sind selbst nie eingeplant
  const meine = abw.filter(a => a.profile_id === S.ich.id), andere = abw.filter(a => a.profile_id !== S.ich.id);
  const zeitraum = a => a.von === a.bis ? fDatum(a.von + 'T12:00:00Z') : `${fDatum(a.von + 'T12:00:00Z').replace(/\d{4}$/, '')} – ${fDatum(a.bis + 'T12:00:00Z')}`;
  const zeile = x => `<div class="rz"><span class="t"><b>${x.profile_id === S.ich.id ? 'Du' : nameP(x.profile_id)}</b><small>${zeitraum(x)}${gruende.get(x.id) ? `, ${esc(gruende.get(x.id))}` : ''}</small></span>
    ${x.profile_id === S.ich.id || sportleitung() ? `<button type="button" class="weg" data-abwweg="${x.id}" aria-label="Abwesenheit löschen">${symbol('kreuz')}</button>` : ''}</div>`;
  return `<form id="abwForm" class="karte"><h3>Zeitraum eintragen</h3>
      <p class="klein">Für alle Spieltage in dieser Zeit ${passiv ? 'ist die Person' : 'bist du'} automatisch abgesagt. Löschen nimmt die Absagen wieder zurück.</p>
      ${sportleitung() ? `<label>Wer<select name="pid" ${passiv ? 'required' : ''}>${personOptionen(S.ich.id, passiv ? '– bitte wählen –' : 'ich selbst', null, spielend())}</select></label>` : ''}
      <div class="zwei"><label>Von<input type="date" name="von" required min="${heuteIso()}"></label><label>Bis<input type="date" name="bis" required min="${heuteIso()}"></label></div>
      <label>Grund (sehen nur Vorstände und Sportwarte)<input name="grund" required minlength="2" maxlength="60" placeholder="z. B. Urlaub, Arbeit, privat"></label>
      <p class="klein">Bitte keine Angaben zur Gesundheit.</p>
      <button class="btn voll">Eintragen</button></form>
    ${passiv && !meine.length ? '' : ab('Deine Abwesenheiten', meine.map(zeile).join('') || '<p class="leerz">Du bist nicht abwesend.</p>')}
    ${andere.length || passiv ? ab('Andere Mitglieder', andere.map(zeile).join('') || '<p class="leerz">Zurzeit ist niemand abwesend.</p>') : ''}`;
}
async function abwesenheitAnsicht(kopf, neu) {
  const [alleSpiele, auf, abw] = await Promise.all([
    pruef(sb.from('spiele').select('id, anpfiff, spieltag').gte('anpfiff', new Date().toISOString())),
    alleZeilen(() => sb.from('aufstellung').select('spiel_id, profile_id').order('spiel_id').order('position')),
    pruef(sb.from('abwesenheiten').select('*').gte('bis', heuteIso()).order('von')),
  ]);
  const gr = abw.length ? (await sb.from('abwesenheit_gruende').select('*').in('abwesenheit_id', abw.map(a => a.id))).data ?? [] : [];
  zeigeFuer('spiele', 'profil')(kopf + abwesenheitenKarte(abw, new Map(gr.map(g => [g.abwesenheit_id, g.grund]))));
  bindeAbwesenheiten(alleSpiele, auf, neu);
}
function bindeAbwesenheiten(alleSpiele, auf, neu) {
  $('#abwForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const d = formDaten(e.target);
    if (d.bis < d.von) return toast('„Bis“ liegt vor „Von“.', true);
    const pid = d.pid || S.ich.id;
    const { error } = await sb.rpc('abwesenheit_eintragen', { pid, von_: d.von, bis_: d.bis, grund_: d.grund });
    if (error) return toast(error.message, true);
    zwischenWeg('verfuegbarkeit');
    // Die Absagen trägt die Datenbank ein. Hier nur für die Meldung: Spieltage im Zeitraum, bei einem von zwei Tagen gilt nur dieser
    const tage = new Map();
    for (const sp of alleSpiele) {
      if (!sp.anpfiff) continue;
      const tag = berlinIso(sp.anpfiff), k = saisonVon(sp.anpfiff) + '|' + sp.spieltag;
      if (!tage.has(k)) tage.set(k, { saison: saisonVon(sp.anpfiff), spieltag: sp.spieltag, alle: new Set(), drin: new Set() });
      tage.get(k).alle.add(tag);
      if (tag >= d.von && tag <= d.bis) tage.get(k).drin.add(tag);
    }
    for (const [k, t] of tage) if (!t.drin.size) tage.delete(k);
    const n = tage.size, teil = [...tage.values()].filter(t => t.drin.size === 1 && t.alle.size > 1).length;
    toast(n ? `Eingetragen, ${n} ${n === 1 ? 'Spieltag' : 'Spieltage'} abgesagt${teil ? ` (${teil === 1 ? 'einer' : teil} nur für einen Tag)` : ''}` : 'Eingetragen (kein Spieltag im Zeitraum)');
    // war er schon aufgestellt: Absage-Alarm wie bei einer normalen Absage
    for (const t of tage.values()) {
      const betroffen = alleSpiele.some(x => x.spieltag === t.spieltag && saisonVon(x.anpfiff) === t.saison && new Date(x.anpfiff) > Date.now() && t.drin.has(berlinIso(x.anpfiff)) && auf.some(y => y.spiel_id === x.id && y.profile_id === pid));
      if (betroffen) funktion('push', { body: { typ: 'absage', saison: t.saison, spieltag: t.spieltag, profile_id: pid } }).catch(() => {});
    }
    neu();
  });
  document.querySelectorAll('[data-abwweg]').forEach(b => b.onclick = async () => {
    if (!confirm('Abwesenheit löschen? Die automatischen Absagen werden zurückgenommen.')) return;
    await pruef(sb.from('abwesenheiten').delete().eq('id', +b.dataset.abwweg), 'Gelöscht'); zwischenWeg('verfuegbarkeit'); neu();
  });
}

// Wer ist eingeplant, wer hat abgesagt; Gründe sehen nur Vorstände und Sportwarte (und jeder den eigenen)
function werKannHtml(saison, st, rueck, liste, absGruende = [], abwGruende = [], tage = []) {
  const key = pid => `${saison}|${st}|${pid}`, zeile = id => liste.find(r => r.profile_id === id), mehrTage = tage.length > 1;
  // Status an einem Tag: wer nur für einen anderen Tag abgesagt hat, ist an diesem eingeplant
  const amTag = (id, t) => zeile(id) ? statusAm(zeile(id), t) : rueck.get(id);
  const nurTag = id => rueck.get(id) === 'nein' && mehrTage ? zeile(id)?.nur_tag : null;
  const leute = spielend(), ja = leute.filter(m => rueck.get(m.id) === 'ja'), nein = leute.filter(m => rueck.get(m.id) === 'nein');
  const abwId = new Map(liste.filter(r => r.abwesenheit_id).map(r => [r.profile_id, r.abwesenheit_id]));
  const abwG = new Map(abwGruende.map(g => [g.abwesenheit_id, g.grund])), absG = new Map(absGruende.map(g => [g.profile_id, g.grund]));
  const grundVon = id => abwId.has(id) ? abwG.get(abwId.get(id)) ?? 'abwesend' : absG.get(id) ?? '';
  const klammer = id => [nurTag(id) ? `nur ${wochentag(isoTag(nurTag(id)))}` : '', id === S.ich.id || sportleitung() ? grundVon(id) : ''].filter(Boolean).join(', ');
  const namen = l => l.map(m => esc(name(m)) + (klammer(m.id) ? ` <span class="grau">(${esc(klammer(m.id))})</span>` : '')).join(', ') || 'niemand';
  const zahl = mehrTage ? tage.map(t => `${wochentag(isoTag(t))} ${leute.filter(m => amTag(m.id, t) !== 'nein').length} von ${leute.length} eingeplant`).join(', ')
    : `${ja.length} eingeplant, ${nein.length} abgesagt`;
  const knopf = m => `<button type="button" class="btn klein zweit" data-melde="${rueck.get(m.id) === 'nein' ? 'ja' : 'nein'}" data-pid="${m.id}">${rueck.get(m.id) === 'nein' ? 'Kann doch' : 'Absagen'}</button>`;
  return `<details class="karte werkann" ${S.sub.werKann || S.sub.absageFuer?.startsWith(`${saison}|${st}|`) ? 'open' : ''}><summary><span class="t">Wer kann, wer nicht<small>${zahl}</small></span></summary>
    <p><strong>Abgesagt:</strong> ${namen(nein)}</p>
    <p><strong>Eingeplant:</strong> ${namen(ja)}</p>
    ${sportleitung() ? `<h3>Für andere absagen</h3><p class="klein">Nur mit Grund. „Kann doch“ nimmt die Absage zurück.</p>
      ${leute.map(m => `<div class="verfzeile"><span><b>${esc(m.nachname)} ${esc(m.vorname)}</b><small>${[m.konto ? '' : 'ohne App', mehrTage ? tage.map(t => `${tagKurz(t).slice(0, 2)} ${amTag(m.id, t) === 'nein' ? 'nein' : 'ja'}`).join(', ') : rueck.get(m.id) === 'nein' ? 'abgesagt' : 'eingeplant'].filter(Boolean).join(', ')}</small></span>${knopf(m)}</div>${S.sub.absageFuer === key(m.id) ? absageFormHtml(key(m.id), name(m), tage) : ''}`).join('')}` : ''}
  </details>`;
}

function mitfahrBlock(s, angebote, mitfahrer) {
  const binFahrer = angebote.some(a => a.fahrer_id === S.ich.id);
  const fahreMit = mitfahrer.find(m => m.profile_id === S.ich.id);
  const vorbei = s.anpfiff && new Date(s.anpfiff) < Date.now();
  const vor = id => id === S.ich.id ? 'du' : esc(name(person(id)));
  return `${angebote.length ? angebote.map(a => {
      const mit = mitfahrer.filter(m => m.fahrer_id === a.fahrer_id), frei = a.plaetze - mit.length, ichHier = fahreMit?.fahrer_id === a.fahrer_id;
      const knopf = vorbei ? '' : ichHier ? `<button type="button" class="btn zweit" data-mitraus="${s.id}">Doch nicht</button>`
        : !fahreMit && !binFahrer && frei > 0 ? `<button type="button" class="btn" data-mitfahren="${s.id}" data-fahrerid="${a.fahrer_id}">Mitfahren</button>` : '';
      return `<div class="rz fahrt">${symbol('auto', 'l')}<span class="t"><b>${a.fahrer_id === S.ich.id ? 'Du fährst' : `${esc(name(person(a.fahrer_id)))} fährt`}</b>
          <small>${frei > 0 ? `noch ${frei === 1 ? '1 Platz' : `${frei} Plätze`}` : 'voll'}${a.hinweis ? `, ${esc(a.hinweis)}` : ', ab Halle'}</small>
          ${mit.length ? `<small>Dabei: ${mit.map(m => `${vor(m.profile_id)}${m.kommentar ? ` („${esc(m.kommentar)}“)` : ''}`).join(', ')}</small>` : ''}</span>${knopf}</div>
        ${ichHier && !vorbei ? `<form class="mitForm" data-spiel="${s.id}"><input name="kommentar" maxlength="120" value="${esc(fahreMit.kommentar ?? '')}" placeholder="Nachricht, z. B. warte am Sonnenparkplatz" aria-label="Nachricht an den Fahrer"><button class="btn zweit">Senden</button></form>` : ''}
        ${!vorbei && (a.fahrer_id === S.ich.id || sportleitung()) ? `<button type="button" class="link rot rzlink" data-angebotweg="${s.id}" data-fahrerid="${a.fahrer_id}">${a.fahrer_id === S.ich.id ? 'Ich fahre doch nicht' : 'Angebot löschen'}</button>` : ''}`;
    }).join('') : `<p class="leerz">Noch bietet niemand eine Fahrt an.</p>`}
    ${vorbei || binFahrer || fahreMit ? '' : `<details class="klappz"><summary>Selbst fahren und Plätze anbieten</summary><form class="angebotForm" data-spiel="${s.id}">
      <label>Freie Plätze<select name="plaetze">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Hinweis (freiwillig)<input name="hinweis" maxlength="120" placeholder="z. B. hole in Zell ab"></label><button class="btn voll">Fahrt anbieten</button></form></details>`}`;
}

// Wer gefahren ist (Grundlage für das Fahrgeld), nur für Vorstände und Sportwarte
function fahrerBlock(s, o, fahrerIds, vorschlag = []) {
  const ab_ = geldAm(s.anpfiff).abSpieltag, betrag = o ? o.km_einfach * 2 * geldAm(s.anpfiff).km : 0;
  if (S.sub.fahrer === s.id) return `<form id="fahrerForm" class="fahrer">
    <h3>Wer ist gefahren?</h3>
    ${!fahrerIds.length && vorschlag.length ? '<p class="klein">Vorausgewählt sind die Fahrer aus „Mitfahren“. Bitte prüfen.</p>' : ''}
    <div class="auswahl">${spielend().map(m => `<label class="check"><input type="checkbox" name="fahrer" value="${m.id}" ${(fahrerIds.length ? fahrerIds : vorschlag).includes(m.id) ? 'checked' : ''}><span>${esc(m.nachname)} ${esc(m.vorname)}</span></label>`).join('')}</div>
    <div class="knopfzeile"><button type="button" class="btn zweit" id="fahrerAbbr">Abbrechen</button><button class="btn">Speichern</button></div>
  </form>`;
  return rz(fahrerIds.length ? 'Fahrer ändern' : 'Fahrer eintragen', { sym: 'auto', unter: [fahrerIds.map(id => esc(name(person(id)))).join(', '),
    s.spieltag >= ab_ ? `${euro(betrag)} Fahrgeld je Fahrer` : `noch kein Fahrgeld, diese Saison erst ab Spieltag ${ab_}`].filter(Boolean).join('<br>'), ziel: `data-fahrer="${s.id}"` });
}

// ----- Formbarometer: letzte 3 Spiele, Trend zum Saisonschnitt, Trainingsform (6 Wochen) -----
let FORM = new Map();
function formBerechnen(berAlle, ergAlle, trAlle, saison) {
  const ber = new Map(berAlle.map(b => [b.id, b])), proName = new Map();
  for (const e of ergAlle) {
    const b = ber.get(e.bericht_id); if (!b || !e.ges) continue;
    if (!proName.has(e.name)) proName.set(e.name, []);
    proName.get(e.name).push({ ges: e.ges, datum: b.datum, gegner: b.gegner, heim: b.heim });
  }
  const mw = l => l.length ? l.reduce((a, x) => a + x, 0) / l.length : null;
  FORM = new Map(S.mitglieder.map(m => {
    const l = (proName.get(`${m.nachname} ${m.vorname}`.trim()) ?? []).sort((a, b) => b.datum.localeCompare(a.datum));
    const sai = l.filter(x => saisonVon(x.datum) === saison), letzte = l.slice(0, 3);
    const schnitt = mw(sai.map(x => x.ges)), o3 = mw(letzte.map(x => x.ges));
    const tr = trAlle.filter(t => t.profile_id === m.id && t.ges && t.wurf).map(t => t.ges * 120 / t.wurf);
    return [m.id, { letzte, schnitt, diff: schnitt != null && sai.length >= 3 ? o3 - schnitt : null, tr: mw(tr), trN: tr.length }];
  }));
}
const formPfeil = f => f?.diff == null ? '' : f.diff >= 8 ? `<b class="fp hoch" title="letzte 3 Spiele ${Math.round(f.diff)} Kegel über dem Saisonschnitt">▲</b>`
  : f.diff <= -8 ? `<b class="fp runter" title="letzte 3 Spiele ${Math.round(-f.diff)} Kegel unter dem Saisonschnitt">▼</b>` : `<b class="fp" title="im Bereich des Saisonschnitts">►</b>`;
function formTabelle(rueck) {
  const z = { ja: 0, undefined: 1, nein: 2 };
  const leute = spielend().filter(m => FORM.get(m.id)?.letzte.length || FORM.get(m.id)?.tr != null)
    .sort((a, b) => (z[rueck?.get(a.id)] ?? 1) - (z[rueck?.get(b.id)] ?? 1) || (FORM.get(b.id).schnitt ?? 0) - (FORM.get(a.id).schnitt ?? 0));
  if (!leute.length) return '';
  return `<details class="formtab klappz" ${S.sub.formAuf ? 'open' : ''}><summary>Form der Spieler</summary>
    <div class="tabelle"><table><thead><tr><th class="links">Name</th><th>letzte 3</th><th>Ø Saison</th><th>Ø Training</th></tr></thead><tbody>
    ${leute.map(m => { const f = FORM.get(m.id); return `<tr><td class="links">${rueck ? (ZEICHEN[rueck.get(m.id)] ?? '❔ ') : ''}${esc(m.vorname)} ${esc(m.nachname)}</td>
      <td>${f.letzte.slice().reverse().map(x => x.ges).join(' · ') || '–'}</td><td>${f.schnitt != null ? Math.round(f.schnitt) : '–'} ${formPfeil(f)}</td>
      <td>${f.tr != null ? Math.round(f.tr) : '–'}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="klein">▲ letzte 3 Spiele mindestens 8 Kegel über dem Saisonschnitt, ▼ mindestens 8 darunter (ab 3 Saisonspielen). Ø Training: Trainingsschnitt pro 120 Wurf der letzten 6 Wochen.</p></details>`;
}

// ----- Eigenes Lied für die Probewürfe beim Heimspiel (Tabelle lieder, je Mitglied ein Name als Text) -----
// Der Streaming-PC holt die Lieder über liveticker_lieder(). Ohne Netz oder ohne Tabelle fehlt nur dieser Teil der Seite
const ladeLieder = () => zwischen('lieder', ['lieder'], async () => {
  const { data, error } = await sb.from('lieder').select('profile_id, titel, gefragt'); if (error) throw error;
  return { von: new Map(data.filter(l => l.titel).map(l => [l.profile_id, l])), gefragt: new Map(data.map(l => [l.profile_id, l.gefragt])) };
}, 60000).catch(() => null);
// Frage auf der Startseite: nur beim nächsten eigenen Heimspiel (Ersatz wird nicht gefragt), je Spieltag einmal.
// „gefragt“ steht in der Datenbank, damit die Antwort auf allen Geräten gilt
const liedSpiel = ({ spiele, auf }, id = S.ich.id) => spiele.filter(s => s.heim && s.anpfiff && new Date(s.anpfiff) > Date.now() && auf.some(a => a.spiel_id === s.id && a.profile_id === id && a.position < 7))
  .sort((a, b) => new Date(a.anpfiff) - new Date(b.anpfiff))[0];
const liedTag = s => `${saisonVon(s.anpfiff)}-${s.spieltag}`;
// Speichert das Lied (oder nur die Antwort) und merkt sich den Spieltag
async function merkeLied(werte = {}) {
  const s = liedSpiel(await ladeSpiele());
  const { error } = await sb.from('lieder').upsert({ profile_id: S.ich.id, ...werte, ...(s ? { gefragt: liedTag(s) } : {}) }, { onConflict: 'profile_id' });
  if (!error) zwischenWeg('lieder');
  return error;
}
const liedFeld = (wert = '') => `<label>Name des Liedes<input name="t" maxlength="100" autocomplete="off" enterkeyhint="done" value="${esc(wert)}" placeholder="z. B. Thunderstruck, AC/DC"></label>`;
// Absenden des Formulars auf der Startseite und in der Aufstellung
async function speichereLied(e, danach) {
  e.preventDefault();
  const f = e.currentTarget, titel = liedName(f.elements.t.value), knopf = f.querySelector('.btn:not([type=button])');
  if (!titel) return toast('Bitte den Namen des Liedes eintragen', true);
  knopf.disabled = true;
  const error = await merkeLied({ titel, geaendert: new Date().toISOString() }).catch(x => x);
  knopf.disabled = false;
  if (error) return toast(error.message, true);
  document.activeElement?.blur(); toast('Lied gespeichert'); danach();
}
function liedFrage(sp, lieder) {
  const s = lieder && liedSpiel(sp); if (!s || lieder.gefragt.get(S.ich.id) === liedTag(s)) return '';
  const l = lieder.von.get(S.ich.id), aendern = zu('spiele', { aufst: 'spieltag', saison: saisonVon(s.anpfiff), spieltag: s.spieltag, spiel: s.id, liedOffen: s.id });
  const wann = `Probewürfe am ${wochentag(s.anpfiff)}, ${tagMonat(s.anpfiff)}, gegen ${wieder(s.gegner)}`;
  return l ? `<div class="frage"><b>Bleibt es bei deinem Lied?</b><small>${esc(l.titel)}, ${wann}</small>
      <div class="zweik"><button type="button" class="btn" data-liednein>Behalten</button><button type="button" class="btn zweit" ${aendern}>Anderes Lied</button></div></div>`
    : `<form class="frage" id="liedStart"><b>Welches Lied soll für dich laufen?</b><small>${wann}</small>${liedFeld()}
      <div class="zweik"><button class="btn">Speichern</button><button type="button" class="btn zweit" data-liednein>Kein Lied</button></div></form>`;
}
const liedLink = l => l ? `<span class="lied">${symbol('note')}<span>${esc(l.titel)}</span></span>` : '';
function liedKarte(s, leute, lieder, t) {
  const dabei = S.ich.mannschaft === s.mannschaft || leute.some(x => x.profile_id === S.ich.id);
  if (!dabei || t?.ende || !s.anpfiff || Date.now() - new Date(s.anpfiff) > 4 * 36e5) return '';
  const l = lieder.von.get(S.ich.id), auf = S.sub.liedOffen === s.id;
  if (auf) return ab('Dein Lied', `<form id="liedForm">${liedFeld(l?.titel)}
      <div class="knopfzeile"><button type="button" class="btn zweit" data-liedzu>Abbrechen</button><button class="btn">Speichern</button></div>
      ${l ? '<button type="button" class="link" id="liedWeg">Mein Lied entfernen</button>' : ''}</form>`, { rechts: 'für die Probewürfe', klasse: 'polster' });
  return ab('Dein Lied', rz(l ? esc(l.titel) : 'Lied eintragen', { sym: 'note', unter: l ? 'Gilt, bis du es änderst' : 'Es läuft bei deinen Probewürfen', ziel: `id="liedAuf" data-liedauf="${s.id}"` }), { rechts: 'für die Probewürfe' });
}
// Läuft der Liveticker, steht statt der Aufstellung der Spielstand da, deshalb die Lieder als eigene Liste
function liederListe(leute, lieder, t) {
  const l = t?.ende ? [] : leute.filter(p => p.position < 7 && lieder?.von.has(p.profile_id)).map(p => ({ p, l: lieder.von.get(p.profile_id) }));
  return l.length ? ab('Lieder für die Probewürfe', l.map(({ p, l }) => rz(esc(l.titel), { sym: 'note', unter: `Durchgang ${Math.ceil(p.position / 2)}, ${nameP(p.profile_id)}` })).join('')) : '';
}
function bindeLied() {
  const zu_ = auf => { S.sub.liedOffen = auf || null; spiele(); };
  $('#liedAuf')?.addEventListener('click', e => zu_(+e.currentTarget.dataset.liedauf));
  document.querySelector('[data-liedzu]')?.addEventListener('click', () => zu_(false));
  const f = $('#liedForm'); if (!f) return;
  f.onsubmit = e => speichereLied(e, () => zu_(false));
  $('#liedWeg')?.addEventListener('click', async () => {
    const error = await merkeLied({ titel: null, geaendert: new Date().toISOString() });
    if (error) return toast(error.message, true);
    toast('Lied entfernt'); zu_(false);
  });
  f.elements.t.focus();
}

// Eigene Notiz eines Aufgestellten (bis Spielbeginn), z. B. „komme 15 Min später“
function eigeneNotiz(s, a) {
  if (a.profile_id !== S.ich.id || (s.anpfiff && new Date(s.anpfiff) < new Date())) return '';
  if (S.sub.notizOffen !== s.id) return `<button type="button" class="link" data-eignotiz="${s.id}">${a.notiz ? 'Notiz ändern' : 'Notiz schreiben'}</button>`;
  return `<form class="eignotiz" data-sid="${s.id}"><input name="t" maxlength="60" value="${esc(a.notiz ?? '')}" placeholder="z. B. komme 15 Min später" aria-label="Deine Notiz">
    <button class="btn">OK</button><button type="button" class="link" data-notizzu>Abbrechen</button></form>`;
}

function aufstellungEditor(s, leute, rueck) {
  const bei = p => leute.find(a => a.position === p);
  return `<form id="aufForm" class="aufedit">
    ${[1, 2, 3, 4, 5, 6, 7].map(p => `<div class="zeile"><span class="nr">${p === 7 ? 'E' : p}</span>
      <select name="p${p}">${personOptionen(bei(p)?.profile_id, p === 7 ? '– kein Ersatz –' : '– frei –', rueck)}</select>
      <input name="n${p}" class="aufnotiz" maxlength="60" placeholder="Notiz" value="${esc(bei(p)?.notiz ?? '')}" aria-label="Notiz Position ${p === 7 ? 'Ersatz' : p}">
</div>`).join('')}
    <p class="klein">✅ eingeplant, ❌ hat abgesagt, 🔒 in Männer 1 festgespielt. Die Notiz steht in der App unter dem Namen und im PDF in der Spalte „Info“, z. B. „kommt 15 Min später“.</p>
    <div id="regelHinweis" aria-live="polite"></div>
    <button type="button" class="btn zweit voll" id="aufVorschlag">Vorschlag nach Zusagen</button>
    ${formTabelle(rueck)}
    <label class="check"><input type="checkbox" name="push" checked> Neu Eingeteilte per Push benachrichtigen</label>
    <div class="knopfzeile"><button type="button" class="btn zweit" id="abbrechen">Abbrechen</button><button class="btn">Speichern</button></div>
  </form>`;
}

// Nach dem Ändern eines künftigen Spiels: Vorschlag für den Push an Stammmannschaft und Aufgestellte, null wenn sich nichts Wichtiges geändert hat
function verlegtPush(alt, neu, orte, auf) {
  if (!neu.anpfiff || new Date(neu.anpfiff) < new Date()) return null;
  const o = x => orte.find(y => y.id === x.spielort_id), zeit = +new Date(alt.anpfiff ?? 0) !== +new Date(neu.anpfiff), ort = alt.spielort_id !== neu.spielort_id || alt.heim !== neu.heim, gegner = alt.gegner !== neu.gegner;
  if (!zeit && !ort && !gegner) return null;
  const an = [...new Set([...spielend().filter(m => m.konto && m.mannschaft === neu.mannschaft).map(m => m.id), ...auf.filter(a => a.spiel_id === neu.id && person(a.profile_id)?.konto).map(a => a.profile_id)])];
  if (!an.length) return null;
  const wann = d => `${wochentag(d)}, ${tagMonat(d)}, ${fZeit(d)} Uhr`, p = o(neu);
  const treff = neu.heim ? `Treffpunkt ${fZeit(ankunft(neu.anpfiff))} Uhr, ${ORTE.heim}` : p ? `Abfahrt ${fZeit(abfahrt(neu.anpfiff, p.minuten_einfach))} Uhr, ${ORTE.auswaerts}` : '';
  return { id: neu.id, an, titel: `${zeit ? 'Neue Spielzeit' : ort ? 'Neuer Spielort' : 'Neuer Gegner'} ${MANNSCHAFTEN[neu.mannschaft]}`,
    text: `${neu.heim ? 'Heimspiel gegen' : 'Auswärts bei'} ${neu.gegner}: ${zeit ? 'jetzt ' : ''}${wann(neu.anpfiff)}${zeit && alt.anpfiff ? ` (bisher ${wann(alt.anpfiff)})` : ''}.${ort && p && !neu.heim ? ` Spielort: ${p.name}.` : ''}${treff ? ` ${treff}.` : ''}`.slice(0, 200) };
}
const verlegtKarte = v => `<section class="ab polster" id="vpKarte"><div class="abkopf"><h2>Mannschaft benachrichtigen?</h2></div>
  <div class="pushvor"><b>${esc(v.titel)}</b><span>${esc(v.text)}</span></div>
  <p class="klein">Push an ${v.an.length} ${v.an.length === 1 ? 'Person' : 'Personen'}: Stammmannschaft und Aufgestellte.</p>
  <button type="button" class="btn voll" id="vpSenden">Push senden</button><button type="button" class="btn zweit voll" id="vpNicht">Nicht senden</button></section>`;
function spielFormular(s, orte, st) {
  s = s ?? { spieltag: st, mannschaft: 1, heim: true };
  return `<form id="spielForm">
    <input type="hidden" name="id" value="${s.id ?? ''}">
    <div class="zwei"><label>Spieltag<input name="spieltag" type="number" min="1" value="${s.spieltag}" required></label>
    <label>Mannschaft<select name="mannschaft">${[1, 2, 3].map(m => `<option value="${m}" ${s.mannschaft === m ? 'selected' : ''}>${MANNSCHAFTEN[m]}</option>`).join('')}</select></label></div>
    <div class="zwei"><label>Heim/Auswärts<select name="heim"><option value="1" ${s.heim ? 'selected' : ''}>Heimspiel</option><option value="0" ${!s.heim ? 'selected' : ''}>Auswärts</option></select></label>
    <label>Spielbeginn<input name="anpfiff" type="datetime-local" value="${lokalInput(s.anpfiff)}"></label></div>
    <label>Gegner<input name="gegner" value="${esc(s.gegner ?? '')}" required></label>
    <label>Spielort (bei Auswärts)<select name="spielort"><option value="">–</option>${orte.filter(o => !o.heim).map(o => `<option value="${o.id}" ${s.spielort_id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
    <label>Hinweis<input name="hinweis" value="${esc(s.hinweis ?? '')}"></label>
    <button class="btn">Speichern</button> ${s.id ? '<button type="button" class="btn rot" id="spielLoeschen">Löschen</button>' : ''}
  </form>`;
}

// ---------- Taktik für Auswärtsspiele ----------
// Der Gegner schreibt bei seinem Heimspiel zuerst seine Spieler auf den Zettel, wir stellen dagegen.
async function taktik() {
  const [alleSpiele, auf, ligaAlle, ergAlle, absagen_] = await Promise.all([
    alleZeilen(() => sb.from('spiele').select('*').order('anpfiff').order('id')),
    alleZeilen(() => sb.from('aufstellung').select('*').order('spiel_id').order('position')),
    alleZeilen(() => sb.from('liga_spieler').select('*').order('saison').order('liga').order('name').order('club')),
    alleZeilen(() => sb.from('ergebnisse').select('name,ges,gewertet,spielberichte(datum,heim)').order('id')),
    pruef(sb.from('verfuegbarkeit').select('*').eq('status', 'nein')),
  ]);
  const ausw = alleSpiele.filter(x => !x.heim);
  const kopf = seitenkopf('Taktik', 'Spiel', 'spiele', { aufst: 'spieltag', spiel: S.sub.tk?.spiel ?? null });
  if (!ausw.length) return zeigeFuer('spiele')(kopf + '<p class="ab leer">Keine Auswärtsspiele im Spielplan.</p>');
  const tk = S.sub.tk ?? {};
  let s = ausw.find(x => x.id === tk.spiel);
  if (!s) {
    s = ausw.find(x => x.anpfiff && new Date(x.anpfiff) > Date.now() - 864e5) ?? ausw[ausw.length - 1];
    Object.assign(tk, { spiel: s.id, club: null, zettel: [], kader: null, wahl: null });
  }
  S.sub.tk = tk;
  // Wer am Spieltag abgesagt hat oder in Männer 1 festgespielt ist, kommt nicht von selbst in den Kader
  const sSaison = saisonVon(s.anpfiff), einsaetze = await ladeEinsaetze(sSaison).catch(() => []);
  const fehlt = new Set(absagen_.filter(v => v.saison === sSaison && v.spieltag === s.spieltag && statusAm(v, s.anpfiff ? berlinIso(s.anpfiff) : null) === 'nein').map(v => v.profile_id));
  const festNamen = festFuer(s, einsaetze, alleSpiele.filter(x => inSaison(x.anpfiff, sSaison))).fest;
  const sperre = id => fehlt.has(id) ? 'hat abgesagt' : festNamen.has(profilName(id)) ? 'festgespielt' : '';
  // Liga-Schnittliste der Saison des Spiels, sonst die neueste vorhandene
  const saisons = [...new Set(ligaAlle.map(z => z.saison))].sort();
  const saison = saisons.includes(saisonVon(s.anpfiff)) ? saisonVon(s.anpfiff) : saisons[saisons.length - 1];
  const liga = ligaAlle.filter(z => z.saison === saison);
  const ligen = [...new Set(liga.map(z => z.liga))];
  let ligaName = LIGA_VON[s.mannschaft];
  const club0 = clubAusGegner(s.gegner);
  if (!ligen.includes(ligaName)) ligaName = ligen.find(l => liga.some(z => z.liga === l && z.club === club0)) ?? ligen[0];
  const k = spielerZahl(ligaName);
  const ligaZeilen = liga.filter(z => z.liga === ligaName);
  const clubs = [...new Set(ligaZeilen.map(z => z.club))].filter(c => c !== VEREIN).sort((a, b) => a.localeCompare(b, 'de'));
  if (!tk.club || !clubs.includes(tk.club)) tk.club = clubs.includes(club0) ? club0 : clubs.find(c => club0.startsWith(c) || c.startsWith(club0)) ?? '';
  const form = !!tk.form;

  // Gegner: Heimseite, weil sie zu Hause spielen
  const clubSpieler = ligaZeilen.filter(z => z.club === tk.club)
    .map(z => ({ name: z.name, ...modellAusLiga(z, 'h', form) })).sort((a, b) => b.mu - a.mu);
  const zettel = Array.from({ length: k }, (_, i) => clubSpieler.some(p => p.name === tk.zettel[i]) ? tk.zettel[i] : '');
  tk.zettel = zettel;
  const bekannt = zettel.filter(Boolean);
  const unbek = unbekannterGegner(clubSpieler, bekannt);
  const gegner = zettel.map(n => n ? clubSpieler.find(p => p.name === n) : unbek);

  // Wir: Auswärtsseite aus der Liga-Schnittliste, sonst andere Liga, sonst eigene Spielberichte
  const erg = ergAlle.map(e => ({ ...e, heim: e.spielberichte?.heim, datum: e.spielberichte?.datum }));
  const unsere = liga.filter(z => z.club === VEREIN);
  const modelle = new Map();
  for (const m of spielend()) {
    const nm = `${m.nachname} ${m.vorname}`;
    const hier = unsere.find(z => z.liga === ligaName && z.name === nm);
    const anders = unsere.filter(z => z.name === nm).sort((a, b) => b.sp - a.sp)[0];
    let mod = hier ? modellAusLiga(hier, 'a', form) : anders ? { ...modellAusLiga(anders, 'a', form), quelle: anders.liga } : modellAusErgebnissen(erg.filter(e => e.name === nm), form);
    if (mod) modelle.set(m.id, { id: m.id, name: name(m), ...mod, inLiga: !!hier });
  }
  if (!tk.kader) {
    const ausAufst = auf.filter(a => a.spiel_id === s.id).map(a => a.profile_id).filter(id => modelle.has(id) && !sperre(id));
    tk.kader = ausAufst.length >= k ? ausAufst : [...modelle.values()].filter(p => p.inLiga && !sperre(p.id)).map(p => p.id);
  }
  tk.kader = tk.kader.filter(id => modelle.has(id));
  const kader = tk.kader.map(id => modelle.get(id));
  const MAXKADER = k === 4 ? 16 : 13, zeichen = id => fehlt.has(id) ? '❌ ' : sperre(id) ? '🔒 ' : '';

  let ergebnis = '', beste = null;
  if (!ligaZeilen.length) ergebnis = `<p class="leer">Für ${esc(MANNSCHAFTEN[s.mannschaft])} ist noch keine Liga-Schnittliste hochgeladen.${vorstand() ? ' Unten kannst du sie hochladen.' : ''}</p>`;
  else if (kader.length < k) ergebnis = `<p class="leer">Bitte mindestens ${k} Spieler im Kader anhaken.</p>`;
  else if (kader.length > MAXKADER) ergebnis = `<p class="leer">Bitte höchstens ${MAXKADER} Spieler anhaken, sonst dauert die Rechnung zu lange.</p>`;
  else {
    beste = besteAufstellung(kader, gegner);
    const besteIds = beste.spieler.map(p => p.id);
    if (!tk.wahl || tk.wahl.length !== k || tk.wahl.some(id => !tk.kader.includes(id)) || new Set(tk.wahl).size !== k) tk.wahl = besteIds;
    const wir = tk.wahl.map(id => modelle.get(id));
    const bew = bewerte(wir, gegner), sim = simuliere(wir, gegner);
    const manuell = tk.wahl.some((id, i) => id !== besteIds[i]);
    const pz = x => `${Math.round(x * 100)} %`;
    const klasse = x => x >= 0.6 ? 'gut' : x <= 0.4 ? 'schlecht' : 'mittel';
    ergebnis = `
      <div class="taktik-summe">
        <div><span class="gross ${klasse(sim.sieg + sim.remis / 2)}">${pz(sim.sieg)}</span><span class="klein">Sieg</span></div>
        <div><span class="gross">${pz(sim.remis)}</span><span class="klein">Unentschieden</span></div>
        <div><span class="gross">${pz(sim.niederlage)}</span><span class="klein">Niederlage</span></div>
      </div>
      <p class="klein">Erwartet ${zahl1(sim.mp)} von ${k + 2} Mannschaftspunkten. Chance auf mehr Gesamtholz (2 MP): ${pz(bew.holz)}.
        Kegel erwartet ${Math.round(wir.reduce((a, p) => a + p.mu, 0))} : ${Math.round(gegner.reduce((a, p) => a + p.mu, 0))}</p>
      ${manuell ? `<p class="hinweis">Von Hand geändert. Die statistisch beste Aufstellung hätte ${pz(beste.sieg)} Siegchance.
        <button class="link" id="tkBeste">Beste Aufstellung wiederherstellen</button></p>` : '<p class="klein gruentext">Das ist die statistisch beste Aufstellung.</p>'}
      <div class="tabelle"><table class="taktik"><thead><tr><th>Pos.</th><th>Gegner</th><th>Unser Spieler</th><th>Sieg</th></tr></thead><tbody>
      ${gegner.map((g, i) => `<tr><td>${i + 1}</td>
        <td>${esc(zettel[i] || 'unbekannt')}<br><span class="klein grau">Ø ${Math.round(g.mu)} ±${Math.round(g.sigma)}</span></td>
        <td><select data-tkpos="${i}">${kader.map(p => `<option value="${p.id}" ${p.id === tk.wahl[i] ? 'selected' : ''}>${zeichen(p.id)}${Math.round(p.mu)} · ${esc(p.name)}</option>`).join('')}</select></td>
        <td class="${klasse(bew.duelle[i])}"><strong>${pz(bew.duelle[i])}</strong></td></tr>`).join('')}
      </tbody></table></div>
      ${beste.alternativen.length ? `<details><summary class="klein">Weitere gute Aufstellungen</summary>${beste.alternativen.map((a, j) =>
        `<p class="klein"><button class="link" data-tkalt="${j}">${a.wahl.map((x, i) => `${i + 1}. ${esc(kader[x].name)}`).join(' · ')}</button><br>Sieg ${pz(a.sieg)}, Unentschieden ${pz(a.remis)}, erwartet ${zahl1(a.mp)} MP</p>`).join('')}</details>` : ''}
      <details><summary class="klein">Alle Duelle: wer schlägt wen?</summary><div class="tabelle"><table class="matrix"><thead><tr><th></th>${gegner.map((g, i) => `<th>${i + 1}</th>`).join('')}</tr></thead><tbody>
        ${kader.map((p, r) => `<tr><td>${esc(p.name)}</td>${gegner.map((g, i) => `<td class="${klasse(beste.P[r][i])} ${tk.wahl[i] === p.id ? 'gewaehlt' : ''}">${Math.round(beste.P[r][i] * 100)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div><p class="klein">Siegchance in Prozent, umrandet = aktuelle Aufstellung.</p></details>
      ${sportleitung() ? '<button class="btn" id="tkUebernehmen">In Aufstellung übernehmen</button>' : ''}`;
  }

  const ohneDaten = spielend().filter(m => !modelle.has(m.id));
  zeigeFuer('spiele')(`${kopf}
    <div class="karte">
      <label>Auswärtsspiel<select id="tkSpiel">${ausw.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>ST ${x.spieltag} · ${esc(MANNSCHAFTEN[x.mannschaft])} · ${esc(x.gegner)} · ${x.anpfiff ? new Date(x.anpfiff).toLocaleDateString('de-DE', TZ) : ''}</option>`).join('')}</select></label>
      ${ligaZeilen.length ? `<label>Gegner (Club in der Liga-Schnittliste)<select id="tkClub"><option value="">–</option>${clubs.map(c => `<option ${c === tk.club ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <p class="klein">${esc(ligaName)}, Saison ${esc(saison)}, ${k} Spieler je Mannschaft, Stand ${ligaZeilen[0]?.stand ? fDatum(ligaZeilen[0].stand) : '–'}</p>` : ''}
    </div>
    ${ligaZeilen.length ? `<div class="karte"><h3>Zettel des Gegners</h3>
      <p class="klein">Trag ein, was auf dem Zettel steht. Unbekannte Positionen rechnen mit dem Durchschnitt der Stammspieler (Ø ${Math.round(unbek.mu)}).</p>
      ${zettel.map((n, i) => `<div class="zeile"><span class="nr">${i + 1}</span><select data-tkzettel="${i}"><option value="">❔ unbekannt</option>
        ${clubSpieler.map(p => `<option value="${esc(p.name)}" ${p.name === n ? 'selected' : ''} ${bekannt.includes(p.name) && p.name !== n ? 'disabled' : ''}>${esc(p.name)} · Ø ${Math.round(p.mu)} (${p.spiele} Sp.)</option>`).join('')}</select></div>`).join('')}
      ${bekannt.length ? '<button class="link" id="tkZettelLeer">Zettel leeren</button>' : ''}
    </div>` : ''}
    <details class="karte" ${tk.kaderOffen ? 'open' : ''} id="tkKaderBox"><summary>Unser Kader: ${kader.length} Spieler</summary>
      <div class="auswahl">${[...modelle.values()].sort((a, b) => b.mu - a.mu).map(p => `<label class="check"><input type="checkbox" data-tkkader="${p.id}" ${tk.kader.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}<small>Ø ${Math.round(p.mu)}${p.inLiga ? '' : `, ${esc(p.quelle)}`}${sperre(p.id) ? `, <b class="rot">${sperre(p.id)}</b>` : ''}</small></span></label>`).join('')}</div>
      ${ohneDaten.length ? `<p class="klein grau">Ohne Ergebnisse: ${ohneDaten.map(m => esc(name(m))).join(', ')}</p>` : ''}
      <label class="check"><input type="checkbox" id="tkForm" ${form ? 'checked' : ''}> Form der letzten 3 Spiele stärker gewichten</label>
    </details>
    <div class="karte"><h3>Aufstellung und Siegchancen</h3>${ergebnis}</div>
    <details class="karte"><summary>So wird gerechnet</summary><p class="klein">
      Grundlage ist die Einzelschnittliste der Liga von kegel-sport.info. Für die Gegner zählt ihr Heimschnitt, für uns der Auswärtsschnitt, jeweils mit dem Gesamtschnitt abgefedert, damit ein einzelnes Spiel nicht zu viel Gewicht hat.
      Wie stark ein Spieler schwankt, wird aus seinem besten und schlechtesten Spiel geschätzt (mindestens 15, höchstens 60 Kegel, Erfahrungswert 29).
      Ein Duell zählt hier nach Gesamtholz; im echten Spiel entscheiden Satzpunkte, das Ergebnis ist also eine Näherung.
      Die beste Aufstellung prüft alle Kombinationen aus dem Kader und wählt die mit der höchsten Siegchance (20.000 simulierte Spiele).
      Fehlerhafte Werte in der Liste (z. B. ein Heimschnitt unter dem schlechtesten Spiel) werden ignoriert.</p></details>
    ${vorstand() ? `<details class="karte"><summary>Liga-Schnittlisten hochladen</summary>
      <p class="klein">PDF „Einzelschnittliste“ von kegel-sport.info, mehrere auf einmal möglich. Die bisherige Liste derselben Liga und Saison wird ersetzt.</p>
      <input type="file" id="tkUpload" accept="application/pdf" multiple></details>` : ''}`);

  const neu = (aenderung) => { Object.assign(tk, aenderung); taktik(); };
  $('#tkSpiel').onchange = e => { S.sub.tk = { spiel: +e.target.value, zettel: [], kader: null, wahl: null, club: null }; taktik(); };
  $('#tkClub')?.addEventListener('change', e => neu({ club: e.target.value, zettel: [], wahl: null }));
  document.querySelectorAll('[data-tkzettel]').forEach(sel => sel.onchange = () => { tk.zettel[+sel.dataset.tkzettel] = sel.value; neu({ wahl: null }); });
  $('#tkZettelLeer')?.addEventListener('click', () => neu({ zettel: [], wahl: null }));
  $('#tkKaderBox')?.addEventListener('toggle', e => { tk.kaderOffen = e.target.open; });
  document.querySelectorAll('[data-tkkader]').forEach(c => c.onchange = () => {
    const id = c.dataset.tkkader;
    neu({ kader: c.checked ? [...tk.kader, id] : tk.kader.filter(x => x !== id), wahl: null, kaderOffen: true });
  });
  $('#tkForm')?.addEventListener('change', e => neu({ form: e.target.checked, wahl: null, kaderOffen: true }));
  document.querySelectorAll('[data-tkpos]').forEach(sel => sel.onchange = () => {
    const i = +sel.dataset.tkpos, w = tk.wahl.slice(), alt = w.indexOf(sel.value);
    if (alt >= 0) w[alt] = w[i];   // war schon aufgestellt: Plätze tauschen
    w[i] = sel.value; neu({ wahl: w });
  });
  $('#tkBeste')?.addEventListener('click', () => neu({ wahl: null }));
  document.querySelectorAll('[data-tkalt]').forEach(b => b.onclick = () => neu({ wahl: beste.alternativen[+b.dataset.tkalt].wahl.map(x => kader[x].id) }));
  $('#tkUebernehmen')?.addEventListener('click', async () => {
    const achtung = tk.wahl.filter(sperre).map(id => `${modelle.get(id).name} ${sperre(id) === 'festgespielt' ? 'ist festgespielt' : 'hat abgesagt'}`);
    if (!confirm(`Aufstellung für ${MANNSCHAFTEN[s.mannschaft]} gegen ${s.gegner} überschreiben?${achtung.length ? `\n\nBitte prüfen: ${achtung.join(', ')}.` : ''}`)) return;
    const ersatz = auf.filter(a => a.spiel_id === s.id && a.position === 7 && !tk.wahl.includes(a.profile_id));
    const notiz = id => auf.find(a => a.spiel_id === s.id && a.profile_id === id)?.notiz ?? '';   // Notizen wie „kommt später“ bleiben
    const zeilen = [...tk.wahl.map((id, i) => ({ spiel_id: s.id, position: i + 1, profile_id: id, notiz: notiz(id) })), ...ersatz.map(a => ({ spiel_id: s.id, position: 7, profile_id: a.profile_id, notiz: a.notiz ?? '' }))];
    if (await inEinemSchritt('aufstellung_speichern', { spiel: s.id, zeilen }, 'aufstellung', 'Aufstellung')) toast('In die Aufstellung übernommen');
  });
  bindePdfFeld('tkUpload');
}

// ---------- Schnittliste, Fehlwurf-Geld, Fahrgeld, Spielberichte ----------
const ladeErgebnisse = () => alleZeilen(() => sb.from('ergebnisse').select('*, spielberichte(heim, mannschaft, spieltag, datum, gegner)').order('id'));
const ladeSaisonTage = () => Promise.all([pruef(sb.from('spielberichte').select('datum')), pruef(sb.from('spiele').select('anpfiff'))]);
async function schnitt() {
  // Der Reiter „Kasse“ nutzt dieselbe Ansicht mit den Geld-Reitern
  const kasse = S.tab === 'kasse';
  // Die Geld-Ansichten aller gibt es nur im Reiter „Kasse“ und nur mit Kassensicht. Ein unbekannter Unterreiter aus der Adresse führt zur Schnittliste
  const BEKANNT = ['liste', 'mehr', 'konto', 'berichte', 'historie', 'fleiss', 'punkte', 'liga', 'einsaetze', 'ergebnisse', 'rekorde', 'tabelle', 'tipp', 'jahr', 'vergleich'];
  const sub = kasse ? (kassenSicht() ? S.sub.kasse ?? 'konto' : 'konto') : BEKANNT.includes(S.sub.schnitt) ? S.sub.schnitt : 'liste';
  // Statistik → Mehr, in drei Gruppen: Unteransicht, Symbol, Titel, Erklärung
  const GRUPPEN = [['Über dich', [['jahr', 'stern', 'Dein Jahr', 'Dein Rückblick und deine Ziele'], ['vergleich', 'leute', 'Vergleich', 'Zwei Spieler nebeneinander']]],
    ['Ranglisten', [['fleiss', 'pokal', 'Die Fleißigsten', 'Meiste Würfe, Trainings und Spiele'], ['punkte', 'medaille', 'Punktesammler', 'Mannschaftspunkte und Satzpunkte'], ['liga', 'balken', 'Liga-Rangliste', 'Alle Spieler der Liga nach Schnitt'], ['rekorde', 'ziel', 'Rekorde der Saison', 'Höchste Ergebnisse, auch unter Spiele']]],
    ['Zum Nachschlagen', [['historie', 'kurve', 'Historie', 'Alle Saisons seit 2018/2019, Bestenliste'], ['einsaetze', 'haken', 'Einsätze und Festspielen', 'Wer darf noch wo spielen?']]]];
  const MEHR = GRUPPEN.flatMap(([, l]) => l).filter(([id]) => id !== 'rekorde');
  const inMehr = MEHR.find(([id]) => id === sub);
  const kopf = kasse ? sub === 'konto' ? seitenkopf('Mein Konto', 'Verein', 'verein') : seitenkopf('Kasse', vorstand() ? 'Vorstand' : 'Verein', vorstand() ? 'vorstand' : 'verein', { vorstand: null }) + reiterHtml('kasse', 'kopfteil')
    : sub === 'berichte' ? seitenkopf('Spielberichte', 'Vorstand', 'vorstand', { vorstand: null })
    : sub === 'tipp' ? seitenkopf('Tippspiel', 'Spiele', 'spiele', { aufst: 'spieltag', spiel: null })
    : sub === 'rekorde' && S.sub.rekordeVon === 'mehr' ? seitenkopf('Rekorde', 'Mehr', 'schnitt', { schnitt: 'mehr' })
    : sub === 'rekorde' ? seitenkopf('Rekorde', 'Ergebnisse', 'schnitt', { schnitt: 'ergebnisse', bericht: null })
    : inMehr ? seitenkopf(inMehr[2], 'Mehr', 'schnitt', { schnitt: 'mehr' })
    : sub === 'liste' && S.sub.spieler ? seitenkopf(esc(schoenerName(S.sub.spieler)), 'Schnittliste', 'schnitt', { schnitt: 'liste', spieler: null })
    : sub === 'tabelle' && S.sub.tabTeil ? seitenkopf({ mehr: 'Heim, auswärts, Form', spiele: 'Spiele der Liga', verlauf: 'Verlauf' }[S.sub.tabTeil], 'Tabelle', 'schnitt', { schnitt: 'tabelle', tabTeil: null }) : '';
  if (sub === 'mehr') return zeigeFuer('schnitt', 'kasse')(GRUPPEN.map(([titel, l]) => ab(titel, l.map(([id, ic, t, u]) => rz(t, { sym: ic, unter: u, ziel: zu('schnitt', { schnitt: id, ...(id === 'rekorde' && { rekordeVon: 'mehr' }) }) })).join(''))).join(''));
  if (sub === 'konto') return zeigeFuer('schnitt', 'kasse')(kopf + await meinKontoHtml());
  if (sub === 'berichte') { zeigeFuer('schnitt', 'kasse')(kopf + '<div id="berichte" class="voll"></div>'); return berichte(); }
  if (sub === 'historie') return historieAnsicht(kopf);
  if (sub === 'fleiss') return fleissAnsicht(kopf);
  if (sub === 'einsaetze') return einsaetzeAnsicht(kopf);
  if (sub === 'ergebnisse' && S.sub.bericht) return berichtSeite(S.sub.bericht);
  // Einzelergebnisse schon anstoßen, statt erst nach der Saisonauswahl
  const ergP = ['fahrgeld', 'tabelle', 'tipp', 'liga'].includes(sub) ? null : ladeErgebnisse();
  ergP?.catch(() => {});
  const [ber, sp0] = await ladeSaisonTage();
  const sw = saisonAuswahl([...ber.map(b => b.datum), ...sp0.map(s => s.anpfiff)]);
  const kopfS = kopf + sw.html;
  const fertig = () => { bindeSaison(schnitt); bindeKasse(sw.saison); };
  if (sub === 'fahrgeld') { await fahrgeldAnsicht(kopfS, sw.saison); fertig(); return; }
  if (sub === 'tabelle') { await tabellenAnsicht(kopfS, sw.saison); fertig(); return; }
  if (sub === 'tipp') { await tippAnsicht(kopfS, sw.saison); fertig(); return; }
  if (sub === 'liga') { await ligaAnsicht(kopfS, sw.saison); fertig(); return; }

  const erg = (await ergP)
    .filter(e => inSaison(e.spielberichte.datum, sw.saison))
    .map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum,
      spieltag: e.spielberichte.spieltag, gegner: e.spielberichte.gegner }));
  const liste = schnittliste(erg, S.mitglieder);
  if (sub === 'jahr') { await deinJahr(kopfS, sw.saison, erg, liste); fertig(); return; }
  if (sub === 'punkte') { punkteAnsicht(kopfS, sw.saison, erg); fertig(); return; }
  const letzter = Math.max(0, ...erg.map(e => e.spieltag));

  if (sub === 'liste' && S.sub.spieler) { spielerAnsicht(kopfS, S.sub.spieler, erg, liste, sw.saison, await ladeHistorie()); fertig(); return; }
  if (sub === 'ergebnisse' || sub === 'rekorde') { await ergebnisAnsicht(kopfS, sw.saison, erg, sub === 'rekorde'); fertig(); return; }
  if (sub === 'vergleich') { vergleichAnsicht(kopfS, erg, liste, await ladeHistorie()); fertig(); return; }

  if (sub === 'liste') {
    const z = (s) => s.spiele ? `<td>${s.spiele}</td><td>${n2(s.volle)}</td><td>${n2(s.abr)}</td><td>${n2(s.fw)}</td><td class="fett">${n2(s.ges)}</td>`
      : `<td>0</td><td colspan="4" class="grau">–</td>`;
    const pfeil = r => r.platzDelta === 'neu' ? '<small class="trend">neu</small>'
      : !r.platzDelta ? '' : `<small class="trend" title="${Math.abs(r.platzDelta)} ${Math.abs(r.platzDelta) === 1 ? 'Platz' : 'Plätze'} ${r.platzDelta > 0 ? 'gestiegen' : 'gefallen'}, vorher ${r.platzVorher}.">${r.platzDelta > 0 ? '▲' : '▼'}${Math.abs(r.platzDelta)}</small>`;
    const alleWerte = S.sub.schnittAlle ??= (() => { try { return localStorage.getItem('skc-schnitt') === 'alle'; } catch { return false; } })();
    const kurz = s => s.spiele ? n2(s.ges) : '–', gross = schriftWahl() !== 'normal';   // bei großer Schrift stehen Heim und Auswärts unter dem Namen
    const ichSL = `${S.ich.nachname} ${S.ich.vorname}`.trim(), zumSpieler = r => zu('schnitt', { schnitt: 'liste', spieler: r.name });
    const listeKurz = () => rangliste(gross ? ['Gesamt'] : ['Heim', 'Ausw.', 'Gesamt'], liste.zeilen.map(r => ({ platz: r.platz, trend: pfeil(r), name: esc(schoenerName(r.name)),
      unter: [r.mannschaft ? MANNSCHAFTEN[r.mannschaft] : '', `${r.gesamt.spiele} ${r.gesamt.spiele === 1 ? 'Spiel' : 'Spiele'}`].filter(Boolean).join(', ') + (gross ? `<br>Heim ${kurz(r.heim)}, auswärts ${kurz(r.auswaerts)}` : ''),
      werte: gross ? [kurz(r.gesamt)] : [kurz(r.heim), kurz(r.auswaerts), kurz(r.gesamt)], ich: r.name === ichSL, ziel: zumSpieler(r) })));
    const listeAlle = () => `<div class="tabelle"><table class="schnitt">
      <thead><tr><th rowspan="2">Pl.</th><th rowspan="2" class="links">Name</th><th rowspan="2">M.</th>
        <th colspan="5" class="gruppe">Heim</th><th colspan="5" class="gruppe">Auswärts</th><th colspan="6" class="gruppe">Gesamt</th></tr>
        <tr>${'<th>Sp.</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th>'.repeat(3)}<th>Vorspr.</th></tr></thead>
      <tbody>${liste.zeilen.map(r => `<tr class="${r.name === ichSL ? 'ich' : ''}"><td>${r.platz}</td><td class="links name"><a href="#" ${zumSpieler(r)}>${esc(r.name)}</a> ${pfeil(r)}</td><td>${r.mannschaft ?? ''}</td>${z(r.heim)}${z(r.auswaerts)}${z(r.gesamt)}
        <td>${r.vorsprung == null ? '' : '+' + n2(r.vorsprung)}</td></tr>`).join('')}</tbody></table></div>`;
    zeigeFuer('schnitt', 'kasse')(kopfS + (liste.zeilen.length ? `${ab('Schnittliste', alleWerte ? listeAlle() : listeKurz(), { rechts: `nach Spieltag ${letzter || '–'}` })}
      ${ab('', `${rz(alleWerte ? 'Kurze Liste zeigen' : 'Volle, Abräumen und Fehlwürfe zeigen', { sym: 'balken', ziel: 'data-schnittalle', pfeil: '' })}${rz('Liste als PDF', { sym: 'laden', ziel: 'id="pdfSchnitt"', pfeil: '' })}
        <p class="fussz">Ausgewechselte Spiele zählen nicht zum Schnitt. ▲ und ▼ zeigen die Plätze seit dem vorigen Spieltag.${alleWerte ? ' „Vorspr.“ ist der Abstand zum nächsten Platz.' : ''}</p>`)}`
      : '<p class="ab leer">Noch keine Spielberichte in dieser Saison.</p>'));
    $('[data-schnittalle]')?.addEventListener('click', () => {
      S.sub.schnittAlle = !alleWerte;
      try { localStorage.setItem('skc-schnitt', S.sub.schnittAlle ? 'alle' : 'kompakt'); } catch { /* ohne Speicher */ }
      schnitt();
    });
    bindePdf('pdfSchnitt', () => pdf({ titel: 'Schnittliste', unter: saisonZeile(sw.saison), rechts: `nach Spieltag ${letzter || '–'}`, quer: true, datei: `Schnittliste_${sw.saison.replace('/', '-')}_${dateiDatum()}.pdf` }, doc => {
      const werte = s => s.spiele ? [s.spiele, pdfZahl(s.volle), pdfZahl(s.abr), pdfZahl(s.fw), pdfZahl(s.ges)] : [0, '', '', '', ''], trend = d => d === 'neu' ? 'neu' : d ? `${d > 0 ? '▲' : '▼'}${Math.abs(d)}` : '';
      const gruppe = [['Spiele', 10.6], ['Volle', 13], ['Abr.', 13], ['Fehlw.', 11.4], ['Schnitt', 13.5]].map(([kopf, breite]) => ({ kopf, breite, rechts: true })), fett = { ...gruppe[4], fett: true };
      const spalten = [{ kopf: 'Platz', breite: 10, rechts: true, grau: true }, { kopf: 'Name', fett: true }, { kopf: '', breite: 8, grau: true, klein: true }, { kopf: 'Mannschaft', breite: 18, grau: true }, ...gruppe, ...gruppe, ...gruppe.slice(0, 4), fett, { kopf: 'Vorsprung', breite: 17, rechts: true, grau: true }];
      tabelle(doc, { groesse: 8.5, seitlich: 1, spalten, koepfe: [['', '', '', '', ...['Heim', 'Auswärts', 'Gesamt'].map(content => ({ content, colSpan: 5 })), ''], spalten.map(x => x.kopf)],
        zeilen: liste.zeilen.map(z => [z.platz, schoenerName(z.name), trend(z.platzDelta), MANNSCHAFTEN[z.mannschaft] ?? '', ...werte(z.heim), ...werte(z.auswaerts), ...werte(z.gesamt), z.vorsprung == null ? '' : `+${pdfZahl(z.vorsprung)}`.replace('+0,00', '0,00')]),
        hinweis: 'Ausgewechselte Spiele zählen nicht zum Schnitt. ▲ und ▼ zeigen die Plätze seit dem vorigen Spieltag. Vorsprung ist der Abstand im Gesamtschnitt zum nächsten Platz.' });
    }));
  } else {
    const status = await ladeKasse(sw.saison, 'fehlwurf');
    const zeilen = liste.zeilen.map(r => ({ name: r.name, fw: r.fw_euro, wechsel: r.fw_wechsel_euro, summe: r.fw_euro + r.fw_wechsel_euro }))
      .filter(r => r.summe > 0).sort((a, b) => b.summe - a.summe);
    const offene = zeilen.map(r => ({ ...r, offen: kasseStand(r.summe, status.get(r.name)).offen })).filter(r => r.offen);
    zeigeFuer('schnitt', 'kasse')(kopfS + (zeilen.length ? `${kasseSumme(zeilen, status, sw.saison, `${zeilen.length} ${zeilen.length === 1 ? 'Mitglied' : 'Mitglieder'}, ${euro(geldRegel(sw.saison).fehlwurf)} je Fehlwurf, auch bei Auswechslungen. Bezahlt wird bei der Generalversammlung.`,
        `${vorstand() && offene.length ? '<button type="button" class="btn" id="fwErinnern">Alle erinnern</button>' : ''}<button type="button" class="btn zweit" id="pdfFw">Als PDF</button>`)}
      ${ab(vorstand() ? 'Wer hat bezahlt?' : 'Beträge', zeilen.map(r => kasseZeile('fehlwurf', r.name, r.summe, status, r.wechsel ? `davon ${euro(r.wechsel)} bei Auswechslung` : '')).join(''))}`
      : '<p class="ab leer">Noch keine Fehlwürfe in dieser Saison.</p>'));
    $('#fwErinnern')?.addEventListener('click', async () => {
      const offen = offene.map(r => ({ ...r, p: S.mitglieder.find(m => m.konto && m.freigegeben && `${m.nachname} ${m.vorname}`.trim() === r.name) }));
      const mit = offen.filter(r => r.p), ohne = offen.filter(r => !r.p);
      if (!mit.length) return toast('Niemand mit offenem Betrag hat ein Konto in der App.', true);
      if (!confirm(`${mit.length} ${mit.length === 1 ? 'Mitglied bekommt' : 'Mitglieder bekommen'} eine Push-Nachricht mit ihrem offenen Betrag (jeder sieht nur seinen eigenen).${ohne.length ? `\n\nOhne Konto, bitte persönlich ansprechen: ${ohne.map(r => r.name).join(', ')}` : ''}\n\nJetzt senden?`)) return;
      const knopf = $('#fwErinnern'); knopf.disabled = true; knopf.textContent = 'Wird gesendet …';
      for (const r of mit) await sendePush(`💶 Fehlwurf-Geld ${sw.saison}`, `Bei dir sind noch ${euro(r.offen)} offen. Bitte ${S.mitglieder.find(m => m.amt === 'kassierer')?.geschlecht === 'w' ? 'bei der Kassiererin' : 'beim Kassierer'} bezahlen. Danke!`, '?tab=kasse&sub=konto', [r.p.id], null, 'fehlwurf');
      knopf.textContent = 'Erinnerung gesendet';
      toast(`Erinnerung an ${mit.length} gesendet`);
    });
    bindePdf('pdfFw', () => pdf({ titel: 'Fehlwurf-Geld', unter: saisonZeile(sw.saison), rechts: `nach Spieltag ${letzter || '–'}`, datei: `Fehlwurf-Geld_${sw.saison.replace('/', '-')}_${dateiDatum()}.pdf` }, doc => {
      const summe = l => l.reduce((a, z) => a + z.summe, 0), ges = summe(zeilen), bez = kasseErledigt(zeilen, status);
      kennzahlen(doc, [[euro(ges), 'zusammen'], [euro(bez), 'bezahlt'], [euro(ges - bez), 'noch offen']]);
      tabelle(doc, { spalten: [{ kopf: 'Name', fett: true }, { kopf: 'Gewertete Spiele', breite: 34, rechts: true }, { kopf: 'Auswechslungen', breite: 34, rechts: true }, { kopf: 'Betrag', breite: 28, rechts: true, fett: true }, { kopf: 'Bezahlt', breite: 32, rechts: true }],
        zeilen: zeilen.map(z => [schoenerName(z.name), euro(z.fw), z.wechsel ? euro(z.wechsel) : '–', euro(z.summe), kassenHaken(status, z.name, z.summe)]),
        fuss: ['Zusammen', euro(zeilen.reduce((a, z) => a + z.fw, 0)), euro(zeilen.reduce((a, z) => a + z.wechsel, 0)), euro(ges), ''],
        hinweis: `${euro(geldRegel(sw.saison).fehlwurf)} je Fehlwurf, auch bei Auswechslungen. Bezahlt wird bei der Generalversammlung am Saisonende.` });
    }));
  }
  fertig();
}

// ----- Mannschaftsergebnisse und Rekorde -----
const ladeBerichte = () => zwischen('ber-alle', ['spielberichte'], () => pruef(sb.from('spielberichte').select('*').order('datum')), 300000);
const ladeBestwerte = () => pruef(sb.from('ergebnisse').select('name, ges, gewertet, spielberichte(datum, spieltag, gegner)').eq('gewertet', true).order('ges', { ascending: false }).limit(5));
async function ergebnisAnsicht(kopf, saison, erg, nurRekorde = false) {
  const alleBerichte = await ladeBerichte();
  const berichte = alleBerichte.filter(b => inSaison(b.datum, saison));
  const ausgang = b => b.tp_wir == null ? spielAusgang(b) : b.tp_wir > b.tp_gegner ? 'S' : b.tp_wir < b.tp_gegner ? 'N' : 'U';
  const zumBericht = b => zu('schnitt', { schnitt: 'ergebnisse', bericht: b.id, berichtVon: null }), mz = (n, e, m) => n ? `${n} ${n === 1 ? e : m}` : '';
  const mannschaften = [1, 2, 3].map(m => {
    const l = berichte.filter(b => b.mannschaft === m).sort((x, y) => x.spieltag - y.spieltag); if (!l.length) return '';
    const mitHolz = l.filter(b => b.holz_wir), z = { S: 0, U: 0, N: 0 }; l.forEach(b => { const w = ausgang(b); if (w) z[w]++; });
    const tp = l.reduce((x, b) => x + (b.tp_wir ?? 0), 0), tpg = l.reduce((x, b) => x + (b.tp_gegner ?? 0), 0), b = l.at(-1);
    return ab(MANNSCHAFTEN[m], `<p class="hinw">${[...[mz(z.S, 'Sieg', 'Siege'), mz(z.U, 'Unentschieden', 'Unentschieden'), mz(z.N, 'Niederlage', 'Niederlagen')].filter(Boolean), mitHolz.length ? `im Schnitt ${Math.round(mitHolz.reduce((x, y) => x + y.holz_wir, 0) / mitHolz.length)} Kegel` : ''].filter(Boolean).join(', ')}</p>
      <div class="streifen">${l.map(x => { const e = x.mp_wir == null ? '–' : `${zahl1(x.mp_wir)}:${zahl1(x.mp_gegner)}`; return `<button type="button" ${zumBericht(x)} aria-label="Spieltag ${x.spieltag} ${x.heim ? 'gegen' : 'bei'} ${esc(x.gegner)}, ${e} ${ERG_WORT[ausgang(x)] ?? ''}"><b class="${ausgang(x)}">${e}</b><small>${x.spieltag}</small></button>`; }).join('')}</div>
      ${rz(wieder(b.gegner), { links: gegnerBild(b.gegner, 40, 'l'), unter: `Zuletzt ${b.heim ? 'daheim' : 'auswärts'}${b.holz_wir ? `, ${b.holz_wir}${b.holz_gegner ? ` zu ${b.holz_gegner}` : ''} Kegel` : ''}${b.hinweis ? `, ${esc(b.hinweis)}` : ''}`, rechts: ergZahl(b), ziel: zumBericht(b) })}`,
      { rechts: `${tp}:${tpg} Punkte` });
  }).join('');

  // Rekorde
  const gew = erg.filter(e => e.gewertet);
  const top = (arr, f, n = 3, asc = false) => arr.slice().sort((a, b) => asc ? f(a) - f(b) : f(b) - f(a)).slice(0, n);
  const platz = (i, titel, unter, wert) => `<div class="rz"><span class="lnr">${i + 1}</span><span class="t"><b>${titel}</b><small>${unter}</small></span><b class="wert">${wert}</b></div>`;
  const zeile = (e, wert, i) => platz(i, esc(schoenerName(e.name)), `Spieltag ${e.spieltag}${e.gegner ? `, ${esc(e.gegner)}` : ''}`, wert);
  const alleErg = (await ladeBestwerte())
    .map(e => ({ ...e, spieltag: e.spielberichte.spieltag, gegner: e.spielberichte.gegner, datum: e.spielberichte.datum }));
  const besteMannschaft = top(berichte.filter(b => b.holz_wir), b => b.holz_wir, 3);
  const letzterST = Math.max(0, ...gew.map(e => e.spieltag));
  const desTages = letzterST ? top(gew.filter(e => e.spieltag === letzterST), e => e.ges, 1)[0] : null;
  const sdt = desTages ? rz(esc(schoenerName(desTages.name)), { sym: 'stern', unter: `Spieler des Spieltags ${letzterST}`, rechts: `<b class="wert">${desTages.ges}</b>`, ziel: zu('schnitt', { schnitt: 'liste', spieler: desTages.name }) }) : '';
  const fehltGegner = vorstand() && berichte.some(b => b.holz_gegner == null && !b.hinweis);
  // Je Auswahl ein Block (0 = Gesamt, 1–3 = Mannschaft), der Umschalter blendet nur um
  const rekordTeams = [0, ...[1, 2, 3].filter(m => gew.some(e => e.mannschaft === m))];
  const rekordWahl = rekordTeams.includes(S.sub.rekM) ? S.sub.rekM : 0;
  const rekordBlock = m => {
    const l = m ? gew.filter(e => e.mannschaft === m) : gew;
    const mb = m ? top(berichte.filter(b => b.mannschaft === m && b.holz_wir), b => b.holz_wir) : besteMannschaft;
    return `<div class="voll" data-rekblock="${m}" ${m === rekordWahl ? '' : 'hidden'}>
      ${ab('Höchstes Einzelergebnis', top(l, e => e.ges).map((e, i) => zeile(e, e.ges, i)).join(''))}
      ${ab('Bestes Abräumen', top(l, e => e.abr).map((e, i) => zeile(e, e.abr, i)).join(''))}
      ${ab('Wenigste Fehlwürfe', top(l, e => e.fw, 3, true).map((e, i) => zeile(e, e.fw, i)).join(''))}
      ${mb.length ? ab('Bestes Mannschaftsergebnis', mb.map((b, i) => platz(i, m ? wieder(b.gegner) : MANNSCHAFTEN[b.mannschaft], `Spieltag ${b.spieltag}${m ? '' : `, ${esc(b.gegner)}`}`, b.holz_wir)).join('')) : ''}
      ${!m && alleErg.length ? ab('Vereinsrekord, alle Saisons', alleErg.slice(0, 3).map((e, i) => platz(i, esc(schoenerName(e.name)), `${new Date(e.datum).toLocaleDateString('de-DE')}, ${esc(e.gegner)}`, e.ges)).join('')) : ''}
    </div>`;
  };
  const rekorde = () => `<div class="umschalter">${rekordTeams.map(m => `<button type="button" data-rekm="${m}" class="${m === rekordWahl ? 'an' : ''}">${m ? MANNSCHAFTEN[m] : 'Gesamt'}</button>`).join('')}</div>${rekordTeams.map(rekordBlock).join('')}`;
  zeigeFuer('schnitt', 'kasse')(kopf + (nurRekorde ? gew.length ? rekorde() : '<p class="ab leer">Noch keine Ergebnisse in dieser Saison.</p>' : berichte.length ? `<p class="einl">Blau ist gewonnen, dunkelgrau verloren. Antippen zeigt die Einzelergebnisse.</p>${mannschaften}
    ${ab('', `${sdt}${gew.length ? rz('Rekorde der Saison', { sym: 'pokal', ziel: zu('schnitt', { schnitt: 'rekorde', rekordeVon: null }) }) : ''}`)}
    ${fehltGegner ? '<p class="ab fussz">Bei einigen älteren Spielen fehlt das Gegnerergebnis. Lade diese Spielberichte unter Verein → Vorstand noch einmal hoch.</p>' : ''}`
    : '<p class="ab leer">Noch keine Spielberichte in dieser Saison.</p>'));
  document.querySelectorAll('[data-rekm]').forEach(k => k.onclick = () => {
    S.sub.rekM = +k.dataset.rekm;
    document.querySelectorAll('[data-rekm]').forEach(x => x.classList.toggle('an', x === k));
    document.querySelectorAll('[data-rekblock]').forEach(x => { x.hidden = +x.dataset.rekblock !== S.sub.rekM; });
  });
}

// ----- Einzelergebnisse eines gespielten Spiels -----
async function berichtSeite(id) {
  const [b, erg] = await Promise.all([pruef(sb.from('spielberichte').select('*').eq('id', id).maybeSingle()), pruef(sb.from('ergebnisse').select('*').eq('bericht_id', id))]);
  const vomSpieltag = S.sub.berichtVon === 'spiele', zur = vomSpieltag ? ['Spiele', 'spiele', { aufst: 'spieltag', spiel: null }] : ['Ergebnisse', 'schnitt', { schnitt: 'ergebnisse', bericht: null }];
  if (!b) return zeigeFuer('schnitt', 'kasse')(`${seitenkopf('', ...zur)}<p class="ab leer">Diesen Spielbericht gibt es nicht mehr.</p>`);
  const spiel = b.heim ? (await ladeSpiele()).spiele.find(s => s.heim && s.mannschaft === b.mannschaft && s.spieltag === b.spieltag && s.anpfiff && inSaison(s.anpfiff, saisonVon(b.datum))) : null, wuerfe = await spielHaenger(spiel) + await spielPdfKarte(spiel) + await spielWuerfe(spiel?.id);
  const ich = `${S.ich.nachname} ${S.ich.vorname}`.trim(), l = erg.slice().sort((x, y) => y.gewertet - x.gewertet || y.ges - x.ges), w = spielAusgang(b), heute = saisonVon(b.datum) === saisonVon();
  const wir = `<span class="ps"><img class="rund" src="icons/icon-192.png" alt="" width="60" height="60"><b>Nordrach<br>${MANNSCHAFTEN[b.mannschaft] ?? ''}</b></span>`, sie = `<span class="ps">${gegnerBild(b.gegner, 60) || '<i class="ohnebild"></i>'}<b>${wieder(b.gegner)}</b></span>`;
  const diff = b.holz_wir && b.holz_gegner ? b.holz_wir - b.holz_gegner : null, besteId = l.find(e => e.gewertet)?.id, meins = l.find(e => e.name === ich && e.ges);
  // Kurve aus dem Protokoll, das spielPdfKarte gerade geladen hat. Weicht das Ende vom Spielbericht ab, wurde an den Tafeln etwas falsch gelesen: dann steht es dabei
  const kurve = spielverlauf(S.protokoll?.teams), verlauf = kurve ? ab('Spielverlauf', `<div class="polster">${verlaufHtml(kurve)}</div><p class="hinw">${verlaufText(kurve)}${diff != null && diff !== kurve.at(-1) ? ` Von den Anzeigetafeln gelesen, laut Spielbericht waren es am Ende ${diff > 0 ? '+' : ''}${diff}.` : ''}</p>`, { rechts: 'Kegel nach jedem Satz' }) : '';
  zeigeFuer('schnitt', 'kasse')(`${seitenkopf('', ...zur)}
    <div class="kopfteil paarfeld"><div class="paarung">${b.heim ? wir : sie}<span class="pm"><b>${b.mp_wir == null ? '–' : `${zahl1(b.mp_wir)}:${zahl1(b.mp_gegner)}`}</b><small>${ERG_WORT[w] ?? ''}</small></span>${b.heim ? sie : wir}</div>
      <div class="pfakten"><span><b>${b.holz_wir ?? '–'}</b><small>Kegel Nordrach</small></span><span><b>${b.holz_gegner ?? '–'}</b><small>Kegel Gegner</small></span>${diff == null ? '' : `<span><b>${diff > 0 ? '+' : ''}${diff}</b><small>Unterschied</small></span>`}</div></div>
    ${b.hinweis ? `<p class="ab hinweisz">${symbol('info')}${esc(b.hinweis)}</p>` : ''}
    ${verlauf}
    ${l.length ? ab('Einzelergebnisse', l.map(e => `<button type="button" class="rz ez ${e.name === ich ? 'ich' : ''}" ${zu('schnitt', { schnitt: 'liste', spieler: e.name })}><span class="t"><b>${esc(schoenerName(e.name))}</b><small>Volle ${e.volle}, Abräumen ${e.abr}, Fehlwürfe ${e.fw}${e.gewertet ? '' : ', Wechsel'}</small></span>${e.id === besteId ? symbol('stern', 'o') : ''}<b class="wert">${e.ges}</b></button>`).join(''),
      { rechts: `Spieltag ${b.spieltag}, ${tagMonat(isoTag(b.datum))}${heute ? '' : ` ${b.datum.slice(0, 4)}`}` }) : '<p class="ab leer">Zu diesem Spiel gibt es keine Einzelergebnisse.</p>'}
    ${meins ? `<div class="knopfleiste"><button type="button" class="btn voll" id="ergTeilen">${symbol('senden')} Mein Ergebnis als Bild teilen</button></div>` : ''}
    ${wuerfe}`);
  bindeWuerfe();
  $('#ergTeilen')?.addEventListener('click', ev => bildTeilen(ev.currentTarget, `Ergebnis_Spieltag_${b.spieltag}.png`, {
    name: name(S.ich), unter: `SKC Nordrach, ${b.spieltag}. Spieltag`, titel: 'Mein Ergebnis', rechts: `${tagMonat(isoTag(b.datum))} ${b.datum.slice(0, 4)}`, gross: String(meins.ges), grossText: meins.gewertet ? 'Kegel' : 'Kegel, mit Auswechslung',
    werte: [[meins.volle ?? '–', 'Volle'], [meins.abr ?? '–', 'Abräumen'], [meins.fw ?? '–', 'Fehlwürfe']],
    spiel: { wir: `Nordrach\nMannschaft ${b.mannschaft}`, sie: b.gegner ?? '', logo: gegnerLogo(b.gegner), stand: b.mp_wir == null ? '–' : `${zahl1(b.mp_wir)}:${zahl1(b.mp_gegner)}`, wort: ERG_WORT[w] ?? '' } }));
}
// ----- Ergebnis als Bild: erst ansehen, dann teilen. Das Bild entsteht im Handy (js/teilbild.js) -----
async function bildTeilen(knopf, datei, daten) {
  knopf.disabled = true;
  let blob; try { blob = await teilBild(daten); } catch (e) { return toast(e.message, true); } finally { knopf.disabled = false; }
  const file = new File([blob], datei, { type: 'image/png' }), url = URL.createObjectURL(blob), kann = !!navigator.canShare?.({ files: [file] });
  const el = document.createElement('div'); el.className = 'einfuehrung teilen'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Bild teilen');
  el.innerHTML = `<div class="einf-karte"><img src="${url}" alt="Vorschau: ${esc(daten.titel)}, ${esc(daten.gross)} ${esc(daten.grossText)}" width="1080" height="1350">
    <button type="button" class="btn voll" data-teil>${symbol(kann ? 'senden' : 'laden')} ${kann ? 'Teilen' : 'Bild speichern'}</button>
    <div class="knopfzeile">${kann ? '<button type="button" class="btn zweit" data-sichern>Speichern</button>' : ''}<button type="button" class="btn zweit" data-zu-bild>Schließen</button></div></div>`;
  history.pushState(history.state, '');   // eigener Schritt, damit die Zurück-Taste nur das Bild schließt
  bildOffen = () => { bildOffen = null; el.remove(); URL.revokeObjectURL(url); removeEventListener('keydown', taste); knopf.focus({ preventScroll: true }); };
  const zumachen = () => { if (bildOffen) history.back(); };
  const taste = e => { if (e.key === 'Escape') zumachen(); };
  const sichern = () => { Object.assign(document.createElement('a'), { href: url, download: datei }).click(); toast('Bild gespeichert'); };
  el.onclick = e => { if (e.target === el) zumachen(); };
  el.querySelector('[data-zu-bild]').onclick = zumachen; el.querySelector('[data-sichern]')?.addEventListener('click', sichern);
  el.querySelector('[data-teil]').onclick = async () => {
    if (!kann) return sichern();
    try { await navigator.share({ files: [file] }); zumachen(); } catch (e) { if (e.name !== 'AbortError') toast('Teilen hat nicht geklappt. Über „Speichern“ liegt das Bild auf deinem Handy.', true); }
  };
  addEventListener('keydown', taste);
  document.body.appendChild(el); el.querySelector('[data-teil]').focus();
}

// ----- Liga-Tabellen (PDF vom Verband, vom Vorstand hochgeladen) -----
const LIGA_ZU_MANNSCHAFT = Object.fromEntries(Object.entries(LIGA_VON).map(([m, l]) => [l, +m]));
const istWir = team => /SKC Nordrach/i.test(team ?? '');

const ladeTabellen = saison => pruef(sb.from('liga_tabellen').select('*').eq('saison', saison).order('spieltag', { ascending: false }));
const ladeVerlauf = m => Promise.all([
  pruef(sb.from('liga_tabellen').select('saison, spieltag, tabelle:daten->tabelle').eq('mannschaft', m)),
  pruef(sb.from('spielberichte').select('datum, spieltag, holz_wir').eq('mannschaft', m)),
]);
async function tabellenAnsicht(kopf, saison) {
  const alle = await ladeTabellen(saison);
  const mannschaften = [1, 2, 3].filter(m => alle.some(t => t.mannschaft === m));
  const m = mannschaften.includes(S.sub.tabM) ? S.sub.tabM : mannschaften[0]; S.sub.tabM = m ?? null;
  const stande = alle.filter(t => t.mannschaft === m);
  const t = stande.find(x => x.spieltag === S.sub.tabST) ?? stande[0];
  const ansicht = S.sub.tabSicht ?? 'gesamt';
  const d = t?.daten;
  const vz = x => x == null ? '' : (x > 0 ? '+' : '') + zahl1(x);
  // Saisonverlauf: Platz und Kegel je Spieltag, auf Wunsch mit den Vorjahren
  const [vlTab, vlBer] = m ? await ladeVerlauf(m) : [[], []];
  // Platzverlauf unserer Mannschaft aus allen hochgeladenen Ständen
  // Formkurve (letzte 5 Spiele) aus allen hochgeladenen Ständen bis zum angezeigten Spieltag
  const bisher = t ? stande.filter(x => x.spieltag <= t.spieltag).slice().reverse() : [];
  const form = team => {
    const gesehen = new Set(), l = [];
    for (const x of bisher) for (const b of x.daten.begegnungen ?? []) {
      if (!b.mp || (b.heim !== team && b.gast !== team)) continue;
      const k = b.heim + '|' + b.gast; if (gesehen.has(k)) continue; gesehen.add(k);
      const [h, g] = b.mp.split(':').map(v => parseFloat(v.replace(',', '.')));
      const w = b.heim === team ? h - g : g - h;
      l.push({ a: w > 0 ? 'S' : w < 0 ? 'N' : 'U', txt: `${b.heim} – ${b.gast} ${b.mp}` });
    }
    return l.slice(-5);
  };
  const vorher = t ? stande.find(x => x.spieltag < t.spieltag) : null;
  const platzPfeil = r => {
    const alt = vorher?.daten.tabelle.find(x => x.team === r.team)?.pl;
    if (!alt || alt === r.pl) return '';
    return `<small class="trend" title="vorher ${alt}.">${alt > r.pl ? '▲' : '▼'}${Math.abs(alt - r.pl)}</small>`;
  };
  const mitForm = d?.tabelle.some(r => form(r.team).length), teil = S.sub.tabTeil;
  const formHtml = team => `<span class="form">${form(team).map(f => `<i class="${f.a}" title="${esc(f.txt)}"></i>`).join('')}</span>`;
  const standwahl = d ? stande.length > 1 ? `<label class="wahltext">nach Spieltag ${t.spieltag}${symbol('rechts')}<select id="tabST" aria-label="Stand wählen">${stande.map(x => `<option value="${x.spieltag}" ${x === t ? 'selected' : ''}>nach Spieltag ${x.spieltag}</option>`).join('')}</select></label>` : `nach Spieltag ${t.spieltag}` : '';
  const einfach = () => `<div class="lt"><div class="ltk"><span></span><span></span><span>Mannschaft</span><span>Punkte</span><span>Kegel</span></div>${d.tabelle.map(r => { const w = r.gesamt ?? {}; return `<div class="ltz ${istWir(r.team) ? 'wir' : ''}"><b class="pl">${r.pl}</b><span class="tr">${platzPfeil(r)}</span><span class="tn">${wieder(r.team)}</span><b>${esc(w.tp ?? '')}</b><span>${w.kegel ?? ''}</span></div>`; }).join('')}</div>`;
  const genau = () => `<div class="umschalter">${[['gesamt', 'Gesamt'], ['heim', 'Heim'], ['ausw', 'Auswärts']].map(([id, txt]) => `<button type="button" data-tabsicht="${id}" class="${ansicht === id ? 'an' : ''}">${txt}</button>`).join('')}</div>
    ${ab(esc(d.liga), `<div class="tabelle"><table class="ligatab">
      <thead><tr><th>Pl.</th><th class="links">Mannschaft</th><th>Sp.</th><th>Pkt.</th>${mitForm ? '<th class="links">Form</th>' : ''}<th>MP</th><th>Kegel</th></tr></thead>
      <tbody>${d.tabelle.map(r => { const w = r[ansicht] ?? {}; return `<tr class="${istWir(r.team) ? 'ich' : ''}"><td>${r.pl}</td><td class="links name">${wieder(r.team)}</td>
        <td>${w.sp ?? ''}</td><td class="fett">${esc(w.tp ?? '')}</td>${mitForm ? `<td class="links">${formHtml(r.team)}</td>` : ''}<td title="MP-Differenz ${vz(w.diff)}">${w.mp == null ? '' : zahl1(w.mp)}</td><td>${w.kegel ?? ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="fussz">${mitForm ? '<span class="form"><i class="S"></i></span>Sieg, <span class="form"><i class="U"></i></span>unentschieden, <span class="form"><i class="N"></i></span>Niederlage, das neueste Spiel steht rechts. ' : ''}MP sind die Mannschaftspunkte, Kegel der Schnitt je Spiel.</p>`, { rechts: standwahl })}`;
  const spiel = (b, mitErg) => `<div class="rz ${istWir(b.heim) || istWir(b.gast) ? 'wir' : ''}"><span class="t"><b>${wieder(b.heim)}</b><b>${wieder(b.gast)}</b>${b.ort ? `<small>${esc(b.ort)}${b.hinweis ? `, ${esc(b.hinweis)}` : ''}</small>` : ''}</span>
    <span class="rechtsz">${mitErg ? (b.mp ? `<b class="wert">${esc(b.mp)}</b><small>${esc(b.kegel)}</small>` : `<small>${esc(b.status || 'offen')}</small>`) : `<small>${esc(b.datum)}</small>`}</span></div>`;
  const mit = x => zu('schnitt', { schnitt: 'tabelle', tabTeil: x });
  zeigeFuer('schnitt', 'kasse')(kopf + `
    ${mannschaften.length > 1 ? `<div class="umschalter">${mannschaften.map(x => `<button type="button" data-tabm="${x}" class="${x === m ? 'an' : ''}" aria-pressed="${x === m}">${MANNSCHAFTEN[x]}</button>`).join('')}</div>` : ''}
    ${!d ? '<p class="ab leer">Für diese Saison ist noch keine Tabelle hochgeladen.</p>'
      : teil === 'mehr' ? genau()
      : teil === 'spiele' ? `${ab(`Spieltag ${d.spieltag}`, d.begegnungen.map(b => spiel(b, true)).join('') || '<p class="leerz">Keine Ergebnisse in der Tabelle.</p>', { rechts: standwahl })}${d.naechster.length ? ab('Nächster Spieltag', d.naechster.map(b => spiel(b, false)).join('')) : ''}`
      : teil === 'verlauf' ? saisonVerlaufKarte(saison, vlTab, vlBer)
      : `${ab(esc(d.liga), einfach(), { rechts: standwahl })}
      ${ab('', `${rz(mitForm ? 'Heim, auswärts und Form' : 'Heim und auswärts', { ziel: mit('mehr') })}${rz('Alle Spiele der Liga', { unter: `Ergebnisse Spieltag ${d.spieltag}${d.naechster.length ? `, Vorschau Spieltag ${d.spieltag + 1}` : ''}`, ziel: mit('spiele') })}${rz('Verlauf unserer Mannschaft', { unter: 'Platz und Kegel je Spieltag', ziel: mit('verlauf') })}
        <p class="fussz">Kegel ist der Schnitt je Spiel.${vorher ? ` ▲ und ▼ zeigen die Plätze seit Spieltag ${vorher.spieltag}.` : ''} Quelle: Verbandstabelle vom ${esc(t.stand)}.</p>`)}`}
    ${vorstand() && !teil ? `<details class="karte"><summary>Tabellen aktualisieren</summary>
      <p class="klein">Das PDF „Tabelle“ von kegel-sport.info hochladen, mehrere Ligen auf einmal sind möglich. Ein Stand vom gleichen Spieltag wird ersetzt.</p>
      ${pdfFeld('tabUpload')}
      ${t ? `<button type="button" class="link rot" id="tabWeg">Angezeigten Stand löschen</button>` : ''}</details>` : ''}`);
  document.querySelectorAll('[data-tabm]').forEach(b => b.onclick = () => { S.sub.tabM = +b.dataset.tabm; S.sub.tabST = null; schnitt(); });
  document.querySelectorAll('[data-tabsicht]').forEach(b => b.onclick = () => { S.sub.tabSicht = b.dataset.tabsicht; schnitt(); });
  $('#vlVorjahre')?.addEventListener('change', e => { S.sub.vlVorjahre = e.target.checked; schnitt(); });
  $('#tabST')?.addEventListener('change', e => { S.sub.tabST = +e.target.value; schnitt(); });
  $('#tabWeg')?.addEventListener('click', async () => {
    if (!confirm(`Stand nach Spieltag ${t.spieltag} löschen?`)) return;
    await pruef(sb.from('liga_tabellen').delete().eq('saison', t.saison).eq('liga', t.liga).eq('spieltag', t.spieltag), 'Gelöscht');
    S.sub.tabST = null; schnitt();
  });
  bindePdfFeld('tabUpload');
}

// ----- Tippspiel: Mannschaftspunkte unserer Spiele tippen -----
const maxMP = m => m === 3 ? 6 : 8;   // Mixed 2 spielt 4er (6 MP), sonst 6er (8 MP)
// Getippt wird nur das jeweilige Wochenende: alle offenen Spiele aus der Woche (Mo–So) des nächsten Spiels
function tippWochenende(offen) {
  if (!offen.length) return [];
  const mo = new Date(offen[0].anpfiff); mo.setHours(0, 0, 0, 0); mo.setDate(mo.getDate() - (mo.getDay() + 6) % 7);
  const so = new Date(mo); so.setDate(so.getDate() + 7);
  return offen.filter(s => new Date(s.anpfiff) < so);
}
const mp = x => zahl1(+x);
// Rangliste: Punkte, dann genaue Tipps; wer in beidem gleich ist, teilt sich den Platz
function tippRang(stand) {
  const rang = [...stand].sort((a, b) => b.p - a.p || b.exakt - a.exakt);
  rang.forEach((z, i) => { z.pl = i && rang[i - 1].p === z.p && rang[i - 1].exakt === z.exakt ? rang[i - 1].pl : i + 1; });
  return rang;
}
async function tippAnsicht(kopf, saison) {
  const [spAlle, tipps, berichte] = await Promise.all([
    pruef(sb.from('spiele').select('*').order('anpfiff')),
    alleZeilen(() => sb.from('tipps').select('*').order('spiel_id').order('profile_id')),
    pruef(sb.from('spielberichte').select('mannschaft, spieltag, datum, mp_wir, mp_gegner')),
  ]);
  const jetzt = Date.now();
  const sp = spAlle.filter(s => s.anpfiff && inSaison(s.anpfiff, saison));
  const ergebnis = s => berichte.find(b => b.mannschaft === s.mannschaft && b.spieltag === s.spieltag && inSaison(b.datum, saison) && b.mp_wir != null && b.mp_gegner != null);
  const punkte = (t, e) => !e ? null : (+t.wir === +e.mp_wir && +t.gegner === +e.mp_gegner) ? 3
    : Math.sign(t.wir - t.gegner) === Math.sign(e.mp_wir - e.mp_gegner) ? 1 : 0;
  // Rangliste
  const stand = new Map();
  for (const s of sp) {
    const e = ergebnis(s); if (!e) continue;
    for (const t of tipps.filter(x => x.spiel_id === s.id)) {
      const z = stand.get(t.profile_id) ?? { id: t.profile_id, p: 0, exakt: 0, n: 0 };
      const p = punkte(t, e); z.p += p; z.n++; if (p === 3) z.exakt++; stand.set(t.profile_id, z);
    }
  }
  const rang = tippRang(stand.values());
  const meine = new Map(tipps.filter(t => t.profile_id === S.ich.id).map(t => [t.spiel_id, t]));
  const offen = sp.filter(s => new Date(s.anpfiff) > jetzt);
  const zeigen = tippWochenende(offen);
  const vergangen = sp.filter(s => new Date(s.anpfiff) <= jetzt).reverse();
  const letzterTag = vergangen[0] ? vergangen.filter(s => s.spieltag === vergangen[0].spieltag) : [];
  const sieger = [...S.sieger.entries()].flatMap(([id, l]) => l.map(sa => ({ id, sa }))).sort((a, b) => b.sa.localeCompare(a.sa));
  // Immer Heim links, Gast rechts – wie in Spielplan und Tabelle
  const gegnerTxt = s => s.heim ? `<strong>SKC Nordrach</strong> – ${esc(s.gegner)}` : `${esc(s.gegner)} – <strong>SKC Nordrach</strong>`;
  const hg = (s, wir, gegner) => s.heim ? `${mp(wir)}:${mp(gegner)}` : `${mp(gegner)}:${mp(wir)}`;
  const feld = (s, seite, t, m) => { const wir = seite === 'w';
    return `<label class="tippfeld"><input type="number" inputmode="decimal" step="0.5" min="0" max="${m}" name="${seite}${s.id}" data-max="${m}" data-paar="${wir ? 'g' : 'w'}${s.id}" value="${t ? +(wir ? t.wir : t.gegner) : ''}"><span>${wir ? 'Nordrach' : 'Gegner'}</span></label>`; };
  zeigeFuer('schnitt', 'kasse')(kopf + `
    ${zeigen.length ? `<form class="karte" id="tippForm"><h3>Deine Tipps fürs Wochenende</h3>
      ${zeigen.map(s => { const t = meine.get(s.id), m = maxMP(s.mannschaft); return `<div class="tippzeile">
        <div class="tippinfo"><small>${MANNSCHAFTEN[s.mannschaft]}, ${wochentag(s.anpfiff)} ${fZeit(s.anpfiff)}</small><span>${gegnerTxt(s)}</span></div>
        <div class="tippfelder">${feld(s, s.heim ? 'w' : 'g', t, m)}<b>:</b>${feld(s, s.heim ? 'g' : 'w', t, m)}</div></div>`; }).join('')}
      <button class="btn voll">Tipps speichern</button>
      <details class="hilfe"><summary>So wird getippt und gezählt</summary><p class="klein">Getippt werden die Mannschaftspunkte (MP) unserer Spiele: 8 bei Männer 1 und Mixed 1, 6 bei Mixed 2. Links steht immer die Heimmannschaft. Tippst du die eine Zahl, ergänzt sich die andere. Das genaue Ergebnis gibt 3 Punkte, die richtige Tendenz 1 Punkt. Tippschluss ist Spielbeginn, ab dann siehst du die Tipps der anderen. Getippt wird immer nur das nächste Wochenende. Wer am Saisonende vorne liegt, bekommt den 🏆 dauerhaft an seinen Namen.</p></details></form>`
      : `<p class="leer">${sp.length ? 'Für diese Saison stehen keine Spiele mehr an.' : 'Noch kein Spielplan für diese Saison.'}</p>`}
    ${ab('Rangliste', rang.length ? rangliste(['Exakt', 'Punkte'], rang.map(z => ({ platz: z.pl, name: nameP(z.id), unter: `${z.n} ${z.n === 1 ? 'Tipp' : 'Tipps'}`, werte: [z.exakt, z.p], ich: z.id === S.ich.id })))
      : '<p class="leerz">Noch keine gewerteten Tipps. Die Rangliste füllt sich mit den ersten Spielberichten.</p>', { rechts: `Saison ${saison.replace('/20', '/')}` })}
    ${letzterTag.length ? `<details class="karte"><summary>Alle Tipps vom ${letzterTag[0].spieltag}. Spieltag</summary>
      ${letzterTag.map(s => { const e = ergebnis(s), alle = tipps.filter(t => t.spiel_id === s.id);
        return `<h4 class="tipph">${teamBadge(s.mannschaft)} ${gegnerTxt(s)} ${e ? `<strong>${hg(s, e.mp_wir, e.mp_gegner)}</strong>` : '<span class="klein grau">Ergebnis fehlt</span>'}</h4>
        ${alle.length ? `<ul class="tippliste">${alle.map(t => { const p = punkte(t, e); return `<li><span>${nameP(t.profile_id)}</span><span>${hg(s, t.wir, t.gegner)}${p != null ? ` <span class="badge ${p === 3 ? 'gruen' : p ? 'orange' : 'grau'}">${p} P.</span>` : ''}</span></li>`; }).join('')}</ul>` : '<p class="klein grau">Keine Tipps.</p>'}`; }).join('')}</details>` : ''}
    ${vergangen.some(s => meine.has(s.id)) ? `<details class="karte"><summary>Deine bisherigen Tipps</summary><ul class="tippliste">
      ${vergangen.filter(s => meine.has(s.id)).map(s => { const t = meine.get(s.id), e = ergebnis(s), p = punkte(t, e);
        return `<li><span>${teamBadge(s.mannschaft)} ${gegnerTxt(s)}<br><span class="klein grau">Spieltag ${s.spieltag}, Tipp ${hg(s, t.wir, t.gegner)}${e ? `, Ergebnis ${hg(s, e.mp_wir, e.mp_gegner)}` : ''}</span></span>
        <span>${p != null ? `<span class="badge ${p === 3 ? 'gruen' : p ? 'orange' : 'grau'}">${p} P.</span>` : '<span class="klein grau">offen</span>'}</span></li>`; }).join('')}</ul></details>` : ''}
    ${sieger.length ? `<div class="karte"><h3>🏆 Tippspiel-Sieger</h3><ul class="tippliste">${sieger.map(x => `<li><span>${x.sa}</span><strong>${esc(name(person(x.id)))}</strong></li>`).join('')}</ul></div>` : ''}`);
  // Die zweite Zahl ergänzt sich auf die Gesamtpunkte
  document.querySelectorAll('.tippfelder input').forEach(i => i.oninput = () => {
    const anderes = document.querySelector(`[name="${i.dataset.paar}"]`), m = +i.dataset.max, v = parseFloat(i.value.replace(',', '.'));
    if (i.value !== '' && v >= 0 && v <= m) anderes.value = m - v; else if (i.value === '') anderes.value = '';
  });
  $('#tippForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const f = formDaten(e.target), zeilen = [];
    for (const s of zeigen) {
      if (f['w' + s.id] === '' || f['g' + s.id] === '') continue;
      const wir = +f['w' + s.id], gegner = +f['g' + s.id], m = maxMP(s.mannschaft);
      if (wir + gegner !== m || wir * 2 % 1 || gegner * 2 % 1) return toast(`${MANNSCHAFTEN[s.mannschaft]} ${s.gegner}: Zusammen müssen es ${m} MP sein (halbe Punkte erlaubt).`, true);
      if (new Date(s.anpfiff) <= Date.now()) continue;
      zeilen.push({ spiel_id: s.id, profile_id: S.ich.id, wir, gegner, geaendert: new Date().toISOString() });
    }
    if (!zeilen.length) return toast('Kein Tipp eingetragen.', true);
    await pruef(sb.from('tipps').upsert(zeilen, { onConflict: 'spiel_id,profile_id' }), zeilen.length === 1 ? 'Tipp gespeichert' : `${zeilen.length} Tipps gespeichert`);
    schnitt();
  });
}

// ----- Bezahlt-Haken -----
async function ladeKasse(saison, art) {
  const l = await pruef(sb.from('kasse_status').select('*').eq('saison', saison).eq('art', art));
  return new Map(l.map(x => [x.name, x]));
}
const kasseErledigt = (zeilen, status) => zeilen.reduce((x, r) => x + kasseStand(r.summe, status.get(r.name)).erledigt, 0);
const kasseAm = k => new Date(k.erledigt_am).toLocaleDateString('de-DE');
// Großer offener Betrag, Erklärung und Knöpfe
function kasseSumme(zeilen, status, saison, text, knoepfe) {
  const ges = zeilen.reduce((x, r) => x + r.summe, 0), bezahlt = kasseErledigt(zeilen, status);
  return `<section class="ab summe"><p>Noch offen in der Saison ${saison.replace('/20', '/')}</p><b class="gross">${euro(ges - bezahlt)}</b><p>${bezahlt ? `${euro(bezahlt)} von ${euro(ges)} sind erledigt. ` : ''}${text}</p>
    <div class="zweik">${knoepfe}</div></section>`;
}
// Eine Person mit Betrag; Amtsträger mit Verwaltungsrechten haken ab, Kassenprüfer sehen nur den Stand
function kasseZeile(art, nm, betrag, status, unter = '') {
  const k = status.get(nm), { erledigt, offen } = kasseStand(betrag, k), fertig = k && !offen;
  const klein = [unter, fertig ? `erledigt am ${kasseAm(k)}` : k ? `${euro(erledigt)} von ${euro(betrag)} erledigt am ${kasseAm(k)}, der Rest kam danach dazu` : ''].filter(Boolean).join(', ');
  return `<label class="rz kz ${fertig ? 'erledigt' : ''}">${vorstand() ? `<input type="checkbox" class="haken" data-art="${art}" data-name="${esc(nm)}" data-betrag="${betrag}" ${fertig ? 'checked' : ''}>` : fertig ? symbol('haken', 'l g') : '<span class="l"></span>'}
    <span class="t"><b>${esc(schoenerName(nm))}</b>${klein ? `<small>${klein}</small>` : ''}</span><b class="wert">${euro(k && offen ? offen : betrag)}</b></label>`;
}
function bindeKasse(saison) {
  document.querySelectorAll('input.haken').forEach(h => h.onchange = async () => {
    const z = { saison, art: h.dataset.art, name: h.dataset.name };
    if (h.checked) await pruef(sb.from('kasse_status').upsert({ ...z, betrag: Math.round(h.dataset.betrag * 100) / 100, erledigt_am: new Date().toISOString() }));
    else await pruef(sb.from('kasse_status').delete().eq('saison', saison).eq('art', z.art).eq('name', z.name));
    schnitt();
  });
}

// ----- Spielervergleich: zwei Spieler nebeneinander -----
function vergleichAnsicht(kopf, erg, liste, hist) {
  const namen = [...new Set([...liste.zeilen.map(z => z.name), ...hist.map(h => h.name)])].sort((a, b) => a.localeCompare(b, 'de'));
  const ich = `${S.ich.nachname} ${S.ich.vorname}`.trim();
  const v = S.sub.vergleich ??= [namen.includes(ich) ? ich : liste.zeilen[0]?.name, liste.zeilen.find(z => z.name !== ich && z.name !== liste.zeilen[0]?.name)?.name ?? liste.zeilen[1]?.name];
  const [a, b] = v;
  const wahl = (i, w) => `<select data-vgl="${i}">${namen.map(n => `<option ${n === w ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const z = n => liste.zeilen.find(x => x.name === n);
  const bestes = n => Math.max(0, ...erg.filter(e => e.name === n && e.gewertet).map(e => e.ges)) || null;
  // Zeile mit zwei Balken; kleiner = besser bei Fehlwürfen
  const zeile = (titel, wa, wb, fmt = n2, kleinerBesser = false) => {
    const max = Math.max(wa ?? 0, wb ?? 0) || 1;
    const sieger = wa == null || wb == null || wa === wb ? 0 : (wa > wb) !== kleinerBesser ? 1 : 2;
    const zelle = (w, s, seite) => `<div class="vg ${seite} ${s ? 'besser' : ''}"><span>${w == null ? '–' : fmt(w)}</span><i style="width:${w == null ? 0 : Math.max(4, w / max * 100)}%"></i></div>`;
    return `<div class="vgzeile">${zelle(wa, sieger === 1, 'l')}<div class="vgt">${titel}</div>${zelle(wb, sieger === 2, 'r')}</div>`;
  };
  const za = z(a), zb = z(b), g = x => x?.gesamt.spiele ? x : null;
  // direkte Duelle: im selben Spiel (Spielbericht) beide gewertet gespielt
  const proBericht = n => new Map(erg.filter(e => e.name === n && e.gewertet).map(e => [e.bericht_id, e.ges]));
  const ea = proBericht(a), eb = proBericht(b);
  const gemeinsam = [...ea.keys()].filter(id => eb.has(id));
  const sa = gemeinsam.filter(id => ea.get(id) > eb.get(id)).length, sb2 = gemeinsam.filter(id => eb.get(id) > ea.get(id)).length;
  const saisonsAlle = [...new Set(hist.filter(h => (h.name === a || h.name === b) && h.sp > 0).map(h => h.saison))].sort().reverse();
  const hs = (n, sa) => hist.find(h => h.name === n && h.saison === sa && h.sp > 0);
  zeigeFuer('schnitt', 'kasse')(kopf + `<div class="karte vergleich">
    <div class="vgkopf">${wahl(0, a)}<span class="vs">vs</span>${wahl(1, b)}</div>
    ${!g(za) && !g(zb) ? '<p class="leer">Beide haben in dieser Saison noch kein gewertetes Spiel.</p>' : `
    ${zeile('Spiele', za?.gesamt.spiele ?? 0, zb?.gesamt.spiele ?? 0, x => x)}
    ${zeile('Schnitt gesamt', g(za)?.gesamt.ges, g(zb)?.gesamt.ges)}
    ${zeile('Schnitt Heim', za?.heim.spiele ? za.heim.ges : null, zb?.heim.spiele ? zb.heim.ges : null)}
    ${zeile('Schnitt Auswärts', za?.auswaerts.spiele ? za.auswaerts.ges : null, zb?.auswaerts.spiele ? zb.auswaerts.ges : null)}
    ${zeile('Ø Volle', g(za)?.gesamt.volle, g(zb)?.gesamt.volle)}
    ${zeile('Ø Abräumen', g(za)?.gesamt.abr, g(zb)?.gesamt.abr)}
    ${zeile('Ø Fehlwürfe', g(za)?.gesamt.fw, g(zb)?.gesamt.fw, n2, true)}
    ${zeile('Bestes Spiel', bestes(a), bestes(b), x => x)}
    ${zeile('Platz', za?.gesamt.spiele ? za.platz : null, zb?.gesamt.spiele ? zb.platz : null, x => x + '.', true)}`}
    ${gemeinsam.length ? `<p class="duell">In ${gemeinsam.length === 1 ? 'einem gemeinsamen Spiel' : `${gemeinsam.length} gemeinsamen Spielen`} hatte ${esc(a.split(' ').slice(-1)[0])} ${sa}-mal mehr Kegel, ${esc(b.split(' ').slice(-1)[0])} ${sb2}-mal.</p>` : ''}
    </div>
    ${saisonsAlle.length ? `<div class="karte"><h3>Saisonschnitt über die Jahre</h3><div class="tabelle"><table class="eng umbrkopf"><thead><tr><th class="links">Saison</th><th>${esc(a)}</th><th>${esc(b)}</th></tr></thead>
      <tbody>${saisonsAlle.map(sa => { const x = hs(a, sa), y = hs(b, sa); const bx = x && y ? (x.schnitt > y.schnitt ? 1 : y.schnitt > x.schnitt ? 2 : 0) : 0;
        return `<tr><td class="links">${sa}</td><td class="${bx === 1 ? 'fett' : ''}">${x ? `${n2(x.schnitt)} <span class="klein grau">(${x.sp})</span>` : '–'}</td><td class="${bx === 2 ? 'fett' : ''}">${y ? `${n2(y.schnitt)} <span class="klein grau">(${y.sp})</span>` : '–'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="klein">In Klammern steht die Anzahl der Spiele, fett ist der höhere Schnitt.</p></div>` : ''}`);
  document.querySelectorAll('[data-vgl]').forEach(sel => sel.onchange = () => { S.sub.vergleich[+sel.dataset.vgl] = sel.value; schnitt(); });
}

// ----- Verlauf eines Spielers -----
function spielerAnsicht(kopf, nm, erg, liste, saison, hist = []) {
  const z = liste.zeilen.find(r => r.name === nm);
  const v = verlauf(nm, erg);
  const punkte = v.filter(x => x.gewertet);
  const w = s => s?.spiele ? n2(s.ges) : '–';
  zeigeFuer('schnitt', 'kasse')(kopf + `
    ${z ? `<section class="ab zahlen"><div><b>${w(z.gesamt)}</b><small>Schnitt, Platz ${z.platz}</small></div><div><b>${w(z.heim)}</b><small>daheim</small></div><div><b>${w(z.auswaerts)}</b><small>auswärts</small></div></section>` : ''}
    ${ab('Verlauf', `${punkte.length >= 2 ? verlaufsGrafik(punkte) : '<p class="klein">Die Kurve erscheint ab zwei gewerteten Spielen.</p>'}`, { klasse: 'polster', rechts: [z?.mannschaft ? MANNSCHAFTEN[z.mannschaft] : '', punkte.length ? `bestes Spiel ${Math.max(...punkte.map(p => p.ges))}` : ''].filter(Boolean).join(', ') })}
    ${v.length ? ab('Alle Spiele', v.slice().reverse().map(x => `<div class="rz"><span class="lz schmal"><b>${isoTag(x.datum).getUTCDate()}.${isoTag(x.datum).getUTCMonth() + 1}.</b><small>${x.heim ? 'Heim' : 'Ausw.'}</small></span><span class="t"><b>${wieder(x.gegner)}</b><small>Volle ${x.volle}, Abräumen ${x.abr}, Fehlwürfe ${x.fw}${x.gewertet ? '' : ', Wechsel'}</small></span><b class="wert ${x.gewertet ? '' : 'grau'}">${x.ges}</b></div>`).join(''), { rechts: `Saison ${saison.replace('/20', '/')}` }) : '<p class="ab leer">Noch kein Spiel in dieser Saison.</p>'}
    ${fruehereSaisonsHtml(hist.filter(z => z.saison !== saison), nm)}`);
  bindeHistLinks();
}

// ----- Dein Jahr: persönlicher Saisonrückblick -----
async function deinJahr(kopf, saison, erg, sl) {
  const liste = sl.zeilen;
  const ichName = `${S.ich.nachname} ${S.ich.vorname}`.trim();
  const namen = [...new Set([ichName, ...liste.map(z => z.name)])].sort((a, b) => a.localeCompare(b, 'de'));
  const nm = S.sub.jahrName && namen.includes(S.sub.jahrName) ? S.sub.jahrName : ichName;
  const p = S.mitglieder.find(m => `${m.nachname} ${m.vorname}`.trim() === nm);
  const [y1] = saison.split('/').map(Number);
  const von = `${y1}-07-01`, bis = `${y1 + 1}-06-30`;
  const [spiele, fahrten, orte, training, trErg, einsatzP, antworten, hist] = await Promise.all([
    alleZeilen(() => sb.from('spiele').select('id, spieltag, mannschaft, heim, anpfiff, spielort_id, aufstellung(profile_id, position)').order('id')),
    alleZeilen(() => sb.from('fahrten').select('*').order('spiel_id').order('profile_id')),
    pruef(sb.from('spielorte').select('id, km_einfach, minuten_einfach')),
    p ? pruef(sb.from('training').select('datum, profile_id').eq('profile_id', p.id).gte('datum', von).lte('datum', bis)) : [],
    p ? pruef(sb.from('training_ergebnisse').select('id, profile_id, datum, ges, volle, abr, fw').eq('profile_id', p.id).gte('datum', von).lte('datum', bis)) : [],
    p ? pruef(sb.from('einsatz_personen').select('einsaetze(datum)').eq('profile_id', p.id)) : [],
    p ? pruef(sb.from('termin_antworten').select('status, termine(beginn)').eq('profile_id', p.id).eq('status', 'ja')) : [],
    pruef(sb.from('vereins_historie').select('saison, schnitt, platz, sp').eq('name', nm)),
  ]);
  const sp = spiele.filter(s => inSaison(s.anpfiff, saison));
  const meine = erg.filter(e => e.name === nm);
  const gew = meine.filter(e => e.gewertet);
  const zeile = liste.find(z => z.name === nm);
  const bestes = gew.slice().sort((a, b) => b.ges - a.ges)[0];
  const meisteVolle = gew.slice().sort((a, b) => b.volle - a.volle)[0];
  const meisteAbr = gew.slice().sort((a, b) => b.abr - a.abr)[0];
  const fw = meine.reduce((a, e) => a + e.fw, 0);
  const ort = id => orte.find(o => o.id === id);
  // Kilometer: alle Auswärtsspiele laut Spielbericht (hin und zurück), Spielort über Mannschaft + Spieltag aus dem Spielplan
  const auswaerts = meine.filter(e => !e.heim);
  const kmVon = e => {
    const s = sp.find(x => !x.heim && x.mannschaft === e.mannschaft && x.spieltag === e.spieltag);
    return s ? ort(s.spielort_id)?.km_einfach ?? null : null;
  };
  const ohneKm = auswaerts.filter(e => kmVon(e) == null).length;
  const km = auswaerts.reduce((a, e) => a + 2 * (kmVon(e) ?? 0), 0);
  const fg = p && (p.id === S.ich.id || kassenSicht()) ? fahrgeld(sp, fahrten, orte).get(p.id) : null;
  // Training: eigener Bereich, fließt nie in die Spielwerte ein. Volle, Abräumen und Fehlwürfe sind freiwillig
  const trMit = f => trErg.filter(x => x[f] != null);
  const trAvg = f => { const m = trMit(f); return m.length ? m.reduce((a, x) => a + x[f], 0) / m.length : null; };
  const trSchnitt = trAvg('ges'), trVolle = trAvg('volle'), trAbr = trAvg('abr'), trFw = trAvg('fw');
  const trBester = trErg.slice().sort((a, b) => b.ges - a.ges)[0];
  const trTage = new Set(trErg.map(x => x.datum)).size;
  // Trainings wie bei „Die Fleißigsten“: Tage statt Uhrzeiten, keine künftigen
  const trainings = trainingsAuswertung(training, trErg, 'gesamt', null, heuteIso()).spieler[0]?.trainings ?? 0;
  const trDiff = trSchnitt != null && zeile?.gesamt.spiele ? trSchnitt - zeile.gesamt.ges : null;
  const trDatum = d => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  // Einzelne Trainingsergebnisse anderer sieht wie im Reiter Training nur der Vorstand
  const trListe = trErg.length && (nm === ichName || vorstand());
  const einsaetze = einsatzP.filter(x => x.einsaetze && x.einsaetze.datum >= von && x.einsaetze.datum <= bis).length;
  const termine = antworten.filter(a => a.termine && inSaison(a.termine.beginn, saison)).length;
  const vorjahr = hist.find(h => h.saison === `${y1 - 1}/${y1}`);
  const diff = vorjahr && zeile?.gesamt.spiele ? zeile.gesamt.ges - vorjahr.schnitt : null;
  const jahre = p?.eintritt ? jahreImVerein(p.eintritt) : null;
  const kachel = (zahl, text, klein = '') => `<div class="kachel"><strong>${zahl}</strong><span>${text}</span>${klein ? `<span class="klein">${klein}</span>` : ''}</div>`;
  const abschnitt = (titel, text) => `<div class="gruppe-titel"><h2>${titel}</h2>${text ? `<small>${text}</small>` : ''}</div>`;
  const spielInfo = e => e ? `${fDatum(e.datum)} gegen ${esc(e.gegner ?? '')}` : '';
  const vorname = p?.vorname ?? nm.split(' ').slice(-1)[0];
  // Bild zum Teilen: Schnitt groß, ohne gewertetes Spiel die Trainings. Kein Geld, keine Fehlwürfe
  const hatSchnitt = !!zeile?.gesamt.spiele, teilWerte = [gew.length ? [gew.length, gew.length === 1 ? 'Spiel' : 'Spiele'] : null, bestes ? [bestes.ges, 'bestes Spiel'] : null, hatSchnitt && trainings ? [trainings, trainings === 1 ? 'Training' : 'Trainings'] : null,
    trErg.length ? [zahl1(trSchnitt), 'Trainingsschnitt'] : null, trBester ? [trBester.ges, 'bester Durchgang'] : null, km ? [Math.round(km).toLocaleString('de-DE'), 'km auswärts'] : null, jahre ? [jahre, jahre === 1 ? 'Jahr im Verein' : 'Jahre im Verein'] : null,
    diff != null ? [`${diff >= 0 ? '+' : '−'}${zahl1(Math.abs(diff))}`, 'zum Vorjahr'] : null].filter(Boolean);
  const teilDaten = { name: name(S.ich), unter: 'SKC Nordrach', titel: 'Mein Kegeljahr', rechts: `Saison ${saison.replace('/20', '/')}`, gross: hatSchnitt ? zahl1(zeile.gesamt.ges) : String(trainings),
    grossText: hatSchnitt ? `Schnitt${zeile.platz ? `, Platz ${zeile.platz} in der Vereinsliste` : ''}` : trainings === 1 ? 'Training' : 'Trainings', werte: teilWerte.slice(0, 3), mehr: teilWerte.slice(3, 6) };
  // Eigene Ziele: nur bei sich selbst und nur in der laufenden Saison, sieht sonst niemand
  const mitZielen = nm === ichName && saison === saisonVon() && !S.ansicht;
  const ziele = mitZielen ? new Map((await sb.from('ziele').select('art, wert').eq('profile_id', S.ich.id).eq('saison', saison)).data?.map(z => [z.art, Number(z.wert)]) ?? []) : new Map();
  const zielIst = { schnitt: zeile?.gesamt.spiele ? zeile.gesamt.ges : null, trainings, fehlwuerfe: fw };
  const zielZeile = art => { const z = ziele.get(art), ist = zielIst[art], st = zielStand(art, z, ist), zahl = art === 'schnitt' ? n2 : x => x;
    const unter = ist == null ? 'Noch kein gewertetes Spiel.' : art === 'fehlwuerfe' ? (st.erreicht ? `Noch ${st.fehlt} frei.` : `${-st.fehlt} über dem Ziel.`)
      : st.erreicht ? 'Ziel erreicht.' : art === 'schnitt' ? `Es fehlen ${n2(st.fehlt)} Kegel im Schnitt.` : `Noch ${st.fehlt}.`;
    return `<div class="zielz"><div class="o"><b>${art === 'fehlwuerfe' ? `Höchstens ${z} Fehlwürfe` : art === 'schnitt' ? `Schnitt ${zahl1(z)}` : `${z} Trainings`}</b><b>${ist == null ? '–' : zahl(ist)}</b></div>
      <div class="zielb ${st.erreicht && art !== 'fehlwuerfe' ? 'da' : ''} ${art === 'fehlwuerfe' && !st.erreicht ? 'drueber' : ''}"><i style="width:${Math.round(st.anteil * 100)}%"></i></div><small>${unter}</small></div>`; };
  const zieleHtml = !mitZielen ? '' : `<section class="ab">${`<div class="abkopf"><h2>Deine Ziele</h2><span class="rechts">nur für dich</span></div>`}
    ${Object.keys(ZIELE).filter(a => ziele.has(a)).map(zielZeile).join('') || '<p class="leerz">Setz dir ein Ziel für diese Saison. Außer dir sieht es niemand.</p>'}
    <details class="klappz" id="zielAuf"><summary>${ziele.size ? 'Ziel ändern' : 'Ziel setzen'}</summary><form id="zielForm" class="zielform">
      ${Object.entries(ZIELE).map(([a, z]) => `<label>${a === 'schnitt' ? 'Schnitt, den du erreichen willst' : a === 'trainings' ? 'Trainings in dieser Saison' : 'Höchstens so viele Fehlwürfe'}<input name="${a}" type="number" inputmode="decimal" min="${z.min}" max="${z.max}" step="${z.schritt}" value="${ziele.get(a) ?? ''}" placeholder="kein Ziel"></label>`).join('')}
      <p class="klein grau">Ein leeres Feld heißt: kein Ziel.</p><button class="btn voll">Speichern</button></form></details></section>`;
  zeigeFuer('schnitt', 'kasse')(kopf + `
    <div class="karte"><h2>${esc(nm === ichName ? 'Dein' : /[sßxz]$/i.test(vorname) ? vorname + '’' : vorname + 's')} Kegeljahr ${saison.replace('/20', '/')}</h2>
      <label>Spieler<select id="jahrName">${namen.map(n => `<option ${n === nm ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>
    ${zieleHtml}
    ${!meine.length && !trainings && !trErg.length ? '<p class="leer">In dieser Saison noch keine Spiele oder Trainings.</p>' : `
    ${abschnitt('Spiele', 'nur gewertete Spiele')}
    <div class="kacheln">
      ${kachel(gew.length, 'Spiele', meine.length > gew.length ? `+${meine.length - gew.length} mit Wechsel` : `${gew.filter(e => e.heim).length} daheim, ${gew.filter(e => !e.heim).length} auswärts`)}
      ${kachel(zeile?.gesamt.spiele ? n2(zeile.gesamt.ges) : '–', 'Schnitt', diff != null ? `${diff >= 0 ? '+' : '−'}${n2(Math.abs(diff))} zum Vorjahr` : '')}
      ${kachel(zeile?.gesamt.spiele ? `${zeile.platz}.` : '–', 'Platz Schnittliste', `von ${liste.filter(z => z.gesamt.spiele).length}`)}
      ${kachel(bestes ? bestes.ges : '–', 'Bestes Spiel', spielInfo(bestes))}
      ${kachel(meisteVolle ? meisteVolle.volle : '–', 'Meiste Volle', spielInfo(meisteVolle))}
      ${kachel(meisteAbr ? meisteAbr.abr : '–', 'Bestes Abräumen', spielInfo(meisteAbr))}
      ${kachel(fw, 'Fehlwürfe', [nm === ichName || kassenSicht() ? euro(fw * geldRegel(saison).fehlwurf) : '', meine.length > gew.length ? 'mit Auswechslungen' : ''].filter(Boolean).join(', '))}
      ${auswaerts.length ? kachel(`${Math.round(km).toLocaleString('de-DE')}`, 'km zu Auswärtsspielen', `${auswaerts.length} Auswärtsspiele, hin und zurück${ohneKm ? `, ${ohneKm} ohne Spielort` : ''}`) : ''}
      ${fg ? kachel(euro(fg.euro), 'Fahrgeld', `${fg.fahrten} ${fg.fahrten === 1 ? "Fahrt" : "Fahrten"} als Fahrer`) : ''}
    </div>
    ${abschnitt('Training', 'zählt nicht in den Spielschnitt')}
    ${!trainings && !trErg.length ? '<p class="leer">In dieser Saison noch kein Training eingetragen.</p>' : `<div class="kacheln training">
      ${kachel(trainings, 'Trainings', 'eingetragen oder mit Ergebnis')}
      ${trErg.length ? kachel(trErg.length, trErg.length === 1 ? 'Durchgang' : 'Durchgänge', `an ${trTage} ${trTage === 1 ? 'Tag' : 'Tagen'}, je 120 Wurf`)
        + kachel(n2(trSchnitt), 'Trainingsschnitt', trDiff != null ? `${trDiff >= 0 ? '+' : '−'}${n2(Math.abs(trDiff))} zum Spielschnitt` : 'pro Durchgang')
        + kachel(trBester.ges, 'Bester Durchgang', trDatum(trBester.datum)) : kachel('–', 'Trainingsschnitt', 'noch kein Ergebnis eingetragen')}
      ${trVolle != null ? kachel(n2(trVolle), 'Ø Volle', `aus ${trMit('volle').length} ${trMit('volle').length === 1 ? 'Durchgang' : 'Durchgängen'}`) : ''}
      ${trAbr != null ? kachel(n2(trAbr), 'Ø Abräumen', trFw != null ? `Ø ${n2(trFw)} Fehlwürfe` : '') : trFw != null ? kachel(n2(trFw), 'Ø Fehlwürfe') : ''}
    </div>`}
    ${trListe ? `<details class="karte" ${trErg.length <= 10 ? 'open' : ''}><summary>Alle Trainingsergebnisse</summary>
      <div class="tabelle"><table class="eng"><thead><tr><th class="links">Datum</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th></tr></thead>
      <tbody>${trErg.slice().sort((a, b) => b.datum.localeCompare(a.datum) || a.id - b.id).map(x => `<tr><td class="links">${trDatum(x.datum)}</td><td>${x.volle ?? '–'}</td><td>${x.abr ?? '–'}</td><td>${x.fw ?? '–'}</td><td class="fett">${x.ges}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    ${einsaetze || termine || jahre != null ? `${abschnitt('Verein', '')}<div class="kacheln">
      ${einsaetze ? kachel(einsaetze, 'Arbeitseinsätze') : ''}
      ${termine ? kachel(termine, 'Vereinstermine', 'zugesagt') : ''}
      ${jahre != null ? kachel(jahre, 'Jahre im Verein', `seit ${fDatum(p.eintritt)}`) : ''}
    </div>` : ''}
    ${nm === ichName ? '<div class="knopfleiste"><button type="button" class="btn voll" id="jahrTeilen">' + symbol('senden') + ' Mein Jahr als Bild teilen</button></div>' : ''}`}`);
  $('#jahrName')?.addEventListener('change', e => { S.sub.jahrName = e.target.value; schnitt(); });
  $('#zielForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const d = formDaten(ev.target), neu = [], weg = [];
    for (const [a, z] of Object.entries(ZIELE)) { const w = String(d[a] ?? '').trim().replace(',', '.');
      if (w === '') { weg.push(a); continue; }
      const n = Number(w); if (!Number.isFinite(n) || n < z.min || n > z.max) return toast(`${z.titel}: bitte eine Zahl von ${z.min} bis ${z.max}.`, true);
      neu.push({ profile_id: S.ich.id, saison, art: a, wert: n }); }
    try {
      if (neu.length) await pruef(sb.from('ziele').upsert(neu, { onConflict: 'profile_id,saison,art' }));
      if (weg.length) await pruef(sb.from('ziele').delete().eq('profile_id', S.ich.id).eq('saison', saison).in('art', weg));
      toast('Gespeichert'); schnitt();
    } catch { /* Meldung kam schon */ }
  });
  $('#jahrTeilen')?.addEventListener('click', ev => bildTeilen(ev.currentTarget, `Kegeljahr_${saison.replace('/', '-')}.png`, teilDaten));
}

// ----- Historie: frühere Saisons, Spielerentwicklung, ewige Bestenliste -----
async function ladeHistorie() {
  const [hist, erg] = await Promise.all([
    alleZeilen(() => sb.from('vereins_historie').select('*').order('saison').order('name')),
    alleZeilen(() => sb.from('ergebnisse').select('name, gewertet, ges, spielberichte(heim, datum)').order('id')),
  ]);
  const zahlen = z => ({ ...z, schnitt: z.schnitt == null ? null : +z.schnitt, h_schnitt: z.h_schnitt == null ? null : +z.h_schnitt, a_schnitt: z.a_schnitt == null ? null : +z.a_schnitt });
  const alle = ohneLaufende(hist, saisonVon(), erg.some(e => saisonVon(e.spielberichte.datum) === saisonVon())).map(zahlen);
  const vorhanden = new Set(alle.map(z => z.saison));
  const proSaison = new Map();
  for (const e of erg) {
    const sa = saisonVon(e.spielberichte.datum);
    if (vorhanden.has(sa)) continue;
    if (!proSaison.has(sa)) proSaison.set(sa, []);
    proSaison.get(sa).push({ name: e.name, gewertet: e.gewertet, ges: e.ges, heim: e.spielberichte.heim });
  }
  for (const [sa, l] of proSaison) alle.push(...saisonAusErgebnissen(sa, l));
  // Plätze nach der Vereinsregel neu vergeben (kegel-sport.info wertet schon ab 9 Spielen)
  for (const sa of new Set(alle.map(z => z.saison))) platziere(alle.filter(z => z.saison === sa));
  return alle;
}

const kurzSaison = s => s.replace(/^20(\d\d)\/20(\d\d)$/, '$1/$2');
const nz = x => x == null ? '–' : n2(x);

function fruehereSaisonsHtml(hist, nm) {
  const l = spielerSaisons(hist, nm);
  if (!l.length) return '';
  return `<div class="karte"><h3>Frühere Saisons</h3>
    <div class="tabelle"><table><thead><tr><th class="links">Saison</th><th>Pl.</th><th>Sp.</th><th>Schnitt</th><th>Bestes</th></tr></thead>
    <tbody>${l.slice().reverse().map(z => `<tr><td class="links">${z.saison}</td><td>${z.platz ?? '–'}</td><td>${z.sp}</td><td class="fett">${nz(z.schnitt)}</td><td>${z.max ?? '–'}</td></tr>`).join('')}</tbody></table></div>
    ${rz('Ganze Entwicklung ansehen', { ziel: `data-histspieler="${esc(nm)}"` })}</div>`;
}

function bindeHistLinks() {
  document.querySelectorAll('[data-histspieler]').forEach(a => a.onclick = e => {
    e.preventDefault(); S.sub.schnitt = 'historie'; S.sub.hist = 'spieler'; S.sub.histSpieler = a.dataset.histspieler; S.sub.spieler = null; schnitt(); scrollTo(0, 0);
  });
}

// Saisonschnitt über die Jahre: Punkte = Saisonschnitt, gestrichelt = Saison ohne Wertung
function saisonGrafik(l) {
  const p = l.filter(z => z.schnitt != null);
  if (p.length < 2) return '';
  const W = 340, H = 170, L = 34, R = 18, T = 10, B = 24;
  const werte = p.map(z => z.schnitt);
  let min = Math.floor((Math.min(...werte) - 5) / 10) * 10, max = Math.ceil((Math.max(...werte) + 5) / 10) * 10;
  if (max - min < 30) { min -= 10; max += 10; }
  const x = i => L + i * (W - L - R) / (p.length - 1), y = v => T + (max - v) * (H - T - B) / (max - min);
  const linien = Array.from({ length: 5 }, (_, i) => min + i * (max - min) / 4);
  return `<svg class="grafik" viewBox="0 0 ${W} ${H}" role="img" aria-label="Saisonschnitt">
    ${linien.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${L - 4}" y="${y(v) + 3}" class="achse" text-anchor="end">${Math.round(v)}</text>`).join('')}
    <polyline class="schnittlinie" points="${p.map((z, i) => `${x(i)},${y(z.schnitt)}`).join(' ')}"/>
    ${p.map((z, i) => `<circle cx="${x(i)}" cy="${y(z.schnitt)}" r="4.5" class="punkt ${z.platz == null ? 'ohne' : 'heim'}"><title>${z.saison}: ${n2(z.schnitt)} (${z.sp} Sp.)</title></circle>`).join('')}
    ${p.map((z, i) => `<text x="${x(i)}" y="${H - 6}" class="achse" text-anchor="middle">${kurzSaison(z.saison)}</text>`).join('')}
  </svg><p class="klein legende"><span class="l-punkt heim"></span> Saison in Wertung <span class="l-punkt ohne"></span> unter ${MIN_SPIELE} Spielen</p>`;
}

async function historieAnsicht(kopf) {
  const alle = await ladeHistorie();
  const ansicht = S.sub.hist ?? 'saison';
  const liste = histSaisons(alle);
  if (!S.sub.histSaison || !liste.includes(S.sub.histSaison)) S.sub.histSaison = liste[0];
  const namen = spielerNamen(alle);
  if (!S.sub.histSpieler || !namen.includes(S.sub.histSpieler)) S.sub.histSpieler = namen.includes(`${S.ich?.nachname} ${S.ich?.vorname}`) ? `${S.ich.nachname} ${S.ich.vorname}` : namen[0];
  const umschalter = `<div class="umschalter">${[['saison', 'Saisons'], ['spieler', 'Spieler'], ['besten', 'Bestenliste']].map(([id, t]) => `<button data-hist="${id}" class="${ansicht === id ? 'an' : ''}">${t}</button>`).join('')}</div>`;
  const nameLink = n => `<a href="#" data-histspieler="${esc(n)}">${esc(n)}</a>`;
  const laufendHinweis = z => z.laufend ? ' <span class="badge grau">laufend</span>' : '';
  let html = '';

  if (!alle.length) html = '<p class="leer">Noch keine Daten.</p>';
  else if (ansicht === 'saison') {
    const sa = S.sub.histSaison, zeilen = saisonListe(alle, sa), laufend = zeilen.some(z => z.laufend);
    html = `<div class="karte"><label>Saison<select id="histSaison">${liste.map(x => `<option ${x === sa ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <p class="klein">${laufend ? 'Laufende Saison aus den Spielberichten der App, ohne ausgewechselte Spiele. ' : 'Quelle: Einzelschnittliste von kegel-sport.info, Plätze nach Vereinsregel. '}In der Wertung ist, wer mindestens ${MIN_SPIELE} Spiele hat.${zeilen.some(z => z.platz) || laufend ? '' : ' <strong>In dieser Saison kam niemand auf die Mindestanzahl.</strong>'}</p></div>
      <div class="tabelle"><table class="eng klammer"><thead><tr><th>Pl.</th><th class="links">Name</th><th>Schnitt</th><th>Heim</th><th>Ausw.</th></tr></thead>
      <tbody>${zeilen.map(z => `<tr class="${z.platz ? '' : 'grau'}"><td>${z.platz ?? '–'}</td><td class="links name">${nameLink(z.name)}<small class="unter">${z.sp} Spiele, Bestes ${z.max ?? '–'}</small></td><td class="fett">${nz(z.schnitt)}</td>
        <td>${nz(z.h_schnitt)}<small class="unter">${z.h_sp} Sp.</small></td><td>${nz(z.a_schnitt)}<small class="unter">${z.a_sp} Sp.</small></td></tr>`).join('')}</tbody></table></div>`;
  } else if (ansicht === 'spieler') {
    const nm = S.sub.histSpieler, l = spielerSaisons(alle, nm), gew = l.filter(z => z.platz != null);
    const besteS = gew.length ? gew.reduce((a, b) => b.schnitt > a.schnitt ? b : a) : null;
    const bestesSp = l.filter(z => z.max != null).reduce((a, b) => !a || b.max > a.max ? b : a, null);
    html = `<div class="karte"><label>Spieler<select id="histSpieler">${namen.map(n => `<option ${n === nm ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="kennzahlen"><div><span>Saisons</span><strong>${l.length}</strong></div>
        <div><span>Spiele</span><strong>${l.reduce((a, z) => a + z.sp, 0)}</strong></div>
        <div><span>Bester Schnitt</span><strong>${besteS ? n2(besteS.schnitt) : '–'}</strong>${besteS ? `<span class="klein">${besteS.saison.replace('/20', '/')}</span>` : ''}</div>
        <div><span>Bestes Spiel</span><strong>${bestesSp?.max ?? '–'}</strong>${bestesSp ? `<span class="klein">${bestesSp.saison.replace('/20', '/')}</span>` : ''}</div></div>
      ${saisonGrafik(l)}</div>
      <div class="tabelle"><table><thead><tr><th class="links">Saison</th><th>Pl.</th><th>Sp.</th><th>Schnitt</th><th>±</th><th>Heim</th><th>Ausw.</th><th>Bestes</th></tr></thead>
      <tbody>${l.slice().reverse().map((z, i, arr) => {
        const vor = arr[i + 1], d = vor && z.schnitt != null && vor.schnitt != null ? z.schnitt - vor.schnitt : null;
        return `<tr class="${z.platz ? '' : 'grau'}"><td class="links">${z.saison}${laufendHinweis(z)}</td><td>${z.platz ?? '–'}</td><td>${z.sp}</td><td class="fett">${nz(z.schnitt)}</td>
        <td>${d == null ? '' : `<span class="trend ${d >= 0 ? 'hoch' : 'runter'}">${d >= 0 ? '+' : '−'}${n2(Math.abs(d))}</span>`}</td>
        <td>${nz(z.h_schnitt)}</td><td>${nz(z.a_schnitt)}</td><td>${z.max ?? '–'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="klein">Grau: weniger als ${MIN_SPIELE} Spiele in der Saison. ± ist die Veränderung zur vorigen Saison.</p>`;
  } else {
    const b = bestenliste(alle), serien = neunerListe(await ladeSerien());
    const tab = (titel, kopfz, zeilen) => `<div class="karte"><h3>${titel}</h3><div class="tabelle"><table><thead><tr><th>#</th>${kopfz}</tr></thead><tbody>${zeilen.join('')}</tbody></table></div></div>`;
    const nrz = (i, rest) => `<tr><td>${i + 1}</td>${rest}</tr>`;
    html = `<p class="klein">Alle Saisons ab ${liste[liste.length - 1]}. Saisonschnitte zählen nur mit mindestens ${MIN_SPIELE} Spielen, Heim und Auswärts mit mindestens 4 Spielen.</p>
      ${tab('🏆 Bester Saisonschnitt', '<th class="links">Name</th><th class="links">Saison</th><th>Sp.</th><th>Schnitt</th>', b.saisonschnitt.map((z, i) => nrz(i, `<td class="links">${nameLink(z.name)}</td><td class="links">${z.saison}${laufendHinweis(z)}</td><td>${z.sp}</td><td class="fett">${n2(z.schnitt)}</td>`)))}
      ${tab('🎯 Höchstes Einzelergebnis', '<th class="links">Name</th><th class="links">Saison</th><th>Kegel</th>', b.einzel.map((z, i) => nrz(i, `<td class="links">${nameLink(z.name)}</td><td class="links">${z.saison}${laufendHinweis(z)}</td><td class="fett">${z.max}</td>`)))}
      ${serien.length ? tab('🎳 Meiste Neuner in Folge', '<th class="links">Name</th><th>Neuner</th>', serien.map(d => `<tr><td>${d.platz}</td><td class="links">${esc(`${person(d.profile_id).nachname} ${person(d.profile_id).vorname}`)}<small class="unter">${wurfWo(d)}</small></td><td class="fett">${d.serie}</td></tr>`)) : ''}
      ${b.titel.length ? tab('🥇 Vereinsbester der Saison', '<th class="links">Name</th><th>Mal</th>', b.titel.map((p, i) => nrz(i, `<td class="links">${nameLink(p.name)}</td><td class="fett">${p.titel}</td>`))) : ''}
      ${tab('🏠 Bester Heimschnitt', '<th class="links">Name</th><th class="links">Saison</th><th>Sp.</th><th>Schnitt</th>', b.heim.map((z, i) => nrz(i, `<td class="links">${nameLink(z.name)}</td><td class="links">${z.saison}</td><td>${z.h_sp}</td><td class="fett">${n2(z.h_schnitt)}</td>`)))}
      ${tab('🚗 Bester Auswärtsschnitt', '<th class="links">Name</th><th class="links">Saison</th><th>Sp.</th><th>Schnitt</th>', b.auswaerts.map((z, i) => nrz(i, `<td class="links">${nameLink(z.name)}</td><td class="links">${z.saison}</td><td>${z.a_sp}</td><td class="fett">${n2(z.a_schnitt)}</td>`)))}
      ${tab('📅 Meiste Spiele', '<th class="links">Name</th><th>Saisons</th><th>Spiele</th>', b.spiele.map((p, i) => nrz(i, `<td class="links">${nameLink(p.name)}</td><td>${p.saisons}</td><td class="fett">${p.spiele}</td>`)))}`;
  }
  const upload = vorstand() ? `<details class="karte"><summary>Frühere Saison hochladen</summary>
    <p class="klein">Die Einzelschnittliste des Vereins von kegel-sport.info als PDF (mehrere auf einmal möglich). Eine schon vorhandene Saison wird ersetzt. Die laufende Saison rechnet die App selbst aus den Spielberichten.</p>
    <input type="file" id="histUpload" accept="application/pdf" multiple></details>` : '';
  zeigeFuer('schnitt', 'kasse')(kopf + umschalter + html + upload);
  document.querySelectorAll('[data-hist]').forEach(b => b.onclick = () => { S.sub.hist = b.dataset.hist; schnitt(); });
  $('#histSaison')?.addEventListener('change', e => { S.sub.histSaison = e.target.value; schnitt(); });
  $('#histSpieler')?.addEventListener('change', e => { S.sub.histSpieler = e.target.value; schnitt(); });
  bindeHistLinks();
  bindePdfFeld('histUpload');
}

// ----- Saisonverlauf: Tabellenplatz und Mannschafts-Kegel je Spieltag, aktuelle Saison plus bis zu 2 Vorjahre -----
function saisonVerlaufKarte(saison, tabs, ber) {
  const saisons = [...new Set([...tabs.map(t => t.saison), ...ber.map(b => saisonVon(b.datum))])].filter(x => x <= saison).sort().reverse();
  const zeige = S.sub.vlVorjahre ? saisons.slice(0, 3) : [saison];
  const platz = zeige.map(sa => ({ name: sa, aktuell: sa === saison, p: tabs.filter(t => t.saison === sa)
    .map(t => ({ x: t.spieltag, y: (t.tabelle ?? []).find(r => istWir(r.team))?.pl })).filter(q => q.y).sort((a, b) => a.x - b.x) }));
  const holz = zeige.map(sa => ({ name: sa, aktuell: sa === saison, p: ber.filter(b => saisonVon(b.datum) === sa && b.holz_wir)
    .map(b => ({ x: b.spieltag, y: b.holz_wir })).sort((a, b) => a.x - b.x) }));
  if (!platz.some(r => r.p.length) && !holz.some(r => r.p.length)) return '<p class="ab leer">Noch keine Werte für diese Saison.</p>';
  const leg = zeige.length > 1 ? `<p class="klein legende vl">${zeige.map((sa, i) => `<span class="l-vl v${i}"></span> ${sa}`).join(' ')}</p>` : '';
  return `<div class="karte"><h3>${MANNSCHAFTEN[S.sub.tabM] ?? ''} in der Saison ${saison}</h3>
    ${saisons.length > 1 ? `<label class="check"><input type="checkbox" id="vlVorjahre" ${S.sub.vlVorjahre ? 'checked' : ''}> Vorjahre zum Vergleich einblenden</label>` : ''}
    ${platz.some(r => r.p.length) ? `<p class="klein fett">Tabellenplatz</p>${linienVergleich(platz, { umgedreht: true, ganz: true })}` : ''}
    ${holz.some(r => r.p.length) ? `<p class="klein fett">Kegel der Mannschaft</p>${linienVergleich(holz, {})}` : ''}
    ${leg}<p class="klein grau">Unten steht der Spieltag.${S.sub.vlVorjahre ? ' Nach Auf- oder Abstieg ist die Liga eine andere.' : ''}</p></div>`;
}
function linienVergleich(reihen, { umgedreht = false, ganz = false }) {
  const W = 340, H = 160, L = 34, R = 12, T = 12, B = 30;
  const alle = reihen.flatMap(r => r.p);
  if (!alle.length) return '';
  const xs = alle.map(q => q.x), ys = alle.map(q => q.y);
  const xmin = Math.min(...xs), xmax = Math.max(...xs, xmin + 1);
  let ymin = Math.min(...ys), ymax = Math.max(...ys);
  if (ganz) { ymin = 1; ymax = Math.max(ymax, ymin + 1); } else { const pad = Math.max(20, (ymax - ymin) * 0.1); ymin = Math.floor((ymin - pad) / 10) * 10; ymax = Math.ceil((ymax + pad) / 10) * 10; }
  const x = v => L + (v - xmin) * (W - L - R) / (xmax - xmin);
  const y = v => umgedreht ? T + (v - ymin) * (H - T - B) / (ymax - ymin) : T + (ymax - v) * (H - T - B) / (ymax - ymin);
  const ticks = ganz ? [...new Set([1, Math.round((ymin + ymax) / 2), ymax])] : Array.from({ length: 4 }, (_, i) => ymin + i * (ymax - ymin) / 3);
  const xt = [...new Set(xs)].sort((a, b) => a - b);
  return `<svg class="grafik vl" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${L - 4}" y="${y(v) + 3}" class="achse" text-anchor="end">${Math.round(v)}${ganz ? '.' : ''}</text>`).join('')}
    ${xt.map(v => `<text x="${x(v)}" y="${H - 6}" class="achse" text-anchor="middle">${v}</text>`).join('')}
    ${reihen.map((r, i) => r.p.length ? `<polyline class="vlinie v${i}" points="${r.p.map(q => `${x(q.x)},${y(q.y)}`).join(' ')}"/>
      ${r.p.map(q => `<circle cx="${x(q.x)}" cy="${y(q.y)}" r="${i ? 2.5 : 3.5}" class="vpunkt v${i}"><title>${r.name}, Spieltag ${q.x}: ${q.y}${ganz ? '. Platz' : ' Kegel'}</title></circle>`).join('')}` : '').join('')}
  </svg>`;
}

// Einfache Linien-Grafik: Ergebnis pro Spiel (Punkte) und laufender Schnitt (Linie)
function verlaufsGrafik(p) {
  const W = 340, H = 170, L = 34, R = 8, T = 10, B = 24;
  const werte = [...p.map(x => x.ges), ...p.map(x => x.schnitt)];
  let min = Math.floor((Math.min(...werte) - 5) / 10) * 10, max = Math.ceil((Math.max(...werte) + 5) / 10) * 10;
  if (max - min < 20) { min -= 10; max += 10; }
  const x = i => L + (p.length === 1 ? 0 : i * (W - L - R) / (p.length - 1));
  const y = v => T + (max - v) * (H - T - B) / (max - min);
  const schritte = 4, linien = Array.from({ length: schritte + 1 }, (_, i) => min + i * (max - min) / schritte);
  return `<svg class="grafik" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf">
    ${linien.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gitter"/><text x="${L - 4}" y="${y(v) + 3}" class="achse" text-anchor="end">${Math.round(v)}</text>`).join('')}
    <polyline class="schnittlinie" points="${p.map((q, i) => `${x(i)},${y(q.schnitt)}`).join(' ')}"/>
    ${p.map((q, i) => `<circle cx="${x(i)}" cy="${y(q.ges)}" r="4.5" class="punkt ${q.heim ? 'heim' : 'ausw'}"><title>ST ${q.spieltag} ${q.heim ? 'Heim' : 'Auswärts'}: ${q.ges}</title></circle>`).join('')}
    ${p.map((q, i) => `<text x="${x(i)}" y="${H - 6}" class="achse" text-anchor="middle">${q.spieltag}</text>`).join('')}
  </svg>
  <p class="klein legende"><span class="l-punkt heim"></span> Heim <span class="l-punkt ausw"></span> Auswärts <span class="l-linie"></span> Schnitt, unten der Spieltag</p>`;
}

const spieltagSpanne = l => !l.length ? '' : Math.min(...l) === Math.max(...l) ? `Spieltag ${l[0]}` : `Spieltag ${Math.min(...l)} bis ${Math.max(...l)}`;
async function fahrgeldAnsicht(kopf, saison) {
  const daten = await ladeSpiele();
  const { orte, fahrten } = daten;
  const sp = daten.spiele.filter(s => inSaison(s.anpfiff, saison));
  const inRunde = rundeVon(sp);
  // Standard: Rückrunde, sobald ihr erstes Spiel begonnen hat, sonst Hinrunde
  const rueckBegonnen = sp.some(s => inRunde(s) === 'rueck' && s.anpfiff && new Date(s.anpfiff) < Date.now());
  const runde = S.sub.fgRunde ?? (rueckBegonnen ? 'rueck' : 'hin');
  const letzte = [1, 2, 3].map(m => Math.max(0, ...sp.filter(s => s.mannschaft === m && inRunde(s) === 'hin').map(s => s.spieltag))).filter(Boolean), hinBis = new Set(letzte).size === 1 ? letzte[0] : null;
  const art = `fahrgeld_${runde}`;
  const fg = fahrgeld(sp, fahrten, orte, runde);
  const fgSaison = [...fahrgeld(sp, fahrten, orte).values()].reduce((a, v) => a + v.euro, 0);
  const kname = id => { const p = person(id); return p ? `${p.nachname} ${p.vorname}`.trim() : '?'; };
  const zeilen = [...fg.entries()].map(([id, v]) => ({ name: kname(id), ...v, summe: v.euro })).sort((a, b) => b.euro - a.euro);
  const status = await ladeKasse(saison, art);
  const ort = id => orte.find(o => o.id === id);
  const fahrtenListe = fahrten.map(f => ({ ...f, s: sp.find(x => x.id === f.spiel_id) }))
    .filter(f => f.s && !f.s.heim && f.s.spieltag >= geldAm(f.s.anpfiff).abSpieltag && inRunde(f.s) === runde)
    .sort((a, b) => a.s.spieltag - b.s.spieltag || a.s.mannschaft - b.s.mannschaft);
  zeigeFuer('schnitt', 'kasse')(kopf + `
    <div class="umschalter">${Object.entries(RUNDEN).map(([r, t]) => `<button type="button" data-fgrunde="${r}" class="${runde === r ? 'an' : ''}">${t}</button>`).join('')}</div>
    ${zeilen.length ? `${kasseSumme(zeilen, status, saison, `${euro(geldRegel(saison).km)} je km hin und zurück für jeden Fahrer bei Auswärtsspielen. Ausgezahlt wird nach der ${RUNDEN[runde]}.`, '<button type="button" class="btn zweit" id="pdfFahrgeld">Als PDF</button>')}
      ${ab(vorstand() ? 'Wer hat es bekommen?' : 'Beträge', zeilen.map(r => kasseZeile(art, r.name, r.euro, status, `${r.fahrten} ${r.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${n2(r.km)} km`)).join(''))}
      <details class="karte"><summary>Alle Fahrten (${fahrtenListe.length})</summary>${fahrtenListe.map(f => { const o = ort(f.s.spielort_id); return `<div class="rz"><span class="t"><b>${esc(kname(f.profile_id))}</b><small>Spieltag ${f.s.spieltag}, ${MANNSCHAFTEN[f.s.mannschaft]}, ${esc(o?.name ?? 'ohne Ort')}</small></span><b class="wert">${o ? euro(o.km_einfach * 2 * geldAm(f.s.anpfiff).km) : '–'}</b></div>`; }).join('')}</details>
      <p class="ab fussz">Ganze Saison bisher: ${euro(fgSaison)}. ${hinBis ? `Hinrunde ist Spieltag 1 bis ${hinBis}, Rückrunde ab Spieltag ${hinBis + 1}` : 'Die Rückrunde beginnt nach der Hälfte der Spieltage'}, in der Saison ${saison} zählt es ab Spieltag ${geldRegel(saison).abSpieltag}. Fahrer tragen Vorstände und Sportwarte beim jeweiligen Spiel ein.</p>`
      : `<p class="ab leer">In der ${RUNDEN[runde]} sind noch keine Fahrten eingetragen.</p>`}`);
  document.querySelectorAll('[data-fgrunde]').forEach(b => b.onclick = () => { S.sub.fgRunde = b.dataset.fgrunde; schnitt(); });
  bindePdf('pdfFahrgeld', () => pdf({ titel: `Fahrgeld ${RUNDEN[runde]}`, unter: saisonZeile(saison), rechts: spieltagSpanne(fahrtenListe.map(f => f.s.spieltag)), datei: `Fahrgeld_${RUNDEN[runde]}_${saison.replace('/', '-')}_${dateiDatum()}.pdf` }, doc => {
    const summe = l => l.reduce((a, z) => a + z.euro, 0), ges = summe(zeilen), bez = kasseErledigt(zeilen, status);
    kennzahlen(doc, [[euro(ges), 'zusammen'], [euro(bez), 'ausgezahlt'], [euro(ges - bez), 'noch offen']]);
    tabelle(doc, { titel: 'Auszahlung je Fahrer', spalten: [{ kopf: 'Fahrer', fett: true }, { kopf: 'Fahrten', breite: 22, rechts: true }, { kopf: 'Kilometer', breite: 32, rechts: true }, { kopf: 'Betrag', breite: 32, rechts: true, fett: true }, { kopf: 'Ausgezahlt', breite: 36, rechts: true }],
      zeilen: zeilen.map(z => [schoenerName(z.name), z.fahrten, pdfZahl(z.km), euro(z.euro), kassenHaken(status, z.name, z.summe)]),
      fuss: ['Zusammen', zeilen.reduce((a, z) => a + z.fahrten, 0), pdfZahl(zeilen.reduce((a, z) => a + z.km, 0)), euro(ges), ''],
      hinweis: `${euro(geldRegel(saison).km)} je Kilometer für jeden Fahrer, hin und zurück ab ${ORTE.auswaerts}. In der Saison ${saison.replace('/20', '/')} zählt das Fahrgeld ab Spieltag ${geldRegel(saison).abSpieltag}. Ausgezahlt wird nach der ${RUNDEN[runde]}.` });
    // Ein Spiel je Zeile, mehrere Fahrer stehen zusammen
    const spiele = [...new Set(fahrtenListe.map(f => f.s))].map(x => ({ x, o: ort(x.spielort_id), wer: fahrtenListe.filter(f => f.s === x).map(f => schoenerName(kname(f.profile_id))) }));
    const je = z => z.o ? z.o.km_einfach * 2 * geldAm(z.x.anpfiff).km : null;
    tabelle(doc, { titel: 'Alle Fahrten', spalten: [{ kopf: 'Spieltag', breite: 17, rechts: true, grau: true }, { kopf: 'Datum', breite: 23 }, { kopf: 'Mannschaft', breite: 21 }, { kopf: 'Spielort' }, { kopf: 'Fahrer', breite: 38, fett: true }, { kopf: 'km', breite: 16, rechts: true }, { kopf: 'je Fahrer', breite: 20, rechts: true }, { kopf: 'zusammen', breite: 21, rechts: true, fett: true }], groesse: 9,
      zeilen: spiele.map(z => [z.x.spieltag, z.x.anpfiff ? new Date(z.x.anpfiff).toLocaleDateString('de-DE', { ...TZ, day: '2-digit', month: '2-digit', year: 'numeric' }) : '', MANNSCHAFTEN[z.x.mannschaft], z.o?.name ?? '–', z.wer.join('\n'), z.o ? pdfZahl(z.o.km_einfach * 2) : '–', z.o ? euro(je(z)) : '–', z.o ? euro(je(z) * z.wer.length) : '–']),
      fuss: [{ content: 'Zusammen', colSpan: 7 }, euro(spiele.reduce((a, z) => a + (je(z) ?? 0) * z.wer.length, 0))] });
  }));
}

let pdfjsLib = null;
async function pdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('./vendor/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjsLib;
}

// Text für die Ergebnis-News aus den hochgeladenen Berichten
function ergebnisMeldung(berichte) {
  const tage = [...new Set(berichte.map(b => b.spieltag))].sort((a, b) => a - b);
  const titel = `Ergebnisse Spieltag ${tage.join(' und ')}`;
  const zeilen = [], kurz = [];
  for (const b of berichte.slice().sort((a, c) => (a.mannschaft ?? 9) - (c.mannschaft ?? 9))) {
    const me = b.mannschaftsergebnis ?? {};
    const team = MANNSCHAFTEN[b.mannschaft] ?? b.unser_team;
    const mpW = me.mp_wir, mpG = me.mp_gegner;
    const ausgang = mpW == null ? '' : mpW > mpG ? 'Sieg' : mpW < mpG ? 'Niederlage' : 'Unentschieden';
    const bester = b.ergebnisse.filter(r => r.gewertet).sort((x, y) => y.ges - x.ges)[0];
    const ha = b.seite === 'heim' ? 'gegen' : 'bei';
    zeilen.push(`${team}: ${ausgang ? ausgang + ' ' : ''}${ha} ${b.gegner}` +
      (mpW != null ? `, ${zahl1(mpW)}:${zahl1(mpG)} MP` : '') + (me.holz_wir ? `, ${me.holz_wir}:${me.holz_gegner} Kegel` : '') +
      (bester ? `\nBester Spieler: ${bester.name} mit ${bester.ges} Kegel` : ''));
    kurz.push(`${team}: ${ausgang || 'gespielt'}${mpW != null ? ' ' + zahl1(mpW) + ':' + zahl1(mpG) : ''}`);
  }
  const top = berichte.flatMap(b => b.ergebnisse.filter(r => r.gewertet)).sort((x, y) => y.ges - x.ges)[0];
  const text = zeilen.join('\n\n') + (top && berichte.length > 1 ? `\n\nSpieler des Spieltags: ${top.name} mit ${top.ges} Kegel` : '') + '\n\nDie Schnittliste ist aktualisiert.';
  return { titel, text, kurz: kurz.join(' · ') + (top ? ` · Bester: ${top.name} ${top.ges}` : '') };
}

// Neue Bestleistungen: Vereinsrekord, persönliche Bestleistung (alle Jahre inkl. Historie), Saisonbestleistung
// ----- Ein Upload für alle PDFs von kegel-sport.info: Art wird am Inhalt erkannt -----
// Spielbericht (Einzelergebnisse) -> Entwurf unter Vorstand → „Spielberichte prüfen und speichern“
// Tabelle -> liga_tabellen · Liga-Einzelschnittliste -> Taktik · Vereins-Einzelschnittliste -> Historie
async function pdfArt(lib, buf) {
  const doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  // Die Verbands-PDFs haben vorne oft Werbeseiten: alle Seiten durchsehen
  for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
    const t = (await (await doc.getPage(n)).getTextContent()).items.map(i => i.str.trim()).filter(Boolean);
    if (t.includes('Spiel-ID') && t.includes('Heim')) return 'bericht';
    if (t.includes('TabP') && t.includes('Pl.')) return 'tabelle';
    if (t.some(x => /Einzelschnittliste/.test(x))) return 'schnittliste';
  }
  return null;
}
async function pdfsVerarbeiten(dateien) {
  const lib = await pdfjs();
  const vorhanden = new Set((await pruef(sb.from('spielberichte').select('ks_spiel_id'))).map(b => b.ks_spiel_id));
  const neueBerichte = [], meldungen = [];
  let ziel = null;
  for (const f of dateien) {
    try {
      const buf = await f.arrayBuffer(), daten = () => new Uint8Array(buf.slice(0));
      const art = await pdfArt(lib, buf);
      if (art === 'bericht') {
        const r = await parseSpielbericht(lib, daten(), VEREIN);
        r.schonDa = vorhanden.has(r.spiel_id);
        neueBerichte.push(r); meldungen.push(`Spielbericht ${MANNSCHAFTEN[r.mannschaft] ?? r.unser_team} ST ${r.spieltag}`);
        ziel = 'berichte';
      } else if (art === 'tabelle') {
        const r = await parseLigaTabelle(lib, daten());
        if (!r.tabelle.length || !r.spieltag) throw new Error('keine Tabelle erkannt');
        const wir = r.tabelle.find(x => istWir(x.team));
        const mann = LIGA_ZU_MANNSCHAFT[r.liga] ?? (wir ? mannschaftAusTeamname(wir.team) : null);
        if (!mann) throw new Error(`${r.liga} gehört zu keiner unserer Mannschaften`);
        await pruef(sb.from('liga_tabellen').upsert({ saison: r.saison, liga: r.liga, spieltag: r.spieltag, mannschaft: mann, stand: r.stand, daten: r,
          hochgeladen_von: S.ich.id, hochgeladen_am: new Date().toISOString() }, { onConflict: 'saison,liga,spieltag' }));
        meldungen.push(`Tabelle ${MANNSCHAFTEN[mann]} ST ${r.spieltag}${wir ? `, Platz ${wir.pl}` : ''}`);
        S.sub.tabM = mann; S.sub.tabST = null; ziel ??= 'tabelle';
      } else if (art === 'schnittliste') {
        const r = await parseLigaliste(lib, daten());
        if (!r.saison || !r.spieler.length) throw new Error('keine Einzelschnittliste erkannt');
        if (r.liga) {
          // Liga-Schnittliste: Grundlage der Taktik
          if (!(await inEinemSchritt('schnittliste_speichern', { saison_: r.saison, liga_: r.liga, spieler: r.spieler }, 'liga_spieler', 'Schnittliste'))) continue;
          meldungen.push(`Liga-Schnittliste ${r.liga}: ${r.spieler.length} Spieler (Taktik)`);
          ziel ??= 'taktik';
        } else {
          // Vereins-Schnittliste: frühere Saison für die Historie
          const eigene = r.spieler.filter(p => istWir(p.club));
          if (!eigene.length) throw new Error('keine Spieler unseres Vereins gefunden');
          if (!(await inEinemSchritt('schnittliste_speichern', { saison_: r.saison, spieler: eigene }, 'vereins_historie', 'Schnittliste'))) continue;
          meldungen.push(`Vereins-Schnittliste ${r.saison}: ${eigene.length} Spieler (Historie)`);
          S.sub.histSaison = r.saison; S.sub.hist = 'saison'; ziel ??= 'historie';
        }
      } else throw new Error('nicht erkannt – möglich sind Spielbericht, Tabelle und Einzelschnittliste von kegel-sport.info');
    } catch (err) { console.warn(err); toast(`${f.name}: ${err.message}`, true); }
  }
  if (neueBerichte.length) S.entwurf = [...(S.entwurf ?? []), ...neueBerichte];
  if (meldungen.length) toast(meldungen.join(' · ') + (neueBerichte.length ? ' – Spielberichte bitte prüfen und speichern' : ''));
  // Zum passenden Bereich springen (Spielberichte zuerst, die müssen noch bestätigt werden)
  if (ziel === 'taktik') { S.tab = 'spiele'; S.sub.aufst = 'taktik'; }
  else if (ziel) { S.tab = 'schnitt'; S.sub.schnitt = ziel; S.sub.spieler = null; }
  render();
}
const pdfFeld = (id, text = 'PDF auswählen') => `<label class="btn zweit pdfwahl voll">${symbol('laden')}${text}<input type="file" id="${id}" accept="application/pdf" multiple hidden></label>`;
const bindePdfFeld = id => { const i = document.getElementById(id); if (i) i.onchange = e => { const f = [...e.target.files]; if (f.length) pdfsVerarbeiten(f); }; };

// „Nachname Vorname“ aus dem Spielbericht als „Vorname Nachname“ (über das Profil, sonst unverändert)
const schoenerName = n => { const p = S.mitglieder.find(m => `${m.nachname} ${m.vorname}`.trim() === n); return p ? `${p.vorname} ${p.nachname}` : n; };
function bestleistungen(entwurf, vorher, hist_) {
  const neueIds = new Set(entwurf.map(b => String(b.spiel_id)));
  const alt = vorher.filter(e => !neueIds.has(String(e.spielberichte?.ks_spiel_id)))
    .map(e => ({ name: e.name, ges: e.ges, saison: saisonVon(e.spielberichte.datum) }));
  const hist = ohneLaufende(hist_, saisonVon(), alt.some(e => e.saison === saisonVon()));
  const histSaisons = new Set(hist.map(h => h.saison));
  // Saisons aus der Historie nicht doppelt zählen (die laufende kommt aus den Spielberichten)
  const altApp = alt.filter(e => !histSaisons.has(e.saison));
  let vereinsBest = Math.max(0, ...alt.map(e => e.ges), ...hist.map(h => h.max ?? 0));
  const funde = [];
  const neu = entwurf.flatMap(b => { const [d, m, y] = b.datum.split('.'); return b.ergebnisse.filter(r => r.gewertet).map(r => ({ ...r, datum: `${y}-${m}-${d}`, team: MANNSCHAFTEN[b.mannschaft] ?? '' })); })
    .sort((a, b) => a.datum.localeCompare(b.datum) || b.ges - a.ges);
  for (const r of neu) {
    const sa = saisonVon(r.datum);
    const eigene = altApp.filter(e => e.name === r.name), eigeneHist = hist.filter(h => h.name === r.name);
    // eigene Angabe im Profil zählt mit (dann braucht es keine 5 Spiele Vorlauf)
    const angabe = S.mitglieder.find(m => `${m.nachname} ${m.vorname}`.trim() === r.name)?.bestleistung ?? 0;
    const persBest = Math.max(angabe, ...eigene.map(e => e.ges), ...eigeneHist.map(h => h.max ?? 0));
    const spieleBisher = angabe ? 99 : eigene.length + eigeneHist.reduce((a, h) => a + (h.sp ?? 0), 0);
    const saisonAlt = eigene.filter(e => e.saison === sa);
    const saisonBest = Math.max(0, ...saisonAlt.map(e => e.ges));
    const nameSchoen = schoenerName(r.name);
    if (r.ges > vereinsBest && vereinsBest > 0) { funde.push({ r, art: 'Vereinsrekord', pb: r.ges > persBest, text: `${nameSchoen}: ${r.ges} Kegel – neuer Vereinsrekord! (bisher ${vereinsBest})` }); vereinsBest = r.ges; }
    else if (spieleBisher >= 5 && r.ges > persBest) funde.push({ r, art: 'persönliche Bestleistung', pb: true, text: `${nameSchoen}: ${r.ges} Kegel – persönliche Bestleistung (bisher ${persBest})` });
    else if (saisonAlt.length >= 3 && r.ges > saisonBest) funde.push({ r, art: 'Saisonbestleistung', text: `${nameSchoen}: ${r.ges} Kegel – beste Leistung der Saison (bisher ${saisonBest})` });
    altApp.push({ name: r.name, ges: r.ges, saison: sa });
  }
  if (!funde.length) return null;
  const titel = funde.some(f => f.art === 'Vereinsrekord') ? '🏆 Neuer Vereinsrekord!' : funde.length === 1 ? '🎉 Glückwunsch zur Bestleistung!' : '🎉 Glückwunsch zu den Bestleistungen!';
  return { titel, text: funde.map(f => (f.r.team ? `${f.r.team} · ` : '') + f.text).join('\n') + '\n\nHerzlichen Glückwunsch!',
    kurz: funde.map(f => `${schoenerName(f.r.name)} ${f.r.ges} (${f.art})`).join(' · '),
    // neue persönliche Bestwerte fürs Profil
    pbs: funde.filter(f => f.pb).map(f => ({ name: f.r.name, ges: f.r.ges, info: `${f.r.datum.split('-').reverse().join('.')}${f.r.team ? ', ' + f.r.team : ''}` })) };
}

async function berichte() {
  const box = $('#berichte');
  const [liste, spAlle] = await Promise.all([
    pruef(sb.from('spielberichte').select('*').order('datum', { ascending: false }).order('mannschaft')),
    pruef(sb.from('spiele').select('*').lte('anpfiff', new Date().toISOString()).order('anpfiff', { ascending: false })),
  ]);
  // Gespielte Spiele ohne Bericht (für kampflose Spiele)
  const ohneBericht = spAlle.filter(x => !liste.some(b => b.mannschaft === x.mannschaft && b.spieltag === x.spieltag && inSaison(b.datum, saisonVon(x.anpfiff))));
  const e = S.entwurf, neueDabei = e?.some(b => !b.schonDa) ? 'checked' : '';   // nur ersetzte Berichte: nicht noch einmal melden
  box.innerHTML = `
    <div class="karte"><h3>PDF hochladen</h3>
      <p class="klein">Beliebige PDFs von kegel-sport.info, auch mehrere auf einmal. Spielberichte erscheinen hier zum Prüfen.</p>
      ${pdfFeld('pdfDatei', 'PDF hochladen')}
      <details class="hilfe"><summary>ℹ️ Welche PDFs erkennt die App?</summary><p class="klein">Spielberichte erscheinen hier zum Prüfen. Tabellen stehen unter Spiele → Tabelle, die Einzelschnittliste einer Liga unter Taktik, die des Vereins unter Statistik → Mehr → Historie.</p></details></div>
    ${!e && ohneBericht.length ? `<details class="karte"><summary>Spiel ohne Spielbericht eintragen (nicht angetreten)</summary>
      <form id="kampflosForm">
        <label>Spiel<select name="spiel">${ohneBericht.map(x => `<option value="${x.id}">ST ${x.spieltag} · ${esc(MANNSCHAFTEN[x.mannschaft])} · ${x.heim ? 'gegen' : 'bei'} ${esc(x.gegner)} · ${fDatum(x.anpfiff)}</option>`).join('')}</select></label>
        <label>Ausgang<select name="ausgang"><option value="wir">Nordrach nicht angetreten (verloren)</option><option value="gegner">Gegner nicht angetreten (gewonnen)</option></select></label>
        <p class="klein">Gewertet wird mit allen Mannschaftspunkten (8:0 bzw. 6:0 bei Mixed 2) und 2:0 Tabellenpunkten. Kegel und Schnittliste bleiben unberührt.</p>
        <button class="btn">Eintragen</button></form></details>` : ''}
    ${e ? e.map((b, i) => `<div class="karte entwurf">
      <h3>${esc(MANNSCHAFTEN[b.mannschaft] ?? b.unser_team)}, Spieltag ${esc(b.spieltag)}, ${esc(b.datum)}</h3>
      <p class="klein">${b.seite === 'heim' ? 'Heimspiel gegen' : 'Auswärts bei'} ${esc(b.gegner)} (${esc(b.liga)}), Spiel-ID ${esc(b.spiel_id)}
        ${b.schonDa ? '<br><strong class="rot">Dieser Bericht ist schon gespeichert und wird ersetzt.</strong>' : ''}</p>
      ${b.mannschaftsergebnis?.holz_wir ? `<p><strong>${b.mannschaftsergebnis.holz_wir} : ${b.mannschaftsergebnis.holz_gegner} Kegel</strong>, ${zahl1(b.mannschaftsergebnis.mp_wir)} : ${zahl1(b.mannschaftsergebnis.mp_gegner)} MP, ${zahl1(b.mannschaftsergebnis.sp_wir)} : ${zahl1(b.mannschaftsergebnis.sp_gegner)} SP</p>` : ''}
      ${b.warnungen.map(w => `<p class="warnung">⚠️ ${esc(w)}</p>`).join('')}
      ${!b.mannschaft ? `<label>Mannschaft<select data-mann="${i}">${[1, 2, 3].map(m => `<option value="${m}">${MANNSCHAFTEN[m]}</option>`).join('')}</select></label>` : ''}
      <div class="tabelle"><table><thead><tr><th class="links">Name</th><th>Voll</th><th>Abr.</th><th>F</th><th>Ges.</th></tr></thead>
      <tbody>${b.ergebnisse.map((r, j) => `<tr><td class="links name">${esc(r.name)}${r.gewertet ? '' : `<small class="unter">Wechsel, ${r.bahnen} Bahnen</small>`}</td>
        <td>${r.volle}</td><td>${r.abr}</td><td>${r.pruefen ? `<input type="number" min="0" class="mini" data-fw="${i}-${j}" value="${r.fw}">` : r.fw}</td><td>${r.ges}</td></tr>`).join('')}</tbody></table></div>
    </div>`).join('') + `<div class="karte"><label class="check"><input type="checkbox" id="newsErgebnis" ${neueDabei}> Ergebnisse als News veröffentlichen</label>
      <label class="check"><input type="checkbox" id="pushSchnitt" ${neueDabei}> Push an alle</label>
      <label class="check"><input type="checkbox" id="newsBest" ${neueDabei}> Bestleistungen automatisch als News mit Push</label>
      <div class="knopfzeile"><button type="button" class="btn zweit" id="verwerfen">Verwerfen</button><button type="button" class="btn" id="speichern">Alle speichern</button></div></div>` : ''}
    ${ab('Gespeicherte Berichte', liste.map(b => `<div class="rz"><span class="t"><b>${MANNSCHAFTEN[b.mannschaft] ?? ''} ${b.heim ? 'gegen' : 'bei'} ${wieder(b.gegner)}</b><small>Spieltag ${b.spieltag}, ${new Date(b.datum).toLocaleDateString('de-DE')}${b.liga ? `, ${esc(b.liga)}` : ''}${b.hinweis ? `, <strong>${esc(b.hinweis)}</strong>` : ''}</small></span><button type="button" class="weg" data-delb="${b.id}" aria-label="Spielbericht löschen">${symbol('kreuz')}</button></div>`).join('') || '<p class="leerz">Noch keine.</p>')}`;

  $('#kampflosForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const d = formDaten(ev.target);
    const x = spAlle.find(y => y.id === +d.spiel); if (!x) return;
    const mp = x.mannschaft === 3 ? 6 : 8, wirWeg = d.ausgang === 'wir';
    await pruef(sb.from('spielberichte').insert({ ks_spiel_id: `ohne-bericht-spiel-${x.id}`, datum: berlinIso(x.anpfiff),
      spieltag: x.spieltag, liga: LIGA_VON[x.mannschaft] ?? '', mannschaft: x.mannschaft, heim: x.heim, gegner: x.gegner,
      mp_wir: wirWeg ? 0 : mp, mp_gegner: wirWeg ? mp : 0, tp_wir: wirWeg ? 0 : 2, tp_gegner: wirWeg ? 2 : 0,
      hinweis: wirWeg ? 'Nordrach nicht angetreten' : 'Gegner nicht angetreten', hochgeladen_von: S.ich.id }), 'Eingetragen');
    berichte();
  });
  bindePdfFeld('pdfDatei');
  $('#verwerfen')?.addEventListener('click', () => { S.entwurf = null; berichte(); });
  $('#speichern')?.addEventListener('click', async () => {
    document.querySelectorAll('[data-fw]').forEach(inp => { const [i, j] = inp.dataset.fw.split('-'); S.entwurf[i].ergebnisse[j].fw = +inp.value; });
    document.querySelectorAll('[data-mann]').forEach(sel => { S.entwurf[sel.dataset.mann].mannschaft = +sel.value; });
    // Bisherige Ergebnisse für die Bestleistungs-Prüfung (vor dem Speichern laden)
    const [vorherErg, histMax] = $('#newsBest')?.checked ? await Promise.all([
      alleZeilen(() => sb.from('ergebnisse').select('name, ges, gewertet, spielberichte(datum, ks_spiel_id)').eq('gewertet', true).order('id')),
      alleZeilen(() => sb.from('vereins_historie').select('name, saison, sp, max').order('saison').order('name')),
    ]) : [null, null];
    const zeilen = S.entwurf.map(b => ({ ks_spiel_id: b.spiel_id, datum: b.datum.split('.').reverse().join('-'), spieltag: b.spieltag, liga: b.liga ?? '',
      mannschaft: b.mannschaft, heim: b.seite === 'heim', gegner: b.gegner, ...(b.mannschaftsergebnis ?? {}),
      ergebnisse: b.ergebnisse.map(({ name, gewertet, volle, abr, fw, ges, bahnen, sp = null, mp = null }) => ({ name, gewertet, volle, abr, fw, ges, bahnen, sp, mp })) }));
    if (!await inEinemSchritt('spielberichte_speichern', { berichte: zeilen }, 'spielberichte', 'Spielberichte')) return;   // Entwurf bleibt stehen
    zwischenWeg('ergebnisse');
    toast(`${S.entwurf.length} Bericht(e) gespeichert`);
    // Abgeholte PDFs dieser Berichte sind erledigt
    const meldung = ergebnisMeldung(S.entwurf);
    if ($('#newsErgebnis').checked) await pruef(sb.from('news').insert({ titel: meldung.titel, text: meldung.text, erstellt_von: S.ich.id }));
    let rueckGesendet = false;
    if ($('#pushSchnitt').checked) {
      // alle bisher gespielten Spiele dieses Spieltags haben einen Bericht? -> einmalig Wochenend-Rückblick pushen
      const rb = await rueckblick(6);
      if (rb) {
        const sp = await pruef(sb.from('spiele').select('id, anpfiff, spieltag').eq('spieltag', rb.spieltag).lte('anpfiff', new Date().toISOString()));
        const fertig = sp.filter(x => saisonVon(x.anpfiff) === rb.saison).length <= rb.zeilen.length;
        const schl = `rueckblick-${rb.saison}-${rb.spieltag}`;
        const schon = (await pruef(sb.from('meldungen').select('schluessel').eq('schluessel', schl))).length;
        if (fertig && !schon) {
          await pruef(sb.from('meldungen').insert({ schluessel: schl }));
          await sendePush(`🎳 Rückblick Spieltag ${rb.spieltag}`, rueckblickKurz(rb), '?tab=news', null, 'ergebnisse', 'ergebnisse');
          rueckGesendet = true;
        }
      }
      if (!rueckGesendet) await sendePush(meldung.titel, meldung.kurz, $('#newsErgebnis').checked ? '?tab=news' : '?tab=schnitt', null, 'ergebnisse', 'ergebnisse');
    }
    if (vorherErg) {
      const best = bestleistungen(S.entwurf, vorherErg, histMax);
      if (best) {
        await pruef(sb.from('news').insert({ titel: best.titel, text: best.text, erstellt_von: S.ich.id, art: 'bestleistung' }));
        // persönliche Bestleistung im Profil hochsetzen
        for (const pb of best.pbs) {
          const m = S.mitglieder.find(x => `${x.nachname} ${x.vorname}`.trim() === pb.name);
          if (m && (m.bestleistung ?? 0) < pb.ges) { await sb.from('profiles').update({ bestleistung: pb.ges, bestleistung_info: pb.info }).eq('id', m.id); m.bestleistung = pb.ges; m.bestleistung_info = pb.info; }
        }
        await sendePush(best.titel, best.kurz, '?tab=news', null, 'ergebnisse', 'bestleistung');
        toast(best.titel);
      }
    }
    S.entwurf = null; berichte();
  });
  document.querySelectorAll('[data-delb]').forEach(b => b.onclick = async () => {
    if (!confirm('Bericht und seine Ergebnisse löschen?')) return;
    await pruef(sb.from('spielberichte').delete().eq('id', b.dataset.delb), 'Gelöscht'); berichte();
  });
}

// ---------- Arbeitseinsatz ----------
const FREI = '__frei';
const helferName = p => p.profile_id ? name(person(p.profile_id)) : p.name_frei;
const zeitText = e => e.von ? `${e.von.slice(0, 5)}${e.bis ? '–' + e.bis.slice(0, 5) : ''} Uhr` : '';

// Ein Einsatz oder alle anstehenden als PDF, mit freien Zeilen zum Nachtragen von Hand
function einsatzPdf(einsaetze, pers, datei) {
  const tagE = e => isoTag(e.datum), einer = einsaetze.length === 1 ? einsaetze[0] : null;
  return pdf({ titel: einer ? einer.titel : 'Arbeitseinsätze', unter: einer ? 'Arbeitseinsatz' : '', rechts: einer ? tagText(tagE(einer)) : '', datei }, doc => einsaetze.forEach(e => {
    const leute = pers.filter(p => p.einsatz_id === e.id), zeilen = Math.max(leute.length + 3, 8);
    platz(doc, Math.min(28 + (e.ort ? 7 : 0) + (e.beschreibung ? 9 + e.beschreibung.length / 20 : 0) + zeilen * 9.5, 235));   // Kopf und Liste bleiben zusammen
    if (!einer) ueberschrift(doc, e.titel);
    angaben(doc, [['Wann', [tagLang(tagE(e)), zeitText(e)].filter(Boolean).join(', ')], ['Ort', e.ort]], e.beschreibung);
    tabelle(doc, { groesse: 11, hoch: 9.5, spalten: [{ kopf: 'Nr.', breite: 13, rechts: true, grau: true }, { kopf: 'Name', breite: 80, fett: true }, { kopf: 'Aufgabe' }],
      zeilen: Array.from({ length: zeilen }, (_, i) => { const p = leute[i]; return [i + 1, p ? helferName(p) + (p.profile_id ? '' : ' (Helfer)') : '', p?.aufgabe ?? '']; }) });
  }));
}

// Formularinhalt in den Entwurf übernehmen (damit nichts verloren geht, wenn Zeilen dazukommen)
function einsatzEntwurfLesen(form) {
  const fd = new FormData(form), d = Object.fromEntries(fd);
  const personen = [];
  for (let i = 0; fd.has('p' + i); i++) {
    const v = fd.get('p' + i), frei = (fd.get('f' + i) ?? '').trim();
    personen.push({ profile_id: v && v !== FREI ? v : null, name_frei: v === FREI ? frei : '', aufgabe: (fd.get('a' + i) ?? '').trim(), frei: v === FREI });
  }
  return { id: d.id ? +d.id : null, titel: d.titel, datum: d.datum, von: d.von || null, bis: d.bis || null, ort: d.ort, beschreibung: d.beschreibung, erin: d.erin, erin_zeit: d.erin_zeit,
    personen, vorlage: d.vorlage === 'on', vorlageName: d.vorlageName ?? '' };
}

// ---------- Termine: Übersicht, Vereinstermine, Arbeitseinsätze, Geburtstage ----------
// Übersicht nach Monaten, dahinter eigene Seiten für Vereinstermine (mit Zusagen), Arbeitseinsätze und Geburtstage
const TERMIN_SEITEN = { termine: 'Vereinstermine', einsaetze: 'Arbeitseinsätze', geburtstage: 'Geburtstage' };
function terminKopf() {
  const sub = S.sub.termine ?? 'uebersicht';
  if (sub === 'uebersicht') return seitenkopf('Termine', 'Verein', 'verein');
  return `${seitenkopf(TERMIN_SEITEN[sub], 'Termine', 'einsatz', { termine: 'uebersicht', terminEdit: null, terminNeu: false })}
    ${sub === 'termine' && vorstand() ? `${S.sub.terminEdit || S.sub.terminNeu ? '' : `<div class="knopfleiste"><button type="button" class="btn voll" data-tneu>Neuer Termin</button></div>`}${terminFormHtml()}` : ''}`;
}
// Formular für neuen oder zu bearbeitenden Termin (S.sub.terminEdit)
function terminFormHtml() {
  const t = S.sub.terminEdit, w = (x, f) => t && x ? esc(f(x)) : '';
  const zeit = x => fZeit(x), tag = x => berlinIso(x);
  return `<div class="karte vpanel" id="terminNeuBox" ${S.sub.terminNeu || t ? '' : 'hidden'}><h3>${t ? 'Termin bearbeiten' : 'Neuer Termin'}</h3>
      <form id="terminForm"><label>Was<input name="titel" required maxlength="120" placeholder="z. B. Weihnachtsfeier" value="${t ? esc(t.titel) : ''}"></label>
      <div class="zwei"><label>Datum<input type="date" name="datum" required value="${w(t?.beginn, tag)}"></label><label>Uhrzeit<input type="time" name="zeit" required value="${t ? w(t.beginn, zeit) : '19:00'}"></label></div>
      <div class="zwei"><label>Endet am (optional)<input type="date" name="ende_datum" value="${w(t?.ende, tag)}"></label><label>um<input type="time" name="ende_zeit" value="${w(t?.ende, zeit)}"></label></div>
      <p class="klein grau">Für mehrtägige Termine (z. B. Vereinsausflug) das Enddatum eintragen. Ohne Uhrzeit gilt der Termin bis zum Ende des Tages.</p>
      <label>Ort<input name="ort" placeholder="z. B. Kegelstüble" value="${t ? esc(t.ort ?? '') : ''}"></label>
      <label>Beschreibung (optional)<textarea name="beschreibung" rows="3">${t ? esc(t.beschreibung ?? '') : ''}</textarea></label>
      <label>Zusagen bis (optional)<input type="date" name="zusage_bis" value="${t?.zusage_bis ?? ''}"></label>
      ${erinnerungHtml(t, t ? erinnerungStandard({ tag: berlinIso(t.beginn), frist: t.zusage_bis }) : null)}
      <label class="check"><input type="checkbox" name="push" ${t ? '' : 'checked'}> ${t ? 'Push an alle: Termin geändert' : 'Push an alle senden'}</label>
      <div class="knopfzeile"><button type="button" class="btn zweit" id="terminAbbruch">Abbrechen</button><button class="btn">${t ? 'Speichern' : 'Termin anlegen'}</button></div></form></div>`;
}
function bindeTerminKopf() {
  $('[data-tneu]')?.addEventListener('click', () => { S.sub.terminNeu = true; termineTab(); });
  if (S.sub.terminNeu) $('#terminNeuBox input')?.focus();
  S.sub.terminNeu = false;
}
function springe() {
  const sel = S.sub.springe; S.sub.springe = null;
  if (!sel) return;
  const el = document.querySelector(sel);
  if (el) { el.scrollIntoView({ behavior: SANFT, block: 'start' }); el.classList.add('aufleuchten'); }
}

const ladeVereinstermine = () => Promise.all([pruef(sb.from('termine').select('*').order('beginn')), pruef(sb.from('termin_antworten').select('*'))]);
const ladeMeinTraining = regel => pruef(sb.from('training').select('uhrzeit, datum').eq('profile_id', S.ich.id).gte('datum', isoPlus(regel, -1)).lte('datum', isoPlus(regel, 4)));
// Übersicht; die Grenze ohne Uhrzeit, sonst legt der Service Worker die Antwort nicht ab
function ladeTermine(regel) {
  const vor60 = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  return [
    pruef(sb.from('spiele').select('*').gte('anpfiff', vor60).order('anpfiff')),
    pruef(sb.from('spielorte').select('id, name, minuten_einfach')),
    pruef(sb.from('aufstellung').select('spiel_id, position').eq('profile_id', S.ich.id)),
    pruef(sb.from('verfuegbarkeit').select('saison, spieltag, status, nur_tag').eq('profile_id', S.ich.id)),
    pruef(sb.from('termine').select('*').gte('beginn', vor60).order('beginn')),
    pruef(sb.from('termin_antworten').select('termin_id, profile_id, status, personen')),
    pruef(sb.from('einsaetze').select('*').gte('datum', vor60).order('datum')),
    pruef(sb.from('einsatz_personen').select('einsatz_id, profile_id')),
    pruef(sb.from('training_tage').select('*').eq('regeltag', regel)),
    ladeMeinTraining(regel),
  ];
}
async function termineTab() {
  const sub = S.sub.termine ?? 'uebersicht';
  if (sub === 'einsaetze') return einsatz();
  if (sub === 'termine') {
    const [termine, antworten] = await ladeVereinstermine();
    zeigeFuer('einsatz')(terminKopf() + (termine.length ? termineHtml(termine, antworten) : '<p class="ab leer">Noch keine Vereinstermine.</p>'));
    bindeTerminKopf(); bindeTermine(termine, antworten); springe();
    return;
  }
  if (sub === 'geburtstage') {
    const feste = anstehendeFeste(S.mitglieder.filter(m => m.freigegeben || !m.konto), 366);
    const alter = f => f.datum.getFullYear() - Number(f.p.geburtstag.slice(0, 4));
    zeigeFuer('einsatz')(terminKopf() + (feste.length ? agendaHtml(feste.map(f => ({
      datum: f.datum, art: 'geb', titel: f.art === 'geburtstag' ? `${esc(name(f.p))} wird ${alter(f)}` : `${esc(name(f.p))} ist ${f.jahre} Jahre im Verein`,
      info: f.inTagen === 0 ? 'heute' : f.inTagen === 1 ? 'morgen' : `in ${f.inTagen} Tagen`,
    }))) : '<p class="ab leer">Keine Geburtstage eingetragen. Jeder kann seinen unter Verein → Einstellungen → Meine Daten eintragen.</p>'));
    return;
  }
  // Übersicht: alles mit Datum, nach Monat
  const regel = trainingstag();
  const [spAlle, orte, aufMein, verfMein, termine, antworten, einsaetze, pers, trTage, trMein] = await Promise.all(ladeTermine(regel));
  const jetzt = Date.now();
  const e = [];
  const tr = trainingAus(regel, trTage[0]), meinTr = trMein.filter(x => x.datum === tr.tag);
  if (S.ich.rolle !== 'passiv' && !tr.ausfall && tr.tag >= heuteIso()) e.push({ datum: new Date(`${tr.tag}T${meinTr[0]?.uhrzeit ?? Math.min(...UHRZEITEN)}:00`), art: 'training', titel: 'Training',
    info: meinTr.length ? `du kommst um ${meinTr.map(x => x.uhrzeit).join(' und ')} Uhr` : 'noch nicht eingetragen', status: !meinTr.length && umfrageOffen(new Date(), tr.tag) ? ['off', 'antworten'] : null, ziel: zu('training', { training: 'umfrage' }) });
  // Spiele eines Tages stehen in einer Zeile
  const spTage = new Map();
  for (const s of spAlle) if (s.anpfiff) { const k = `${berlinIso(s.anpfiff)}|${s.spieltag}`; spTage.set(k, [...(spTage.get(k) ?? []), s]); }
  for (const l of spTage.values()) {
    const s = l[0], meins = l.map(x => [x, aufMein.find(y => y.spiel_id === x.id)]).filter(([, y]) => y);
    const v = statusAm(verfMein.find(x => x.saison === saisonVon(s.anpfiff) && x.spieltag === s.spieltag), berlinIso(s.anpfiff));
    e.push({ datum: new Date(s.anpfiff), art: 'sp', titel: `Spieltag ${s.spieltag}`,
      info: l.map(x => { const o = orte.find(y => y.id === x.spielort_id); return `${fZeit(x.anpfiff)} ${MANNSCHAFTEN[x.mannschaft]}${!x.heim && o ? `, Abfahrt ${fZeit(abfahrt(x.anpfiff, o.minuten_einfach))}` : ''}`; }).join('<br>'),
      status: v === 'nein' ? ['grau', 'abgesagt'] : meins.length ? ['ok', meins.some(([, y]) => y.position < 7) ? 'du spielst' : 'Ersatz'] : null,
      ziel: zu('spiele', { aufst: 'spieltag', spiel: null, saison: saisonVon(s.anpfiff), spieltag: s.spieltag }) });
  }
  for (const t of termine) {
    const an = antworten.filter(x => x.termin_id === t.id), m = an.find(x => x.profile_id === S.ich.id);
    const kommen = an.filter(x => x.status === 'ja').reduce((n, x) => n + x.personen, 0);
    const offen = new Date(t.beginn) > jetzt && !(t.zusage_bis && new Date(t.zusage_bis + 'T23:59:59') < jetzt);
    const mehrtag = t.ende && !tagGleich(t.beginn, t.ende);
    e.push({ datum: new Date(t.beginn), bis: t.ende ? new Date(t.ende) : null, art: 'termin', titel: esc(t.titel),
      info: `${fZeit(t.beginn)}${mehrtag ? ` Uhr bis ${tagMonat(t.ende)}` : t.ende ? ` bis ${fZeit(t.ende)} Uhr` : ' Uhr'}${t.ort ? `, ${esc(t.ort)}` : ''}${kommen ? `, ${kommen} ${kommen === 1 ? 'kommt' : 'kommen'}` : ''}`,
      status: m ? { ja: ['ok', 'du kommst'], vielleicht: ['grau', 'vielleicht'], nein: ['grau', 'du kommst nicht'] }[m.status] : offen ? ['off', 'antworten'] : null,
      ziel: zu('einsatz', { termine: 'termine', springe: `[data-termin-karte="${t.id}"]` }) });
  }
  for (const x of einsaetze) {
    const leute = pers.filter(p => p.einsatz_id === x.id);
    e.push({ datum: new Date(x.datum + 'T' + (x.von ?? '12:00')), art: 'einsatz', titel: esc(x.titel),
      info: `${x.von ? zeitText(x) : 'ganztags'}${x.ort ? `, ${esc(x.ort)}` : ''}, ${leute.length} Helfer`,
      status: leute.some(p => p.profile_id === S.ich.id) ? ['ok', 'du bist dabei'] : null,
      ziel: zu('einsatz', { termine: 'einsaetze', springe: `[data-einsatz-karte="${x.id}"]` }) });
  }
  for (const f of anstehendeFeste(S.mitglieder.filter(m => m.freigegeben || !m.konto), 120)) {
    e.push({ datum: f.datum, art: 'geb', titel: f.art === 'geburtstag' ? `${esc(name(f.p))} wird ${f.datum.getFullYear() - Number(f.p.geburtstag.slice(0, 4))}` : `${esc(name(f.p))} ist ${f.jahre} Jahre im Verein`, info: '' });
  }
  const grenze = jetzt - 6 * 3600000;
  const endeVon = x => (x.bis ?? x.datum).getTime();
  const kommend = e.filter(x => endeVon(x) >= grenze || x.art === 'geb'), vorbei = e.filter(x => endeVon(x) < grenze && x.art !== 'geb').reverse();
  zeigeFuer('einsatz')(terminKopf() + (kommend.length ? agendaHtml(kommend) : '<p class="ab leer">Nichts geplant.</p>')
    + ab('', `${rz('In den Handy-Kalender', { sym: 'kalender', ziel: zu('profil', { profil: 'kalender' }) })}${rz('Vereinstermine mit Zusagen', { sym: 'haken', ziel: zu('einsatz', { termine: 'termine' }) })}${rz('Arbeitseinsätze', { sym: 'werkzeug', ziel: zu('einsatz', { termine: 'einsaetze' }) })}${rz('Alle Geburtstage', { sym: 'torte', ziel: zu('einsatz', { termine: 'geburtstage' }) })}`)
    + (vorbei.length ? `<details class="karte"><summary>Vergangene (${vorbei.length})</summary>${agendaHtml(vorbei, false, true)}</details>` : ''));
}
// Liste nach Monaten: { datum, art, titel, info, status: [klasse, text], ziel }; innen: ohne eigene Abschnitte je Monat
function agendaHtml(eintraege, sortieren = true, innen = false) {
  const l = sortieren ? eintraege.slice().sort((x, y) => x.datum - y.datum) : eintraege, monate = new Map();
  for (const x of l) {
    const m = x.datum.toLocaleDateString('de-DE', { ...TZ, month: 'long', year: 'numeric' }), art = { ok: '', off: 'du', grau: 'still' };
    const z = rz(x.titel, { links: `<span class="dat"><b>${x.datum.toLocaleDateString('de-DE', { ...TZ, day: 'numeric' })}</b><small>${x.datum.toLocaleDateString('de-DE', { ...TZ, weekday: 'short' }).replace('.', '')}</small></span>`,
      unter: x.info, rechts: x.status ? `<span class="marke ${art[x.status[0]]}">${x.status[1]}</span>` : '', ziel: x.ziel ?? '' });
    monate.set(m, (monate.get(m) ?? '') + z);
  }
  return [...monate].map(([m, h]) => innen ? `<h3>${m}</h3>${h}` : ab(m, h)).join('');
}

const ladeArbeitseinsaetze = () => Promise.all([
  pruef(sb.from('einsaetze').select('*').order('datum')),
  pruef(sb.from('einsatz_personen').select('*').order('id')),
  pruef(sb.from('einsatz_vorlagen').select('*').order('name')),
]);
async function einsatz() {
  const [liste, pers, vorlagen] = await ladeArbeitseinsaetze();
  const heute = heuteIso();
  const kommend = liste.filter(e => e.datum >= heute), vorbei = liste.filter(e => e.datum < heute).reverse();
  const karte = e => {
    const leute = pers.filter(p => p.einsatz_id === e.id);
    const ich = leute.some(p => p.profile_id === S.ich.id);
    return `<div class="karte feed ${ich ? 'markiert' : ''}" data-einsatz-karte="${e.id}">
      ${vorstand() ? `<details class="mehr"><summary aria-label="Mehr">···</summary><div class="mehrmenue"><button class="link" data-edit="${e.id}">Bearbeiten</button><button class="link" data-kopie="${e.id}">Als Vorlage nutzen</button><button class="link rot" data-dele="${e.id}">Löschen</button></div></details>` : ''}
      <h3>${esc(e.titel)}</h3>
      <p class="termininfo">${wochentag(isoTag(e.datum))}, ${tagMonat(isoTag(e.datum))}${e.von ? `, ${zeitText(e)}` : ''}${e.ort ? `, ${esc(e.ort)}` : ''}</p>${ich ? '<span class="marke du">du bist eingeteilt</span>' : ''}
      ${e.beschreibung ? `<p class="text">${esc(e.beschreibung).replace(/\n/g, '<br>')}</p>` : ''}
      <ul class="namen">${leute.map(p => `<li>${esc(helferName(p))}${p.profile_id ? '' : ' <span class="badge grau">Helfer</span>'}${p.aufgabe ? `<span class="grau">, ${esc(p.aufgabe)}</span>` : ''}</li>`).join('') || '<li class="frei">Noch niemand eingeteilt</li>'}</ul>
      ${e.datum >= heute ? erinnerungZeile(e) : ''}
      <div class="einsatzfuss"><button type="button" class="btn zweit klein" data-epdf="${e.id}">Als PDF</button></div>
    </div>`;
  };
  const f = S.sub.einsatzForm;
  const zeilen = f?.personen ?? [];
  const zeilenZahl = Math.max(S.sub.einsatzZeilen ?? 0, 6, zeilen.length + 1);
  const zeile = (p, i) => {
    const frei = p && (p.frei || (!p.profile_id && p.name_frei));
    return `<div class="helfer"><select name="p${i}" data-helfer="${i}">${personOptionen(p?.profile_id, '–', null, waehlbar())}<option value="${FREI}" ${frei ? 'selected' : ''}>✏️ Name eingeben (Helfer)</option></select>
      <input name="f${i}" placeholder="Name des Helfers" value="${esc(p?.name_frei ?? '')}" class="${frei ? '' : 'versteckt'}">
      <input name="a${i}" placeholder="Aufgabe" value="${esc(p?.aufgabe ?? '')}"></div>`;
  };
  if (S.sub.einsatzNeu) { S.sub.einsatzNeu = false; S.sub.einsatzOffen = true; }
  zeigeFuer('einsatz')(`${terminKopf()}
    ${vorstand() ? `<details class="karte" ${f || S.sub.einsatzOffen ? 'open' : ''} id="einsatzBox"><summary>${f?.id ? 'Einsatz bearbeiten' : 'Neuer Arbeitseinsatz'}</summary>
      ${!f?.id && vorlagen.length ? `<label>Aus Vorlage<select id="vorlageWahl"><option value="">– leer beginnen –</option>${vorlagen.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select></label>` : ''}
      <form id="einsatzForm"><input type="hidden" name="id" value="${f?.id ?? ''}">
        <label>Titel<input name="titel" value="${esc(f?.titel ?? '')}" required></label>
        <div class="drei"><label>Datum<input type="date" name="datum" value="${f?.datum ?? ''}" required></label>
        <label>von<input type="time" name="von" value="${f?.von?.slice(0, 5) ?? ''}"></label><label>bis<input type="time" name="bis" value="${f?.bis?.slice(0, 5) ?? ''}"></label></div>
        <label>Ort<input name="ort" value="${esc(f?.ort ?? '')}"></label>
        <label>Beschreibung<textarea name="beschreibung" rows="3">${esc(f?.beschreibung ?? '')}</textarea></label>
        <p class="klein">Einteilung: Mitglied wählen oder „✏️ Name eingeben“ für Helfer von außerhalb. Aufgabe optional.</p>
        ${Array.from({ length: zeilenZahl }, (_, i) => zeile(zeilen[i], i)).join('')}
        <button type="button" class="btn zweit klein" id="mehrZeilen">+ 3 weitere Zeilen</button>
        ${erinnerungHtml(f, f?.datum ? erinnerungStandard({ tag: f.datum, einsatz: true }) : null)}
        <label class="check"><input type="checkbox" name="push" ${f?.pushAus ? '' : 'checked'}> Eingeteilte Mitglieder per Push benachrichtigen</label>
        <label class="check"><input type="checkbox" name="vorlage" id="alsVorlage" ${f?.vorlage ? 'checked' : ''}> Auch als Vorlage speichern</label>
        <input name="vorlageName" id="vorlageName" placeholder="Name der Vorlage, z. B. Bahnpflege" value="${esc(f?.vorlageName ?? '')}" class="${f?.vorlage ? '' : 'versteckt'}">
        <div class="knopfzeile">${f ? '<button type="button" class="btn zweit" id="abbr">Abbrechen</button>' : ''}<button class="btn">Speichern</button></div>
      </form></details>
      ${vorlagen.length ? `<details class="karte"><summary>Vorlagen (${vorlagen.length})</summary>
        ${vorlagen.map(v => `<div class="zeile-karte"><span><strong>${esc(v.name)}</strong><br><span class="klein grau">${esc(v.titel)}${v.von ? ' · ' + zeitText(v) : ''} · ${v.personen.length} Personen</span></span>
          <span><button class="btn klein" data-vnutzen="${v.id}">Nutzen</button> <button class="link rot" data-vweg="${v.id}">Löschen</button></span></div>`).join('')}</details>` : ''}` : ''}
    ${kommend.map(karte).join('') || '<p class="ab leer">Keine Einsätze geplant.</p>'}
    ${kommend.length > 1 ? ab('', rz('Alle anstehenden als PDF', { sym: 'laden', ziel: 'id="pdfEinsaetze"', pfeil: '' })) : ''}
    ${vorbei.length ? `<details class="karte"><summary>Vergangene Einsätze (${vorbei.length})</summary>${vorbei.map(karte).join('')}</details>` : ''}`);
  S.sub.einsatzOffen = false;
  bindeTerminKopf();
  springe();

  const form = $('#einsatzForm'), eStd = () => erinnerungStandard({ tag: form.datum.value, einsatz: true });
  bindeErinnerung(form, eStd, 'alle Eingeteilten', 'Am Vorabend um 18 Uhr.');
  const ausVorlage = v => {
    S.sub.einsatzForm = { titel: v.titel, datum: '', von: v.von, bis: v.bis, ort: v.ort, beschreibung: v.beschreibung,
      personen: (v.personen ?? []).filter(p => !p.profile_id || person(p.profile_id)), vorlageName: v.name };
    S.sub.einsatzZeilen = 0; einsatz(); scrollTo(0, 0);
  };
  $('#vorlageWahl')?.addEventListener('change', e => { const v = vorlagen.find(x => x.id === +e.target.value); if (v) ausVorlage(v); });
  document.querySelectorAll('[data-vnutzen]').forEach(b => b.onclick = () => ausVorlage(vorlagen.find(x => x.id === +b.dataset.vnutzen)));
  document.querySelectorAll('[data-vweg]').forEach(b => b.onclick = async () => {
    if (!confirm('Vorlage löschen?')) return;
    await pruef(sb.from('einsatz_vorlagen').delete().eq('id', +b.dataset.vweg), 'Vorlage gelöscht'); einsatz();
  });
  document.querySelectorAll('[data-helfer]').forEach(sel => sel.onchange = () => {
    const inp = form.querySelector(`[name=f${sel.dataset.helfer}]`);
    inp.classList.toggle('versteckt', sel.value !== FREI); if (sel.value === FREI) inp.focus();
  });
  $('#alsVorlage')?.addEventListener('change', e => {
    const n = $('#vorlageName'); n.classList.toggle('versteckt', !e.target.checked);
    if (e.target.checked && !n.value) n.value = form.titel.value;
  });
  $('#mehrZeilen')?.addEventListener('click', () => {
    S.sub.einsatzForm = { ...einsatzEntwurfLesen(form), pushAus: !form.push.checked };
    S.sub.einsatzZeilen = form.querySelectorAll('.helfer').length + 3; einsatz();
  });
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    const e = liste.find(x => x.id === +b.dataset.edit);
    S.sub.einsatzForm = { ...e, personen: pers.filter(p => p.einsatz_id === e.id) }; S.sub.einsatzZeilen = 0; einsatz(); scrollTo(0, 0);
  });
  document.querySelectorAll('[data-kopie]').forEach(b => b.onclick = () => {
    const e = liste.find(x => x.id === +b.dataset.kopie);
    S.sub.einsatzForm = { titel: e.titel, datum: '', von: e.von, bis: e.bis, ort: e.ort, beschreibung: e.beschreibung,
      personen: pers.filter(p => p.einsatz_id === e.id).map(({ profile_id, name_frei, aufgabe }) => ({ profile_id, name_frei, aufgabe })) };
    S.sub.einsatzZeilen = 0; einsatz(); scrollTo(0, 0); toast('Übernommen, bitte Datum eintragen');
  });
  $('#abbr')?.addEventListener('click', () => { S.sub.einsatzForm = null; S.sub.einsatzZeilen = 0; einsatz(); });
  document.querySelectorAll('[data-dele]').forEach(b => b.onclick = async () => {
    if (!confirm('Einsatz löschen?')) return;
    await pruef(sb.from('einsaetze').delete().eq('id', b.dataset.dele), 'Gelöscht'); einsatz();
  });
  document.querySelectorAll('[data-epdf]').forEach(b => bindePdf(b.id = 'epdf' + b.dataset.epdf, () => {
    const e = liste.find(x => x.id === +b.dataset.epdf);
    return einsatzPdf([e], pers, `Arbeitseinsatz_${dateiName(e.titel)}_${e.datum}.pdf`);
  }));
  bindePdf('pdfEinsaetze', () => einsatzPdf(kommend, pers, `Arbeitseinsaetze_${dateiDatum()}.pdf`));
  form?.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = einsatzEntwurfLesen(form), push = new FormData(form).get('push') === 'on';
    if (d.personen.some(p => p.frei && !p.name_frei)) return toast('Bitte bei „Name eingeben“ auch einen Namen eintragen.', true);
    const helfer = [];
    for (const p of d.personen) {
      if (!p.profile_id && !p.name_frei) continue;
      if (p.profile_id && helfer.some(h => h.profile_id === p.profile_id)) continue;
      helfer.push({ profile_id: p.profile_id, name_frei: p.name_frei, aufgabe: p.aufgabe });
    }
    if (d.von && d.bis && d.bis <= d.von && !confirm(`Der Einsatz endet um ${d.bis.slice(0, 5)} Uhr, also am nächsten Tag?`)) return;
    const erinnerung_am = erinnerungAus(form, eStd(), berlinZeit(`${d.datum}T${d.von || '23:59'}`), liste.find(x => x.id === d.id));
    if (erinnerung_am === undefined) return;
    const row = { titel: d.titel, datum: d.datum, von: d.von, bis: d.bis, ort: d.ort, beschreibung: d.beschreibung, erinnerung_am };
    const vorher = pers.filter(p => p.einsatz_id === d.id).map(p => p.profile_id), vn = d.vorlage ? d.vorlageName.trim() || d.titel : '';
    // Vorlage zuerst: klappt der Einsatz danach nicht, legt ein zweiter Versuch nichts doppelt an
    if (vn) await pruef(sb.from('einsatz_vorlagen').upsert({ name: vn, titel: d.titel, von: d.von, bis: d.bis, ort: d.ort, beschreibung: d.beschreibung, personen: helfer }, { onConflict: 'name' }));
    if (!(await inEinemSchritt('einsatz_speichern', { einsatz: { ...row, id: d.id }, helfer }, 'einsaetze', 'Arbeitseinsatz'))) return;
    toast(vn ? `Gespeichert, Vorlage „${vn}“ angelegt` : 'Gespeichert');
    const neu = helfer.map(h => h.profile_id).filter(p => p && !vorher.includes(p));
    if (push && neu.length) await sendePush('Arbeitseinsatz: ' + d.titel, `Du bist eingeteilt am ${fDatum(d.datum + 'T12:00:00Z')}${d.von ? ' ab ' + d.von.slice(0, 5) + ' Uhr' : ''}.`, '?tab=einsatz&sub=einsaetze', neu, null, 'arbeitseinsatz');
    // schon Eingeteilte erfahren von neuem Datum, neuer Uhrzeit oder neuem Ort
    const war = liste.find(x => x.id === d.id), hm = t => t?.slice(0, 5) ?? '', bleibt = [...new Set(helfer.map(h => h.profile_id).filter(p => p && vorher.includes(p)))];
    if (push && bleibt.length && war && (war.datum !== d.datum || hm(war.von) !== hm(d.von) || hm(war.bis) !== hm(d.bis) || (war.ort ?? '') !== (d.ort ?? '')))
      await sendePush('Arbeitseinsatz geändert: ' + d.titel, `Jetzt am ${fDatum(d.datum + 'T12:00:00Z')}${d.von ? `, ${zeitText(d)}` : ''}${d.ort ? `, ${d.ort}` : ''}.`, '?tab=einsatz&sub=einsaetze', bleibt, null, 'arbeitseinsatz');
    S.sub.einsatzForm = null; S.sub.einsatzZeilen = 0; einsatz();
  });
}

// ---------- Profil, Push, Verwaltung ----------
// ----- Mein Konto: eigenes Fehlwurf-Geld und Fahrgeld -----
async function meinKonto() {
  const ich = `${S.ich.nachname} ${S.ich.vorname}`.trim();
  const [ergAlle, daten, kasse] = await Promise.all([
    alleZeilen(() => sb.from('ergebnisse').select('name, gewertet, fw, ges, volle, abr, bahnen, spielberichte(heim, mannschaft, spieltag, datum, gegner)').eq('name', ich).order('id')),
    ladeSpiele(),
    pruef(sb.from('kasse_status').select('*').eq('name', ich)),
  ]);
  const erledigt = (saison, art) => kasse.find(k => k.saison === saison && k.art === art);
  const meineFahrten = daten.fahrten.filter(f => f.profile_id === S.ich.id);
  const saisons = [...new Set([...ergAlle.map(e => saisonVon(e.spielberichte.datum)),
    ...meineFahrten.map(f => daten.spiele.find(x => x.id === f.spiel_id)?.anpfiff).filter(Boolean).map(saisonVon)])].sort().reverse();
  return saisons.map(saison => {
    const erg = ergAlle.filter(e => inSaison(e.spielberichte.datum, saison))
      .map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum, spieltag: e.spielberichte.spieltag }));
    const z = schnittliste(erg, S.mitglieder).zeilen[0];
    const fw = z ? z.fw_euro + z.fw_wechsel_euro : 0;
    const fwAnzahl = erg.reduce((a, e) => a + e.fw, 0);
    const spS = daten.spiele.filter(x => inSaison(x.anpfiff, saison));
    const fgR = Object.keys(RUNDEN).map(r => ({ r, fg: fahrgeld(spS, meineFahrten, daten.orte, r).get(S.ich.id), ok: erledigt(saison, `fahrgeld_${r}`) })).filter(x => x.fg).map(x => ({ ...x, offen: kasseStand(x.fg.euro, x.ok).offen }));
    const fwOk = erledigt(saison, 'fehlwurf');
    return { saison, fw, fwAnzahl, fgR, fwOk, fwOffen: kasseStand(fw, fwOk).offen };
  }).filter(z => z.fw > 0 || z.fgR.length);
}
async function meinKontoHtml() {
  const zeilen = await meinKonto(), offen = zeilen.reduce((x, z) => x + z.fwOffen, 0), kriegst = zeilen.flatMap(z => z.fgR).reduce((x, r) => x + r.offen, 0);
  const status = (ok, offen, text) => !ok ? text : `${offen ? `bis auf ${euro(offen)} ` : ''}erledigt am ${kasseAm(ok)}`;
  const zeile = (titel, unter, betrag, fertig) => rz(titel, { unter, rechts: `<b class="wert ${fertig ? 'grau' : ''}">${euro(betrag)}</b>` });
  return `${zeilen.length ? `<section class="ab summe"><p>${offen ? 'Du zahlst noch' : kriegst ? 'Du bekommst noch' : 'Alles erledigt'}</p><b class="gross">${euro(offen || kriegst)}</b>${offen && kriegst ? `<p>und bekommst noch ${euro(kriegst)} Fahrgeld.</p>` : ''}</section>` : ''}
    ${zeilen.map(z => ab(`Saison ${z.saison.replace('/20', '/')}`, `${z.fw > 0 ? zeile('Fehlwurf-Geld', `${z.fwAnzahl} Fehlwürfe zu ${euro(geldRegel(z.saison).fehlwurf)}, ${status(z.fwOk, z.fwOffen, 'noch offen')}`, z.fw, !z.fwOffen) : ''}
      ${z.fgR.map(({ r, fg, ok, offen }) => zeile(`Fahrgeld ${RUNDEN[r]}`, `${fg.fahrten} ${fg.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${n2(fg.km)} km, ${status(ok, offen, 'bekommst du noch')}`, fg.euro, !offen)).join('')}`)).join('') || '<p class="ab leer">Noch kein Fehlwurf-Geld und kein Fahrgeld.</p>'}
    <p class="ab fussz">Fehlwurf-Geld zahlst du am Saisonende bei der Generalversammlung. Fahrgeld bekommst du nach der Hinrunde und nach der Rückrunde. Den Haken setzt der Vorstand.${kassenSicht() ? '' : ' Deine Beträge sehen nur du und die Amtsträger.'}</p>`;
}

// ----- Kalender-Abo -----
const KALENDER_URL = `${SUPABASE_URL}/functions/v1/kalender`;
async function kalenderHtml() {
  let [t] = await pruef(sb.from('kalender_token').select('token').eq('profile_id', S.ich.id));
  if (!t) [t] = await pruef(sb.from('kalender_token').insert({ profile_id: S.ich.id }).select('token'));
  const https = `${KALENDER_URL}?t=${t.token}`, webcal = https.replace(/^https:/, 'webcal:');
  S.cache.kalender = https;
  return `<div class="karte">
    <p>Deine Spiele (Stammmannschaft und wo du aufgestellt bist, bei Auswärtsspielen ab Abfahrt), deine Trainingszeiten und deine Arbeitseinsätze erscheinen automatisch im Handy-Kalender und aktualisieren sich selbst.</p>
    <div class="knopfzeile"><button type="button" class="btn zweit" id="kalKopie">Link kopieren</button><a class="btn" href="${webcal}">Abonnieren</a></div></div>
    <details class="karte"><summary>So geht es auf deinem Handy</summary><p>
      <strong>iPhone:</strong> „Abonnieren“ tippen und bestätigen.<br>
      <strong>Android / Google Kalender:</strong> Link kopieren, am PC calendar.google.com öffnen, links bei „Weitere Kalender“ auf + und „Per URL“ den Link einfügen. Danach erscheint er auch in der Kalender-App auf dem Handy. Google aktualisiert abonnierte Kalender nur alle paar Stunden.<br>
      <strong>Outlook:</strong> Kalender hinzufügen, „Aus dem Internet abonnieren“ und den Link einfügen.</p>
      <p class="klein">Der Link ist persönlich. Wurde er weitergegeben, kannst du ihn <button type="button" class="link" id="kalNeu">neu erzeugen</button>; der alte funktioniert dann nicht mehr.</p></details>`;
}
function bindeKalender() {
  $('#kalKopie')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(S.cache.kalender); toast('Kalender-Link kopiert'); } catch { prompt('Kalender-Link:', S.cache.kalender); }
  });
  $('#kalNeu')?.addEventListener('click', async () => {
    if (!confirm('Neuen Kalender-Link erzeugen? Bestehende Abos müssen neu eingerichtet werden.')) return;
    await pruef(sb.from('kalender_token').delete().eq('profile_id', S.ich.id));
    await pruef(sb.from('kalender_token').insert({ profile_id: S.ich.id }), 'Neuer Link erzeugt'); profil();
  });
}

const istIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const installiert = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

async function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'nicht';
  // Nicht ewig warten, falls der Service Worker (z. B. im privaten Modus) nie bereit wird
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 2000))]);
  if (!reg) return 'unbekannt';
  return (await reg.pushManager.getSubscription()) ? 'an' : 'aus';
}
function b64(s) { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); }
async function pushAn() {
  if (await Notification.requestPermission() !== 'granted') { await pushLageNeu(); return toast('Benachrichtigungen wurden nicht erlaubt.', true); }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  await pruef(sb.from('push_abos').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, profile_id: S.ich.id }), 'Push ist aktiv');
  try { localStorage.removeItem(PUSH_WEG_KEY); } catch { /* privat */ } await pushLageNeu();
}
async function pushAus() {
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) { await sb.from('push_abos').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  try { localStorage.setItem(PUSH_WEG_KEY, '1'); } catch { /* privat */ } await pushLageNeu();   // bewusst ausgeschaltet: nicht wieder danach fragen
  toast('Push ausgeschaltet');
}
// Abmelden: Push gehört zum Konto, sonst bekäme dieses Handy weiter dessen Nachrichten
async function abmelden() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration(), sub = await reg?.pushManager?.getSubscription();
    if (sub) { await Promise.race([sb.from('push_abos').delete().eq('endpoint', sub.endpoint), new Promise(r => setTimeout(r, 3000))]); await sub.unsubscribe(); }
  } catch { /* ohne Push oder ohne Netz trotzdem abmelden */ }
  await sb.auth.signOut();
}
// Kleine Zeile auf der Startseite für alle, die auf diesem Handy keine Push haben.
// pushLage: undefined = noch nicht geprüft, 'aus' = kann eingeschaltet werden, 'anleitung' = im Handy gesperrt oder
// iPhone ohne Home-Bildschirm (Erklärung auf der Push-Seite), null = keine Zeile
const PUSH_WEG_KEY = 'skc-push-hinweis-weg';   // gesetzt, wenn jemand Push bewusst nicht will: im Profil ausgeschaltet oder „Nein danke“ (v143)
let pushLage;
async function pushLageNeu() {
  pushLage = await (async () => {
    if (localStorage.getItem(PUSH_WEG_KEY) || !['iPhone/iPad', 'Android'].includes(geraetKurz(navigator.userAgent))) return null;   // am PC nicht fragen
    if (istIOS() && !installiert()) return 'anleitung';
    if (!('Notification' in window) || await pushStatus() !== 'aus') return null;
    return Notification.permission === 'denied' ? 'anleitung' : 'aus';
  })().catch(() => null);
}
const pushHinweisHtml = () => !pushLage || S.ansicht ? ''
  : `<div class="pushzeile-start"><span>🔕 Benachrichtigungen sind aus</span><button class="link" id="pushStart">${pushLage === 'aus' ? 'Einschalten' : 'So geht es'}</button></div>`;
async function bindePushHinweis() {
  if (S.ansicht) return;
  const binde = () => {
    if ($('#pushStart')) $('#pushStart').onclick = async e => {
      if (pushLage !== 'aus') { S.tab = 'profil'; S.sub.profil = 'push'; return render(); }
      e.target.disabled = true;
      await pushAn().catch(err => toast(err.message, true));
      zeichne();
    };
  };
  const zeichne = () => { const feld = $('#pushHinweis'); if (feld) { feld.innerHTML = pushHinweisHtml(); binde(); } };
  if (pushLage === undefined) { await pushLageNeu(); zeichne(); } else binde();
}

// ---------- Mitglieder (eigener Bereich, für alle sichtbar; Bearbeiten nur Vorstand) ----------
const tTMJ = iso => iso ? iso.split('-').reverse().join('.') : '';
function geburtstagHinweis(m) {
  if (!m.geburtstag) return '';
  const n = tageBis(naechstesDatum(m.geburtstag));
  return n === 0 ? '🎂 hat heute Geburtstag' : n === 1 ? '🎂 morgen Geburtstag' : n <= 14 ? `🎂 in ${n} Tagen Geburtstag` : '';
}
function mitgliedBadges(m, mitTeam = true) {
  const b = [];
  if (m.mannschaft && mitTeam) b.push(`<span class="badge">${MANNSCHAFTEN[m.mannschaft]}</span>`);
  if (amtText(m)) b.push(`<span class="badge amt">${amtText(m)}</span>`);
  if (m.rolle === 'passiv') b.push('<span class="badge orange">Passiv</span>');
  if (!m.konto) b.push('<span class="badge">ohne Konto</span>');
  if (pushFehlt(m)) b.push('<span class="badge rot">Push aus</span>');
  return b.length ? `<span class="badgezeile">${b.join('')}</span>` : '';
}
const MFILTER = [['alle', 'Alle'], ['1', MANNSCHAFTEN[1]], ['2', MANNSCHAFTEN[2]], ['3', MANNSCHAFTEN[3]], ['passiv', 'Passiv'], ['ohne', 'Ohne Konto']];
// Nur für den Admin: Wer hat ein Konto, aber auf keinem Gerät Push? (S.pushMit kommt aus push_uebersicht)
const pushFehlt = m => !!S.pushMit && m.konto && m.freigegeben && !S.pushMit.has(m.id);
const mFilter = () => S.pushMit ? [...MFILTER, ['pushaus', 'Push aus']] : MFILTER;
const passtFilter = (m, f) => f === 'alle' || (f === 'passiv' ? m.rolle === 'passiv' : f === 'ohne' ? !m.konto : f === 'pushaus' ? pushFehlt(m) : m.mannschaft === +f);

// Freigabe: Gibt es einen gleichnamigen Spieler ohne App-Konto (uebernahme_von), entscheidet der Amtsträger,
// ob das neue Konto diesen Spieler übernimmt (registrierung_verknuepfen) oder ein neues Mitglied wird.
const kandidatVon = m => { const p = m.uebernahme_von && person(m.uebernahme_von); return p && !p.konto ? p : null; };
// Abgleich mit den Namen in den Spielberichten (Nachname Vorname), damit die Ergebnisse später gefunden werden
const normName = x => x.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
function abstand(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let vor = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, vor + (a[i - 1] === b[j - 1] ? 0 : 1)); vor = t; }
  }
  return d[b.length];
}
function berichtAbgleich(m, namen) {
  if (!namen) return null;
  const eigen = `${m.nachname} ${m.vorname}`.trim(), n = normName(eigen), nTausch = normName(`${m.vorname} ${m.nachname}`);   // auch vertauschte Felder erkennen
  if (namen.has(eigen)) return { ok: true, ...namen.get(eigen) };
  // vergebene Namen (anderes Mitglied mit Konto) nicht vorschlagen
  const vergeben = new Set(S.mitglieder.filter(x => x.id !== m.id && x.konto).map(x => `${x.nachname} ${x.vorname}`.trim()));
  const treffer = [...namen].filter(([k]) => !vergeben.has(k)).map(([k, v]) => ({ name: k, ...v, d: Math.min(abstand(n, normName(k)), abstand(nTausch, normName(k))) }))
    .filter(t => t.d <= Math.max(2, Math.floor(n.length / 6))).sort((a, b) => a.d - b.d || b.spiele - a.spiele)[0];
  return treffer ? { vorschlag: treffer } : { neu: true };
}
const spieleText = x => `${x.spiele} ${x.spiele === 1 ? 'Spiel' : 'Spiele'}${x.mannschaft ? `, ${MANNSCHAFTEN[x.mannschaft]}` : ''}`;
const freigabeZeile = (m, namen) => {
  const p = kandidatVon(m);
  if (!p) {
    const a = berichtAbgleich(m, namen);
    const info = !a ? '' : a.ok ? `<span class="freiname ok">✓ Im Spielbericht gefunden, ${spieleText(a)}</span>`
      : a.vorschlag ? `<span class="freiname warn">⚠️ So in keinem Spielbericht gefunden. Gemeint ist wohl:</span>
        <div class="freivorschlag"><span>${esc(a.vorschlag.name)}<small>${spieleText(a.vorschlag)}</small></span><button class="btn klein" data-namevorschlag="${m.id}" data-name="${esc(a.vorschlag.name)}">Übernehmen</button></div>`
      : `<span class="freiname">Noch in keinem Spielbericht, also wohl neu im Verein.</span>`;
    return `<div class="freieintrag"><div class="zeile-karte"><span class="fett">${esc(m.nachname)} ${esc(m.vorname)}</span>
      <span><button class="btn klein" data-frei="${m.id}">Freigeben</button> <button class="link rot" data-loesch="${m.id}">Ablehnen</button></span></div>${info}
      ${darfAemter() ? `<button class="link" data-paechter="${m.id}">Kein Mitglied: nur Zugang fürs Kegelstüble geben</button>` : ''}</div>`;
  }
  return `<div class="freigabe-treffer"><div class="fett">${esc(m.nachname)} ${esc(m.vorname)}</div>
    <div class="treffer-box">⚠️ Es gibt schon den <b>Spieler ohne App-Konto „${esc(p.nachname)} ${esc(p.vorname)}“</b><span data-verlauf="${p.id}"></span>. Ist das dieselbe Person?</div>
    <div class="freigabe-knoepfe"><button class="btn klein" data-verkn="${m.id}">Ja: mit bestehendem Spieler verknüpfen und freigeben</button>
      <button class="btn klein zweit" data-frei-neu="${m.id}">Nein: als neues Mitglied freigeben</button>
      <button class="link rot" data-loesch="${m.id}">Ablehnen</button></div></div>`;
};
async function zeigeVerlauf(el) {
  const p = person(el.dataset.verlauf); if (!p) return;
  const anzahl = async q => (await q).count ?? 0;
  const [spiele, fahrten, trainings] = await Promise.all([
    anzahl(sb.from('ergebnisse').select('id', { count: 'exact', head: true }).eq('name', `${p.nachname} ${p.vorname}`.trim())),
    anzahl(sb.from('fahrten').select('profile_id', { count: 'exact', head: true }).eq('profile_id', p.id)),
    anzahl(sb.from('training').select('id', { count: 'exact', head: true }).eq('profile_id', p.id)),
  ]);
  const teile = [[spiele, 'Spiel', 'Spielen'], [fahrten, 'Fahrt', 'Fahrten'], [trainings, 'Training', 'Trainings']]
    .filter(([n]) => n).map(([n, e, mz]) => `${n} ${n === 1 ? e : mz}`);
  if (teile.length) el.textContent = ' mit ' + (teile.length > 1 ? teile.slice(0, -1).join(', ') + ' und ' + teile.at(-1) : teile[0]);
}

async function mitglieder() {
  if (S.sub.mitglied) return mitgliedDetail(S.sub.mitglied);
  const [, pu] = await Promise.all([ladeMitglieder(), S.ich.admin && !S.ansicht ? sb.rpc('push_uebersicht') : null]);
  S.pushMit = pu && !pu.error ? new Set((pu.data ?? []).map(a => a.profile_id)) : null;
  if (!S.pushMit && S.sub.mFilter === 'pushaus') S.sub.mFilter = 'alle';
  const alle = waehlbar(), f = S.sub.mFilter ?? 'alle';
  const wartend = vorstand() ? S.mitglieder.filter(m => m.konto && !m.freigegeben && !istPaechter(m)) : [];
  const paechter = darfAemter() ? S.mitglieder.filter(m => istPaechter(m) && !m.freigegeben) : [];
  let namen = null;
  if (wartend.some(m => !kandidatVon(m))) {
    try {
      namen = new Map();
      for (const r of await alleZeilen(() => sb.from('ergebnisse').select('name, spielberichte(mannschaft)').order('id'))) {
        const n = namen.get(r.name) ?? { spiele: 0, mannschaft: null };
        n.spiele++; n.mannschaft ??= r.spielberichte?.mannschaft ?? null; namen.set(r.name, n);
      }
    } catch { namen = null; }
  }
  zeigeFuer('mitglieder', 'profil')(`${seitenkopf('Mitglieder', vorstand() ? 'Vorstand' : 'Verein', vorstand() ? 'vorstand' : 'verein', { vorstand: null })}
    ${wartend.length ? `<div class="karte"><h3>Wartet auf Freigabe (${wartend.length})</h3>${wartend.map(m => freigabeZeile(m, namen)).join('<div class="freigabe-trenn"></div>')}</div>` : ''}
    ${paechter.length ? `<div class="karte"><h3>Zugang fürs Kegelstüble</h3>${paechter.map(m => `<div class="zeile-karte"><span class="fett">${esc(m.nachname)} ${esc(m.vorname)}</span><button class="link rot" data-paechterweg="${m.id}">Entziehen</button></div>`).join('')}<p class="klein">Kein Mitglied: pflegt die Seite des Kegelstüble auf der Homepage und sieht sonst nichts vom Verein. Ist die Pächterin auch Mitglied, gibst du ihr stattdessen in ihrem Mitgliedseintrag das Amt „Pächter Kegelstüble“.</p></div>` : ''}
    <div class="ab suchz"><input type="search" id="mSuche" placeholder="Name suchen …" aria-label="Name suchen" value="${esc(S.sub.mSuche ?? '')}"></div>
    <div class="chips">${mFilter().map(([id, t]) => `<button data-mfilter="${id}" class="${f === id ? 'an' : ''}">${t} (${alle.filter(m => passtFilter(m, id)).length})</button>`).join('')}</div>
    <div class="ab mliste">${alle.map(m => rz(`${esc(m.nachname)} ${esc(m.vorname)}${pokal(m.id)}${m.id === S.ich.id ? ' (du)' : ''}`, {
      unter: geburtstagHinweis(m) ? `<span class="gebhinweis">${geburtstagHinweis(m).replace('🎂 ', '')}</span>` : [m.mannschaft ? MANNSCHAFTEN[m.mannschaft] : '', m.geburtstag ? `geboren ${tTMJ(m.geburtstag)}` : '', m.eintritt ? `dabei seit ${m.eintritt.slice(0, 4)}` : ''].filter(Boolean).join(', '),
      rechts: mitgliedBadges(m, false), ziel: `data-mitglied="${m.id}" data-such="${esc((m.nachname + ' ' + m.vorname).toLowerCase())}"` })).join('')}
      <p class="leer versteckt" id="mLeer">Niemand gefunden.</p></div>
    ${vorstand() ? `
    <details class="karte"><summary>Spieler ohne Konto anlegen</summary>
      <p class="klein">„ohne Konto“ heißt: Der Spieler hat sich noch nicht in der App registriert, kann aber schon aufgestellt und als Fahrer eingetragen werden. Registriert er sich mit genau diesem Vor- und Nachnamen, wird er automatisch verknüpft und erscheint oben zur Freigabe.</p>
      <form id="neuSpieler"><div class="zwei"><input name="nachname" placeholder="Nachname" required><input name="vorname" placeholder="Vorname" required></div>
        <select name="mannschaft"><option value="">Stammmannschaft –</option>${[1, 2, 3].map(x => `<option value="${x}">${MANNSCHAFTEN[x]}</option>`).join('')}</select>
        <button class="btn klein">Anlegen</button></form></details>
    <details class="karte"><summary>Geburtstage und Eintrittsdaten importieren</summary>
      <p class="klein">Eine Zeile pro Mitglied: <code>Nachname, Vorname; Geburtstag; Eintritt</code>. Datum als 24.12.1960 oder 12/24/1960 (wie aus Google Sheets kopiert). Leere Felder bleiben unverändert, Namen ohne Treffer werden angezeigt.</p>
      <textarea id="mitgliedImport" rows="6" placeholder="Roth, Marcel; 06.02.1990; 01.08.2004"></textarea>
      <button class="btn zweit klein" id="mitgliedImportKnopf">Übernehmen</button></details>` : ''}`);

  const filtern = () => {
    const q = ($('#mSuche').value ?? '').trim().toLowerCase(), fl = S.sub.mFilter ?? 'alle';
    S.sub.mSuche = q;
    let n = 0;
    document.querySelectorAll('[data-mitglied]').forEach(z => {
      const m = person(z.dataset.mitglied);
      const zeigen = (!q || z.dataset.such.includes(q)) && m && passtFilter(m, fl);
      z.classList.toggle('versteckt', !zeigen); if (zeigen) n++;
    });
    $('#mLeer').classList.toggle('versteckt', n > 0);
  };
  $('#mSuche').oninput = filtern;
  document.querySelectorAll('[data-mfilter]').forEach(b => b.onclick = () => {
    S.sub.mFilter = b.dataset.mfilter;
    document.querySelectorAll('[data-mfilter]').forEach(x => x.classList.toggle('an', x === b)); filtern();
  });
  filtern();
  document.querySelectorAll('[data-mitglied]').forEach(a => a.onclick = e => { e.preventDefault(); geheZu('mitglieder', { mitglied: a.dataset.mitglied, mitgliedVon: null }); });
  if (!vorstand()) return;
  document.querySelectorAll('[data-frei]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('profiles').update({ freigegeben: true }).eq('id', b.dataset.frei), 'Freigegeben'); mitglieder();
  });
  document.querySelectorAll('[data-paechter]').forEach(b => b.onclick = async () => {
    if (!confirm('Nur Zugang fürs Kegelstüble geben? Die Person kann dann die Seite des Kegelstüble auf der Homepage pflegen und sieht nichts vom Verein.')) return;
    await pruef(sb.from('profiles').update({ amt: 'paechter' }).eq('id', b.dataset.paechter), 'Zugang fürs Kegelstüble gegeben'); await ladeMitglieder(); mitglieder();
  });
  document.querySelectorAll('[data-paechterweg]').forEach(b => b.onclick = async () => {
    if (!confirm('Zugang fürs Kegelstüble entziehen? Das Konto steht danach wieder unter „Wartet auf Freigabe“ und kann dort abgelehnt werden.')) return;
    await pruef(sb.from('profiles').update({ amt: null, paechter: false }).eq('id', b.dataset.paechterweg), 'Zugang entzogen'); await ladeMitglieder(); mitglieder();
  });
  document.querySelectorAll('[data-namevorschlag]').forEach(b => b.onclick = async () => {
    const m = person(b.dataset.namevorschlag); if (!m) return;
    // Name im Spielbericht ist „Nachname Vorname“; der Vorname hat so viele Wörter wie beim Registrieren angegeben
    const teile = b.dataset.name.split(' '), nv = Math.min(Math.max(1, (m.vorname || '').trim().split(/\s+/).length), teile.length - 1);
    const neu = { nachname: teile.slice(0, teile.length - nv).join(' '), vorname: teile.slice(-nv).join(' ') };
    if (!confirm(`Namen von „${m.nachname} ${m.vorname}“ in „${neu.nachname} ${neu.vorname}“ ändern?`)) return;
    await pruef(sb.from('profiles').update(neu).eq('id', m.id), 'Name übernommen');
    await ladeMitglieder(); mitglieder();
  });
  document.querySelectorAll('[data-verlauf]').forEach(el => zeigeVerlauf(el).catch(() => {}));
  document.querySelectorAll('[data-verkn]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await pruef(sb.rpc('registrierung_verknuepfen', { neu: b.dataset.verkn }), 'Verknüpft und freigegeben'); }
    catch { b.disabled = false; return; }
    zwischenWeg('aufstellung'); zwischenWeg('fahrten'); mitglieder();
  });
  document.querySelectorAll('[data-frei-neu]').forEach(b => b.onclick = async () => {
    await pruef(sb.from('profiles').update({ freigegeben: true, uebernahme_von: null }).eq('id', b.dataset.freiNeu), 'Als neues Mitglied freigegeben'); mitglieder();
  });
  document.querySelectorAll('[data-loesch]').forEach(b => b.onclick = async () => {
    if (!confirm('Anfrage ablehnen? Die Person bekommt keinen Zugang zur App.')) return;
    const id = b.dataset.loesch;
    const zaehl = async t => (await sb.from(t).select('profile_id', { count: 'exact', head: true }).eq('profile_id', id)).count ?? 0;
    const verlauf = (await zaehl('aufstellung')) + (await zaehl('fahrten')) + (await zaehl('einsatz_personen'));
    // Das Anmeldekonto der abgelehnten Person entfernen, sonst könnte sie sich weiter anmelden (sähe aber nichts)
    await funktion('admin-konto', { body: { aktion: 'ablehnen', profile_id: id } }).catch(() => {});
    if (verlauf) await pruef(sb.from('profiles').update({ konto: false, freigegeben: false }).eq('id', id), 'Abgelehnt, Spieler bleibt ohne Konto erhalten');
    else await pruef(sb.from('profiles').delete().eq('id', id), 'Abgelehnt');
    mitglieder();
  });
  $('#neuSpieler').onsubmit = async e => {
    e.preventDefault(); const d = formDaten(e.target);
    await pruef(sb.from('profiles').insert({ nachname: d.nachname.trim(), vorname: d.vorname.trim(), mannschaft: d.mannschaft ? +d.mannschaft : null,
      rolle: 'spieler', freigegeben: false, konto: false }), 'Spieler angelegt');
    mitglieder();
  };
  $('#mitgliedImportKnopf').onclick = async () => {
    const datum = t => {
      t = (t ?? '').trim(); if (!t) return null;
      let m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
      m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return t;
      throw new Error(`Datum nicht erkannt: ${t}`);
    };
    const norm = x => x.toLowerCase().replace(/ü/g, 'ue').replace(/ö/g, 'oe').replace(/ä/g, 'ae').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');
    const ok = [], fehlt = [];
    try {
      for (const zeile of $('#mitgliedImport').value.split('\n').map(z => z.trim()).filter(Boolean)) {
        const [nm, geb, ein] = zeile.split(/[;\t]/).map(x => x.trim());
        const [nach, vor = ''] = nm.includes(',') ? nm.split(',').map(x => x.trim()) : [nm.split(' ')[0], nm.split(' ').slice(1).join(' ')];
        const p = S.mitglieder.find(m => norm(m.nachname) === norm(nach) && norm(m.vorname) === norm(vor));
        if (!p) { fehlt.push(nm); continue; }
        const g = datum(geb), e = datum(ein);
        if (g) await gebSpeichern(p.id, g, {}, null);
        if (e) await pruef(sb.from('profiles').update({ eintritt: e }).eq('id', p.id));
        if (g || e) ok.push(nm);
      }
    } catch (err) { return toast(err.message, true); }
    alert(`${ok.length} Mitglieder aktualisiert.${fehlt.length ? `\n\nNicht gefunden (bitte zuerst anlegen oder Namen prüfen):\n${fehlt.join('\n')}` : ''}`);
    mitglieder();
  };
}

async function mitgliedDetail(id) {
  await ladeMitglieder();
  const m = person(id);
  const zurueck = seitenkopf(m ? esc(name(m)) : '', ...(S.sub.mitgliedVon === 'ehrungen' && vorstand() ? ['Ehrungen', 'vorstand', { vorstand: 'ehrungen' }] : ['Mitglieder', 'mitglieder', { mitglied: null }]));
  if (!m) { zeigeFuer('mitglieder', 'profil')(zurueck + '<p class="ab leer">Mitglied nicht gefunden.</p>'); }
  else {
    const kopf = mitgliedBadges(m) || geburtstagHinweis(m) ? `<div class="karte">${mitgliedBadges(m)}
      ${geburtstagHinweis(m) ? `<span class="klein gebhinweis">${geburtstagHinweis(m)}</span>` : ''}</div>` : '';
    if (!vorstand()) {
      zeigeFuer('mitglieder', 'profil')(`${zurueck}${kopf}<div class="karte"><dl class="fakten">
        <dt>Mannschaft</dt><dd>${m.mannschaft ? MANNSCHAFTEN[m.mannschaft] : '–'}</dd>
        <dt>Spielt</dt><dd>${ROLLEN[m.rolle] ?? 'Aktiv'}</dd>
        ${amtText(m) ? `<dt>Amt</dt><dd>${amtText(m)}</dd>` : ''}
        ${m.bestleistung ? `<dt>Bestleistung</dt><dd>${m.bestleistung} Kegel${m.bestleistung_info ? ` <span class="grau">(${esc(m.bestleistung_info)})</span>` : ''}</dd>` : ''}
        <dt>Geburtstag</dt><dd>${m.geburtstag ? `${tTMJ(m.geburtstag)} <span class="grau">(${alterVon(m.geburtstag)} Jahre)</span>` : '–'}</dd>
        <dt>Im Verein</dt><dd>${m.eintritt ? `seit ${tTMJ(m.eintritt)} <span class="grau">(${jahreImVerein(m.eintritt)} Jahre)</span>` : '–'}</dd></dl></div>`);
    } else {
      zeigeFuer('mitglieder', 'profil')(`${zurueck}${kopf}
        <div class="gruppe-titel">Im Verein</div>
        <div class="karte"><div class="zwei">
          <label>Stammmannschaft<select data-mann="${m.id}"><option value="">–</option>${[1, 2, 3].map(x => `<option value="${x}" ${m.mannschaft === x ? 'selected' : ''}>${MANNSCHAFTEN[x]}</option>`).join('')}</select></label>
          <label>Spielt<select data-rolle="${m.id}" ${m.rolle === 'vorstand' && !darfAemter() ? 'disabled' : ''}>${[['spieler', 'Aktiv'], ['passiv', 'Passiv']].map(([r, t]) => `<option value="${r}" ${(m.rolle === 'vorstand' ? 'spieler' : m.rolle ?? 'spieler') === r ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
          ${m.konto ? `<div class="zwei"><label>Amt<select data-amt="${m.id}" ${darfAemter() ? '' : 'disabled'}><option value="">kein Amt</option>${Object.entries(AEMTER).map(([a, t]) => {
            const inh = S.mitglieder.find(x => x.amt === a && x.id !== m.id);
            return `<option value="${a}" ${m.amt === a ? 'selected' : ''} ${inh ? 'disabled' : ''}>${amtName(a, m)}${inh ? ` (${esc(inh.vorname)})` : ''}</option>`; }).join('')}</select></label>
          <label class="check" style="align-self:end"><input type="checkbox" data-admin="${m.id}" ${m.admin ? 'checked' : ''} ${darfAemter() ? '' : 'disabled'}> Admin (alle Rechte)</label></div>
          ${m.rolle === 'vorstand' ? '<p class="klein orangetext">Hat noch die alte Rolle „Vorstand“ mit allen Rechten. Bitte Amt bzw. Admin festlegen und dann Aktiv oder Passiv wählen.</p>' : ''}` : ''}
          <label>Anrede (für Amtsbezeichnungen)<select data-geschl="${m.id}"><option value="">männlich / nicht angegeben</option><option value="w" ${m.geschlecht === 'w' ? 'selected' : ''}>weiblich</option></select></label>
          <label>Fester Trainingsplatz<select data-trfest="${m.id}"><option value="">kein fester Platz</option>${[...new Set([...UHRZEITEN, ...(m.training_fest ? [m.training_fest] : [])])].sort((a, b) => a - b).map(u => `<option value="${u}" ${m.training_fest === u ? 'selected' : ''}>immer ${u} Uhr</option>`).join('')}</select></label>
          <p class="klein">Ein fester Trainingsplatz trägt das Mitglied jeden Sonntag um 12 Uhr automatisch in die Trainingsumfrage ein (wenn die Uhrzeit noch frei ist); wer nicht kann, trägt sich aus. „Passiv“ heißt: Das Mitglied sieht die App, taucht aber nicht bei Aufstellung, Zu- und Absagen, Fahrern, Taktik und den Spiel- und Trainings-Erinnerungen auf; beim Arbeitseinsatz kann es weiter eingeteilt werden.</p></div>
        <div class="gruppe-titel">Daten</div>
        <div class="karte"><div class="zwei datumpaar">
          <label>Geburtstag<input type="date" data-geb="${m.id}" value="${m.geb?.datum ?? ''}"><span class="klein grau">${m.geb ? `${alterVon(m.geb.datum)} Jahre · ${m.geb.sichtbar ? 'für alle sichtbar' : m.geb.gefragt ? 'nur Vorstand (so gewünscht)' : 'nur Vorstand, bis das Mitglied zustimmt'}` : 'nicht eingetragen'}</span></label>
          <label>Mitglied seit<input type="date" data-eintritt="${m.id}" value="${m.eintritt ?? ''}"><span class="klein grau">${m.eintritt ? `${jahreImVerein(m.eintritt)} Jahre im Verein` : 'nicht eingetragen'}</span></label></div>
          <form id="nameForm"><div class="zwei"><label>Nachname<input name="nachname" value="${esc(m.nachname)}" required></label><label>Vorname<input name="vorname" value="${esc(m.vorname)}" required></label></div>
          <p class="klein">Wichtig für die Schnittliste: Vor- und Nachname müssen genau so geschrieben sein wie im Spielbericht. Bisherige Ergebnisse und Bezahlt-Haken unter dem alten Namen gehen auf den neuen Namen über.</p>
          <button class="btn zweit klein">Name speichern</button></form></div>
        ${m.id === S.ich.id ? '' : `<div class="gruppe-titel">Aktionen</div><div class="karte">
          ${m.konto ? (m.freigegeben ? `<button type="button" class="btn zweit" id="mSperren">Sperren</button><p class="klein">Gesperrte Mitglieder sehen nichts mehr, bis sie wieder freigegeben werden.</p>`
            : `<button type="button" class="btn" id="mFrei">Freigeben</button>`)
          : `<button type="button" class="btn rot" id="mEntf">Entfernen</button><p class="klein">Seine Einträge in Aufstellungen, Fahrten und Einsätzen werden mit gelöscht.</p>`}</div>`}`);
    }
  }
  if (!m || !vorstand()) return;
  const upd = async (werte, ok, neu = false) => { await pruef(sb.from('profiles').update(werte).eq('id', m.id), ok); if (neu) mitgliedDetail(id); else await ladeMitglieder(); };
  $('[data-mann]').onchange = e => upd({ mannschaft: e.target.value ? +e.target.value : null }, 'Gespeichert', true);
  $('[data-rolle]').onchange = e => {
    if (m.rolle === 'vorstand' && !m.amt && !m.admin && !confirm('Ohne Amt oder Admin verliert das Mitglied damit alle Vorstandsrechte. Trotzdem ändern?')) { e.target.value = 'spieler'; return; }
    upd(e.target.value === 'passiv' ? { rolle: 'passiv', mannschaft: null } : { rolle: e.target.value }, 'Gespeichert', true);
  };
  $('[data-amt]')?.addEventListener('change', e => upd({ amt: e.target.value || null }, e.target.value ? `Amt: ${amtName(e.target.value, m)}` : 'Amt entfernt', true));
  $('[data-geschl]')?.addEventListener('change', e => upd({ geschlecht: e.target.value || null }, 'Gespeichert', true));
  $('[data-admin]')?.addEventListener('change', e => {
    if (!e.target.checked && m.id === S.ich.id && !confirm('Dir selbst die Admin-Rechte entziehen?')) { e.target.checked = true; return; }
    upd({ admin: e.target.checked }, e.target.checked ? 'Ist jetzt Admin' : 'Admin entfernt', true);
  });
  $('[data-trfest]').onchange = e => upd({ training_fest: e.target.value ? +e.target.value : null }, e.target.value ? `Wird ab jetzt jeden Sonntag um 12 Uhr für ${e.target.value} Uhr eingetragen` : 'Fester Trainingsplatz entfernt');
  $('[data-geb]').onchange = async e => { await gebSpeichern(m.id, e.target.value || null); await ladeMitglieder(); mitgliedDetail(id); };
  $('[data-eintritt]').onchange = e => upd({ eintritt: e.target.value || null }, 'Eintrittsdatum gespeichert', true);
  $('#nameForm').onsubmit = e => { e.preventDefault(); const d = formDaten(e.target);
    upd({ nachname: d.nachname.trim(), vorname: d.vorname.trim() }, 'Name gespeichert', true); };
  $('#mSperren')?.addEventListener('click', async () => {
    if (!confirm('Mitglied sperren? Es sieht dann nichts mehr, bis es wieder freigegeben wird.')) return;
    upd({ freigegeben: false }, 'Gesperrt', true);
  });
  $('#mFrei')?.addEventListener('click', () => upd({ freigegeben: true }, 'Freigegeben', true));
  $('#mEntf')?.addEventListener('click', async () => {
    if (!confirm('Spieler entfernen? Seine Einträge in Aufstellungen, Fahrten und Einsätzen werden mit gelöscht.')) return;
    await pruef(sb.from('profiles').delete().eq('id', m.id), 'Entfernt'); geheZu('mitglieder', { mitglied: null });
  });
}

// ---------- Verein: Termine, Vorstand, eigene Einstellungen und alles rund um den Verein ----------
const datumLinks = d => `<span class="dat"><b>${d.toLocaleDateString('de-DE', { ...TZ, day: 'numeric' })}.</b><small>${d.toLocaleDateString('de-DE', { ...TZ, month: 'short' })}</small></span>`;
const vorstandAufgaben = () => sb.from('aufgaben').select('id, titel, faellig').eq('erledigt', false).order('faellig').then(r => r.data ?? []);
const kachel = (sym, text, ziel, unter = '') => `<button type="button" class="tun" ${ziel}>${symbol(sym)}<span>${text}${unter}</span></button>`;
const ladeNaechstes = (heute = heuteIso()) => [
    pruef(sb.from('termine').select('*').gte('beginn', heute).order('beginn').limit(10)),
    pruef(sb.from('termin_antworten').select('termin_id, status').eq('profile_id', S.ich.id)),
    pruef(sb.from('einsaetze').select('*').gte('datum', heute).order('datum').limit(20)),
    pruef(sb.from('einsatz_personen').select('einsatz_id').eq('profile_id', S.ich.id)),
];
async function verein() {
  const [termine, antworten, einsaetze, meineE, konto, { spiele, auf }, aufg, wuensche, ksNeu] = await Promise.all([
    ...ladeNaechstes(),
    meinKonto().catch(() => []), ladeSpiele(), vorstand() ? vorstandAufgaben() : [], offeneWuensche(), ladeKsNeues(),
  ]);
  const jetzt = Date.now(), offen = konto.reduce((x, z) => x + z.fwOffen, 0), kriegst = konto.flatMap(z => z.fgR).reduce((x, r) => x + r.offen, 0);
  const naechste = [...termine.filter(t => terminEnde(t) > jetzt).map(t => {
      const m = antworten.find(x => x.termin_id === t.id), frist = !t.zusage_bis || new Date(t.zusage_bis + 'T23:59:59') > jetzt;
      return { d: new Date(t.beginn), html: rz(esc(t.titel), { links: datumLinks(new Date(t.beginn)), unter: `${wochentag(t.beginn)}, ${fZeit(t.beginn)} Uhr${m ? { ja: ', du kommst', nein: ', du kommst nicht', vielleicht: ', vielleicht' }[m.status] : ''}`,
        rechts: !m && frist ? '<span class="marke du">antworten</span>' : '', ziel: zu('einsatz', { termine: 'termine', springe: `[data-termin-karte="${t.id}"]` }) }) }; }),
    ...einsaetze.filter(x => meineE.some(p => p.einsatz_id === x.id)).map(x => ({ d: new Date(`${x.datum}T${x.von ?? '12:00'}`), html: rz(esc(x.titel), { links: datumLinks(isoTag(x.datum)),
      unter: `${x.von ? zeitText(x) : wochentag(isoTag(x.datum))}, du bist eingeteilt`, ziel: zu('einsatz', { termine: 'einsaetze', springe: `[data-einsatz-karte="${x.id}"]` }) }) }))].sort((x, y) => x.d - y.d).slice(0, 3);
  const amt = zuErledigen(spiele, auf, aufg.filter(x => !x.titel.startsWith('🔧')), vorstand() ? await ohneBericht(spiele) : [], wuensche);
  zeigeFuer('verein')(`${ab('Nächste Termine', `${naechste.map(x => x.html).join('')}${rz('Alle Termine und Geburtstage', { ziel: zu('einsatz', { termine: 'uebersicht' }), klasse: naechste.length ? '' : 'erste' })}`)}
    ${ksNeu.length ? ab('', rz('Neues aus dem Kegelstüble', { sym: 'kegel', unter: esc(ksNeu.map(n => n.titel).join(', ')), ziel: zu('profil', { profil: 'kegelstueble' }) })) : ''}
    ${vorstand() ? ab('', rz('Vorstand', { sym: 'schild', unter: amt.length ? `${amt.length === 1 ? 'eine Sache' : `${amt.length} Dinge`} zu erledigen` : 'Eintragen, Kasse, Verwalten', ziel: zu('vorstand', { vorstand: null }) }))
      : kassenSicht() ? ab('', rz('Kasse', { sym: 'schild', unter: 'Fehlwurf-Geld und Fahrgeld, für Kassenprüfer', ziel: zu('kasse', { kasse: 'fwgeld' }) })) : ''}
    ${ab('', `<div class="tunr vtun">${kachel('euro', 'Mein Konto', zu('kasse', { kasse: 'konto' }), offen ? `<small class="du">${euro(offen)} offen</small>` : kriegst ? `<small>du bekommst ${euro(kriegst)}</small>` : '')}
      ${S.ich.rolle === 'passiv' && !sportleitung() ? '' : kachel('sonne', 'Urlaub und Abwesenheit', zu('profil', { profil: 'abwesenheit' }))}
      ${kachel('leute', 'Mitglieder', zu('mitglieder', { mitglied: null }))}${kachel('regler', 'Einstellungen', zu('profil', { profil: 'einstellungen' }))}</div>`)}
    ${ab('Mehr', `${istPaechter(S.ich) ? rz('Kegelstüble', { sym: 'kegel', unter: 'Anfragen, Bahnbelegung, Homepage', ziel: zu('kegelstueble', { ks: 'bahn', bahn: null }) }) : ''}${rz('Kegelbahn', { sym: 'kegel', unter: 'Problem melden, Hänger, Material', ziel: zu('profil', { profil: 'bahn' }) })}
      ${rz('Regeln kurz erklärt', { sym: 'blatt', unter: 'Das Wichtigste vom Verband', ziel: zu('profil', { profil: 'regeln' }) })}
      ${rz('Vereinsshop', { sym: 'tasche', href: esc(ORTE.shop), ziel: 'target="_blank" rel="noopener"' })}
      ${rz('Hilfe und Neues', { sym: 'frage', unter: 'Anleitung, Was ist neu?, Wünsche, Datenschutz', ziel: zu('profil', { profil: 'hilfe' }) })}`)}`);
}

// ---------- Vorstand: zu erledigen, eintragen, verwalten ----------
async function vorstandSeite() {
  if (S.sub.vorstand === 'nachricht') return nachrichtSeite();
  if (S.sub.vorstand === 'abstimmung') return abstimmungSeite();
  if (S.sub.vorstand === 'anfragen') return anfragenSeite();
  if (S.sub.vorstand === 'kegelstueble') return kegelstuebleSeite();
  if (S.sub.vorstand === 'ehrungen') return ehrungenSeite();
  if (S.sub.vorstand === 'saison') return saisonSeite();
  if (S.sub.vorstand === 'bahn') { zeigeFuer('vorstand')(`${seitenkopf('Bahnbelegung', 'Vorstand', 'vorstand', { vorstand: null })}<div id="bahnEl"></div>`); return bahnSeite($('#bahnEl')); }
  const [{ spiele, auf }, aufg, wuensche] = await Promise.all([ladeSpiele(), vorstandAufgaben(), offeneWuensche(), ladeMitglieder()]);
  // Anfragen über das Kontaktformular der Homepage. null: Tabelle nicht abrufbar, dann fehlt die Zeile
  const anfr = await sb.from('kontakt_anfragen').select('id', { count: 'exact', head: true }).is('erledigt_am', null), anfragen = anfr.error ? null : anfr.count ?? 0;
  const tun = zuErledigen(spiele, auf, aufg.filter(x => !x.titel.startsWith('🔧')), await ohneBericht(spiele), wuensche), bahn = aufg.filter(x => x.titel.startsWith('🔧')).length;
  const swWann = saisonwechsel(spiele, heuteIso()), sw = swWann.offen ? (await swStand(swWann.neue)).schritte.filter(x => !x.fertig).length : null;   // nur in der Zeit des Saisonwechsels abfragen
  const fehlend = tun.filter(x => x.art === 'auf').map(x => x.s);
  const verf = fehlend.length ? await pruef(sb.from('verfuegbarkeit').select('*').eq('saison', saisonVon(fehlend[0].anpfiff)).in('spieltag', [...new Set(fehlend.map(s => s.spieltag))])) : [];
  const da = s => spielend().filter(m => m.mannschaft === s.mannschaft && statusAm(verf.find(v => v.profile_id === m.id && v.spieltag === s.spieltag), berlinIso(s.anpfiff)) !== 'nein').length;
  const zeile = x => x.art === 'frei' ? rz(esc(name(x.m)), { sym: 'person', unter: 'wartet auf Freigabe', ziel: zu('mitglieder', { mitglied: null }) })
    : x.art === 'auf' ? rz(`${x.kurz} fehlt`, { sym: 'liste', unter: `${wochentag(x.s.anpfiff)} ${fZeit(x.s.anpfiff)}, ${da(x.s)} sind eingeplant`, ziel: zu('spiele', { aufst: 'spieltag', spiel: x.s.id, bearbeite: x.s.id }) })
    : x.art === 'ber' ? rz(`${x.kurz} fehlt`, { sym: 'blatt', unter: `${wochentag(x.s.anpfiff)}, ${tagMonat(x.s.anpfiff)} ${x.s.heim ? 'gegen' : 'bei'} ${esc(x.s.gegner)}, PDF hochladen`, ziel: 'data-pdfwahl', pfeil: 'laden' })
    : x.art === 'wunsch' ? rz(`Wunsch von ${person(x.w.profile_id) ? esc(name(person(x.w.profile_id))) : 'einem ehemaligen Mitglied'}`, { sym: 'brief', unter: esc(x.w.text), ziel: zu('profil', { profil: 'wuensche', wunschVon: 'vorstand', springe: `[data-wunsch-karte="${x.w.id}"]` }) })
    : rz(esc(x.a.titel), { sym: 'haken', unter: x.a.faellig ? `${x.a.faellig < heuteIso() ? 'war fällig am' : 'bis'} ${wochentag(isoTag(x.a.faellig))}, ${tagMonat(isoTag(x.a.faellig))}` : 'Aufgabe ohne Termin', ziel: zu('profil', { profil: 'aufgaben' }) });
  zeigeFuer('vorstand')(`${seitenkopf('Vorstand', 'Verein', 'verein')}
    ${ab('Zu erledigen', tun.map(zeile).join('') || '<p class="leerz">Gerade ist nichts offen.</p>', { zahl: tun.length })}
    ${ab('Eintragen', `<div class="tunr"><label class="tun">${symbol('laden')}<span>Spielbericht oder Tabelle (PDF)</span><input type="file" id="pdfStart" accept="application/pdf" multiple hidden></label>
      ${kachel('liste', 'Aufstellung und Fahrer', zu('spiele', { aufst: 'spieltag', spiel: null, spieltag: null }))}${kachel('brief', 'Nachricht', zu('vorstand', { vorstand: 'nachricht', newsEdit: null }))}${kachel('wahl', 'Abstimmung', zu('vorstand', { vorstand: 'abstimmung' }))}
      ${kachel('kalender', 'Termin', zu('einsatz', { termine: 'termine', terminNeu: true, terminEdit: null }))}${kachel('werkzeug', 'Arbeitseinsatz', zu('einsatz', { termine: 'einsaetze', einsatzNeu: true, einsatzForm: null }))}</div>`)}
    ${ab('Spielbetrieb', `${rz('Spielberichte prüfen und speichern', { sym: 'blatt', unter: S.entwurf?.length ? `${S.entwurf.length} noch nicht gespeichert` : '', ziel: zu('schnitt', { schnitt: 'berichte' }) })}${rz('Spielplan, Orte, Saisonbericht', { sym: 'regler', ziel: zu('profil', { profil: 'verwaltung' }) })}
      ${rz('Saisonwechsel', { sym: 'kurve', unter: sw == null ? `Schritt für Schritt, ab ${swWann.ab ? tagMonat(isoTag(swWann.ab)) : 'Saisonende'}` : sw ? `${sw} ${sw === 1 ? 'Schritt' : 'Schritte'} offen` : 'Alles erledigt', ziel: zu('vorstand', { vorstand: 'saison', swSchritt: null }) })}
      ${sportleitung() ? rz('Pokal', { sym: 'pokal', unter: S.ich.admin ? 'Pokalspiel eintragen, Probe-Pokal starten' : 'Pokalspiel eintragen', ziel: zu('spiele', { aufst: 'pokal', pokal: null }) }) : ''}`)}
    ${ab('Mitglieder und Kasse', `${rz('Mitglieder und Ämter', { sym: 'leute', ziel: zu('mitglieder', { mitglied: null }) })}${rz('Ehrungen', { sym: 'medaille', unter: 'Runde Jahre im Verein, mit PDF', ziel: zu('vorstand', { vorstand: 'ehrungen', ehrJahr: null }) })}
      ${rz('Kasse', { sym: 'euro', unter: 'Fehlwurf-Geld und Fahrgeld', ziel: zu('kasse', { kasse: 'fwgeld' }) })}
      ${rz('Aufgaben und Bahnmeldungen', { sym: 'haken', unter: bahn ? `${bahn} ${bahn === 1 ? 'Meldung' : 'Meldungen'} zur Bahn offen` : '', ziel: zu('profil', { profil: 'aufgaben' }) })}`)}
    ${ab('Kegelstüble und Homepage', `${rz('Bahnbelegung', { sym: 'kalender', unter: 'Training, Heimspiele, Vermietungen', ziel: zu('vorstand', { vorstand: 'bahn' }) })}${rz('Kegelstüble auf der Homepage', { sym: 'kegel', unter: 'Öffnungszeiten, Speisekarte, Fotos', ziel: zu('vorstand', { vorstand: 'kegelstueble' }) })}
      ${anfragen === null ? '' : rz('Anfragen von der Homepage', { sym: 'brief', unter: anfragen ? `${anfragen} offen` : 'Keine offene Anfrage', ziel: zu('vorstand', { vorstand: 'anfragen' }) })}`)}
    ${S.ich.admin ? ab('', rz('Admin', { sym: 'schild', unter: 'Rechte, Push, Sicherung', ziel: zu('admin', { admin: null }) })) : ''}`);
  bindePdfFeld('pdfStart');
  document.querySelectorAll('[data-pdfwahl]').forEach(b => b.onclick = () => $('#pdfStart').click());
}
// Von Hand gelöste Kegel je Bahn, gezählt vom Streaming-PC (Tabelle bahn_haenger, eine Zeile je Tag). null: nicht abrufbar
const tagVor = n => berlinIso(Date.now() - n * 864e5);
async function ladeHaenger() {
  const saison = `${saisonVon(new Date()).slice(0, 4)}-07-01`, ab = saison < tagVor(30) ? saison : tagVor(30);
  const { data, error } = await sb.from('bahn_haenger').select('datum,wuerfe,haenger').gte('datum', ab).order('datum');
  return error ? null : data;
}
// Uhrzeit, Wurf und Dauer eines Hängers
const haengerText = h => [`${fZeit(h.z * 1000)} Uhr`, h.n ? `${h.n}. Wurf` : '', h.hand ? 'von Hand eingetragen' : h.d ? `Tür ${h.d < 90 ? `${h.d} s` : `${Math.round(h.d / 60)} min`} offen` : ''].filter(Boolean).join(', ');
// Auf der Seite eines Heimspiels. Leer, solange der PC für den Tag nichts gemeldet hat
async function spielHaenger(s) {
  if (!s?.heim || !s.anpfiff) return '';
  const datum = berlinIso(s.anpfiff), { data } = await sb.from('bahn_haenger').select('haenger').eq('datum', datum).maybeSingle();
  if (!data) return '';
  const l = haengerImSpiel(data, s.id, (await ladeSpiele()).spiele.filter(x => x.heim && x.anpfiff && berlinIso(x.anpfiff) === datum).length);
  return ab('Hänger im Spiel', l.map(h => rz(`Bahn ${h.b}`, { unter: haengerText(h) })).join('') || '<p class="leerz">Kein Kegel musste von Hand gelöst werden.</p>', { zahl: l.length });
}
// Unter Training → Ergebnisse: die letzten Trainingstage mit Hängern
const trainingHaenger = tage => {
  const l = (tage ?? []).map(t => ({ datum: t.datum, l: t.haenger.filter(h => h.a !== 'w').sort((a, b) => a.z - b.z) })).filter(t => t.l.length).reverse().slice(0, 5);
  return l.length ? ab('Hänger im Training', `${l.map(t => rz(`${wochentag(isoTag(t.datum))}, ${tagMonat(isoTag(t.datum))}`, { unter: t.l.map(h => `Bahn ${h.b} um ${fZeit(h.z * 1000)}`).join(', '), rechts: `<b class="wert">${t.l.length}</b>` })).join('')}${rz('Alle Hänger je Bahn', { ziel: zu('profil', { profil: 'haenger', haengerZeit: 'monat' }) })}`) : '';
};
async function haengerSeite() {
  const [tage, { spiele: alleSpiele }] = await Promise.all([ladeHaenger(), ladeSpiele()]), saison = S.sub.haengerZeit === 'saison';
  const { bahnen, liste } = haengerStand(tage ?? [], saison ? `${saisonVon(new Date()).slice(0, 4)}-07-01` : tagVor(30));
  const viel = Math.max(1, ...bahnen.map(b => b.anzahl)), zahl = n => n.toLocaleString('de-DE');
  const bahn = b => `<div class="haengerz"><b>Bahn ${b.b}</b><span class="hb" aria-hidden="true"><i style="width:${100 * b.anzahl / viel}%"></i></span><strong>${b.anzahl}</strong>
    <small>${zahl(b.wuerfe)} ${b.wuerfe === 1 ? 'Wurf' : 'Würfe'}${!b.anzahl ? ', kein Hänger' : b.anzahl > 1 && b.wuerfe > b.anzahl ? `, im Schnitt alle ${zahl(Math.round(b.wuerfe / b.anzahl))} einer` : ''}</small></div>`;
  const wobei = h => { if (h.a !== 'w') return 'Training'; const s = alleSpiele.find(x => x.id === h.s); return s ? `Wettkampf gegen ${esc(s.gegner)}` : 'Wettkampf'; };
  const eintrag = h => rz(`Bahn ${h.b}, ${wobei(h)}`, { unter: `${kurzTag(h.am)}, ${haengerText(h)}` });
  zeigeFuer('profil')(`${pKopf('haenger')}
    <div class="chips"><button data-hzeit="monat" class="${saison ? '' : 'an'}">30 Tage</button><button data-hzeit="saison" class="${saison ? 'an' : ''}">Saison</button></div>
    ${!tage ? ab('', '<p class="leerz">Die Zahlen sind gerade nicht abrufbar.</p>') : `${ab(saison ? 'Diese Saison' : 'Letzte 30 Tage', bahnen.map(bahn).join(''), { zahl: liste.length })}
    ${ab('Zuletzt', liste.map(eintrag).join('') || '<p class="leerz">In dieser Zeit wurde kein Hänger gezählt.</p>')}`}
    <p class="ab fussz">Gezählt wird, wenn während des Spielens jemand die Tür der Anzeigetafel öffnet, um Kegel von Hand zu lösen. Entwirrt sich die Bahn selbst, zählt das nicht. Berichtigen geht am Streaming-PC, am selben Tag.</p>`);
  document.querySelectorAll('[data-hzeit]').forEach(b => b.onclick = () => { S.sub.haengerZeit = b.dataset.hzeit; haengerSeite(); });
}
// Neue Nachricht, geplante oder veröffentlichte bearbeiten (S.sub.newsEdit = Zeile aus „news“).
// geplant: Zeitpunkt der Veröffentlichung, bis dahin nur für Amtsträger sichtbar; die Push-Funktion (Typ „news_geplant“) veröffentlicht
async function nachrichtSeite() {
  const n = S.sub.newsEdit ?? null, offen = !n || !!n.geplant;   // veröffentlicht: nur noch Titel und Text
  const geplant = n ? [] : await pruef(sb.from('news').select('*').not('geplant', 'is', null).order('geplant'));
  const zeit = d => `${wochentag(d)}, ${tagMonat(d)}, ${fZeit(d)} Uhr`;
  zeigeFuer('vorstand')(`${n && !n.geplant ? seitenkopf('Nachricht bearbeiten', 'Start', 'news', { vorstand: null, newsEdit: null }) : n ? seitenkopf('Nachricht bearbeiten', 'Neue Nachricht', 'vorstand', { newsEdit: null }) : seitenkopf('Neue Nachricht', 'Vorstand', 'vorstand', { vorstand: null })}
    <form id="newsForm" class="karte"><label>Titel<input name="titel" required value="${esc(n?.titel ?? '')}"></label>
      <label>Text<textarea name="text" rows="6">${esc(n?.text ?? '')}</textarea></label>
      ${offen ? `<label>Wann veröffentlichen?<select name="wann"><option value="jetzt">Sofort</option><option value="spaeter" ${n ? 'selected' : ''}>Später</option></select></label>
      <label id="newsZeit" ${n ? '' : 'hidden'}>Veröffentlichen am<input type="datetime-local" name="zeit" value="${lokalInput(n?.geplant)}"></label>
      <label class="check"><input type="checkbox" name="push" ${!n || n.geplant_push ? 'checked' : ''}> Push an alle senden</label>` : ''}
      <label>Foto (wenn du magst)<input type="file" name="foto" accept="image/*"></label>
      <div id="newsFoto" ${n?.foto ? '' : 'hidden'}><img class="nfoto" ${n?.foto ? `data-foto="${esc(n.foto)}" hidden` : ''} alt="Vorschau des Fotos"><button type="button" class="link rot" id="newsFotoWeg">Foto entfernen</button></div>
      <label class="check"><input type="checkbox" name="homepage" ${n?.homepage ? 'checked' : ''}> Auch auf der Homepage zeigen</label>
      <p class="klein" id="newsHomepage" ${n?.homepage ? '' : 'hidden'}>Titel, Text und Foto sind dann für alle im Internet zu lesen, spätestens eine Stunde nach dem Veröffentlichen. Nenne dort niemanden, der damit nicht einverstanden ist.</p>
      <button class="btn voll" id="newsLos">${!offen ? 'Änderung speichern' : n ? 'Speichern' : 'Veröffentlichen'}</button>
      ${n?.geplant ? '<button type="button" class="btn rot voll" id="newsWeg">Geplante Nachricht löschen</button>' : ''}
      <p class="klein">${offen ? 'Die Nachricht erscheint auf der Startseite unter „Neues aus dem Verein“.' : 'Die Änderung ist sofort für alle zu sehen. Es wird kein neuer Push verschickt.'}</p></form>
    ${geplant.length ? ab('Geplant', geplant.map(x => rz(esc(x.titel), { sym: 'kalender', unter: `${zeit(x.geplant)}${x.geplant_push ? ', mit Push' : ''}`, ziel: `data-geplant="${x.id}"` })).join('')) : ''}`);
  const f = $('#newsForm'), fertig = () => geheZu('news', { vorstand: null, newsEdit: null });
  document.querySelectorAll('[data-geplant]').forEach(b => b.onclick = () => geheZu('vorstand', { newsEdit: geplant.find(x => x.id === +b.dataset.geplant) }));
  f.homepage?.addEventListener('change', () => { $('#newsHomepage').hidden = !f.homepage.checked; });
  // Foto: neu gewähltes wird sofort verkleinert und als Vorschau gezeigt, hochgeladen erst beim Speichern
  let fotoNeu = null, fotoRaus = false;
  zeigeFotos();
  f.foto.addEventListener('change', async () => {
    const datei = f.foto.files[0]; if (!datei) return;
    try { fotoNeu = await fotoKlein(datei); fotoRaus = false; const b = $('#newsFoto img'); b.src = URL.createObjectURL(fotoNeu); b.hidden = false; $('#newsFoto').hidden = false; }
    catch { fotoNeu = null; f.foto.value = ''; toast('Dieses Foto lässt sich nicht verwenden. Bitte ein anderes wählen.', true); }
  });
  $('#newsFotoWeg').onclick = () => { fotoNeu = null; fotoRaus = true; f.foto.value = ''; $('#newsFoto').hidden = true; };
  // lädt das neue Foto hoch und gibt zurück, was in news.foto stehen soll (undefined: unverändert)
  const fotoSpeichern = async () => {
    if (!fotoNeu) return fotoRaus && n?.foto ? null : undefined;
    const datei = `${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from(FOTOS).upload(datei, fotoNeu, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) { toast('Das Foto konnte nicht hochgeladen werden. Bitte noch einmal versuchen.', true); throw error; }
    return datei;
  };
  f.wann?.addEventListener('change', () => { const s = f.wann.value === 'spaeter'; $('#newsZeit').hidden = !s; $('#newsLos').textContent = s ? 'Planen' : 'Veröffentlichen'; });
  $('#newsWeg')?.addEventListener('click', async () => {
    if (!confirm('Geplante Nachricht löschen?')) return;
    await pruef(sb.from('news').delete().eq('id', n.id), 'Gelöscht'); fotoWeg(n.foto); geheZu('vorstand', { newsEdit: null });
  });
  f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f), inhaltNeu = { titel: d.titel.trim(), text: d.text, ...(f.homepage ? { homepage: !!d.homepage } : {}) };   // ohne Haken im Formular bleibt der Wert, wie er ist
    let foto; try { foto = await fotoSpeichern(); } catch { return; }
    if (foto !== undefined) inhaltNeu.foto = foto;
    const altesWeg = () => { if (foto !== undefined && n?.foto) fotoWeg(n.foto); };
    if (!offen) { await pruef(sb.from('news').update(inhaltNeu).eq('id', n.id), 'Gespeichert'); altesWeg(); return fertig(); }
    const spaeter = d.wann === 'spaeter', am = spaeter && d.zeit ? berlinZeit(d.zeit) : null;
    if (spaeter && !(am > new Date())) return toast('Bitte einen Zeitpunkt in der Zukunft wählen.', true);
    const row = { ...inhaltNeu, geplant: am?.toISOString() ?? null, geplant_push: !!am && !!d.push };
    if (n) {
      // Nur solange sie noch geplant ist, sonst ginge der Push doppelt raus
      const l = await pruef(sb.from('news').update(am ? row : { ...row, created_at: new Date().toISOString() }).eq('id', n.id).not('geplant', 'is', null).select('id'));
      if (!l?.length) { toast('Die Nachricht wurde inzwischen veröffentlicht.', true); return fertig(); }
    } else await pruef(sb.from('news').insert({ ...row, erstellt_von: S.ich.id }));
    altesWeg();
    if (am) { toast(`Geplant für ${zeit(am)}`, 'ok'); return geheZu('vorstand', { newsEdit: null }); }
    toast('Veröffentlicht', 'ok');
    if (d.push) await sendePush(row.titel, row.text.slice(0, 120), '?tab=news', null, 'news', 'news');
    fertig();
  };
}
// ---------- Kegelstüble auf der Homepage ----------
// Eine Zeile in „kegelstueble“ (Öffnungszeiten, Hinweis, Telefon, Texte, Speisekarte, Fotos), Bilder im Speicher „kegelstueble“.
// Pflegen dürfen der Zugang „Pächter“ und die Amtsträger. Die Homepage holt die Angaben mit ihrer Kopie ab.
const KS = 'kegelstueble', KS_TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'], KS_MAX = { karte: 4, fotos: 6 };
async function kegelstuebleSeite() {
  const eigen = S.tab === 'kegelstueble';   // Mitglied mit dem Amt „Pächter“: eigene Seite unter Verein mit den Reitern „Bahnbelegung“ und „Homepage“
  if (eigen && S.sub.ks === 'anfragen') {
    zeigeFuer('kegelstueble')(`${seitenkopf('Kegelstüble', 'Verein', 'verein')}${reiterHtml('kegelstueble', 'kopfteil')}<div id="bahnEl"></div>`);
    return bahnAnfragen($('#bahnEl'), { eintragen: () => geheZu('kegelstueble', { ks: 'bahn', bahn: 'neu' }) });
  }
  if (eigen) anfragenZahl();
  if (eigen && S.sub.ks !== 'seite') {
    const ziel = S.sub.bahn ?? null;
    zeigeFuer('kegelstueble')(`${ziel ? seitenkopf(ziel === 'neu' ? 'Vermietung eintragen' : 'Vermietung ändern', 'Bahnbelegung', 'kegelstueble', { bahn: null }) : seitenkopf('Kegelstüble', 'Verein', 'verein') + reiterHtml('kegelstueble', 'kopfteil')}<div id="bahnEl"></div>`);
    return bahnSeite($('#bahnEl'), { ziel, oeffne: z => geheZu('kegelstueble', { bahn: z }), kopf: true });
  }
  zeigeFuer(eigen ? 'kegelstueble' : 'vorstand')(`${eigen ? seitenkopf('Kegelstüble', 'Verein', 'verein') + reiterHtml('kegelstueble', 'kopfteil') : seitenkopf('Kegelstüble auf der Homepage', 'Vorstand', 'vorstand', { vorstand: null })}<div id="ksPflege"></div>
    ${eigen ? '' : `<p class="ab fussz">Die Pächterin pflegt diese Angaben selbst. Ist sie Mitglied, gibt ihr der Admin oder der 1./2. Vorstand unter „Mitglieder und Ämter“ das Amt „Pächter Kegelstüble“. Ist sie kein Mitglied, registriert sie sich in der App und bekommt dort bei „Wartet auf Freigabe“ nur den Zugang fürs Kegelstüble.</p>`}`);
  await kegelstuebleFormular($('#ksPflege'));
}
// Neues aus dem Kegelstüble: kurze Meldungen mit Ablaufdatum (Tabelle kegelstueble_neues). Schreiben kann nur die Pächterin, Amtsträger können löschen.
// Zu sehen auf der Homepage und in der App unter Verein; Ablauf auch hier prüfen, gelöscht wird erst nachts.
const ladeKsNeues = () => sb.from('kegelstueble_neues').select('*').gte('bis', heuteIso()).order('am', { ascending: false }).then(({ data }) => data ?? [], () => []);
async function kegelstuebleNeues(el, offen = null) {
  const liste = await ladeKsNeues(), schreibt = istPaechter(S.ich);
  if (!el.isConnected) return;
  const voll = !offen && liste.length >= 3;
  el.innerHTML = `${!schreibt ? '' : `<form class="karte" id="ksnForm"><h3>${offen ? 'Meldung ändern' : 'Neues schreiben'}</h3>${voll ? '<p>Es stehen schon drei Meldungen da. Lösche zuerst eine, dann kannst du eine neue schreiben.</p>' : `
      <label>Überschrift<input name="titel" minlength="3" maxlength="60" required value="${esc(offen?.titel ?? '')}" placeholder="z. B. Schlachtplatte am Samstag"></label>
      <label>Text (freiwillig)<textarea name="text" rows="3" maxlength="300">${esc(offen?.text ?? '')}</textarea></label>
      <label>Zeigen bis<input type="date" name="bis" required min="${heuteIso()}" max="${plusTage(heuteIso(), 90)}" value="${offen?.bis ?? plusTage(heuteIso(), 7)}"></label>
      ${offen ? '' : '<label class="check"><input type="checkbox" name="push"> Auch als Nachricht ans Handy der Mitglieder</label>'}
      <button class="btn voll">${offen ? 'Speichern' : 'Veröffentlichen'}</button>${offen ? '<button type="button" class="btn zweit voll" id="ksnAb">Abbrechen</button>' : ''}
      <p class="klein">Steht in der App sofort unter „Verein“, auf der Homepage in der Regel noch am selben Tag. Nach dem letzten Tag verschwindet die Meldung von selbst. Eine Nachricht ans Handy geht höchstens einmal am Tag.</p>`}</form>`}
    ${schreibt || liste.length ? `<div class="karte"><h3>Gerade zu sehen</h3>${liste.map(n => `<div class="wunsch"><p class="wt">${esc(n.titel)}</p>${n.text ? `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(n.text)}</span>` : ''}<small>bis ${tagMonat(isoTag(n.bis))}</small>
      <div>${schreibt ? `<button type="button" class="link" data-ksnauf="${n.id}">Ändern</button> ` : ''}<button type="button" class="link rot" data-ksnweg="${n.id}">Löschen</button></div></div>`).join('') || '<p class="klein grau">Im Moment steht keine Meldung da.</p>'}</div>` : ''}`;
  const f = $('#ksnForm');
  if (f) f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f), knopf = f.querySelector('.btn'); if (voll) return; knopf.disabled = true;
    try {
      const wie = await pruef(sb.rpc('kegelstueble_neues_speichern', { p_id: offen?.id ?? null, p_titel: d.titel, p_text: d.text, p_bis: d.bis, p_push: !!f.push?.checked }));
      toast(wie === 'push' ? 'Veröffentlicht, die Mitglieder bekommen eine Nachricht' : offen ? 'Gespeichert' : 'Veröffentlicht', 'ok'); kegelstuebleNeues(el);
    } catch { knopf.disabled = false; /* Meldung kam schon */ }
  };
  if ($('#ksnAb')) $('#ksnAb').onclick = () => kegelstuebleNeues(el);
  el.querySelectorAll('[data-ksnauf]').forEach(b => b.onclick = async () => { await kegelstuebleNeues(el, liste.find(n => n.id === +b.dataset.ksnauf)); el.scrollIntoView({ block: 'start' }); });
  el.querySelectorAll('[data-ksnweg]').forEach(b => b.onclick = async () => { if (!confirm('Diese Meldung löschen? Auf der Homepage verschwindet sie in der Regel noch am selben Tag.')) return;
    try { await pruef(sb.from('kegelstueble_neues').delete().eq('id', +b.dataset.ksnweg), 'Gelöscht'); } catch { /* Meldung kam schon */ } kegelstuebleNeues(el); });
}
// Ziel der Push-Nachricht und des Eintrags unter Verein
async function ksNeuesSeite() {
  const liste = await ladeKsNeues();
  zeigeFuer('profil')(`${pKopf('kegelstueble')}${ab('', liste.map(n => `<div class="wunsch"><p class="wt">${esc(n.titel)}</p>${n.text ? `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(n.text)}</span>` : ''}<small>${vorTagen(n.am)}</small></div>`).join('') || '<p class="leerz">Gerade gibt es nichts Neues.</p>')}
    ${ab('', rz('Öffnungszeiten, Speisekarte, Bahn mieten', { sym: 'link', unter: 'auf der Homepage', href: `${HOMEPAGE_URL}kegelstueble.html`, ziel: neuesFenster }))}`);
}
async function kegelstuebleFormular(el) {
  let k;
  try { k = await pruef(sb.from(KS).select('*').eq('id', 1).single()); }
  catch { if (el.isConnected) el.innerHTML = '<div class="karte"><p>Die Angaben sind gerade nicht abrufbar. Bitte später noch einmal versuchen.</p></div>'; return; }
  if (!el.isConnected) return;
  // vorhandene Bilder: { datei }, neu gewählte: { bild, adresse } (hochgeladen erst beim Speichern)
  const listen = { karte: k.karte.map(datei => ({ datei })), fotos: k.fotos.map(datei => ({ datei })) };
  const bilder = (art, titel, text, knopf) => `<div class="karte"><h3>${titel}</h3><div class="ksbilder" id="ks_${art}"></div>
      <label>${knopf}<input type="file" accept="image/*" id="ksNeu_${art}"></label><p class="klein">${text}</p></div>`;
  el.innerHTML = `<div id="ksNeues"></div><form id="ksForm">
    <div class="karte"><h3>Öffnungszeiten</h3>
      ${KS_TAGE.map((t, i) => { const z = k.zeiten[i]; return `<div class="kstag"><label class="check"><input type="checkbox" name="auf${i}" ${z ? 'checked' : ''}> ${t}</label>
        <span class="kszeit" ${z ? '' : 'hidden'}><input type="time" name="von${i}" value="${esc(z?.von ?? '17:30')}" aria-label="${t} von"><span>bis</span><input type="time" name="bis${i}" value="${esc(z?.bis ?? '23:00')}" aria-label="${t} bis"></span>
        <span class="grau" ${z ? 'hidden' : ''}>Ruhetag</span></div>`; }).join('')}
      <label>Zusatz zu den Zeiten<input name="zeiten_zusatz" maxlength="200" value="${esc(k.zeiten_zusatz)}" placeholder="z. B. Sonntage und Feiertage nach Absprache"></label></div>
    <div class="karte"><h3>Hinweis für Gäste</h3><label>Hinweis<textarea name="hinweis" rows="3" maxlength="400" placeholder="z. B. Vom 1. bis 14. August machen wir Urlaub.">${esc(k.hinweis)}</textarea></label>
      <p class="klein">Steht ganz oben auf der Seite, solange hier etwas eingetragen ist.</p></div>
    ${bilder('karte', 'Speisekarte', 'Bis zu 4 Seiten. Am besten gerade von oben und bei gutem Licht fotografieren.', 'Seite fotografieren oder auswählen').replace(/<\/div>$/, '')}
      <div id="ksPdf"></div><label>Oder die Speisekarte als PDF<input type="file" accept="application/pdf,.pdf" id="ksPdfNeu"></label>
      <p class="klein">Eine PDF-Datei bis 2 MB. Sie erscheint auf der Homepage als Knopf „Speisekarte als PDF“, zusätzlich zu den Fotos.</p></div>
    ${bilder('fotos', 'Fotos', 'Bis zu 6 Fotos, zum Beispiel Gaststube, Essen, Bahnen. Bitte nur Fotos, auf denen alle Abgebildeten einverstanden sind.', 'Foto hinzufügen')}
    <div class="karte"><h3>Telefon und Texte</h3>
      <label>Telefon für Anfragen<input name="telefon" inputmode="tel" maxlength="30" pattern="[0-9 +/()\-]*" value="${esc(k.telefon)}"></label>
      <label>Bahn mieten<textarea name="text_bahn" rows="5" maxlength="800">${esc(k.text_bahn)}</textarea></label>
      <label>Essen und Trinken<textarea name="text_essen" rows="4" maxlength="800">${esc(k.text_essen)}</textarea></label>
      <button class="btn voll" id="ksLos">Speichern</button>
      <p class="klein">Alles hier ist danach für jeden im Internet zu lesen. Die Homepage übernimmt die Angaben von selbst, in der Regel noch am selben Tag. <a href="${HOMEPAGE_URL}kegelstueble.html" ${neuesFenster}>Seite ansehen</a></p></div></form>`;
  kegelstuebleNeues($('#ksNeues'));
  const f = $('#ksForm');
  const zeichne = art => {
    const box = $(`#ks_${art}`), l = listen[art];
    box.innerHTML = l.map((x, i) => `<div class="ksbild"><img ${x.adresse ? `src="${x.adresse}"` : `data-ks="${esc(x.datei)}" hidden`} alt="${art === 'karte' ? `Speisekarte, Seite ${i + 1}` : `Foto ${i + 1}`}"><button type="button" class="link rot" data-ksweg="${i}">Entfernen</button></div>`).join('') || '<p class="klein grau">Noch nichts hochgeladen.</p>';
    box.querySelectorAll('img[data-ks]').forEach(async b => { const { data } = await sb.storage.from(KS).download(b.dataset.ks).catch(() => ({})); if (data) { b.src = URL.createObjectURL(data); b.hidden = false; } });
    box.querySelectorAll('[data-ksweg]').forEach(b => b.onclick = () => { l.splice(+b.dataset.ksweg, 1); zeichne(art); });
    $(`#ksNeu_${art}`).closest('label').hidden = l.length >= KS_MAX[art];
  };
  // PDF der Speisekarte: { datei } vorhanden, { pdf, name } neu gewählt, null keins
  let pdf = k.karte_pdf ? { datei: k.karte_pdf } : null;
  const zeichnePdf = () => {
    $('#ksPdf').innerHTML = pdf ? `<div class="zeile-karte"><span class="fett">${pdf.datei ? 'PDF ist hochgeladen' : esc(pdf.name)}</span><span>${pdf.datei ? '<button type="button" class="link" id="ksPdfAuf">Ansehen</button> ' : ''}<button type="button" class="link rot" id="ksPdfWeg">Entfernen</button></span></div>` : '';
    $('#ksPdfWeg')?.addEventListener('click', () => { pdf = null; zeichnePdf(); });
    $('#ksPdfAuf')?.addEventListener('click', async () => { const { data } = await sb.storage.from(KS).download(pdf.datei).catch(() => ({})); if (data) window.open(URL.createObjectURL(data), '_blank', 'noopener'); else toast('Die Datei ist gerade nicht abrufbar.', true); });
    $('#ksPdfNeu').closest('label').firstChild.textContent = pdf ? 'PDF ersetzen' : 'Oder die Speisekarte als PDF';
  };
  zeichnePdf();
  $('#ksPdfNeu').addEventListener('change', async e => {
    const datei = e.target.files[0]; e.target.value = ''; if (!datei) return;
    const anfang = new TextDecoder().decode(await datei.slice(0, 5).arrayBuffer());
    if (anfang !== '%PDF-') return toast('Das ist keine PDF-Datei.', true);
    if (datei.size > 2097152) return toast('Die PDF-Datei ist größer als 2 MB. Bitte kleiner speichern oder die Seiten fotografieren.', true);
    pdf = { pdf: datei, name: datei.name }; zeichnePdf();
  });
  for (const art of ['karte', 'fotos']) {
    zeichne(art);
    $(`#ksNeu_${art}`).addEventListener('change', async e => {
      const datei = e.target.files[0]; e.target.value = ''; if (!datei || listen[art].length >= KS_MAX[art]) return;
      try { const bild = await fotoKlein(datei, art === 'karte' ? 450000 : 300000); listen[art].push({ bild, adresse: URL.createObjectURL(bild) }); zeichne(art); }
      catch { toast('Dieses Bild lässt sich nicht verwenden. Bitte ein anderes wählen.', true); }
    });
  }
  KS_TAGE.forEach((_, i) => f[`auf${i}`].addEventListener('change', e => { const z = e.target.closest('.kstag'); z.querySelector('.kszeit').hidden = !e.target.checked; z.querySelector('.grau').hidden = e.target.checked; }));
  f.onsubmit = async e => {
    e.preventDefault(); const knopf = $('#ksLos'), uhr = /^([01]\d|2[0-3]):[0-5]\d$/;
    const zeiten = KS_TAGE.map((_, i) => f[`auf${i}`].checked ? { von: f[`von${i}`].value, bis: f[`bis${i}`].value } : null);
    if (zeiten.some(z => z && !(uhr.test(z.von) && uhr.test(z.bis)))) return toast('Bitte bei jedem geöffneten Tag beide Uhrzeiten eintragen.', true);
    knopf.disabled = true;
    try {
      for (const art of ['karte', 'fotos']) for (const x of listen[art]) {
        if (x.datei) continue;
        const datei = `${crypto.randomUUID()}.jpg`;
        const { error } = await sb.storage.from(KS).upload(datei, x.bild, { contentType: 'image/jpeg', cacheControl: '31536000' });
        if (error) { toast('Ein Bild konnte nicht hochgeladen werden. Bitte noch einmal versuchen.', true); return; }
        x.datei = datei;
      }
      if (pdf && !pdf.datei) {
        const datei = `${crypto.randomUUID()}.pdf`;
        const { error } = await sb.storage.from(KS).upload(datei, pdf.pdf, { contentType: 'application/pdf', cacheControl: '31536000' });
        if (error) { toast('Die PDF-Datei konnte nicht hochgeladen werden. Bitte noch einmal versuchen.', true); return; }
        pdf = { datei }; zeichnePdf();
      }
      const d = formDaten(f), neu = { zeiten, zeiten_zusatz: d.zeiten_zusatz.trim(), hinweis: d.hinweis.trim(), telefon: d.telefon.trim(), text_bahn: d.text_bahn.trim(), text_essen: d.text_essen.trim(),
        karte: listen.karte.map(x => x.datei), fotos: listen.fotos.map(x => x.datei), karte_pdf: pdf?.datei ?? null };
      const zeilen = await pruef(sb.from(KS).update(neu).eq('id', 1).select('id'));
      if (!zeilen?.length) return toast('Das Speichern hat nicht geklappt. Bitte neu anmelden und noch einmal versuchen.', true);
      toast('Gespeichert', 'ok');
      // was nicht mehr eingetragen ist, aus dem Speicher nehmen
      const bleibt = new Set([...neu.karte, ...neu.fotos, neu.karte_pdf]), weg = [...k.karte, ...k.fotos, k.karte_pdf].filter(x => x && !bleibt.has(x));
      if (weg.length) sb.storage.from(KS).remove(weg).catch(() => {});
      k = { ...k, ...neu };
    } catch { /* Meldung kam schon */ } finally { knopf.disabled = false; }
  };
}
// ---------- Bahnbelegung (Rechenteil js/bahn.js, Daten aus bahn_kalender()) ----------
// Training und Heimspiele kommen von selbst aus Trainingstagen und Spielplan, Vermietungen trägt nur der Pächter ein. Amtsträger sehen sie ohne Notiz.
// Gelesen wird mit rpc (POST): So legt der Service Worker die Telefonnummern der Gäste nicht im Gerätespeicher ab.
const BAHN_ART = { T: 'Training', H: 'Heimspiel', V: 'Vermietet' }, bahnMarke = a => `<span class="bmarke ${a}" aria-hidden="true">${a}</span>`;
const bahnStand = { monat: null, tag: null };   // bleibt beim Öffnen und Schließen des Formulars stehen
// el: leeres Element; ziel: null Kalender, 'neu' oder Nummer des Eintrags; oeffne: wechselt das Ziel (fehlt beim Vorstand: nur ansehen); kopf: Überschrift steht schon im Seitenkopf
async function bahnSeite(el, { ziel = null, oeffne = null, kopf = false } = {}) {
  const heute = heuteIso(), jetzt = heute.slice(0, 7), ab1 = `${plusMonate(jetzt, -2)}-01`, bis = plusTage(`${plusMonate(jetzt, MONATE_VORAUS + 1)}-01`, -1);
  let d;
  try { d = await pruef(sb.rpc('bahn_kalender', { p_von: ab1, p_bis: bis })); }
  catch { if (el.isConnected) el.innerHTML = '<div class="karte"><p>Die Bahnbelegung ist gerade nicht abrufbar. Bitte später noch einmal versuchen.</p></div>'; return; }
  if (!el.isConnected) return;
  const darf = !!oeffne && istPaechter(S.ich), eintrag = darf && ziel && ziel !== 'neu' ? d.vermietet.find(v => v.id === +ziel) : null;
  if (darf && (ziel === 'neu' || eintrag)) return bahnFormular(el, d, eintrag, { oeffne, kopf, heute, bis });
  const alle = belegung(d, d.vermietet, ab1, bis);
  bahnStand.monat ??= jetzt;
  const zeile = x => { const zeit = `${uhr(x.von)} bis ${uhr(x.bis)} Uhr`;
    const unter = `${zeit}${x.art === 'H' ? `, Beginn ${x.beginn.map(uhr).join(' und ')} Uhr` : x.art === 'V' ? `<br>${bahnText(x.bahnen)}${x.woechentlich ? ', jede Woche' : ''}` : ''}${x.notiz ? `<br>${esc(x.notiz)}` : ''}${x.mit?.length ? `<em>Überschneidung: ${x.mit.map(esc).join(', ')}</em>` : ''}`;
    const innen = `<span class="bd"><b>${x.tag.slice(8)}.${x.tag.slice(5, 7)}.</b>${wochentag(isoTag(x.tag)).slice(0, 2)}</span>${bahnMarke(x.art)}<span class="t"><b>${esc(x.titel)}</b><small>${unter}</small></span>`;
    return x.art === 'V' && darf ? `<button type="button" class="bzeile" data-bahnid="${x.id}" data-bahnam="${x.tag}">${innen}${symbol('rechts', 'pf')}</button>` : `<div class="bzeile">${innen}</div>`; };
  const zeichne = () => {
    const m = bahnStand.monat, tag = bahnStand.tag?.startsWith(m) ? bahnStand.tag : null, name = new Date(`${m}-01T12:00:00Z`).toLocaleDateString('de-DE', { ...TZ, month: 'long' });
    const imMonat = alle.filter(x => x.tag.startsWith(m)), liste = tag ? imMonat.filter(x => x.tag === tag) : m === jetzt ? alle.filter(x => x.tag >= heute && x.tag <= plusTage(heute, 31)) : imMonat;
    const frei = tag ? BAHNEN.filter(b => !liste.some(x => x.bahnen.includes(b))) : [];
    el.innerHTML = `${darf ? `<div class="knopfleiste"><button type="button" class="btn voll" id="bahnNeu">${tag && tag >= heute ? `Vermietung am ${tagMonat(isoTag(tag))} eintragen` : 'Vermietung eintragen'}</button></div>` : ''}
      <section class="ab"><div class="bkal"><div class="bkopf"><button type="button" data-blaettern="-1" aria-label="Voriger Monat" ${m <= ab1.slice(0, 7) ? 'disabled' : ''}>${symbol('links')}</button><b aria-live="polite">${name} ${m.slice(0, 4)}</b><button type="button" data-blaettern="1" aria-label="Nächster Monat" ${m >= bis.slice(0, 7) ? 'disabled' : ''}>${symbol('rechts')}</button></div>
        <div class="btage">${KS_TAGE.map(t => `<i aria-hidden="true">${t.slice(0, 2)}</i>`).join('')}${blatt(m).map(t => { if (!t.startsWith(m)) return '<span></span>';
          const arten = ['T', 'H', 'V'].filter(a => imMonat.some(x => x.tag === t && x.art === a));
          return `<button type="button" data-bahntag="${t}" class="${t === heute ? 'heute' : ''} ${t === tag ? 'wahl' : ''}" aria-pressed="${t === tag}" aria-label="${wochentag(isoTag(t))}, ${tagMonat(isoTag(t))}: ${arten.map(a => BAHN_ART[a]).join(', ') || 'frei'}">${+t.slice(8)}<span>${arten.map(bahnMarke).join('')}</span></button>`; }).join('')}</div>
        <div class="blegende">${Object.entries(BAHN_ART).map(([a, t]) => `<span>${bahnMarke(a)}${t}</span>`).join('')}</div></div></section>
      ${ab(tag ? `${wochentag(isoTag(tag))}, ${tagMonat(isoTag(tag))}` : m > jetzt || m < jetzt ? `Belegt im ${name}` : 'Als Nächstes belegt', `${liste.map(zeile).join('') || `<p class="leerz">${tag ? 'An diesem Tag ist nichts eingetragen.' : 'Nichts eingetragen.'}</p>`}${tag && liste.length && frei.length ? `<p class="bfrei">Den ganzen Tag frei: ${frei.length === 1 ? 'Bahn' : 'Bahnen'} ${frei.join(', ')}</p>` : ''}${tag ? '<div class="balle"><button type="button" class="link" id="bahnAlle">Ganzen Monat zeigen</button></div>' : ''}`)}
      <p class="ab fussz">Training und Heimspiele stehen von selbst hier, auch wenn sie verlegt werden. Ein Heimspiel belegt die Bahnen ab einer Stunde vor Beginn bis etwa drei Stunden danach.${darf ? '' : ' Vermietungen trägt die Pächterin ein.'}</p>`;
    el.querySelectorAll('[data-blaettern]').forEach(b => b.onclick = () => { bahnStand.monat = plusMonate(m, +b.dataset.blaettern); bahnStand.tag = null; zeichne(); el.querySelector(`[data-blaettern="${b.dataset.blaettern}"]`).focus({ preventScroll: true }); });
    el.querySelectorAll('[data-bahntag]').forEach(b => b.onclick = () => { bahnStand.tag = tag === b.dataset.bahntag ? null : b.dataset.bahntag; zeichne(); el.querySelector(`[data-bahntag="${b.dataset.bahntag}"]`).focus({ preventScroll: true }); });
    el.querySelectorAll('[data-bahnid]').forEach(b => b.onclick = () => { bahnStand.termin = b.dataset.bahnam; oeffne(b.dataset.bahnid); });
    $('#bahnAlle')?.addEventListener('click', () => { bahnStand.tag = null; zeichne(); });
    $('#bahnNeu')?.addEventListener('click', () => { bahnStand.anfrage = null; oeffne('neu'); });
  };
  zeichne();
}
function bahnFormular(el, d, e, { oeffne, kopf, heute, bis }) {
  const wahl = bahnStand.tag && bahnStand.tag >= heute ? bahnStand.tag : heute, termin = e?.woechentlich ? bahnStand.termin : null;
  const a = e ? null : bahnStand.anfrage;   // aus einer Anfrage von der Homepage: Felder sind schon ausgefüllt
  const aNotiz = a ? [a.name, a.kontakt, `${a.personen} Personen`, bahnZahl(a.bahnen), a.nachricht].filter(Boolean).join(', ').slice(0, 300) : '';
  const zurueck = () => { bahnStand.anfrage = null; oeffne(null); }, feld = (n, v) => `name="${n}" value="${esc(v)}"`;
  el.innerHTML = `<form id="bahnForm" class="karte">${kopf ? '' : `<h3>${e ? 'Vermietung ändern' : 'Vermietung eintragen'}</h3>`}
      <label>Anlass<input ${feld('anlass', e?.anlass ?? a?.anlass ?? '')} maxlength="60" required placeholder="z. B. Geburtstag, Stammtisch"></label>
      <p class="klein">Den Anlass sieht auch der Vorstand. Namen bitte nur in die Notiz.</p>
      <label>${e?.woechentlich ? 'Erster Tag' : 'Tag'}<input type="date" ${feld('datum', e?.datum ?? a?.datum ?? wahl)} required></label>
      <div class="bzeiten"><label>Von<input type="time" ${feld('von', e?.von ?? a?.von ?? '18:00')} required></label><label>Bis<input type="time" ${feld('bis', e?.bis ?? a?.bis ?? '22:00')} required></label></div>
      <fieldset class="bbahnen"><legend>Welche Bahnen?${a ? ` Angefragt: ${bahnZahl(a.bahnen)}` : ''}</legend>${BAHNEN.map(b => `<label><input type="checkbox" name="bahn" value="${b}" ${e?.bahnen.includes(b) ? 'checked' : ''}><span>${b}</span></label>`).join('')}<button type="button" class="link" id="bahnenAlle">Alle</button></fieldset>
      <div id="bahnWarn" role="status"></div>
      <label>Wiederholen<select name="wdh"><option value="">Einmalig</option><option value="1" ${e?.woechentlich ? 'selected' : ''}>Jede Woche</option></select></label>
      <label id="serieBis" ${e?.woechentlich ? '' : 'hidden'}>Letzter Tag (freiwillig)<input type="date" ${feld('serie_bis', e?.serie_bis ?? '')}></label>
      <label>Notiz, in der App nur für dich<textarea name="notiz" rows="3" maxlength="300" placeholder="z. B. Name und Telefon des Gastes">${esc(e?.notiz ?? aNotiz)}</textarea></label>
      <p class="klein">Die Notiz wird 30 Tage nach dem letzten Termin gelöscht.</p>
      <button class="btn voll" id="bahnLos">Speichern</button>
      ${kopf ? '' : '<button type="button" class="btn zweit voll" id="bahnAb">Zurück zum Kalender</button>'}</form>
    ${e ? `<div class="karte">${termin ? `<button type="button" class="btn zweit voll" id="bahnTagWeg">Nur am ${tagMonat(isoTag(termin))} ausfallen lassen</button>` : ''}<button type="button" class="link rot" id="bahnWeg">${e.woechentlich ? 'Ganze Wiederholung löschen' : 'Vermietung löschen'}</button></div>` : ''}`;
  const f = $('#bahnForm'), lies = () => { const x = formDaten(f); return { id: e?.id ?? null, anlass: x.anlass.trim(), datum: x.datum, von: x.von, bis: x.bis, bahnen: new FormData(f).getAll('bahn').map(Number), woechentlich: !!x.wdh, serie_bis: x.wdh && x.serie_bis || null, ausnahmen: e?.ausnahmen ?? [], notiz: x.notiz.trim() }; };
  const warne = () => {
    const x = lies(); $('#serieBis').hidden = !x.woechentlich;
    const l = x.datum && x.von && x.bis && x.bahnen.length ? konflikte(x, d, d.vermietet, bis) : [];
    $('#bahnWarn').innerHTML = l.length ? `<div class="bwarn">${symbol('warnung')}<span><b>${l.length === 1 ? 'Überschneidung' : `${l.length} Überschneidungen`}</b>${l.slice(0, 3).map(k => `<br>${tagMonat(isoTag(k.tag))}: ${esc(k.titel)}, ${uhr(k.von)} bis ${uhr(k.bis)} Uhr${k.art === 'V' ? `, ${bahnText(k.bahnen)}` : ''}`).join('')}${l.length > 3 ? `<br>und ${l.length - 3} weitere` : ''}<br>Speichern geht trotzdem.</span></div>` : '';
  };
  f.addEventListener('input', warne); f.addEventListener('change', warne); warne();
  $('#bahnenAlle').onclick = () => { f.querySelectorAll('[name=bahn]').forEach(b => { b.checked = true; }); warne(); };
  $('#bahnAb')?.addEventListener('click', zurueck);
  f.onsubmit = async ev => {
    ev.preventDefault(); const x = lies();
    if (!x.anlass) return toast('Bitte einen Anlass eintragen.', true);
    if (!x.bahnen.length) return toast('Bitte mindestens eine Bahn wählen.', true);
    if (x.bis <= x.von) return toast('Das Ende muss nach dem Beginn liegen. Geht es über Mitternacht, trage 23:59 ein.', true);
    if (x.serie_bis && x.serie_bis < x.datum) return toast('Der letzte Tag liegt vor dem ersten.', true);
    $('#bahnLos').disabled = true;
    try {
      await pruef(sb.rpc('bahn_speichern', { p_id: x.id, p_datum: x.datum, p_von: x.von, p_bis: x.bis, p_bahnen: x.bahnen, p_anlass: x.anlass, p_woechentlich: x.woechentlich, p_serie_bis: x.serie_bis, p_notiz: x.notiz }), 'Gespeichert');
      if (a) { await sb.rpc('bahn_anfrage_loeschen', { p_id: a.id }); anfragenZahl(); }   // steht jetzt in der Bahnbelegung; Name und Telefon in der Notiz
      bahnStand.monat = x.datum < heute ? heute.slice(0, 7) : x.datum <= bis ? x.datum.slice(0, 7) : bahnStand.monat; bahnStand.tag = null; zurueck();
    } catch { if ($('#bahnLos')) $('#bahnLos').disabled = false; }   // Meldung kam schon
  };
  const loesche = async (tag, frage, ok) => { if (!confirm(frage)) return;
    try { await pruef(sb.rpc('bahn_loeschen', { p_id: e.id, p_tag: tag }), ok); bahnStand.tag = null; zurueck(); } catch { /* Meldung kam schon */ } };
  $('#bahnTagWeg')?.addEventListener('click', () => loesche(termin, `„${e.anlass}“ am ${tagMonat(isoTag(termin))} ausfallen lassen?`, 'Fällt aus'));
  $('#bahnWeg')?.addEventListener('click', () => loesche(null, e.woechentlich ? `„${e.anlass}“ mit allen Terminen löschen?` : `„${e.anlass}“ löschen?`, 'Gelöscht'));
}
// Anfragen „Bahn mieten“ von der Homepage, nur für die Pächterin (bahn_anfragen()). „Eintragen“ füllt das Formular der Bahnbelegung aus
const bahnZahl = n => n === 1 ? '1 Bahn' : `${n} Bahnen`;
function zeigeAnfragenZahl(n) {
  document.querySelectorAll('[data-ksteil="anfragen"], .kreiter[data-punkt="kegelstueble"] button:first-child').forEach(b => { b.textContent = n ? `Anfragen (${n})` : 'Anfragen'; });
}
async function anfragenZahl() {
  try { const { data } = await sb.rpc('bahn_anfragen'); if (Array.isArray(data)) zeigeAnfragenZahl(data.length); } catch { /* nur die Zahl am Reiter */ }
}
async function bahnAnfragen(el, { eintragen }) {
  const heute = heuteIso();
  let liste, d;
  try { [liste, d] = await Promise.all([pruef(sb.rpc('bahn_anfragen')), pruef(sb.rpc('bahn_kalender', { p_von: heute, p_bis: plusTage(heute, 366) }))]); }
  catch { if (el.isConnected) el.innerHTML = '<div class="karte"><p>Die Anfragen sind gerade nicht abrufbar. Bitte später noch einmal versuchen.</p></div>'; return; }
  if (!el.isConnected) return;
  zeigeAnfragenZahl(liste.length);
  const lage = a => {
    if (a.datum < heute) return '<small>Der Tag ist vorbei.</small>';
    const { frei, weg, reicht } = pruefeAnfrage(a, d, d.vermietet), freiText = frei.length ? `Frei: ${bahnText(frei)}` : 'Keine Bahn frei';
    return !weg.length ? '<small>Zu der Zeit sind alle 4 Bahnen frei.</small>' : reicht ? `<small>${freiText}</small>`
      : `<div class="bwarn">${symbol('warnung')}<span><b>Überschneidung</b>${weg.map(w => `<br>${esc(w.titel)}, ${uhr(w.von)} bis ${uhr(w.bis)} Uhr`).join('')}<br>${freiText}</span></div>`; };
  const eintrag = a => { const mail = a.kontakt.includes('@');
    return `<div class="wunsch"><p class="wt">${wochentag(isoTag(a.datum))}, ${tagMonat(isoTag(a.datum))}, ${uhr(minuten(a.von))} bis ${uhr(minuten(a.bis))} Uhr</p>
      <span>${a.personen === 1 ? '1 Person' : `${a.personen} Personen`}, ${bahnZahl(a.bahnen)}, ${esc(a.anlass)}</span>${a.nachricht ? `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(a.nachricht)}</span>` : ''}
      ${lage(a)}<small style="overflow-wrap:anywhere">${esc(a.name)}, ${esc(a.kontakt)}</small><small>Angefragt am ${tagMonat(a.am)}, ${fZeit(a.am)} Uhr</small>
      <div class="zweik"><a class="btn" style="text-decoration:none" href="${mail ? `mailto:${esc(a.kontakt)}?subject=${encodeURIComponent('Deine Anfrage im Kegelstüble')}` : `tel:${esc(a.kontakt.replace(/[^0-9+]/g, ''))}`}">${mail ? 'E-Mail' : 'Anrufen'}</a>${a.datum < heute ? '' : `<button type="button" class="btn zweit" data-aein="${a.id}">Eintragen</button>`}</div>
      <button type="button" class="link" data-aloesch="${a.id}">Anfrage löschen</button></div>`; };
  el.innerHTML = `<div id="ksPush"></div>${ab('Offen', liste.map(eintrag).join('') || '<p class="leerz">Gerade ist keine Anfrage offen.</p>', { zahl: liste.length })}
    <p class="ab fussz">Die Anfragen kommen von der Homepage, nur du siehst sie. „Eintragen“ übernimmt sie in die Bahnbelegung. Dem Gast sagst du selbst zu oder ab. 30 Tage nach dem Wunschtag wird eine Anfrage gelöscht.</p>`;
  el.querySelectorAll('[data-aein]').forEach(b => b.onclick = () => { bahnStand.anfrage = liste.find(a => a.id === +b.dataset.aein); eintragen(); });
  el.querySelectorAll('[data-aloesch]').forEach(b => b.onclick = async () => { if (!confirm('Diese Anfrage löschen? Der Gast bekommt davon keine Nachricht.')) return;
    try { await pruef(sb.rpc('bahn_anfrage_loeschen', { p_id: +b.dataset.aloesch }), 'Gelöscht'); } catch { /* Meldung kam schon */ } bahnAnfragen(el, { eintragen }); });
  // Push: ohne sie merkt die Pächterin eine Anfrage erst beim Öffnen der App. Ohne Mitgliedschaft hat sie sonst nirgends einen Schalter
  const zeichnePush = async () => {
    const ps = await pushStatus().catch(() => 'nicht'), feld = $('#ksPush'); if (!feld) return;
    const zu_ = 'Notification' in window && Notification.permission === 'denied';
    feld.innerHTML = ps === 'an' ? (S.ich.freigegeben ? '' : '<div class="pushzeile-start"><span>Benachrichtigungen sind an</span><button type="button" class="link" id="ksPushAus">Ausschalten</button></div>')
      : `<div class="karte"><h3>Neue Anfragen gleich mitbekommen</h3>${istIOS() && !installiert() ? '<p>Auf dem iPhone geht das nur mit der App auf dem Home-Bildschirm: in Safari auf „Teilen“, dann „Zum Home-Bildschirm“. Danach die App dort öffnen.</p>'
        : ps === 'nicht' ? '<p>Dieser Browser unterstützt keine Benachrichtigungen.</p>'
        : zu_ ? '<p>Benachrichtigungen sind für die App auf diesem Gerät gesperrt. Erlaube sie in den Einstellungen des Handys bei dieser App und öffne sie neu.</p>'
        : '<p>Du bekommst dann eine Nachricht auf dieses Gerät, sobald jemand eine Bahn anfragt.</p><button type="button" class="btn voll" id="ksPushAn">Benachrichtigungen einschalten</button>'}</div>`;
    const an = $('#ksPushAn'), aus = $('#ksPushAus');
    if (an) an.onclick = async () => { an.disabled = true; await pushAn().catch(err => toast(err.message, true)); zeichnePush(); };
    if (aus) aus.onclick = async () => { aus.disabled = true; await pushAus().catch(err => toast(err.message, true)); zeichnePush(); };
  };
  zeichnePush();
}
// Anfragen aus dem Kontaktformular der Homepage: lesen, per E-Mail antworten, abhaken (nur Amtsträger, Tabelle kontakt_anfragen)
// ----- Ehrungen: runde Jahre im Verein je Kalenderjahr, mit Haken für Urkunde und Übergabe (Tabelle ehrungen, nur Amtsträger) -----
const EHRUNG = { urkunde: 'Urkunde da', ueberreicht: 'Überreicht' };
async function ehrungenSeite() {
  const [, { data: haken, error }] = await Promise.all([ladeMitglieder(), sb.from('ehrungen').select('*')]);   // error: Liste trotzdem zeigen, nur ohne Haken
  const heuer = +heuteIso().slice(0, 4), jahr = S.sub.ehrJahr ?? heuer, leute = waehlbar();
  const hat = (id, j, art) => haken?.find(h => h.profile_id === id && h.jahr === j && h.art === art);
  const liste = jubilare(leute, jahr), offen = error || jahr !== heuer ? [] : offeneEhrungen(leute, jahr, (id, j) => hat(id, j, 'ueberreicht')), ohne = leute.filter(m => !m.eintritt);
  const seitTag = p => `${tagMonat(isoTag(p.eintritt))} ${p.eintritt.slice(0, 4)}`;
  const knopf = (j, art) => { const h = hat(j.p.id, j.jahr, art);
    return `<button type="button" class="${h ? 'an' : ''}" aria-pressed="${!!h}" data-ehrung="${art}" data-wer="${j.p.id}" data-jahr="${j.jahr}">${h ? symbol('haken') : ''}${EHRUNG[art]}</button>`; };
  const zeile = (j, mitJahr) => `${rz(esc(name(j.p)), { klasse: 'ehrz', links: `<span class="jz"><b>${j.jahre}</b><small>Jahre</small></span>`, unter: `Mitglied seit ${seitTag(j.p)}${mitJahr ? `, rund war es ${j.jahr}` : ''}` })}
    ${error ? '' : `<div class="ehrk">${Object.keys(EHRUNG).map(a => knopf(j, a)).join('')}</div>`}`;
  zeigeFuer('vorstand')(`${seitenkopf('Ehrungen', 'Vorstand', 'vorstand', { vorstand: null })}
    <div class="chips">${[heuer - 1, heuer, heuer + 1].map(j => `<button type="button" data-ehrjahr="${j}" class="${j === jahr ? 'an' : ''}">${j}</button>`).join('')}</div>
    ${error ? `<p class="ab hinweisz">${symbol('info')}Die Haken sind gerade nicht abrufbar.</p>` : ''}
    ${offen.length ? ab('Noch nicht überreicht', offen.map(j => zeile(j, true)).join(''), { zahl: offen.length }) : ''}
    ${ab(`Jubiläen ${jahr}`, liste.map(j => zeile(j)).join('') || '<p class="leerz">In diesem Jahr hat nach den Eintrittsdaten niemand ein rundes Jubiläum.</p>', { zahl: liste.length })}
    ${ohne.length ? ab('Ohne Eintrittsdatum', ohne.map(m => rz(esc(name(m)), { sym: 'person', unter: 'Datum eintragen', ziel: zu('mitglieder', { mitglied: m.id, mitgliedVon: 'ehrungen' }) })).join(''), { zahl: ohne.length }) : ''}
    <div class="knopfleiste">${pdfKnopf('ehrPdf')}</div>
    <p class="ab fussz">Es zählen ${JUBILAEEN.slice(0, -1).join(', ')} und ${JUBILAEEN.at(-1)} Jahre, gerechnet nach Kalenderjahr.</p>`);
  document.querySelectorAll('[data-ehrjahr]').forEach(b => b.onclick = () => { S.sub.ehrJahr = +b.dataset.ehrjahr; ehrungenSeite(); });
  document.querySelectorAll('[data-ehrung]').forEach(b => b.onclick = async () => {
    const wer = { profile_id: b.dataset.wer, jahr: +b.dataset.jahr, art: b.dataset.ehrung }, weg = b.classList.contains('an'); b.disabled = true;
    try { await pruef(weg ? sb.from('ehrungen').delete().match(wer) : sb.from('ehrungen').insert(wer), weg ? 'Haken entfernt' : `${EHRUNG[wer.art]}: ${name(person(wer.profile_id))}`); } catch { /* Meldung kam schon */ }
    if (S.tab === 'vorstand' && S.sub.vorstand === 'ehrungen') ehrungenSeite();
  });
  bindePdf('ehrPdf', () => pdf({ titel: `Ehrungen ${jahr}`, unter: 'Runde Jahre im Verein', rechts: '', datei: `Ehrungen_${jahr}.pdf` }, doc => {
    const am = h => h ? fDatum(h.erledigt_am) : KASTEN;
    const tab = (titel, l) => tabelle(doc, { titel, spalten: [{ kopf: 'Name', fett: true }, { kopf: 'Mitglied seit', breite: 40 }, { kopf: 'Jahre', breite: 18, rechts: true, fett: true }, { kopf: 'Urkunde', breite: 28, mitte: true }, { kopf: 'Überreicht', breite: 28, mitte: true }],
      zeilen: l.map(j => [name(j.p), seitTag(j.p), j.jahre, am(hat(j.p.id, j.jahr, 'urkunde')), am(hat(j.p.id, j.jahr, 'ueberreicht'))]) });
    if (liste.length) tab(`Jubiläen ${jahr}`, liste); else { ueberschrift(doc, `Jubiläen ${jahr}`); absatz(doc, 'In diesem Jahr hat nach den Eintrittsdaten niemand ein rundes Jubiläum.'); }
    if (offen.length) tab('Aus früheren Jahren noch nicht überreicht', offen);
    if (ohne.length) absatz(doc, `Bei ${ohne.length} ${ohne.length === 1 ? 'Mitglied' : 'Mitgliedern'} fehlt das Eintrittsdatum, sie sind hier nicht berücksichtigt.`);
  }));
}
async function anfragenSeite() {
  let liste;
  try { liste = await pruef(sb.from('kontakt_anfragen').select('*').order('am', { ascending: false })); }
  catch { return zeigeFuer('vorstand')(`${seitenkopf('Anfragen von der Homepage', 'Vorstand', 'vorstand', { vorstand: null })}${ab('', '<p class="leerz">Die Anfragen sind gerade nicht abrufbar.</p>')}`); }
  const eintrag = a => `<div class="wunsch${a.erledigt_am ? ' zu' : ''}"><p class="wt" style="white-space:pre-wrap">${esc(a.nachricht)}</p>
      <small>${esc(a.name)}, ${wochentag(a.am)}, ${tagMonat(a.am)}, ${fZeit(a.am)} Uhr</small><small>${esc(a.email)}</small>
      ${a.erledigt_am ? `<small>Erledigt am ${tagMonat(a.erledigt_am)}${person(a.erledigt_von) ? ` von ${esc(name(person(a.erledigt_von)))}` : ''}</small><button class="link" data-aweg="${a.id}">Löschen</button>`
        : `<div class="zweik"><a class="btn" style="text-decoration:none" href="${a.email.includes('@') ? `mailto:${esc(a.email)}?subject=${encodeURIComponent('Deine Anfrage an den SKC Nordrach')}` : `tel:${esc(a.email.replace(/[^0-9+]/g, ''))}`}">${a.email.includes('@') ? 'Antworten' : 'Anrufen'}</a><button class="btn zweit" data-aerledigt="${a.id}">Erledigt</button></div>`}</div>`;
  const offen = liste.filter(a => !a.erledigt_am), fertig = liste.filter(a => a.erledigt_am);
  zeigeFuer('vorstand')(`${seitenkopf('Anfragen von der Homepage', 'Vorstand', 'vorstand', { vorstand: null })}
    ${ab('Offen', offen.map(eintrag).join('') || '<p class="leerz">Gerade ist keine Anfrage offen.</p>', { zahl: offen.length })}
    ${fertig.length ? ab('Erledigt', fertig.map(eintrag).join('')) : ''}
    <p class="ab fussz">Die Anfragen kommen von der Homepage, aus „Kontakt“ und „Mitglied werden“, und sind nur für Amtsträger sichtbar. Nach sechs Monaten werden sie automatisch gelöscht.</p>`);
  document.querySelectorAll('[data-aerledigt]').forEach(b => b.onclick = async () => { b.disabled = true;
    try { await pruef(sb.from('kontakt_anfragen').update({ erledigt_am: new Date().toISOString(), erledigt_von: S.ich.id }).eq('id', +b.dataset.aerledigt), 'Erledigt'); } catch { /* Meldung kam schon */ } anfragenSeite(); });
  document.querySelectorAll('[data-aweg]').forEach(b => b.onclick = async () => { if (!confirm('Diese Anfrage löschen?')) return;
    try { await pruef(sb.from('kontakt_anfragen').delete().eq('id', +b.dataset.aweg), 'Gelöscht'); } catch { /* Meldung kam schon */ } anfragenSeite(); });
}
function abstimmungSeite() {
  zeigeFuer('vorstand')(`${seitenkopf('Neue Abstimmung', 'Vorstand', 'vorstand', { vorstand: null })}
    <form id="umfrageForm" class="karte"><label>Frage<input name="frage" required placeholder="z. B. Wann machen wir die Weihnachtsfeier?"></label>
      <label>Antworten (eine pro Zeile)<textarea name="optionen" rows="4" required placeholder="Fr. 18.12.&#10;Sa. 19.12."></textarea></label>
      <label class="check"><input type="checkbox" name="mehrfach"> Mehrere Antworten erlauben</label>
      <label>Endet am (freiwillig)<input type="datetime-local" name="ende"></label>
      <label class="check"><input type="checkbox" name="push" checked> Push an alle senden</label>
      <button class="btn voll">Abstimmung starten</button></form>`);
  $('#umfrageForm').onsubmit = async e => {
    e.preventDefault(); const f = formDaten(e.target);
    const optionen = f.optionen.split('\n').map(x => x.trim()).filter(Boolean);
    if (optionen.length < 2) return toast('Bitte mindestens zwei Antworten eintragen.', true);
    await pruef(sb.from('umfragen').insert({ frage: f.frage.trim(), optionen, mehrfach: !!f.mehrfach,
      ende: f.ende ? berlinZeit(f.ende).toISOString() : null, erstellt_von: S.ich.id }), 'Abstimmung gestartet');
    if (f.push) await sendePush('Neue Abstimmung', f.frage.trim().slice(0, 150), '?tab=news', null, 'news', 'news');
    geheZu('news', { vorstand: null });
  };
}

// ---------- Einstellungen und weitere Unterseiten (S.tab „profil“) ----------
// Je Seite: Überschrift, übergeordnete Seite
const PSEITEN = { kegelstueble: ['Neues aus dem Kegelstüble', 'verein'], einstellungen: ['Einstellungen', 'verein'], daten: ['Meine Daten', 'einstellungen'], push: ['Push-Nachrichten', 'einstellungen'], darstellung: ['Schrift und Farben', 'einstellungen'], kalender: ['Handy-Kalender', 'einstellungen'],
  abwesenheit: ['Urlaub und Abwesenheit', 'verein'], bahn: ['Kegelbahn', 'verein'], hilfe: ['Hilfe und Neues', 'verein'], regeln: ['Regeln kurz erklärt', 'verein'], neues: ['Was ist neu?', 'hilfe'], teilen: ['App teilen', 'hilfe'], material: ['Material', 'bahn'], haenger: ['Hänger je Bahn', 'bahn'], wuensche: ['Wünsche an die App', 'hilfe'], aufgaben: ['Aufgaben', 'vorstand'], verwaltung: ['Spielplan, Orte, Saisonbericht', 'vorstand'] };
function pKopf(seite) {
  const [titel, von] = PSEITEN[seite];
  return von === 'verein' ? seitenkopf(titel, 'Verein', 'verein') : von === 'vorstand' ? seitenkopf(titel, 'Vorstand', 'vorstand', { vorstand: null }) : seitenkopf(titel, PSEITEN[von][0], 'profil', { profil: von });
}
async function profil() {
  const seite = S.sub.profil;
  if (!PSEITEN[seite] || ['verwaltung', 'aufgaben'].includes(seite) && !vorstand()) return geheZu(vorstand() ? 'vorstand' : 'verein', { vorstand: null });   // früher: eigener Bereich „Profil“
  if (seite === 'verwaltung') return verwaltung();
  if (seite === 'aufgaben') return aufgaben();
  if (seite === 'material') return material();
  if (seite === 'einstellungen') return einstellungen();
  if (seite === 'hilfe') return zeigeFuer('profil')(`${pKopf('hilfe')}${ab('', `${rz('Anleitung', { sym: 'blatt', unter: 'So funktioniert die App, als PDF', href: 'anleitung/mitglieder.pdf', ziel: 'download="SKC Nordrach Anleitung Mitglieder.pdf"', pfeil: 'laden' })}
      ${kassenSicht() ? rz('Anleitung für Amtsträger', { sym: 'blatt', unter: 'Freigeben, Aufstellung, Kasse, als PDF', href: 'anleitung/vorstand.pdf', ziel: 'download="SKC Nordrach Anleitung Vorstand.pdf"', pfeil: 'laden' }) : ''}
      ${rz('Datenschutz', { sym: 'schloss', unter: 'Welche Daten die App speichert und wer sie sieht', href: 'datenschutz.html' })}${rz('App teilen', { sym: 'link', unter: 'Link für andere Mitglieder', ziel: zu('profil', { profil: 'teilen' }) })}`)}
    ${ab('Neues und Wünsche', `${rz('Was ist neu?', { sym: 'stern', unter: 'Alle Änderungen an der App', ziel: zu('profil', { profil: 'neues' }) })}${rz('Wünsche an die App', { sym: 'brief', unter: 'Was fehlt dir, was stört dich?', ziel: zu('profil', { profil: 'wuensche', wunschVon: null }) })}`)}
    ${!installiert() && !istIOS() ? '<p class="ab fussz">Tipp: Über das Browser-Menü „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ liegt die App wie eine normale App auf dem Handy.</p>' : ''}`);
  if (seite === 'bahn') return kegelbahnSeite();
  if (seite === 'regeln') return regelSeite();
  if (seite === 'neues') return neuesSeite();
  if (seite === 'kegelstueble') return ksNeuesSeite();
  if (seite === 'haenger') return haengerSeite();
  if (seite === 'wuensche') return wunschSeite();
  return profilSeite(seite);
}
// ----- Wünsche an die App: jedes Mitglied schreibt, alle sehen alles mit Namen und stimmen zu; Status und Antwort setzt der Admin -----
const WUNSCH_STATUS = { offen: '', geplant: 'Ist geplant', erledigt: 'Erledigt', abgelehnt: 'Wird nicht umgesetzt' };
async function wunschSeite() {
  // Aus „Zu erledigen“ führt der Pfeil dorthin zurück
  const kopf = S.sub.wunschVon === 'vorstand' ? seitenkopf(PSEITEN.wuensche[0], 'Vorstand', 'vorstand', { vorstand: null }) : pKopf('wuensche');
  let liste, stimmen;
  try { [liste, stimmen] = await Promise.all([pruef(sb.from('wuensche').select('id, profile_id, text, erstellt, status, antwort').order('erstellt', { ascending: false })), alleZeilen(() => sb.from('wunsch_stimmen').select('wunsch_id, profile_id'))]); }
  catch { return zeigeFuer('profil')(`${kopf}${ab('', '<p class="leerz">Die Wünsche sind gerade nicht abrufbar.</p>')}`); }
  const zahl = id => stimmen.filter(x => x.wunsch_id === id).length, meine = id => stimmen.some(x => x.wunsch_id === id && x.profile_id === S.ich.id), zu_ = w => w.status === 'erledigt' || w.status === 'abgelehnt';
  // offene zuerst nach Zustimmung, dann die abgeschlossenen
  liste.sort((a, b) => zu_(a) - zu_(b) || zahl(b.id) - zahl(a.id) || b.erstellt.localeCompare(a.erstellt));
  const eintrag = w => { const n = zahl(w.id), ich = meine(w.id), eigen = w.profile_id === S.ich.id, st = WUNSCH_STATUS[w.status];
    return `<div class="wunsch${zu_(w) ? ' zu' : ''}" data-wunsch-karte="${w.id}"><p class="wt">${esc(w.text)}</p><small>${person(w.profile_id) ? esc(name(person(w.profile_id))) : 'Ehemaliges Mitglied'}, ${kurzDatum(w.erstellt.slice(0, 10))}</small>
      ${st || w.antwort ? `<p class="wa"><b>${esc(st)}</b>${st && w.antwort ? ': ' : ''}${esc(w.antwort ?? '')}</p>` : ''}
      <div class="wz">${zu_(w) || eigen ? '<span></span>' : `<button class="pille${ich ? ' an' : ''}" data-wstimme="${w.id}" aria-pressed="${ich}">${ich ? 'Finde ich auch ✓' : 'Finde ich auch'}</button>`}<span class="grau">${n ? `${n} dafür` : eigen && !zu_(w) ? 'dein Wunsch' : ''}</span></div>
      ${eigen && w.status === 'offen' && !n ? `<button class="link" data-wweg="${w.id}">Wunsch zurückziehen</button>` : ''}
      ${S.ich.admin ? `<details class="wadmin"><summary>Antworten (nur Admin)</summary><form data-wantwort="${w.id}"><label>Stand<select name="status">${Object.entries(WUNSCH_STATUS).map(([k, v]) => `<option value="${k}" ${k === w.status ? 'selected' : ''}>${v || 'Offen'}</option>`).join('')}</select></label>
        <label>Antwort (freiwillig)<input name="antwort" maxlength="300" value="${esc(w.antwort ?? '')}"></label><div class="zweik"><button class="btn">Speichern</button><button type="button" class="btn zweit" data-wweg="${w.id}">Löschen</button></div></form></details>` : ''}</div>`; };
  zeigeFuer('profil')(`${kopf}
    ${ab('', `<form id="wunschForm" class="wunschform"><textarea id="wunschText" aria-label="Dein Wunsch" name="text" rows="3" maxlength="500" required placeholder="Was fehlt dir, was stört dich?"></textarea><button class="btn voll">Wunsch abschicken</button></form>`)}
    ${ab('Wünsche', liste.map(eintrag).join('') || '<p class="leerz">Noch kein Wunsch. Schreib den ersten.</p>', { rechts: liste.length ? 'nach Zustimmung' : '' })}
    <p class="ab fussz">Alle Mitglieder sehen die Wünsche mit Namen. Mit „Finde ich auch“ zeigst du, dass dir ein Wunsch wichtig ist. Was viele wollen, kommt zuerst dran.</p>`);
  // Aus „Zu erledigen“: direkt zum Wunsch, das Antwortfeld ist schon offen
  if (S.sub.springe) { const d = document.querySelector(`${S.sub.springe} .wadmin`); if (d) d.open = true; springe(); }
  const neu = () => wunschSeite();
  document.getElementById('wunschForm').onsubmit = async e => { e.preventDefault(); const text = e.target.text.value.trim(); if (text.length < 5) return toast('Bitte etwas genauer beschreiben.', true);
    try { await pruef(sb.from('wuensche').insert({ profile_id: S.ich.id, text }), 'Danke, dein Wunsch ist da'); neu(); } catch { /* Meldung kam schon */ } };
  document.querySelectorAll('[data-wstimme]').forEach(b => b.onclick = async () => { const wunsch_id = +b.dataset.wstimme; b.disabled = true;
    try { await pruef(meine(wunsch_id) ? sb.from('wunsch_stimmen').delete().eq('wunsch_id', wunsch_id).eq('profile_id', S.ich.id) : sb.from('wunsch_stimmen').insert({ wunsch_id, profile_id: S.ich.id })); } catch { /* Meldung kam schon */ } neu(); });
  document.querySelectorAll('[data-wweg]').forEach(b => b.onclick = async () => { if (!confirm('Diesen Wunsch löschen?')) return;
    try { await pruef(sb.from('wuensche').delete().eq('id', +b.dataset.wweg), 'Gelöscht'); neu(); } catch { /* Meldung kam schon */ } });
  document.querySelectorAll('[data-wantwort]').forEach(f => f.onsubmit = async e => { e.preventDefault(); const d = formDaten(f);
    try { await pruef(sb.from('wuensche').update({ status: d.status, antwort: String(d.antwort ?? '').trim() || null }).eq('id', +f.dataset.wantwort), 'Gespeichert'); neu(); } catch { /* Meldung kam schon */ } });
}
// Changelog: neueste Version oben, nach Monaten; Neues mit Beschreibung, Kleines als eine Zeile
function neuesSeite() {
  const liste = S.neues ?? NEUES, monat = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), tag = iso => `${+iso.slice(8)}. ${monat(iso).split(' ')[0]}`;
  const zeile = ([nr, am, titel, text]) => text ? `<div class="cl"><small>Version ${nr} · ${tag(am)}</small><h3>${esc(titel)}</h3><p>${esc(text)}</p></div>`
    : `<div class="cl kurz"><small><span class="nurvor">Version </span>${nr}</small><span>${esc(titel)}</span></div>`;
  const gruppen = new Map();
  for (const e of [...liste].reverse()) { const g = S.update && e[0] > +VERSION ? 'Kommt mit dem Aktualisieren' : monat(e[1]); gruppen.set(g, [...(gruppen.get(g) ?? []), e]); }
  zeigeFuer('profil')(`${pKopf('neues')}${[...gruppen].map(([g, l]) => ab(g, l.map(zeile).join(''))).join('')}`);
  if (!S.ansicht) try { localStorage.setItem(NEUES_KEY, neuste(liste)); } catch { /* privat */ }
}
// Das Wichtigste aus den Durchführungsbestimmungen des Verbands; jede Saison mit der neuen Fassung vergleichen (Zahlen: REGELN in js/logic.js)
function regelSeite() {
  const teil = (titel, zeilen) => ab(titel, zeilen.map(([t, unter]) => rz(t, { unter })).join(''));
  zeigeFuer('profil')(`${pKopf('regeln')}
    ${saisonVon() > REGELN.saison ? `<p class="ab hinweisz">${symbol('info')}Diese Regeln galten für die Saison ${REGELN.saison}. Für die neue Saison sind sie noch nicht geprüft.</p>` : ''}
    ${teil('Vor dem Spiel', [['Einheitliche Kleidung', 'Auch bei Begrüßung und Verabschiedung'], ['Kein Alkohol bis zum Ende des Wettkampfs', 'Auch kein alkoholfreies Bier. Rauchen ist im Spielbereich verboten'],
      ['Aufstellung abgeben', 'Heim spätestens 45 Minuten, Gast 30 Minuten vor Beginn, dazu bis zu 4 mögliche Ersatzspieler (Mixed 2 bis zu 2)']])}
    ${teil('Beim Spiel', [['5 Minuten einspielen', 'Danach 4 mal 30 Wurf, je 12 Minuten'], ['Höchstens zwei Einwechslungen', 'Jeder Einsatz zählt als ganzes Spiel'], ['Lochkugel', 'In Mixed 1 und Mixed 2 für alle, in Männer 1 ab 50 Jahren'],
      ['Mindestens fünf Spieler', 'Gilt für Männer 1 und Mixed 1. Wer nach einem Nichtantritt noch einmal nicht oder mit zu wenigen antritt, wird ausgeschlossen']])}
    ${teil('Nach dem Spiel', [['Spielbericht hochladen', 'Durch die Heimmannschaft, spätestens eine Stunde nach Spielende'], ['Ergebnis gilt nach der Unterschrift', 'Danach ist kein Einspruch mehr möglich']])}
    ${teil('Wer darf wo spielen?', [['Höchstens zwei Spiele am Tag', 'Das sind 240 Wurf. Die Spiele dürfen sich nicht überschneiden'], [`Höchstens ${REGELN.maxSpiele} Spiele in der Saison`, 'Alle Mannschaften zusammen'],
      ['Von unten nach oben', 'Aushelfen in Männer 1 ist immer erlaubt'], ['Von Männer 1 in Mixed 1', 'Höchstens zwei Spieler im nächsten Spiel'], ['Von Männer 1 in Mixed 2', 'Erst nach zwei ausgelassenen Spielen von Männer 1 in Folge'], ['Zwischen Mixed 1 und Mixed 2', 'Frei wechseln']])}
    ${teil('Südbadischer Pokal 2026/27', [['Vier Mannschaften, je vier Spieler', 'Alle vier Mannschaften spielen gleichzeitig. Jeder spielt 4 mal 30 Wurf, dazu sind bis zu 2 Ersatzspieler möglich'],
      ['Punkte für jeden Satz', 'Der Beste bekommt 4 Punkte, dann 3, 2 und 1. Bei gleicher Kegelzahl gibt es gleich viele. Sind nur drei Mannschaften da, entfällt der eine Punkt'],
      ['Platz 1 und 2 kommen weiter', 'Es zählen die Punkte, bei Gleichstand alle Kegel, danach wessen schlechtester Spieler mehr hat'], ['Startreihenfolge verdeckt abgeben', '30 Minuten vor Beginn mit den Spielerpässen. Danach werden die Bahnen ausgelost'],
      ['Einwechseln', 'Der Ersatzspieler spielt auf dem Ergebnis des Ausgewechselten weiter'], ['Zwei Mannschaften aus einem Verein', 'Die zweite darf nur melden, wenn auch die erste gemeldet ist. Aufeinander treffen sie erst im Finale']])}
    ${ab('', `${rz('Einsätze und Festspielen', { sym: 'haken', unter: 'Wer darf noch wo spielen?', ziel: zu('schnitt', { schnitt: 'einsaetze' }) })}${rz('Seite des Verbands', { sym: 'link', unter: 'skvs.de', href: 'https://www.skvs.de', ziel: 'target="_blank" rel="noopener"' })}`)}
    <p class="ab fussz">Kurzfassung der SKVS-Durchführungsbestimmungen ${REGELN.saison}, Stand 25. Juni 2026, und der Pokal-Bestimmungen 2026/27, Stand 21. September 2026. Im Zweifel gilt der Text des Verbands.</p>`);
}
function einstellungen() {
  const p = (seite, sym, titel, unter, rechts = '') => rz(titel, { sym, unter, rechts, ziel: zu('profil', { profil: seite }) });
  zeigeFuer('profil')(`${pKopf('einstellungen')}
    <div class="karte"><h2>${esc(name(S.ich))}</h2><p class="klein">${[ROLLEN[S.ich.rolle] ?? 'Aktiv', amtText(S.ich), S.ich.mannschaft ? MANNSCHAFTEN[S.ich.mannschaft] : '', S.ich.eintritt ? `${jahreImVerein(S.ich.eintritt)} Jahre im Verein` : ''].filter(Boolean).join(', ')}${S.ansicht ? '' : `<br>${esc(S.session.user.email)}`}</p></div>
    ${ab('', `${p('push', 'glocke', 'Push-Nachrichten', 'Welche Nachrichten auf dein Handy kommen', '<span id="pushBadge"></span>')}
      ${p('darstellung', 'halb', 'Schrift und Farben', `Schrift ${SCHRIFTEN.find(([id]) => id === schriftWahl())[1].toLowerCase()}, ${{ auto: 'hell oder dunkel wie das Handy', hell: 'immer hell', dunkel: 'immer dunkel' }[themaWahl()]}`)}
      ${p('kalender', 'kalender', 'Handy-Kalender', 'Spiele, Training und Einsätze im Kalender')}
      ${p('daten', 'person', 'Meine Daten', 'Geburtstag und Bestleistung')}`)}
    ${ab('', rz('Abmelden', { sym: 'tuer', ziel: 'id="logout"', pfeil: '' }))}
    <p class="ab fussz">Der Admin sieht, wann und mit welcher Version du die App zuletzt geöffnet hast.</p>`);
  // Push-Status nachladen, ohne die Seite aufzuhalten
  if (!S.ansicht) pushStatus().then(ps => { const el = $('#pushBadge'); if (el) el.outerHTML = ps === 'an' ? '<span class="marke">an</span>' : ps === 'aus' ? '<span class="marke du">aus</span>' : ''; }).catch(() => {});
  $('#logout').onclick = () => S.ansicht ? toast('In der Ansicht nicht möglich.') : abmelden();
}

// ---------- Bahnmeldungen (Aufgaben mit 🔧, für alle sichtbar) ----------
async function bahnmeldungenHtml() {
  const seit = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);   // nur das Datum, sonst legt der Service Worker die Antwort nicht ab
  const l = (await sb.from('aufgaben').select('id, titel, notiz, erledigt, erledigt_am, erstellt, erstellt_von').like('titel', '🔧 %').or(`erledigt.eq.false,erledigt_am.gte.${seit}`).order('erstellt', { ascending: false })).data ?? [];
  if (!l.length) return '';
  const offen = l.filter(a => !a.erledigt), erl = l.filter(a => a.erledigt);
  const wer = id => { const p = person(id); return p ? `${p.vorname} ${p.nachname}` : '?'; };
  const z = a => `<div class="aufg ${a.erledigt ? 'erl' : ''}">${vorstand() ? `<input type="checkbox" data-bmerl="${a.id}" ${a.erledigt ? 'checked' : ''} aria-label="erledigt">` : symbol(a.erledigt ? 'haken' : 'werkzeug', 'l')}
    <div class="w"><b>${esc(a.titel.replace(/^🔧 Bahn: /, ''))}</b><small>${kurzDatum(a.erstellt.slice(0, 10))} von ${esc(wer(a.erstellt_von))}${a.erledigt && a.erledigt_am ? `, erledigt ${kurzDatum(a.erledigt_am.slice(0, 10))}` : ''}</small></div></div>`;
  return `${offen.length ? ab('Meldungen zur Bahn', offen.map(z).join(''), { zahl: 0, klasse: 'polster' }) : ''}
    ${erl.length ? `<details class="karte"><summary>Erledigte Bahnmeldungen (${erl.length})</summary>${erl.map(z).join('')}</details>` : ''}`;
}
// Formular und Haken, unter Training und auf der Seite „Kegelbahn“
const BAHN_FORM = `<form id="bahnForm"><p class="klein">Klemmt ein Kegel, spinnt die Anzeige oder fehlt etwas? Der Vorstand bekommt es als Aufgabe mit Push.</p>
        <textarea name="text" rows="2" maxlength="400" required placeholder="z. B. Bahn 3: Kegel 5 bleibt hängen" aria-label="Was ist kaputt?"></textarea>
        <button class="btn voll">Melden</button></form>`;
function bindeBahn(nachher) {
  $('#bahnForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const k = e.target.querySelector('button'); k.disabled = true;
    const { data: id, error } = await sb.rpc('bahn_melden', { text_: new FormData(e.target).get('text') });
    if (error) { toast(error.message, true); k.disabled = false; return; }
    funktion('push', { body: { typ: 'bahnmeldung', id } }).catch(() => {});
    toast('Danke, der Vorstand ist informiert'); e.target.reset(); k.disabled = false; nachher();
  });
  document.querySelectorAll('[data-bmerl]').forEach(c => c.onchange = async () => {
    const { data } = await sb.from('aufgaben').select('*').eq('id', +c.dataset.bmerl).single();
    if (data) await aufgabeErledigt(data, c.checked); nachher();
  });
}
async function kegelbahnSeite() {
  const [meldungen, haenger] = await Promise.all([bahnmeldungenHtml(), ladeHaenger()]), monat = haenger && haengerStand(haenger, tagVor(30)).liste.length;
  zeigeFuer('profil')(`${pKopf('bahn')}
    ${ab('Problem melden', BAHN_FORM, { klasse: 'bahnmeld' })}
    ${meldungen}
    ${ab('', `${haenger ? rz('Hänger je Bahn', { sym: 'werkzeug', unter: haenger.length ? `${monat || 'Kein'} Hänger in den letzten 30 Tagen` : 'Noch nichts gezählt', ziel: zu('profil', { profil: 'haenger', haengerZeit: 'monat' }) }) : ''}${rz('Material', { sym: 'kiste', unter: 'Was da ist und was knapp wird', ziel: zu('profil', { profil: 'material' }) })}`)}`);
  bindeBahn(kegelbahnSeite);
}
// Abhaken; bei Bahnmeldungen bekommt der Melder einen Push
async function aufgabeErledigt(a, erl) {
  await pruef(sb.from('aufgaben').update({ erledigt: erl, erledigt_am: erl ? new Date().toISOString() : null }).eq('id', a.id));
  if (erl && a.titel.startsWith('🔧') && a.erstellt_von && a.erstellt_von !== S.ich.id)
    sendePush('🔧 Erledigt', `Deine Meldung „${a.titel.replace(/^🔧 Bahn: /, '')}“ ist erledigt. Danke!`, '?tab=training', [a.erstellt_von], null, 'bahn_erledigt');
}

// ---------- Materialverwaltung (alle sehen, Amtsträger ändern) ----------
async function material() {
  const liste = await pruef(sb.from('material').select('*').order('name'));
  const v = vorstand(), knapp = m => m.mindest > 0 && m.bestand < m.mindest;
  const wer = id => { const p = person(id); return p ? p.vorname : ''; };
  const bearb = S.sub.matEdit;
  const form = m => `<form class="matform" data-matid="${m?.id ?? ''}">
      <label>Bezeichnung<input name="name" required maxlength="80" value="${esc(m?.name ?? '')}" placeholder="z. B. Ersatzkegel"></label>
      <div class="zwei"><label>Bestand<input name="bestand" type="number" min="0" value="${m?.bestand ?? 0}"></label>
      <label>Mindestbestand<input name="mindest" type="number" min="0" value="${m?.mindest ?? 0}"></label></div>
      <label>Lagerort<input name="ort" maxlength="80" value="${esc(m?.ort ?? '')}" placeholder="z. B. Schrank hinter Bahn 4"></label>
      <label>Notiz<input name="notiz" maxlength="200" value="${esc(m?.notiz ?? '')}"></label>
      <div class="knopfzeile">${m ? '<button type="button" class="btn zweit" data-matab>Abbrechen</button>' : ''}<button class="btn">${m ? 'Speichern' : 'Hinzufügen'}</button></div>${m ? `<button type="button" class="link rot" data-matweg="${m.id}">Löschen</button>` : ''}</form>`;
  const zeile = m => bearb === m.id ? `<div class="matz">${form(m)}</div>` : `<div class="matz ${knapp(m) ? 'knapp' : ''}">
      <div class="w"><b>${esc(m.name)}</b><small>${[m.ort, m.notiz, m.mindest ? `mindestens ${m.mindest}` : ''].filter(Boolean).map(esc).join(', ')}</small>
      <small class="grau">geändert ${kurzDatum(m.geaendert.slice(0, 10))}${wer(m.geaendert_von) ? ` von ${esc(wer(m.geaendert_von))}` : ''}</small></div>
      ${v ? `<button class="rund" data-matplus="${m.id}" data-d="-1" aria-label="weniger">−</button>` : ''}<span class="anz">${m.bestand}</span>${v ? `<button class="rund" data-matplus="${m.id}" data-d="1" aria-label="mehr">+</button><button type="button" class="x" data-matbe="${m.id}" aria-label="bearbeiten">${symbol('stift')}</button>` : ''}</div>`;
  zeigeFuer('profil')(`${pKopf('material')}
    ${liste.some(knapp) ? `<div class="ab hinweisz">${symbol('warnung')}Knapp: ${liste.filter(knapp).map(m => `${esc(m.name)} (${m.bestand} von mind. ${m.mindest})`).join(', ')}</div>` : ''}
    <div class="karte">${liste.length ? liste.map(zeile).join('') : '<p class="klein">Noch nichts eingetragen.</p>'}</div>
    ${v ? `<details class="karte" ${liste.length ? '' : 'open'}><summary>Material hinzufügen</summary>${form(null)}</details>
      <p class="ab fussz">Fällt der Bestand unter den Mindestbestand, legt die App automatisch eine Aufgabe zum Nachkaufen an.</p>` : ''}`);
  const pruefKnapp = async m => {
    if (!knapp(m)) return;
    const titel = `📦 Nachkaufen: ${m.name}`;
    const offen = (await sb.from('aufgaben').select('id').eq('titel', titel).eq('erledigt', false)).data ?? [];
    if (!offen.length) await pruef(sb.from('aufgaben').insert({ titel, notiz: `Bestand ${m.bestand}, Mindestbestand ${m.mindest}${m.ort ? `, Lagerort ${m.ort}` : ''}`, erstellt_von: S.ich.id }));
  };
  document.querySelectorAll('[data-matplus]').forEach(b => b.onclick = async () => {
    const m = liste.find(x => x.id === +b.dataset.matplus), neu = Math.max(0, m.bestand + +b.dataset.d);
    await pruef(sb.from('material').update({ bestand: neu, geaendert: new Date().toISOString(), geaendert_von: S.ich.id }).eq('id', m.id));
    await pruefKnapp({ ...m, bestand: neu }); material();
  });
  document.querySelectorAll('[data-matbe]').forEach(b => b.onclick = () => { S.sub.matEdit = +b.dataset.matbe; material(); });
  $('[data-matab]')?.addEventListener('click', () => { S.sub.matEdit = null; material(); });
  $('[data-matweg]')?.addEventListener('click', async e => {
    if (!confirm('Material löschen?')) return;
    await pruef(sb.from('material').delete().eq('id', +e.target.dataset.matweg)); S.sub.matEdit = null; material();
  });
  document.querySelectorAll('.matform').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const d = new FormData(f), id = +f.dataset.matid || null;
    const row = { name: d.get('name').trim(), bestand: Math.max(0, +d.get('bestand') || 0), mindest: Math.max(0, +d.get('mindest') || 0),
      ort: d.get('ort').trim(), notiz: d.get('notiz').trim(), geaendert: new Date().toISOString(), geaendert_von: S.ich.id };
    if (id) await pruef(sb.from('material').update(row).eq('id', id), 'Gespeichert'); else await pruef(sb.from('material').insert(row), 'Hinzugefügt');
    await pruefKnapp(row); S.sub.matEdit = null; material();
  });
}

// ---------- Aufgaben der Vorstandschaft ----------
async function aufgaben() {
  const liste = await pruef(sb.from('aufgaben').select('*').order('erledigt').order('faellig', { nullsFirst: false }));
  const heute = heuteIso();
  const traeger = S.mitglieder.filter(m => m.freigegeben && m.konto && hatAmt(m, AEMTER_V));
  const nur = S.sub.aufgFilter ?? 'offen';
  const zeig = liste.filter(a => nur === 'alle' ? true : nur === 'bahn' ? a.titel.startsWith('🔧') : !a.erledigt);
  const zeile = a => `<div class="aufg ${a.erledigt ? 'erl' : ''}"><input type="checkbox" data-aerl="${a.id}" ${a.erledigt ? 'checked' : ''} aria-label="erledigt">
    <div class="w"><b>${esc(a.titel)}</b><small>${a.titel.startsWith('🔧') ? 'Bahnmeldung' : 'Vorstandschaft'}${a.faellig ? `, <span class="faellig ${!a.erledigt && a.faellig < heute ? 'ueber' : ''}">fällig ${kurzDatum(a.faellig)}</span>` : ''}</small>
    ${a.notiz ? `<small>${esc(a.notiz)}</small>` : ''}</div><button type="button" class="x" data-aweg="${a.id}" aria-label="löschen">${symbol('kreuz')}</button></div>`;
  zeigeFuer('profil')(`${pKopf('aufgaben')}
    <div class="umschalter">${[['offen', 'Offen'], ['bahn', 'Kegelbahn'], ['alle', 'Alle']].map(([id, t]) => `<button type="button" data-af="${id}" class="${nur === id ? 'an' : ''}">${t}</button>`).join('')}</div>
    <div class="karte">${zeig.length ? zeig.map(zeile).join('') : '<p>Gerade ist nichts offen.</p>'}</div>
    <div class="karte"><h3>Neue Aufgabe</h3><form id="aufgForm">
      <label>Was ist zu tun?<input name="titel" required maxlength="120"></label>
      <label>Fällig am (optional)<input type="date" name="faellig"></label>
      <label>Notiz<textarea name="notiz" rows="2"></textarea></label>
      <button class="btn voll">Anlegen</button></form>
      <p class="klein">Die Aufgabe gehört der ganzen Vorstandschaft. Alle Amtsträger bekommen eine Push-Nachricht, mit Datum dazu eine Erinnerung zwei Tage vorher und am Fälligkeitstag.</p></div>`);
  document.querySelectorAll('[data-af]').forEach(b => b.onclick = () => { S.sub.aufgFilter = b.dataset.af; aufgaben(); });
  document.querySelectorAll('[data-aerl]').forEach(c => c.onchange = async () => {
    await aufgabeErledigt(liste.find(a => a.id === +c.dataset.aerl), c.checked); aufgaben();
  });
  document.querySelectorAll('[data-aweg]').forEach(b => b.onclick = async () => {
    if (!confirm('Aufgabe löschen?')) return;
    await pruef(sb.from('aufgaben').delete().eq('id', +b.dataset.aweg)); aufgaben();
  });
  $('#aufgForm').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    const neu = { titel: f.get('titel').trim(), zustaendig: null, faellig: f.get('faellig') || null, notiz: f.get('notiz').trim(), erstellt_von: S.ich.id };
    await pruef(sb.from('aufgaben').insert(neu), 'Aufgabe angelegt');
    const an = traeger.map(m => m.id).filter(id => id !== S.ich.id);
    if (an.length)
      sendePush('📋 Neue Aufgabe für die Vorstandschaft', `${neu.titel}${neu.faellig ? ` (bis ${kurzDatum(neu.faellig)})` : ''} – von ${S.ich.vorname}`, '?tab=profil&seite=aufgaben', an, null, 'aufgabe_neu');
    aufgaben();
  };
}

async function profilSeite(seite) {
  const zurueck = pKopf(seite);
  if (S.ansicht && ['push', 'kalender'].includes(seite)) {
    zeigeFuer('profil')(`${zurueck}<div class="karte"><p>Diese Seite gehört zum Gerät und Konto des Mitglieds und ist in der Ansicht nicht verfügbar.</p></div>`);
    return;
  }
  if (seite === 'abwesenheit') {
    return abwesenheitAnsicht(zurueck, () => profilSeite('abwesenheit'));
  }
  if (seite === 'daten') {
    zeigeFuer('profil')(`${zurueck}<div class="karte"><form id="profilForm">${vorstand() ? `<div class="zwei"><label>Vorname<input name="vorname" value="${esc(S.ich.vorname)}" required></label>
      <label>Nachname<input name="nachname" value="${esc(S.ich.nachname)}" required></label></div>`
      : `<p><strong>${esc(name(S.ich))}</strong><br><span class="klein grau">Dein Name ist mit deinen Ergebnissen verknüpft. Stimmt er nicht, melde dich beim Vorstand.</span></p>`}
      <label>Geburtstag (freiwillig)<input type="date" name="geburtstag" value="${eigenerGeb()?.datum ?? ''}"></label>
      <label class="check"><input type="checkbox" name="gebsichtbar" ${eigenerGeb()?.sichtbar ? 'checked' : ''}> Andere Mitglieder dürfen meinen Geburtstag sehen</label>
      <p class="klein grau">Dann erscheint er mit Alter in der Mitgliederliste und unter Termine, und die App gratuliert per Push. Ohne Haken sehen ihn nur du und der Vorstand. Jederzeit änderbar.</p>
      <div class="zwei"><label>Persönliche Bestleistung (Kegel, 120 Wurf)<input type="number" name="bestleistung" min="1" max="999" inputmode="numeric" value="${S.ich.bestleistung ?? ''}" placeholder="z. B. 545"></label>
      <label>Wann / wo (optional)<input name="bestleistung_info" maxlength="60" value="${esc(S.ich.bestleistung_info ?? '')}" placeholder="z. B. 2019 in Lahr"></label></div>
      <p class="klein grau">Wird beim Speichern von Spielberichten berücksichtigt: Schaffst du mehr, gibt es eine Glückwunsch-Meldung auf der Startseite und der Wert wird automatisch erhöht.</p>
      ${S.ich.eintritt ? `<p>Mitglied seit ${fDatum(S.ich.eintritt)}, <strong>${jahreImVerein(S.ich.eintritt)} Jahre</strong> im Verein</p>` : ''}
      <button class="btn voll">Speichern</button></form></div>`);
    $('#profilForm').onsubmit = async e => {
      e.preventDefault(); const f = formDaten(e.target);
      const neu = { ...(vorstand() ? { vorname: f.vorname.trim(), nachname: f.nachname.trim() } : {}),
        bestleistung: +f.bestleistung > 0 ? Math.min(999, Math.round(+f.bestleistung)) : null, bestleistung_info: f.bestleistung_info.trim() };
      await pruef(sb.from('profiles').update(neu).eq('id', S.ich.id), 'Gespeichert');
      await gebSpeichern(S.ich.id, f.geburtstag || null, { sichtbar: !!f.gebsichtbar, gefragt: true }, null);
      S.ich = { ...S.ich, ...neu };
      const m = S.mitglieder.find(x => x.id === S.ich.id); if (m) Object.assign(m, neu);
      await ladeMitglieder();
    };
  } else if (seite === 'push') {
    const ps = await pushStatus(), iosHinweis = istIOS() && !installiert();
    zeigeFuer('profil')(`${zurueck}<div class="karte">
      ${iosHinweis ? `<p class="warnung">Auf dem iPhone funktionieren Push-Nachrichten nur, wenn die App auf dem Home-Bildschirm liegt (ab iOS 16.4):
        In Safari unten auf <strong>Teilen</strong> tippen, dann <strong>„Zum Home-Bildschirm“</strong>. Danach die App über das neue Symbol öffnen und hier Push einschalten.</p>`
      : ps === 'nicht' ? '<p class="warnung">Dieser Browser unterstützt keine Push-Nachrichten.</p>'
      : ps === 'aus' && 'Notification' in window && Notification.permission === 'denied' ? `<p class="warnung">Benachrichtigungen für die App sind auf diesem Gerät gesperrt. Die App kann das nicht selbst ändern.
        ${istIOS() ? 'iPhone: <strong>Einstellungen → Mitteilungen → SKC Nordrach</strong> → „Mitteilungen erlauben“ einschalten.'
          : 'Android: das App-Symbol lange drücken → <strong>App-Info → Benachrichtigungen</strong> → erlauben. Im Browser geht es über das Symbol links neben der Adresse → Berechtigungen → Benachrichtigungen.'}
        Danach die App neu öffnen und hier Push einschalten.</p><button class="btn" id="pushAn">Erneut versuchen</button>`
      : ps === 'an' ? `<p>Push ist auf diesem Gerät eingeschaltet.</p><div class="knopfzeile"><button type="button" class="btn zweit" id="pushAus">Ausschalten</button>${vorstand() ? '<button type="button" class="btn zweit" id="pushTest">Test senden</button>' : ''}</div>`
      : '<p>Du bekommst dann Nachrichten zu Aufstellung, Terminen, Neuigkeiten und am Sonntag zur Trainingsumfrage.</p><button type="button" class="btn voll" id="pushAn">Push einschalten</button>'}</div>
      <div class="karte"><h3>Welche Nachrichten möchtest du?</h3>
      ${PUSH_KATEGORIEN.filter(([k]) => k !== 'aufgaben' || S.ich.amt && S.ich.amt !== 'paechter' || S.ich.admin || S.ich.rolle === 'vorstand').map(([k, t]) => `<label class="check schalterzeile"><input type="checkbox" data-pushkat="${k}" ${(S.ich.push_aus ?? []).includes(k) ? '' : 'checked'}> ${t}</label>`).join('')}
      <p class="klein grau">Gilt für alle deine Geräte. Immer kommen: deine Aufstellung, Einteilung zum Arbeitseinsatz, persönliche Erinnerungen${vorstand() ? ' und Hinweise für den Vorstand (Absagen, Registrierungen, Spielberichte)' : ''}.</p></div>`);
    document.querySelectorAll('[data-pushkat]').forEach(c => c.onchange = async () => {
      const aus = [...document.querySelectorAll('[data-pushkat]')].filter(x => !x.checked).map(x => x.dataset.pushkat);
      await pruef(sb.from('profiles').update({ push_aus: aus }).eq('id', S.ich.id), 'Gespeichert');
      S.ich.push_aus = aus;
    });
    $('#pushAn')?.addEventListener('click', async () => { await pushAn().catch(e => toast(e.message, true)); profilSeite('push'); });
    $('#pushAus')?.addEventListener('click', async () => { await pushAus(); profilSeite('push'); });
    $('#pushTest')?.addEventListener('click', () => sendePush('Test', 'Push funktioniert.', '/', [S.ich.id]));
  } else if (seite === 'kalender') {
    zeigeFuer('profil')(zurueck + await kalenderHtml());
    bindeKalender();
  } else if (seite === 'darstellung') {
    zeigeFuer('profil')(`${zurueck}<div class="karte"><h3>Schriftgröße</h3>
      <div class="umschalter">${SCHRIFTEN.map(([id, t]) => `<button type="button" data-schriftwahl="${id}" class="${schriftWahl() === id ? 'an' : ''}">${t}</button>`).join('')}</div>
      <p class="klein">Vergrößert die ganze App auf diesem Gerät.</p></div>
      <div class="karte"><h3>Hell oder dunkel</h3>
      <div class="umschalter">${[['auto', 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']].map(([id, t]) => `<button type="button" data-themawahl="${id}" class="${themaWahl() === id ? 'an' : ''}">${t}</button>`).join('')}</div>
      <p class="klein">Automatisch folgt der Einstellung deines Handys. Die Wahl gilt für dieses Gerät.</p></div>`);
    document.querySelectorAll('[data-schriftwahl]').forEach(b => b.onclick = () => {
      setzeSchrift(b.dataset.schriftwahl); document.querySelectorAll('[data-schriftwahl]').forEach(x => x.classList.toggle('an', x === b));
    });
    document.querySelectorAll('[data-themawahl]').forEach(b => b.onclick = () => {
      try { localStorage.setItem(THEMA_KEY, b.dataset.themawahl); } catch { /* privat */ }
      wendeThemaAn(); document.querySelectorAll('[data-themawahl]').forEach(x => x.classList.toggle('an', x === b));
    });
  } else if (seite === 'teilen') {
    zeigeFuer('profil')(`${zurueck}<div class="karte">
      <p class="klein">Schick den Link an Spieler und Mitglieder. Sie registrieren sich mit Vor- und Nachnamen und werden vom Vorstand freigeschaltet.</p>
      <p><a href="${APP_LINK}" target="_blank" rel="noopener">${APP_LINK.replace('https://', '')}</a></p>
      <button type="button" class="btn voll" id="teilen">Link teilen</button><div class="knopfzeile ohne-abstand"><button class="btn zweit" id="kopieren">Kopieren</button>
      <a class="btn zweit" href="https://wa.me/?text=${encodeURIComponent(TEILEN_TEXT + ' ' + APP_LINK)}" target="_blank" rel="noopener">WhatsApp</a></div></div>`);
    const kopiere = async () => {
      try { await navigator.clipboard.writeText(APP_LINK); toast('Link kopiert'); }
      catch { prompt('Link zum Kopieren:', APP_LINK); }
    };
    $('#kopieren').onclick = kopiere;
    $('#teilen').onclick = async () => {
      if (navigator.share) {
        try { await navigator.share({ title: VEREIN, text: TEILEN_TEXT, url: APP_LINK }); } catch (e) { if (e.name !== 'AbortError') kopiere(); }
      } else kopiere();
    };
  }
}

// ---------- Verwaltung (nur Vorstand) ----------
// ----- Bericht für die Generalversammlung (PDF) -----
// ----- Saisonwechsel: ein Schritt nach dem anderen (automatisch geprüft, wo möglich; sonst abhaken, Tabelle saisonwechsel) -----
// Beginn: drei Wochen nach dem letzten Spieltag laut Spielplan (saisonwechsel in js/logic.js)
const swAb = w => w.ab ? `am ${tagMonat(isoTag(w.ab))}, drei Wochen nach dem letzten Spieltag` : 'drei Wochen nach dem letzten Spieltag';
async function swStand(neue) {
  const y = +neue.slice(0, 4), alte = `${y - 1}/${y}`;
  const [erl, spNeu] = await Promise.all([pruef(sb.from('saisonwechsel').select('*').eq('saison', neue)),
    sb.from('spiele').select('id', { count: 'exact', head: true }).gte('anpfiff', `${y}-07-01`).lt('anpfiff', `${y + 1}-07-01`)]);
  const verw = springe => zu('profil', { profil: 'verwaltung', springe }), leute = zu('mitglieder', { mitglied: null });
  const sicherung = S.ich.admin ? ['Datensicherung öffnen', 'diskette', zu('admin', { admin: 'sicherung' })] : ['Datensicherung öffnen', 'diskette', verw('#backup')];
  const schritte = [
    { k: 'jhv', titel: 'Saisonbericht erstellen', text: `Das PDF für die Generalversammlung mit allem Wichtigen der Saison ${alte}.`, hin: ['Zum Saisonbericht', 'blatt', zu('profil', { profil: 'verwaltung', springe: '#jhvPdf', jhvSaison: alte })] },
    { k: 'fehlwurf', titel: 'Fehlwurf-Geld einsammeln', text: `Wer hat für ${alte} noch nicht bezahlt? Über „Alle erinnern“ bekommen die Offenen eine Nachricht.`, hin: ['Fehlwurf-Geld öffnen', 'euro', zu('kasse', { kasse: 'fwgeld', saison: alte })] },
    { k: 'fahrgeld', titel: 'Fahrgeld auszahlen', text: `Fahrgeld der Rückrunde ${alte} auszahlen und abhaken.`, hin: ['Fahrgeld öffnen', 'auto', zu('kasse', { kasse: 'fahrgeld', saison: alte })] },
    { k: 'tippspiel', titel: 'Tippspiel-Sieger', text: 'Die App ermittelt den Sieger drei Tage nach dem letzten Spiel von selbst.', auto: [...S.sieger.values()].some(l => l.includes(alte)) ? 'Sieger steht fest' : '', hin: ['Tippspiel öffnen', 'pokal', zu('schnitt', { schnitt: 'tipp', saison: alte })] },
    { k: 'sicherung', titel: 'Daten sichern', text: 'Den aktuellen Stand als Excel herunterladen und aufbewahren, bevor sich Mannschaften und Spielplan ändern.', hin: sicherung },
    { k: 'mitglieder', titel: 'Mannschaften prüfen', text: `Wer spielt ${neue} wo? Aktiv oder passiv, Stammmannschaft und Ämter aller ${waehlbar().length} Mitglieder.`, hin: ['Mitglieder und Ämter öffnen', 'leute', leute] },
    { k: 'spielplan', titel: 'Spielplan einlesen', text: `Sobald der Verband den Spielplan ${neue} veröffentlicht. Dabei Ligen, Mannschaften und Spielorte prüfen.${sportleitung() ? '' : ' Einlesen können ihn Vorstand und Sportwarte.'}`, auto: spNeu.count > 0 ? `${spNeu.count} Spiele eingetragen` : '', hin: ['Spielplan und Orte öffnen', 'kalender', verw('#spielplanBox')] },
    { k: 'training', titel: 'Trainingszeiten prüfen', text: `Stimmen die Uhrzeiten und die festen Plätze noch?${S.ich.admin ? ' Die Zeiten stehen unter Beträge und Regeln, feste Plätze beim jeweiligen Mitglied.' : ' Feste Plätze stehen beim jeweiligen Mitglied, die Uhrzeiten ändert der Admin.'}`, hin: S.ich.admin ? ['Beträge und Regeln öffnen', 'regler', zu('admin', { admin: 'regeln' })] : ['Mitglieder öffnen', 'leute', leute] },
  ].map(s => ({ ...s, haken: erl.find(e => e.punkt === s.k) })).map(s => ({ ...s, fertig: !!(s.auto || s.haken) }));
  return { neue, schritte };
}
async function saisonSeite() {
  const [{ spiele }] = await Promise.all([ladeSpiele(), ladeMitglieder()]), wann = saisonwechsel(spiele, heuteIso());
  const { neue, schritte } = await swStand(wann.neue), n = schritte.length, offen = schritte.filter(s => !s.fertig);
  const s = schritte.find(x => x.k === S.sub.swSchritt) ?? offen[0], nr = schritte.indexOf(s) + 1;
  // Nächster offener Schritt hinter diesem, nach dem letzten wieder von vorn
  const danach = s && ([...schritte.slice(nr), ...schritte.slice(0, nr - 1)].find(x => !x.fertig));
  const wer = x => x.auto ? esc(x.auto) : `${nameP(x.haken.erledigt_von)}, ${tagMonat(x.haken.erledigt_am)}`;
  const zeile = x => rz(x.titel, { links: `<span class="swk ${x.fertig ? 'da' : ''}">${x.fertig ? symbol('haken') : schritte.indexOf(x) + 1}</span>`, unter: x.fertig ? wer(x) : '', ziel: `data-sw="${x.k}"` });
  const rest = offen.filter(x => x !== s), da = schritte.filter(x => x.fertig && x !== s);
  zeigeFuer('vorstand')(`${seitenkopf(`Saisonwechsel ${neue.replace('/20', '/')}`, 'Vorstand', 'vorstand', { vorstand: null })}
    ${wann.offen ? '' : `<p class="ab hinweisz">${symbol('info')}Der nächste Saisonwechsel beginnt ${swAb(wann)}. Hier steht noch der Stand für ${neue}.</p>`}
    <div class="swfort" role="img" aria-label="${n - offen.length} von ${n} Schritten erledigt">${schritte.map(x => `<i class="${x === s ? 'jetzt' : x.fertig ? 'da' : ''}"></i>`).join('')}</div>
    ${s ? ab(`Schritt ${nr} von ${n}`, `<div class="swschritt"><h3>${s.titel}</h3><p>${s.text}</p>${s.fertig ? `<p class="swda">${symbol('haken')}Erledigt: ${wer(s)}</p>` : ''}</div>
      ${rz(s.hin[0], { sym: s.hin[1], ziel: s.hin[2] })}
      <div class="swtun">${s.fertig ? '' : `<button type="button" class="btn voll" data-swja="${s.k}">${danach ? 'Erledigt, weiter' : 'Erledigt'}</button>`}
        ${danach ? `<button type="button" class="btn zweit voll" data-sw="${danach.k}">${s.fertig ? 'Weiter' : 'Später, nächster Schritt'}</button>` : ''}
        ${s.haken && !s.auto ? `<button type="button" class="btn zweit voll" data-swnein="${s.k}">Haken entfernen</button>` : ''}</div>`)
      : `<section class="ab swschritt"><h3>Alles erledigt</h3><p>Der Saisonwechsel ${neue} ist abgeschlossen.</p></section>`}
    ${rest.length ? ab('Noch offen', rest.map(zeile).join(''), { zahl: rest.length }) : ''}
    ${da.length ? ab('Schon erledigt', da.map(zeile).join(''), { rechts: `${n - offen.length} von ${n}` }) : ''}`);
  const geh = k => { S.sub.swSchritt = k; return saisonSeite().then(() => scrollTo(0, 0)); };
  document.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => geh(b.dataset.sw));
  const haken = (b, q, k) => { b.disabled = true; pruef(q).then(() => geh(k), () => { b.disabled = false; }); };
  document.querySelectorAll('[data-swja]').forEach(b => b.onclick = () => haken(b, sb.from('saisonwechsel').insert({ saison: neue, punkt: b.dataset.swja, erledigt_von: S.ich.id }), danach?.k ?? null));
  document.querySelectorAll('[data-swnein]').forEach(b => b.onclick = () => haken(b, sb.from('saisonwechsel').delete().eq('saison', neue).eq('punkt', b.dataset.swnein), b.dataset.swnein));
}

async function jhvBericht(saison) {
  const [y1, y2] = saison.split('/').map(Number);
  const von = `${y1}-07-01`, bis = `${y2}-06-30`;
  const [ber, ergRoh, spAlle, orte, fahrten, tabs, train, trErg, eins, pers, kasse, tipps, termine, ligaAlle, duelle, serien, haenger] = await Promise.all([
    pruef(sb.from('spielberichte').select('*').gte('datum', von).lte('datum', bis)),
    alleZeilen(() => sb.from('ergebnisse').select('*, spielberichte!inner(heim, mannschaft, spieltag, datum, gegner)').gte('spielberichte.datum', von).lte('spielberichte.datum', bis).order('id')),
    pruef(sb.from('spiele').select('*')),
    pruef(sb.from('spielorte').select('*')),
    alleZeilen(() => sb.from('fahrten').select('*').order('spiel_id').order('profile_id')),
    pruef(sb.from('liga_tabellen').select('*').eq('saison', saison).order('spieltag', { ascending: false })),
    alleZeilen(() => sb.from('training').select('profile_id, datum').gte('datum', von).lte('datum', bis).order('id')),
    alleZeilen(() => sb.from('training_ergebnisse').select('*').gte('datum', von).lte('datum', bis).order('id')),
    pruef(sb.from('einsaetze').select('*').gte('datum', von).lte('datum', bis)),
    pruef(sb.from('einsatz_personen').select('*')),
    pruef(sb.from('kasse_status').select('*').eq('saison', saison)),
    alleZeilen(() => sb.from('tipps').select('*').order('spiel_id').order('profile_id')),
    pruef(sb.from('termine').select('*').gte('beginn', von).lte('beginn', bis + 'T23:59:59')).catch(() => []),
    ladeLigaSpieler(saison),
    alleZeilen(() => sb.from('duell_stand').select('*').eq('stand', 'fertig').gte('tag', von).lte('tag', bis).order('id')),
    ladeSerien(),
    pruef(sb.from('bahn_haenger').select('datum, wuerfe, haenger').gte('datum', von).lte('datum', bis)),
  ]);
  const erg = ergRoh.map(e => ({ ...e, heim: e.spielberichte.heim, mannschaft: e.spielberichte.mannschaft, datum: e.spielberichte.datum, spieltag: e.spielberichte.spieltag, gegner: e.spielberichte.gegner }));
  const nn = id => name(person(id)), am = iso => tagText(isoTag(iso)), zaehle = l => [...l.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));

  // Mannschaften und ihre höchsten Ergebnisse
  const tabelleVon = m => tabs.find(x => x.mannschaft === m), hoechste = [1, 2, 3].map(m => ber.filter(x => x.mannschaft === m && x.holz_wir).sort((a, b) => b.holz_wir - a.holz_wir)[0]).filter(Boolean);
  const mannschaften = [1, 2, 3].map(m => {
    const b = ber.filter(x => x.mannschaft === m && x.mp_wir != null), summe = k => b.reduce((a, x) => a + (+x[k] || 0), 0), mitHolz = b.filter(x => x.holz_wir);
    const t = tabelleVon(m), wir = t?.daten.tabelle.find(x => istWir(x.team));
    return [MANNSCHAFTEN[m], t?.liga ?? (b[0]?.liga || '–'), b.length, b.filter(x => +x.mp_wir > +x.mp_gegner).length, b.filter(x => +x.mp_wir === +x.mp_gegner).length, b.filter(x => +x.mp_wir < +x.mp_gegner).length,
      `${zahl1(summe('mp_wir'))}:${zahl1(summe('mp_gegner'))}`, mitHolz.length ? Math.round(mitHolz.reduce((a, x) => a + x.holz_wir, 0) / mitHolz.length) : '–', wir?.gesamt?.tp ?? '–', wir ? `${wir.pl}.` : '–'];
  });
  const staende = [...new Set([1, 2, 3].map(m => tabelleVon(m)?.spieltag).filter(Boolean))];
  const stand = staende.length === 1 ? `Tabellenstand nach Spieltag ${staende[0]}. ` : staende.length ? `Tabellenstand: ${[1, 2, 3].filter(tabelleVon).map(m => `${MANNSCHAFTEN[m]} nach Spieltag ${tabelleVon(m).spieltag}`).join(', ')}. ` : '';

  // Schnittliste, beste Ergebnisse, Training, Arbeitseinsätze
  const wertung = schnittliste(erg, S.mitglieder), liste = wertung.zeilen.filter(z => z.gesamt.spiele), wert = (z, k = 'ges') => z.spiele ? pdfZahl(z[k]) : '–';
  const top = erg.filter(e => e.gewertet).sort((a, b) => b.ges - a.ges).slice(0, 5);
  // Punktesammler, Platz in der Liga, Spieler der Spieltage, Duelle, Neuner und Hänger: gleiche Regeln wie auf den Seiten der App
  const punkteMp = punkteListe(erg, 'mp'), sieger = spieltagsSieger(erg), duellL = duellRang(duelle), neuner = neunerListe(serien.filter(d => d.datum >= von && d.datum <= bis)).filter(d => d.platz <= 5);
  const ligaPlatz = [1, 2, 3].flatMap(m => { const l = ligaRangliste(ligaAlle.filter(x => x.liga === LIGA_VON[m]));
    return l.zeilen.filter(z => z.platz && /nordrach/i.test(z.club ?? '')).map(z => ({ ...z, m, von: l.gewertet, roh: ligaAlle.find(x => x.liga === LIGA_VON[m] && x.name === z.name && x.club === z.club) })); });
  const hStand = haengerStand(haenger, von);
  const fleiss = fleissigste({ umfrage: train, ergebnisse: trErg, spiele: erg, nameVon: profilName, heute: heuteIso() }), helfer = pers.filter(p => eins.some(e => e.id === p.einsatz_id));

  // Kasse
  const spSaison = spAlle.filter(x => x.anpfiff && saisonVon(x.anpfiff) === saison), fg = [...fahrgeld(spSaison, fahrten, orte).values()], abgehakt = kasse.filter(k => k.art.startsWith('fehlwurf')).length;

  // Tippspiel
  const spIds = new Map(spSaison.map(x => [x.id, x])), punkte = new Map();
  for (const t of tipps) {
    const sp = spIds.get(t.spiel_id); if (!sp) continue;
    const e = ber.find(b => b.mannschaft === sp.mannschaft && b.spieltag === sp.spieltag && b.mp_wir != null); if (!e) continue;
    const p = (+t.wir === +e.mp_wir && +t.gegner === +e.mp_gegner) ? 3 : Math.sign(t.wir - t.gegner) === Math.sign(e.mp_wir - e.mp_gegner) ? 1 : 0;
    const z = punkte.get(t.profile_id) ?? { id: t.profile_id, p: 0, exakt: 0, n: 0 }; z.p += p; z.n++; if (p === 3) z.exakt++; punkte.set(t.profile_id, z);
  }

  // Jubilare: runde Vereinsjubiläen im Zeitraum der Saison
  const jubilareSaison = S.mitglieder.filter(p => p.eintritt).map(p => ({ p, jahre: (p.eintritt.slice(5) >= '07-01' ? y1 : y2) - +p.eintritt.slice(0, 4) }))
    .filter(j => JUBILAEEN.includes(j.jahre)).sort((a, b) => b.jahre - a.jahre || a.p.nachname.localeCompare(b.p.nachname, 'de'));

  // Leiste unter dem Kopf: die wichtigsten Zahlen der Saison, nur was es schon gibt
  const vorn1 = [1, 2, 3].map(m => ({ m, t: tabelleVon(m), wir: tabelleVon(m)?.daten.tabelle.find(x => istWir(x.team)) })).filter(x => x.wir).sort((a, b) => a.wir.pl - b.wir.pl)[0], gespielt = mannschaften.reduce((a, z) => a + z[2], 0), siege = mannschaften.reduce((a, z) => a + z[3], 0);
  const leiste = [gespielt && [siege, siege === 1 ? 'Sieg' : 'Siege', `in ${gespielt} ${gespielt === 1 ? 'Spiel' : 'Spielen'}`], vorn1 && [`${vorn1.wir.pl}.`, 'Platz', `${MANNSCHAFTEN[vorn1.m]}, ${vorn1.t.liga}`],
    liste[0] && [wert(liste[0].gesamt), 'bester Schnitt', schoenerName(liste[0].name)], top[0] && [top[0].ges, 'höchstes Ergebnis', schoenerName(top[0].name)]].filter(Boolean);
  await pdf({ titel: 'Saisonbericht', unter: saisonZeile(saison), rechts: ['Generalversammlung', staende.length === 1 ? `Stand nach Spieltag ${staende[0]}` : ''], leiste, datei: `Saisonbericht_${saison.replace('/', '-')}_${dateiDatum()}.pdf` }, doc => {
    const kapitel = t => t, ohne = (t, satz) => { ueberschrift(doc, kapitel(t)); absatz(doc, satz); }, zahlen = l => l.map(([kopf, breite]) => ({ kopf, breite, rechts: true })), platzNr = { kopf: 'Platz', breite: 14, rechts: true, grau: true };
    tabelle(doc, { titel: kapitel('Mannschaften'), spalten: [{ kopf: 'Mannschaft', breite: 23, fett: true }, { kopf: 'Liga' }, ...zahlen([['Spiele', 15], ['Siege', 14], ['Unentsch.', 19], ['Niederl.', 17], ['Mannschafts-\npunkte', 25], ['Ø Kegel', 16], ['Tabellen-\npunkte', 19]]), { kopf: 'Platz', breite: 13, rechts: true, fett: true }], zeilen: mannschaften,
      hinweis: `${stand}Alle Zahlen in diesem Bericht stammen aus der Vereins-App. Spiele zählen nur, wenn der Spielbericht hochgeladen ist.` });
    tabelle(doc, { titel: kapitel('Schnittliste'), rechts: 'nur gewertete Spiele', spalten: [platzNr, { kopf: 'Name', fett: true }, { kopf: 'Mannschaft', breite: 26 }, ...zahlen([['Spiele', 16], ['Fehlwürfe', 21], ['Heim', 20], ['Auswärts', 20]]), { kopf: 'Gesamt', breite: 20, rechts: true, fett: true }],
      zeilen: liste.map((z, i) => [i + 1, schoenerName(z.name), MANNSCHAFTEN[z.mannschaft] ?? '', z.gesamt.spiele, wert(z.gesamt, 'fw'), wert(z.heim), wert(z.auswaerts), wert(z.gesamt)]) });
    if (top.length) tabelle(doc, { titel: kapitel('Beste Ergebnisse'), groesse: 9, spalten: [platzNr, { kopf: 'Name', breite: 37, fett: true }, { kopf: 'Mannschaft', breite: 21 }, { kopf: 'Spiel' }, { kopf: 'Datum', breite: 27 }, ...zahlen([['Volle', 13], ['Abräumen', 19]]), { kopf: 'Kegel', breite: 13, rechts: true, fett: true }],
      zeilen: top.map((e, i) => [i + 1, schoenerName(e.name), MANNSCHAFTEN[e.mannschaft] ?? '', `${e.heim ? 'gegen' : 'bei'} ${e.gegner}`, am(e.datum), e.volle, e.abr, e.ges]) });
    if (hoechste.length) tabelle(doc, { titel: 'Höchstes Ergebnis je Mannschaft', spalten: [{ breite: 23, fett: true }, { breite: 24, fett: true }, {}, { breite: 34, rechts: true, grau: true }], zeilen: hoechste.map(b => [MANNSCHAFTEN[b.mannschaft], `${b.holz_wir} Kegel`, `${b.heim ? 'gegen' : 'bei'} ${b.gegner}`, am(b.datum)]) });
    if (sieger.zeilen.length) tabelle(doc, { titel: 'Spieler der Spieltage', rechts: sieger.oft ? `am häufigsten: ${sieger.oft.namen.map(schoenerName).join(', ')} (${sieger.oft.zahl}-mal)` : '',
      spalten: [{ kopf: 'Spieltag', breite: 18, rechts: true, grau: true }, { kopf: 'Datum', breite: 30 }, { kopf: 'Name', fett: true }, { kopf: 'Mannschaft', breite: 26 }, ...zahlen([['Kegel', 16], ['Schnitt davor', 27]]), { kopf: 'Darüber', breite: 20, rechts: true, fett: true }],
      zeilen: sieger.zeilen.map(z => [z.spieltag, am(z.datum), schoenerName(z.name), MANNSCHAFTEN[z.mannschaft] ?? '', z.ges, pdfZahl(z.schnitt), `+${z.plus.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`]),
      hinweis: 'Wer an einem Spieltag am weitesten über dem eigenen Schnitt lag, alle Mannschaften zusammen. Gewertet wird ab drei Spielen vor dem Spieltag.' });
    if (punkteMp.length) tabelle(doc, { titel: 'Punktesammler', rechts: 'alle Mannschaften zusammen', spalten: [platzNr, { kopf: 'Name', fett: true }, ...zahlen([['Spiele', 16], ['Satzpunkte', 24], ['von möglichen', 27]]), { kopf: 'Mannschaftspunkte', breite: 36, rechts: true, fett: true }, { kopf: 'Quote', breite: 17, rechts: true }],
      zeilen: punkteMp.map(z => [z.platz, schoenerName(z.name), z.spiele, zahl1(z.sp), z.spiele * 4, zahl1(z.mp), `${Math.round(z.quote * 100)} %`]),
      hinweis: 'Einen Mannschaftspunkt holt, wer sein Duell gewinnt, einen Satzpunkt jeder gewonnene Satz. Spiele mit Auswechslung zählen nicht. Quote: Anteil der möglichen Mannschaftspunkte.' });
    if (ligaPlatz.length) tabelle(doc, { titel: 'Unsere Spieler in der Liga', rechts: 'nach Schnitt, ab drei Spielen', spalten: [{ kopf: 'Mannschaft', breite: 23 }, { kopf: 'Name', fett: true }, ...zahlen([['Spiele', 16], ['Heim', 20], ['Auswärts', 20], ['Gesamt', 20]]), { kopf: 'Platz in der Liga', breite: 34, rechts: true, fett: true }],
      zeilen: ligaPlatz.map(z => [MANNSCHAFTEN[z.m], schoenerName(z.name), z.sp, z.roh?.h_schnitt ? pdfZahl(+z.roh.h_schnitt) : '–', z.roh?.a_schnitt ? pdfZahl(+z.roh.a_schnitt) : '–', pdfZahl(z.schnitt), `${z.platz}. von ${z.von}`]),
      hinweis: 'Stand ist die zuletzt hochgeladene Liga-Schnittliste. Wer in zwei Ligen gespielt hat, steht zweimal da.' });
    const { wuerfe: w, trainings: t, spiele: sp } = fleiss, ganz = x => x.toLocaleString('de-DE'), leer = [1, 2, 3].map(() => ({ content: '', styles: { lineWidth: 0 } })), nz = kopf => [platzNr, { kopf: 'Name', fett: true }, { kopf, breite: 24, rechts: true, fett: true }];
    const vorn = (l, eins, mehr) => { const e = l.filter(x => x.platz === 1); return e.length ? [[`${ganz(e[0].wert)} ${e[0].wert === 1 ? eins : mehr}`, e.length > 2 ? `${e.length} Spieler gleichauf` : e.map(x => schoenerName(x.name)).join(', ')]] : []; };
    if (w.length || t.length || sp.length) {
      platz(doc, Math.min(200, 50 + 6 * t.length)); ueberschrift(doc, kapitel('Die Fleißigsten der Saison')); doc.__y += 2; kennzahlen(doc, [...vorn(w, 'Wurf', 'Würfe'), ...vorn(t, 'Training', 'Trainings'), ...vorn(sp, 'Spiel', 'Spiele')]);
      if (t.length) tabelle(doc, { titel: 'Meiste Würfe und meiste Trainings', rechts: `${ganz(fleiss.summe)} Würfe in ${fleiss.wochen} ${fleiss.wochen === 1 ? 'Trainingswoche' : 'Trainingswochen'}`, spalten: [...nz('Würfe'), { breite: 8, leer: true }, ...nz('Trainings')],
        zeilen: t.map((x, i) => [...(w[i] ? [w[i].platz, schoenerName(w[i].name), ganz(w[i].wert)] : leer), '', x.platz, schoenerName(x.name), x.wert]),
        hinweis: 'Ein Durchgang hat 120 Wurf, Würfe zählen nur mit eingetragenem Ergebnis. Trainings: laut Trainingsumfrage oder mit eingetragenem Ergebnis, zwei Uhrzeiten am selben Abend zählen einmal.' });
      if (sp.length) tabelle(doc, { titel: 'Meiste Spiele der Runde', rechts: 'alle Mannschaften zusammen', spalten: [platzNr, { kopf: 'Name', fett: true }, ...zahlen([1, 2, 3].map(m => [MANNSCHAFTEN[m], 26])), { kopf: 'Spiele', breite: 22, rechts: true, fett: true }],
        zeilen: sp.map(x => [x.platz, schoenerName(x.name), ...[1, 2, 3].map(m => x.je[m] || '–'), x.wert]), hinweis: 'Einwechslungen zählen mit. Bei gleicher Zahl teilen sich die Spieler den Platz.' });
    } else ohne('Die Fleißigsten der Saison', 'In dieser Saison ist noch kein Training und kein Spiel eingetragen.');
    if (duellL.length) tabelle(doc, { titel: 'Trainings-Duelle', rechts: `${duelle.length} ${duelle.length === 1 ? 'Duell' : 'Duelle'} mit Ergebnis`, spalten: [platzNr, { kopf: 'Name', fett: true }, ...zahlen([['Duelle', 20], ['Unentsch.', 20], ['Niederl.', 22]]), { kopf: 'Siege', breite: 20, rechts: true, fett: true }],
      zeilen: duellL.map(z => [z.platz, nn(z.id), z.duelle, z.remis, z.niederlagen, z.siege]) });
    if (neuner.length) tabelle(doc, { titel: 'Meiste Neuner in Folge', rechts: 'von der Kamera gezählt, die besten fünf', spalten: [platzNr, { kopf: 'Name', breite: 55, fett: true }, { kopf: 'Wobei' }, { kopf: 'Datum', breite: 30 }, { kopf: 'Neuner', breite: 20, rechts: true, fett: true }],
      zeilen: neuner.map(d => [d.platz, nn(d.profile_id), d.art === 'spiel' ? d.titel || 'Heimspiel' : 'Training', am(d.datum), d.serie]) });
    if (hStand.bahnen.some(b => b.wuerfe)) tabelle(doc, { titel: 'Hänger je Bahn', rechts: `${hStand.liste.length} zusammen`, spalten: [{ kopf: 'Bahn', fett: true }, ...zahlen([['Würfe', 30], ['Ein Hänger alle', 40]]), { kopf: 'Hänger', breite: 24, rechts: true, fett: true }],
      zeilen: hStand.bahnen.map(b => [`Bahn ${b.b}`, ganz(b.wuerfe), b.anzahl ? `${ganz(Math.round(b.wuerfe / b.anzahl))} Würfe` : '–', b.anzahl]), hinweis: 'Gezählt wird, wenn Kegel von Hand gelöst werden mussten, im Training und bei Heimspielen.' });
    if (eins.length) {
      tabelle(doc, { titel: kapitel('Arbeitseinsätze'), spalten: [{ kopf: 'Datum', breite: 30 }, { kopf: 'Einsatz', fett: true }, { kopf: 'Helfer', breite: 20, rechts: true }], zeilen: eins.slice().sort((a, b) => a.datum.localeCompare(b.datum)).map(e => [am(e.datum), e.titel, helfer.filter(p => p.einsatz_id === e.id).length]) });
      if (helfer.length) namensliste(doc, { titel: 'Einsätze je Helfer', eintraege: zaehle(helfer.map(p => p.profile_id ? nn(p.profile_id) : `${p.name_frei} (Helfer)`)) });
    } else ohne('Arbeitseinsätze', 'In dieser Saison sind keine Arbeitseinsätze eingetragen.');
    tabelle(doc, { titel: kapitel('Kasse'), spalten: [{ kopf: 'Posten', breite: 60, fett: true }, { kopf: 'Grundlage' }, { kopf: 'Betrag', breite: 32, rechts: true, fett: true }], zeilen: [
      ['Fehlwurf-Geld, Einnahmen', `${abgehakt} Spieler als bezahlt abgehakt`, euro(wertung.summe)],
      ['Fahrgeld, Ausgaben', `${fg.reduce((a, p) => a + p.fahrten, 0)} Fahrten, ${n2(fg.reduce((a, p) => a + p.km, 0))} km`, euro(Math.round(fg.reduce((a, p) => a + p.euro, 0) * 100) / 100)]] });
    if (punkte.size) namensliste(doc, { titel: kapitel('Tippspiel'), rechts: punkte.size > 10 ? 'die besten zehn' : '', spalten: 2, wert: 40,
      eintraege: tippRang(punkte.values()).slice(0, 10).map(z => [`${z.pl}. ${nn(z.id)}`, `${z.p} ${z.p === 1 ? 'Punkt' : 'Punkte'} aus ${z.n} ${z.n === 1 ? 'Tipp' : 'Tipps'}`]) });
    if (jubilareSaison.length) tabelle(doc, { titel: kapitel('Jubilare'), spalten: [{ kopf: 'Name', fett: true }, { kopf: 'Mitglied seit', breite: 34 }, { kopf: 'Jahre im Verein', breite: 34, rechts: true, fett: true }], zeilen: jubilareSaison.map(j => [name(j.p), am(j.p.eintritt), j.jahre]) });
    else ohne('Jubilare', 'Keine runden Vereinsjubiläen in dieser Saison, laut Eintrittsdaten in der App.');
    if (termine.length) tabelle(doc, { titel: kapitel('Vereinstermine'), spalten: [{ kopf: 'Datum', breite: 30 }, { kopf: 'Termin', fett: true }, { kopf: 'Ort', breite: 60 }], zeilen: termine.slice().sort((a, b) => a.beginn.localeCompare(b.beginn)).map(t => [tagText(t.beginn), t.titel, t.ort]) });
  });
}

// ----- Bausteine für Verwaltung (Amtsträger) und Admin-Tab -----
const ladeFehler = async () => (await sb.from('fehler_log').select('*').order('zeit', { ascending: false }).limit(50)).data ?? [];
const fehlerHtml = fehler => `<details class="karte" id="fehlerBox" ${S.tab === 'admin' ? 'open' : ''}><summary>Fehlerprotokoll (${fehler.length}${fehler.length === 50 ? '+' : ''})</summary>
      <p class="klein">Stürzt die App bei einem Mitglied ab, landet die Fehlermeldung hier, mit Version, Bereich und Gerät, ohne Inhalte. Je Sitzung höchstens 5 Meldungen; Funklöcher werden nicht gemeldet.</p>
      ${fehler.length ? fehler.map(f => `<div class="fehlerz"><b>${esc(f.meldung)}</b><small>${f.zeit ? new Date(f.zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'gerade eben'} · v${esc(f.version)} · ${esc(f.seite || '–')} · ${esc(person(f.profile_id) ? person(f.profile_id).vorname : 'unbekannt')} · ${esc(geraetKurz(f.geraet))}</small>
        ${f.stack ? `<details><summary class="klein">Details</summary><pre>${esc(f.stack)}</pre></details>` : ''}</div>`).join('') + '<button class="btn zweit klein" id="fehlerLeeren">Protokoll leeren</button>' : '<p class="klein">Keine Fehler gemeldet.</p>'}</details>`;
function bindeFehler(neu) {
  $('#fehlerLeeren')?.addEventListener('click', async () => {
    if (!confirm('Fehlerprotokoll leeren?')) return;
    await pruef(sb.from('fehler_log').delete().gte('id', 0), 'Geleert'); neu();
  });
}
const sicherungHtml = () => `<div class="karte"><h3>Datensicherung</h3>
      <p class="klein">Automatisch jeden Sonntag nachts, die letzten 12 bleiben erhalten.</p>
      <details class="hilfe"><summary>ℹ️ Was schützt die Sicherung?</summary><p class="klein">Jede Sicherung lässt sich als Excel-Datei herunterladen. Die Sicherungen liegen in derselben Datenbank; sie schützen vor versehentlichem Löschen, aber nicht vor dem Verlust des ganzen Projekts. Deshalb zusätzlich am Saisonende eine Excel-Datei herunterladen und aufheben.</p></details>
      <div id="sicherungsliste" class="klein grau">Sicherungen werden geladen …</div>
      <div class="knopfreihe"><button class="btn zweit klein" id="sicherungJetzt">Jetzt sichern</button>
      <button class="btn zweit klein" id="backup">Aktuellen Stand als Excel</button></div></div>`;
function bindeSicherung() {
  const ladeSicherungen = async () => {
    const el = $('#sicherungsliste'); if (!el) return;
    const l = await pruef(sb.from('sicherungen').select('id, am, groesse').order('am', { ascending: false })).catch(() => []);
    el.innerHTML = l.length ? `<ul class="sicherungen">${l.map(x => `<li><span>${fDatum(x.am)}, ${fZeit(x.am)} Uhr <span class="grau">· ${Math.max(1, Math.round(x.groesse / 1024))} KB</span></span>
      <span>${S.ich.admin ? `<button class="link" data-zurueckspielen="${x.id}">↩︎ Zurückspielen</button> ` : ''}<button class="link" data-sicherung="${x.id}">📥 Excel</button></span></li>`).join('')}</ul>` : 'Noch keine automatische Sicherung vorhanden.';
    el.classList.remove('grau');
    el.querySelectorAll('[data-zurueckspielen]').forEach(b => b.onclick = () => { S.sub.admin = 'zurueck'; S.sub.sicherung = +b.dataset.zurueckspielen; S.tab = 'admin'; render(); });
    el.querySelectorAll('[data-sicherung]').forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = 'Lädt …';
      try {
        const [x] = await pruef(sb.from('sicherungen').select('am, daten').eq('id', b.dataset.sicherung));
        const XLSX = await import('./vendor/xlsx.mjs');
        const wb = XLSX.utils.book_new();
        for (const [t, zeilen] of Object.entries(x.daten)) {
          const flach = zeilen.map(z => Object.fromEntries(Object.entries(z).map(([k, v]) => [k, v !== null && typeof v === 'object' ? JSON.stringify(v) : v])));
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flach.length ? flach : [{ leer: '' }]), t.slice(0, 31));
        }
        XLSX.writeFile(wb, `SKC-Nordrach-Sicherung-${x.am.slice(0, 10)}.xlsx`);
      } catch (e) { toast('Download fehlgeschlagen: ' + e.message, true); }
      b.disabled = false; b.textContent = '📥 Excel';
    });
  };
  ladeSicherungen();
  $('#sicherungJetzt')?.addEventListener('click', async e => {
    e.target.disabled = true;
    const { error } = await sb.rpc('sicherung_jetzt');
    if (error) toast('Sicherung fehlgeschlagen: ' + error.message, true); else toast('Sicherung angelegt');
    e.target.disabled = false; ladeSicherungen();
  });
  $('#backup').onclick = async () => {
    const knopf = $('#backup'); knopf.disabled = true; knopf.textContent = 'Wird erstellt …';
    try {
      const XLSX = await import('./vendor/xlsx.mjs');
      const tabellen = [['Spieler', 'profiles'], ['Spielplan', 'spiele'], ['Spielorte', 'spielorte'], ['Aufstellung', 'aufstellung'],
        ['Fahrten', 'fahrten'], ['Spielberichte', 'spielberichte'], ['Ergebnisse', 'ergebnisse'], ['Rueckmeldungen', 'verfuegbarkeit'],
        ['Kasse', 'kasse_status'], ['Training', 'training'], ['News', 'news'], ['Einsaetze', 'einsaetze'], ['Einsatz_Personen', 'einsatz_personen'],
        ['Termine', 'termine'], ['Termin_Antworten', 'termin_antworten'], ['Trainingsergebnisse', 'training_ergebnisse'], ['Historie', 'vereins_historie']];
      const OHNE_ID = { aufstellung: ['spiel_id', 'position'], fahrten: ['spiel_id', 'profile_id'], verfuegbarkeit: ['saison', 'spieltag', 'profile_id'], kasse_status: ['saison', 'art', 'name'],
        termin_antworten: ['termin_id', 'profile_id'], vereins_historie: ['saison', 'name'] };
      const wb = XLSX.utils.book_new();
      for (const [blatt, t] of tabellen) {
        const daten = await alleZeilen(() => (OHNE_ID[t] ?? ['id']).reduce((q, k) => q.order(k), sb.from(t).select('*')));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(daten.length ? daten : [{ leer: '' }]), blatt);
      }
      const heute = heuteIso();
      XLSX.writeFile(wb, `SKC-Nordrach-Sicherung-${heute}.xlsx`);
      toast('Sicherung heruntergeladen');
    } catch (e) { toast('Sicherung fehlgeschlagen: ' + e.message, true); }
    knopf.disabled = false; knopf.textContent = 'Aktuellen Stand als Excel';
  };
}

// ---------- Admin-Tab (nur Admin) ----------
// Wer hat Push an? Die Funktion push_uebersicht() liefert nur dem Admin Daten und gibt keine Geräte-Adressen heraus.
function pushWerHtml(abos, fehler) {
  if (fehler) return `<p class="ab fehlertext">Konnte nicht geladen werden: ${esc(fehler.message)}</p>`;
  const je = new Map(abos.map(a => [a.profile_id, a]));
  const mit = S.mitglieder.filter(m => m.konto && m.freigegeben), an = mit.filter(m => je.has(m.id)), aus = mit.filter(m => !je.has(m.id));
  const ohne = S.mitglieder.filter(m => !m.konto).length;
  const katAus = m => PUSH_KATEGORIEN.filter(([k]) => (m.push_aus ?? []).includes(k)).map(([, t]) => t);
  const zeile = m => { const a = je.get(m.id), weg = katAus(m);
    return rz(`${esc(m.nachname)} ${esc(m.vorname)}`, { unter: a ? `${a.geraete > 1 ? `${a.geraete} Geräte, ` : ''}${a.typen.map(esc).join(', ')}, seit ${new Date(a.seit).toLocaleDateString('de-DE', { ...TZ, day: '2-digit', month: '2-digit', year: 'numeric' })}${weg.length ? `<br><span class="orangetext">Selbst abgewählt: ${weg.join(', ')}</span>` : ''}` : '', ziel: `data-zumitglied="${m.id}"` }); };
  return `<div class="voll" id="pushWer">${ab('Eingeschaltet', an.map(zeile).join('') || '<p class="leerz">Noch niemand.</p>', { rechts: `${an.length} von ${mit.length}` })}
    ${ab('Nicht eingeschaltet', aus.map(zeile).join('') || '<p class="leerz">Alle haben Push an.</p>', { rechts: String(aus.length) })}
    <p class="ab fussz">${ohne ? `Dazu ${ohne} Spieler ohne App-Konto, die kein Push bekommen können. ` : ''}Wer die App löscht oder Push in den Handy-Einstellungen sperrt, steht hier eventuell noch kurz als eingeschaltet: Die App merkt das erst bei einer der nächsten Nachrichten.</p></div>`;
}
// Startseite des Admin-Tabs: Überblick, jede Funktion auf einer eigenen Unterseite (S.sub.admin)
const ASEITEN = { pushwer: ['📲', 'Wer hat Push aktiviert?', aPushWer], pusharten: ['🔔', 'Push-Arten vereinsweit', aPushArten], pushlog: ['📨', 'Push-Protokoll', aPushLog],
  rechte: ['🔑', 'Ämter und Admin-Rechte', aRechte], passwort: ['🔐', 'Passwort zurücksetzen', aPasswort], nutzung: ['📱', 'App-Nutzung', aNutzung], ansicht: ['👁️', 'Ansicht als Mitglied', aAnsicht],
  regeln: ['💶', 'Beträge und Regeln', aRegeln], banner: ['📢', 'Hinweisbanner', aBanner], orte: ['📍', 'Treffpunkte und Links', aOrte],
  automatik: ['🚦', 'Automatik', aAutomatik], aenderungen: ['📝', 'Änderungsprotokoll', aAenderungen], fehler: ['🐞', 'Fehlerprotokoll', aFehler], sicherung: ['💾', 'Datensicherung', aSicherung], zurueck: ['↩️', 'Sicherung zurückspielen', aZurueck] };
const aZeit = d => new Date(d).toLocaleString('de-DE', { ...TZ, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const aGeh = s => { S.sub.admin = s; scrollTo(0, 0); adminTab(); };
function aSeite(html) {
  const s = S.sub.admin, t = ASEITEN[s][1];
  zeigeFuer('admin')(`${s === 'zurueck' ? seitenkopf(t, 'Datensicherung', 'admin', { admin: 'sicherung' }) : seitenkopf(t, 'Admin', 'admin', { admin: null })}${html}`);
  document.querySelectorAll('[data-zumitglied]').forEach(a => a.onclick = e => { e.preventDefault(); S.tab = 'mitglieder'; S.sub.mitglied = a.dataset.zumitglied; render(); });
}
async function adminTab() {
  const s = S.sub.admin;
  if (s && ASEITEN[s]) return ASEITEN[s][2]();
  const [abos, einst, fehler, auto] = await Promise.all([sb.rpc('push_uebersicht'), sb.from('einstellungen').select('wert').eq('schluessel', 'push_aus').maybeSingle(), ladeFehler(), sb.rpc('automatik_status'), ladeMitglieder()]);
  const aus = einst.data?.wert?.length ?? 0, konten = S.mitglieder.filter(m => m.konto && m.freigegeben).length, wartend = S.mitglieder.filter(m => m.konto && !m.freigegeben && !istPaechter(m)).length;
  const rot = (auto.data ?? []).filter(j => ampel(j)[0] === 'rot').length;
  const orange = t => `<span class="orangetext">${t}</span>`;
  const unter = {
    pushwer: abos.error ? '' : `${new Set((abos.data ?? []).map(a => a.profile_id)).size} von ${konten} Mitgliedern`, pusharten: aus ? orange(`${aus} abgeschaltet`) : 'Alle an, „Jetzt senden“', pushlog: 'Was wann an wen ging',
    rechte: 'Wer hat welches Amt', passwort: 'Startpasswort vergeben', nutzung: 'Zuletzt geöffnet, Version', ansicht: 'App sehen wie ein Spieler oder Amt',
    regeln: `${euro(geldRegel(saisonVon()).fehlwurf)} je Fehlwurf, ${euro(geldRegel(saisonVon()).km)} je km, Trainingszeiten`, banner: S.banner && hinweisAktiv() ? orange('Wird gerade angezeigt') : 'Kurzer Text oben für alle', orte: `${esc(ORTE.heim)}, ${esc(ORTE.auswaerts)}, Livestream, Shop`,
    automatik: auto.error ? orange('Status nicht abrufbar') : rot ? `<span class="rottext">${rot} ${rot === 1 ? 'Problem' : 'Probleme'}</span>` : 'Läuft', aenderungen: 'Wer hat was geändert', fehler: fehler.length ? orange(`${fehler.length} ${fehler.length === 1 ? 'Meldung' : 'Meldungen'}`) : 'Keine Fehler', sicherung: 'Sichern, herunterladen, zurückspielen' };
  const zeile = k => rz(ASEITEN[k][1], { links: `<span class="ic">${ASEITEN[k][0]}</span>`, unter: unter[k], ziel: zu('admin', { admin: k }) });
  const gruppe = (t, l, extra = '') => ab(t, l.map(zeile).join('') + extra);
  zeigeFuer('admin')(`${seitenkopf('Admin', 'Vorstand', 'vorstand', { vorstand: null })}
    ${gruppe('Push', ['pushwer', 'pusharten', 'pushlog'])}
    ${gruppe('Mitglieder', ['rechte', 'passwort', 'nutzung', 'ansicht'], wartend ? rz('Mitglieder', { links: `<span class="ic">${symbol('leute')}</span>`, unter: orange(`${wartend} ${wartend === 1 ? 'wartet' : 'warten'} auf Freigabe`), ziel: zu('mitglieder', { mitglied: null }) }) : '')}
    ${gruppe('Verein', ['regeln', 'banner', 'orte'])}
    ${gruppe('Daten und Technik', ['automatik', 'aenderungen', 'fehler', 'sicherung'])}`);
}
const hinweisAktiv = () => !S.banner.bis || new Date(S.banner.bis) > new Date();

async function aPushWer() { const r = await sb.rpc('push_uebersicht'); await ladeMitglieder(); aSeite(pushWerHtml(r.data ?? [], r.error)); }
async function aPushArten() { aSeite(await pushSchalterHtml()); bindePushSchalter(); }
async function aFehler() { aSeite(fehlerHtml(await ladeFehler())); bindeFehler(aFehler); }
async function aSicherung() { aSeite(sicherungHtml().replace('<h3>Datensicherung</h3>', '')); bindeSicherung(); }
async function aRechte() {
  await ladeMitglieder();
  const reihe = Object.keys(AEMTER), rang = m => m.admin ? -1 : m.amt ? reihe.indexOf(m.amt) : 99;
  const l = S.mitglieder.filter(m => m.admin || m.amt || m.rolle === 'vorstand').sort((a, b) => rang(a) - rang(b));
  const frei = reihe.filter(a => !l.some(m => m.amt === a)).map(a => AEMTER[a]);
  aSeite(ab('', `${l.map(m => rz(`${esc(m.nachname)} ${esc(m.vorname)}`, { unter: esc(amtText(m)), ziel: `data-zumitglied="${m.id}"` })).join('')}
    <p class="fussz">Antippen, um Amt oder Admin-Haken beim Mitglied zu ändern.${frei.length ? ` Nicht vergeben: ${frei.join(', ')}.` : ''}</p>`));
}

// ----- Push-Protokoll -----
async function aPushLog() {
  const l = await pruef(sb.from('push_log').select('*').order('zeit', { ascending: false }).limit(100));
  const artName = Object.fromEntries(PUSH_ARTEN.flatMap(([, x]) => x));
  const namen = ids => ids.map(id => person(id) ? esc(name(person(id))) : '?').sort((a, b) => a.localeCompare(b, 'de')).join(', ');
  const block = (t, ids) => ids?.length ? `<p class="klein"><strong>${t} (${ids.length}):</strong> ${namen(ids)}</p>` : '';
  aSeite(`<div class="karte">${l.length ? l.map(x => { const e = x.empfaenger ?? {};
    return `<details class="logz"><summary><b>${esc(x.titel || artName[x.art] || 'Push')}</b><small>${aZeit(x.zeit)} · ${x.gesendet} ${x.gesendet === 1 ? 'Gerät' : 'Geräte'}${x.fehler ? ` · <span class="rottext">${x.fehler} Fehler</span>` : ''}</small></summary>
      <p class="klein grau">${esc(artName[x.art] ?? x.art)} · ${x.quelle === 'automatisch' ? 'automatisch' : `${x.quelle === 'manuell' ? 'von Hand ausgelöst' : 'aus der App'}${x.von ? ` von ${nameP(x.von)}` : ''}`}</p>
      ${block('Zugestellt', e.erreicht)}${block('Kein Push eingeschaltet', e.ohne)}${block('Selbst abgewählt', e.abgewaehlt)}${block('Fehler beim Senden', e.fehler)}${x.entfernt ? `<p class="klein">${x.entfernt} abgemeldete Geräte entfernt.</p>` : ''}</details>`; }).join('')
      : '<p class="klein">Noch nichts erfasst. Das Protokoll beginnt mit der nächsten Nachricht.</p>'}
    <p class="klein grau">Die letzten 100 Nachrichten, höchstens 90 Tage. „Zugestellt“ heißt: vom Push-Dienst angenommen. Ob das Handy sie anzeigt, hängt von den Geräteeinstellungen ab. Der Nachrichtentext wird nicht gespeichert.</p></div>`);
}

// ----- Automatik: Cron-Jobs mit letztem und nächstem Lauf -----
// stunde: Sollzeit in Deutschland. Diese Jobs starten wegen der Sommerzeit doppelt, nur der Lauf zur Sollstunde arbeitet.
const JOBS = { trainingsumfrage: ['Trainingsumfrage (Push)', 12], 'training-feste-plaetze': ['Feste Trainingsplätze eintragen', 12], 'spiel-erinnerung': ['Erinnerung am Vortag', 18], 'rueckmelde-erinnerung': ['Montags-Erinnerung', 18],
  'geburtstag-jubilaeum': ['Geburtstage und Jubiläen', 8], 'aufgaben-erinnerung': ['Fällige Aufgaben', 8], 'spieltag-ansage': ['Spieltags-Ansage', 7], 'stau-check': ['Stau-Prüfung'], 'termin-erinnerung': ['Erinnerung an Termine und Einsätze'], 'training-ergebnis': ['Erinnerung ans Trainingsergebnis'], 'nachricht-geplant': ['Geplante Nachrichten'], 'wurf-nachricht': ['Würfe nach dem Durchgang'],
  'sicherung-woechentlich': ['Wöchentliche Datensicherung'], 'protokolle-aufraeumen': ['Alte Protokolle löschen'], 'bahnbelegung-aufraeumen': ['Alte Vermietungen löschen'] };
function cronPasst(plan) {
  const feld = (f, min, max) => new Set(f.split(',').flatMap(t => { const [b, s] = t.split('/'), [v, z] = b === '*' ? [min, max] : b.includes('-') ? b.split('-').map(Number) : [+b, s ? max : +b];
    const l = []; for (let i = v; i <= z; i += +(s ?? 1)) l.push(i); return l; }));
  const [mi, h, , , wt] = plan.split(/\s+/), M = feld(mi, 0, 59), H = feld(h, 0, 23), W = feld(wt, 0, 6);
  return d => M.has(d.getUTCMinutes()) && H.has(d.getUTCHours()) && W.has(d.getUTCDay());
}
const deStunde = d => +new Intl.DateTimeFormat('en-GB', { ...TZ, hour: '2-digit', hour12: false }).format(d) % 24;
function cronLauf(plan, richtung, stunde) {   // nächster (1) oder voriger (-1) Termin, höchstens 8 Tage weit
  const passt = cronPasst(plan); let t = Math.floor(Date.now() / 6e4) * 6e4 + (richtung > 0 ? 6e4 : 0);
  for (let i = 0; i < 8 * 1440; i++, t += richtung * 6e4) { const d = new Date(t); if (passt(d) && (stunde == null || deStunde(d) === stunde)) return d; }
  return null;
}
function ampel(j) {
  if (!j.aktiv) return ['grau', 'Ausgeschaltet'];
  if (j.status === 'failed') return ['rot', `Fehlgeschlagen: ${j.meldung ?? ''}`];
  const soll = cronLauf(j.plan, -1), spaet = soll && Date.now() - soll > 10 * 6e4;
  if (!j.start) return ['grau', 'Noch kein Lauf'];
  if (spaet && new Date(j.start) < soll - 2 * 6e4) return ['rot', `Nicht gestartet, fällig war ${aZeit(soll)}`];
  if (j.http) {
    if (!j.lauf) return ['grau', 'Gestartet, Ergebnis wird ab dem nächsten Lauf erfasst'];
    if (!j.lauf.ok) return ['rot', `Fehler: ${j.lauf.fehler_text}`];
    if (spaet && new Date(j.lauf.aufruf) < soll - 2 * 6e4) return ['rot', 'Gestartet, aber ohne Antwort der Funktion'];
  }
  return ['gruen', 'In Ordnung'];
}
async function aAutomatik() {
  const [l, e] = await Promise.all([pruef(sb.rpc('automatik_status')), sb.from('einstellungen').select('wert').eq('schluessel', 'push_aus').maybeSingle()]);
  const aus = new Set(e.data?.wert ?? []), rang = { rot: 0, grau: 1, gruen: 2 };
  aSeite(`<div class="karte">${l.map(j => ({ j, a: ampel(j) })).sort((x, y) => rang[x.a[0]] - rang[y.a[0]]).map(({ j, a }) => { const [t, st] = JOBS[j.name] ?? [j.name]; const n = cronLauf(j.plan, 1, st), letzter = j.http ? j.lauf?.zuletzt ?? null : j.start;
    return `<div class="autoz"><i class="ampel ${a[0]}" title="${a[0]}"></i><div><b>${esc(t)}</b><small class="${a[0] === 'rot' ? 'rottext' : ''}">${esc(a[1])}${aus.has(j.typ) ? ' · Versand vereinsweit abgeschaltet' : ''}</small>
      <small>${letzter ? `Zuletzt: ${aZeit(letzter)}` : ''}${letzter && n ? ' · ' : ''}${n ? `Nächster: ${aZeit(n)}` : ''}</small></div></div>`; }).join('')}
    <p class="klein grau">Rot: fehlgeschlagen oder nicht gelaufen. Grau: ausgeschaltet oder noch ohne Ergebnis.</p></div>
    <button class="btn zweit voll" id="autoNeu">Neu laden</button>`);
  $('#autoNeu').onclick = aAutomatik;
}

// ----- Änderungsprotokoll -----
const AE_FILTER = [['alle', 'Alle'], ['aufstellung', 'Aufstellung'], ['spiele', 'Spielplan'], ['kasse', 'Kasse'], ['profiles', 'Mitglieder'], ['sonst', 'Admin']];
const AE_TABELLEN = { aufstellung: ['aufstellung'], spiele: ['spiele'], kasse: ['kasse_status', 'fahrten'], profiles: ['profiles'], sonst: ['einstellungen', 'konto', 'sicherung'] };
async function aAenderungen() {
  const f = S.sub.aeFilter ?? 'alle';
  let q = sb.from('aenderungen').select('*').order('id', { ascending: false }).limit(400); if (f !== 'alle') q = q.in('tabelle', AE_TABELLEN[f]);
  const [roh, { spiele, orte }] = await Promise.all([pruef(q), ladeSpiele()]);
  const spielText = id => { const x = spiele.find(y => y.id === id); return x ? `${MANNSCHAFTEN[x.mannschaft]}, Spieltag ${x.spieltag} (${x.gegner})` : `gelöschtes Spiel`; };
  const pos = p => p === 7 ? 'Ersatz' : `Pos. ${p}`, nm = id => { const p = person(id); return p ? name(p) : 'gelöschtes Mitglied'; };
  // Beim Speichern einer Aufstellung wird alles gelöscht und neu angelegt: zu einer Änderung zusammenfassen
  const gruppen = [];
  for (const a of roh) {
    const sid = a.tabelle === 'aufstellung' ? (a.neu ?? a.alt).spiel_id : null, g = sid && gruppen.find(x => x.sid === sid && x.wer === a.wer && Math.abs(new Date(x.zeit) - new Date(a.zeit)) < 10e3);
    if (g) g.l.push(a); else gruppen.push({ ...a, sid, l: [a] });
  }
  const KF = { amt: 'Amt', admin: 'Admin', rolle: 'Spielt', freigegeben: 'Freigegeben', mannschaft: 'Stammmannschaft', vorname: 'Vorname', nachname: 'Nachname' };
  const SF = { spieltag: 'Spieltag', anpfiff: 'Anpfiff', mannschaft: 'Mannschaft', heim: 'Heimspiel', gegner: 'Gegner', spielort_id: 'Spielort', hinweis: 'Hinweis' };
  const wert = (k, v) => v == null || v === '' ? '–' : v === true ? 'ja' : v === false ? 'nein' : k === 'amt' ? AEMTER[v] ?? v : k === 'mannschaft' ? MANNSCHAFTEN[v] : k === 'rolle' ? ROLLEN[v] ?? v : k === 'anpfiff' ? aZeit(v) : k === 'spielort_id' ? orte.find(o => o.id === v)?.name ?? v : v;
  const diff = (a, felder) => Object.keys(felder).filter(k => JSON.stringify(a.alt?.[k] ?? null) !== JSON.stringify(a.neu?.[k] ?? null)).map(k => `${felder[k]}: ${wert(k, a.alt?.[k])} → ${wert(k, a.neu?.[k])}`);
  const text = g => {   // [Überschrift, Zeilen] oder null, wenn sich unterm Strich nichts geändert hat
    const a = g.l[0], z = a.neu ?? a.alt, weg = a.aktion === 'delete', da = a.aktion === 'insert';
    if (g.tabelle === 'aufstellung') {
      const alt = new Map(), neu = new Map();
      for (const x of [...g.l].reverse()) { if (x.alt && !alt.has(x.alt.position) && !neu.has(x.alt.position)) alt.set(x.alt.position, x.alt); if (x.alt) neu.delete(x.alt.position); if (x.neu) neu.set(x.neu.position, x.neu); }
      const zl = [...new Set([...alt.keys(), ...neu.keys()])].sort((x, y) => x - y).flatMap(p => { const o = alt.get(p), n = neu.get(p), r = [];
        if (o?.profile_id !== n?.profile_id) r.push(`${pos(p)}: ${o ? nm(o.profile_id) : '–'} → ${n ? nm(n.profile_id) : '–'}`);
        if ((o?.notiz || '') !== (n?.notiz || '') && n) r.push(`${pos(p)}, Notiz: ${n.notiz || 'entfernt'}`); return r; });
      return zl.length ? [`Aufstellung ${spielText(g.sid)}`, zl] : null;
    }
    if (g.tabelle === 'spiele') return [`Spiel ${weg ? 'gelöscht' : da ? 'angelegt' : 'geändert'}: ${MANNSCHAFTEN[z.mannschaft]}, Spieltag ${z.spieltag} (${z.gegner})`, weg || da ? [] : diff(a, SF)];
    if (g.tabelle === 'kasse_status') return [`${z.art === 'fehlwurf' ? 'Fehlwurf-Geld' : `Fahrgeld ${RUNDEN[z.art.replace('fahrgeld_', '')] ?? ''}`} ${z.saison}: ${z.name}`, [weg ? 'Haken entfernt' : 'Als erledigt abgehakt']];
    if (g.tabelle === 'fahrten') return [`Fahrer ${weg ? 'entfernt' : 'eingetragen'}: ${nm(z.profile_id)}`, [spielText(z.spiel_id)]];
    if (g.tabelle === 'profiles') return [`${weg ? 'Mitglied gelöscht' : da ? 'Mitglied angelegt' : 'Mitglied geändert'}: ${z.vorname} ${z.nachname}`, weg || da ? [] : diff(a, KF)];
    if (g.tabelle === 'konto') return [`${g.aktion === 'abgelehnt' ? 'Registrierung abgelehnt, Anmeldekonto entfernt' : 'Passwort zurückgesetzt'}: ${nm(z.profile_id)}`, []];
    if (g.tabelle === 'sicherung') return [`Sicherung zurückgespielt: ${BEREICHE[z.bereich] ?? z.bereich}`, [`${z.neu} wiederhergestellt, ${z.geaendert} zurückgesetzt${z.uebersprungen ? `, ${z.uebersprungen} übersprungen` : ''}`]];
    return [{ push_aus: 'Push-Arten geändert', regeln: 'Beträge und Regeln geändert', orte: 'Treffpunkte und Links geändert', banner: a.neu?.wert?.text ? `Hinweisbanner: ${a.neu.wert.text}` : 'Hinweisbanner entfernt' }[z.schluessel] ?? `Einstellung ${z.schluessel}`, []];
  };
  const zeilen = gruppen.map(g => [g, text(g)]).filter(([, t]) => t);
  aSeite(`<div class="chips">${AE_FILTER.map(([id, t]) => `<button data-aef="${id}" class="${f === id ? 'an' : ''}">${t}</button>`).join('')}</div>
    <div class="karte">${zeilen.length ? zeilen.map(([g, [t, z]]) => `<div class="logz"><b>${esc(t)}</b>${z.map(x => `<small>${esc(x)}</small>`).join('')}<small class="grau">${aZeit(g.zeit)} · ${g.wer ? nameP(g.wer) : 'System'}</small></div>`).join('') : '<p class="klein">Noch keine Änderungen erfasst.</p>'}
    <p class="klein grau">Erfasst ab Version 109: Aufstellung, Spielplan, Kasse, Fahrer, Ämter und Status der Mitglieder sowie Admin-Einstellungen. Einträge bleiben 12 Monate.</p></div>`);
  document.querySelectorAll('[data-aef]').forEach(b => b.onclick = () => { S.sub.aeFilter = b.dataset.aef; aAenderungen(); });
}

// ----- Passwort zurücksetzen -----
async function aPasswort() {
  await ladeMitglieder();
  const l = S.mitglieder.filter(m => m.konto && m.id !== S.ich.id);
  aSeite(`<div class="karte"><p class="klein">Die App erzeugt ein Startpasswort, das alte gilt dann nicht mehr. Gib es dem Mitglied persönlich weiter. Beim nächsten Anmelden muss es ein eigenes Passwort wählen.</p>
    <form id="pwReset"><label>Mitglied<select name="id" required><option value="">Bitte wählen</option>${l.map(m => `<option value="${m.id}">${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('')}</select></label>
    <button class="btn voll">Startpasswort erzeugen</button></form><div id="pwErgebnis"></div></div>`);
  $('#pwReset').onsubmit = async e => {
    e.preventDefault(); const p = person(new FormData(e.target).get('id')), k = e.target.querySelector('button');
    if (!confirm(`Passwort von ${name(p)} wirklich zurücksetzen?`)) return;
    k.disabled = true;
    const { data, error } = await funktion('admin-konto', { body: { aktion: 'passwort', profile_id: p.id } });
    k.disabled = false;
    if (error || data?.fehler) { let t = data?.fehler ?? error.message; try { t = (await error.context.json()).fehler ?? t; } catch { /* keine Details */ } return toast(t, true); }
    const text = `Hallo ${p.vorname}, dein neues Startpasswort für die App vom ${VEREIN}:\n\nE-Mail: ${data.email}\nPasswort: ${data.passwort}\n\n${APP_LINK}\nNach dem Anmelden wählst du ein eigenes Passwort.`;
    $('#pwErgebnis').innerHTML = `<div class="pwbox"><p><strong>${esc(name(p))}</strong></p><p>E-Mail: ${esc(data.email)}</p><p>Passwort: <code>${esc(data.passwort)}</code></p>
      <div class="knopfzeile"><button class="btn zweit" id="pwKopie">Nachricht kopieren</button><a class="btn zweit" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">WhatsApp</a></div>
      <p class="klein">Wird nur jetzt angezeigt und nicht gespeichert.</p></div>`;
    $('#pwKopie').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Kopiert'); } catch { prompt('Nachricht:', text); } };
  };
}

// ----- App-Nutzung -----
async function aNutzung() {
  const [l] = await Promise.all([pruef(sb.from('app_nutzung').select('*')), ladeMitglieder()]);
  const je = new Map(l.map(x => [x.profile_id, x])), konten = S.mitglieder.filter(m => m.konto && m.freigegeben).sort((a, b) => String(je.get(b.id)?.zuletzt ?? '').localeCompare(String(je.get(a.id)?.zuletzt ?? '')));
  const woche = konten.filter(m => je.get(m.id) && Date.now() - new Date(je.get(m.id).zuletzt) < 7 * 864e5).length, alt = x => VERSION && x.version && +x.version < +VERSION;
  aSeite(`<div class="karte"><p><strong>${woche} von ${konten.length}</strong> haben die App in den letzten 7 Tagen geöffnet.</p>
    ${konten.map(m => { const x = je.get(m.id); return `<a href="#" class="liste-zeile" data-zumitglied="${m.id}"><span class="mitte2"><strong>${esc(m.nachname)} ${esc(m.vorname)}</strong>
      <span class="klein">${x ? `${aZeit(x.zuletzt)} · ${esc(x.geraet)} · <span class="${alt(x) ? 'orangetext' : ''}">Version ${esc(x.version || '?')}</span>` : 'noch nicht erfasst'}</span></span></a>`; }).join('')}
    <p class="klein grau">Erfasst ab Version 109, gespeichert wird nur der jeweils letzte Aufruf. Orange: ältere Version als deine. Unter „Einstellungen“ steht für alle ein Hinweis, dass der Admin das sieht.</p></div>`);
}

// ----- Ansicht als Mitglied -----
async function aAnsicht() {
  await ladeMitglieder();
  const l = S.mitglieder.filter(m => m.konto && m.freigegeben && m.id !== S.ich.id);
  aSeite(`<div class="karte"><form id="ansichtForm"><label>Ansehen als<select name="a"><optgroup label="Rolle"><option value="spieler">Normaler Spieler</option><option value="passiv">Passives Mitglied</option>${Object.entries(AEMTER).map(([k, t]) => `<option value="amt:${k}">${t}</option>`).join('')}</optgroup>
      <optgroup label="Mitglied">${l.map(m => `<option value="person:${m.id}">${esc(m.nachname)} ${esc(m.vorname)}</option>`).join('')}</optgroup></select></label>
    <button class="btn voll">Ansicht starten</button></form>
    <p class="klein grau">Du siehst Reiter, Knöpfe und Startseite wie dieses Mitglied. Gespeichert oder verschickt wird dabei nichts. Geladen werden die Daten weiter mit deinen Rechten, vereinzelt kann deshalb mehr oder weniger zu sehen sein als beim Mitglied selbst. Persönliche Push- und Kalender-Einstellungen sind gesperrt.</p></div>`);
  $('#ansichtForm').onsubmit = e => { e.preventDefault(); setzeAnsicht(new FormData(e.target).get('a')); };
}

// ----- Beträge und Regeln -----
async function aRegeln() {
  await ladeEinstellungen();
  const jetzt = saisonVon(), [y] = jetzt.split('/').map(Number), naechste = `${y + 1}/${y + 2}`, sa = S.sub.regelSaison ?? jetzt, g = geldRegel(sa);
  const speichere = async (geld, training) => {
    const wert = { geld, training };
    await pruef(sb.from('einstellungen').upsert({ schluessel: 'regeln', wert, geaendert: new Date().toISOString(), geaendert_von: S.ich.id }), 'Gespeichert');
    setzeRegeln(wert); aRegeln();
  };
  aSeite(`<div class="karte"><h3>Beträge</h3><form id="geldForm">
      <label>Saison<select id="regelSaison">${[jetzt, naechste].map(x => `<option ${x === sa ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <div class="zwei"><label>€ je Fehlwurf<input name="fehlwurf" type="number" step="0.01" min="0" max="10" required value="${g.fehlwurf}"></label>
      <label>€ je Kilometer<input name="km" type="number" step="0.01" min="0" max="5" required value="${g.km}"></label></div>
      <label>Fahrgeld zählt ab Spieltag<input name="abSpieltag" type="number" min="1" max="40" required value="${g.abSpieltag}"></label>
      ${sa === jetzt ? '<label class="check"><input type="checkbox" name="folge" checked> Beträge auch für die folgenden Saisons übernehmen</label>' : ''}
      <button class="btn voll">Beträge speichern</button></form>
      <p class="klein">Frühere Saisons bleiben unverändert. ${sa === jetzt ? 'Eine Änderung in der laufenden Saison rechnet alle Beträge dieser Saison neu, auch schon abgehakte.' : `Gilt ab Juli ${y + 1}.`}</p></div>
    <div class="karte"><h3>Training</h3><form id="trainForm">
      <p class="klein fett">Uhrzeiten</p><div class="stunden">${Array.from({ length: 14 }, (_, i) => i + 8).map(h => `<label class="check"><input type="checkbox" name="h" value="${h}" ${UHRZEITEN.includes(h) ? 'checked' : ''}> ${h} Uhr</label>`).join('')}</div>
      <label>Plätze je Uhrzeit<input name="max" type="number" min="1" max="20" required value="${MAX_PRO_UHRZEIT}"></label>
      <button class="btn voll">Training speichern</button></form>
      <p class="klein">Gilt sofort, auch für die laufende Umfrage. Wer schon eingetragen ist, bleibt eingetragen. Die Umfrage schließt am Trainingstag zur letzten Uhrzeit. Feste Plätze zu einer gestrichenen Uhrzeit werden nicht mehr eingetragen.</p></div>`);
  $('#regelSaison').onchange = e => { S.sub.regelSaison = e.target.value; aRegeln(); };
  $('#geldForm').onsubmit = async e => {
    e.preventDefault(); const d = new FormData(e.target), neu = { ab: sa, fehlwurf: +d.get('fehlwurf'), km: +d.get('km'), abSpieltag: +d.get('abSpieltag') };
    if (sa === jetzt && (neu.fehlwurf !== g.fehlwurf || neu.km !== g.km || neu.abSpieltag !== g.abSpieltag) && !confirm(`Die Beträge der laufenden Saison ${sa} werden damit neu berechnet. Speichern?`)) return;
    // Ändert man eine Saison mitten in einem Zeitraum, behält die folgende ihren bisherigen Stand
    const folge = `${+sa.slice(0, 4) + 1}/${+sa.slice(0, 4) + 2}`, l = GELD.filter(x => x.ab !== sa && x.ab !== folge).concat({ ...geldRegel(folge), ab: folge });
    await speichere([...l.map(x => x.ab > sa && (d.get('folge') || sa !== jetzt) ? { ...x, fehlwurf: neu.fehlwurf, km: neu.km } : x), neu].sort((a, b) => a.ab.localeCompare(b.ab)), { zeiten: UHRZEITEN, max: MAX_PRO_UHRZEIT });
  };
  $('#trainForm').onsubmit = async e => {
    e.preventDefault(); const d = new FormData(e.target), zeiten = d.getAll('h').map(Number);
    if (!zeiten.length) return toast('Mindestens eine Uhrzeit auswählen', true);
    await speichere(GELD, { zeiten, max: +d.get('max') });
  };
}

// ----- Hinweisbanner -----
async function aBanner() {
  await ladeEinstellungen();
  const b = S.banner;
  aSeite(`<div class="karte"><form id="bannerForm"><label>Text<input name="text" required maxlength="160" value="${esc(b?.text ?? '')}" placeholder="z. B. Heute kein Training"></label>
      <div class="zwei"><label>Art<select name="art"><option value="info">ℹ️ Hinweis</option><option value="wichtig" ${b?.art === 'wichtig' ? 'selected' : ''}>⚠️ Wichtig</option></select></label>
      <label>Anzeigen bis (optional)<input name="bis" type="datetime-local" value="${lokalInput(b?.bis)}"></label></div>
      <label class="check"><input type="checkbox" name="push"> Zusätzlich als Push an alle</label>
      <button class="btn voll">${b ? 'Aktualisieren' : 'Anzeigen'}</button></form>
      ${b ? `<button class="btn rot voll" id="bannerWeg">Banner entfernen</button>${hinweisAktiv() ? '' : '<p class="klein orangetext">Abgelaufen, wird nicht mehr angezeigt.</p>'}` : ''}
      <p class="klein grau">Erscheint bei allen oben in der App, sobald sie geöffnet wird. Jeder kann den Hinweis für sich ausblenden. Speicherst du ihn neu, erscheint er wieder.</p></div>`);
  const speichere = async (wert, ok) => {
    await pruef(sb.from('einstellungen').upsert({ schluessel: 'banner', wert, geaendert: new Date().toISOString(), geaendert_von: S.ich.id }), ok);
    await ladeEinstellungen(); zeigeHinweis(); aBanner();
  };
  $('#bannerForm').onsubmit = async e => {
    e.preventDefault(); const d = formDaten(e.target), bis = d.bis ? berlinZeit(d.bis) : null;
    if (bis && bis < new Date()) return toast('Das Ablaufdatum liegt in der Vergangenheit', true);
    await speichere({ text: d.text.trim(), art: d.art, bis: bis?.toISOString() ?? null }, 'Banner ist aktiv');
    if (d.push) await sendePush(VEREIN, d.text.trim(), '?tab=news', null, 'news', 'news');
  };
  $('#bannerWeg')?.addEventListener('click', () => speichere({ text: '' }, 'Banner entfernt'));
}

// ----- Treffpunkte und Links -----
async function aOrte() {
  await ladeEinstellungen();
  const o = ORTE;
  aSeite(`<div class="karte"><form id="orteForm"><h3>Treffpunkte</h3>
      <label>Bei Heimspielen<input name="heim" required maxlength="40" value="${esc(o.heim)}"></label>
      <label>Abfahrt bei Auswärtsspielen<input name="auswaerts" required maxlength="40" value="${esc(o.auswaerts)}"></label>
      <p class="klein">Steht beim Spiel, in Push-Nachrichten, im Handy-Kalender und in der Aufstellung als PDF. Kilometer und Fahrzeiten ändern sich dadurch nicht.</p>
      <h3 class="abstand">Links</h3>
      <label>Livestream<input name="stream" type="url" pattern="https://.*" required value="${esc(o.stream)}"></label>
      <label>Vereinsshop<input name="shop" type="url" pattern="https://.*" required value="${esc(o.shop)}"></label>
      <button class="btn voll">Speichern</button></form>
      <button type="button" class="btn zweit voll" id="orteVorgabe">Ursprüngliche Angaben einsetzen</button></div>`);
  const f = $('#orteForm');
  $('#orteVorgabe').onclick = () => { for (const k in ORTE_VORGABE) f.elements[k].value = ORTE_VORGABE[k]; toast('Eingesetzt, bitte noch speichern'); };
  f.onsubmit = async e => {
    e.preventDefault(); const wert = Object.fromEntries(Object.entries(formDaten(f)).map(([k, v]) => [k, v.trim()]));
    if (Object.values(wert).some(v => !v) || !/^https:\/\//.test(wert.stream) || !/^https:\/\//.test(wert.shop)) return toast('Bitte alle Felder ausfüllen, Links beginnen mit https://', true);
    await pruef(sb.from('einstellungen').upsert({ schluessel: 'orte', wert, geaendert: new Date().toISOString(), geaendert_von: S.ich.id }), 'Gespeichert');
    setzeOrte(wert); aOrte();
  };
}

// ----- Sicherung zurückspielen -----
const BEREICHE = { aufstellung: 'Aufstellungen', spielplan: 'Spielplan mit Aufstellungen, Fahrern, Mitfahrten und Tipps', fahrten: 'Fahrer', kasse: 'Kasse (Bezahlt-Haken)', berichte: 'Spielberichte und Ergebnisse', tabellen: 'Ligatabellen',
  trainingserg: 'Trainingsergebnisse', termine: 'Vereinstermine mit Antworten', einsaetze: 'Arbeitseinsätze', news: 'Nachrichten und Abstimmungen', aufgaben: 'Aufgaben und Material' };
async function aZurueck() {
  const id = S.sub.sicherung; if (!id) return aGeh('sicherung');
  const [[si], v, { spiele }] = await Promise.all([pruef(sb.from('sicherungen').select('am').eq('id', id)), pruef(sb.rpc('sicherung_vergleich', { p_id: id })), ladeSpiele()]);
  const nm = x => x ? name(person(x)) : '', sp = (x, alt) => { const y = spiele.find(q => q.id === x) ?? alt; return y ? `${MANNSCHAFTEN[y.mannschaft]}, Spieltag ${y.spieltag}` : 'gelöschtes Spiel'; };
  const zeile = ({ t, s, z }) => `${s === 'fehlt' ? '＋' : '✎'} ` + esc({ spiele: () => `Spiel ${sp(0, z)} (${z.gegner})`, aufstellung: () => `${sp(z.spiel_id)}: ${z.position === 7 ? 'Ersatz' : `Pos. ${z.position}`} ${nm(z.profile_id)}`, fahrten: () => `Fahrer ${nm(z.profile_id)}, ${sp(z.spiel_id)}`,
    kasse_status: () => `${z.name}, ${z.saison}, ${z.art === 'fehlwurf' ? 'Fehlwurf-Geld' : 'Fahrgeld'}`, spielberichte: () => `Spielbericht ${sp(0, z)} (${z.gegner})`, ergebnisse: () => `Ergebnis ${z.name}: ${z.ges}`,
    training_ergebnisse: () => `${nm(z.profile_id)}, ${kurzDatum(z.datum)}: ${z.ges}`, liga_tabellen: () => `${z.liga}, Spieltag ${z.spieltag}` }[t]?.() ?? `${z.titel ?? z.name ?? z.frage ?? nm(z.profile_id) ?? ''}`.trim()) ;
  const mit = v.filter(b => b.fehlt || b.anders);
  aSeite(`<div class="karte"><p>Sicherung vom <strong>${si ? aZeit(si.am) : '?'} Uhr</strong></p><p class="klein">Vergleich mit dem jetzigen Stand. ＋ fehlt heute, ✎ ist heute anders. Auch bewusst Gelöschtes oder Geändertes erscheint hier. Neuere Einträge bleiben immer erhalten, und vor dem Zurückspielen sichert die App den jetzigen Stand.</p></div>
    ${mit.map(b => `<details class="karte"><summary>${BEREICHE[b.bereich]} <span class="badge orange">${[b.fehlt ? `${b.fehlt} ＋` : '', b.anders ? `${b.anders} ✎` : ''].filter(Boolean).join(' · ')}</span></summary>
      <ul class="zurliste">${b.beispiele.slice(0, 30).map(x => `<li>${zeile(x)}</li>`).join('')}${b.fehlt + b.anders > Math.min(30, b.beispiele.length) ? '<li>…</li>' : ''}</ul>
      <div class="knopfzeile">${b.fehlt ? `<button class="btn klein" data-zurb="${b.bereich}">${b.fehlt} fehlende zurückholen</button>` : ''}${b.anders ? `<button class="btn zweit klein" data-zurb="${b.bereich}" data-auch="1">Alles auf diesen Stand</button>` : ''}</div></details>`).join('') || '<div class="karte"><p>Alles aus dieser Sicherung ist unverändert vorhanden.</p></div>'}
    <p class="ab fussz">Mitglieder, Absagen mit Gründen, Trainingsumfrage und Spielorte lassen sich hier nicht zurückspielen; sie stehen in der Excel-Datei.</p>`);
  document.querySelectorAll('[data-zurb]').forEach(k => k.onclick = async () => {
    const b = mit.find(x => x.bereich === k.dataset.zurb), auch = !!k.dataset.auch;
    if (!confirm(`${BEREICHE[b.bereich]}: ${b.fehlt} fehlende Einträge wiederherstellen${auch ? ` und ${b.anders} geänderte auf den Stand der Sicherung zurücksetzen` : ''}?`)) return;
    document.querySelectorAll('[data-zurb]').forEach(x => { x.disabled = true; });
    const { data, error } = await sb.rpc('sicherung_zurueck', { p_id: id, p_bereich: b.bereich, p_auch_geaendert: auch });
    if (error) toast(error.message, true); else { zwischenWeg(); toast(`${data.neu} wiederhergestellt${auch ? `, ${data.geaendert} zurückgesetzt` : ''}${data.uebersprungen ? `, ${data.uebersprungen} übersprungen` : ''}`); }
    await aZurueck().catch(() => aGeh('sicherung'));   // älteste Sicherung kann inzwischen weggefallen sein
  });
}

async function verwaltung() {
  const orte = await pruef(sb.from('spielorte').select('*').order('name'));
  const fehler = S.ich.admin ? [] : await ladeFehler();
  zeigeFuer('profil')(`${pKopf('verwaltung')}
    <details class="karte"><summary>Spielorte (${orte.length})</summary>
      <input type="search" id="ortSuche" placeholder="Spielort suchen (Name oder Ort) …">
      ${orte.map(o => `<form class="ortForm" data-ort="${o.id}" data-such="${esc((o.name + ' ' + o.adresse).toLowerCase())}"><strong>${esc(o.name)}</strong>
        <input name="adresse" value="${esc(o.adresse)}">
        <input name="telefon" type="tel" placeholder="Telefon" value="${esc(o.telefon ?? '')}">
        <div class="zwei"><label>km einfach<input name="km" type="number" step="0.1" value="${o.km_einfach}"></label>
        <label>Min. einfach<input name="min" type="number" value="${o.minuten_einfach}"></label></div>
        <button class="btn klein zweit">Speichern</button></form>`).join('')}
      <form id="neuOrt"><strong>Neuer Spielort</strong><input name="name" placeholder="Name" required><input name="adresse" placeholder="Adresse"><input name="telefon" type="tel" placeholder="Telefon">
        <div class="zwei"><input name="km" type="number" step="0.1" placeholder="km einfach"><input name="min" type="number" placeholder="Min. einfach"></div>
        <button class="btn klein">Anlegen</button></form></details>
    ${sportleitung() ? `<details class="karte" id="spielplanBox"><summary>Spielplan importieren</summary>
      <p class="klein">Eine Zeile pro Spiel, getrennt mit Semikolon oder Tab (direkt aus Excel kopierbar):<br>
      <code>Spieltag;Datum;Uhrzeit;Mannschaft;Heim/Auswärts;Gegner;Spielort</code><br>
      Mannschaft als 1, 2, 3 oder „Männer 1“, „Mixed 1“, „Mixed 2“. Spielort genau wie in der Spielort-Liste, bei Heimspielen leer lassen.</p>
      <p class="klein">Steht ein Spiel schon im Plan (gleiche Saison, Mannschaft und Spieltag), wird es geändert statt doppelt angelegt. Aufstellungen, Fahrer und Tipps bleiben. Es wird nichts gelöscht.</p>
      <textarea id="csv" rows="6" placeholder="8;12.12.2026;15:30;1;Auswärts;SG Lahr 1;Ninepin Kegelcenter Lahr"></textarea>
      <div class="knopfzeile"><button class="btn" id="csvImport">Importieren</button></div></details>` : ''}
    ${S.ich.admin ? '' : fehlerHtml(fehler) + sicherungHtml()}
    <div class="karte"><h3>Bericht für die Generalversammlung</h3>
      <p class="klein">PDF mit allem Wichtigen einer Saison: Bilanz und Tabellenplatz jeder Mannschaft, Schnittliste, Bestleistungen, die Fleißigsten im Training und in den Spielen, Arbeitseinsätze, Kasse, Tippspiel und Jubilare.</p>
      <label>Saison<select id="jhvSaison">${[0, 1, 2].map(i => saisonVon(new Date(Date.now() - i * 365 * 864e5))).map(x => `<option ${x === S.sub.jhvSaison ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      ${pdfKnopf('jhvPdf')}</div>
    <p class="ab fussz">Mitglieder freigeben und bearbeiten: Vorstand → Mitglieder und Ämter.${S.ich.admin ? ' Push, Fehlerprotokoll und Datensicherung: Vorstand → Admin.' : ''}</p>`);
  bindePdf('jhvPdf', () => jhvBericht($('#jhvSaison').value));
  if (S.sub.springe) { const d = $(S.sub.springe); if (d?.tagName === 'DETAILS') d.open = true; springe(); }   // Sprung aus dem Saisonwechsel
  document.querySelectorAll('.ortForm').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const d = formDaten(f);
    await pruef(sb.from('spielorte').update({ adresse: d.adresse, telefon: (d.telefon ?? '').trim(), km_einfach: +d.km || 0, minuten_einfach: +d.min || 0 }).eq('id', +f.dataset.ort), 'Gespeichert');
  });
  const ortSuche = $('#ortSuche');
  if (ortSuche) ortSuche.oninput = () => {
    const q = ortSuche.value.trim().toLowerCase();
    document.querySelectorAll('.ortForm').forEach(f => f.classList.toggle('versteckt', !!q && !f.dataset.such.includes(q)));
  };
  $('#neuOrt').onsubmit = async e => {
    e.preventDefault(); const d = formDaten(e.target);
    await pruef(sb.from('spielorte').insert({ name: d.name.trim(), adresse: d.adresse, telefon: (d.telefon ?? '').trim(), km_einfach: +d.km || 0, minuten_einfach: +d.min || 0 }), 'Angelegt'); verwaltung();
  };
  if (!S.ich.admin) { bindeFehler(verwaltung); bindeSicherung(); }
  if ($('#csvImport')) $('#csvImport').onclick = async () => {
    const orte = await pruef(sb.from('spielorte').select('*'));
    const { zeilen, fehler } = parseSpielplanCsv($('#csv').value, orte);
    if (fehler.length) return alert('Bitte korrigieren:\n' + fehler.join('\n'));
    if (!zeilen.length) return toast('Keine Zeilen gefunden', true);
    const { neu, anders, gleich } = importAbgleich(zeilen, await alleZeilen(() => sb.from('spiele').select('*').order('id')));
    const zahl = n => `${n} ${n === 1 ? 'Spiel' : 'Spiele'}`;
    if (!neu.length && !anders.length) return toast('Alle Spiele stehen schon genau so im Plan');
    if (!confirm(`${[neu.length && `${zahl(neu.length)} neu anlegen`, anders.length && `${zahl(anders.length)} ändern`, gleich && `${gleich} unverändert lassen`].filter(Boolean).join(', ')}?${anders.length ? '\n\nGeändert:\n' + anders.map(x => `${MANNSCHAFTEN[x.mannschaft]}, Spieltag ${x.spieltag}: ${x.was.join(', ')}`).join('\n') : ''}`)) return;
    // Bricht das Netz ab, genügt es, denselben Text noch einmal zu importieren
    if (neu.length) await pruef(sb.from('spiele').insert(neu));
    for (const { id, werte } of anders) await pruef(sb.from('spiele').update(werte).eq('id', id));
    zwischenWeg('spiele'); toast(`${neu.length} angelegt, ${anders.length} geändert`, 'ok');
    $('#csv').value = '';
  };
}

symboleAn();
start();
