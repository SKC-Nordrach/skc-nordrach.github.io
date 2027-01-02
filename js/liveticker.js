// Liveticker der Heimspiele: Zwischenstand von den Anzeigetafeln, gemeldet vom Programm am Streaming-PC (Tabelle liveticker).
// Reine Rechen- und Textfunktionen, damit sie testbar bleiben. Zahlen und Namen kommen von außen und werden hier geprüft und maskiert.
const maske = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const zahl = (x, max = 99999) => typeof x === 'number' && x >= 0 && x <= max ? x : null;
const komma = x => String(x).replace('.', ',');
const STD = 3600e3;
// Tempo der Kugel, per Kamera gemessen: kmh ist der Durchschnitt, letzter der letzte Wurf (nur im Training)
export const TOLERANZ = { wurf: 1, schnitt: '0,5' };
const kmh = x => { const v = zahl(x, 99); return v ? v : null; };
export const kmhText = (schnitt, letzter) => schnitt ? `Ø ${schnitt.toFixed(1).replace('.', ',')} km/h${letzter ? `, letzter Wurf ${Math.round(letzter)}` : ''}` : '';

// Heimspiele, für die gerade ein Zwischenstand da sein kann (dieselben Grenzen wie in der Datenbank)
export const imFenster = (spiele, jetzt = Date.now()) => spiele.filter(s => s.heim && s.anpfiff && Math.abs(jetzt - new Date(s.anpfiff) - 4.5 * STD) <= 7.5 * STD);

// Spiele, für die ein Zwischenstand in der Tabelle stehen kann: Heimspiele vom Streaming-PC, Auswärtsspiele von Hand gemeldet (auswaerts_melden)
export const tickerFenster = (spiele, jetzt = Date.now()) => spiele.filter(s => s.anpfiff && Math.abs(jetzt - new Date(s.anpfiff) - 4.5 * STD) <= 7.5 * STD);
// Von Hand melden geht ab einer Stunde vor bis zwölf Stunden nach dem Anpfiff eines Auswärtsspiels (dieselben Grenzen wie in der Datenbank)
export const meldeFenster = (s, jetzt = Date.now()) => { const seit = jetzt - new Date(s.anpfiff); return !!(!s.heim && s.anpfiff) && seit >= -STD && seit <= 12 * STD; };
// Durchgänge eines von Hand gemeldeten Spiels: je zwei Paare. fertig: Nummern der gemeldeten Durchgänge
export const handDurchgaenge = t => { const n = Math.ceil((t?.paare.length ?? 0) / 2); return { zahl: n, fertig: Array.from({ length: n }, (_, d) => d + 1).filter(d => t.paare.slice((d - 1) * 2, d * 2).every(p => p.lage === 'fertig')) }; };

// Der Stream ist von einer halben Stunde vor bis vier Stunden nach dem Anpfiff eines Heimspiels zu erwarten
export const imStream = (s, jetzt = Date.now()) => { const seit = jetzt - new Date(s.anpfiff); return !!(s.heim && s.anpfiff) && seit >= -.5 * STD && seit <= 4 * STD; };

// Zeile der Tabelle liveticker lesen; null, wenn es nichts zu zeigen gibt
export function liesTicker(zeile, jetzt = Date.now()) {
  const r = zeile?.stand, am = new Date(zeile?.aktualisiert ?? NaN).getTime();
  if (!r || !Array.isArray(r.paare) || !Array.isArray(r.holz) || !(jetzt - am < 12 * STD)) return null;
  const holz = [zahl(r.holz[0]), zahl(r.holz[1])];
  const seite = x => ({ name: String(x?.n ?? '').slice(0, 40).trim(), holz: zahl(x?.k), wurf: zahl(x?.w, 120) ?? 0, saetze: zahl(x?.sp, 4) ?? 0, kmh: kmh(x?.kmh) });
  // Einzelne Würfe des laufenden Satzes, nur eigene Spieler und erst ab der Programmfassung vom 25.12.2026; null: nicht gesehen
  const wuerfe = p => p?.z === 'jetzt' && Array.isArray(p.h?.wf) ? p.h.wf.slice(0, 30).map(k => Number.isInteger(k) ? zahl(k, 9) : null) : [];
  const raus = p => Array.isArray(p?.h?.wr) ? p.h.wr : [];   // Nummern der Würfe, die im Abräumen ein Bild geräumt haben
  // Von Hand gemeldet (Auswärtsspiel): keine Sätze, dafür je Paar der Mannschaftspunkt aus unserer Sicht (1, 0.5 oder 0)
  const hand = r.hand === true, mp = p => hand && [0, .5, 1].includes(p?.mp) ? p.mp : null;
  const paare = r.paare.slice(0, 6).map(p => ({ wir: { ...seite(p?.h), wuerfe: wuerfe(p), raus: raus(p) }, sie: seite(p?.g), lage: ['jetzt', 'fertig'].includes(p?.z) ? p.z : 'offen', mp: mp(p) }));
  if (holz.includes(null) || !paare.some(p => p.lage !== 'offen')) return null;
  const punkte = Array.isArray(r.punkte) && r.punkte.length === 2 && r.punkte.every(p => zahl(p, 8) != null) ? r.punkte : null;
  const ende = r.ende === true;
  return { holz, punkte, paare, ende, live: !ende && !hand && jetzt - am < 5 * 60e3, am, hand, von: hand && typeof r.von === 'string' ? r.von : null };
}

// Zeile der Tabelle liveticker mit den in der App gewählten Namen. Steht am PC ein Name, gilt der; person(id) liefert { vorname, nachname }
export function mitNamen(zeile, person) {
  const paare = zeile?.stand?.paare;
  if (!Array.isArray(paare)) return zeile;
  return { ...zeile, stand: { ...zeile.stand, paare: paare.map((p, i) => {
    const wahl = zeile.namen?.[i], wer = !p?.h?.n && wahl && person(wahl.p);
    return wer ? { ...p, h: { ...p.h, n: `${wer.nachname}, ${wer.vorname}`, profil: wahl.p, von: wahl.v } } : p;
  }) } };
}
// Bahnen der eigenen Spieler in den vier Sätzen, erster und zweiter Starter (DKBC-Sportordnung Teil B, 2.4 e); b: Bahn laut PC
const BAHNEN = [[1, 2, 4, 3], [3, 4, 2, 1]];
// Volle, Restzeit des Satzes in Minuten und geschätztes Ende, so weit der PC sie nennt (ab dem Programm mit gelesener Restzeit)
// live: Der PC nennt Werte; volle ist dann null, wenn ihm Würfe rund um den Wechsel zum Abräumen fehlen
const werte = x => ({ live: ['v', 'rz', 'e'].some(f => f in (x ?? {})), volle: zahl(x?.v), rest: zahl(x?.rz, 120), ende: zahl(x?.e, 1e11), kmh: kmh(x?.kmh), letzter: kmh(x?.kmh1) });
// Karte „Wer spielt gerade?“: wer noch einen Namen bekommen kann (spielt gerade, oder ist fertig und hat keinen), und alle mit Live-Werten
export function plaetze(zeile, jetzt = Date.now()) {
  const t = liesTicker(zeile, jetzt);
  return (t?.paare ?? []).map((p, platz) => { const h = zeile.stand.paare[platz].h ?? {}, w = p.wir.wurf;
    return { platz, name: p.wir.name, holz: p.wir.holz ?? 0, profil: h.profil ?? null, von: h.von ?? null, jetzt: p.lage === 'jetzt', lage: p.lage, ...werte(h),
      wo: p.lage === 'fertig' ? `Fertig, ${w} Wurf` : [`Bahn ${zahl(h.b, 4) || BAHNEN[platz % 2][Math.min(3, Math.max(0, Math.ceil(w / 30) - 1))]}`, satzText(w)].filter(Boolean).join(', ') }; })
    .filter(p => p.lage === 'jetzt' && (!p.name || p.profil || p.live) || p.lage === 'fertig' && !p.name);
}

// Zeile der Tabelle training_live: wer beim Training gerade auf den Bahnen steht, mit denselben Feldern wie plaetze(); null, wenn nichts läuft
export function liesTraining(zeile, person, jetzt = Date.now()) {
  const l = zeile?.stand?.bahnen, am = new Date(zeile?.aktualisiert ?? NaN).getTime();
  if (!Array.isArray(l) || !(jetzt - am < STD)) return null;
  const bahnen = l.slice(0, 4).filter(b => Number.isInteger(b?.i) && zahl(b.b, 4) && zahl(b.k) != null).map(b => {
    const wahl = zeile.namen?.[b.i], amPc = String(b.n ?? '').slice(0, 40).trim(), wer = !amPc && wahl && person(wahl.p), w = zahl(b.w, 120) ?? 0;
    return { platz: b.i, name: amPc || (wer ? `${wer.nachname}, ${wer.vorname}` : ''), holz: b.k, profil: wer ? wahl.p : null, von: wer ? wahl.v : null, jetzt: true, lage: 'jetzt', ...werte(b),
      wo: `Bahn ${b.b}, ${w === 120 ? 'fertig' : satzText(w)}` };
  });
  return bahnen.length ? { bahnen, am, live: jetzt - am < 5 * 60e3, id: String(zeile.stand.id ?? '') } : null;
}
// Volle, Abräumen und Gesamt nebeneinander, darunter Restzeit und Ende; uhr(ms) schreibt die Uhrzeit
export function werteHtml(p, uhr) {
  if (p.volle == null && !p.live) return '';
  const feld = (wert, wort) => `<div><small>${wort}</small><b>${wert}</b></div>`;
  const zeit = [p.rest == null ? '' : `Noch ${p.rest < 10 ? 'unter 1' : Math.round(p.rest / 10)} Min. im Satz`, p.ende ? `fertig gegen ${uhr(p.ende * 1000)} Uhr` : ''].filter(Boolean).join(', ');
  return `<div class="wlive">${feld(p.volle ?? '–', 'Volle')}${feld(p.volle == null ? '–' : Math.max(0, p.holz - p.volle), 'Abräumen')}${feld(p.holz, 'Gesamt')}</div>${zeit ? `<p class="wzeit">${zeit[0].toUpperCase()}${zeit.slice(1)}</p>` : ''}`;
}

export const holzText = t => `${t.holz[0]} : ${t.holz[1]}`;
export const punkteText = (t, trenner = ':') => t.punkte ? t.punkte.map(komma).join(trenner) : '';
export function abstandText({ holz: [a, b] }) { return a === b ? 'Gleichstand' : `${Math.abs(a - b)} Kegel ${a > b ? 'Vorsprung' : 'Rückstand'}`; }
export const aktivMarke = live => `<span class="livem ${live ? '' : 'aus'}">Liveticker ${live ? 'aktiv' : 'aus'}</span>`;
export const marke = t => t.live ? '<span class="livem">Live</span>' : `<span class="livem aus">${t.ende ? 'Endstand' : 'Zwischenstand'}</span>`;
// Satz und Wurf aus der Zahl aller Würfe eines Spielers (30 je Satz)
export const satzText = w => w > 0 ? `Satz ${Math.min(4, Math.ceil(w / 30))}, Wurf ${(w - 1) % 30 + 1}` : '';

// Ein Satz mit 30 Feldern: obere Reihe Volle, untere Abräumen
export const wuerfeHtml = (l, raus) => l.length ? `<div class="ltw" role="img" aria-label="Würfe im laufenden Satz: ${l.map(k => k ?? 'nicht gelesen').join(', ')}">${Array.from({ length: 30 }, (_, n) => `<i class="${n >= l.length ? 'leer' : l[n] === 9 ? 'neun' : l[n] === 0 ? 'null' : raus.includes(n + 1) ? 'raus' : ''}">${n < l.length ? l[n] ?? '–' : ''}</i>`).join('')}</div>` : '';

// Duelle, gerade laufende zuerst; ich: { vorname, nachname } für die Hervorhebung
export function duelleHtml(t, ich = {}) {
  const wort = n => `${komma(n)} ${n === 1 ? 'Satz' : 'Sätze'}`, klein = v => String(v ?? '').toLowerCase().trim();
  const vor = klein(ich.vorname), nach = klein(ich.nachname);
  // „Muster“, „Muster Max“ oder „M. Muster“; bei Namensvettern muss auch der Vorname passen
  const woerter = p => klein(p.wir.name).split(/[\s,]+/).filter(Boolean), vettern = t.paare.filter(p => nach && woerter(p).includes(nach)).length;
  const bin = p => { const w = woerter(p), rest = w.filter(x => x !== nach); return !!nach && w.includes(nach) && (rest.length ? rest.some(x => x.endsWith('.') ? vor.startsWith(x.slice(0, -1)) : vor === x) : vettern === 1); };
  const punkt = (p, wir) => p.mp == null ? '' : p.mp === .5 ? '<small>halber Punkt</small>' : (p.mp === 1) === wir ? '<small>Punkt geholt</small>' : '';
  const zeile = (p, i) => {
    const offen = p.lage === 'offen', a = p.wir.holz ?? 0, b = p.sie.holz ?? 0, du = bin(p);
    const n = (x, sonst, kl) => `<span class="n ${kl}">${maske(x.name || `${sonst} ${i + 1}`)}${offen ? '' : `${x.kmh ? `<small>${kmhText(x.kmh)}</small>` : ''}${t.hand ? punkt(p, x === p.wir) : `<small>${wort(x.saetze)}</small>`}`}</span>`;
    const h = (x, vorn) => `<span class="h ${vorn ? 'v' : ''}">${offen ? '–' : x}</span>`;
    return `<div class="ltduell ${p.lage === 'jetzt' ? 'jetzt' : ''}">${n(p.wir, 'Nordrach', du ? 'du' : '')}${h(a, a > b)}${h(b, b > a)}${n(p.sie, t.hand ? 'Gegner' : 'Gast', 'r')}${wuerfeHtml(p.wir.wuerfe, p.wir.raus)}</div>`;
  };
  const gruppe = (lage, titel, rechts = '') => {
    const l = t.paare.map((p, i) => [p, i]).filter(([p]) => p.lage === lage);
    return l.length ? `<div class="dgk"><span>${titel}</span><span>${rechts}</span></div>${l.map(([p, i]) => zeile(p, i)).join('')}` : '';
  };
  const wurf = Math.max(0, ...t.paare.filter(p => p.lage === 'jetzt').flatMap(p => [p.wir.wurf, p.sie.wurf]));
  const hinweis = t.paare.some(p => p.wir.kmh || p.sie.kmh) ? `<p class="hinw">Ø km/h per Kamera gemessen, auf etwa ${TOLERANZ.schnitt} genau.</p>` : '';
  return hinweis + gruppe('jetzt', 'Spielen gerade', satzText(wurf)) + gruppe('fertig', 'Fertig') + (t.hand && t.ende ? '' : gruppe('offen', 'Kommen noch'));
}

// ----- Spielverlauf nach einem Heimspiel: teams aus dem Protokoll des Streaming-PCs (spiel_protokolle), je Spieler vier Sätze -----
// Vorsprung in Kegel nach jedem Satz, beginnend mit 0. Im Durchgang spielen immer zwei Paare gleichzeitig. Ohne einen einzigen Satz zählt ein
// Spieler 0 (nicht angetreten); fehlt sonst ein Satz oder ein ganzer Durchgang, gibt es keine Kurve (null) statt einer falschen
export function spielverlauf(teams) {
  if (teams?.length !== 2) return null;
  const n = Math.max(...teams.map(t => t.spieler?.length ?? 0)), k = (t, i, s) => teams[t].spieler[i]?.saetze?.[s]?.k ?? null, l = [0];
  const holz = (t, i, s) => [0, 1, 2, 3].every(x => k(t, i, x) == null) ? 0 : k(t, i, s);
  for (let d = 0; d < n; d += 2) {
    const wer = [[0, d], [0, d + 1], [1, d], [1, d + 1]];
    if (wer.every(([t, i]) => k(t, i, 0) == null)) return null;
    for (let s = 0; s < 4; s++) {
      const [a, b, x, y] = wer.map(([t, i]) => holz(t, i, s));
      if ([a, b, x, y].includes(null)) return null;
      l.push(l.at(-1) + a + b - x - y);
    }
  }
  return l.length > 1 ? l : null;
}
export function verlaufText(l) {
  const seite = Math.sign(l.at(-1));
  if (!seite) return 'Am Ende gleich viele Kegel.';
  let ab = l.length - 1; while (Math.sign(l[ab - 1]) === seite) ab--;
  return `${ab === 1 ? 'Vom ersten Satz an' : `Ab dem ${(ab - 1) % 4 + 1}. Satz im ${Math.ceil(ab / 4)}. Durchgang`} ${seite > 0 ? 'vorn' : 'in Rückstand'}.`;
}
// Eine Linie, beschriftet sind nur der höchste Vorsprung, der größte Rückstand und das Ende
export function verlaufHtml(l) {
  const W = 350, X1 = 300, OBEN = 26, UNTEN = 146, max = Math.max(...l), min = Math.min(...l), n = l.length - 1, zahl = v => v > 0 ? `+${v}` : `${v}`.replace('-', '−');
  const x = i => 2 + i * (X1 - 2) / n, y = v => max === min ? (OBEN + UNTEN) / 2 : OBEN + (max - v) * (UNTEN - OBEN) / (max - min), ende = y(l[n]), null_ = y(0);
  const punkt = i => `<circle cx="${x(i)}" cy="${y(l[i])}" r="4.5" class="vpkt"/>`, spitze = (v, dy) => { const i = l.indexOf(v); return v && i !== n ? `${punkt(i)}<text x="${Math.max(18, x(i))}" y="${y(v) + dy}" class="wertz" text-anchor="middle">${zahl(v)}</text>` : ''; };
  const gleich = Math.abs(ende - null_) >= 18 ? null_ : ende + (null_ < ende ? -18 : 18);   // nicht auf dem Endwert
  return `<svg class="grafik verlauf" viewBox="0 0 ${W} 190" role="img" aria-label="Vorsprung in Kegel nach jedem Satz: ${l.slice(1).map(zahl).join(', ')}">
    ${Array.from({ length: n / 4 - 1 }, (_, d) => `<line x1="${x(d * 4 + 4)}" x2="${x(d * 4 + 4)}" y1="8" y2="164" class="gitter"/>`).join('')}
    <line x1="2" x2="${X1}" y1="${null_}" y2="${null_}" class="nulll"/>
    <polyline class="schnittlinie" points="${l.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
    ${spitze(max, -11)}${spitze(min, 21)}${punkt(n)}<text x="${X1 + 9}" y="${ende + 6}" class="wertz ende">${zahl(l[n])}</text>${l[n] ? `<text x="${X1 + 9}" y="${gleich + 5}" class="achse">gleich</text>` : ''}
    ${Array.from({ length: n / 4 }, (_, d) => `<text x="${x(d * 4 + 2)}" y="184" class="achse" text-anchor="middle">${d + 1}. Durchgang</text>`).join('')}
  </svg>`;
}
