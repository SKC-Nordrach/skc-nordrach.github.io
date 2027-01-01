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
    // Satzpunkte (SP) und Mannschaftspunkt (MP) des Spielers: eigene Spalten mit Komma, der MP steht nur in einer Zeile des Blocks
    const pktX = {};
    for (const l of kz.items) if (['SP', 'MP'].includes(l.s) && meineSeite(l)) pktX[l.s] = l.x;
    const punkt = (its, x) => { const hit = x == null ? null : its.find(i => /^\d+,\d+$/.test(i.s) && Math.abs(i.x - x) < 8); return hit ? Number(hit.s.replace(',', '.')) : null; };
    let mp = null;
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
      mp ??= punkt(its, pktX.MP);
      if (v['Ges.'] !== undefined) werte.push({ volle: v['Volle'] ?? 0, abr: v['Abr.'] ?? 0, fw: v['Fw.'] ?? 0, ges: v['Ges.'], sp: punkt(its, pktX.SP) });
    }
    const summe = werte.pop();
    const bahnen = werte;
    if (summe) summe.mp = mp;
    const name = n => n.replace(/\s*,\s*/, ' ').replace(/\s+/g, ' ').trim(); // "Roth, Marcel" -> "Roth Marcel"
    const sum = (arr, f) => arr.reduce((a, b) => a + b[f], 0);
    if (!summe || bahnen.length !== 4 || sum(bahnen, 'ges') !== summe.ges)
      warnungen.push(`Block ${k + 1} (${namen.join(' / ')}): Bahnen passen nicht zur Summe, bitte prüfen.`);

    if (namen.length <= 1) {
      ergebnisse.push({ name: name(namen[0] ?? `Unbekannt ${k + 1}`), gewertet: true, ...summe, bahnen: bahnen.length });
    } else if (abWurf === 1) {
      // Wechsel schon vor dem ersten Wurf: der Eingewechselte hat alle 120 Wurf gespielt und zählt voll zum Schnitt,
      // der Ausgewechselte hat keinen Wurf gemacht und taucht nicht auf
      ergebnisse.push({ name: name(namen[1]), gewertet: true, ...summe, bahnen: bahnen.length });
      warnungen.push(`Wechsel vor dem ersten Wurf: ${name(namen[1])} hat alle 120 Wurf gespielt und zählt zum Schnitt, ${name(namen[0])} wird nicht gewertet.`);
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
        // Satzpunkte der selbst gespielten Bahnen; der Mannschaftspunkt gehört bei einer Auswechslung keinem allein
        sp: teile[idx].some(b => b.sp == null) ? null : sum(teile[idx], 'sp'), mp: null,
      }));
    }
  });
  kopf.mannschaftsergebnis = mannschaftsergebnis(rows, items, seite);
  return { ...kopf, ergebnisse, warnungen };
}

// Mannschaftsergebnis aus dem Fußbereich: Holz, Satzpunkte (SP), Mannschaftspunkte (MP), Tabellenpunkte (TP)
function mannschaftsergebnis(rows, items, seite) {
  const zahl = t => Number(String(t).replace(',', '.'));
  const naechstes = (row, x, tol = 14) => {
    const c = row?.items.filter(i => /^\d+(,\d+)?$/.test(i.s) && Math.abs(i.x - x) < tol).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    return c?.length ? zahl(c[0].s) : null;
  };
  const kopf = rows.find(r => r.items.some(i => i.s === 'Mannschaftsführer') && r.items.some(i => i.s === 'KP'));
  if (!kopf) return null;
  const spalten = l => kopf.items.filter(i => i.s === l).map(i => i.x).sort((a, b) => a - b);
  const [gesH, gesG] = spalten('Ges.'), [spH, spG] = spalten('SP');
  // Zahlenzeile direkt unter der Kopfzeile (Holz liegt manchmal 1-2 Punkte tiefer)
  const unter = rows.filter(r => r.y < kopf.y && kopf.y - r.y < 22);
  const finde = x => { for (const r of unter) { const v = naechstes(r, x); if (v != null) return v; } return null; };
  const tpKopf = rows.find(r => r.y < kopf.y && r.items.some(i => i.s === 'TP') && r.items.some(i => i.s === 'MP'));
  let tp = [null, null], mp = [null, null];
  if (tpKopf) {
    const tpx = tpKopf.items.filter(i => i.s === 'TP').map(i => i.x).sort((a, b) => a - b);
    const mpx = tpKopf.items.filter(i => i.s === 'MP').map(i => i.x).sort((a, b) => a - b);
    const darunter = rows.filter(r => r.y < tpKopf.y && tpKopf.y - r.y < 24);
    const f = x => { for (const r of darunter) { const v = naechstes(r, x); if (v != null) return v; } return null; };
    tp = [f(tpx[0]), f(tpx[1])]; mp = [f(mpx[0]), f(mpx[1])];
  }
  const h = { holz: finde(gesH), sp: finde(spH), tp: tp[0], mp: mp[0] };
  const g = { holz: finde(gesG), sp: finde(spG), tp: tp[1], mp: mp[1] };
  const [wir, gegner] = seite === 'heim' ? [h, g] : [g, h];
  return { holz_wir: wir.holz, holz_gegner: gegner.holz, sp_wir: wir.sp, sp_gegner: gegner.sp,
    mp_wir: wir.mp, mp_gegner: gegner.mp, tp_wir: wir.tp, tp_gegner: gegner.tp };
}
