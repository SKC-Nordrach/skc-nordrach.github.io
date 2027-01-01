// PDF-Export mit jsPDF 2.5.2 und jsPDF-AutoTable 3.8.4 (js/vendor/README.md), beide werden erst beim ersten Export geladen.
// Gestaltung wie die App und der Spielbericht: dunkler Kopf mit Logo und Titel, ohne orangen Balken, darunter ruhige Listen mit waagrechten Linien.
const hier = pfad => new URL(pfad, import.meta.url).href;
const SKRIPTE = [hier('./vendor/jspdf.umd.min.js'), hier('./vendor/jspdf.plugin.autotable.min.js')];
const SCHRIFTEN = [['Anton', 'normal', hier('../css/fonts/anton.ttf')], ['Inter', 'normal', hier('../css/fonts/inter-400.ttf')], ['Inter', 'bold', hier('../css/fonts/inter-700.ttf')]];
const NAVY = [10, 31, 68], BLAU = [21, 70, 216], GRAU = [91, 100, 114], HELL = [242, 244, 247], LINIE = [200, 206, 217], AUFNAVY = [207, 216, 232], WEISS = [255, 255, 255], NAVYLINIE = [29, 58, 107], ROT = [198, 40, 40], GRUEN = [31, 107, 37];
const RAND = 10, KOPF = 31, LEISTE = 22, OBEN2 = 20, UNTEN = 16;   // mm: Seitenrand, Höhe des Kopfs und der Leiste mit Kennzahlen, Beginn auf Folgeseiten, Platz für die Fußzeile
export const KASTEN = '☐';   // Tabellenzelle mit einem Kästchen zum Abhaken auf Papier
let geladen = null;

const ladeSkript = src => new Promise((ok, fehler) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = fehler; document.head.append(s);
});
async function base64(pfad) {
  const a = await fetch(pfad); if (!a.ok) throw new Error(pfad);
  const b = new Uint8Array(await a.arrayBuffer()); let t = '';
  for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(t);
}
// Bild als PNG (jsPDF kann kein WebP); 220 Punkte reichen für den Druck und halten die Datei klein. Gegnerlogos stehen wie im Beitrag auf einem weißen Kreis.
export async function bild(pfad, kreis = false) {
  const b = new Image(); b.src = pfad; await b.decode();
  const n = Math.min(220, Math.max(b.naturalWidth, b.naturalHeight)), f = n * (kreis ? 0.94 : 1) / Math.max(b.naturalWidth, b.naturalHeight), w = b.naturalWidth * f, h = b.naturalHeight * f;
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n; g.imageSmoothingQuality = 'high';
  if (kreis) { g.arc(n / 2, n / 2, n / 2, 0, 7); g.fillStyle = '#fff'; g.fill(); g.clip(); }
  g.drawImage(b, (n - w) / 2, (n - h) / 2, w, h);
  return { daten: c.toDataURL('image/png'), name: pfad };
}
async function laden() {
  for (const s of SKRIPTE) await ladeSkript(s);
  const [logo, ...dateien] = await Promise.all([bild('icons/icon-192.png'), ...SCHRIFTEN.map(s => base64(s[2]))]);
  return { logo, schriften: SCHRIFTEN.map(([name, stil], i) => [name, stil, dateien[i]]) };
}

const komma = x => String(x).replace('.', ',');
const breite = doc => doc.internal.pageSize.getWidth(), hoehe = doc => doc.internal.pageSize.getHeight();
const abstand = doc => 4.4 + 2.1 * doc.__luft;   // Luft zwischen zwei Blöcken, wird mit den Zeilen enger
const flaeche = (doc, farbe, x, y, b, h, rund = 0) => { doc.setFillColor(...farbe); doc.roundedRect(x, y, b, h, rund, rund, 'F'); };
const linie = (doc, x1, x2, y, farbe = LINIE, dicke = 0.2, y2 = y) => { doc.setDrawColor(...farbe); doc.setLineWidth(dicke); doc.line(x1, y, x2, y2); };
const setzeBild = (doc, b, x, y, g) => doc.addImage(b.daten, 'PNG', x, y, g, g, b.name, 'FAST');
// Zeichen ohne Bild in der Schrift (z. B. Emojis) weglassen, sonst stehen leere Kästchen im PDF
const rein = (doc, t) => {
  const s = doc.getFont().metadata, alt = String(t ?? '').trim(), neu = [...alt].filter(z => z === '\n' || s.characterToGlyph(z.codePointAt(0))).join('');
  return neu === alt ? alt : neu.replace(/ {2,}/g, ' ').replace(/ (?=[,.;:!?)])/g, '').trim();
};
const schrift = (doc, { size = 10, fett = false, farbe = NAVY } = {}) => { doc.setFont('Inter', fett ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...farbe); };
// Text setzen; max: Schrift verkleinern, bis er in diese Breite (mm) passt. Gibt die Breite zurück.
function setze(doc, t, x, y, { size, max = 0, align = 'left' }) {
  while (max && size > 6 && doc.getTextWidth(t) > max) doc.setFontSize(size -= 0.5);
  if (t) doc.text(t, x, y, { align });
  return doc.getTextWidth(t);
}
function text(doc, t, x, y, o = {}) { schrift(doc, o); return setze(doc, rein(doc, t), x, y, { size: 10, ...o }); }
// Titelschrift Anton in Großbuchstaben
function titel(doc, t, x, y, o = {}) {
  doc.setFont('Anton', 'normal'); doc.setFontSize(o.size ?? 12); doc.setTextColor(...(o.farbe ?? NAVY));
  return setze(doc, rein(doc, String(t).toUpperCase()), x, y, { size: 12, ...o });
}
const umbruch = (doc, t, b, o) => { schrift(doc, o); return doc.splitTextToSize(rein(doc, t), b); };

// rechts: ein Text oder [fett, darunter klein]; leiste: bis zu vier Kennzahlen unter dem Kopf, [['32', 'Siege', 'in 52 Spielen'], …]
function blatt({ titel: ueber, rechts = '', unter = '', quer = false, paarung = null, leiste = [] }, { logo, schriften }) {
  const doc = new window.jspdf.jsPDF({ orientation: quer ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true }), w = breite(doc);
  schriften.forEach(([name, stil, daten]) => { doc.addFileToVFS(`${name}-${stil}.ttf`, daten); doc.addFont(`${name}-${stil}.ttf`, name, stil); });
  doc.setProperties({ title: [ueber, unter].filter(Boolean).join(', '), author: 'SKC Nordrach', creator: 'Vereins-App SKC Nordrach' }); doc.setLanguage('de');
  doc.__titel = ueber; doc.__unter = unter; doc.__y = KOPF + 8;
  if (paarung) { doc.__spiel = true; spielkopf(doc, ueber, rechts, paarung); return doc; }
  flaeche(doc, NAVY, 0, 0, w, KOPF);
  doc.setFillColor(...WEISS); doc.circle(RAND + 9.5, KOPF / 2, 9.5, 'F'); setzeBild(doc, logo, RAND, KOPF / 2 - 9.5, 19);
  const [r1, r2] = [rechts].flat(), lx = RAND + 24.5;
  const r = Math.max(r1 ? text(doc, r1, w - RAND, r2 ? 14.2 : 16.4, { size: 11.5, fett: true, farbe: WEISS, align: 'right', max: w / 3 }) : 0, r2 ? text(doc, r2, w - RAND, 19.2, { size: 9.5, farbe: AUFNAVY, align: 'right', max: w / 3 }) : 0);
  titel(doc, ueber, lx, 16.2, { size: 27, farbe: WEISS, max: w - lx - RAND - (r ? r + 8 : 0) });
  text(doc, ['SKC Nordrach', unter].filter(Boolean).join(', '), lx, 22.6, { size: 10, fett: true, farbe: AUFNAVY, max: w - lx - RAND - (r ? r + 8 : 0) });
  if (leiste.length) {
    const b = (w - 2 * RAND) / leiste.length;
    flaeche(doc, HELL, 0, KOPF, w, LEISTE);
    leiste.forEach(([zahl, was, wozu = ''], i) => {
      const x = RAND + i * b + (i ? 4 : 0), max = b - (i ? 8 : 4);
      if (i) linie(doc, x - 4, x - 4, KOPF + 4.5, LINIE, 0.3, KOPF + LEISTE - 4);
      titel(doc, zahl, x, KOPF + 11.6, { size: 23, max }); text(doc, was, x, KOPF + 15.6, { size: 8.5, fett: true, max }); text(doc, wozu, x, KOPF + 19.2, { size: 8.5, farbe: GRAU, max });
    });
    doc.__y += LEISTE;
  }
  return doc;
}
// Kopf für Spielbericht und Wurfliste wie auf der Spielseite der App: Wappen, Mannschaftspunkte und Kegel auf dunklem Grund.
// paarung: { heim, gast, logos: [wir, sie], punkte: [a, b], holz: [a, b], unten }
function spielkopf(doc, ueber, rechts, p) {
  const w = breite(doc), m = w / 2, h = 54;
  flaeche(doc, NAVY, 0, 0, w, h);
  titel(doc, ueber, RAND, 11.5, { size: 20, farbe: WEISS }); text(doc, rechts, w - RAND, 10.8, { size: 10, fett: true, farbe: AUFNAVY, align: 'right' });
  [[p.heim, p.logos[0], RAND + 27], [p.gast, p.logos[1], w - RAND - 27]].forEach(([name, logo, x]) => {
    if (logo) setzeBild(doc, logo, x - 9.5, 16.5, 19);
    text(doc, name, x, logo ? 41 : 30, { size: 11.5, fett: true, farbe: WEISS, align: 'center', max: 54 });
  });
  titel(doc, p.punkte ? p.punkte.map(komma).join(' : ') : '–', m, 31, { size: 40, farbe: WEISS, align: 'center' });
  text(doc, 'Mannschaftspunkte', m, 36.6, { size: 9, farbe: AUFNAVY, align: 'center' });
  titel(doc, `${p.holz[0]} : ${p.holz[1]}`, m, 44.4, { size: 16, farbe: WEISS, align: 'center' });
  text(doc, p.unten, m, 49.4, { size: 9, farbe: AUFNAVY, align: 'center' });
  doc.__y = h + 5;
}
function neueSeite(doc) { doc.addPage(); doc.__y = OBEN2; }
export const platz = (doc, mm) => { if (doc.__y + mm > hoehe(doc) - UNTEN) neueSeite(doc); };

// Kopf der Folgeseiten und Fußzeile
function abschluss(doc) {
  const n = doc.getNumberOfPages(), w = breite(doc), h = hoehe(doc);
  const am = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' }), um = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) {
      flaeche(doc, NAVY, 0, 0, w, 12);
      const r = doc.__unter ? text(doc, doc.__unter, w - RAND, 8.6, { size: 9, fett: true, farbe: AUFNAVY, align: 'right' }) + 8 : 0;
      titel(doc, doc.__titel, RAND, 9, { size: 12, farbe: WEISS, max: w - 2 * RAND - r });
    }
    linie(doc, RAND, w - RAND, h - 11.5);
    text(doc, `SKC Nordrach, erstellt am ${am} um ${um} Uhr`, RAND, h - 7, { size: 8, farbe: GRAU });
    text(doc, `Seite ${i} von ${n}`, w - RAND, h - 7, { size: 8, farbe: GRAU, align: 'right' });
  }
}

// Ein PDF erzeugen und herunterladen. inhalt(doc) zeichnet unter den Kopf. Es läuft mit immer engeren Zeilen, solange das eine Seite spart:
// So bleibt keine Folgeseite mit zwei Zeilen übrig.
export async function pdf({ datei, ...kopf }, inhalt) {
  let mittel;
  try { mittel = await (geladen ??= laden()); } catch (e) { geladen = null; console.error(e); throw new Error('PDF-Werkzeug konnte nicht geladen werden. Bitte die App einmal mit Netz öffnen.'); }
  let doc = null;
  for (const luft of [1.7, 1.45, 1.2, 0.95]) {
    const neu = blatt(kopf, mittel); neu.__luft = luft; inhalt(neu);
    if (!doc || neu.getNumberOfPages() < doc.getNumberOfPages()) doc = neu;
    if (doc.getNumberOfPages() === 1) break;
  }
  abschluss(doc); doc.save(datei);
}

// ----- Bausteine; jeder beginnt bei doc.__y und setzt es ans eigene Ende -----
export function ueberschrift(doc, t, rechts = '') {
  platz(doc, 25);
  const r = rechts ? text(doc, rechts, breite(doc) - RAND, doc.__y + 4.4, { size: 9, farbe: GRAU, align: 'right' }) + 6 : 0;
  titel(doc, t, RAND, doc.__y + 4.6, { size: 13.5, max: breite(doc) - 2 * RAND - r }); doc.__y += 7;
}
export function absatz(doc, t) {
  const z = umbruch(doc, t, breite(doc) - 2 * RAND, { size: 10 }); platz(doc, z.length * 4.8);
  schrift(doc, { size: 10 }); doc.text(z, RAND, doc.__y + 3.6, { lineHeightFactor: 1.36 }); doc.__y += z.length * 4.8 + abstand(doc) - 2;
}
// Kleine graue Erklärung
const hinweisHoehe = (doc, t) => umbruch(doc, t, breite(doc) - 2 * RAND, { size: 8.5 }).length * 4 + 1;
function hinweis(doc, t) {
  platz(doc, hinweisHoehe(doc, t));
  const z = umbruch(doc, t, breite(doc) - 2 * RAND, { size: 8.5, farbe: GRAU }); doc.text(z, RAND, doc.__y + 3, { lineHeightFactor: 1.33 }); doc.__y += z.length * 4 + abstand(doc) - 1;
}
// Große Zahlen nebeneinander, darunter klein, was sie bedeuten: [['115,75 €', 'noch offen'], …]
export function kennzahlen(doc, werte) {
  const b = (breite(doc) - 2 * RAND) / werte.length;
  werte.forEach(([zahl, was], i) => { titel(doc, zahl, RAND + i * b, doc.__y + 8.4, { size: 25, max: b - 4 }); text(doc, was, RAND + i * b, doc.__y + 13.6, { size: 9.5, farbe: GRAU, max: b - 4 }); });
  doc.__y += 14 + abstand(doc);
}
// Angaben untereinander: links klein, was es ist, rechts fett der Wert; darunter freier Text
export function angaben(doc, paare, frei = '') {
  for (const [was, wert] of paare) {
    if (!wert) continue;
    const z = umbruch(doc, wert, breite(doc) - 2 * RAND - 28, { size: 11.5, fett: true });
    text(doc, was, RAND, doc.__y + 4, { size: 10, farbe: GRAU }); schrift(doc, { size: 11.5, fett: true }); doc.text(z, RAND + 28, doc.__y + 4, { lineHeightFactor: 1.25 });
    doc.__y += z.length * 5.1 + 1.7;
  }
  if (frei) { doc.__y += 1.5; absatz(doc, frei); } else doc.__y += abstand(doc) - 3;
}

// Tabelle: Linien nur waagrecht, Überschriften und Summen stehen so wie ihre Spalte.
// spalten: { kopf, breite, rechts, mitte, fett, grau, klein, leer }; koepfe: eigene Kopfzeilen, sonst aus „kopf“; fuss: Summenzeile; hoch: Zeilenhöhe zum Beschreiben;
// hinweis: Erklärung direkt darunter. Passt die Tabelle auch enger gesetzt nicht mehr auf die Seite, beginnt sie auf der nächsten, außer hier ist noch viel Platz.
export function tabelle(doc, { titel: t = '', rechts = '', spalten, zeilen, koepfe, fuss, hinweis: h = '', groesse = 9.5, hoch = 0, breit = 'auto', seitlich = 1.6 }) {
  const sauber = z => { schrift(doc); return z.map(c => c === KASTEN ? c : c != null && typeof c === 'object' ? { ...c, content: rein(doc, c.content) } : rein(doc, c)); };
  if (!zeilen.length) zeilen = [[{ content: 'Noch nichts eingetragen', colSpan: spalten.length, styles: { textColor: GRAU, fontStyle: 'normal', halign: 'left' } }]];
  const lage = s => s.rechts ? 'right' : s.mitte ? 'center' : 'left', kopf = koepfe ?? (spalten.some(s => s.kopf) ? [spalten.map(s => s.kopf ?? '')] : []);
  const optionen = luft => ({
    theme: 'plain', margin: { left: RAND, right: RAND, top: OBEN2, bottom: UNTEN }, tableWidth: breit, rowPageBreak: 'avoid', showFoot: 'lastPage',
    head: kopf.map(sauber), body: zeilen.map(sauber), foot: fuss ? [sauber(fuss)] : [],
    styles: { font: 'Inter', fontSize: groesse, textColor: NAVY, cellPadding: { top: luft + 0.3, bottom: luft - 0.3, left: seitlich, right: seitlich }, lineColor: LINIE, lineWidth: { bottom: 0.2 }, valign: 'middle', minCellHeight: hoch },
    headStyles: { textColor: GRAU, fontStyle: 'bold', fontSize: groesse - 1, lineWidth: 0, minCellHeight: 0, valign: 'bottom', cellPadding: { top: 0.6, bottom: 1.3, left: seitlich, right: seitlich } },
    footStyles: { fontStyle: 'bold', lineColor: NAVY, lineWidth: { top: 0.5 }, minCellHeight: 0 },
    columnStyles: Object.fromEntries(spalten.map((s, i) => [i, { halign: lage(s), cellWidth: s.breite ?? 'auto', fontStyle: s.fett ? 'bold' : 'normal', ...(s.grau ? { textColor: GRAU } : {}), ...(s.klein ? { fontSize: groesse - 1.5 } : {}), ...(s.leer ? { lineWidth: 0 } : {}) }])),
    didParseCell(d) {
      if (d.section !== 'body') d.cell.styles.halign = d.section === 'head' && d.cell.colSpan > 1 ? 'center' : lage(spalten[d.column.index]);
      if (d.cell.raw === KASTEN) d.cell.text = [''];
    },
    didDrawCell(d) {
      const c = d.cell;
      if (c.raw === KASTEN) { doc.setDrawColor(...GRAU); doc.setLineWidth(0.3); doc.roundedRect(c.styles.halign === 'right' ? c.x + c.width - seitlich - 4 : c.styles.halign === 'center' ? c.x + c.width / 2 - 2 : c.x + seitlich, c.y + c.height / 2 - 2, 4, 4, 0.6, 0.6, 'S'); }
      if (d.section === 'head' && c.colSpan > 1) linie(doc, c.x + 1.2, c.x + c.width - 1.2, c.y + c.height, GRAU, 0.35);
      else if (d.section === 'head' && d.row.index === kopf.length - 1 && !spalten[d.column.index].leer) linie(doc, c.x, c.x + c.width, c.y + c.height, NAVY, 0.5);
    },
  });
  // Höhe vorher ausmessen: Fehlt nur wenig, werden die Zeilen enger, erst dann beginnt die Tabelle auf der nächsten Seite
  let luft = doc.__luft;
  const mass = window.__createTable(doc, { ...optionen(luft), startY: doc.__y }), summe = l => l.reduce((a, z) => a + z.height, 0), oben = (t ? 7 : 0) + summe(mass.head), n = mass.head.length + mass.body.length + mass.foot.length;
  const braucht = oben + summe(mass.body) + summe(mass.foot) + (h ? 2.5 + hinweisHoehe(doc, h) : 0), ganz = hoehe(doc) - UNTEN - OBEN2, eng = frei => luft - Math.max(0, braucht - frei) / (2 * n) - 0.001;
  let rest = hoehe(doc) - UNTEN - doc.__y;
  if (eng(rest) < 0.9 && doc.__y > OBEN2 && (oben + summe(mass.body.slice(0, 3)) > rest || (eng(ganz) >= 0.9 && rest < ganz * 0.45))) { neueSeite(doc); rest = ganz; }
  if (eng(rest) >= (h ? 0.7 : 0.9)) luft = eng(rest);   // mit Erklärung darunter etwas enger, sonst stünde sie allein auf der nächsten Seite
  if (t) ueberschrift(doc, t, rechts);
  doc.autoTable({ ...optionen(luft), startY: doc.__y });
  doc.__y = doc.lastAutoTable.finalY + (h ? 2 : abstand(doc));
  if (h) hinweis(doc, h);
}
// Kurze Paare „Name, Wert“ platzsparend in mehreren Spalten, Reihenfolge von oben nach unten
export function namensliste(doc, { eintraege, spalten: n = 3, wert = 12, ...rest }) {
  const je = Math.ceil(eintraege.length / n), w = breite(doc) - 2 * RAND, luecke = 8, name = (w - (n - 1) * luecke) / n - wert;
  tabelle(doc, { ...rest, seitlich: 0.5,
    spalten: Array.from({ length: n }, (_, s) => [...(s ? [{ breite: luecke, leer: true }] : []), { breite: name }, { breite: wert, rechts: true, fett: true }]).flat(),
    zeilen: Array.from({ length: je }, (_, i) => Array.from({ length: n }, (_, s) => { const e = eintraege[s * je + i]; return [...(s ? [''] : []), ...(e ?? [{ content: '', styles: { lineWidth: 0 } }, { content: '', styles: { lineWidth: 0 } }])]; }).flat()) });
}

// Vereinsnamen umbrechen: auch hinter „/“, die Mannschaftsnummer am Ende („1“, „X3“) steht nie allein
function namenszeilen(doc, t, b, size) {
  doc.setFont('Anton', 'normal'); doc.setFontSize(size);
  const zeilen = [];
  for (const wort of rein(doc, t.toUpperCase()).replace(/\/ ?/g, '/ ').replace(/ (?=\S{1,2}$)/, '\u00a0').split(' ')) {
    const alt = zeilen.at(-1), neu = alt == null ? wort : alt.endsWith('/') ? alt + wort : `${alt} ${wort}`;
    if (alt != null && doc.getTextWidth(neu) <= b) zeilen[zeilen.length - 1] = neu; else zeilen.push(wort);
  }
  return zeilen;
}
// Aufstellung eines Spieltags, je Mannschaft ein Block über die ganze Breite: links Paarung, Zeiten und Ort, rechts die Namen. Ohne „gegner“ ist sie spielfrei.
// karten: { name, nr, heim, gegner, zeit, tag, zeiten: [['12:45', 'Abfahrt Halle'], …], ort: [Name, Adresse, Weg], hinweis, leute: [{ nr, name, info }], logos: { wir, sie } }
export function aufstellung(doc, karten) {
  const x = RAND, w = breite(doc) - 2 * RAND, links = 80, band = 9.5, luecke = 5, streifen = k => k.hinweis ? 7 : 0;
  // Zeilenhöhe so, dass alle Blöcke zusammen genau eine Seite füllen
  const spiele = karten.filter(k => k.gegner), frei = hoehe(doc) - UNTEN - doc.__y - karten.length * (band + luecke) + luecke - spiele.reduce((a, k) => a + streifen(k), 0), zh = Math.min(9, frei / spiele.length / 8);
  for (const k of karten) {
    const y = doc.__y, oben = y + band, unten = oben + zh * 8;
    flaeche(doc, NAVY, x, y, w, band);
    const b = titel(doc, k.name, x + 4, y + 7.2, { size: 16, farbe: WEISS }); text(doc, `Mannschaft ${k.nr}`, x + b + 8, y + 6.9, { size: 9.5, farbe: AUFNAVY });
    if (!k.gegner) { text(doc, 'spielfrei', x + w - 4, y + 6.4, { size: 10, fett: true, farbe: AUFNAVY, align: 'right' }); doc.__y += band + luecke; continue; }
    flaeche(doc, k.heim ? BLAU : GRAU, x + w - 29, y + 2, 26, 5.5, 1); text(doc, k.heim ? 'HEIMSPIEL' : 'AUSWÄRTS', x + w - 16, y + 5.95, { size: 8.5, fett: true, farbe: WEISS, align: 'center' });
    flaeche(doc, HELL, x, oben, links, zh * 8);
    // Paarung wie im Beitrag: Heim links, Gast rechts, dazwischen die Uhrzeit
    const m = 25, seite = (sx, verein, logo) => {
      if (logo) setzeBild(doc, logo, sx + m / 2 - 6.5, oben + 3.5, 13);
      const z = namenszeilen(doc, verein, m - 1, 8.5).slice(0, 3); z.forEach((t, i) => titel(doc, t, sx + m / 2, oben + (logo ? 20.4 : 13.5 - z.length * 1.8) + i * 3.7, { size: 8.5, align: 'center', max: m }));
    };
    seite(x + 1, k.heim ? 'SKC Nordrach' : k.gegner, k.heim ? k.logos.wir : k.logos.sie); seite(x + links - m - 1, k.heim ? k.gegner : 'SKC Nordrach', k.heim ? k.logos.sie : k.logos.wir);
    flaeche(doc, NAVY, x + 27.5, oben + 3.5, links - 55, 17.5, 2);
    titel(doc, k.zeit || 'Zeit offen', x + links / 2, oben + (k.zeit ? 13.2 : 13.8), { size: k.zeit ? 22 : 13, farbe: WEISS, align: 'center' }); if (k.tag) text(doc, k.tag, x + links / 2, oben + 18.2, { size: 8, fett: true, farbe: WEISS, align: 'center', max: links - 57 });
    // Zeiten nebeneinander, der Ort steht unten im grauen Feld
    linie(doc, x + 4, x + links - 4, oben + 30.5);
    k.zeiten.forEach(([uhr, was], i) => { titel(doc, uhr, x + 4 + i * 47, oben + 39, { size: 19 }); 
      umbruch(doc, was, 44, { size: 9.5, fett: true }).slice(0, 3).forEach((t, n) => text(doc, t, x + 4 + i * 47, oben + 43.8 + n * 3.9, { size: 9.5, fett: true, max: 44 })); });
    k.ort.filter(Boolean).reverse().forEach((t, i, l) => { const kopf = i === l.length - 1; text(doc, t, x + 4, unten - 3.6 - i * 4.2, { size: 9, fett: kopf, farbe: kopf ? NAVY : GRAU, max: links - 8 }); });
    // Namen; eine Notiz steht rechts daneben, lange auf zwei Zeilen
    const lx = x + links + 5, rx = x + w, platzN = rx - lx - 14;
    k.leute.forEach((p, i) => {
      const mitte = oben + zh * (i + 0.5);
      if (typeof p.nr === 'number') titel(doc, p.nr, lx, mitte + 2.2, { size: 15, farbe: GRAU }); else text(doc, p.nr, lx, mitte + 1.3, { size: 9, farbe: GRAU });
      schrift(doc, { size: 13, fett: true });
      const daneben = p.info ? Math.max(32, platzN - doc.getTextWidth(rein(doc, p.name)) - 4) : 0, notiz = p.info ? umbruch(doc, p.info, daneben, { size: 9 }).slice(0, 2) : [];
      notiz.forEach((t, j) => text(doc, t, rx, mitte + 1.2 + (j - (notiz.length - 1) / 2) * 3.5, { size: 9, farbe: GRAU, align: 'right' }));
      text(doc, p.name, lx + 14, mitte + 1.6, { size: 13, fett: true, max: platzN - (daneben ? Math.min(daneben, 32) + 3 : 0) });
      linie(doc, lx, rx, oben + zh * (i + 1));
    });
    if (k.hinweis) {
      flaeche(doc, HELL, x, unten, w, streifen(k)); linie(doc, x, x + w, unten);
      const z = umbruch(doc, `Hinweis: ${k.hinweis}`, w - 8, { size: 9.5, fett: true }), eng = z.length > 1;   // höchstens zwei Zeilen
      (eng ? umbruch(doc, `Hinweis: ${k.hinweis}`, w - 8, { size: 8, fett: true }).slice(0, 2) : z).forEach((t, i, l) => text(doc, t, x + 4, unten + (l.length > 1 ? 3.1 + i * 3 : 4.6), { size: eng ? 8 : 9.5, fett: true }));
    }
    doc.__y = unten + streifen(k) + luecke;
  }
}

// ----- Spielbericht und Wurfliste eines Heimspiels; ein Spieler: { name, sp, mp, saetze: [{ k, v, f, w: [Würfe], r: [Nummern der Würfe, die ein Bild räumen] }] } -----
const summeVon = (l, f) => l.reduce((a, x) => a + (f(x) ?? 0), 0);
const holzVon = p => summeVon(p.saetze, s => s?.k);
// Aufbau wie die TV-Ansicht des Livetickers: links Nordrach, rechts der Gegner gespiegelt, je Duell eine Zeile mit Sätzen, Satzpunkten (SP),
// Kegeln und in der Mitte den Mannschaftspunkten (MP). Grün gewonnen, grau verloren, blau unentschieden. teams: [{ name, spieler, zusatz, punkte }, …]
function spielbericht(doc, teams) {
  const w = breite(doc), m = w / 2, n = teams[0].spieler.length, kopf = 7, summe = 45;
  const h = Math.min(27, (hoehe(doc) - UNTEN - doc.__y - kopf - summe) / n);   // sechs Duelle füllen genau eine Seite
  const X = { kegel: 26, sp: 41.5, satz: [89, 77, 65, 53] };   // Abstand der Spalten von der Mitte
  const an = (s, x) => m + (s ? 1 : -1) * x, farbe = (a, b) => a > b ? GRUEN : a < b ? GRAU : BLAU;
  const volle = l => l.some(e => e.v == null) ? null : summeVon(l, e => e.v);
  // „1 : 0“ mit eigener Farbe je Seite
  const stand = (a, b, y, size) => {
    if (a == null || b == null) return;
    titel(doc, ':', m, y - size * 0.02, { size, align: 'center' });
    titel(doc, komma(a), m - size * 0.09, y, { size, farbe: farbe(a, b), align: 'right' }); titel(doc, komma(b), m + size * 0.09, y, { size, farbe: farbe(b, a) });
  };
  flaeche(doc, HELL, 0, doc.__y - 5, w, kopf + 2.5);
  const oben = (x, t) => text(doc, t, x, doc.__y + 0.7, { size: 9, fett: true, farbe: GRAU, align: 'center' });
  [0, 1].forEach(s => { X.satz.forEach((x, j) => oben(an(s, x), j + 1)); oben(an(s, X.sp), 'SP'); oben(an(s, X.kegel), 'Kegel'); }); oben(m, 'MP');
  doc.__y += kopf - 2.5;
  for (let i = 0; i < n; i++) {
    const y = doc.__y + (h - 22.5) / 2, p = teams.map(t => t.spieler[i]), ges = p.map(holzVon);
    p.forEach((x, s) => {
      const alle = x.saetze.filter(Boolean), v = volle(alle), aussen = s ? w - RAND : RAND, align = s ? 'right' : 'left';
      text(doc, x.name || (s ? `Gast ${i + 1}` : `Nordrach ${i + 1}`), aussen, y + 5, { size: 12, fett: true, align, max: 62 });
      x.saetze.forEach((e, j) => {
        const k = e?.k, g = p[1 - s].saetze[j]?.k ?? 0;
        text(doc, k ?? '–', an(s, X.satz[j]), y + 13.2, { size: 13, fett: k > g, farbe: k == null ? GRAU : farbe(k, g), align: 'center' });
      });
      text(doc, x.sp == null ? '–' : komma(x.sp), an(s, X.sp), y + 13.2, { size: 11, fett: true, align: 'center' });
      titel(doc, ges[s], an(s, X.kegel), y + 14.5, { size: 23, farbe: ges[s] < ges[1 - s] ? GRAU : NAVY, align: 'center' });
      text(doc, `${v == null ? '' : `Volle ${v}   Abräumen ${ges[s] - v}   `}Fehlwürfe ${summeVon(alle, e => e.f)}`, aussen, y + 19.3, { size: 8.5, farbe: GRAU, align });
    });
    stand(p[0].mp, p[1].mp, y + 14.5, 23);
    doc.__y += h;
    if (i < n - 1) linie(doc, 0, w, doc.__y);
  }
  // Summen der Mannschaften
  const y = doc.__y; flaeche(doc, [230, 235, 247], 0, y, w, 32);
  const kegel = teams.map(t => summeVon(t.spieler, holzVon));
  teams.forEach((t, s) => {
    const alle = t.spieler.flatMap(p => p.saetze.filter(Boolean)), v = volle(alle), d = kegel[s] - kegel[1 - s], aussen = s ? w - RAND : RAND, align = s ? 'right' : 'left';
    text(doc, t.name, aussen, y + 7, { size: 11.5, fett: true, align, max: 80 });
    [['Volle', v ?? '–'], ['Abr.', v == null ? '–' : kegel[s] - v], ['Fehlw.', summeVon(alle, e => e.f)], ['Diff.', d > 0 ? `+${d}` : d < 0 ? `–${-d}` : 0], ['SP', komma(summeVon(t.spieler, p => p.sp))]].forEach(([was, z], j) => {
      const x = an(s, 90 - j * 12);
      text(doc, was, x, y + 15, { size: 8.5, fett: true, farbe: GRAU, align: 'center' }); text(doc, z, x, y + 21, { size: 10, fett: true, align: 'center' });
    });
    titel(doc, kegel[s], an(s, X.kegel), y + 20.5, { size: 25, farbe: d < 0 ? GRAU : NAVY, align: 'center' });
  });
  stand(teams[0].punkte, teams[1].punkte, y + 20.5, 25);
  const paar = f => teams.map(t => komma(f(t))).join(' : ');
  text(doc, `Duelle ${paar(t => summeVon(t.spieler, p => p.mp))},  Kegel ${paar(t => t.zusatz ?? 0)}`, m, y + 27.5, { size: 8.5, farbe: GRAU, align: 'center' });
  doc.__y = y + 33;
}
const kachel = (doc, s, n, x, y, b, h, size) => {
  const k = s?.w?.[n], strich = k !== 9 && s?.r?.includes(n + 1) ? h * 0.13 : 0;
  if (k === 0) { doc.setDrawColor(...ROT); doc.setLineWidth(0.45); doc.roundedRect(x + 0.25, y + 0.25, b - 0.5, h - 0.5, 0.8, 0.8, 'S'); } else {
    if (strich) flaeche(doc, GRUEN, x, y + h - strich - 0.8, b, strich + 0.8, 0.8);
    flaeche(doc, k === 9 ? NAVY : HELL, x, y, b, h - strich, 0.8);
  }
  text(doc, k ?? '–', x + b / 2, y + h / 2 + size * 0.125, { size, fett: true, farbe: k === 9 ? WEISS : k === 0 ? ROT : NAVY, align: 'center' });
};
const wurfWerte = p => { const alle = p.saetze.filter(Boolean); return { neun: alle.flatMap(s => s.w ?? []).filter(k => k === 9).length, fehl: summeVon(alle, s => s.f), volle: alle.some(s => s.v == null) ? null : summeVon(alle, s => s.v) }; };
// Ein Spieler: große Kacheln wie unter „Ergebnisse“ im Training; eine Mannschaft: je Satz eine Zeile, sechs Spieler auf einer Seite
function wurfliste(doc, spieler) {
  const w = breite(doc);
  if (spieler.length === 1) {
    const [p] = spieler, z = wurfWerte(p), g = 1.4, b = (w - 2 * RAND - 14 * g) / 15, h = 10.2;
    text(doc, p.name, RAND, doc.__y + 5, { size: 17, fett: true }); doc.__y += 11;
    kennzahlen(doc, [[holzVon(p), 'Kegel'], [z.volle ?? '–', 'Volle'], [z.volle == null ? '–' : holzVon(p) - z.volle, 'Abräumen'], [z.neun, 'Neuner'], [z.fehl, 'Fehlwürfe']]);
    p.saetze.forEach((s, j) => {
      const y = doc.__y; text(doc, `Satz ${j + 1}`, RAND, y + 4, { size: 11.5, fett: true }); text(doc, s?.k ?? '–', w - RAND, y + 4, { size: 11.5, fett: true, align: 'right' });
      Array.from({ length: 30 }, (_, n) => kachel(doc, s, n, RAND + n % 15 * (b + g), y + 6 + Math.floor(n / 15) * (h + g), b, h, 12));
      doc.__y = y + 6 + 2 * h + g + 6;
    });
    return;
  }
  const b = 4.95, g = 0.5, x0 = RAND + 13, lx = n => x0 + n * (b + g) + (n > 14 ? 3 : 0), h = 4.9, hoch = 33;
  spieler.forEach((p, i) => {
    platz(doc, hoch);
    const y = doc.__y, z = wurfWerte(p);
    if (i && y > OBEN2) linie(doc, 0, w, y - 2.4, HELL, 1.1);
    text(doc, p.name, RAND, y + 4, { size: 12, fett: true }); const r = titel(doc, holzVon(p), w - RAND, y + 4.6, { size: 16, align: 'right' });
    text(doc, `${z.volle == null ? '' : `Volle ${z.volle}, Abräumen ${holzVon(p) - z.volle}, `}Fehlwürfe ${z.fehl}, Neuner ${z.neun}`, w - RAND - r - 5, y + 4, { size: 9, farbe: GRAU, align: 'right' });
    p.saetze.forEach((s, j) => {
      const o = y + 7.2 + j * (h + 0.65);
      text(doc, `Satz ${j + 1}`, RAND, o + 3.5, { size: 8.5, farbe: GRAU });
      Array.from({ length: 30 }, (_, n) => kachel(doc, s, n, lx(n), o, b, h, 8.5));
      text(doc, s?.k ?? '–', w - RAND, o + 3.5, { size: 10, fett: true, align: 'right' });
    });
    doc.__y = y + hoch;
  });
}

// Beides steht auch im Liveticker-Programm am Streaming-PC (dieselbe Datei wie dort pdf/pdf.js), deshalb ist hier alles beisammen.
// spiel: { teams: [Nordrach, Gegner], mannschaft, gegner, logo: Pfad oder '', wann, tag: '2027-01-09' }, Namen am PC als „Nachname, Vorname“
const spielerName = (p, i) => String(p.name || `Spieler ${i + 1}`).replace(/^([^,]+), *([^,]+)$/, '$2 $1');
const maske = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Auswahl für die Wurfliste: ganze Mannschaft („0“, „1“) oder ein Spieler („1-3“)
export const wurflisteWahl = ({ teams, gegner }) => teams.map((t, i) => { const n = maske(i ? gegner : 'Nordrach'); return `<optgroup label="${n}"><option value="${i}">${n}, alle Spieler</option>${t.spieler.map((p, j) => `<option value="${i}-${j}">${maske(spielerName(p, j))}</option>`).join('')}</optgroup>`; }).join('');
// Ohne „wer“ der Spielbericht, sonst die Wurfliste
export async function spielPdf({ teams: roh, mannschaft, gegner, logo, wann, tag }, wer = '') {
  const teams = roh.map((t, i) => ({ ...t, name: i ? gegner : 'SKC Nordrach', spieler: t.spieler.map((p, j) => ({ ...p, name: spielerName(p, j) })) }));
  const holz = teams.map(t => summeVon(t.spieler, holzVon)), d = holz[0] - holz[1], [i, j] = wer.split('-').map(Number), leute = !wer ? [] : j == null ? teams[i].spieler : [teams[i].spieler[j]];
  const art = wer ? 'Wurfliste' : 'Spielbericht', fuer = !wer || j == null && i ? gegner : j == null ? 'Nordrach' : leute[0].name;
  const logos = await Promise.all([bild('icons/icon-192.png'), logo ? bild(logo, true).catch(() => null) : null]);
  await pdf({ titel: art, unter: `${mannschaft ? `${mannschaft} ` : 'Nordrach '}gegen ${gegner}`, rechts: wann, datei: `${art}_${fuer.replace(/[^\wäöüÄÖÜß-]+/g, '_')}_${tag}.pdf`,
    paarung: { heim: `Nordrach ${mannschaft ?? ''}`.trim(), gast: gegner, logos, punkte: teams.every(t => t.punkte != null) ? teams.map(t => t.punkte) : null, holz, unten: d ? `${Math.abs(d)} Kegel ${d > 0 ? 'Vorsprung' : 'Rückstand'}` : 'Gleichstand' } }, doc => {
    if (wer) { wurfliste(doc, leute); hinweis(doc, 'Dunkel ist eine Neun, rot umrandet ein Fehlwurf, grün unterstrichen ein geräumtes Bild. Von den Anzeigetafeln gelesen.'); }
    else { spielbericht(doc, teams); hinweis(doc, 'SP: Satzpunkte, MP: Mannschaftspunkte. Grün gewonnen, blau unentschieden. Von den Anzeigetafeln gelesen, maßgeblich ist der amtliche Spielbericht.'); }
  });
}
