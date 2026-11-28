// PDF-Export mit jsPDF und jsPDF-AutoTable (werden erst beim ersten Export geladen)
const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
const AUTOTABLE_URL = 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js';
const BLAU = [31, 56, 100];
let geladen = null;

function ladeSkript(src) {
  return new Promise((ok, fehler) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fehler(new Error('PDF-Werkzeug konnte nicht geladen werden. Bist du online?'));
    document.head.append(s);
  });
}

async function bildAlsDataUrl(pfad) {
  const blob = await (await fetch(pfad)).blob();
  return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
}

// Neues Dokument mit Logo, Titel und Untertitel
export async function neuesPdf(titel, untertitel = '', quer = false) {
  if (!geladen) geladen = (async () => { await ladeSkript(JSPDF_URL); await ladeSkript(AUTOTABLE_URL); })();
  try { await geladen; } catch (e) { geladen = null; throw e; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: quer ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  try { doc.addImage(await bildAlsDataUrl('icons/icon-192.png'), 'PNG', 10, 8, 17, 17); } catch { /* ohne Logo weiter */ }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...BLAU);
  doc.text(titel, 31, 15);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  if (untertitel) doc.text(untertitel, 31, 21);
  doc.setTextColor(0);
  doc.__y = 30;
  return doc;
}

// Tabelle unter den bisherigen Inhalt setzen
export function tabelle(doc, optionen) {
  doc.autoTable({
    startY: doc.__y, theme: 'grid', margin: { left: 10, right: 10 },
    styles: { fontSize: 8.5, cellPadding: 1.6, lineColor: [210, 215, 225], lineWidth: 0.2, valign: 'middle' },
    headStyles: { fillColor: BLAU, textColor: 255, fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [246, 248, 252] },
    ...optionen,
  });
  doc.__y = doc.lastAutoTable.finalY + 6;
}

export function ueberschrift(doc, text) {
  if (doc.__y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); doc.__y = 15; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...BLAU);
  doc.text(text, 10, doc.__y); doc.setTextColor(0); doc.setFont('helvetica', 'normal');
  doc.__y += 3;
}

export function absatz(doc, text) {
  doc.setFontSize(8.5); doc.setTextColor(90);
  const zeilen = doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 20);
  doc.text(zeilen, 10, doc.__y + 3); doc.__y += zeilen.length * 4 + 3; doc.setTextColor(0);
}

// Fußzeile mit Datum und Seitenzahl, dann herunterladen
export function speichern(doc, dateiname) {
  const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  const stand = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(130);
    doc.text(`SKC Nordrach · erstellt am ${stand} Uhr`, 10, h - 6);
    doc.text(`Seite ${i} von ${n}`, w - 10, h - 6, { align: 'right' });
  }
  doc.save(dateiname);
}
