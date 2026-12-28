// Design im Stil der Instagram-Ergebnisbilder: Liniensymbole, Gegnerlogos, Paarung (Heim – Uhrzeit – Gast)
const P = {
  start: '<path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z"/>',
  kegel: '<path d="M12 2.5c1.7 0 2.6 1.3 2.6 2.9 0 1.9-1 2.6-1 4.1 0 2 2.4 3.5 2.4 7 0 2-.7 3.6-1.4 5H9.4c-.7-1.4-1.4-3-1.4-5 0-3.5 2.4-5 2.4-7 0-1.5-1-2.2-1-4.1 0-1.6.9-2.9 2.6-2.9z"/>',
  liste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M8.5 10h7M8.5 14h7"/>',
  balken: '<path d="M4 20V11M10 20V4M16 20v-7M21 20H2"/>',
  euro: '<path d="M18 6.5A7 7 0 1 0 18 17.5M3.5 10.5h9M3.5 14h8"/>',
  kalender: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  leute: '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c0-3.7 2.9-6 6.5-6s6.5 2.3 6.5 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.2c3 .2 5 2.2 5 5.3"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  schild: '<path d="M12 3l7.5 2.8v5.4c0 4.6-3 8-7.5 9.8-4.5-1.8-7.5-5.2-7.5-9.8V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.5"/>',
  handy: '<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M11 18.5h2"/>',
  glocke: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>',
  brief: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  schluessel: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l3 3"/>',
  schloss: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  auge: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  megafon: '<path d="M4 10v4h3l9 5V5l-9 5zM19.5 9.5v5"/>',
  regler: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  stift: '<path d="M4 20l1-4L16.5 4.5l3 3L8 19z"/>',
  warnung: '<path d="M12 4l9 16H3zM12 10v4.5M12 17.2v.3"/>',
  kaefer: '<rect x="7.5" y="8" width="9" height="12" rx="4.5"/><path d="M9 8a3 3 0 0 1 6 0M12 12v8M7.5 12H4M7.5 16l-3 2M16.5 12H20M16.5 16l3 2"/>',
  diskette: '<path d="M4 4h13l3 3v13H4zM8 4v5h7V4M7.5 20v-6h9v6"/>',
  ampel: '<rect x="8" y="2.5" width="8" height="19" rx="3"/><circle cx="12" cy="7" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="17" r="1.3"/>',
  zurueck: '<path d="M8.5 5L4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  halb: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0L5 13.3A4 4 0 0 0 10.7 19L12 17.7"/>',
  film: '<rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
  kiste: '<path d="M3.5 8L12 3.5 20.5 8v8.5L12 21l-8.5-4.5zM3.5 8l8.5 4.5L20.5 8M12 12.5V21"/>',
  torte: '<path d="M4 20.5h16M5 20.5V13h14v7.5M5 16.5c2.3 1.7 4.7 1.7 7 0 2.3 1.7 4.7 1.7 7 0M12 13V8.5M12 4v1.5"/>',
  stern: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  pokal: '<path d="M7.5 4h9v6a4.5 4.5 0 0 1-9 0zM7.5 6H4c0 3.5 1.5 5 4 5.2M16.5 6H20c0 3.5-1.5 5-4 5.2M12 14.5V18M8 20.5h8"/>',
  medaille: '<circle cx="12" cy="15" r="5.5"/><path d="M9 10.3L6 3.5h4l2 4.5 2-4.5h4l-3 6.8"/>',
  blatt: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  laden: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4 20h16"/>',
  senden: '<path d="M12 16V5M7.5 9L12 4.5 16.5 9M4 20h16"/>',
  werkzeug: '<path d="M14.5 6.5a4 4 0 0 1 5-3L17 6l1 2 2 1 2-2.5a4 4 0 0 1-5.5 4.5L8 19.5a2.1 2.1 0 0 1-3-3z"/>',
  frage: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.5v.3"/>',
  note: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.3"/>',
  ziel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  neu: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4.5V9h4.5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 19.5V15h-4.5"/>',
  kurve: '<path d="M3 17l5.5-6 4 3.5L21 6M15.5 6H21v5.5"/>',
  auto: '<path d="M3.5 17v-4.5l2-5.5h13l2 5.5V17zM3.5 12.5h17M6 17v2M18 17v2M7 14.8h1M16 14.8h1"/>',
  hand: '<path d="M7 12.5V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V13l1.5-2a1.6 1.6 0 0 1 2.6 1.8L17 18.5a5 5 0 0 1-4.3 2.5A5.7 5.7 0 0 1 7 15.5z"/>',
  wahl: '<path d="M4 12h16v8.5H4zM7 12V4h10v8M9.5 7.5l1.8 1.8 3.2-3.3"/>',
  telefon: '<path d="M5 4h4l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L20 15v4c0 .8-.7 1.5-1.5 1.5C11 20 4 13 3.5 5.5 3.5 4.7 4.2 4 5 4z"/>',
  zauber: '<path d="M4 20L15 9M17 3v4M15 5h4M20 10v3M18.5 11.5h3M9 4v2.5M7.8 5.2h2.5"/>',
  hantel: '<path d="M3 12h18M6 7.5v9M18 7.5v9M3.5 9.5v5M20.5 9.5v5"/>',
  lupe: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  ort: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  haken: '<path d="M4.5 12.5l5 5L19.5 7"/>',
  kreuz: '<path d="M6 6l12 12M18 6L6 18"/>',
  rechts: '<path d="M9 5l7 7-7 7"/>',
  links: '<path d="M15 5l-7 7 7 7"/>',
  tasche: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  tuer: '<path d="M14 4H5v16h9M10 12h10.5M17 8l4 4-4 4"/>',
};
export const symbol = (n, klasse = '') => `<svg class="sym ${klasse}" viewBox="0 0 24 24" aria-hidden="true">${P[n] ?? ''}</svg>`;

// ---------- Bausteine der Oberfläche (alle Texte kommen bereits maskiert) ----------
const maske = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// Ziel in der App: zu('schnitt', { schnitt: 'tabelle' }) öffnet beim Antippen Reiter und Unterseite (js/app.js, geheZu)
export const zu = (tab, mit) => `data-zu="${tab}"${mit ? ` data-mit="${maske(JSON.stringify(mit))}"` : ''}`;
// Weißer Abschnitt über die volle Breite; zahl: orange Zahl hinter der Überschrift
export const ab = (titel, inhalt, { zahl = 0, rechts = '', klasse = '', attr = '' } = {}) => `<section class="ab ${klasse}" ${attr}>${titel
  ? `<div class="abkopf"><h2>${titel}</h2>${zahl ? `<span class="zahl">${zahl}</span>` : ''}${rechts ? `<span class="rechts">${rechts}</span>` : ''}</div>` : ''}${inhalt}</section>`;
// Eine Zeile: links Symbol oder Bild, Text, rechts Wert. Mit ziel (zu(…) oder eigene Attribute) oder href antippbar und mit Pfeil
export function rz(titel, { sym = '', links = '', unter = '', rechts = '', ziel = '', href = '', klasse = '', pfeil = 'rechts' } = {}) {
  const innen = `${links || (sym ? symbol(sym, 'l') : '')}<span class="t"><b>${titel}</b>${unter ? `<small>${unter}</small>` : ''}</span>${rechts}${(ziel || href) && pfeil ? symbol(pfeil, 'pf') : ''}`;
  return href ? `<a class="rz ${klasse}" href="${href}" ${ziel}>${innen}</a>` : ziel ? `<button type="button" class="rz ${klasse}" ${ziel}>${innen}</button>` : `<div class="rz ${klasse}">${innen}</div>`;
}
// Balken „dein Stand“ (hellgrau mit orangem Strich), überall gleich; art 'abgesagt' ist graublau ohne Strich
export const standBalken = (text, unter = '', { sym = 'haken', knopf = '', ziel = '', art = '', href = '' } = {}) => `<div class="meinstand ${art}">${symbol(sym)}<span class="t"><b>${text}</b>${unter ? `<small>${unter}</small>` : ''}</span>${
  !knopf ? '' : href ? `<a class="sk" href="${href}" ${ziel}>${knopf}</a>` : `<button type="button" class="sk" ${ziel}>${knopf}</button>`}</div>`;
// Kopf einer Unterseite: „‹ Verein“ und Überschrift (wandern beim Zeichnen in den dunklen Kopf)
export const seitenkopf = (titel, zurueck, tab, mit) => `<button type="button" class="zurueck" ${zu(tab, mit)}>${symbol('links')}${zurueck}</button>${titel ? `<h1 class="seitentitel">${titel}</h1>` : ''}`;
// Ein Kegel als Platzanzeige: 'belegt' gefüllt, 'du' eigener Platz (orange), 'frei' nur Umriss
export const kegelBild = art => `<svg class="kg ${art}" viewBox="6.6 1.4 10.8 21.2" aria-hidden="true">${P.kegel}</svg>`;

// Erklärbilder zur Wurfauswertung: Kegelstand von oben, Maße in cm (Kegel 1 bis 9 und 4 bis 6 je 100 cm), gespielt wird von unten
const STAND = { 1: [0, 0], 2: [-25, -25], 3: [25, -25], 4: [-50, -50], 5: [0, -50], 6: [50, -50], 7: [-25, -75], 8: [25, -75], 9: [0, -100] };
const kegelPunkt = (n, r, klasse, schrift) => { const [x, y] = STAND[n]; return `<circle class="${klasse}" cx="${x}" cy="${y}" r="${r}"/>${schrift ? `<text class="${klasse}" x="${x}" y="${y}" dy=".36em" font-size="${schrift}">${n}</text>` : ''}`; };
// Welche Kegel noch stehen (dunkel mit Nummer), die übrigen sind schon weg
export const restBild = steht => `<svg class="stand" viewBox="-62 -112 124 124" role="img" aria-label="${steht.length ? `Es stehen noch: ${steht.join(', ')}` : 'Alle Kegel sind weg'}">${Object.keys(STAND).map(Number).map(n => steht.includes(n) ? kegelPunkt(n, 11, 'da', 14) : kegelPunkt(n, 10, 'weg')).join('')}</svg>`;
// Wo die Kugel ankommt, gezeichnet bei der ersten Berührung; art wie in GASSEN
export function gasseBild(art) {
  const kugel = (x, klasse) => {
    const [zx, zy] = Math.abs(x) > 14 ? STAND[x > 0 ? 3 : 2] : STAND[1], y = zy + Math.sqrt(13 ** 2 - (x - zx) ** 2);
    return `<g class="${klasse}"><rect x="${x - 8}" y="${y}" width="16" height="${42 - y}" opacity=".18"/><circle cx="${x}" cy="${y}" r="8"/></g>`;
  };
  return `<svg class="stand k${art}" viewBox="-62 -108 124 150" aria-hidden="true">${{ r: kugel(8, 'ku'), l: kugel(-8, 'ku'), v: kugel(0, 'ku'), x: kugel(19, 'ku') + kugel(-19, 'ku') }[art]}${Object.keys(STAND).map(n => kegelPunkt(n, 6, n === '1' ? 'vorn' : 'da', 8)).join('')}</svg>`;
}

// Emojis in der Oberfläche werden zu Liniensymbolen. Nachrichtentexte, Reaktionen und Auswahllisten bleiben, wie sie sind.
const E = { '🏠': 'start', '🎳': 'kegel', '📋': 'liste', '📊': 'balken', '💶': 'euro', '📅': 'kalender', '🗓': 'kalender', '👥': 'leute', '🤝': 'leute', '👤': 'person', '🛡': 'schild', '📲': 'handy', '📱': 'handy',
  '🔔': 'glocke', '📨': 'brief', '🔑': 'schluessel', '🔐': 'schloss', '👁': 'auge', '📢': 'megafon', '⚙': 'regler', '✏': 'stift', '✎': 'stift', '📝': 'stift', '⚠': 'warnung o', '🐞': 'kaefer', '💾': 'diskette', '🚦': 'ampel',
  '↩': 'zurueck', '↪': 'zurueck', '🏖': 'sonne', '🌓': 'halb', '🔗': 'link', '📦': 'kiste', '🎂': 'torte o', '🎉': 'stern o', '⭐': 'stern o', '🏆': 'pokal o', '🏅': 'medaille o', '🥇': 'medaille o', '📄': 'blatt', '📑': 'blatt',
  '📥': 'laden', '📤': 'senden', '🔧': 'werkzeug', '🛠': 'werkzeug', '❔': 'frage', '🤔': 'frage', 'ℹ': 'info', '🎯': 'ziel', '🔄': 'neu', '🔁': 'neu', '📈': 'kurve', '🚗': 'auto', '👋': 'hand', '🗳': 'wahl', '📞': 'telefon',
  '🪄': 'zauber', '🏋': 'hantel', '🔍': 'lupe', '📍': 'ort', '✅': 'haken g', '✔': 'haken', '❌': 'kreuz r', '✕': 'kreuz' };
const MUSTER = new RegExp(`(${Object.keys(E).join('|')})\\uFE0F?`, 'u');
const AUSNAHME = '.text, .reak, .reakwer, option, textarea, script, style, pre, svg';
function tausche(knoten) {
  if (!MUSTER.test(knoten.data) || !knoten.parentElement || knoten.parentElement.closest(AUSNAHME)) return;
  const f = document.createDocumentFragment();
  let rest = knoten.data, m;
  while ((m = rest.match(MUSTER))) {
    if (m.index) f.append(rest.slice(0, m.index));
    const [n, k = ''] = E[m[1]].split(' '), t = document.createElement('template');
    t.innerHTML = symbol(n, k); f.append(t.content); rest = rest.slice(m.index + m[0].length);
  }
  if (rest) f.append(rest);
  knoten.replaceWith(f);
}
function symbole(wurzel) {
  if (wurzel.nodeType === 3) return tausche(wurzel);
  if (wurzel.nodeType !== 1 || wurzel.matches(AUSNAHME)) return;
  const w = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT), l = [];
  while (w.nextNode()) l.push(w.currentNode);
  l.forEach(tausche);
}
export function symboleAn() {   // läuft vor dem nächsten Zeichnen, es blitzt also nichts auf
  new MutationObserver(l => { for (const m of l) m.type === 'characterData' ? tausche(m.target) : m.addedNodes.forEach(symbole); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  symbole(document.body);
}

// Gegnerlogos: erster Treffer zählt, daher genaue Muster vor allgemeinen. Ohne Logo steht nur der Name.
const LOGOS = [['Rottweil', 'esv_rottweil'], ['ESV Villingen', 'esv_villingen'], ['ESV (FR|Freiburg)|Buggingen', 'sg_esv_freiburg_buggingen'], ['Breisach|Denzlingen', 'sg_breisach_denzlingen'], ['Waldkirch', 'skv_waldkirch'],
  ['Kegelfreunde Unterkirnach|KF Unterkirnach', 'skc_kf_unterkirnach'], ['Unterkirnach|Unterk\\.', 'skc_rw_unterkirnach'], ['Wehr', 'ksc_wehr_oeflingen'], ['Winzeln', 'germania_winzeln'], ['Bonndorf', 'skv_bonndorf'],
  ['Ödsbach|Oedsbach', 'skc_bw_oedsbach'], ['Marlen', 'ksc_marlen'], ['87 Lahr', 'skc_87_lahr'], ['SKF 93|93 Lahr|Kegelfreunde Lahr', 'skf_93_lahr'], ['Wolftal', 'sg_wolftal'], ['Oberwolfach', 'skc_oberwolfach'], ['SKC Wolfach', 'skc_wolfach'],
  ['Immendingen', 'ksc_immendingen'], ['Unterharmersbach', 'skc_unterharmersbach'], ['Önsbach|Oensbach', 'ksc_oensbach'], ['GSV', 'gsv_freiburg'], ['KSV Freiburg|KSV FR', 'ksv_freiburg'],
  ['Polizei|Keglerfreunde Freiburg|Kegler-Freunde Freiburg', 'skg_polizei_freiburg'], ['Frisch Auf', 'frisch_auf_freiburg'], ['Athena', 'kc_athena_freiburg'], ['Schwarz.?Wei(ß|ss) Freiburg|SW Freiburg', 'kc_sw_freiburg'],
  ['Vollkugel', 'vollkugel_85_freiburg'], ['Olympia', 'rs_olympia_vs'], ['Bleibach', 'ksc_bleibach'], ['Konstanz', 'sg_konstanz'], ['Schapbach', 'skc_86_schapbach'], ['Goldene 7|Spaichingen', 'goldene_7_spaichingen'],
  ['Hrvatska', 'ksk_hrvatska'], ['SKC Berg\\b', 'skc_berg'], ['77 Singen|SKG Singen', 'skg_77_singen'],
  ['Scherzheim|Helmlingen', 'skc_scherzheim_helmlingen'], ['Bühl\\b|Buehl\\b', 'skc_rw_buehl']].map(([m, d]) => [new RegExp(m, 'i'), d]);
export const gegnerLogo = n => { const l = LOGOS.find(([m]) => m.test(n ?? '')); return l ? `icons/gegner/${l[1]}.webp` : ''; };
