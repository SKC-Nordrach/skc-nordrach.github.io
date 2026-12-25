// Südbadischer Pokal: bis zu vier Mannschaften gleichzeitig, je vier Spieler. Der Zwischenstand kommt vom Programm am Streaming-PC (Tabelle pokalspiele).
// Getrennt von den Ligaspielen: Nichts davon zählt für Schnitt, Einsätze oder Festspielen.
// Reine Rechen- und Textfunktionen. Zahlen und Namen kommen von außen und werden hier geprüft und maskiert.
import { gegnerLogo, symbol } from './design.js?v=174';
import { marke, wuerfeHtml } from './liveticker.js?v=174';
const maske = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const zahl = (x, max) => Number.isInteger(x) && x >= 0 && x <= max ? x : null;
const text = x => String(x ?? '').slice(0, 40).trim();
const summe = l => l.reduce((a, b) => a + b, 0);
const STD = 3600e3;
export const NORDRACH = /nordrach/i;
const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

// Pokalspiele, für die gerade ein Zwischenstand kommen kann (dieselben Grenzen wie in der Datenbank)
export const pokalImFenster = (l, jetzt = Date.now()) => l.filter(p => { const seit = jetzt - new Date(p.anpfiff); return seit >= -3 * STD && seit <= 12 * STD; });

// ----- Unsere Mannschaften und die Gegner -----
// Zwei Nordracher Mannschaften können gemeldet sein. Jede hat ihr eigenes Pokalspiel, beide zusammen treffen erst im Finale aufeinander.
const nummern = p => Array.isArray(p?.mannschaften) && p.mannschaften.length ? p.mannschaften.map(Number) : [1];
export const teamText = p => `Pokal-Mannschaft ${nummern(p).join(' und ')}`;
export const rundeText = p => String(p?.runde ?? '').replace(/^\s*pokal[\s,:]*/i, '').trim();
// Eingetragene Gegner mit Liga; ist nichts eingetragen, die Namen vom Streaming-PC
export function gegnerVon(p) {
  const l = (Array.isArray(p?.gegner) ? p.gegner : []).slice(0, 3).map(g => ({ name: text(g?.n), liga: text(g?.l) })).filter(g => g.name);
  return l.length || !Array.isArray(p?.stand?.vereine) ? l : p.stand.vereine.slice(0, 4).map(v => ({ name: text(v?.n), liga: '' })).filter(g => g.name && !NORDRACH.test(g.name));
}
// Mannschaftsname zum Vergleichen: Groß- und Kleinschreibung, Leerzeichen und das X der Mixed-Mannschaften zählen nicht
const schluessel = n => String(n).toLowerCase().replace(/[^a-z0-9äöüß]/g, '').replace(/x(?=\d$)/, '');
// Ligatabellen der App -> [{ name, liga }] aller fremden Mannschaften
export const ligaMannschaften = tabellen => { const m = new Map(); for (const t of tabellen) for (const z of t.tabelle ?? []) if (z?.team && !NORDRACH.test(z.team)) m.set(`${z.team}|${t.liga}`, { name: z.team, liga: t.liga }); return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')); };
// Liga einer Mannschaft, wenn sie eindeutig ist
export function ligaVon(name, mannschaften) {
  const genau = mannschaften.filter(x => x.name === name), l = new Set((genau.length ? genau : mannschaften.filter(x => schluessel(x.name) === schluessel(name))).map(x => x.liga));
  return l.size === 1 ? [...l][0] : '';
}

// Rang: Punkte, dann Kegel, dann das schlechteste Einzelergebnis (das höhere ist besser), dann das nächste
function vergleiche(a, b) {
  if (a.p !== b.p || a.k !== b.k) return b.p - a.p || b.k - a.k;
  const [x, y] = [a, b].map(v => v.spieler.filter(s => s.lage !== 'offen').map(s => s.k).sort((m, n) => m - n));
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return y[i] - x[i];
  return 0;
}

// Zeile der Tabelle pokalspiele lesen; null, wenn noch nichts gespielt ist
export function liesPokal(zeile, jetzt = Date.now()) {
  const r = zeile?.stand, am = new Date(zeile?.aktualisiert ?? NaN).getTime();
  if (!r || !Array.isArray(r.vereine) || !(am > 0)) return null;
  const ligen = new Map(gegnerVon(zeile).map(g => [schluessel(g.name), g.liga]));
  const vereine = r.vereine.slice(0, 4).map(v => {
    const spieler = (Array.isArray(v?.s) ? v.s : []).slice(0, 4).map((s, i) => {
      const lage = ['jetzt', 'fertig'].includes(s?.z) ? s.z : 'offen';
      const saetze = Array.from({ length: 4 }, (_, n) => { const x = Array.isArray(s?.sa) && Array.isArray(s.sa[n]) ? s.sa[n] : []; return { k: zahl(x[0], 270), p: zahl(x[1], 4) }; });
      return { name: text(s?.n) || `Spieler ${i + 1}`, lage, saetze, k: summe(saetze.map(x => x.k ?? 0)), p: summe(saetze.map(x => x.p ?? 0)),
        wuerfe: lage === 'jetzt' && Array.isArray(s.wf) ? s.wf.slice(0, 30).map(k => zahl(k, 9)) : [], raus: Array.isArray(s?.wr) ? s.wr : [] };
    });
    return { name: text(v?.n) || 'Mannschaft', liga: ligen.get(schluessel(text(v?.n))) ?? '', spieler, k: summe(spieler.map(s => s.k)), p: summe(spieler.map(s => s.p)) };
  });
  const alle = vereine.flatMap(v => v.spieler);
  if (!alle.some(s => s.saetze.some(x => x.k != null))) return null;
  const rang = [...vereine].sort(vergleiche);
  rang.forEach((v, i) => { v.platz = i && !vergleiche(rang[i - 1], v) ? rang[i - 1].platz : i + 1; });
  const ende = r.ende === true, durchgang = Math.min(4, Math.max(1, zahl(r.durchgang, 4) ?? 1));
  // Satz, in dem gerade gespielt wird: der erste ohne Punkte im laufenden Durchgang
  const jetztSpielen = rang.map(v => v.spieler[durchgang - 1]).filter(s => s?.lage === 'jetzt');
  const satz = 1 + Math.min(3, ...jetztSpielen.map(s => { const i = s.saetze.findIndex(x => x.p == null); return i < 0 ? 3 : i; }));
  return { rang, durchgang, satz: jetztSpielen.length ? satz : null, wertung: alle.some(s => s.p > 0), ende, live: !ende && jetzt - am < 5 * 60e3, am };
}

const alleWir = t => t.rang.filter(v => NORDRACH.test(v.name)), wirVon = t => alleWir(t)[0];   // im Finale können es zwei sein, die bessere zuerst
export const platzText = t => { const wir = t.wertung ? alleWir(t) : []; return wir.length ? `Platz ${wir.map(v => v.platz).join(' und ')}` : 'Pokal'; };
export const punkteKegel = t => { const wir = alleWir(t); return wir.length > 1 ? `${wir.map(v => v.p).join(' und ')} Punkte` : wir.length ? `${mehrzahl(wir[0].p, 'Punkt', 'Punkte')}, ${wir[0].k} Kegel` : ''; };
// „4 Punkte vor KSC Marlen 1“; der Vergleich geht auf den Zweiten, wenn wir vorn sind, sonst auf den Ersten
export function pokalAbstand(t) {
  const wir = wirVon(t); if (!wir || !t.wertung || t.rang.length < 2) return '';
  const vorn = t.rang[0] === wir, er = vorn ? t.rang[1] : t.rang[0], p = Math.abs(wir.p - er.p), k = Math.abs(wir.k - er.k);
  return p || k ? `${p ? mehrzahl(p, 'Punkt', 'Punkte') : `${k} Kegel`} ${vorn ? 'vor' : 'hinter'} ${maske(er.name)}` : `gleichauf mit ${maske(er.name)}`;
}

const logo = n => { const l = NORDRACH.test(n) ? 'icons/icon-192.png' : gegnerLogo(n); return l ? `<img class="wappen ${NORDRACH.test(n) ? 'rund' : ''}" src="${l}" alt="" width="34" height="34">` : '<span></span>'; };
const vereinsname = n => maske(n).replace(/ (X?\d)$/, '&nbsp;$1').replace(/([a-zäöü]{7})(bach|burg|dorf|heim|kirnach|weier|hofen|ingen|stadt)(?=&|$)/gi, '$1&shy;$2').replace(/\b(Unter|Ober)(?=[a-zäöü]{5})/g, '$1&shy;');
const liganame = l => maske(l).replace(/([a-zäöü]{4})(klasse|liga)\b/g, '$1&shy;$2');
// Die drei Gegner nebeneinander: Logo, Name, Liga
export const gegnerHtml = p => { const l = gegnerVon(p); return l.length ? `<div class="pk3">${l.map(g => { const b = gegnerLogo(g.name); return `<div><span class="pkl">${b ? `<img src="${b}" alt="" width="36" height="36">` : symbol('leute')}</span><b>${vereinsname(g.name)}</b>${g.liga ? `<small>${liganame(g.liga)}</small>` : ''}</div>`; }).join('')}</div>` : ''; };
export const rangHtml = t => t.rang.map((v, i) => `<div class="pkz ${NORDRACH.test(v.name) ? 'wir' : ''}"><span class="pkp">${t.wertung ? v.platz : '–'}</span>${logo(v.name)}<b>${vereinsname(v.name)}${v.liga ? `<small>${liganame(v.liga)}</small>` : ''}</b><span class="pkk">${v.k}</span><span class="pkp">${v.p}</span></div>${
  i === 1 && t.rang.length > 2 ? '<p class="pkweiter">bis hier in der nächsten Runde</p>' : ''}`).join('');

const satzHtml = s => s.saetze.map(x => `<span class="${x.p === 4 ? 'best' : ''}">${x.k == null ? '' : x.p == null ? `<u>${x.k}</u>` : `${x.k} <small>(${x.p})</small>`}</span>`).join('');
const spielerHtml = (v, s) => `<div class="pks ${s.lage === 'jetzt' ? 'dran' : ''}"><span class="t"><b>${maske(s.name)}</b><small>${vereinsname(v.name)}</small></span>${s.lage === 'offen' ? '' : `<span class="pkp">${s.k}</span><span class="pkp">${s.p}<small> P.</small></span>
  <div class="pksa" aria-label="Sätze, in Klammern die Punkte">${satzHtml(s)}</div>${wuerfeHtml(s.wuerfe, s.raus)}`}</div>`;
// Wer gerade spielt, darunter die anderen Durchgänge zum Antippen; offen: Nummern der aufgeklappten Durchgänge
export function durchgaengeHtml(t, offen = []) {
  const n = Math.max(...t.rang.map(v => v.spieler.length)), zeilen = d => t.rang.filter(v => v.spieler[d - 1]).map(v => spielerHtml(v, v.spieler[d - 1])).join('');
  const lage = d => t.rang.map(v => v.spieler[d - 1]?.lage).find(x => x && x !== 'offen') ?? 'offen';
  const alle = Array.from({ length: n }, (_, i) => i + 1), jetzt = alle.filter(d => lage(d) === 'jetzt');
  const klapp = (d, wort) => `<details class="klappz" data-dg="${d}" ${offen.includes(d) ? 'open' : ''}><summary>Durchgang ${d}, ${wort}</summary>${zeilen(d)}</details>`;
  return jetzt.map(d => `<div class="dgk"><span>Spielen gerade</span><span>Durchgang ${d}${t.satz ? `, Satz ${t.satz}` : ''}</span></div>${zeilen(d)}`).join('')
    + alle.filter(d => lage(d) === 'fertig').reverse().map(d => klapp(d, 'fertig')).join('') + alle.filter(d => lage(d) === 'offen').map(d => klapp(d, 'kommt noch')).join('');
}
export const pokalKopfHtml = (t, uhr, p) => `<p class="ue">${marke(t)} ${teamText(p)}, Stand ${uhr} Uhr</p><h1 style="--n:13">${platzText(t)}</h1><p class="z1">${punkteKegel(t)}</p><p class="z2">${pokalAbstand(t)}</p>`;

// ----- Wertung -----
// Ein Satz: der Beste bekommt 4 Punkte, dann 3, 2, 1; bei gleicher Kegelzahl gleich viele. Bei drei Mannschaften entfällt der eine Punkt.
export const satzPunkte = kegel => kegel.map(k => 4 - kegel.filter(x => x > k).length);

// ----- Probe-Pokal: ausgedachte Zahlen, läuft nur auf diesem Handy -----
const PROBE = { 1: [['SKC Nordrach 1', '', ['Max Muster', 'Anna Schmid', 'Jonas Becker', 'Petra Huber']], ['KSC Önsbach 2', 'Landesliga Männer', ['Tom Maurer', 'Eva Steiner', 'Paul Kraus', 'Ines Vogt']],
  ['SKV Bonndorf 1', 'Landesliga Männer', ['Uwe Arndt', 'Rolf Busch', 'Kai Lang', 'Nina Roth']], ['SKC Unterharmersbach 1', 'Bezirksklasse B', ['Jan Ernst', 'Lea Frank', 'Olaf Haas', 'Mia Kern']]],
2: [['SKC Nordrach 2', '', ['Lukas Beispiel', 'Marie Probst', 'Finn Walter', 'Sonja Beck']], ['GSV Freiburg 1', 'Bezirksklasse 4er', ['Ralf Zimmer', 'Ute Singer', 'Dirk Horn', 'Elke Baum']],
  ['SKC BW Ödsbach 2', 'Bezirksklasse 4er', ['Bernd Stein', 'Heike Wolf', 'Timo Graf', 'Silke Kurz']], ['KSC Wehr-Öflingen 1', 'Bezirksklasse B', ['Udo Winter', 'Karin Sommer', 'Nils Berg', 'Anja Feld']]] };
export function neueProbe(team = 1, zufall = Math.random) {
  const PROBEN = PROBE[team], beginn = new Date().toISOString();
  const kegel = PROBEN.map(() => Array.from({ length: 4 }, () => [])), punkte = PROBEN.map(() => Array.from({ length: 4 }, () => []));   // [Verein][Spieler][Satz]
  let d = 0, s = 0, wurf = 0, stehen = [9, 9, 9, 9], wuerfe = [], raus = [];
  const aus = l => l[Math.floor(zufall() * l.length)];
  const p = {
    ende: false,
    // Ein Wurf auf jeder Bahn
    weiter() {
      if (p.ende) return;
      if (wurf === 30) { wurf = 0; wuerfe = []; raus = []; if (++s === 4) { s = 0; d++; } }
      wurf++;
      const voll = wurf <= 15;
      for (let t = 0; t < 4; t++) {
        if (voll || wurf === 16 || !stehen[t]) stehen[t] = 9;
        const k = Math.min(stehen[t], aus(voll ? [5, 6, 6, 7, 7, 8, 8, 9] : [0, 1, 2, 3, 3, 4, 5, 6]));
        stehen[t] -= k; kegel[t][d][s] = (kegel[t][d][s] ?? 0) + k;
        if (!t) { wuerfe.push(k); if (!voll && !stehen[t]) raus.push(wurf); }
      }
      if (wurf === 30) satzPunkte(kegel.map(v => v[d][s])).forEach((x, t) => { punkte[t][d][s] = x; });
      p.ende = d === 3 && s === 3 && wurf === 30;
    },
    // Bis zum Ende des Durchgangs, der gerade läuft
    durchgangEnde() { do p.weiter(); while (!p.ende && !(s === 3 && wurf === 30)); },
    // Dieselbe Form, in der auch der Streaming-PC meldet
    zeile: () => ({ id: `probe${team}`, runde: 'Probe', ort: '', anpfiff: beginn, mannschaften: [team], gegner: PROBEN.slice(1).map(([n, l]) => ({ n, l })), test: true, aktualisiert: new Date().toISOString(), stand: { v: 1, durchgang: d + 1, ende: p.ende, vereine: PROBEN.map(([n, , leute], t) => ({ n, s: leute.map((name, i) => ({
      n: name, z: i < d || p.ende ? 'fertig' : i === d ? 'jetzt' : 'offen', sa: Array.from({ length: 4 }, (_, x) => [kegel[t][i][x] ?? null, punkte[t][i][x] ?? null]), ...(!t && i === d && !p.ende ? { wf: wuerfe, wr: raus } : {}) })) })) } }),
  };
  return p;
}
