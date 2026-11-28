// Taktik-Rechner für Auswärtsspiele: Gegner stellt zuerst auf (Zettel), wir stellen dagegen.
// Reine Rechenlogik ohne Oberfläche.

export const SIGMA0 = 29;          // Streuung eines Spielers in Holz, aus unseren 103 Spielen ermittelt
const D2 = { 2: 1.128, 3: 1.693, 4: 2.059, 5: 2.326, 6: 2.534, 7: 2.704, 8: 2.847, 9: 2.970, 10: 3.078 };

// Mannschaft -> Liga in der Liga-Schnittliste
export const LIGA_VON = { 1: 'Landesliga Männer', 2: 'Bezirksklasse B', 3: 'Bezirksklasse 4er' };
export const spielerZahl = liga => /4er/i.test(liga ?? '') ? 4 : 6;

// "SKC Unterharmersbach X2" -> "SKC Unterharmersbach"
export const clubAusGegner = g => String(g ?? '').replace(/\s+(?:[XMFD]?\d+)$/i, '').trim();

const gueltig = (s, min, max) => s != null && min != null && max != null && s >= min - 1 && s <= max + 1;

// Erwartungswert und Streuung eines Spielers aus einer Zeile der Liga-Schnittliste.
// seite: 'h' (spielt zu Hause) oder 'a' (spielt auswärts). form: letzte 3 Spiele mitgewichten.
export function modellAusLiga(z, seite, form = false) {
  const ges = Number(z.schnitt);
  let mu = ges, quelle = 'Gesamtschnitt';
  const ns = z[seite + '_sp'] ?? 0, ss = z[seite + '_schnitt'] == null ? null : Number(z[seite + '_schnitt']);
  if (ns > 0 && gueltig(ss, z[seite + '_min'], z[seite + '_max'])) {
    mu = (ns * ss + 2 * ges) / (ns + 2);
    quelle = seite === 'h' ? 'Heimschnitt' : 'Auswärtsschnitt';
  }
  if (form && z.l3 != null && gueltig(Number(z.l3), z.min, z.max)) mu = 0.6 * mu + 0.4 * Number(z.l3);
  return { mu, sigma: streuung(z.sp, z.min, z.max), quelle, spiele: z.sp };
}

// Streuung aus Spannweite (Max - Min), mit Erfahrungswert gemischt, damit wenige Spiele nicht täuschen
export function streuung(n, min, max) {
  let s2 = SIGMA0 * SIGMA0;
  if (n >= 2 && max > min) {
    const s = (max - min) / D2[Math.min(n, 10)];
    s2 = ((n - 1) * s * s + 4 * SIGMA0 * SIGMA0) / (n - 1 + 4);
  }
  return Math.min(60, Math.max(15, Math.sqrt(s2)));
}

// Modell aus unseren eigenen Spielberichten (Ergebnisse mit ges, heim)
export function modellAusErgebnissen(erg, form = false) {
  const g = erg.filter(e => e.gewertet !== false && e.ges > 0);
  if (!g.length) return null;
  const mittel = a => a.reduce((x, e) => x + e.ges, 0) / a.length;
  const ges = mittel(g), aus = g.filter(e => !e.heim);
  let mu = aus.length ? (aus.length * mittel(aus) + 2 * ges) / (aus.length + 2) : ges;
  if (form && g.length >= 3) {
    const l3 = g.slice().sort((a, b) => String(a.datum).localeCompare(String(b.datum))).slice(-3);
    mu = 0.6 * mu + 0.4 * mittel(l3);
  }
  const w = g.map(e => e.ges);
  return { mu, sigma: streuung(g.length, Math.min(...w), Math.max(...w)), quelle: 'eigene Spielberichte', spiele: g.length };
}

// Standardnormalverteilung
export function phi(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
export const siegChance = (a, b) => phi((a.mu - b.mu) / Math.sqrt(a.sigma ** 2 + b.sigma ** 2));

function holzChance(wir, gegner) {
  const mu = wir.reduce((s, p) => s + p.mu, 0) - gegner.reduce((s, p) => s + p.mu, 0);
  const v = [...wir, ...gegner].reduce((s, p) => s + p.sigma ** 2, 0);
  return phi(mu / Math.sqrt(v));
}

// Zufallszahlen mit festem Startwert, damit gleiche Eingaben gleiche Prozente liefern
function zufall(seed) {
  let a = seed >>> 0;
  const r = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let rest = null;
  return () => {
    if (rest != null) { const x = rest; rest = null; return x; }
    let u = 0; while (u === 0) u = r();
    const v = r(), m = Math.sqrt(-2 * Math.log(u));
    rest = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  };
}

// Sieg / Unentschieden / Niederlage für eine feste Paarung simulieren
export function simuliere(wir, gegner, laeufe = 20000, seed = 1) {
  const k = wir.length, z = zufall(seed);
  let sieg = 0, remis = 0, mpSumme = 0;
  for (let l = 0; l < laeufe; l++) {
    let mp = 0, hw = 0, hg = 0;
    for (let i = 0; i < k; i++) {
      const a = wir[i].mu + wir[i].sigma * z(), b = gegner[i].mu + gegner[i].sigma * z();
      hw += a; hg += b;
      if (a > b) mp += 1; else if (a === b) mp += 0.5;
    }
    if (hw > hg) mp += 2;
    mpSumme += mp;
    if (mp > k / 2 + 1) sieg++; else if (mp === k / 2 + 1) remis++;
  }
  return { sieg: sieg / laeufe, remis: remis / laeufe, niederlage: 1 - (sieg + remis) / laeufe, mp: mpSumme / laeufe, max: k + 2 };
}

// Bewertung einer festen Paarung ohne Simulation
export function bewerte(wir, gegner) {
  const duelle = wir.map((p, i) => siegChance(p, gegner[i]));
  const holz = holzChance(wir, gegner);
  return { duelle, holz, mp: duelle.reduce((a, b) => a + b, 0) + 2 * holz };
}

// Beste Aufstellung: alle Auswahlen und Reihenfolgen aus dem Kader durchrechnen,
// die besten Kandidaten nach erwarteten Mannschaftspunkten dann auf Siegchance simulieren.
// kader: [{id, name, mu, sigma}], gegner: [{mu, sigma}] in der Reihenfolge des Zettels
export function besteAufstellung(kader, gegner, { kandidaten = 25, laeufe = 20000 } = {}) {
  const k = gegner.length, m = kader.length;
  if (m < k) return null;
  const P = kader.map(p => gegner.map(g => siegChance(p, g)));
  const top = [];   // {mp, wahl:[kaderindex je Position]}
  const wahl = new Array(k);
  // Holz-Chance hängt nur von der Auswahl ab, nicht von der Reihenfolge
  const muG = gegner.reduce((s, p) => s + p.mu, 0), vG = gegner.reduce((s, p) => s + p.sigma ** 2, 0);
  const holzCache = new Map();
  const holzFuer = maske => {
    if (!holzCache.has(maske)) {
      let mu = -muG, v = vG;
      for (let i = 0; i < m; i++) if (maske & (1 << i)) { mu += kader[i].mu; v += kader[i].sigma ** 2; }
      holzCache.set(maske, phi(mu / Math.sqrt(v)));
    }
    return holzCache.get(maske);
  };
  const merke = (mp) => {
    if (top.length < kandidaten || mp > top[top.length - 1].mp) {
      top.push({ mp, wahl: wahl.slice() });
      top.sort((a, b) => b.mp - a.mp);
      if (top.length > kandidaten) top.pop();
    }
  };
  // Obergrenze für das Abschneiden: beste noch mögliche Duellchance je Position
  const bestJePos = gegner.map((_, j) => Math.max(...P.map(r => r[j])));
  const restBest = new Array(k + 1).fill(0);
  for (let j = k - 1; j >= 0; j--) restBest[j] = restBest[j + 1] + bestJePos[j];
  const tiefe = (pos, maske, summe) => {
    if (pos === k) return merke(summe + 2 * holzFuer(maske));
    if (top.length >= kandidaten && summe + restBest[pos] + 2 < top[top.length - 1].mp) return;
    for (let i = 0; i < m; i++) {
      if (maske & (1 << i)) continue;
      wahl[pos] = i;
      tiefe(pos + 1, maske | (1 << i), summe + P[i][pos]);
    }
  };
  tiefe(0, 0, 0);
  const ergebnisse = top.map(t => {
    const wir = t.wahl.map(i => kader[i]);
    return { wahl: t.wahl, mpErwartet: t.mp, ...simuliere(wir, gegner, laeufe) };
  });
  ergebnisse.sort((a, b) => b.sieg - a.sieg || (b.sieg + b.remis / 2) - (a.sieg + a.remis / 2) || b.mpErwartet - a.mpErwartet);
  const beste = ergebnisse[0];
  return { ...beste, spieler: beste.wahl.map(i => kader[i]), P, alternativen: ergebnisse.slice(1, 4) };
}

// Unbekannter Gegner auf dem Zettel: Durchschnitt der übrigen Spieler des Clubs, etwas unsicherer
export function unbekannterGegner(clubSpieler, bekannteNamen) {
  const rest = clubSpieler.filter(p => !bekannteNamen.includes(p.name));
  const basis = rest.length ? rest : clubSpieler;
  if (!basis.length) return { mu: 500, sigma: 45, name: 'unbekannt', quelle: 'Schätzung' };
  // Die besseren Spieler spielen eher: obere Hälfte nach Spielen gewichtet
  const sort = basis.slice().sort((a, b) => b.spiele - a.spiele).slice(0, Math.max(3, Math.ceil(basis.length / 2)));
  const mu = sort.reduce((s, p) => s + p.mu, 0) / sort.length;
  const streu = Math.sqrt(sort.reduce((s, p) => s + (p.mu - mu) ** 2, 0) / sort.length);
  return { mu, sigma: Math.min(60, Math.sqrt(SIGMA0 ** 2 + streu ** 2)), name: 'unbekannt', quelle: 'Durchschnitt des Clubs' };
}
