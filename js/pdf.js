// PDF-Export mit jsPDF und jsPDF-AutoTable (werden erst beim ersten Export geladen)
const JSPDF_URL = new URL('./vendor/jspdf.umd.min.js', import.meta.url).href;   // Version 2.5.2, siehe js/vendor/README.md
const AUTOTABLE_URL = new URL('./vendor/jspdf.plugin.autotable.min.js', import.meta.url).href;   // Version 3.8.4
// Farben und Titelschrift wie in der App (js/design.js, css/app.css)
export const NAVY = [10, 31, 68], BLAU = [21, 70, 216], ORANGE = [255, 106, 19], GRAU = [91, 100, 114], HELL = [242, 244, 247], LINIE = [205, 211, 221];
let geladen = null;

function ladeSkript(src) {
  return new Promise((ok, fehler) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fehler(new Error('PDF-Werkzeug konnte nicht geladen werden. Bitte die App einmal mit Netz öffnen.'));
    document.head.append(s);
  });
}

// Bild als PNG (jsPDF kann kein WebP)
export async function bild(pfad) {
  const b = new Image(); b.src = pfad; await b.decode();
  const c = document.createElement('canvas'); c.width = b.naturalWidth; c.height = b.naturalHeight;
  c.getContext('2d').drawImage(b, 0, 0); return c.toDataURL('image/png');
}
async function base64(pfad) {
  const b = new Uint8Array(await (await fetch(pfad)).arrayBuffer()); let t = '';
  for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(t);
}
// Titelschrift Anton in Großbuchstaben; max: Schrift verkleinern, bis der Text in diese Breite (mm) passt
export function titel(doc, text, x, y, { size = 12, farbe = NAVY, max = 0, align = 'left' } = {}) {
  const t = String(text).toUpperCase();
  doc.setFont(doc.__titel ?? 'helvetica', doc.__titel ? 'normal' : 'bold'); doc.setFontSize(size);
  while (max && size > 6 && doc.getTextWidth(t) > max) doc.setFontSize(size -= 0.5);
  doc.setTextColor(...farbe); doc.text(t, x, y, { align });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(0);
}

// Neues Dokument: dunkler Kopf mit Logo und Vereinsname, darunter oranger Balken mit dem Titel
export async function neuesPdf(ueber, untertitel = '', quer = false) {
  if (!geladen) geladen = (async () => { await ladeSkript(JSPDF_URL); await ladeSkript(AUTOTABLE_URL); })();
  try { await geladen; } catch (e) { geladen = null; throw e; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: quer ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' }), w = doc.internal.pageSize.getWidth();
  try { doc.addFileToVFS('anton.ttf', await base64('css/fonts/anton.ttf')); doc.addFont('anton.ttf', 'Anton', 'normal'); doc.__titel = 'Anton'; } catch { /* ohne Titelschrift weiter */ }
  doc.setFillColor(...NAVY); doc.rect(0, 0, w, 18, 'F'); doc.setFillColor(...ORANGE); doc.rect(0, 18, w, 10, 'F');
  doc.setFillColor(255, 255, 255); doc.circle(17, 9, 7, 'F');
  try { doc.addImage(await bild('icons/icon-192.png'), 'PNG', 10, 2, 14, 14); } catch { /* ohne Logo weiter */ }
  const unter = untertitel.replace(/^SKC Nordrach( · )?/, '');
  titel(doc, 'SKC Nordrach', 28, unter ? 9.2 : 11.6, { size: 17, farbe: [255, 255, 255] });
  if (unter) { let g = 9; doc.setFontSize(g); while (g > 6.5 && doc.getTextWidth(unter) > w - 38) doc.setFontSize(g -= 0.5); doc.setTextColor(215, 223, 236); doc.text(unter, 28, 14.2); }
  titel(doc, ueber, 10, 25.4, { size: 17, farbe: [255, 255, 255], max: w - 20 });
  doc.__y = 34;
  return doc;
}

// Tabelle unter den bisherigen Inhalt setzen
export function tabelle(doc, optionen) {
  doc.autoTable({
    startY: doc.__y, theme: 'grid', margin: { left: 10, right: 10 },
    styles: { fontSize: 8.5, cellPadding: 1.6, lineColor: LINIE, textColor: NAVY, lineWidth: 0.2, valign: 'middle' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: HELL },
    ...optionen,
    ...(optionen.styles ? { styles: { lineColor: LINIE, textColor: NAVY, ...optionen.styles } } : {}),
  });
  doc.__y = doc.lastAutoTable.finalY + 6;
}

export function ueberschrift(doc, text) {
  doc.__y += 3;
  if (doc.__y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); doc.__y = 15; }
  doc.setFillColor(...ORANGE); doc.rect(10, doc.__y - 4.4, 1.6, 5.2, 'F');
  titel(doc, text, 13.6, doc.__y, { size: 13, max: doc.internal.pageSize.getWidth() - 24 });
  doc.__y += 3;
}

export function absatz(doc, text) {
  doc.setFontSize(8.5); doc.setTextColor(90);
  const zeilen = doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 20);
  if (doc.__y > 20 && doc.__y + zeilen.length * 4 > doc.internal.pageSize.getHeight() - 14) { doc.addPage(); doc.__y = 15; }
  doc.text(zeilen, 10, doc.__y + 3); doc.__y += zeilen.length * 4 + 3; doc.setTextColor(0);
}

// Fußzeile mit Datum und Seitenzahl, dann herunterladen
export function speichern(doc, dateiname) {
  const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  const stand = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) { doc.setFillColor(...NAVY); doc.rect(0, 0, w, 4, 'F'); doc.setFillColor(...ORANGE); doc.rect(0, 4, w, 1.2, 'F'); }
    doc.setFillColor(...ORANGE); doc.rect(10, h - 11, w - 20, 0.5, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GRAU);
    doc.text(`SKC Nordrach · erstellt am ${stand} Uhr`, 10, h - 6);
    doc.text(`Seite ${i} von ${n}`, w - 10, h - 6, { align: 'right' });
  }
  doc.save(dateiname);
}
