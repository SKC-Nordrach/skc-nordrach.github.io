// Parser für die Liga-Tabelle von kegel-sport.info / SKVS (PDF "Tabelle", z. B. srrs_tabelle_..._lm.pdf).
// Liefert Liga, Saison, Spieltag, Ergebnisse des Spieltags, Tabelle (Gesamt/Heim/Auswärts) und den nächsten Spieltag.

const zahl = s => s == null ? null : Number(String(s).replace(',', '.'));

async function seitenItems(pdfjs, data) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const seiten = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    seiten.push(tc.items.filter(i => i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] })));
  }
  return seiten;
}

// Elemente zu Zeilen zusammenfassen (gleiche Höhe ± 2.5)
function zeilen(items) {
  const z = [];
  for (const it of items.slice().sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = z.find(r => Math.abs(r.y - it.y) <= 2.5);
    if (l) l.items.push(it); else z.push({ y: it.y, items: [it] });
  }
  z.forEach(l => l.items.sort((a, b) => a.x - b.x));
  return z.sort((a, b) => b.y - a.y);
}

export async function parseLigaTabelle(pdfjs, data) {
  const seiten = await seitenItems(pdfjs, data);
  const items = seiten.find(s => s.some(i => i.s === 'Pl.') && s.some(i => i.s === 'TabP'));
  if (!items) throw new Error('Keine Tabelle im PDF gefunden');
  const finde = re => items.find(i => re.test(i.s));
  const runde = finde(/^Spielrunde \d{4}\/\d{4}$/);
  const saison = runde?.s.replace('Spielrunde ', '') ?? '';
  const liga = runde ? (items.find(i => Math.abs(i.y - runde.y) < 3 && i.x < runde.x - 50)?.s ?? '') : '';
  const stZeile = finde(/^\d+\. Spieltag/);
  const spieltag = stZeile ? +stZeile.s.match(/^(\d+)/)[1] : null;
  const stand = finde(/^Stand: /)?.s.replace('Stand: ', '') ?? finde(/^Letzte Änderung: /)?.s.replace('Letzte Änderung: ', '') ?? '';

  // Ergebnisse des Spieltags
  const kopfHeim = items.find(i => i.s === 'Heim' && stZeile && i.y < stZeile.y);
  const kopfGast = items.find(i => i.s === 'Gast' && kopfHeim && Math.abs(i.y - kopfHeim.y) < 3);
  const kopfMP = items.find(i => i.s === 'MannP.' && kopfHeim && Math.abs(i.y - kopfHeim.y) < 3);
  const gesamt = items.find(i => i.s === 'Gesamt');
  const begegnungen = [];
  if (kopfHeim && kopfGast && kopfMP && gesamt) {
    for (const l of zeilen(items.filter(i => i.y < kopfHeim.y - 3 && i.y > gesamt.y + 3))) {
      const heim = l.items.filter(i => i.x < kopfGast.x - 5).map(i => i.s).join(' ');
      const gast = l.items.filter(i => i.x >= kopfGast.x - 5 && i.x < kopfMP.x - 10).map(i => i.s).join(' ');
      const werte = l.items.filter(i => i.x >= kopfMP.x - 10).map(i => i.s);
      const erg = werte.filter(w => /^[\d,]+:[\d,]+$/.test(w));
      if (heim && gast) {
        // neue Begegnung; ohne Ergebnis steht dort ein Status wie "Spielbeginn: So. 29.11. 11:00"
        const [mp, sp, kegel] = erg;
        begegnungen.push({ heim, gast, mp: mp ?? '', sp: sp ?? '', kegel: kegel ?? '', status: erg.length ? '' : werte.join(' '), ort: '', hinweis: '' });
      } else if (begegnungen.length) {
        // Folgezeile: Spielort und ggf. Hinweis
        const b = begegnungen[begegnungen.length - 1];
        if (heim && !b.ort) b.ort = heim;
        const rest = l.items.filter(i => i.x >= kopfGast.x - 5).map(i => i.s).join(' ');
        if (rest) b.hinweis = rest;
      }
    }
  }

  // Tabelle
  const kopfPl = items.find(i => i.s === 'Pl.');
  const kopfTeam = items.find(i => i.s === 'Team' && Math.abs(i.y - kopfPl.y) < 3);
  const gruppen = ['Heim', 'Auswärts'].map(t => items.find(i => i.s === t && gesamt && Math.abs(i.y - gesamt.y) < 3));
  const grenzeHeim = gruppen[0] ? gruppen[0].x - 55 : 310, grenzeAusw = gruppen[1] ? gruppen[1].x - 45 : 432;
  const ende = finde(/^Letzte Änderung/) ?? finde(/^Nächster Spieltag/);
  const block = werte => {
    const r = { sp: null, kegel: null, mp: null, diff: null, tp: '' };
    for (const w of werte) {
      if (/^\d+:\d+$/.test(w)) r.tp = w;
      else if (/^[+-][\d,]+$/.test(w)) r.diff = zahl(w);
      // erste Kommazahl = Mannschaftspunkte, zweite (z. B. "0,0" ohne Vorzeichen) = Differenz
      else if (/^\d+,\d+$/.test(w)) { if (r.mp == null) r.mp = zahl(w); else r.diff = zahl(w); }
      else if (/^\d{3,4}$/.test(w) && r.sp != null) r.kegel = +w;
      else if (/^\d{1,2}$/.test(w) && r.sp == null) r.sp = +w;
      else if (/^\d{3,4}$/.test(w)) r.kegel = +w;
    }
    return r;
  };
  const tabelle = [];
  for (const l of zeilen(items.filter(i => i.y < kopfPl.y - 3 && (!ende || i.y > ende.y + 3)))) {
    const pl = l.items.find(i => i.x < kopfTeam.x - 5 && /^\d+$/.test(i.s));
    const sp = items.find(i => i.s === 'Sp.' && Math.abs(i.y - kopfPl.y) < 3);
    const teamEnde = (sp?.x ?? kopfTeam.x + 120) - 3;
    const team = l.items.filter(i => i.x >= kopfTeam.x - 5 && i.x < teamEnde).map(i => i.s).join(' ');
    if (!pl || !team) continue;
    const zahlen = l.items.filter(i => i.x >= teamEnde);
    tabelle.push({
      pl: +pl.s, team,
      gesamt: block(zahlen.filter(i => i.x < grenzeHeim).map(i => i.s)),
      heim: block(zahlen.filter(i => i.x >= grenzeHeim && i.x < grenzeAusw).map(i => i.s)),
      ausw: block(zahlen.filter(i => i.x >= grenzeAusw).map(i => i.s)),
    });
  }

  // Nächster Spieltag
  const naechsterKopf = finde(/^Nächster Spieltag$/);
  const stopp = finde(/^Staffelleitung$/) ?? finde(/^Stand: /);
  const naechster = [];
  if (naechsterKopf) {
    for (const l of zeilen(items.filter(i => i.y < naechsterKopf.y - 3 && (!stopp || i.y > stopp.y + 3)))) {
      const t = l.items.map(i => i.s);
      const datum = t.find(s => /^(Mo|Di|Mi|Do|Fr|Sa|So)\. \d/.test(s)) ?? '';
      const rest = t.filter(s => s !== datum);
      if (rest.length >= 2) naechster.push({ heim: rest[0], gast: rest[1], ort: rest[2] ?? '', datum });
    }
  }
  return { liga, saison, spieltag, stand, begegnungen, tabelle, naechster };
}
