// Liest die Liga-Einzelschnittliste von kegel-sport.info (PDF) aus.
// Spalten: Spieler, Club, Geb., G., Akl., dann je für Gesamt, Heim, Auswärts:
// Sp. Schnitt Min. Max. und „Letzte 3 Spiele“ Schnitt Min. Max.
export async function parseLigaliste(pdfjs, data) {
  const doc = await pdfjs.getDocument({ data }).promise;
  let liga = null, saison = null;
  const spieler = [];
  const zahl = s => Number(String(s).replace(/\./g, '').replace(',', '.'));

  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const items = (await page.getTextContent()).items.filter(i => i.str.trim())
      .map(i => ({ x: i.transform[4], r: i.transform[4] + i.width, y: i.transform[5], s: i.str.trim() }));
    const zeilen = [];
    for (const it of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const z = zeilen.find(z => Math.abs(z.y - it.y) < 2);
      z ? z.items.push(it) : zeilen.push({ y: it.y, items: [it] });
    }
    zeilen.forEach(z => z.items.sort((a, b) => a.x - b.x));

    const sz = items.find(i => /^Einzelschnittliste\s+\d{4}\/\d{4}/.test(i.s));
    if (sz && !saison) saison = sz.s.match(/\d{4}\/\d{4}/)[0];
    // Liganame steht rechts unter „präsentiert die Liga-Schnittliste“
    const praes = items.find(i => i.s.includes('Liga-Schnittliste'));
    if (praes && !liga) {
      const l = items.filter(i => i.y < praes.y && praes.y - i.y < 30 && i.x > praes.x - 150).sort((a, b) => b.y - a.y)[0];
      if (l) liga = l.s;
    }

    const kopf = zeilen.find(z => z.items.some(i => i.s === 'Spieler') && z.items.some(i => i.s === 'Club'));
    if (!kopf) continue;
    const xName = kopf.items.find(i => i.s === 'Spieler').x, xClub = kopf.items.find(i => i.s === 'Club').x;
    const xGeb = kopf.items.find(i => i.s === 'Geb.').x;
    const platzKopf = kopf.items.find(i => i.s === 'Platz');
    // 21 Zahlenspalten: 3 Blöcke x (Sp., Schnitt, Min., Max., Schnitt, Min., Max.), zugeordnet über den rechten Rand
    const spalten = kopf.items.filter(i => ['Sp.', 'Schnitt', 'Min.', 'Max.'].includes(i.s)).map(i => i.r);
    if (spalten.length !== 21) continue;

    for (const z of zeilen.filter(z => z.y < kopf.y)) {
      const nameIt = z.items.find(i => Math.abs(i.x - xName) < 4);
      const clubIt = z.items.find(i => Math.abs(i.x - xClub) < 4);
      if (!nameIt || !clubIt || !z.items.some(i => /^\d{1,2}\/\d{4}$/.test(i.s) && i.x > xGeb - 10)) continue;
      const werte = Array(21).fill(null);
      for (const it of z.items.filter(i => i.x > xGeb + 60 && /^\d+(,\d+)?$/.test(i.s))) {
        let best = 0;
        spalten.forEach((r, k) => { if (Math.abs(r - it.r) < Math.abs(spalten[best] - it.r)) best = k; });
        if (Math.abs(spalten[best] - it.r) < 9) werte[best] = zahl(it.s);
      }
      const block = o => ({ sp: werte[o] ?? 0, schnitt: werte[o + 1], min: werte[o + 2], max: werte[o + 3], l3: werte[o + 4] });
      const platzIt = platzKopf && z.items.find(i => /^\d+$/.test(i.s) && i.r < xName && i.r > platzKopf.x - 10);
      const g = block(0), h = block(7), a = block(14);
      spieler.push({
        platz: platzIt ? +platzIt.s : null,
        name: nameIt.s.replace(/\s+/g, ' '), club: clubIt.s.replace(/\s+/g, ' '),
        sp: g.sp, schnitt: g.schnitt, min: g.min, max: g.max, l3: g.l3,
        h_sp: h.sp, h_schnitt: h.schnitt, h_min: h.min, h_max: h.max, h_l3: h.l3,
        a_sp: a.sp, a_schnitt: a.schnitt, a_min: a.min, a_max: a.max, a_l3: a.l3,
      });
    }
  }
  if (!spieler.length) throw new Error('Keine Spieler gefunden. Ist das eine Einzelschnittliste von kegel-sport.info?');
  return { liga, saison, spieler };
}
