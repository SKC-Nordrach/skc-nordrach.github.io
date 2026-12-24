// Auswertung einzelner Würfe mit Trainertipps, dieselbe Datei im Liveticker-Programm und in der Vereins-App.
// Ein Wurf: { n: Nummer im Satz (1–30), k: Kegel (null: nicht gesehen), s: Stand im Satz, vor: Kegel, die vorher standen, steht: die danach noch stehen, g: Gasse }.
// vor und steht sind null, wenn das Kegelbild nicht zu sehen war. g (r, l, v, x) fehlt, solange die Gasse nicht erkannt wird.
export const LINKS = [2, 4, 7], RECHTS = [3, 6, 8];
export const GASSEN = { r: 'Rechte Gasse', l: 'Linke Gasse', v: 'Voll auf den Vorderen', x: 'Am Vorderen vorbei' };
export const prozent = (a, b) => b ? Math.round(100 * a / b) : null;
const summe = (l, f) => l.reduce((s, x) => s + f(x), 0), schnitt = l => l.length ? summe(l, w => w.k) / l.length : null;
export const komma = x => x == null ? '–' : x.toFixed(1).replace('.', ',');
const nur = (bild, seite) => bild.length > 0 && bild.every(k => seite.includes(k));

export function werte(saetze) {
  const gespielt = saetze.filter(s => s?.length), alle = gespielt.flat().filter(w => w.k != null);
  // Kegel nach dem Stand der Tafel, damit ein übersehener Wurf nicht fehlt
  const kegel = gespielt.map(s => s.at(-1).s), volle = gespielt.map(s => s.filter(w => w.n <= 15).at(-1)?.s ?? 0);
  const abr = alle.filter(w => w.n > 15);
  const neun = alle.filter(w => w.n <= 15 || w.vor?.length === 9), gesehen = neun.filter(w => w.steht);
  const rest = abr.filter(w => w.vor && w.vor.length < 9);
  const treffer = f => { const l = rest.filter(w => f(w.vor)); return { n: l.length, t: l.filter(w => w.k).length }; };
  const mitGasse = neun.filter(w => GASSEN[w.g]);
  return {
    wurf: summe(gespielt, s => s.at(-1).n), kegel: summe(kegel, x => x), volle: summe(volle, x => x), abr: summe(kegel, x => x) - summe(volle, x => x),
    neuner: neun.filter(w => w.k === 9).length, fehl: alle.filter(w => !w.k).length,
    saetze: gespielt.map((s, i) => ({ wurf: s.at(-1).n, kegel: kegel[i] })),
    neun: neun.length, gesehen: gesehen.length, schnitt: schnitt(neun),
    // Anteil, mit dem ein Kegel nach einem Wurf auf neun Kegel stehen bleibt
    bleibt: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => [k, prozent(gesehen.filter(w => w.steht.includes(k)).length, gesehen.length)])),
    geraeumt: abr.filter(w => w.steht && !w.steht.length).length, anwurf: schnitt(abr.filter(w => w.vor?.length === 9)),
    links: treffer(v => nur(v, LINKS)), rechts: treffer(v => nur(v, RECHTS)), andere: treffer(v => !nur(v, LINKS) && !nur(v, RECHTS)),
    gasse: mitGasse.length ? Object.fromEntries(Object.keys(GASSEN).map(g => { const l = mitGasse.filter(w => w.g === g); return [g, { n: l.length, anteil: prozent(l.length, mitGasse.length), neuner: l.filter(w => w.k === 9).length, schnitt: schnitt(l) }]; })) : null,
  };
}

// Höchstens drei Hinweise, der mit den meisten verlorenen Kegeln zuerst. Jeder nennt seine Zahl und eine Übung.
// Grundlage: Trainerhandbuch des ÖSKB (Schrift 9) und TSG Weißwasser, „Anleitung zum Kegeln“.
export function tipps(saetze) {
  const a = werte(saetze), alle = saetze.filter(s => s?.length).flat().filter(w => w.k != null), aus = [];
  if (a.wurf < 60) return { tipps: [], hinweis: `Tipps gibt es ab 60 Würfen, bisher sind es ${a.wurf}.` };
  const dazu = (verlust, titel, befund, uebung) => aus.push({ verlust, titel, befund, uebung });

  // Abräumen: eine Seite deutlich schwächer
  const [l, r] = [a.links, a.rechts], ql = l.t / l.n, qr = r.t / r.n;
  if (l.n >= 8 && r.n >= 8 && Math.abs(ql - qr) >= .15) {
    const li = ql < qr, x = li ? l : r;
    dazu(Math.abs(ql - qr) * x.n * 1.5, `${li ? 'Linke' : 'Rechte'} Kegel abräumen`,
      `Links triffst du ${prozent(l.t, l.n)} %, rechts ${prozent(r.t, r.n)} %. ${x.n - x.t} deiner ${a.fehl} Fehlwürfe waren ${li ? 'links' : 'rechts'}.`,
      `Übung: 20 Würfe nur auf ${li ? '4 und 7' : '6 und 8'}. Den Startplatz seitlich verstellen und merken, der Aufsatzpunkt bleibt gleich.`);
  } else if (l.n + r.n + a.andere.n >= 20 && (l.t + r.t + a.andere.t) / (l.n + r.n + a.andere.n) < .6) {
    const n = l.n + r.n + a.andere.n, t = l.t + r.t + a.andere.t;
    dazu((.7 - t / n) * n * 1.5, 'Reste sicherer treffen', `Von ${n} Würfen auf einen Rest haben ${t} getroffen (${prozent(t, n)} %).`,
      'Übung: immer zuerst den Kegel anspielen, der am nächsten steht. Je 10 Würfe auf 4, 6, 7 und 8.');
  }

  // Volle: eine Seite bleibt oft stehen
  const anteil = s => summe(s, k => a.bleibt[k] ?? 0) / 3, al = anteil(LINKS), ar = anteil(RECHTS);
  if (a.gesehen >= 30 && Math.abs(al - ar) >= 12) {
    const li = al > ar, k = (li ? LINKS : RECHTS).reduce((x, y) => a.bleibt[y] > a.bleibt[x] ? y : x);
    dazu(Math.abs(al - ar) / 100 * 3 * a.gesehen * .5, `Mehr Wirkung nach ${li ? 'links' : 'rechts'}`,
      `Nach einem Wurf auf neun Kegel bleibt ${li ? 'links' : 'rechts'} mehr stehen, am häufigsten Kegel ${k} (${a.bleibt[k]} %). Oft kommt die Kugel dann zu weit ${li ? 'rechts' : 'links'} an, sieh das im Video nach.`,
      'Übung: 3 mal 10 Volle, den Startplatz jedes Mal um eine Drittel Fußbreite verstellen und die Kegel vergleichen.');
  }

  // Der Vordere bleibt stehen: die Gasse ist verfehlt
  const vorn = alle.filter(w => (w.n <= 15 || w.vor?.length === 9) && w.steht?.includes(1)), rein = alle.filter(w => (w.n <= 15 || w.vor?.length === 9) && w.steht && !w.steht.includes(1));
  if (vorn.length >= 4 && vorn.length / a.gesehen >= .06 && schnitt(rein) - schnitt(vorn) > 1)
    dazu(vorn.length * (schnitt(rein) - schnitt(vorn)), 'Den Vorderen treffen',
      `Bei ${vorn.length} Würfen blieb der Vordere stehen. Dann fallen im Schnitt ${komma(schnitt(vorn))} Kegel, sonst ${komma(schnitt(rein))}.`,
      'Übung: Blick auf einen festen Punkt drei bis vier Meter vor dir auf der Bahn, nicht auf die Kegel. 15 Würfe nur nach diesem Punkt.');

  // Gasse, sobald sie erkannt wird
  if (a.gasse) {
    const [x, y] = [a.gasse.r, a.gasse.l], re = x.n >= y.n, h = re ? x : y, n = re ? y : x, neben = 100 - h.anteil;
    if (h.n >= 15 && neben >= 30 && n.n >= 5 && h.schnitt - n.schnitt >= .3)
      dazu((h.schnitt - n.schnitt) * n.n, `Bei der ${re ? 'rechten' : 'linken'} Gasse bleiben`,
        `In deiner Gasse fallen ${komma(h.schnitt)} Kegel je Wurf, in der anderen ${komma(n.schnitt)}. ${neben} % gehen daneben.`,
        'Übung: 3 mal 10 Volle, nur die Treffer in der Gasse zählen, nicht die Kegel.');
  }

  // Nach einem Fehlwurf gleich noch einer
  const paare = saetze.flatMap(s => (s ?? []).slice(1).map((w, i) => [s[i], w])).filter(([v, w]) => w.n === v.n + 1 && w.n > 16 && v.k != null && w.k != null);
  const nach = paare.filter(([v]) => !v.k), sonst = paare.filter(([v]) => v.k), f = p => p.filter(([, w]) => !w.k).length / p.length;
  if (nach.length >= 8 && sonst.length >= 8 && f(nach) - f(sonst) >= .2)
    dazu((f(nach) - f(sonst)) * nach.length * 1.5, 'Nach einem Fehlwurf neu ansetzen',
      `Nach einem Fehlwurf ist auch der nächste zu ${Math.round(100 * f(nach))} % ein Fehlwurf, sonst zu ${Math.round(100 * f(sonst))} %.`,
      'Übung: Nach jedem Fehlwurf kurz zurücktreten, einmal durchatmen, dann derselbe Anlauf wie immer.');

  // Der letzte Satz fällt ab (nur bei vollen 120 Wurf)
  const je = saetze.filter(s => s?.at(-1)?.n === 30).map(s => s.at(-1).s);
  if (je.length >= 4 && je.length % 4 === 0) {
    const letzte = je.filter((_, i) => i % 4 === 3), davor = je.filter((_, i) => i % 4 !== 3), m = x => summe(x, y => y) / x.length;
    if (m(davor) - m(letzte) >= 12)
      dazu((m(davor) - m(letzte)) * letzte.length * .8, 'Im letzten Satz gleichmäßig bleiben',
        `Im vierten Satz fallen ${Math.round(m(letzte))} Kegel, davor im Schnitt ${Math.round(m(davor))}.`,
        'Übung: im Training die letzten 30 Wurf bewusst mit demselben Tempo im Anlauf spielen, ohne mehr Kraft.');
  }
  aus.sort((x, y) => y.verlust - x.verlust);
  return { tipps: aus.slice(0, 3), hinweis: aus.length ? '' : 'Keine auffällige Schwäche in diesen Würfen.' };
}
