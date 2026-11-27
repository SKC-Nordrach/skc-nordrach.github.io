// Liest Spielberichte von kegel-sport.info (PDF) aus.
// pdfjs wird übergeben, damit der Code im Browser und in Node (Tests) läuft.
const WURF_PRO_BAHN = 30;

export function mannschaftAusTeamname(team) {
  // "SKC Nordrach 1" = Männer 1 (1), "SKC Nordrach X1" = Mixed 1 (2), "SKC Nordrach X2" = Mixed 2 (3)
  const m = team.match(/Nordrach\s+(X?)(\d+)/i);
  if (!m) return null;
  if (!m[1]) return Number(m[2]) === 1 ? 1 : null;
  return { 1: 2, 2: 3 }[Number(m[2])] ?? null;
}

export async function parseSpielbericht(pdfjs, data, vereinsname = 'SKC Nordrach') {
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const items = (await page.getTextContent()).items
    .filter(i => i.str.trim())
    .map(i => ({ x: i.transform[4], y: i.transform[5], s: i.str.trim() }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of items) {
    const r = rows.find(r => Math.abs(r.y - it.y) < 2.5);
    r ? r.items.push(it) : rows.push({ y: it.y, items: [it] });
  }
  rows.forEach(r => r.items.sort((a, b) => a.x - b.x));
  const find = s => items.find(i => i.s === s);
  const below = lbl => {
    const l = find(lbl); if (!l) return null;
    const c = items.filter(i => i.y < l.y && l.y - i.y < 20 && Math.abs(i.x - l.x) < 15).sort((a, b) => b.y - a.y);
    return c[0]?.s ?? null;
  };
  const kopf = {
    liga: below('Liga'), spiel_id: below('Spiel-ID'), datum: below('Datum'),
    spieltag: Number(below('Spieltag')), spielort: below('Spielort'), beginn: below('Spielbeginn'),
  };
  const heimLbl = find('Heim');
  if (!heimLbl || !kopf.spiel_id) throw new Error('Das sieht nicht wie ein Spielbericht von kegel-sport.info aus.');
  const teamRow = rows.find(r => r.y < heimLbl.y && heimLbl.y - r.y < 25);
  kopf.heim = teamRow.items[0].s;
  kopf.gast = teamRow.items[teamRow.items.length - 1].s;
  const seite = kopf.heim.startsWith(vereinsname) ? 'heim' : kopf.gast.startsWith(vereinsname) ? 'gast' : null;
  if (!seite) throw new Error(`Weder ${kopf.heim} noch ${kopf.gast} ist ${vereinsname}.`);
  kopf.seite = seite;
  kopf.unser_team = seite === 'heim' ? kopf.heim : kopf.gast;
  kopf.gegner = seite === 'heim' ? kopf.gast : kopf.heim;
  kopf.mannschaft = mannschaftAusTeamname(kopf.unser_team);

  const mitte = 300;
  const meineSeite = i => (seite === 'heim' ? i.x < mitte : i.x > mitte - 5);
  const kopfzeilen = rows.filter(r => r.items.some(i => i.s.startsWith('Spieler / PassNr')));
  const ende = rows.find(r => r.items.some(i => i.s === 'Mannschaftsführer'));
  const ergebnisse = [], warnungen = [];

  kopfzeilen.forEach((kz, k) => {
    const yEnd = (kopfzeilen[k + 1] ?? ende).y;
    const colX = {};
    for (const l of kz.items) if (['Volle', 'Abr.', 'Fw.', 'Ges.'].includes(l.s) && meineSeite(l)) colX[l.s] = l.x;
    const block = rows.filter(r => r.y < kz.y && r.y > yEnd);
    const namen = [], werte = [];
    let abWurf = null;
    for (const r of block) {
      const its = r.items.filter(meineSeite);
      for (const i of its) {
        if (/^[A-Za-zÄÖÜäöüßéèáàčćšžřýíóúňť'-].*,\s*\S/.test(i.s)) namen.push(i.s);
        const w = i.s.match(/ab\s+Wurf\s+(\d+)/i); if (w) abWurf = Number(w[1]);
      }
      const v = {};
      for (const [lbl, x] of Object.entries(colX)) {
        const hit = its.find(i => /^\d+$/.test(i.s) && Math.abs(i.x - x) < 12);
        if (hit) v[lbl] = Number(hit.s);
      }
      if (v['Ges.'] !== undefined) werte.push({ volle: v['Volle'] ?? 0, abr: v['Abr.'] ?? 0, fw: v['Fw.'] ?? 0, ges: v['Ges.'] });
    }
    const summe = werte.pop();
    const bahnen = werte;
    const name = n => n.replace(/\s*,\s*/, ' ').replace(/\s+/g, ' ').trim(); // "Roth, Marcel" -> "Roth Marcel"
    const sum = (arr, f) => arr.reduce((a, b) => a + b[f], 0);
    if (!summe || bahnen.length !== 4 || sum(bahnen, 'ges') !== summe.ges)
      warnungen.push(`Block ${k + 1} (${namen.join(' / ')}): Bahnen passen nicht zur Summe, bitte prüfen.`);

    if (namen.length <= 1) {
      ergebnisse.push({ name: name(namen[0] ?? `Unbekannt ${k + 1}`), gewertet: true, ...summe, bahnen: bahnen.length });
    } else {
      // Auswechslung: Spiel zählt nicht zum Schnitt, nur die Fehlwürfe werden pro Spieler gezählt
      let split = abWurf ? (abWurf - 1) / WURF_PRO_BAHN : null;
      const sauber = Number.isInteger(split) && split > 0 && split < bahnen.length;
      if (!sauber) {
        warnungen.push(`Auswechslung ${namen.join(' / ')}: Wechselzeitpunkt nicht auf Bahnwechsel (ab Wurf ${abWurf ?? '?'}). Fehlwürfe bitte von Hand aufteilen.`);
        split = Math.ceil(bahnen.length / 2);
      }
      const teile = [bahnen.slice(0, split), bahnen.slice(split)];
      namen.slice(0, 2).forEach((n, idx) => ergebnisse.push({
        name: name(n), gewertet: false, volle: sum(teile[idx], 'volle'), abr: sum(teile[idx], 'abr'),
        fw: sum(teile[idx], 'fw'), ges: sum(teile[idx], 'ges'), bahnen: teile[idx].length, ab_wurf: abWurf, pruefen: !sauber,
      }));
    }
  });
  return { ...kopf, ergebnisse, warnungen };
}
